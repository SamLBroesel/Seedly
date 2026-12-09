import { prepareEvent, recordEventIn } from '../cultivation/actions';
import { simpleEventKinds, type SimpleEventKind } from '../cultivation/model';
import { DomainError, type Repository } from '../data/repository';
import { gardenDateSchema } from '../inventory/model';
import { taskSchema, type Task, type TaskKind } from './model';
import { taskEventId, type FollowUpOptions } from './rules';
import { planGroupId, startFromPlanIn } from '../planning/actions';

// Schreibaktionen der Aufgaben (0.3 Schritt 3, C9).

export interface TaskInput {
  title: string | null;
  kind: TaskKind;
  groupId: string | null;
  areaId: string | null;
  due: string;
  earliest?: string | null;
  latest?: string | null;
  note?: string | null;
}

const text = (value: string | null | undefined) =>
  value === null || value === undefined || value.trim() === '' ? null : value.trim();

function checkDate(value: string | null): string | null {
  if (value === null) return null;
  if (!gardenDateSchema.safeParse(value).success) throw new DomainError('invalid', 'Datum');
  return value;
}

/** Fenster prüfen: frühestens ≤ Termin ≤ spätestens. */
function checkWindow(earliest: string | null, due: string, latest: string | null): void {
  if ((earliest !== null && earliest > due) || (latest !== null && latest < due)) {
    throw new DomainError('invalid', 'Zeitfenster passt nicht zum Termin');
  }
}

/** Manuelle Aufgabe. Ohne Titel braucht sie eine Gruppe (Anzeige: Art und Gruppe). */
export async function createTask(
  repository: Repository,
  workspaceId: string,
  input: TaskInput,
): Promise<Task> {
  const title = text(input.title);
  if (title === null && (input.groupId === null || input.kind === 'other')) {
    throw new DomainError('invalid', 'Titel fehlt');
  }
  const due = checkDate(input.due) as string;
  const earliest = checkDate(input.earliest ?? null);
  const latest = checkDate(input.latest ?? null);
  checkWindow(earliest, due, latest);
  return repository.mutate(async (ctx) => {
    if (input.groupId !== null) {
      const group = await repository.db.cultivationGroups.get(input.groupId);
      if (!group || group.workspaceId !== workspaceId || group.deletedAt !== null) {
        throw new DomainError('not-found', 'Anbaugruppe nicht gefunden');
      }
    }
    if (input.areaId !== null) {
      const area = await repository.db.gardenAreas.get(input.areaId);
      if (!area || area.workspaceId !== workspaceId || area.deletedAt !== null) {
        throw new DomainError('not-found', 'Fläche nicht gefunden');
      }
    }
    const task = await ctx.create('task', workspaceId, {
      id: ctx.newId(),
      workspaceId,
      title,
      kind: input.kind,
      groupId: input.groupId,
      areaId: input.groupId === null ? input.areaId : null,
      earliest,
      due,
      latest,
      status: 'planned',
      origin: 'manual',
      sourceEventId: null,
      eventId: null,
      completedOn: null,
      note: text(input.note),
      deletedAt: null,
    });
    taskSchema.parse(task);
    return task;
  });
}

async function activeTask(repository: Repository, workspaceId: string, id: string) {
  const task = await repository.db.tasks.get(id);
  if (!task || task.workspaceId !== workspaceId || task.deletedAt !== null) {
    throw new DomainError('not-found', 'Aufgabe nicht gefunden');
  }
  return task;
}

/**
 * Verschieben oder umbenennen. Ein neuer Termin außerhalb des bisherigen Fensters hebt die
 * betroffene Grenze auf (die Aufgabe ist dann nicht mehr an das Fenster des Ablaufs gebunden).
 */
export async function updateTask(
  repository: Repository,
  workspaceId: string,
  id: string,
  changes: { title?: string | null; due?: string; note?: string | null },
): Promise<void> {
  await repository.mutate(async (ctx) => {
    const task = await activeTask(repository, workspaceId, id);
    const update: Partial<Task> = {};
    if (changes.title !== undefined) {
      update.title = text(changes.title);
      if (update.title === null && task.groupId === null) {
        throw new DomainError('invalid', 'Titel fehlt');
      }
    }
    if (changes.note !== undefined) update.note = text(changes.note);
    if (changes.due !== undefined) {
      const due = checkDate(changes.due) as string;
      update.due = due;
      if (task.earliest !== null && task.earliest > due) update.earliest = null;
      if (task.latest !== null && task.latest < due) update.latest = null;
    }
    if (Object.keys(update).length > 0) await ctx.update('task', workspaceId, id, update);
  });
}

/** Überspringen (abwählen, C2) oder wieder öffnen. */
export async function setTaskSkipped(
  repository: Repository,
  workspaceId: string,
  id: string,
  skipped: boolean,
): Promise<void> {
  await repository.mutate(async (ctx) => {
    const task = await activeTask(repository, workspaceId, id);
    if (task.status === 'done') throw new DomainError('invalid', 'Aufgabe ist erledigt');
    await ctx.update('task', workspaceId, id, { status: skipped ? 'skipped' : 'planned' });
  });
}

export async function deleteTask(
  repository: Repository,
  workspaceId: string,
  id: string,
): Promise<void> {
  await repository.mutate(async (ctx) => {
    await activeTask(repository, workspaceId, id);
    await ctx.remove('task', workspaceId, id);
  });
}

export interface CompleteInput {
  occurredOn: string;
  /** Anzahl bei Keimung, Pikieren, Auspflanzen, Verlust (Keimung und Verlust: Pflicht). */
  count?: number | null;
  approximate?: boolean;
  note?: string | null;
}

const isEventKind = (kind: TaskKind): kind is SimpleEventKind =>
  (simpleEventKinds as readonly string[]).includes(kind);

/**
 * Erledigt eine Aufgabe. Gehört sie zu einer Gruppe und hat eine Ereignisart, entsteht das
 * Ereignis in derselben Transaktion (C9) mit einer aus der Aufgabe abgeleiteten ID: Erledigen
 * zwei Geräte dieselbe Aufgabe, gibt es nach dem Abgleich genau ein Ereignis. Bereits erledigt:
 * keine Änderung.
 */
export async function completeTask(
  repository: Repository,
  workspaceId: string,
  id: string,
  input: CompleteInput,
  followUps: FollowUpOptions | null = null,
): Promise<Task> {
  const occurredOn = checkDate(input.occurredOn) as string;
  const ids = await prepareEvent(followUps, await taskEventId(id));
  const pre = await repository.db.tasks.get(id);
  const groupForPlan = pre?.origin === 'plan' ? await planGroupId(id) : null;
  return repository.mutate(async (ctx) => {
    const task = await activeTask(repository, workspaceId, id);
    if (task.status === 'done') return task;
    // Planaufgabe (0.4, E1): Erledigen startet die Anbaugruppe aus dem Plan.
    if (task.origin === 'plan' && task.planEntryId && groupForPlan) {
      const group = await startFromPlanIn(
        ctx,
        repository,
        workspaceId,
        task.planEntryId,
        {
          occurredOn,
          count: input.count ?? null,
          approximate: input.approximate ?? false,
          note: input.note ?? null,
        },
        ids,
        groupForPlan,
      );
      await ctx.update('task', workspaceId, id, {
        status: 'done',
        groupId: group?.id ?? null,
        eventId: group ? ids.eventId : null,
        completedOn: occurredOn,
      });
      return activeTask(repository, workspaceId, id);
    }
    const group = task.groupId ? await repository.db.cultivationGroups.get(task.groupId) : null;
    const withEvent =
      group &&
      group.workspaceId === workspaceId &&
      group.deletedAt === null &&
      isEventKind(task.kind);
    if (withEvent && !(await repository.db.cultivationEvents.get(ids.eventId))) {
      await recordEventIn(
        ctx,
        repository,
        workspaceId,
        group,
        {
          kind: task.kind as SimpleEventKind,
          occurredOn,
          count: input.count ?? null,
          approximate: input.approximate ?? false,
          note: input.note ?? null,
        },
        ids,
      );
    }
    const current = await activeTask(repository, workspaceId, id);
    if (current.status !== 'done') {
      await ctx.update('task', workspaceId, id, {
        status: 'done',
        eventId: withEvent ? ids.eventId : null,
        completedOn: occurredOn,
      });
    }
    return activeTask(repository, workspaceId, id);
  });
}
