import { IDBKeyRange, indexedDB } from 'fake-indexeddb';
import { Dexie } from 'dexie';
import { afterEach, describe, expect, it } from 'vitest';
import { listSnapshots, readSnapshot } from './backup';
import { openDatabase, schemaVersions, type SchemaVersion } from './db';
import { initDatabase, type DatabaseState } from './instance';
import { Repository } from './repository';

// Migrationsrahmen (0.1 Schritt 3) mit einer künstlichen v2: Sicherung vor jeder Migration,
// Abbruch rollt zurück, neuere Datenbank wird nicht geöffnet, anderes Fenster lädt neu.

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

/** v2: neue Tabelle und Umbenennung aller Arbeitsbereiche (sichtbare Datenumwandlung). */
function withV2(upgrade?: SchemaVersion['upgrade']): SchemaVersion[] {
  return [
    ...schemaVersions,
    {
      version: 2,
      stores: { notes: 'id, workspaceId' },
      upgrade:
        upgrade ??
        (async (tx) => {
          await tx
            .table('workspaces')
            .toCollection()
            .modify((workspace: { name: string }) => {
              workspace.name = `${workspace.name} (v2)`;
            });
        }),
    },
  ];
}

async function seedV1(name: string) {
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
  it('neue Installation: v1 ohne Migration und ohne Sicherung', async () => {
    const name = nextName();
    const state = await init(name);
    expect(state).toMatchObject({
      status: 'ready',
      version: 1,
      migratedFrom: null,
      snapshot: null,
    });
    expect(await listSnapshots(name, dexieOptions)).toEqual([]);
  });

  it('v1 → v2: erst Sicherung (v1-Stand), dann Migration; Daten umgewandelt', async () => {
    const name = nextName();
    const workspace = await seedV1(name);
    const state = await init(name, withV2());
    expect(state).toMatchObject({ status: 'ready', version: 2, migratedFrom: 1 });
    if (state.status !== 'ready') return;
    expect((await state.repository.db.workspaces.get(workspace.id))?.name).toBe('Garten (v2)');

    const [info] = await listSnapshots(name, dexieOptions);
    expect(info).toMatchObject({ fromVersion: 1, toVersion: 2, reason: 'before-migration' });
    const stored = info ? await readSnapshot(name, info.id, dexieOptions) : undefined;
    expect(stored?.tables.workspaces).toEqual([workspace]);
    expect(stored?.tables.outbox).toHaveLength(1);
  });

  it('Migration bricht ab: Fehler gemeldet, v1 vollständig erhalten, Sicherung vorhanden', async () => {
    const name = nextName();
    const workspace = await seedV1(name);
    const state = await init(
      name,
      withV2(async () => {
        throw new Error('Altdaten ungültig');
      }),
    );
    expect(state).toMatchObject({ status: 'failed', reason: 'migration', storedVersion: 1 });
    expect(state.status === 'failed' && state.snapshot?.fromVersion).toBe(1);

    const again = await init(name);
    expect(again).toMatchObject({ status: 'ready', version: 1 });
    if (again.status !== 'ready') return;
    expect(await again.repository.listWorkspaces()).toEqual([workspace]);
  });

  it('Sicherung schlägt fehl: keine Migration, Daten unverändert in v1', async () => {
    const name = nextName();
    await seedV1(name);
    const state = await init(name, withV2(), {
      snapshot: () => Promise.reject(new Error('Speicher voll')),
    });
    expect(state).toMatchObject({ status: 'failed', reason: 'backup', storedVersion: 1 });
    expect(await init(name)).toMatchObject({ status: 'ready', version: 1 });
  });

  it('Datenbank aus neuerer App-Version wird nicht geöffnet', async () => {
    const name = nextName();
    await seedV1(name);
    const upgraded = await init(name, withV2());
    if (upgraded.status === 'ready') upgraded.repository.db.close();
    const state = await init(name);
    expect(state).toMatchObject({ status: 'failed', reason: 'newer-version', storedVersion: 2 });
  });

  it('anderes Fenster aktualisiert: dieses Fenster wird als veraltet gemeldet', async () => {
    const name = nextName();
    await seedV1(name);
    let outdated = false;
    const first = await init(name, undefined, { onOutdated: () => (outdated = true) });
    expect(first.status).toBe('ready');
    const second = await init(name, withV2());
    expect(second).toMatchObject({ status: 'ready', version: 2 });
    expect(outdated).toBe(true);
  });
});
