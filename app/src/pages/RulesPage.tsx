import { useId, useMemo, useState, type FormEvent } from 'react';
import { useCultivation, type GroupView } from '../cultivation/useCultivation';
import { eventKinds, isGroupEvent, type EventKind } from '../cultivation/model';
import { getRepository } from '../data/instance';
import { useRepositoryQuery } from '../data/useRepositoryQuery';
import { fill } from '../i18n';
import { gardenDate } from '../inventory/actions';
import { formatGardenDate } from '../inventory/format';
import { systemCategories, type PlantCategory } from '../library/model';
import type { ResolvedLibrary } from '../library/resolve';
import { useLibrary } from '../library/useLibrary';
import {
  createRule,
  deleteRule,
  setRuleEnabled,
  setSequenceEnabled,
  updateRule,
  type RuleInput,
} from '../rules/actions';
import { desiredTasksOf, plantInfoOf, ruleApplies } from '../rules/engine';
import { ruleTriggers, type Rule, type RuleMode, type RuleScope } from '../rules/model';
import { useDeviceSettings } from '../settings';
import { taskKinds, type TaskKind } from '../tasks/model';
import { sequenceSteps } from '../tasks/sequences';
import { Heading, useT, type Translate } from '../ui';
import { CalendarTabs } from './CalendarTabs';
import { PlantSelect } from './InventoryFields';
import { useAction } from './useAction';

// Regeln (0.4 Schritt 1, E3): feste Abläufe abschalten, eigene Regeln im Formular, Testlauf.

type Ready = Extract<ReturnType<typeof useCultivation>, { status: 'ready' }>;

export function RulesPage() {
  const t = useT();
  const state = useCultivation();
  const library = useLibrary();
  return (
    <>
      <CalendarTabs current="rules" />
      <section className="card">
        <Heading>{t('rules.heading')}</Heading>
        <p className="muted">{t('rules.intro')}</p>
      </section>
      {(state.status === 'loading' || library.status === 'loading') && (
        <section className="card">
          <p role="status">{t('garden.loading')}</p>
        </section>
      )}
      {(state.status === 'error' || library.status === 'error') && (
        <section className="card">
          <p role="alert">{t('garden.loadFailed')}</p>
        </section>
      )}
      {state.status === 'ready' && library.status === 'ready' && (
        <Rules state={state} categories={library.categories} />
      )}
    </>
  );
}

function Rules({ state, categories }: { state: Ready; categories: PlantCategory[] }) {
  const t = useT();
  const [editing, setEditing] = useState<Rule | 'new' | null>(null);
  const rules = useRepositoryQuery(
    (repository) => repository.db.rules.where('workspaceId').equals(state.workspaceId).toArray(),
    `rules:${state.workspaceId}`,
  );
  const list = useMemo(
    () =>
      rules.status === 'ready'
        ? rules.value
            .filter((rule) => rule.deletedAt === null)
            .sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id))
        : [],
    [rules],
  );
  const library = state.inventory.library;
  return (
    <>
      <Sequences state={state} />
      <section className="card" aria-labelledby="rules-own">
        <h2 id="rules-own">{t('rules.own')}</h2>
        {list.length === 0 && <p className="muted">{t('rules.none')}</p>}
        <ul className="plain-list" data-testid="rule-list">
          {list.map((rule) => (
            <RuleItem
              key={rule.id}
              rule={rule}
              state={state}
              categories={categories}
              onEdit={() => setEditing(rule)}
            />
          ))}
        </ul>
        {editing === null && (
          <div className="actions">
            <button type="button" onClick={() => setEditing('new')}>
              {t('rules.new')}
            </button>
          </div>
        )}
      </section>
      {editing !== null && (
        <RuleForm
          key={editing === 'new' ? 'new' : `${editing.id}:${editing.version}`}
          rule={editing === 'new' ? null : editing}
          state={state}
          library={library}
          categories={categories}
          onDone={() => setEditing(null)}
        />
      )}
    </>
  );
}

/** Feste Abläufe aus 0.3, je Schritt abschaltbar. */
function Sequences({ state }: { state: Ready }) {
  const t = useT();
  const action = useAction();
  return (
    <section className="card" aria-labelledby="rules-sequences">
      <h2 id="rules-sequences">{t('rules.sequences')}</h2>
      <p className="muted">{t('rules.sequences.intro')}</p>
      <fieldset className="field-group" data-testid="sequence-steps">
        <legend>{t('rules.sequences.legend')}</legend>
        {sequenceSteps.map((step) => (
          <div className="check" key={step}>
            <label>
              <input
                type="checkbox"
                checked={!state.disabledSequences.includes(step)}
                disabled={action.busy}
                onChange={(event) => {
                  const enabled = event.target.checked;
                  void action.run(async () => {
                    await setSequenceEnabled(getRepository(), state.workspaceId, step, enabled);
                    return fill(t(enabled ? 'rules.sequences.on' : 'rules.sequences.off'), {
                      step: t(`taskKind.${step}`),
                    });
                  });
                }}
              />
              <span>{t(`rules.sequences.step.${step}`)}</span>
            </label>
          </div>
        ))}
      </fieldset>
      {action.view('sequences')}
    </section>
  );
}

function scopeText(
  rule: Pick<Rule, 'scope' | 'scopeRef'>,
  library: ResolvedLibrary,
  categories: PlantCategory[],
  t: Translate,
): string {
  if (rule.scope === 'all' || rule.scopeRef === null) return t('rules.scope.all');
  if (rule.scope === 'plant') {
    return library.byRef.get(rule.scopeRef)?.values.name ?? t('lot.plantMissing');
  }
  return categoryName(rule.scopeRef, categories, t);
}

function categoryName(ref: string, categories: PlantCategory[], t: Translate): string {
  if ((systemCategories as readonly string[]).includes(ref)) {
    return t(`category.${ref as (typeof systemCategories)[number]}`);
  }
  return categories.find((category) => category.id === ref)?.name ?? t('plant.unknownCategory');
}

/** Beschreibung aus den Angaben, z. B. „Nach Auspflanzen: Düngen nach 14 Tagen · Tomate“. */
export function describeRule(
  rule: RuleInput,
  library: ResolvedLibrary,
  categories: PlantCategory[],
  t: Translate,
): string {
  const values = {
    trigger: t(`event.${rule.trigger}`),
    task: rule.title ?? t(`taskKind.${rule.taskKind}`),
    offset: String(rule.offsetDays),
    window: String(rule.windowDays ?? 0),
    every: String(rule.everyDays ?? 0),
    until: rule.untilKind ? t(`event.${rule.untilKind}`) : '',
    scope: scopeText(rule, library, categories, t),
  };
  if (rule.mode === 'once') {
    const text = fill(t('rules.describe.once'), values);
    return rule.windowDays !== null
      ? `${text} ${fill(t('rules.describe.window'), values)} · ${values.scope}`
      : `${text} · ${values.scope}`;
  }
  let text = fill(t('rules.describe.repeat'), values);
  if (rule.offsetDays > 0) text += ` ${fill(t('rules.describe.firstAfter'), values)}`;
  if (rule.untilKind) text += ` ${fill(t('rules.describe.until'), values)}`;
  return `${text} · ${values.scope}`;
}

function RuleItem(props: {
  rule: Rule;
  state: Ready;
  categories: PlantCategory[];
  onEdit: () => void;
}) {
  const { rule, state, categories, onEdit } = props;
  const t = useT();
  const action = useAction();
  const [confirm, setConfirm] = useState(false);
  const library = state.inventory.library;
  const description = describeRule(rule, library, categories, t);
  const name = rule.name ?? description;
  return (
    <li className="stack" data-testid="rule-item">
      <span className="row">
        <span>
          <strong>{name}</strong>
          {!rule.enabled && <span className="badge">{t('rules.disabled')}</span>}
          {rule.name && <span className="muted"> – {description}</span>}
        </span>
      </span>
      {!confirm && (
        <div className="actions">
          <button type="button" onClick={onEdit} aria-label={fill(t('rules.editNamed'), { name })}>
            {t('rules.edit')}
          </button>
          <button
            type="button"
            disabled={action.busy}
            aria-label={fill(t(rule.enabled ? 'rules.disableNamed' : 'rules.enableNamed'), {
              name,
            })}
            onClick={() =>
              void action.run(async () => {
                await setRuleEnabled(
                  getRepository(),
                  state.workspaceId,
                  rule.id,
                  !rule.enabled,
                  gardenDate(),
                );
                return fill(t(rule.enabled ? 'rules.disabledDone' : 'rules.enabledDone'), {
                  name,
                });
              })
            }
          >
            {t(rule.enabled ? 'rules.disable' : 'rules.enable')}
          </button>
          <button
            type="button"
            aria-label={fill(t('rules.deleteNamed'), { name })}
            onClick={() => setConfirm(true)}
          >
            {t('locations.delete')}
          </button>
        </div>
      )}
      {confirm && (
        <div className="confirm" role="group" aria-label={t('locations.delete')}>
          <p>{t('rules.deleteConfirm')}</p>
          <div className="actions">
            <button
              type="button"
              className="danger"
              disabled={action.busy}
              onClick={() =>
                void action
                  .run(async () => {
                    await deleteRule(getRepository(), state.workspaceId, rule.id, gardenDate());
                    return fill(t('rules.deleted'), { name });
                  })
                  .then(() => setConfirm(false))
              }
            >
              {t('rules.deleteYes')}
            </button>
            <button type="button" onClick={() => setConfirm(false)}>
              {t('plant.cancel')}
            </button>
          </div>
        </div>
      )}
      {action.view('rule')}
    </li>
  );
}

interface Draft {
  name: string;
  enabled: boolean;
  trigger: Rule['trigger'];
  scope: RuleScope;
  plantRef: string | null;
  category: string;
  taskKind: TaskKind;
  title: string;
  mode: RuleMode;
  offsetDays: string;
  windowDays: string;
  everyDays: string;
  untilKind: EventKind | '';
}

function draftOf(rule: Rule | null): Draft {
  return {
    name: rule?.name ?? '',
    enabled: rule?.enabled ?? true,
    trigger: rule?.trigger ?? 'plant-out',
    scope: rule?.scope ?? 'all',
    plantRef: rule?.scope === 'plant' ? rule.scopeRef : null,
    category: rule?.scope === 'category' ? (rule.scopeRef ?? '') : '',
    taskKind: rule?.taskKind ?? 'water',
    title: rule?.title ?? '',
    mode: rule?.mode ?? 'once',
    offsetDays: String(rule?.offsetDays ?? 7),
    windowDays: rule?.windowDays === null || rule === null ? '' : String(rule.windowDays),
    everyDays: String(rule?.everyDays ?? 3),
    untilKind: rule?.untilKind ?? '',
  };
}

const days = (text: string, min: number, max: number): number | null => {
  if (!/^\d+$/.test(text.trim())) return null;
  const value = Number(text.trim());
  return value >= min && value <= max ? value : null;
};

type Checked = { input: RuleInput } | { error: 'scope' | 'offset' | 'window' | 'every' | 'title' };

function check(draft: Draft): Checked {
  const offsetDays = days(draft.offsetDays, 0, 730);
  if (offsetDays === null) return { error: 'offset' };
  const windowDays = draft.windowDays.trim() === '' ? null : days(draft.windowDays, 0, 365);
  if (draft.mode === 'once' && draft.windowDays.trim() !== '' && windowDays === null) {
    return { error: 'window' };
  }
  const everyDays = days(draft.everyDays, 1, 365);
  if (draft.mode === 'repeat' && everyDays === null) return { error: 'every' };
  const scopeRef =
    draft.scope === 'plant' ? draft.plantRef : draft.scope === 'category' ? draft.category : null;
  if (draft.scope !== 'all' && !scopeRef) return { error: 'scope' };
  if (draft.taskKind === 'other' && draft.title.trim() === '') return { error: 'title' };
  return {
    input: {
      name: draft.name.trim() || null,
      enabled: draft.enabled,
      trigger: draft.trigger,
      scope: draft.scope,
      scopeRef: scopeRef || null,
      taskKind: draft.taskKind,
      title: draft.title.trim() || null,
      mode: draft.mode,
      offsetDays,
      windowDays: draft.mode === 'once' ? windowDays : null,
      everyDays: draft.mode === 'repeat' ? everyDays : null,
      untilKind: draft.mode === 'repeat' && draft.untilKind ? draft.untilKind : null,
    },
  };
}

function RuleForm(props: {
  rule: Rule | null;
  state: Ready;
  library: ResolvedLibrary;
  categories: PlantCategory[];
  onDone: () => void;
}) {
  const { rule, state, library, categories, onDone } = props;
  const t = useT();
  const id = useId();
  const ids = {
    name: `${id}-name`,
    trigger: `${id}-trigger`,
    scope: `${id}-scope`,
    category: `${id}-category`,
    task: `${id}-task`,
    title: `${id}-title`,
    offset: `${id}-offset`,
    window: `${id}-window`,
    every: `${id}-every`,
    until: `${id}-until`,
  };
  const [draft, setDraft] = useState(() => draftOf(rule));
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) =>
    setDraft((current) => ({ ...current, [key]: value }));
  const action = useAction();
  const checked = check(draft);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if ('error' in checked) return action.fail(`rules.error.${checked.error}`);
    const ok = await action.run(async () => {
      if (rule) {
        await updateRule(getRepository(), state.workspaceId, rule.id, checked.input, gardenDate());
        return t('rules.saved');
      }
      await createRule(getRepository(), state.workspaceId, checked.input);
      return t('rules.created');
    });
    if (ok) onDone();
  };

  return (
    <section className="card" aria-labelledby={`${id}-heading`}>
      <h2 id={`${id}-heading`}>{t(rule ? 'rules.form.edit' : 'rules.form.new')}</h2>
      <form className="stack" onSubmit={(event) => void submit(event)} data-testid="rule-form">
        <div className="form-field">
          <label htmlFor={ids.name}>{t('rules.field.name')}</label>
          <input
            id={ids.name}
            value={draft.name}
            maxLength={200}
            autoComplete="off"
            onChange={(event) => set('name', event.target.value)}
          />
        </div>
        <div className="inline-form">
          <div className="form-field">
            <label htmlFor={ids.trigger}>{t('rules.field.trigger')}</label>
            <select
              id={ids.trigger}
              value={draft.trigger}
              onChange={(event) => set('trigger', event.target.value as Rule['trigger'])}
            >
              {ruleTriggers.map((kind) => (
                <option key={kind} value={kind}>
                  {t(`event.${kind}`)}
                </option>
              ))}
            </select>
          </div>
          <div className="form-field">
            <label htmlFor={ids.scope}>{t('rules.field.scope')}</label>
            <select
              id={ids.scope}
              value={draft.scope}
              onChange={(event) => set('scope', event.target.value as RuleScope)}
            >
              <option value="all">{t('rules.scope.all')}</option>
              <option value="plant">{t('rules.scope.plant')}</option>
              <option value="category">{t('rules.scope.category')}</option>
            </select>
          </div>
          {draft.scope === 'plant' && (
            <PlantSelect
              library={library}
              value={draft.plantRef}
              onChange={(value) => set('plantRef', value)}
            />
          )}
          {draft.scope === 'category' && (
            <div className="form-field">
              <label htmlFor={ids.category}>{t('rules.scope.category')}</label>
              <select
                id={ids.category}
                value={draft.category}
                onChange={(event) => set('category', event.target.value)}
              >
                <option value="">{t('rules.field.choose')}</option>
                {[...systemCategories, ...categories.map((category) => category.id)].map(
                  (value) => (
                    <option key={value} value={value}>
                      {categoryName(value, categories, t)}
                    </option>
                  ),
                )}
              </select>
            </div>
          )}
        </div>
        <div className="inline-form">
          <div className="form-field">
            <label htmlFor={ids.task}>{t('rules.field.task')}</label>
            <select
              id={ids.task}
              value={draft.taskKind}
              onChange={(event) => set('taskKind', event.target.value as TaskKind)}
            >
              {taskKinds.map((kind) => (
                <option key={kind} value={kind}>
                  {t(`taskKind.${kind}`)}
                </option>
              ))}
            </select>
          </div>
          <div className="form-field">
            <label htmlFor={ids.title}>{t('rules.field.title')}</label>
            <input
              id={ids.title}
              value={draft.title}
              maxLength={200}
              autoComplete="off"
              onChange={(event) => set('title', event.target.value)}
            />
          </div>
        </div>
        <fieldset className="field-group">
          <legend>{t('rules.field.mode')}</legend>
          {(['once', 'repeat'] as const).map((mode) => (
            <div className="check" key={mode}>
              <label>
                <input
                  type="radio"
                  name={`${id}-mode`}
                  checked={draft.mode === mode}
                  onChange={() => set('mode', mode)}
                />
                <span>{t(`rules.mode.${mode}`)}</span>
              </label>
            </div>
          ))}
        </fieldset>
        <div className="inline-form">
          <div className="form-field">
            <label htmlFor={ids.offset}>
              {t(draft.mode === 'once' ? 'rules.field.offset' : 'rules.field.firstAfter')}
            </label>
            <input
              id={ids.offset}
              inputMode="numeric"
              value={draft.offsetDays}
              onChange={(event) => set('offsetDays', event.target.value)}
            />
          </div>
          {draft.mode === 'once' ? (
            <div className="form-field">
              <label htmlFor={ids.window}>{t('rules.field.window')}</label>
              <input
                id={ids.window}
                inputMode="numeric"
                value={draft.windowDays}
                onChange={(event) => set('windowDays', event.target.value)}
              />
            </div>
          ) : (
            <>
              <div className="form-field">
                <label htmlFor={ids.every}>{t('rules.field.every')}</label>
                <input
                  id={ids.every}
                  inputMode="numeric"
                  value={draft.everyDays}
                  onChange={(event) => set('everyDays', event.target.value)}
                />
              </div>
              <div className="form-field">
                <label htmlFor={ids.until}>{t('rules.field.until')}</label>
                <select
                  id={ids.until}
                  value={draft.untilKind}
                  onChange={(event) => set('untilKind', event.target.value as EventKind | '')}
                >
                  <option value="">{t('rules.field.untilClose')}</option>
                  {eventKinds
                    .filter((kind) => kind !== 'split' && kind !== 'note' && kind !== 'close')
                    .map((kind) => (
                      <option key={kind} value={kind}>
                        {t(`event.${kind}`)}
                      </option>
                    ))}
                </select>
              </div>
            </>
          )}
        </div>
        <div className="check">
          <label>
            <input
              type="checkbox"
              checked={draft.enabled}
              onChange={(event) => set('enabled', event.target.checked)}
            />
            <span>{t('rules.field.enabled')}</span>
          </label>
        </div>
        {'input' in checked && (
          <p className="muted" data-testid="rule-description">
            {describeRule(checked.input, library, categories, t)}
          </p>
        )}
        <div className="actions">
          <button type="submit" className="primary" disabled={action.busy}>
            {t(rule ? 'rules.save' : 'rules.create')}
          </button>
          <button type="button" onClick={onDone}>
            {t('plant.cancel')}
          </button>
        </div>
        {action.view('rule-form')}
      </form>
      {'input' in checked && <TestRun input={checked.input} state={state} />}
    </section>
  );
}

/** Testlauf (E3): zeigt an einer Gruppe, welche Aufgaben die Regel heute anlegen würde. */
function TestRun({ input, state }: { input: RuleInput; state: Ready }) {
  const t = useT();
  const [{ locale }] = useDeviceSettings();
  const id = useId();
  const [groupId, setGroupId] = useState<string>('');
  const groups = state.groups.filter((entry) => entry.summary.status !== 'closed');
  const group: GroupView | undefined = groups.find((entry) => entry.group.id === groupId);
  const library = state.inventory.library;
  const today = gardenDate();
  const rule: Rule = {
    ...input,
    enabled: true,
    id: 'preview',
    workspaceId: state.workspaceId,
    version: 1,
    createdAt: 0,
    updatedAt: 0,
    deletedAt: null,
  };
  const plant = group ? plantInfoOf(library, group.group.plantRef) : null;
  const tasks = group
    ? desiredTasksOf(rule, group.group.id, group.events.filter(isGroupEvent), plant, today)
    : [];
  return (
    <div className="stack" data-testid="rule-test">
      <h3>{t('rules.test.heading')}</h3>
      <div className="form-field">
        <label htmlFor={id}>{t('rules.test.group')}</label>
        <select id={id} value={groupId} onChange={(event) => setGroupId(event.target.value)}>
          <option value="">{t('rules.field.choose')}</option>
          {groups.map((entry) => (
            <option key={entry.group.id} value={entry.group.id}>
              {entry.name}
            </option>
          ))}
        </select>
      </div>
      {group && (
        <div aria-live="polite" data-testid="rule-test-result">
          {!ruleApplies(rule, plant) ? (
            <p>{t('rules.test.notApplicable')}</p>
          ) : tasks.length === 0 ? (
            <p>{t('rules.test.nothing')}</p>
          ) : (
            <>
              <p>{fill(t('rules.test.result'), { count: tasks.length })}</p>
              <ul className="plain-list">
                {tasks.map((task) => (
                  <li key={task.key}>
                    {task.title ?? t(`taskKind.${task.kind}`)} –{' '}
                    {formatGardenDate(task.due, locale)}
                    {task.latest &&
                      ` ${fill(t('rules.test.until'), { date: formatGardenDate(task.latest, locale) })}`}
                  </li>
                ))}
              </ul>
            </>
          )}
          <p className="muted">{t('rules.test.note')}</p>
        </div>
      )}
    </div>
  );
}
