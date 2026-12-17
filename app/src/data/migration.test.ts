import { IDBKeyRange, indexedDB } from 'fake-indexeddb';
import { Dexie } from 'dexie';
import { afterEach, describe, expect, it } from 'vitest';
import { listSnapshots, readSnapshot } from './backup';
import { latestVersion, openDatabase, schemaVersions, type SchemaVersion } from './db';
import { initDatabase, type DatabaseState } from './instance';
import { createCategory } from '../library/actions';
import { Repository } from './repository';
import { workspaceSchema } from './model';
import { startCultivation } from '../cultivation/actions';
import { cultivationEventSchema } from '../cultivation/model';
import { addPlants } from '../cultivation/plants';
import { createLot } from '../inventory/actions';
import { addPhoto } from '../photos/actions';
import { attachmentSchema } from '../photos/model';
import { createJournalEntry } from '../journal/actions';

// Migrationsrahmen (0.1 Schritt 3) mit einer künstlichen nächsten Version: Sicherung vor jeder
// Migration, Abbruch rollt zurück, neuere Datenbank wird nicht geöffnet, anderes Fenster lädt neu.
// „aktuell“ = neueste Schema-Version der App, „nächste“ = künstlich angehängt.

const current = latestVersion();
const next = current + 1;

const dexieOptions = { indexedDB, IDBKeyRange };
let counter = 0;
const names: string[] = [];
const ready: DatabaseState[] = [];

function nextName() {
  const name = `migration-${(counter += 1)}`;
  names.push(name);
  return name;
}

afterEach(async () => {
  for (const state of ready.splice(0)) {
    if (state.status === 'ready') state.repository.db.close();
  }
  for (const name of names.splice(0)) {
    await new Dexie(name, dexieOptions).delete();
    await new Dexie(`${name}-backups`, dexieOptions).delete();
  }
});

/** Nächste Version: neue Tabelle und Umbenennung aller Arbeitsbereiche (sichtbare Umwandlung). */
function withNext(upgrade?: SchemaVersion['upgrade']): SchemaVersion[] {
  return [
    ...schemaVersions,
    {
      version: next,
      stores: { testNotes: 'id, workspaceId' },
      upgrade:
        upgrade ??
        (async (tx) => {
          await tx
            .table('workspaces')
            .toCollection()
            .modify((workspace: { name: string }) => {
              workspace.name = `${workspace.name} (neu)`;
            });
        }),
    },
  ];
}

async function seedCurrent(name: string) {
  const db = openDatabase(name, dexieOptions);
  const repo = new Repository(db);
  const workspace = await repo.createWorkspace('Garten');
  db.close();
  return workspace;
}

async function init(name: string, versions?: SchemaVersion[], extra = {}) {
  const state = await initDatabase({
    name,
    dexieOptions,
    appVersion: 'test',
    ...(versions ? { versions } : {}),
    ...extra,
  });
  ready.push(state);
  return state;
}

describe('Migrationsrahmen', () => {
  it('neue Installation: aktuelle Version ohne Migration und ohne Sicherung', async () => {
    const name = nextName();
    const state = await init(name);
    expect(state).toMatchObject({
      status: 'ready',
      version: current,
      migratedFrom: null,
      snapshot: null,
    });
    expect(await listSnapshots(name, dexieOptions)).toEqual([]);
  });

  it('aktuell → nächste: erst Sicherung (alter Stand), dann Migration; Daten umgewandelt', async () => {
    const name = nextName();
    const workspace = await seedCurrent(name);
    const state = await init(name, withNext());
    expect(state).toMatchObject({ status: 'ready', version: next, migratedFrom: current });
    if (state.status !== 'ready') return;
    expect((await state.repository.db.workspaces.get(workspace.id))?.name).toBe('Garten (neu)');

    const [info] = await listSnapshots(name, dexieOptions);
    expect(info).toMatchObject({
      fromVersion: current,
      toVersion: next,
      reason: 'before-migration',
    });
    const stored = info ? await readSnapshot(name, info.id, dexieOptions) : undefined;
    expect(stored?.tables.workspaces).toEqual([workspace]);
    expect(stored?.tables.outbox).toHaveLength(1);
  });

  it('Migration bricht ab: Fehler gemeldet, alter Stand vollständig erhalten, Sicherung vorhanden', async () => {
    const name = nextName();
    const workspace = await seedCurrent(name);
    const state = await init(
      name,
      withNext(async () => {
        throw new Error('Altdaten ungültig');
      }),
    );
    expect(state).toMatchObject({ status: 'failed', reason: 'migration', storedVersion: current });
    expect(state.status === 'failed' && state.snapshot?.fromVersion).toBe(current);

    const again = await init(name);
    expect(again).toMatchObject({ status: 'ready', version: current });
    if (again.status !== 'ready') return;
    expect(await again.repository.listWorkspaces()).toEqual([workspace]);
  });

  it('Sicherung schlägt fehl: keine Migration, Daten unverändert', async () => {
    const name = nextName();
    await seedCurrent(name);
    const state = await init(name, withNext(), {
      snapshot: () => Promise.reject(new Error('Speicher voll')),
    });
    expect(state).toMatchObject({ status: 'failed', reason: 'backup', storedVersion: current });
    expect(await init(name)).toMatchObject({ status: 'ready', version: current });
  });

  it('Datenbank aus neuerer App-Version wird nicht geöffnet', async () => {
    const name = nextName();
    await seedCurrent(name);
    const upgraded = await init(name, withNext());
    if (upgraded.status === 'ready') upgraded.repository.db.close();
    const state = await init(name);
    expect(state).toMatchObject({ status: 'failed', reason: 'newer-version', storedVersion: next });
  });

  it('anderes Fenster aktualisiert: dieses Fenster wird als veraltet gemeldet', async () => {
    const name = nextName();
    await seedCurrent(name);
    let outdated = false;
    const first = await init(name, undefined, { onOutdated: () => (outdated = true) });
    expect(first.status).toBe('ready');
    const second = await init(name, withNext());
    expect(second).toMatchObject({ status: 'ready', version: next });
    expect(outdated).toBe(true);
  });

  it('echte Migration 0.1 → aktuell (v1 → v3): Daten aus 0.1 bleiben, neue Tabellen leer', async () => {
    const name = nextName();
    const v1 = openDatabase(name, dexieOptions, schemaVersions.slice(0, 1));
    const repo = new Repository(v1);
    const workspace = await repo.createWorkspace('Garten');
    await repo.renameWorkspace(workspace.id, 'Mein Garten');
    const outbox = await v1.outbox.toArray();
    v1.close();

    const state = await init(name);
    expect(state).toMatchObject({ status: 'ready', version: current, migratedFrom: 1 });
    if (state.status !== 'ready') return;
    const db = state.repository.db;
    expect((await db.workspaces.get(workspace.id))?.name).toBe('Mein Garten');
    expect(await db.outbox.toArray()).toEqual(outbox);
    expect(await db.plants.count()).toBe(0);
    expect(await db.plantOverrides.count()).toBe(0);
    expect(await db.lots.count()).toBe(0);
    const [info] = await listSnapshots(name, dexieOptions);
    expect(info).toMatchObject({ fromVersion: 1, toVersion: current, reason: 'before-migration' });
  });

  it('echte Migration v2 → aktuell (Bestand, Einkauf): Bibliotheksdaten bleiben, Sicherung davor', async () => {
    const name = nextName();
    const v2 = openDatabase(name, dexieOptions, schemaVersions.slice(0, 2));
    const repo = new Repository(v2);
    const workspace = await repo.createWorkspace('Garten');
    await createCategory(repo, workspace.id, 'Hochbeet');
    const categories = await v2.plantCategories.toArray();
    v2.close();

    const state = await init(name);
    expect(state).toMatchObject({ status: 'ready', version: current, migratedFrom: 2 });
    if (state.status !== 'ready') return;
    const db = state.repository.db;
    expect(await db.plantCategories.toArray()).toEqual(categories);
    expect(await db.storageLocations.count()).toBe(0);
    expect(await db.movements.count()).toBe(0);
    const [info] = await listSnapshots(name, dexieOptions);
    expect(info).toMatchObject({ fromVersion: 2, toVersion: current, reason: 'before-migration' });
  });

  it('echte Migration v6 → aktuell (Anbau, Aufgaben): Bewegungen aus 0.2 erhalten eventId null', async () => {
    const name = nextName();
    const v6 = openDatabase(name, dexieOptions, schemaVersions.slice(0, 6));
    const repo = new Repository(v6);
    const workspace = await repo.createWorkspace('Garten');
    // Zeile wie aus 0.2: ohne Ereignisbezug.
    const movement = {
      id: '019b0000-0000-7000-8000-000000000001',
      workspaceId: workspace.id,
      lotId: '019b0000-0000-7000-8000-000000000002',
      kind: 'in',
      amount: 5,
      unit: 'piece',
      approximate: false,
      occurredOn: '2026-12-08',
      fromLocationId: null,
      toLocationId: null,
      correctsId: null,
      note: null,
      createdAt: 1,
      updatedAt: 1,
    };
    await v6.table('movements').put(movement);
    v6.close();

    const state = await init(name);
    expect(state).toMatchObject({ status: 'ready', version: current, migratedFrom: 6 });
    if (state.status !== 'ready') return;
    const db = state.repository.db;
    expect(await db.movements.get(movement.id)).toEqual({ ...movement, eventId: null });
    expect(await db.cultivationGroups.count()).toBe(0);
    expect(await db.tasks.count()).toBe(0);
    const [info] = await listSnapshots(name, dexieOptions);
    expect(info).toMatchObject({ fromVersion: 6, toVersion: current, reason: 'before-migration' });
  });

  it('echte Migration v8 → v9 (Regeln): Pflanzen, Aufgaben und Arbeitsbereiche aus 0.3 bleiben gültig', async () => {
    const name = nextName();
    const v8 = openDatabase(name, dexieOptions, schemaVersions.slice(0, 8));
    const repo = new Repository(v8);
    const workspace = await repo.createWorkspace('Garten');
    v8.close();

    const state = await init(name);
    expect(state).toMatchObject({ status: 'ready', version: current, migratedFrom: 8 });
    if (state.status !== 'ready') return;
    const db = state.repository.db;
    expect(await db.rules.count()).toBe(0);
    const stored = await db.workspaces.get(workspace.id);
    expect(stored?.disabledSequences).toBeUndefined();
    expect(workspaceSchema.parse(stored)).toMatchObject({ name: 'Garten' });
  });

  it('echte Migration v9 → v10 (Planung): Aufgaben aus 0.3/0.4 bleiben gültig, keine Planeinträge', async () => {
    const name = nextName();
    const v9 = openDatabase(name, dexieOptions, schemaVersions.slice(0, 9));
    const repo = new Repository(v9);
    const workspace = await repo.createWorkspace('Garten');
    v9.close();

    const state = await init(name);
    expect(state).toMatchObject({ status: 'ready', version: current, migratedFrom: 9 });
    if (state.status !== 'ready') return;
    const db = state.repository.db;
    expect(await db.planEntries.count()).toBe(0);
    expect(await db.planEntries.where('season').equals(2027).count()).toBe(0);
    expect(workspaceSchema.parse(await db.workspaces.get(workspace.id))).toMatchObject({
      name: 'Garten',
    });
  });

  it('echte Migration v10 → v11 (Einzelpflanzen): Ereignisse ohne Pflanzenbezug bleiben gültig', async () => {
    const name = nextName();
    const v10 = openDatabase(name, dexieOptions, schemaVersions.slice(0, 10));
    const repo = new Repository(v10);
    const workspace = await repo.createWorkspace('Garten');
    const group = await startCultivation(repo, workspace.id, {
      plantRef: null,
      label: 'Apfelbaum',
      areaId: null,
      start: 'plant-out',
      occurredOn: '2026-04-01',
      count: 1,
      approximate: false,
      lotId: null,
      lotAmount: null,
      note: null,
    });
    v10.close();

    const state = await init(name);
    expect(state).toMatchObject({ status: 'ready', version: current, migratedFrom: 10 });
    if (state.status !== 'ready') return;
    const db = state.repository.db;
    expect(await db.individualPlants.count()).toBe(0);
    const [event] = await db.cultivationEvents.where('groupId').equals(group.id).toArray();
    expect(event?.plantIds).toBeUndefined();
    expect(cultivationEventSchema.parse(event)).toMatchObject({ kind: 'plant-out', count: 1 });
    // Die Gruppe lässt sich nach der Migration einzeln führen.
    await addPlants(state.repository, workspace.id, group.id, 1);
    expect(await db.individualPlants.where('groupId').equals(group.id).count()).toBe(1);
  });

  it('echte Migration v11 → v12 (Tagebuch): Fotos aus 0.2–0.4 behalten ihre Charge unverändert', async () => {
    const name = nextName();
    const v11 = openDatabase(name, dexieOptions, schemaVersions.slice(0, 11));
    const repo = new Repository(v11);
    const workspace = await repo.createWorkspace('Garten');
    const lot = await createLot(repo, workspace.id, {
      materialType: 'seed',
      unit: 'piece',
      label: 'Bohne',
    });
    // Foto, wie 0.4 es geschrieben hat (ohne Eintragsbezug).
    const photo = await addPhoto(
      repo,
      workspace.id,
      { kind: 'lot', id: lot.id },
      {
        name: 'tuete.jpg',
        mimeType: 'image/jpeg',
        data: new Uint8Array([1, 2, 3]).buffer,
      },
    );
    const stored = await v11.attachments.get(photo.id);
    expect(stored && 'entryId' in stored).toBe(false);
    v11.close();

    const state = await init(name);
    expect(state).toMatchObject({ status: 'ready', version: current, migratedFrom: 11 });
    if (state.status !== 'ready') return;
    const db = state.repository.db;
    expect(await db.journalEntries.count()).toBe(0);
    const migrated = await db.attachments.where('lotId').equals(lot.id).toArray();
    expect(migrated).toEqual([stored]);
    expect(attachmentSchema.parse(migrated[0])).toMatchObject({ lotId: lot.id });
    expect(await db.blobs.get(photo.sha256)).toBeDefined();
    // Nach der Migration: Eintrag mit Foto, über den neuen Index auffindbar.
    const entry = await createJournalEntry(
      state.repository,
      workspace.id,
      { occurredOn: '2026-05-01', text: null, subject: { kind: 'lot', id: lot.id } },
      { withPhotos: true },
    );
    await addPhoto(
      state.repository,
      workspace.id,
      { kind: 'entry', id: entry.id },
      {
        name: 'keimling.jpg',
        mimeType: 'image/jpeg',
        data: new Uint8Array([4, 5, 6]).buffer,
      },
    );
    expect(await db.attachments.where('entryId').equals(entry.id).count()).toBe(1);
    expect(await db.attachments.where('lotId').equals(lot.id).count()).toBe(1);
    expect(await db.journalEntries.where('subject.id').equals(lot.id).count()).toBe(1);
  });
});
