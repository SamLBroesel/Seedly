import { derivedId } from '../data/hash';
import type { Repository } from '../data/repository';
import { taskSchema, type Task } from '../tasks/model';
import {
  desiredTasksOf,
  repeatEndOf,
  ruleTaskSignature,
  type DesiredTask,
  type PlantInfo,
} from './engine';
import type { Rule } from './model';
import { isGroupEvent } from '../cultivation/model';

// Ausführung eigener Regeln (0.4, E8). Läuft beim Start, nach Änderungen an Regeln, Gruppen oder
// Ereignissen und beim Tageswechsel (useRuleRunner) – nicht im Hintergrund bei geschlossener App
// (CALENDAR). Idempotent: Jede Aufgabe hat eine aus dem Ausführungsschlüssel abgeleitete ID.
// Zwei Geräte legen dieselbe Aufgabe an, der Abgleich führt sie zusammen; eine gelöschte Aufgabe
// wird nicht wieder angelegt (die gelöschte Zeile bleibt als Markierung bestehen).

export function ruleTaskId(key: string): Promise<string> {
  return derivedId(`seedly-rule-task:${key}`);
}

export interface RuleRunResult {
  created: number;
  ended: number;
}

/** Alle Aufgaben, die die Regeln im Arbeitsbereich jetzt verlangen (ohne Datenbankänderung). */
export async function desiredRuleTasks(
  repository: Repository,
  workspaceId: string,
  today: string,
  plantInfo: (plantRef: string | null) => PlantInfo | null,
): Promise<{ desired: DesiredTask[]; rules: Rule[] }> {
  const db = repository.db;
  const [rules, groups, events] = await Promise.all([
    db.rules.where('workspaceId').equals(workspaceId).toArray(),
    db.cultivationGroups.where('workspaceId').equals(workspaceId).toArray(),
    db.cultivationEvents.where('workspaceId').equals(workspaceId).toArray(),
  ]);
  const active = rules.filter((rule) => rule.deletedAt === null && rule.enabled);
  if (active.length === 0) return { desired: [], rules };
  const eventsOf = new Map<string, typeof events>();
  for (const event of events) {
    // Regeln gelten für Gruppen; Ereignisse einzelner Pflanzen (0.4, E2) lösen nichts aus.
    if (!isGroupEvent(event)) continue;
    const list = eventsOf.get(event.groupId) ?? [];
    list.push(event);
    eventsOf.set(event.groupId, list);
  }
  const desired: DesiredTask[] = [];
  for (const group of groups) {
    if (group.deletedAt !== null) continue;
    const groupEvents = eventsOf.get(group.id) ?? [];
    const plant = plantInfo(group.plantRef);
    for (const rule of active) {
      desired.push(...desiredTasksOf(rule, group.id, groupEvents, plant, today));
    }
  }
  return { desired, rules };
}

/**
 * Legt fehlende Regelaufgaben an und überspringt offene Wiederholungen, deren Gruppe inzwischen
 * das Endereignis hat. Bestehende Aufgaben werden sonst nicht verändert: Eine Regeländerung wirkt
 * nur auf künftig erzeugte Aufgaben (E8).
 */
export async function runRules(
  repository: Repository,
  workspaceId: string,
  today: string,
  plantInfo: (plantRef: string | null) => PlantInfo | null,
): Promise<RuleRunResult> {
  const { desired, rules } = await desiredRuleTasks(repository, workspaceId, today, plantInfo);
  const withIds = await Promise.all(
    desired.map(async (task) => ({ ...task, id: await ruleTaskId(task.key) })),
  );
  const db = repository.db;
  const ruleById = new Map(rules.map((rule) => [rule.id, rule]));
  const existingIds = new Set(
    (await db.tasks.bulkGet(withIds.map((task) => task.id)))
      .filter((task): task is Task => task !== undefined)
      .map((task) => task.id),
  );
  // Schon vorhandene Regelaufgaben (auch aus einer früheren Regelversion, nicht gelöscht).
  const ruleTasks = (await db.tasks.where('workspaceId').equals(workspaceId).toArray()).filter(
    (task) => task.origin === 'rule' && task.deletedAt === null && task.ruleId && task.groupId,
  );
  const signatures = new Set(
    ruleTasks.flatMap((task) => {
      const rule = ruleById.get(task.ruleId as string);
      return rule && task.sourceEventId
        ? [
            ruleTaskSignature(rule.mode, {
              ruleId: rule.id,
              groupId: task.groupId as string,
              sourceEventId: task.sourceEventId,
              due: task.due,
            }),
          ]
        : [];
    }),
  );
  const missing = withIds.filter(
    (task) =>
      !existingIds.has(task.id) &&
      !signatures.has(ruleTaskSignature((ruleById.get(task.ruleId) as Rule).mode, task)),
  );

  // Wiederholungen, die mit einem Endereignis vorbei sind.
  const repeatRules = new Map(
    rules.filter((rule) => rule.mode === 'repeat').map((rule) => [rule.id, rule]),
  );
  const stale: Task[] = [];
  if (repeatRules.size > 0) {
    const open = ruleTasks.filter(
      (task) => task.status === 'planned' && repeatRules.has(task.ruleId as string),
    );
    const groupIds = [...new Set(open.map((task) => task.groupId as string))];
    const events = groupIds.length
      ? await db.cultivationEvents.where('groupId').anyOf(groupIds).toArray()
      : [];
    for (const task of open) {
      const rule = repeatRules.get(task.ruleId as string) as Rule;
      const end = repeatEndOf(
        rule,
        events.filter((event) => event.groupId === task.groupId && isGroupEvent(event)),
      );
      if (end !== null && task.due >= end) stale.push(task);
    }
  }
  if (missing.length === 0 && stale.length === 0) return { created: 0, ended: 0 };

  return repository.mutate(async (ctx) => {
    let created = 0;
    for (const task of missing) {
      if (await db.tasks.get(task.id)) continue;
      const group = await db.cultivationGroups.get(task.groupId);
      if (!group || group.deletedAt !== null) continue;
      const entity = await ctx.create('task', workspaceId, {
        id: task.id,
        workspaceId,
        title: task.title,
        kind: task.kind,
        groupId: task.groupId,
        areaId: null,
        earliest: null,
        due: task.due,
        latest: task.latest,
        status: 'planned',
        origin: 'rule',
        sourceEventId: task.sourceEventId,
        eventId: null,
        completedOn: null,
        ruleId: task.ruleId,
        ruleVersion: task.ruleVersion,
        note: null,
        deletedAt: null,
      });
      taskSchema.parse(entity);
      created += 1;
    }
    let ended = 0;
    for (const task of stale) {
      const current = await db.tasks.get(task.id);
      if (current?.status !== 'planned' || current.deletedAt !== null) continue;
      await ctx.update('task', workspaceId, task.id, { status: 'skipped' });
      ended += 1;
    }
    return { created, ended };
  });
}
