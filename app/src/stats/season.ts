import { harvestTotals, type HarvestTotals } from '../cultivation/harvest';
import { summarizeGroups, type GroupSummary } from '../cultivation/lifecycle';
import type { CultivationEvent, CultivationGroup, IndividualPlant } from '../cultivation/model';
import type { GerminationTest, Lot } from '../inventory/model';
import { germinationRate } from '../inventory/stock';
import type { PlanEntry, PlanStatus } from '../planning/model';
import type { Task } from '../tasks/model';

// Statistik einer Saison (0.5 Schritt 3, E4/E7/E8). Rein aus den Daten berechnet, nie gespeichert.
// Saison = Gartenjahr: Eine Gruppe zählt zur Saison ihres Beginns (erstes Ereignis), Ernten,
// Verluste und Keimtests zur Saison ihres Datums, Aufgaben zur Saison ihres Termins, Planeinträge
// zu ihrer Saison. Gelöschte Gruppen, Ereignisse, Aufgaben, Planeinträge und Keimtests zählen
// nicht. Erträge werden nur je Einheit summiert (harvestTotals).

export interface StatsInput {
  season: number;
  /** Heutiges Gartendatum (für „überfällig“). */
  today: string;
  /** Alle Gruppen, Ereignisse und Einzelpflanzen des Arbeitsbereichs, auch gelöschte. */
  groups: readonly CultivationGroup[];
  events: readonly CultivationEvent[];
  plants: readonly IndividualPlant[];
  plans: readonly PlanEntry[];
  tasks: readonly Task[];
  lots: readonly Lot[];
  tests: readonly GerminationTest[];
  /** Name einer Pflanze der Bibliothek. */
  plantName: (ref: string) => string;
  /** Anzeigename einer Charge. */
  lotName: (lot: Lot) => string;
  /** Wirksame Fläche (gelöschte Flächen: nächster aktiver Vorfahre); null = keine. */
  areaOf: (areaId: string | null) => { id: string; name: string } | null;
}

export interface YieldRow {
  /** Pflanze: `plantRef` bzw. `label:<Bezeichnung>`; Fläche: ID bzw. `none`. */
  key: string;
  name: string;
  totals: HarvestTotals;
}

export interface Rate {
  sown: number;
  germinated: number;
  /** Prozent, gerundet. */
  rate: number;
}

export interface PlantGermination extends Rate {
  key: string;
  name: string;
  groups: number;
}

export interface LotGermination {
  lotId: string;
  name: string;
  /** Aus Aussaaten der Saison (Gruppen mit gesäter und gekeimter Anzahl). */
  sowing: (Rate & { groups: number }) | null;
  /** Abgeschlossene Keimtests der Saison zusammen. */
  test: { tested: number; germinated: number; rate: number; tests: number } | null;
  /** Angabe des Herstellers (E9). */
  manufacturer: number | null;
}

export interface LossRow {
  key: string;
  name: string;
  /** Verlorene Pflanzen (Summe der Verluste der Saison). */
  lost: number;
  /** Verlust-Ereignisse. */
  events: number;
}

export interface PlanRow {
  entryId: string;
  name: string;
  target: number;
  status: PlanStatus;
  /** Erreichte Pflanzen (aktuelle Anzahl der gestarteten Gruppe); null = unbekannt. */
  achieved: number | null;
  approximate: boolean;
}

export interface TaskStats {
  total: number;
  done: number;
  /** Erledigt bis zum spätesten Termin (ohne Fenster: bis zum Termin). */
  onTime: number;
  skipped: number;
  open: number;
  /** Offen und nach dem spätesten Termin. */
  overdue: number;
}

export interface SeasonStats {
  season: number;
  /** Keine Daten in dieser Saison. */
  empty: boolean;
  /** Anbaugruppen, die in der Saison begonnen haben. */
  groups: number;
  harvest: HarvestTotals;
  yieldByPlant: YieldRow[];
  yieldByArea: YieldRow[];
  germinationByPlant: PlantGermination[];
  germinationByLot: LotGermination[];
  losses: LossRow[];
  lostTotal: number;
  plan: {
    rows: PlanRow[];
    target: number;
    /** Summe der bekannten erreichten Anzahlen. */
    achieved: number;
    approximate: boolean;
    started: number;
    discarded: number;
  };
  tasks: TaskStats;
}

const yearOf = (date: string | null) => (date === null ? null : Number(date.slice(0, 4)));

export const noAreaKey = 'none';

/** Schlüssel und Name der Pflanze einer Gruppe (eigene Bezeichnung, wenn ohne Bibliothek). */
function plantOf(group: CultivationGroup, input: StatsInput): { key: string; name: string } {
  if (group.plantRef) return { key: group.plantRef, name: input.plantName(group.plantRef) };
  const label = group.label ?? '?';
  return { key: `label:${label}`, name: label };
}

function byName<T extends { name: string; key?: string }>(locale = 'de') {
  const collator = new Intl.Collator(locale, { sensitivity: 'base', numeric: true });
  return (a: T, b: T) =>
    collator.compare(a.name, b.name) || (a.key ?? '').localeCompare(b.key ?? '');
}

/** Gewicht absteigend, dann Name: das Ertragreichste zuerst. */
function byWeight(a: YieldRow, b: YieldRow): number {
  return (b.totals.weight?.value ?? 0) - (a.totals.weight?.value ?? 0) || byName<YieldRow>()(a, b);
}

function group<T>(map: Map<string, T[]>, key: string, value: T) {
  const list = map.get(key);
  if (list) list.push(value);
  else map.set(key, [value]);
}

export function seasonStats(input: StatsInput): SeasonStats {
  const { season } = input;
  const groups = input.groups.filter((entry) => entry.deletedAt === null);
  const groupById = new Map(groups.map((entry) => [entry.id, entry]));
  const events = input.events.filter(
    (event) => event.deletedAt === null && groupById.has(event.groupId),
  );
  const plants = input.plants.filter((plant) => plant.deletedAt === null);
  const plantById = new Map(plants.map((plant) => [plant.id, plant]));
  const summaries = summarizeGroups(groups, events, plants);
  const seasonGroups = groups.filter(
    (entry) => yearOf(summaries.get(entry.id)?.startedOn ?? null) === season,
  );
  const inSeason = events.filter((event) => yearOf(event.occurredOn) === season);

  // Ertrag (E7): je Pflanze und je Fläche.
  const harvests = inSeason.filter((event) => event.kind === 'harvest');
  const harvestsOfPlant = new Map<string, CultivationEvent[]>();
  const harvestsOfArea = new Map<string, CultivationEvent[]>();
  const plantNames = new Map<string, string>();
  const areaNames = new Map<string, string>([[noAreaKey, '']]);
  for (const event of harvests) {
    const owner = groupById.get(event.groupId);
    if (!owner) continue;
    const plant = plantOf(owner, input);
    plantNames.set(plant.key, plant.name);
    group(harvestsOfPlant, plant.key, event);
    // Fläche: die gemeinsame eigene Fläche der genannten Pflanzen, sonst die der Gruppe.
    const own = new Set((event.plantIds ?? []).map((id) => plantById.get(id)?.areaId ?? null));
    const areaId = own.size === 1 ? ([...own][0] ?? owner.areaId) : owner.areaId;
    const area = input.areaOf(areaId);
    const areaKey = area?.id ?? noAreaKey;
    if (area) areaNames.set(area.id, area.name);
    group(harvestsOfArea, areaKey, event);
  }
  const rows = (map: Map<string, CultivationEvent[]>, names: Map<string, string>) =>
    [...map.entries()]
      .map(([key, list]) => ({ key, name: names.get(key) ?? '?', totals: harvestTotals(list) }))
      .sort(byWeight);
  const yieldByArea = rows(harvestsOfArea, areaNames);
  // „Ohne Fläche“ ans Ende.
  yieldByArea.sort((a, b) => Number(a.key === noAreaKey) - Number(b.key === noAreaKey));

  // Keimquoten aus Aussaaten der Saison (je Pflanze und je Charge) und aus Keimtests.
  const germinationOf = new Map<string, PlantGermination>();
  const sowingOfLot = new Map<string, Rate & { groups: number }>();
  for (const entry of seasonGroups) {
    const summary = summaries.get(entry.id);
    if (!rated(summary)) continue;
    const germinated = Math.min(summary.germinated, summary.sown);
    const plant = plantOf(entry, input);
    const current = germinationOf.get(plant.key) ?? {
      ...plant,
      sown: 0,
      germinated: 0,
      rate: 0,
      groups: 0,
    };
    current.sown += summary.sown;
    current.germinated += germinated;
    current.groups += 1;
    germinationOf.set(plant.key, current);
    if (entry.originLotId) {
      const lot = sowingOfLot.get(entry.originLotId) ?? {
        sown: 0,
        germinated: 0,
        rate: 0,
        groups: 0,
      };
      lot.sown += summary.sown;
      lot.germinated += germinated;
      lot.groups += 1;
      sowingOfLot.set(entry.originLotId, lot);
    }
  }
  const percent = (part: number, whole: number) => Math.round((part / whole) * 100);
  const germinationByPlant = [...germinationOf.values()]
    .map((row) => ({ ...row, rate: percent(row.germinated, row.sown) }))
    .sort(byName<PlantGermination>());
  const testsOfLot = new Map<string, GerminationTest[]>();
  for (const test of input.tests) {
    if (test.deletedAt !== null || yearOf(test.startedOn) !== season) continue;
    if (germinationRate(test) === null) continue;
    group(testsOfLot, test.lotId, test);
  }
  const lotById = new Map(input.lots.map((lot) => [lot.id, lot]));
  const germinationByLot: LotGermination[] = [];
  for (const lotId of new Set([...sowingOfLot.keys(), ...testsOfLot.keys()])) {
    const lot = lotById.get(lotId);
    if (!lot) continue;
    const sowing = sowingOfLot.get(lotId);
    const tests = testsOfLot.get(lotId) ?? [];
    const tested = tests.reduce((sum, test) => sum + test.tested, 0);
    const germinated = tests.reduce(
      (sum, test) => sum + Math.min(test.germinated ?? 0, test.tested),
      0,
    );
    germinationByLot.push({
      lotId,
      name: input.lotName(lot),
      sowing: sowing ? { ...sowing, rate: percent(sowing.germinated, sowing.sown) } : null,
      test:
        tests.length > 0
          ? { tested, germinated, rate: percent(germinated, tested), tests: tests.length }
          : null,
      manufacturer: lot.manufacturerGermination ?? null,
    });
  }
  germinationByLot.sort(byName<LotGermination & { key?: string }>());

  // Verluste der Saison je Pflanze.
  const lossOf = new Map<string, LossRow>();
  for (const event of inSeason) {
    if (event.kind !== 'loss') continue;
    const owner = groupById.get(event.groupId);
    if (!owner) continue;
    const plant = plantOf(owner, input);
    const row = lossOf.get(plant.key) ?? { ...plant, lost: 0, events: 0 };
    row.lost += event.count ?? event.plantIds?.length ?? 0;
    row.events += 1;
    lossOf.set(plant.key, row);
  }
  const losses = [...lossOf.values()].sort((a, b) => b.lost - a.lost || byName<LossRow>()(a, b));

  // Plan gegen Ergebnis (0.4, E1).
  const planRows: PlanRow[] = input.plans
    .filter((entry) => entry.deletedAt === null && entry.season === season)
    .map((entry) => {
      const started = entry.groupId ? groupById.get(entry.groupId) : undefined;
      const summary = started ? summaries.get(started.id) : undefined;
      const name = input.plantName(entry.plantRef);
      return {
        entryId: entry.id,
        name: entry.label ? `${name} – ${entry.label}` : name,
        target: entry.targetCount,
        status: entry.status,
        achieved: entry.status === 'started' ? (summary?.count ?? null) : null,
        approximate: summary?.approximate ?? false,
      };
    })
    .sort(byName<PlanRow & { key?: string }>());
  const counted = planRows.filter((row) => row.status !== 'discarded');
  const plan = {
    rows: planRows,
    target: counted.reduce((sum, row) => sum + row.target, 0),
    achieved: counted.reduce((sum, row) => sum + (row.achieved ?? 0), 0),
    approximate: counted.some((row) => row.achieved !== null && row.approximate),
    started: planRows.filter((row) => row.status === 'started').length,
    discarded: planRows.filter((row) => row.status === 'discarded').length,
  };

  // Aufgaben mit Termin in der Saison.
  const tasks: TaskStats = { total: 0, done: 0, onTime: 0, skipped: 0, open: 0, overdue: 0 };
  for (const task of input.tasks) {
    if (task.deletedAt !== null || yearOf(task.due) !== season) continue;
    const deadline = task.latest ?? task.due;
    tasks.total += 1;
    if (task.status === 'done') {
      tasks.done += 1;
      if (task.completedOn !== null && task.completedOn <= deadline) tasks.onTime += 1;
    } else if (task.status === 'skipped') {
      tasks.skipped += 1;
    } else {
      tasks.open += 1;
      if (deadline < input.today) tasks.overdue += 1;
    }
  }

  const harvest = harvestTotals(harvests);
  return {
    season,
    empty:
      seasonGroups.length === 0 &&
      harvests.length === 0 &&
      losses.length === 0 &&
      germinationByLot.length === 0 &&
      planRows.length === 0 &&
      tasks.total === 0,
    groups: seasonGroups.length,
    harvest,
    yieldByPlant: rows(harvestsOfPlant, plantNames),
    yieldByArea,
    germinationByPlant,
    germinationByLot,
    losses,
    lostTotal: losses.reduce((sum, row) => sum + row.lost, 0),
    plan,
    tasks,
  };
}

function rated(
  summary: GroupSummary | undefined,
): summary is GroupSummary & { sown: number; germinated: number } {
  return (
    summary !== undefined &&
    summary.sown !== null &&
    summary.germinated !== null &&
    summary.sown > 0
  );
}

/**
 * Saisons mit Daten (Beginn von Gruppen, Ernten, Keimtests, Planeinträge, Aufgaben) und die
 * aktuelle, absteigend.
 */
export function seasonsWithData(
  input: Pick<StatsInput, 'groups' | 'events' | 'plans' | 'tasks' | 'tests' | 'today'>,
): number[] {
  const years = new Set<number>([Number(input.today.slice(0, 4))]);
  const deletedGroups = new Set(
    input.groups.filter((entry) => entry.deletedAt !== null).map((entry) => entry.id),
  );
  for (const event of input.events) {
    if (event.deletedAt === null && !deletedGroups.has(event.groupId)) {
      years.add(Number(event.occurredOn.slice(0, 4)));
    }
  }
  for (const entry of input.plans) if (entry.deletedAt === null) years.add(entry.season);
  for (const task of input.tasks) if (task.deletedAt === null) years.add(yearOf(task.due) ?? 0);
  for (const test of input.tests) {
    if (test.deletedAt === null) years.add(yearOf(test.startedOn) ?? 0);
  }
  years.delete(0);
  return [...years].sort((a, b) => b - a);
}
