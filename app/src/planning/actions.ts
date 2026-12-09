import { startCultivationIn, type EventIds } from '../cultivation/actions';
import { derivedId } from '../data/hash';
import { uuidv7 } from '../data/ids';
import { DomainError, type MutationContext, type Repository } from '../data/repository';
import { gardenDateSchema } from '../inventory/model';
import { taskSchema, type Task } from '../tasks/model';
import { planEntrySchema, type PlanEntry, type PlanMethod } from './model';

// Schreibaktionen der Anbauplanung (0.4 Schritt 2, E1/E7). Jeder geplante Eintrag hat genau eine
// Aufgabe (Herkunft „plan“, abgeleitete ID); ihr Erledigen startet die Anbaugruppe – ebenfalls mit
// abgeleiteter ID, damit zwei Geräte, die dieselbe Aufgabe erledigen, eine Gruppe anlegen.

export function planTaskId(entryId: string): Promise<string> {
  return derivedId(`seedly-plan-task:${entryId}`);
}

export function planGroupId(taskId: string): Promise<string> {
  return derivedId(`seedly-plan-group:${taskId}`);
}

/** ID eines in eine andere Saison übernommenen Eintrags (einmal je Eintrag und Saison). */
export function planCopyId(entryId: string, season: number): Promise<string> {
  return derivedId(`seedly-plan-copy:${entryId}:${season}`);
}

export interface PlanInput {
  season: number;
  plantRef: string;
  label: string | null;
  targetCount: number;
  method: PlanMethod;
  plannedOn: string;
  areaId: string | null;
  lotId: string | null;
  establishmentPercent: number | null;
  reservePercent: number | null;
  note: string | null;
}

const text = (value: string | null | undefined) =>
  value === null || value === undefined || value.trim() === '' ? null : value.trim();

function checkInput(input: PlanInput): PlanInput {
  if (!gardenDateSchema.safeParse(input.plannedOn).success) {
    throw new DomainError('invalid', 'Datum');
  }
  return { ...input, label: text(input.label), note: text(input.note) };
}

async function checkRefs(repository: Repository, workspaceId: string, input: PlanInput) {
  if (input.areaId !== null) {
    const area = await repository.db.gardenAreas.get(input.areaId);
    if (!area || area.workspaceId !== workspaceId || area.deletedAt !== null) {
      throw new DomainError('not-found', 'Fläche nicht gefunden');
    }
  }
  if (input.lotId !== null) {
    const lot = await repository.db.lots.get(input.lotId);
    if (!lot || lot.workspaceId !== workspaceId || lot.deletedAt !== null) {
      throw new DomainError('not-found', 'Charge nicht gefunden');
    }
  }
}

async function activeEntry(repository: Repository, workspaceId: string, id: string) {
  const entry = await repository.db.planEntries.get(id);
  if (!entry || entry.workspaceId !== workspaceId || entry.deletedAt !== null) {
    throw new DomainError('not-found', 'Planeintrag nicht gefunden');
  }
  return entry;
}

/** Aufgabe eines Eintrags anlegen (geplant, Termin = geplanter Tag). */
async function createPlanTask(
  ctx: MutationContext,
  repository: Repository,
  workspaceId: string,
  entry: PlanEntry,
  taskId: string,
  title: string,
): Promise<void> {
  if (await repository.db.tasks.get(taskId)) return;
  const task = await ctx.create('task', workspaceId, {
    id: taskId,
    workspaceId,
    title,
    kind: entry.method,
    groupId: null,
    areaId: entry.areaId,
    earliest: null,
    due: entry.plannedOn,
    latest: null,
    status: entry.status === 'planned' ? 'planned' : 'skipped',
    origin: 'plan',
    sourceEventId: null,
    eventId: null,
    completedOn: null,
    planEntryId: entry.id,
    note: null,
    deletedAt: null,
  });
  taskSchema.parse(task);
}

/**
 * Neuer Planeintrag mit Aufgabe „Aussaat“ bzw. „Auspflanzen“ am geplanten Tag. `title` ist der
 * Anzeigename der Pflanze (Titel der Aufgabe).
 */
export async function createPlanEntry(
  repository: Repository,
  workspaceId: string,
  input: PlanInput,
  title: string,
): Promise<PlanEntry> {
  const fields = checkInput(input);
  const id = uuidv7();
  const taskId = await planTaskId(id);
  return repository.mutate(async (ctx) => {
    await checkRefs(repository, workspaceId, fields);
    const entry = await ctx.create('planEntry', workspaceId, {
      id,
      workspaceId,
      ...fields,
      status: 'planned',
      groupId: null,
      deletedAt: null,
    });
    planEntrySchema.parse(entry);
    await createPlanTask(ctx, repository, workspaceId, entry, taskId, title);
    return entry;
  });
}

/** Ändern; Termin, Verfahren und Fläche gehen an die offene Aufgabe. */
export async function updatePlanEntry(
  repository: Repository,
  workspaceId: string,
  id: string,
  input: PlanInput,
): Promise<void> {
  const fields = checkInput(input);
  const taskId = await planTaskId(id);
  await repository.mutate(async (ctx) => {
    const entry = await activeEntry(repository, workspaceId, id);
    if (entry.status === 'started') throw new DomainError('invalid', 'Bereits begonnen');
    await checkRefs(repository, workspaceId, fields);
    const changes: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(fields)) {
      if (JSON.stringify(entry[key as keyof PlanEntry]) !== JSON.stringify(value)) {
        changes[key] = value;
      }
    }
    if (Object.keys(changes).length === 0) return;
    await ctx.update('planEntry', workspaceId, id, changes);
    const task = await repository.db.tasks.get(taskId);
    if (task && task.deletedAt === null && task.status === 'planned') {
      const taskChanges: Partial<Task> = {};
      if (task.due !== fields.plannedOn) taskChanges.due = fields.plannedOn;
      if (task.kind !== fields.method) taskChanges.kind = fields.method;
      if (task.areaId !== fields.areaId) taskChanges.areaId = fields.areaId;
      if (Object.keys(taskChanges).length > 0) {
        await ctx.update('task', workspaceId, taskId, taskChanges);
      }
    }
  });
}

/** Verwerfen (Aufgabe übersprungen) oder wieder planen (Aufgabe offen). */
export async function setPlanDiscarded(
  repository: Repository,
  workspaceId: string,
  id: string,
  discarded: boolean,
): Promise<void> {
  const taskId = await planTaskId(id);
  await repository.mutate(async (ctx) => {
    const entry = await activeEntry(repository, workspaceId, id);
    if (entry.status === 'started') throw new DomainError('invalid', 'Bereits begonnen');
    const status = discarded ? 'discarded' : 'planned';
    if (entry.status !== status) await ctx.update('planEntry', workspaceId, id, { status });
    const task = await repository.db.tasks.get(taskId);
    if (task && task.deletedAt === null && task.status !== 'done') {
      const taskStatus = discarded ? 'skipped' : 'planned';
      if (task.status !== taskStatus) {
        await ctx.update('task', workspaceId, taskId, { status: taskStatus });
      }
    }
  });
}

/** Löschen: Eintrag und offene Aufgabe; eine gestartete Gruppe bleibt. */
export async function deletePlanEntry(
  repository: Repository,
  workspaceId: string,
  id: string,
): Promise<void> {
  const taskId = await planTaskId(id);
  await repository.mutate(async (ctx) => {
    await activeEntry(repository, workspaceId, id);
    const task = await repository.db.tasks.get(taskId);
    if (task && task.deletedAt === null && task.status !== 'done') {
      await ctx.remove('task', workspaceId, taskId);
    }
    await ctx.remove('planEntry', workspaceId, id);
  });
}

/** Datum ins andere Jahr verschieben (29. Februar → 28. Februar). */
export function shiftYear(date: string, years: number): string {
  const year = Number(date.slice(0, 4)) + years;
  let rest = date.slice(4);
  if (rest === '-02-29') {
    const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
    if (!leap) rest = '-02-28';
  }
  return `${year}${rest}`;
}

/**
 * Plan in eine andere Saison übernehmen (E7): geplante und begonnene Einträge als neue geplante
 * Einträge (Termin um die Jahre verschoben, ohne Gruppe). Abgeleitete IDs: zweimal übernehmen
 * oder auf zwei Geräten ergibt keine Doppel. `titles` liefert den Aufgabentitel je Pflanze.
 */
export async function copyPlanToSeason(
  repository: Repository,
  workspaceId: string,
  fromSeason: number,
  toSeason: number,
  titles: (entry: PlanEntry) => string,
): Promise<number> {
  const entries = (
    await repository.db.planEntries.where('workspaceId').equals(workspaceId).toArray()
  ).filter(
    (entry) =>
      entry.season === fromSeason && entry.deletedAt === null && entry.status !== 'discarded',
  );
  const ids = await Promise.all(
    entries.map(async (entry) => {
      const id = await planCopyId(entry.id, toSeason);
      return { entry, id, taskId: await planTaskId(id) };
    }),
  );
  return repository.mutate(async (ctx) => {
    let copied = 0;
    for (const { entry, id, taskId } of ids) {
      if (await repository.db.planEntries.get(id)) continue;
      const lot = entry.lotId ? await repository.db.lots.get(entry.lotId) : undefined;
      const area = entry.areaId ? await repository.db.gardenAreas.get(entry.areaId) : undefined;
      const copy = await ctx.create('planEntry', workspaceId, {
        id,
        workspaceId,
        season: toSeason,
        plantRef: entry.plantRef,
        label: entry.label,
        targetCount: entry.targetCount,
        method: entry.method,
        plannedOn: shiftYear(entry.plannedOn, toSeason - fromSeason),
        areaId: area && area.deletedAt === null ? entry.areaId : null,
        lotId: lot && lot.deletedAt === null ? entry.lotId : null,
        establishmentPercent: entry.establishmentPercent,
        reservePercent: entry.reservePercent,
        status: 'planned',
        groupId: null,
        note: entry.note,
        deletedAt: null,
      });
      await createPlanTask(ctx, repository, workspaceId, copy, taskId, titles(entry));
      copied += 1;
    }
    return copied;
  });
}

export interface PlanStart {
  occurredOn: string;
  count: number | null;
  approximate: boolean;
  note: string | null;
}

/**
 * Innerhalb des Erledigens einer Planaufgabe: Anbaugruppe starten (Verfahren, Fläche, Charge aus
 * dem Plan), Eintrag auf „begonnen“. Aus der Charge wird nur gebucht, wenn sie in Stück geführt
 * ist und eine Anzahl vorliegt, oder ihre Menge unbekannt ist; Gramm oder Tüten bucht man selbst
 * (keine Umrechnung). Gibt die Gruppe zurück, oder null, wenn der Eintrag fehlt oder verworfen ist.
 */
export async function startFromPlanIn(
  ctx: MutationContext,
  repository: Repository,
  workspaceId: string,
  entryId: string,
  start: PlanStart,
  ids: EventIds,
  groupId: string,
) {
  const entry = await repository.db.planEntries.get(entryId);
  if (!entry || entry.workspaceId !== workspaceId || entry.deletedAt !== null) return null;
  if (entry.status === 'discarded') return null;
  const lot = entry.lotId ? await repository.db.lots.get(entry.lotId) : undefined;
  const bookable =
    lot !== undefined &&
    lot.deletedAt === null &&
    (lot.unit === 'unknown' || (lot.unit === 'piece' && start.count !== null && start.count > 0));
  const area = entry.areaId ? await repository.db.gardenAreas.get(entry.areaId) : undefined;
  const group = await startCultivationIn(
    ctx,
    repository,
    workspaceId,
    {
      plantRef: entry.plantRef,
      label: entry.label,
      areaId: area && area.deletedAt === null ? area.id : null,
      start: entry.method,
      occurredOn: start.occurredOn,
      count: start.count,
      approximate: start.approximate,
      lotId: bookable ? (lot?.id ?? null) : null,
      lotAmount: null,
      note: start.note,
    },
    ids,
    groupId,
  );
  if (entry.status !== 'started' || entry.groupId !== group.id) {
    await ctx.update('planEntry', workspaceId, entry.id, { status: 'started', groupId: group.id });
  }
  return group;
}
