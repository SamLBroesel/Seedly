import { afterEach, describe, expect, it } from 'vitest';
import { exportBackup, readBackup, restoreBackup } from '../data/backupFile';
import type { SeedlyDatabase } from '../data/db';
import { DomainError } from '../data/repository';
import { createArea } from '../garden/actions';
import { addPhoto } from '../photos/actions';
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
import { fromDrafts } from '../pages/Measurements';
import { createJournalEntry, updateJournalEntry } from './actions';
import { measurementSeries } from './measurements';
import type { JournalEntry, Measurement } from './model';

// 0.5 Schritt 2: Messwerte im Tagebucheintrag (E3) – Prüfung, Verlauf je Größe, Abgleich und
// Sicherung.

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
  // Eigene, weiterlaufende Uhr: Punkte am selben Tag ordnen nach Erfassungszeit (siehe
  // journal.test.ts); mit der echten Uhr wäre die Reihenfolge in CI zufällig.
  let clock = Date.UTC(2026, 4, 1);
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

const fixed = (quantity: Measurement['quantity'], value: number): Measurement => ({
  quantity,
  name: null,
  unit: null,
  value,
});
const custom = (name: string, unit: string | null, value: number): Measurement => ({
  quantity: null,
  name,
  unit,
  value,
});

describe('Messwerte im Eintrag', () => {
  it('Eintrag nur mit Messwerten; feste Größen ohne Name; eigene Größe braucht einen Namen', async () => {
    const { db, repo, ws } = await single('measure-create');
    const bed = await createArea(repo, ws, { name: 'Beet 1', kind: 'bed' });
    const entry = await createJournalEntry(repo, ws, {
      occurredOn: '2026-05-01',
      text: null,
      subject: { kind: 'area', id: bed.id },
      measurements: [
        { quantity: 'soil-ph', name: 'unnötig', unit: 'x', value: 6.5 },
        custom('  Blattlänge ', ' cm ', 12),
      ],
    });
    expect(entry.measurements).toEqual([fixed('soil-ph', 6.5), custom('Blattlänge', 'cm', 12)]);
    expect(
      await code(
        createJournalEntry(repo, ws, {
          occurredOn: '2026-05-01',
          text: null,
          subject: null,
          measurements: [custom(' ', null, 1)],
        }),
      ),
    ).toBe('invalid');
    expect(
      await code(
        createJournalEntry(repo, ws, {
          occurredOn: '2026-05-01',
          text: 'x',
          subject: null,
          measurements: Array.from({ length: 21 }, (_, i) => fixed('height', i)),
        }),
      ),
    ).toBe('invalid');
    expect(
      await code(
        createJournalEntry(repo, ws, {
          occurredOn: '2026-05-01',
          text: 'x',
          subject: null,
          measurements: [fixed('height', Number.POSITIVE_INFINITY)],
        }),
      ),
    ).toBe('invalid');
    // Ohne Messwerte bleibt das Feld weg (wie bei Einträgen aus Schritt 1).
    const plain = await createJournalEntry(repo, ws, {
      occurredOn: '2026-05-01',
      text: 'nur Text',
      subject: null,
    });
    expect('measurements' in plain).toBe(false);
    expect(await db.journalEntries.count()).toBe(2);
  });

  it('Ändern: ohne Angabe bleiben Messwerte; alle entfernen nur mit Text oder Fotos', async () => {
    const { repo, ws } = await single('measure-update');
    const entry = await createJournalEntry(repo, ws, {
      occurredOn: '2026-05-01',
      text: null,
      subject: null,
      measurements: [fixed('precipitation', 4)],
    });
    const kept = await updateJournalEntry(repo, ws, entry.id, {
      occurredOn: '2026-05-02',
      text: null,
      subject: null,
    });
    expect(kept.measurements).toEqual([fixed('precipitation', 4)]);
    expect(
      await code(
        updateJournalEntry(repo, ws, entry.id, {
          occurredOn: '2026-05-02',
          text: null,
          subject: null,
          measurements: [],
        }),
      ),
    ).toBe('invalid');
    await addPhoto(
      repo,
      ws,
      { kind: 'entry', id: entry.id },
      { name: 'regen.jpg', mimeType: 'image/jpeg', data: new Uint8Array([1, 2, 3]).buffer },
    );
    const cleared = await updateJournalEntry(repo, ws, entry.id, {
      occurredOn: '2026-05-02',
      text: null,
      subject: null,
      measurements: [],
    });
    expect(cleared.measurements).toEqual([]);
  });

  it('Eingabezeilen: leere Zeilen entfallen, Dezimalkomma, Fehler ohne Zahl oder Namen', () => {
    const row = { key: 1, name: '', unit: '', value: '' };
    expect(
      fromDrafts([
        { ...row, quantity: 'height', value: '42,5' },
        { ...row, quantity: 'soil-ph', value: '' },
        { ...row, quantity: 'custom', name: 'Brix', unit: '°Bx', value: '7' },
      ]),
    ).toEqual({
      ok: true,
      measurements: [fixed('height', 42.5), custom('Brix', '°Bx', 7)],
    });
    expect(fromDrafts([{ ...row, quantity: 'height', value: 'viel' }])).toEqual({
      ok: false,
      error: 'value',
    });
    expect(fromDrafts([{ ...row, quantity: 'custom', value: '3' }])).toEqual({
      ok: false,
      error: 'name',
    });
  });
});

describe('Verlauf je Größe', () => {
  const entry = (
    id: string,
    occurredOn: string,
    measurements: Measurement[],
    extra: Partial<JournalEntry> = {},
  ): JournalEntry => ({
    id,
    workspaceId: 'ws',
    occurredOn,
    text: null,
    subject: null,
    measurements,
    createdAt: Number(id.slice(-1)),
    updatedAt: 0,
    deletedAt: null,
    ...extra,
  });

  it('Reihen in fester Reihenfolge, eigene nach Name; aufsteigend nach Datum; gelöschte fehlen', () => {
    const series = measurementSeries([
      entry('e1', '2026-06-10', [fixed('soil-ph', 6.8), fixed('height', 30)]),
      entry('e2', '2026-06-01', [fixed('height', 12), custom('Brix', '°Bx', 5)]),
      entry('e3', '2026-06-01', [fixed('height', 14), custom('brix', '°Bx', 6)]),
      entry('e4', '2026-06-20', [fixed('height', 99)], { deletedAt: 5 }),
      entry('e5', '2026-06-05', [custom('Brix', null, 1)]),
    ]);
    expect(series.map((item) => [item.key, item.unit])).toEqual([
      ['height', 'cm'],
      ['soil-ph', ''],
      ['custom:brix|', ''],
      ['custom:brix|°Bx', '°Bx'],
    ]);
    expect(series[0]?.points.map((point) => [point.date, point.value])).toEqual([
      ['2026-06-01', 12],
      ['2026-06-01', 14],
      ['2026-06-10', 30],
    ]);
    expect(series[3]?.points.map((point) => point.value)).toEqual([5, 6]);
    expect(measurementSeries([entry('e1', '2026-06-01', [])])).toEqual([]);
  });
});

describe('Messwerte über zwei Geräte und in der Sicherung', () => {
  it('Messwerte kommen an; gleichzeitig geändert: Konflikt am Feld, gleicher Zustand', async () => {
    const provider = new FakeProvider();
    const dbA = newDatabase('measure-A');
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
    const created = await createJournalEntry(a.repo, ws, {
      occurredOn: '2026-05-01',
      text: 'Messung',
      subject: null,
      measurements: [fixed('air-temperature', 18)],
    });
    await syncAll();
    expect(await b.db.journalEntries.get(created.id)).toEqual(created);
    const base = { occurredOn: '2026-05-01', text: 'Messung', subject: null };
    await updateJournalEntry(a.repo, ws, created.id, {
      ...base,
      measurements: [fixed('air-temperature', 19)],
    });
    await updateJournalEntry(b.repo, ws, created.id, {
      ...base,
      measurements: [fixed('air-temperature', 18), fixed('soil-moisture', 40)],
    });
    await syncAll();
    const onA = (await a.db.journalEntries.get(created.id))?.measurements;
    expect((await b.db.journalEntries.get(created.id))?.measurements).toEqual(onA);
    const conflicts = [...(await a.db.conflicts.toArray()), ...(await b.db.conflicts.toArray())];
    expect(
      conflicts.some((c) => c.entityType === 'journalEntry' && c.field === 'measurements'),
    ).toBe(true);
    expect(await digest(b.db, ws)).toBe(await digest(a.db, ws));
  });

  it('Sicherung mit Messwerten wird vollständig zurückgespielt', async () => {
    const { db, repo, ws } = await single('measure-backup');
    const created = await createJournalEntry(repo, ws, {
      occurredOn: '2026-05-01',
      text: null,
      subject: null,
      measurements: [fixed('fruit-weight', 210), custom('Brix', '°Bx', 6.5)],
    });
    const parsed = await readBackup((await exportBackup(db, { appVersion: 'test' })).blob);
    const target = newDatabase('measure-backup-target');
    databases.push(target);
    await restoreBackup(target, parsed, { registry: testRegistry });
    expect(await target.journalEntries.get(created.id)).toEqual(created);
  });
});
