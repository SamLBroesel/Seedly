import { isGroupEvent, type CultivationEvent, type CultivationGroup } from '../cultivation/model';
import { derivedId } from '../data/hash';
import type { MutationContext, Repository } from '../data/repository';
import { followUpOf, type PlantTimes, type SequenceStep } from './sequences';
import { taskSchema, type Task } from './model';

// Aufgaben am Anbau (C2, C9), aufgerufen innerhalb der Transaktion, die das Ereignis schreibt:
// - offene Aufgaben derselben Art an der Gruppe gelten mit dem Ereignis als erledigt,
// - „Abschluss“ überspringt alle offenen Aufgaben der Gruppe,
// - auf Wunsch legt der feste Ablauf die nächste Tätigkeit als Aufgabe an.

/**
 * Wie Folgeaufgaben entstehen: Gartendatum heute (keine schon abgelaufenen), Pflanzenwerte und
 * abgeschaltete Ablaufschritte (0.4, E3).
 */
export interface FollowUpOptions {
  today: string;
  times: PlantTimes | null;
  disabled?: readonly SequenceStep[];
}

/** Abgeleitete ID der Folgeaufgabe eines Ereignisses (vor der Transaktion berechnen). */
export function followUpTaskId(eventId: string): Promise<string> {
  return derivedId(`seedly-task:${eventId}`);
}

/** Abgeleitete ID des Ereignisses, mit dem eine Aufgabe erledigt wird (einmalig je Aufgabe). */
export function taskEventId(taskId: string): Promise<string> {
  return derivedId(`seedly-task-event:${taskId}`);
}

export interface TaskPlan {
  /** Vorab berechnete ID der Folgeaufgabe (`followUpTaskId`). */
  followUpId: string;
  /** null: keine Folgeaufgabe anlegen. */
  followUps: FollowUpOptions | null;
}

export async function openTasksOfGroup(
  repository: Repository,
  workspaceId: string,
  groupId: string,
): Promise<Task[]> {
  const tasks = await repository.db.tasks.where('groupId').equals(groupId).toArray();
  return tasks.filter(
    (task) =>
      task.workspaceId === workspaceId && task.deletedAt === null && task.status === 'planned',
  );
}

export async function applyTaskRules(
  ctx: MutationContext,
  repository: Repository,
  workspaceId: string,
  group: CultivationGroup,
  event: CultivationEvent,
  plan: TaskPlan | null,
): Promise<void> {
  let open = await openTasksOfGroup(repository, workspaceId, group.id);
  for (const task of open) {
    if (event.kind === 'close') {
      await ctx.update('task', workspaceId, task.id, { status: 'skipped' });
    } else if (
      task.kind === event.kind &&
      (task.origin !== 'rule' || task.due <= event.occurredOn)
    ) {
      // Regelaufgaben (z. B. Gießen alle 3 Tage) erledigt ein Ereignis nur, wenn sie fällig sind;
      // sonst würde ein Gießen alle schon angelegten künftigen Termine abhaken.
      await ctx.update('task', workspaceId, task.id, {
        status: 'done',
        eventId: event.id,
        completedOn: event.occurredOn,
      });
    }
  }
  if (!plan?.followUps) return;
  const { today, times, disabled = [] } = plan.followUps;
  // Ereignisse einzelner Pflanzen (0.4, E2) bestimmen den Ablauf der Gruppe nicht.
  const groupEvents = (
    await repository.db.cultivationEvents.where('groupId').equals(group.id).toArray()
  ).filter(isGroupEvent);
  const next = followUpOf(event, groupEvents, times, disabled);
  if (!next || (next.latest ?? next.due) < today) return;
  open = await openTasksOfGroup(repository, workspaceId, group.id);
  if (open.some((task) => task.kind === next.kind)) return;
  if (await repository.db.tasks.get(plan.followUpId)) return;
  const task = await ctx.create('task', workspaceId, {
    id: plan.followUpId,
    workspaceId,
    title: null,
    kind: next.kind,
    groupId: group.id,
    areaId: null,
    earliest: next.earliest,
    due: next.due,
    latest: next.latest,
    status: 'planned',
    origin: 'sequence',
    sourceEventId: event.id,
    eventId: null,
    completedOn: null,
    note: null,
    deletedAt: null,
  });
  taskSchema.parse(task);
}

/** Ein Ereignis wird gelöscht: Folgeaufgaben daraus entfallen, damit erledigte sind wieder offen. */
export async function onEventDeleted(
  ctx: MutationContext,
  repository: Repository,
  workspaceId: string,
  eventId: string,
): Promise<void> {
  const created = await repository.db.tasks.where('sourceEventId').equals(eventId).toArray();
  for (const task of created) {
    if (task.workspaceId === workspaceId && task.deletedAt === null && task.status === 'planned') {
      await ctx.remove('task', workspaceId, task.id);
    }
  }
  const all = await repository.db.tasks.where('workspaceId').equals(workspaceId).toArray();
  for (const task of all) {
    if (task.eventId === eventId && task.deletedAt === null && task.status === 'done') {
      await ctx.update('task', workspaceId, task.id, {
        status: 'planned',
        eventId: null,
        completedOn: null,
      });
    }
  }
}

/** Eine Gruppe wird gelöscht: ihre offenen Aufgaben entfallen. */
export async function onGroupDeleted(
  ctx: MutationContext,
  repository: Repository,
  workspaceId: string,
  groupId: string,
): Promise<void> {
  for (const task of await openTasksOfGroup(repository, workspaceId, groupId)) {
    await ctx.remove('task', workspaceId, task.id);
  }
}
