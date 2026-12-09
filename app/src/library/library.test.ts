import { afterEach, describe, expect, it } from 'vitest';
import { exportBackup, readBackup, restoreBackup } from '../data/backupFile';
import { idSchema } from '../data/model';
import { DomainError } from '../data/repository';
import { FakeProvider } from '../sync/fakeProvider';
import {
  closeAll,
  createDevice,
  digest,
  link,
  newDatabase,
  TestRepository,
  type VirtualDevice,
} from '../sync/testing';
import { createPlant, deletePlant, overrideId, setSystemPlantFields, updatePlant } from './actions';
import { emptyPlantFields, type Plant, type PlantOverride } from './model';
import { matchesSearch, normalizeSearch, resolveLibrary, systemRef } from './resolve';
import { loadSystemLibrary, systemLibrarySchema, type SystemLibrary } from './system';

// 0.2 Schritt 1: Pflanzenbibliothek – Startdaten, Überschreiben, Vererbung, Suche, Abgleich.

let devices: VirtualDevice[] = [];
afterEach(async () => {
  await closeAll(devices);
  devices = [];
});

const ws = '019b0000-0000-7000-8000-000000000001';
const now = Date.UTC(2026, 11, 8);

function own(input: Partial<Plant> & Pick<Plant, 'id' | 'kind'>): Plant {
  return {
    workspaceId: ws,
    parent: null,
    ...emptyPlantFields(),
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
    ...input,
  };
}

function override(input: Partial<PlantOverride> & Pick<PlantOverride, 'systemKey'>) {
  return { id: idFor(input.systemKey), workspaceId: ws, createdAt: now, updatedAt: now, ...input };
}

function idFor(key: string) {
  return `019b0000-0000-7000-8000-${key.length.toString().padStart(12, '0')}`;
}

const tinySystem: SystemLibrary = systemLibrarySchema.parse({
  version: 'test',
  source: { de: 'Test', en: 'Test' },
  plants: [
    {
      key: 'carrot',
      names: { de: 'Möhre', en: 'Carrot' },
      synonyms: { de: ['Karotte'], en: [] },
      note: null,
      botanicalName: 'Daucus carota',
      family: 'Apiaceae',
      categories: ['vegetable', 'root'],
      lifespan: 'biennial',
      sowIndoors: null,
      sowOutdoors: [3, 4, 5],
      plantOut: null,
      harvest: [7, 8],
      germinationTempC: { min: 8, max: 20 },
      germinationDays: null,
      sowingDepthCm: 1,
      spacingCm: { row: 25, plant: 3 },
      light: ['sun'],
      hardiness: 'hardy',
      seedViabilityYears: 3,
    },
  ],
});

describe('Startbibliothek', () => {
  it('ist gültig, zweisprachig, mit eindeutigen Schlüsseln und 80–120 Einträgen', async () => {
    const library = await loadSystemLibrary();
    expect(library.plants.length).toBeGreaterThanOrEqual(80);
    expect(library.plants.length).toBeLessThanOrEqual(120);
    const keys = library.plants.map((plant) => plant.key);
    expect(new Set(keys).size).toBe(keys.length);
    for (const plant of library.plants) {
      expect(plant.names.de.length).toBeGreaterThan(0);
      expect(plant.names.en.length).toBeGreaterThan(0);
      expect(plant.botanicalName).not.toBeNull();
      // Saatgut ohne Aussaatangabe nur bei vegetativ vermehrten Pflanzen (Notiz erklärt es).
      if (plant.seedViabilityYears !== null) {
        expect(plant.sowIndoors ?? plant.sowOutdoors).not.toBeNull();
      }
    }
  });

  it('deutsche Namen sind eindeutig (Suche und Auswahl bleiben verständlich)', async () => {
    const library = await loadSystemLibrary();
    const names = library.plants.map((plant) => normalizeSearch(plant.names.de));
    expect(new Set(names).size).toBe(names.length);
  });

  it('Ablaufwerte (0.4) nennen nur vorhandene Pflanzen; Pikieren nur bei Vorkultur', async () => {
    const { systemTimings } = await import('./data');
    const library = await loadSystemLibrary();
    const byKey = new Map(library.plants.map((plant) => [plant.key, plant]));
    for (const [key, [prickOut]] of Object.entries(systemTimings)) {
      expect(byKey.has(key), key).toBe(true);
      if (prickOut !== null) expect(byKey.get(key)?.sowIndoors, key).not.toBeNull();
    }
    expect(byKey.get('tomato')).toMatchObject({
      prickOutDays: 14,
      plantOutDays: 35,
      harvestDays: 60,
    });
  });
});

describe('Auflösen', () => {
  it('eigene Angabe überschreibt den Bibliothekswert feldweise; null = Bibliothekswert', () => {
    const library = resolveLibrary({
      system: tinySystem,
      overrides: [override({ systemKey: 'carrot', harvest: [9, 10], sowingDepthCm: null })],
      plants: [],
      locale: 'de',
    });
    const carrot = library.byRef.get(systemRef('carrot'));
    expect(carrot?.values).toMatchObject({ name: 'Möhre', harvest: [9, 10], sowingDepthCm: 1 });
    expect(carrot?.origins).toMatchObject({ harvest: 'override', sowingDepthCm: 'system' });
    expect(carrot?.origins.germinationDays).toBeUndefined();
  });

  it('Sorte erbt von der Art samt Überschreibung, Name und Synonyme nicht', () => {
    const variety = own({
      id: idFor('nantaise'),
      kind: 'variety',
      parent: systemRef('carrot'),
      name: 'Nantaise 2',
      harvest: [6, 7],
    });
    const library = resolveLibrary({
      system: tinySystem,
      overrides: [override({ systemKey: 'carrot', seedViabilityYears: 4 })],
      plants: [variety],
      locale: 'en',
    });
    const resolved = library.byRef.get(variety.id);
    expect(resolved?.values).toMatchObject({
      name: 'Nantaise 2',
      synonyms: null,
      harvest: [6, 7],
      seedViabilityYears: 4,
      family: 'Apiaceae',
    });
    expect(resolved?.origins).toMatchObject({ harvest: 'own', family: 'inherited' });
    expect(library.varietiesOf(systemRef('carrot')).map((plant) => plant.ref)).toEqual([
      variety.id,
    ]);
  });

  it('Sorte einer gelöschten eigenen Art bleibt sichtbar und erbt weiter', () => {
    const species = own({ id: idFor('sp'), kind: 'species', name: 'Haferwurzel', deletedAt: now });
    const variety = own({
      id: idFor('variety'),
      kind: 'variety',
      parent: species.id,
      name: 'Mammoth',
    });
    const library = resolveLibrary({
      system: tinySystem,
      overrides: [],
      plants: [variety, species],
      locale: 'de',
    });
    expect(library.list.map((plant) => plant.values.name)).toEqual(['Mammoth', 'Möhre']);
    expect(library.byRef.get(species.id)?.deleted).toBe(true);
    expect(library.byRef.get(variety.id)?.missing).toBe(false);
  });

  it('fehlende Art und entfernter Systemeintrag bleiben sichtbar und gekennzeichnet', () => {
    const variety = own({
      id: idFor('lost'),
      kind: 'variety',
      parent: '019b0000-0000-7000-8000-00000000ffff',
      name: 'Waise',
    });
    const library = resolveLibrary({
      system: tinySystem,
      overrides: [override({ systemKey: 'old-entry', note: 'Eigene Notiz' })],
      plants: [variety],
      locale: 'de',
    });
    expect(library.byRef.get(variety.id)?.missing).toBe(true);
    expect(library.byRef.get(systemRef('old-entry'))).toMatchObject({
      missing: true,
      values: { name: 'old-entry', note: 'Eigene Notiz' },
    });
  });

  it('Sorte, die auf sich selbst zeigt, führt nicht in eine Endlosschleife', () => {
    const a = own({ id: idFor('a'), kind: 'variety', parent: idFor('bb'), name: 'A' });
    const b = own({ id: idFor('bb'), kind: 'variety', parent: idFor('a'), name: 'B' });
    const library = resolveLibrary({
      system: tinySystem,
      overrides: [],
      plants: [a, b],
      locale: 'de',
    });
    expect(library.list).toHaveLength(3);
  });
});

describe('Suche', () => {
  const variety = own({
    id: idFor('x'),
    kind: 'variety',
    parent: systemRef('carrot'),
    name: 'Rodelika',
  });
  const library = resolveLibrary({
    system: tinySystem,
    overrides: [],
    plants: [variety],
    locale: 'de',
  });
  const find = (query: string) =>
    library.list.filter((plant) => matchesSearch(plant, query)).map((plant) => plant.values.name);

  it('findet ohne Umlaute, Groß-/Kleinschreibung, über Synonyme und andere Sprache', () => {
    expect(find('mohre')).toEqual(['Möhre', 'Rodelika']);
    expect(find('KAROTTE')).toEqual(['Möhre', 'Rodelika']);
    expect(find('carrot')).toEqual(['Möhre', 'Rodelika']);
    expect(find('daucus')).toEqual(['Möhre', 'Rodelika']);
    expect(find('rodelika')).toEqual(['Rodelika']);
    expect(find('möhre rodel')).toEqual(['Rodelika']);
    expect(find('tomate')).toEqual([]);
  });

  it('ß und Akzente', () => {
    expect(normalizeSearch('Strauß')).toBe('strauss');
    expect(normalizeSearch('Mâche')).toBe('mache');
  });
});

describe('Schreibaktionen', () => {
  it('Überschreibung: stabile, gültige ID je Arbeitsbereich und Eintrag', async () => {
    const id = await overrideId(ws, 'carrot');
    expect(idSchema.safeParse(id).success).toBe(true);
    expect(await overrideId(ws, 'carrot')).toBe(id);
    expect(await overrideId(ws, 'tomato')).not.toBe(id);
    expect(await overrideId('019b0000-0000-7000-8000-000000000002', 'carrot')).not.toBe(id);
  });

  it('setzen, ändern, zurücksetzen; nur gesetzte Felder bei der Anlage', async () => {
    const db = newDatabase('aktionen');
    const repo = new TestRepository(db);
    const garden = await repo.createWorkspace('Garten');
    await setSystemPlantFields(repo, garden.id, 'carrot', { harvest: [9], note: null });
    const id = await overrideId(garden.id, 'carrot');
    const created = (await db.outbox.toArray()).find((op) => op.entityId === id);
    expect(created?.payload).not.toHaveProperty('note');
    expect(created?.payload).toMatchObject({ harvest: [9], systemKey: 'carrot' });
    await setSystemPlantFields(repo, garden.id, 'carrot', { harvest: null, note: 'Früh säen' });
    expect(await db.plantOverrides.get(id)).toMatchObject({ harvest: null, note: 'Früh säen' });
    // Nur Zurücksetzen ohne vorhandene Überschreibung: keine Operation.
    const before = await db.outbox.count();
    await setSystemPlantFields(repo, garden.id, 'tomato', { harvest: null });
    expect(await db.outbox.count()).toBe(before);
    db.close();
    await db.delete();
  });

  it('prüft Name, Art/Sorte und Werte mit verständlichem Fehler', async () => {
    const db = newDatabase('pruefung');
    const repo = new TestRepository(db);
    const garden = await repo.createWorkspace('Garten');
    const fail = (promise: Promise<unknown>) =>
      promise.then(
        () => 'ok',
        (error: unknown) => (error instanceof DomainError ? error.code : String(error)),
      );
    expect(
      await fail(
        createPlant(repo, garden.id, { kind: 'species', parent: null, fields: { name: ' ' } }),
      ),
    ).toBe('invalid');
    expect(
      await fail(
        createPlant(repo, garden.id, { kind: 'variety', parent: null, fields: { name: 'X' } }),
      ),
    ).toBe('invalid');
    expect(
      await fail(
        createPlant(repo, garden.id, {
          kind: 'species',
          parent: systemRef('carrot'),
          fields: { name: 'X' },
        }),
      ),
    ).toBe('invalid');
    const plant = await createPlant(repo, garden.id, {
      kind: 'species',
      parent: null,
      fields: { name: 'Haferwurzel', sowOutdoors: [4, 3, 3] },
    });
    expect(plant.sowOutdoors).toEqual([3, 4]);
    expect(await fail(updatePlant(repo, garden.id, plant.id, { name: null }))).toBe('invalid');
    expect(await fail(updatePlant(repo, garden.id, plant.id, { sowingDepthCm: -1 }))).toBe(
      'invalid',
    );
    expect(
      await fail(updatePlant(repo, garden.id, plant.id, { germinationDays: { min: 9, max: 3 } })),
    ).toBe('invalid');
    expect(await db.outbox.count()).toBe(2);
    db.close();
    await db.delete();
  });
});

describe('Abgleich der Bibliothek zwischen zwei Geräten', () => {
  async function twoDevices() {
    const provider = new FakeProvider();
    const dbA = newDatabase('A');
    const garden = await new TestRepository(dbA).createWorkspace('Garten');
    const a = createDevice({ name: 'A', provider, workspaceId: garden.id, db: dbA });
    const b = createDevice({ name: 'B', provider, workspaceId: garden.id, clockOffset: 5000 });
    devices.push(a, b);
    await link(a.db, garden.id);
    await a.engine.sync();
    await link(b.db, garden.id);
    await b.engine.sync();
    return { a, b, garden };
  }

  it('beide Geräte überschreiben gleichzeitig verschiedene Felder: beide Angaben bleiben', async () => {
    const { a, b, garden } = await twoDevices();
    await setSystemPlantFields(a.repo, garden.id, 'carrot', { harvest: [9] });
    await setSystemPlantFields(b.repo, garden.id, 'carrot', { note: 'Sandiger Boden' });
    await a.engine.sync();
    await b.engine.sync();
    await a.engine.sync();
    const id = await overrideId(garden.id, 'carrot');
    for (const device of [a, b]) {
      expect(await device.db.plantOverrides.get(id)).toMatchObject({
        harvest: [9],
        note: 'Sandiger Boden',
      });
    }
    expect(await digest(a.db, garden.id)).toBe(await digest(b.db, garden.id));
  });

  it('gleiches Feld gleichzeitig: spätere Änderung gewinnt, Konflikt sichtbar', async () => {
    const { a, b, garden } = await twoDevices();
    await setSystemPlantFields(a.repo, garden.id, 'carrot', { note: 'A' });
    await a.engine.sync();
    await b.engine.sync();
    await setSystemPlantFields(a.repo, garden.id, 'carrot', { note: 'A2' });
    await setSystemPlantFields(b.repo, garden.id, 'carrot', { note: 'B2' });
    await a.engine.sync();
    const result = await b.engine.sync();
    await a.engine.sync();
    const id = await overrideId(garden.id, 'carrot');
    const [noteA, noteB] = await Promise.all(
      [a, b].map(async (device) => (await device.db.plantOverrides.get(id))?.note),
    );
    expect(noteA).toBe(noteB);
    expect(noteB).toBe('B2'); // B hat die spätere Uhr
    expect(result.conflicts.length + (await a.db.conflicts.count())).toBeGreaterThan(0);
  });

  it('eigene Sorte von A erscheint auf B; Löschen gewinnt gegen gleichzeitiges Bearbeiten', async () => {
    const { a, b, garden } = await twoDevices();
    const plant = await createPlant(a.repo, garden.id, {
      kind: 'variety',
      parent: systemRef('carrot'),
      fields: { name: 'Rodelika' },
    });
    await a.engine.sync();
    await b.engine.sync();
    expect((await b.db.plants.get(plant.id))?.name).toBe('Rodelika');

    await deletePlant(a.repo, garden.id, plant.id);
    await updatePlant(b.repo, garden.id, plant.id, { note: 'Sehr süß' });
    await a.engine.sync();
    await b.engine.sync();
    await a.engine.sync();
    for (const device of [a, b]) {
      expect((await device.db.plants.get(plant.id))?.deletedAt).not.toBeNull();
    }
    expect(await digest(a.db, garden.id)).toBe(await digest(b.db, garden.id));
  });
});

describe('Sicherung', () => {
  it('nimmt Überschreibungen, eigene Pflanzen und Kategorien im Rundlauf mit', async () => {
    const db = newDatabase('sicherung-quelle');
    const repo = new TestRepository(db);
    const garden = await repo.createWorkspace('Garten');
    await setSystemPlantFields(repo, garden.id, 'carrot', { note: 'Sandig' });
    const variety = await createPlant(repo, garden.id, {
      kind: 'variety',
      parent: systemRef('carrot'),
      fields: { name: 'Rodelika' },
    });
    const parsed = await readBackup((await exportBackup(db, { appVersion: 'test' })).blob);
    expect(parsed.preview.workspaces[0]?.items).toBe(2);
    const target = newDatabase('sicherung-ziel');
    await restoreBackup(target, parsed);
    expect(await target.plants.get(variety.id)).toEqual(variety);
    expect((await target.plantOverrides.get(await overrideId(garden.id, 'carrot')))?.note).toBe(
      'Sandig',
    );
    for (const database of [db, target]) {
      database.close();
      await database.delete();
    }
  });
});
