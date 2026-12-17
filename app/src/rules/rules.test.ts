import { afterEach, describe, expect, it } from 'vitest';
import { addEvent, startCultivation, type StartInput } from '../cultivation/actions';
import type { SeedlyDatabase } from '../data/db';
import { entityDefinitions } from '../data/entities';
import { DomainError } from '../data/repository';
import { plantSchema } from '../library/model';
import { resolveLibrary } from '../library/resolve';
import type { SystemLibrary } from '../library/system';
import { normalizeOperation } from '../sync/apply';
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
import { completeTask } from '../tasks/actions';
import type { FollowUpOptions } from '../tasks/rules';
import { followUpOf, type PlantTimes } from '../tasks/sequences';
import {
  createRule,
  deleteRule,
  setRuleEnabled,
  setSequenceEnabled,
  updateRule,
  type RuleInput,
} from './actions';
import { desiredTasksOf, plantInfoOf, ruleApplies, type PlantInfo } from './engine';
import { ruleBatchSize, runRules } from './runner';
import type { Rule } from './model';

// 0.4 Schritt 1: Ablaufwerte je Pflanze und eigene Regeln (E3, E8).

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

const today = '2026-05-01';
const tomatoInfo: PlantInfo = { refs: ['system:tomato'], categories: ['vegetable', 'nightshade'] };
const carrotInfo: PlantInfo = { refs: ['system:carrot'], categories: ['vegetable', 'root'] };
const plants = (ref: string | null): PlantInfo | null =>
  ref === 'system:tomato' ? tomatoInfo : ref === 'system:carrot' ? carrotInfo : null;

async function single(name: string) {
  const db = newDatabase(name);
  databases.push(db);
  const repo = new TestRepository(db);
  const ws = (await repo.createWorkspace('Garten')).id;
  return { db, repo, ws };
}

const planting = (plantRef: string, extra: Partial<StartInput> = {}): StartInput => ({
  plantRef,
  label: null,
  areaId: null,
  start: 'planned',
  occurredOn: today,
  count: 6,
  approximate: false,
  lotId: null,
  lotAmount: null,
  note: null,
  ...extra,
});

const fertilize: RuleInput = {
  name: 'Tomaten düngen',
  enabled: true,
  trigger: 'plant-out',
  scope: 'plant',
  scopeRef: 'system:tomato',
  taskKind: 'fertilize',
  title: null,
  mode: 'once',
  offsetDays: 14,
  windowDays: 7,
  everyDays: null,
  untilKind: null,
};

const watering: RuleInput = {
  name: null,
  enabled: true,
  trigger: 'plant-out',
  scope: 'all',
  scopeRef: null,
  taskKind: 'water',
  title: null,
  mode: 'repeat',
  offsetDays: 0,
  windowDays: null,
  everyDays: 3,
  untilKind: 'harvest',
};

async function ruleTasks(db: SeedlyDatabase, groupId: string) {
  return (await db.tasks.where('groupId').equals(groupId).toArray())
    .filter((task) => task.deletedAt === null && task.origin === 'rule')
    .sort((a, b) => a.due.localeCompare(b.due));
}

async function fail(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (error) {
    if (error instanceof DomainError) return error.code;
    throw error;
  }
  return 'ok';
}

describe('Ablaufwerte je Pflanze (E3)', () => {
  const base: PlantTimes = {
    germinationDays: { min: 6, max: 12 },
    plantOut: [5, 6],
    harvest: [7, 8, 9],
    prickOutDays: null,
    plantOutDays: null,
    harvestDays: null,
  };
  const sow = { id: 's', kind: 'sow-indoor' as const, occurredOn: '2026-03-01', deletedAt: null };
  const germ = { id: 'g', kind: 'germination' as const, occurredOn: '2026-03-08' };

  it('Pikieren nach eigenem Wert, Fenster wie bisher 14 Tage', () => {
    expect(followUpOf(germ, [sow], { ...base, prickOutDays: 10 })).toEqual({
      kind: 'prick-out',
      earliest: null,
      due: '2026-03-18',
      latest: '2026-04-01',
    });
  });

  it('Auspflanzen und Ernte: eigener Wert ohne Monate ergibt einen Termin ohne Fenster', () => {
    const prick = { id: 'p', kind: 'prick-out' as const, occurredOn: '2026-03-20' };
    const noMonths = { ...base, plantOut: null, harvest: null };
    expect(followUpOf(prick, [sow], noMonths)).toBeNull();
    expect(followUpOf(prick, [sow], { ...noMonths, plantOutDays: 30 })).toEqual({
      kind: 'plant-out',
      earliest: null,
      due: '2026-04-19',
      latest: null,
    });
    // Mit Monaten: frühestens nach dem Wert, im Monatsfenster.
    expect(followUpOf(prick, [sow], { ...base, plantOutDays: 50 })).toMatchObject({
      due: '2026-05-09',
      latest: '2026-06-30',
    });
    const planted = { id: 'o', kind: 'plant-out' as const, occurredOn: '2026-05-15' };
    expect(followUpOf(planted, [sow], { ...base, harvestDays: 60 })).toMatchObject({
      kind: 'harvest',
      due: '2026-07-14',
    });
  });

  it('abgeschaltete Schritte werden übersprungen und vom erwarteten Termin weitergerechnet', () => {
    const times = { ...base, plantOut: null, prickOutDays: 14, plantOutDays: 28 };
    // Ohne Pikieren: Auspflanzen ab Keimung + 14 + 28 Tage.
    expect(followUpOf(germ, [sow], times, ['prick-out'])).toMatchObject({
      kind: 'plant-out',
      due: '2026-04-19',
    });
    // Ohne Keimkontrolle: nach der Aussaat gleich Pikieren (ab erwarteter Keimung, Tag 6).
    expect(followUpOf(sow, [], times, ['germination'])).toMatchObject({
      kind: 'prick-out',
      due: '2026-03-21',
    });
    expect(followUpOf(sow, [], times, ['germination', 'prick-out', 'plant-out'])).toMatchObject({
      kind: 'harvest',
    });
  });

  it('Feste Abläufe je Arbeitsbereich abschalten; die Aussaat legt dann den nächsten Schritt an', async () => {
    const { db, repo, ws } = await single('rules-sequence-off');
    await setSequenceEnabled(repo, ws, 'germination', false);
    expect((await db.workspaces.get(ws))?.disabledSequences).toEqual(['germination']);
    const follow: FollowUpOptions = {
      today: '2026-03-01',
      times: { ...base, prickOutDays: 14 },
      disabled: ['germination'],
    };
    const group = await startCultivation(
      repo,
      ws,
      planting('system:tomato', { start: 'sow-indoor', occurredOn: '2026-03-01', count: 10 }),
      follow,
    );
    const tasks = await db.tasks.where('groupId').equals(group.id).toArray();
    expect(tasks).toMatchObject([{ kind: 'prick-out', due: '2026-03-21', origin: 'sequence' }]);
    await setSequenceEnabled(repo, ws, 'germination', true);
    expect((await db.workspaces.get(ws))?.disabledSequences).toEqual([]);
  });

  it('Sorte erbt Ablaufwerte der Art; ältere gespeicherte Pflanzen ohne die Felder sind gültig', () => {
    const system: SystemLibrary = {
      version: 't',
      source: { de: 'Test', en: 'Test' },
      plants: [],
    };
    const old = {
      id: '019b0000-0000-7000-8000-0000000000a1',
      workspaceId: '019b0000-0000-7000-8000-0000000000a0',
      kind: 'species',
      parent: null,
      ...Object.fromEntries(
        [
          'name',
          'synonyms',
          'botanicalName',
          'family',
          'categories',
          'lifespan',
          'sowIndoors',
          'sowOutdoors',
          'plantOut',
          'harvest',
          'germinationTempC',
          'germinationDays',
          'sowingDepthCm',
          'spacingCm',
          'light',
          'hardiness',
          'seedViabilityYears',
          'note',
        ].map((field) => [field, null]),
      ),
      name: 'Gurke',
      categories: ['vegetable'],
      createdAt: 1,
      updatedAt: 1,
      deletedAt: null,
    };
    const species = plantSchema.parse({ ...old, prickOutDays: 12 });
    expect(plantSchema.parse(old)).not.toHaveProperty('prickOutDays');
    const variety = plantSchema.parse({
      ...old,
      id: '019b0000-0000-7000-8000-0000000000a2',
      kind: 'variety',
      parent: species.id,
      name: 'Gurke Sorte',
      categories: null,
    });
    const library = resolveLibrary({
      system,
      overrides: [],
      plants: [species, variety],
      locale: 'de',
    });
    const resolved = library.byRef.get(variety.id);
    expect(resolved?.values.prickOutDays).toBe(12);
    expect(resolved?.origins.prickOutDays).toBe('inherited');
    expect(plantInfoOf(library, variety.id)).toEqual({
      refs: [variety.id, species.id],
      categories: ['vegetable'],
    });
  });

  it('Teiländerung einer Pflanze setzt fehlende neue Felder nicht auf null (Abgleich)', () => {
    const op = normalizeOperation(
      {
        operationId: '019b0000-0000-7000-8000-0000000000b1',
        workspaceId: '019b0000-0000-7000-8000-0000000000a0',
        entityType: 'plant',
        entityId: '019b0000-0000-7000-8000-0000000000a1',
        action: 'update',
        payload: { name: 'Neu', updatedAt: 5 },
        hlc: '0000000000001:0000:dev',
        deviceId: 'dev',
        schemaVersion: 3,
        createdAt: 5,
      } as never,
      entityDefinitions,
    );
    expect(op.payload).toEqual({ name: 'Neu', updatedAt: 5 });
  });
});

describe('Eigene Regeln (E3, E8)', () => {
  it('Geltung: alle, Pflanze samt Sorten, Kategorie', () => {
    const rule = { scope: 'plant', scopeRef: 'system:tomato' } as Rule;
    expect(ruleApplies(rule, tomatoInfo)).toBe(true);
    expect(ruleApplies(rule, { refs: ['own-variety', 'system:tomato'], categories: [] })).toBe(
      true,
    );
    expect(ruleApplies(rule, carrotInfo)).toBe(false);
    expect(ruleApplies(rule, null)).toBe(false);
    expect(ruleApplies({ scope: 'category', scopeRef: 'root' } as Rule, carrotInfo)).toBe(true);
    expect(ruleApplies({ scope: 'all', scopeRef: null } as Rule, null)).toBe(true);
  });

  it('Formular wird geprüft: Pflanze bei Geltung „Pflanze“, Abstand bei Wiederholung, Titel bei „sonstiges“', async () => {
    const { repo, ws } = await single('rules-validate');
    expect(await fail(createRule(repo, ws, { ...fertilize, scopeRef: null }))).toBe('invalid');
    expect(await fail(createRule(repo, ws, { ...watering, everyDays: null }))).toBe('invalid');
    expect(await fail(createRule(repo, ws, { ...watering, taskKind: 'other' }))).toBe('invalid');
    const rule = await createRule(repo, ws, { ...watering, windowDays: 3, scopeRef: 'x' });
    expect(rule).toMatchObject({ windowDays: null, scopeRef: null, version: 1 });
  });

  it('einmalig nach Ereignis: Aufgabe mit Fenster, nur für passende Pflanzen, auch für laufende Gruppen', async () => {
    const { db, repo, ws } = await single('rules-once');
    const tomato = await startCultivation(repo, ws, planting('system:tomato'));
    const carrot = await startCultivation(repo, ws, planting('system:carrot'));
    // Vor der Regel ausgepflanzt: Die neue Regel wirkt trotzdem (Fenster noch nicht vorbei).
    await addEvent(repo, ws, tomato.id, { kind: 'plant-out', occurredOn: '2026-04-25' });
    await addEvent(repo, ws, carrot.id, { kind: 'plant-out', occurredOn: '2026-04-25' });
    const rule = await createRule(repo, ws, fertilize);
    expect(await runRules(repo, ws, today, plants)).toEqual({ created: 1, ended: 0 });
    expect(await ruleTasks(db, tomato.id)).toMatchObject([
      {
        kind: 'fertilize',
        due: '2026-05-09',
        latest: '2026-05-16',
        ruleId: rule.id,
        ruleVersion: 1,
        status: 'planned',
      },
    ]);
    expect(await ruleTasks(db, carrot.id)).toEqual([]);
    // Zweiter Lauf: nichts Neues.
    expect(await runRules(repo, ws, today, plants)).toEqual({ created: 0, ended: 0 });
    // Abgelaufenes Fenster: keine Aufgabe.
    const old = await startCultivation(repo, ws, planting('system:tomato'));
    await addEvent(repo, ws, old.id, { kind: 'plant-out', occurredOn: '2026-03-01' });
    await runRules(repo, ws, today, plants);
    expect(await ruleTasks(db, old.id)).toEqual([]);
  });

  it('wiederholt: alle 3 Tage bis zum Horizont, endet mit der Ernte; Gießen erledigt nur fällige', async () => {
    const { db, repo, ws } = await single('rules-repeat');
    const group = await startCultivation(repo, ws, planting('system:carrot'));
    await addEvent(repo, ws, group.id, { kind: 'plant-out', occurredOn: '2026-04-29' });
    await createRule(repo, ws, watering);
    await runRules(repo, ws, today, plants);
    // Ab 29.04. alle 3 Tage; angelegt von heute (01.05.) bis 15.05.
    expect((await ruleTasks(db, group.id)).map((task) => task.due)).toEqual([
      '2026-05-02',
      '2026-05-05',
      '2026-05-08',
      '2026-05-11',
      '2026-05-14',
    ]);
    // Gießen am 02.05. erledigt nur die fällige Aufgabe, nicht die künftigen.
    await addEvent(repo, ws, group.id, { kind: 'water', occurredOn: '2026-05-02' });
    const after = await ruleTasks(db, group.id);
    expect(after.filter((task) => task.status === 'done').map((task) => task.due)).toEqual([
      '2026-05-02',
    ]);
    // Ernte am 09.05.: offene Termine ab dann entfallen (übersprungen), davor bleiben.
    await addEvent(repo, ws, group.id, { kind: 'harvest', occurredOn: '2026-05-09' });
    expect(await runRules(repo, ws, today, plants)).toEqual({ created: 0, ended: 2 });
    expect((await ruleTasks(db, group.id)).map((task) => [task.due, task.status] as const)).toEqual(
      [
        ['2026-05-02', 'done'],
        ['2026-05-05', 'planned'],
        ['2026-05-08', 'planned'],
        ['2026-05-11', 'skipped'],
        ['2026-05-14', 'skipped'],
      ],
    );
    // Am nächsten Tag kommt nichts mehr hinzu.
    expect(await runRules(repo, ws, '2026-05-10', plants)).toEqual({ created: 0, ended: 0 });
  });

  it('Regeländerung: neue Version, offene künftige Aufgaben neu, erledigte bleiben; Abschalten und Löschen räumen auf', async () => {
    const { db, repo, ws } = await single('rules-update');
    const group = await startCultivation(repo, ws, planting('system:tomato'));
    await addEvent(repo, ws, group.id, { kind: 'plant-out', occurredOn: '2026-04-29' });
    const rule = await createRule(repo, ws, watering);
    await runRules(repo, ws, today, plants);
    const [first] = await ruleTasks(db, group.id);
    await completeTask(repo, ws, first?.id ?? '', { occurredOn: '2026-05-02' });
    await updateRule(repo, ws, rule.id, { ...watering, everyDays: 7 }, today);
    expect((await db.rules.get(rule.id))?.version).toBe(2);
    await runRules(repo, ws, today, plants);
    const tasks = await ruleTasks(db, group.id);
    expect(tasks.map((task) => [task.due, task.status, task.ruleVersion])).toEqual([
      ['2026-05-02', 'done', 1],
      ['2026-05-06', 'planned', 2],
      ['2026-05-13', 'planned', 2],
    ]);
    // Unveränderte Angaben: keine neue Version.
    await updateRule(repo, ws, rule.id, { ...watering, everyDays: 7 }, today);
    expect((await db.rules.get(rule.id))?.version).toBe(2);

    await setRuleEnabled(repo, ws, rule.id, false, today);
    await runRules(repo, ws, today, plants);
    expect((await ruleTasks(db, group.id)).map((task) => task.status)).toEqual(['done']);
    await setRuleEnabled(repo, ws, rule.id, true, today);
    await runRules(repo, ws, today, plants);
    expect(await ruleTasks(db, group.id)).toHaveLength(3);
    await deleteRule(repo, ws, rule.id, today);
    await runRules(repo, ws, today, plants);
    expect((await ruleTasks(db, group.id)).map((task) => task.status)).toEqual(['done']);
  });

  it('gelöschte Regelaufgabe wird nicht wieder angelegt; Ereignis löschen entfernt offene', async () => {
    const { db, repo, ws } = await single('rules-delete-task');
    const group = await startCultivation(repo, ws, planting('system:tomato'));
    const planted = await addEvent(repo, ws, group.id, {
      kind: 'plant-out',
      occurredOn: '2026-04-25',
    });
    await createRule(repo, ws, fertilize);
    await runRules(repo, ws, today, plants);
    const [task] = await ruleTasks(db, group.id);
    await repo.mutate((ctx) => ctx.remove('task', ws, task?.id ?? ''));
    expect(await runRules(repo, ws, today, plants)).toEqual({ created: 0, ended: 0 });
    const { deleteEvent } = await import('../cultivation/actions');
    await deleteEvent(repo, ws, planted.id);
    expect(await ruleTasks(db, group.id)).toEqual([]);
  });

  it('großer Nachtrag wird in Paketen geschrieben und ist vollständig', async () => {
    const { db, repo, ws } = await single('rules-batches');
    const count = ruleBatchSize + 10;
    for (let i = 0; i < count; i++) {
      const group = await startCultivation(repo, ws, planting('system:carrot'));
      await addEvent(repo, ws, group.id, { kind: 'plant-out', occurredOn: '2026-04-25' });
    }
    await createRule(repo, ws, { ...fertilize, scope: 'all', scopeRef: null });
    const before = await db.outbox.count();
    expect(await runRules(repo, ws, today, plants)).toEqual({ created: count, ended: 0 });
    // Jede Aufgabe genau eine Operation; ein zweiter Lauf legt nichts mehr an.
    expect((await db.outbox.count()) - before).toBe(count);
    expect(await runRules(repo, ws, today, plants)).toEqual({ created: 0, ended: 0 });
  });

  it('Testlauf: dieselbe Berechnung ohne Datenbank', () => {
    const rule = {
      ...watering,
      id: 'r',
      workspaceId: 'w',
      version: 1,
      createdAt: 1,
      updatedAt: 1,
      deletedAt: null,
    } as Rule;
    const events = [
      { id: 'e1', kind: 'plant-out' as const, occurredOn: '2026-04-29', deletedAt: null },
    ];
    expect(desiredTasksOf(rule, 'g', events, null, today).map((task) => task.due)).toHaveLength(5);
    expect(
      desiredTasksOf(
        rule,
        'g',
        [...events, { id: 'e2', kind: 'close', occurredOn: '2026-05-01', deletedAt: null }],
        null,
        today,
      ),
    ).toEqual([]);
  });
});

describe('Regeln über zwei Geräte', () => {
  it('beide Geräte führen die Regeln aus: nach dem Abgleich keine doppelten Aufgaben', async () => {
    const provider = new FakeProvider();
    const dbA = newDatabase('rules-A');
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
    const group = await startCultivation(a.repo, ws, planting('system:tomato'));
    await addEvent(a.repo, ws, group.id, { kind: 'plant-out', occurredOn: '2026-04-29' });
    await createRule(a.repo, ws, watering);
    await createRule(a.repo, ws, fertilize);
    await syncAll();
    await runRules(a.repo, ws, today, plants);
    await runRules(b.repo, ws, today, plants);
    await syncAll();
    const tasksA = await ruleTasks(a.db, group.id);
    expect(tasksA).toHaveLength(6);
    expect(await ruleTasks(b.db, group.id)).toHaveLength(6);
    expect(await digest(a.db, ws)).toBe(await digest(b.db, ws));
  });
});
