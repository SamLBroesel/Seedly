import { afterEach, describe, expect, it } from 'vitest';
import { exportBackup, readBackup, restoreBackup } from '../data/backupFile';
import type { SeedlyDatabase } from '../data/db';
import { entityDefinitions } from '../data/entities';
import { DomainError, type Repository } from '../data/repository';
import { addEvent, deleteGroup, startCultivation } from '../cultivation/actions';
import { addPlants } from '../cultivation/plants';
import { createArea, deleteArea } from '../garden/actions';
import { createLot } from '../inventory/actions';
import { addPhoto } from '../photos/actions';
import { normalizeOperation } from '../sync/apply';
import { FakeProvider } from '../sync/fakeProvider';
import {
  closeAll,
  createDevice,
  digest,
  link,
  newDatabase,
  testRegistry,
  TestRepository,
  type VirtualDevice,
} from '../sync/testing';
import { createJournalEntry, deleteJournalEntry, updateJournalEntry } from './actions';
import { parseSubjectKey, subjectKey } from './model';
import { buildTimeline, type TimelineData, type TimelineFilter } from './timeline';

// 0.5 Schritt 1: Tagebuch (E1) und Fotos an Einträgen (E5) – Zeitleiste in richtiger Reihenfolge,
// Filter, gelöschte Bezüge, Fotos, Abgleich über zwei Geräte, Sicherung.

let devices: VirtualDevice[] = [];
const databases: SeedlyDatabase[] = [];
afterEach(async () => {
  await closeAll(devices);
  devices = [];
  for (const db of databases.splice(0)) {
    db.close();
    await db.delete();
  }
});

async function single(name: string) {
  const db = newDatabase(name);
  databases.push(db);
  // Eigene Uhr, die bei jedem Schreiben weiterläuft: Die Zeitleiste ordnet am selben Tag nach
  // Erfassungszeit. Mit der echten Uhr fallen auf schnellen Rechnern (CI) mehrere Einträge in
  // dieselbe Millisekunde, dann entscheidet der Zufallsteil der UUIDv7 die Reihenfolge.
  let clock = Date.UTC(2026, 3, 1);
  const repo = new TestRepository(db, { now: () => (clock += 1000) });
  const ws = (await repo.createWorkspace('Garten')).id;
  return { db, repo, ws };
}

async function code(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (error) {
    if (error instanceof DomainError) return error.code;
    throw error;
  }
  return 'ok';
}

function start(repo: Repository, ws: string, label: string, areaId: string | null, day: string) {
  return startCultivation(repo, ws, {
    plantRef: null,
    label,
    areaId,
    start: 'sow-direct',
    occurredOn: day,
    count: 10,
    approximate: false,
    lotId: null,
    lotAmount: null,
    note: null,
  });
}

const image = (seed: number) => new Uint8Array([seed, seed + 1, seed + 2, seed + 3]).buffer;

async function timelineData(db: SeedlyDatabase, ws: string): Promise<TimelineData> {
  const [entries, events, groups, plants, areas] = await Promise.all([
    db.journalEntries.where('workspaceId').equals(ws).toArray(),
    db.cultivationEvents.where('workspaceId').equals(ws).toArray(),
    db.cultivationGroups.where('workspaceId').equals(ws).toArray(),
    db.individualPlants.where('workspaceId').equals(ws).toArray(),
    db.gardenAreas.where('workspaceId').equals(ws).toArray(),
  ]);
  const children = (id: string): string[] =>
    areas.filter((area) => area.parentId === id).flatMap((area) => [area.id, ...children(area.id)]);
  return { entries, events, groups, plants, areaWithChildren: children };
}

const all: TimelineFilter = { subject: null, from: null, to: null };

function describeItems(items: ReturnType<typeof buildTimeline>): string[] {
  return items.map((item) =>
    item.type === 'entry'
      ? `${item.date} Eintrag ${item.entry.text ?? '(Foto)'}`
      : `${item.date} ${item.event.kind}`,
  );
}

describe('Tagebuch auf einem Gerät', () => {
  it('Eintrag anlegen, ändern, löschen; ohne Text nur mit Fotos', async () => {
    const { db, repo, ws } = await single('journal-basic');
    const entry = await createJournalEntry(repo, ws, {
      occurredOn: '2026-05-01',
      text: '  Erste Radieschen keimen  ',
      subject: null,
    });
    expect(entry).toMatchObject({ text: 'Erste Radieschen keimen', subject: null });
    expect(
      await code(
        createJournalEntry(repo, ws, { occurredOn: '2026-05-01', text: ' ', subject: null }),
      ),
    ).toBe('invalid');
    expect(
      await code(
        createJournalEntry(repo, ws, { occurredOn: '2026-13-01', text: 'x', subject: null }),
      ),
    ).toBe('invalid');

    await updateJournalEntry(repo, ws, entry.id, {
      occurredOn: '2026-05-02',
      text: 'Radieschen keimen',
      subject: null,
    });
    // Text entfernen geht nur, wenn Fotos bleiben.
    expect(
      await code(
        updateJournalEntry(repo, ws, entry.id, {
          occurredOn: '2026-05-02',
          text: '',
          subject: null,
        }),
      ),
    ).toBe('invalid');
    const photo = await addPhoto(
      repo,
      ws,
      { kind: 'entry', id: entry.id },
      {
        name: 'keimling.jpg',
        mimeType: 'image/jpeg',
        data: image(1),
      },
    );
    expect(photo).toMatchObject({ entryId: entry.id, lotId: null });
    await updateJournalEntry(repo, ws, entry.id, {
      occurredOn: '2026-05-02',
      text: null,
      subject: null,
    });
    expect(await db.journalEntries.get(entry.id)).toMatchObject({ text: null });

    // Löschen nimmt die Fotos mit; danach keine weiteren Fotos.
    await deleteJournalEntry(repo, ws, entry.id);
    expect((await db.journalEntries.get(entry.id))?.deletedAt).not.toBeNull();
    expect((await db.attachments.get(photo.id))?.deletedAt).not.toBeNull();
    expect(
      await code(
        addPhoto(
          repo,
          ws,
          { kind: 'entry', id: entry.id },
          {
            name: 'x.jpg',
            mimeType: 'image/jpeg',
            data: image(2),
          },
        ),
      ),
    ).toBe('deleted');
    expect(
      await code(
        updateJournalEntry(repo, ws, entry.id, {
          occurredOn: '2026-05-02',
          text: 'x',
          subject: null,
        }),
      ),
    ).toBe('deleted');
  });

  it('Bezug muss existieren; gelöschter Bezug bleibt am Eintrag stehen', async () => {
    const { db, repo, ws } = await single('journal-subject');
    const bed = await createArea(repo, ws, { name: 'Beet 1', kind: 'bed' });
    const other = await single('journal-subject-other');
    const foreign = await createArea(other.repo, other.ws, { name: 'Fremd', kind: 'bed' });
    expect(
      await code(
        createJournalEntry(repo, ws, {
          occurredOn: '2026-05-01',
          text: 'x',
          subject: { kind: 'area', id: foreign.id },
        }),
      ),
    ).toBe('not-found');

    const entry = await createJournalEntry(repo, ws, {
      occurredOn: '2026-05-01',
      text: 'Mulch aufgebracht',
      subject: { kind: 'area', id: bed.id },
    });
    await deleteArea(repo, ws, bed.id);
    // Eintrag bleibt mit seinem Bezug; ändern geht, solange der Bezug derselbe bleibt.
    expect(await db.journalEntries.get(entry.id)).toMatchObject({
      deletedAt: null,
      subject: { kind: 'area', id: bed.id },
    });
    await updateJournalEntry(repo, ws, entry.id, {
      occurredOn: '2026-05-01',
      text: 'Mulch aufgebracht, gegossen',
      subject: { kind: 'area', id: bed.id },
    });
    // Einen anderen, gelöschten Bezug neu wählen geht nicht.
    const second = await createJournalEntry(repo, ws, {
      occurredOn: '2026-05-01',
      text: 'y',
      subject: null,
    });
    expect(
      await code(
        updateJournalEntry(repo, ws, second.id, {
          occurredOn: '2026-05-01',
          text: 'y',
          subject: { kind: 'area', id: bed.id },
        }),
      ),
    ).toBe('deleted');
    // Die Zeitleiste zeigt den Eintrag weiter, auch gefiltert auf den gelöschten Bezug.
    const data = await timelineData(db, ws);
    const filtered = buildTimeline(data, { ...all, subject: { kind: 'area', id: bed.id } });
    expect(describeItems(filtered)).toEqual(['2026-05-01 Eintrag Mulch aufgebracht, gegossen']);
  });

  it('Bezug als Text: hin und zurück, Unsinn ergibt null', () => {
    const subject = { kind: 'group', id: '01890a5d-ac96-774b-bcce-b302099a8057' } as const;
    expect(parseSubjectKey(subjectKey(subject))).toEqual(subject);
    expect(parseSubjectKey('group:kein-uuid')).toBeNull();
    expect(parseSubjectKey('tier:01890a5d-ac96-774b-bcce-b302099a8057')).toBeNull();
    expect(parseSubjectKey(null)).toBeNull();
  });
});

describe('Zeitleiste', () => {
  async function garden() {
    const { db, repo, ws } = await single('journal-timeline');
    const plot = await createArea(repo, ws, { name: 'Gemüsegarten', kind: 'garden' });
    const bed = await createArea(repo, ws, { name: 'Beet 1', kind: 'bed', parentId: plot.id });
    const balcony = await createArea(repo, ws, { name: 'Balkon', kind: 'balcony' });
    const carrots = await start(repo, ws, 'Möhren', bed.id, '2026-04-01');
    const herbs = await start(repo, ws, 'Kräuter', balcony.id, '2026-04-03');
    const [first, second] = await addPlants(repo, ws, carrots.id, 2);
    if (!first || !second) throw new Error('Pflanzen fehlen');
    const lot = await createLot(repo, ws, { materialType: 'seed', unit: 'piece', label: 'Möhre' });
    return { db, repo, ws, plot, bed, balcony, carrots, herbs, first, second, lot };
  }

  it('neueste zuerst; am selben Tag das zuletzt Erfasste zuerst; Einträge und Ereignisse gemischt', async () => {
    const g = await garden();
    await createJournalEntry(g.repo, g.ws, {
      occurredOn: '2026-04-01',
      text: 'Saatband gelegt',
      subject: { kind: 'group', id: g.carrots.id },
    });
    await addEvent(g.repo, g.ws, g.carrots.id, { kind: 'water', occurredOn: '2026-04-02' });
    await createJournalEntry(g.repo, g.ws, {
      occurredOn: '2026-04-02',
      text: 'Regen',
      subject: null,
    });
    // Nachgetragen: älteres Datum, später erfasst.
    await createJournalEntry(g.repo, g.ws, {
      occurredOn: '2026-03-30',
      text: 'Beet gelockert',
      subject: null,
    });
    const items = buildTimeline(await timelineData(g.db, g.ws), all);
    expect(describeItems(items)).toEqual([
      '2026-04-03 sow-direct',
      '2026-04-02 Eintrag Regen',
      '2026-04-02 water',
      '2026-04-01 Eintrag Saatband gelegt',
      '2026-04-01 sow-direct',
      '2026-03-30 Eintrag Beet gelockert',
    ]);
  });

  it('Filter nach Fläche (mit Flächen darunter), Gruppe, Pflanze, Charge und Zeitraum', async () => {
    const g = await garden();
    const write = (text: string, subject: Parameters<typeof createJournalEntry>[2]['subject']) =>
      createJournalEntry(g.repo, g.ws, { occurredOn: '2026-04-10', text, subject });
    await write('Garten', { kind: 'area', id: g.plot.id });
    await write('Beet', { kind: 'area', id: g.bed.id });
    await write('Balkon', { kind: 'area', id: g.balcony.id });
    await write('Möhren', { kind: 'group', id: g.carrots.id });
    await write('Pflanze 1', { kind: 'plant', id: g.first.id });
    await write('Pflanze 2', { kind: 'plant', id: g.second.id });
    await write('Tüte', { kind: 'lot', id: g.lot.id });
    await write('Allgemein', null);
    await addEvent(g.repo, g.ws, g.carrots.id, {
      kind: 'fertilize',
      occurredOn: '2026-04-11',
      plantIds: [g.first.id],
    });
    await addEvent(g.repo, g.ws, g.carrots.id, { kind: 'water', occurredOn: '2026-04-12' });
    const data = await timelineData(g.db, g.ws);
    const texts = (filter: Partial<TimelineFilter>) =>
      describeItems(buildTimeline(data, { ...all, ...filter })).map((line) => line.slice(11));

    expect(texts({ subject: { kind: 'area', id: g.plot.id } })).toEqual([
      'water',
      'fertilize',
      'Eintrag Pflanze 2',
      'Eintrag Pflanze 1',
      'Eintrag Möhren',
      'Eintrag Beet',
      'Eintrag Garten',
      'sow-direct',
    ]);
    expect(texts({ subject: { kind: 'area', id: g.balcony.id } })).toEqual([
      'Eintrag Balkon',
      'sow-direct',
    ]);
    expect(texts({ subject: { kind: 'group', id: g.carrots.id } })).toEqual([
      'water',
      'fertilize',
      'Eintrag Pflanze 2',
      'Eintrag Pflanze 1',
      'Eintrag Möhren',
      'sow-direct',
    ]);
    // Pflanze 2: eigene Einträge, Ereignisse der ganzen Gruppe, nicht die nur für Pflanze 1.
    expect(texts({ subject: { kind: 'plant', id: g.second.id } })).toEqual([
      'water',
      'Eintrag Pflanze 2',
      'sow-direct',
    ]);
    expect(texts({ subject: { kind: 'plant', id: g.first.id } })).toEqual([
      'water',
      'fertilize',
      'Eintrag Pflanze 1',
      'sow-direct',
    ]);
    // Charge: eigene Einträge; aus ihr gesät wurde hier nichts.
    expect(texts({ subject: { kind: 'lot', id: g.lot.id } })).toEqual(['Eintrag Tüte']);
    expect(texts({ from: '2026-04-11', to: '2026-04-11' })).toEqual(['fertilize']);
    expect(texts({ from: '2026-04-12' })).toEqual(['water']);
    expect(texts({ to: '2026-04-01' })).toEqual(['sow-direct']);
  });

  it('Charge: Ereignisse und Einträge der daraus gesäten Gruppen; gelöschte Gruppen fehlen', async () => {
    const g = await garden();
    const sown = await startCultivation(g.repo, g.ws, {
      plantRef: null,
      label: 'Aus der Tüte',
      areaId: null,
      start: 'sow-indoor',
      occurredOn: '2026-04-05',
      count: 4,
      approximate: false,
      lotId: g.lot.id,
      lotAmount: null,
      note: null,
    });
    await createJournalEntry(g.repo, g.ws, {
      occurredOn: '2026-04-06',
      text: 'Keimt',
      subject: { kind: 'group', id: sown.id },
    });
    const filter = { ...all, subject: { kind: 'lot', id: g.lot.id } as const };
    expect(describeItems(buildTimeline(await timelineData(g.db, g.ws), filter))).toEqual([
      '2026-04-06 Eintrag Keimt',
      '2026-04-05 sow-indoor',
    ]);
    await deleteGroup(g.repo, g.ws, sown.id);
    // Ereignisse gelöschter Gruppen verschwinden; der Eintrag bleibt (Bezug als „gelöscht“).
    expect(describeItems(buildTimeline(await timelineData(g.db, g.ws), filter))).toEqual([
      '2026-04-06 Eintrag Keimt',
    ]);
  });
});

describe('Tagebuch über zwei Geräte', () => {
  async function twoDevices() {
    const provider = new FakeProvider();
    const dbA = newDatabase('journal-A');
    const ws = (await new TestRepository(dbA).createWorkspace('Garten')).id;
    const a = createDevice({ name: 'A', provider, workspaceId: ws, db: dbA });
    const b = createDevice({ name: 'B', provider, workspaceId: ws, clockOffset: 5000 });
    devices.push(a, b);
    await link(a.db, ws);
    await a.engine.sync();
    await link(b.db, ws);
    await b.engine.sync();
    const syncAll = async () => {
      await a.engine.sync();
      await b.engine.sync();
      await a.engine.sync();
    };
    return { a, b, ws, syncAll };
  }

  it('Eintrag mit Foto kommt an, Inhalt wird übertragen; gleicher Zustand', async () => {
    const { a, b, ws, syncAll } = await twoDevices();
    const entry = await createJournalEntry(
      a.repo,
      ws,
      { occurredOn: '2026-05-01', text: null, subject: null },
      { withPhotos: true },
    );
    const photo = await addPhoto(
      a.repo,
      ws,
      { kind: 'entry', id: entry.id },
      {
        name: 'beet.jpg',
        mimeType: 'image/jpeg',
        data: image(7),
      },
    );
    await syncAll();
    await a.engine.transferAttachments();
    await b.engine.transferAttachments();
    expect(await b.db.journalEntries.get(entry.id)).toEqual(entry);
    expect(await b.db.attachments.where('entryId').equals(entry.id).toArray()).toEqual([photo]);
    expect(await b.db.blobs.get(photo.sha256)).toBeDefined();
    expect(await digest(b.db, ws)).toBe(await digest(a.db, ws));
  });

  it('gleicher Text auf zwei Geräten geändert: Konflikt sichtbar, gleicher Gewinner', async () => {
    const { a, b, ws, syncAll } = await twoDevices();
    const entry = await createJournalEntry(a.repo, ws, {
      occurredOn: '2026-05-01',
      text: 'Erbsen',
      subject: null,
    });
    await syncAll();
    await updateJournalEntry(a.repo, ws, entry.id, {
      occurredOn: '2026-05-01',
      text: 'Erbsen gesteckt',
      subject: null,
    });
    await updateJournalEntry(b.repo, ws, entry.id, {
      occurredOn: '2026-05-01',
      text: 'Erbsen gesät',
      subject: null,
    });
    await syncAll();
    const textA = (await a.db.journalEntries.get(entry.id))?.text;
    expect((await b.db.journalEntries.get(entry.id))?.text).toBe(textA);
    const conflicts = [...(await a.db.conflicts.toArray()), ...(await b.db.conflicts.toArray())];
    expect(conflicts.some((c) => c.entityType === 'journalEntry' && c.field === 'text')).toBe(true);
    expect(await digest(b.db, ws)).toBe(await digest(a.db, ws));
  });

  it('Fotos an demselben Eintrag von zwei Geräten werden zusammengeführt', async () => {
    const { a, b, ws, syncAll } = await twoDevices();
    const entry = await createJournalEntry(a.repo, ws, {
      occurredOn: '2026-05-01',
      text: 'Tomaten',
      subject: null,
    });
    await syncAll();
    for (const [device, seed] of [
      [a, 10],
      [b, 20],
    ] as const) {
      await addPhoto(
        device.repo,
        ws,
        { kind: 'entry', id: entry.id },
        {
          name: `${device.name}.jpg`,
          mimeType: 'image/jpeg',
          data: image(seed),
        },
      );
    }
    await syncAll();
    for (const device of [a, b]) {
      const names = (await device.db.attachments.where('entryId').equals(entry.id).toArray())
        .map((photo) => photo.name)
        .sort();
      expect(names).toEqual(['A.jpg', 'B.jpg']);
    }
  });
});

describe('Verträglichkeit', () => {
  it('Foto-Operation eines 0.4-Geräts (Schema 5, nur Charge) wird weiter angenommen', () => {
    const ws = '01890a5d-ac96-774b-bcce-b302099a8057';
    const id = '01890a5d-ac96-774b-bcce-b302099a8058';
    const lotId = '01890a5d-ac96-774b-bcce-b302099a8059';
    const payload = {
      id,
      workspaceId: ws,
      lotId,
      name: 'tuete.jpg',
      mimeType: 'image/jpeg',
      size: 4,
      sha256: 'a'.repeat(64),
      caption: null,
      createdAt: 1,
      updatedAt: 1,
      deletedAt: null,
    };
    const operation = {
      operationId: '01890a5d-ac96-774b-bcce-b302099a8060',
      batchId: '01890a5d-ac96-774b-bcce-b302099a8061',
      workspaceId: ws,
      deviceId: '01890a5d-ac96-774b-bcce-b302099a8062',
      actorId: null,
      deviceSeq: 1,
      hlc: '0001',
      entityType: 'attachment',
      entityId: id,
      action: 'create' as const,
      payload,
      base: null,
      schemaVersion: 5,
      createdAt: 1,
    };
    expect(normalizeOperation(operation, entityDefinitions).payload).toEqual(payload);
  });

  it('Sicherung mit Einträgen und Fotos wird vollständig zurückgespielt', async () => {
    const { db, repo, ws } = await single('journal-backup');
    const entry = await createJournalEntry(
      repo,
      ws,
      { occurredOn: '2026-05-01', text: 'Sicherung', subject: null },
      { withPhotos: true },
    );
    const photo = await addPhoto(
      repo,
      ws,
      { kind: 'entry', id: entry.id },
      {
        name: 'x.jpg',
        mimeType: 'image/jpeg',
        data: image(3),
      },
    );
    const parsed = await readBackup((await exportBackup(db, { appVersion: 'test' })).blob);
    const target = newDatabase('journal-backup-target');
    databases.push(target);
    await restoreBackup(target, parsed, { registry: testRegistry });
    expect(await target.journalEntries.get(entry.id)).toEqual(entry);
    expect(await target.attachments.get(photo.id)).toEqual(photo);
    expect(await target.blobs.get(photo.sha256)).toBeDefined();
  });
});
