import { DomainError, type MutationContext, type Repository } from '../data/repository';
import { sequenceSteps, type SequenceStep } from '../tasks/sequences';
import { ruleSchema, type Rule } from './model';

// Schreibaktionen der Regeln (0.4, E3/E8) und der abschaltbaren festen Abläufe.

export type RuleInput = Pick<
  Rule,
  | 'name'
  | 'enabled'
  | 'trigger'
  | 'scope'
  | 'scopeRef'
  | 'taskKind'
  | 'title'
  | 'mode'
  | 'offsetDays'
  | 'windowDays'
  | 'everyDays'
  | 'untilKind'
>;

const text = (value: string | null) =>
  value === null || value.trim() === '' ? null : value.trim();

/** Zusammenhänge, die das Schema nicht prüft (keine Refinements, siehe model.ts). */
function normalize(input: RuleInput): RuleInput {
  const rule: RuleInput = { ...input, name: text(input.name), title: text(input.title) };
  if (rule.scope === 'all') rule.scopeRef = null;
  else if (!rule.scopeRef) throw new DomainError('invalid', 'Pflanze bzw. Kategorie fehlt');
  if (rule.mode === 'once') {
    rule.everyDays = null;
    rule.untilKind = null;
  } else {
    if (rule.everyDays === null) throw new DomainError('invalid', 'Abstand der Wiederholung fehlt');
    rule.windowDays = null;
  }
  if (rule.taskKind === 'other' && rule.title === null) {
    throw new DomainError('invalid', 'Titel fehlt');
  }
  return rule;
}

async function activeRule(repository: Repository, workspaceId: string, id: string) {
  const rule = await repository.db.rules.get(id);
  if (!rule || rule.workspaceId !== workspaceId || rule.deletedAt !== null) {
    throw new DomainError('not-found', 'Regel nicht gefunden');
  }
  return rule;
}

/**
 * Offene Aufgaben einer Regel ab heute entfernen (bei Änderung, Abschalten, Löschen). Erledigte,
 * übersprungene und überfällige bleiben; der Runner legt danach mit der neuen Version an.
 */
async function removeOpenTasksOf(
  ctx: MutationContext,
  repository: Repository,
  workspaceId: string,
  ruleId: string,
  today: string,
): Promise<void> {
  const tasks = await repository.db.tasks.where('workspaceId').equals(workspaceId).toArray();
  for (const task of tasks) {
    if (
      task.ruleId === ruleId &&
      task.deletedAt === null &&
      task.status === 'planned' &&
      task.due >= today
    ) {
      await ctx.remove('task', workspaceId, task.id);
    }
  }
}

export async function createRule(
  repository: Repository,
  workspaceId: string,
  input: RuleInput,
): Promise<Rule> {
  const fields = normalize(input);
  return repository.mutate(async (ctx) => {
    const rule = await ctx.create('rule', workspaceId, {
      id: ctx.newId(),
      workspaceId,
      ...fields,
      version: 1,
      deletedAt: null,
    });
    return ruleSchema.parse(rule);
  });
}

/** Ändern (auch Ein-/Ausschalten): Version + 1; offene künftige Aufgaben der Regel entfallen. */
export async function updateRule(
  repository: Repository,
  workspaceId: string,
  id: string,
  input: RuleInput,
  today: string,
): Promise<void> {
  const fields = normalize(input);
  await repository.mutate(async (ctx) => {
    const rule = await activeRule(repository, workspaceId, id);
    const changes: Partial<Rule> = {};
    for (const [key, value] of Object.entries(fields) as [keyof RuleInput, unknown][]) {
      if (JSON.stringify(rule[key]) !== JSON.stringify(value)) {
        (changes as Record<string, unknown>)[key] = value;
      }
    }
    if (Object.keys(changes).length === 0) return;
    await removeOpenTasksOf(ctx, repository, workspaceId, id, today);
    await ctx.update('rule', workspaceId, id, { ...changes, version: rule.version + 1 });
  });
}

export async function setRuleEnabled(
  repository: Repository,
  workspaceId: string,
  id: string,
  enabled: boolean,
  today: string,
): Promise<void> {
  const rule = await activeRule(repository, workspaceId, id);
  const {
    id: _id,
    workspaceId: _ws,
    version: _v,
    createdAt: _c,
    updatedAt: _u,
    deletedAt: _d,
    ...input
  } = rule;
  void [_id, _ws, _v, _c, _u, _d];
  await updateRule(repository, workspaceId, id, { ...input, enabled }, today);
}

export async function deleteRule(
  repository: Repository,
  workspaceId: string,
  id: string,
  today: string,
): Promise<void> {
  await repository.mutate(async (ctx) => {
    await activeRule(repository, workspaceId, id);
    await removeOpenTasksOf(ctx, repository, workspaceId, id, today);
    await ctx.remove('rule', workspaceId, id);
  });
}

/** Feste Abläufe je Arbeitsbereich ein- oder ausschalten (E3). */
export async function setSequenceEnabled(
  repository: Repository,
  workspaceId: string,
  step: SequenceStep,
  enabled: boolean,
): Promise<void> {
  await repository.mutate(async (ctx) => {
    const workspace = await repository.db.workspaces.get(workspaceId);
    if (!workspace) throw new DomainError('not-found', 'Arbeitsbereich nicht gefunden');
    const current = new Set(workspace.disabledSequences ?? []);
    if (enabled) current.delete(step);
    else current.add(step);
    const next = sequenceSteps.filter((candidate) => current.has(candidate));
    if (JSON.stringify(next) === JSON.stringify(workspace.disabledSequences ?? [])) return;
    await ctx.update('workspace', workspaceId, workspaceId, { disabledSequences: next });
  });
}
