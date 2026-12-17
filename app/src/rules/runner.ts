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
import { isGroupEvent, type CultivationEvent } from '../cultivation/model';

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
): Promise<{ desired: DesiredTask[]; rules: Rule[]; eventsOf: Map<string, CultivationEvent[]> }> {
  const db = repository.db;
  const [rules, groups, events] = await Promise.all([
    db.rules.where('workspaceId').equals(workspaceId).toArray(),
    db.cultivationGroups.where('workspaceId').equals(workspaceId).toArray(),
    db.cultivationEvents.where('workspaceId').equals(workspaceId).toArray(),
  ]);
  const active = rules.filter((rule) => rule.deletedAt === null && rule.enabled);
  const eventsOf = new Map<string, CultivationEvent[]>();
  for (const event of events) {
    // Regeln gelten für Gruppen; Ereignisse einzelner Pflanzen (0.4, E2) lösen nichts aus.
    if (!isGroupEvent(event)) continue;
    const list = eventsOf.get(event.groupId) ?? [];
    list.push(event);
    eventsOf.set(event.groupId, list);
  }
  if (active.length === 0) return { desired: [], rules, eventsOf };
  const desired: DesiredTask[] = [];
  for (const group of groups) {
    if (group.deletedAt !== null) continue;
    const groupEvents = eventsOf.get(group.id) ?? [];
    const plant = plantInfo(group.plantRef);
    for (const rule of active) {
      desired.push(...desiredTasksOf(rule, group.id, groupEvents, plant, today));
    }
  }
  return { desired, rules, eventsOf };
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
  const { desired, rules, eventsOf } = await desiredRuleTasks(
    repository,
    workspaceId,
    today,
    plantInfo,
  );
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
    // Ende je Regel und Gruppe einmal bestimmen, aus den schon geladenen Ereignissen (0.4 Schritt 5:
    // vorher eine zweite Abfrage und je Aufgabe ein Filter über alle Ereignisse – bei 1 500
    // Aufgaben mehrere Sekunden je Lauf).
    const ends = new Map<string, string | null>();
    for (const task of open) {
      const key = `${task.ruleId as string}|${task.groupId as string}`;
      let end = ends.get(key);
      if (end === undefined) {
        const rule = repeatRules.get(task.ruleId as string) as Rule;
        end = repeatEndOf(rule, eventsOf.get(task.groupId as string) ?? []);
        ends.set(key, end);
      }
      if (end !== null && task.due >= end) stale.push(task);
    }
  }
  if (missing.length === 0 && stale.length === 0) return { created: 0, ended: 0 };

  // In Paketen schreiben: Eine Transaktion sperrt alle Tabellen, und ein großer Nachtrag (z. B.
  // nach einer Woche ohne geöffnete App: Hunderte Aufgaben) hielt sonst Seiten sekundenlang an
  // (0.4 Schritt 5). Abgeleitete IDs machen einen abgebrochenen Lauf beim nächsten Mal vollständig.
  let created = 0;
  for (const batch of chunks(missing, ruleBatchSize)) {
    created += await repository.mutate(async (ctx) => {
      let count = 0;
      for (const task of batch) {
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
        count += 1;
      }
      return count;
    });
  }
  let ended = 0;
  for (const batch of chunks(stale, ruleBatchSize)) {
    ended += await repository.mutate(async (ctx) => {
      let count = 0;
      for (const task of batch) {
        const current = await db.tasks.get(task.id);
        if (current?.status !== 'planned' || current.deletedAt !== null) continue;
        await ctx.update('task', workspaceId, task.id, { status: 'skipped' });
        count += 1;
      }
      return count;
    });
  }
  return { created, ended };
}

/** Aufgaben je Schreibtransaktion eines Regellaufs. */
export const ruleBatchSize = 50;

function chunks<T>(items: readonly T[], size: number): T[][] {
  const result: T[][] = [];
  for (let i = 0; i < items.length; i += size) result.push(items.slice(i, i + size));
  return result;
}
