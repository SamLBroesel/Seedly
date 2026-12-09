import { useId, useState, type FormEvent } from 'react';
import { followUpsFor, type TaskView } from '../cultivation/useCultivation';
import { getRepository } from '../data/instance';
import { fill, type MessageKey } from '../i18n';
import { gardenDate } from '../inventory/actions';
import { formatGardenDate, parseAmount } from '../inventory/format';
import type { ResolvedLibrary } from '../library/resolve';
import { hrefForGroup } from '../router';
import { useDeviceSettings } from '../settings';
import { completeTask, setTaskSkipped, updateTask } from '../tasks/actions';
import { timingOf } from '../tasks/calendar';
import type { SequenceStep } from '../tasks/sequences';
import { useT } from '../ui';
import { useAction } from './useAction';

type T = ReturnType<typeof useT>;

/** Anzeigename: eigener Titel, sonst Art und Gruppe. */
export function taskName(view: TaskView, t: T): string {
  const kind = t(`taskKind.${view.task.kind}`);
  // Planaufgaben tragen den Pflanzennamen als Titel: Art davor („Vorkultur – Tomate“).
  if (view.task.title && view.task.origin === 'plan') return `${kind} – ${view.task.title}`;
  if (view.task.title) return view.task.title;
  return view.group ? `${kind} – ${view.group.name}` : kind;
}

/** Anzahl erforderlich (Keimung, Verlust) oder möglich beim Erledigen. */
const countKinds = new Set(['germination', 'loss', 'prick-out', 'plant-out']);
const requiredCount = new Set(['germination', 'loss']);

export function TaskItem(props: {
  view: TaskView;
  workspaceId: string;
  library: ResolvedLibrary;
  /** Abgeschaltete Schritte der festen Abläufe. */
  disabledSequences: readonly SequenceStep[];
  /** Gruppe nicht verlinken (auf der Seite der Gruppe). */
  hideGroup?: boolean;
}) {
  const { view, workspaceId, library, disabledSequences } = props;
  const { task } = view;
  const t = useT();
  const [{ locale }] = useDeviceSettings();
  const ids = { date: useId(), count: useId(), due: useId() };
  const [mode, setMode] = useState<'view' | 'done' | 'move'>('view');
  const [date, setDate] = useState(gardenDate());
  // Planaufgabe: Anzahl aus dem Bedarf vorbelegt (E1).
  const [count, setCount] = useState(() => (view.plan ? String(view.plan.need.needed) : ''));
  const [due, setDue] = useState(task.due);
  const action = useAction();
  const name = taskName(view, t);
  const today = gardenDate();
  const timing = timingOf(task, today);
  const withCount =
    (view.group !== null && countKinds.has(task.kind)) || (view.plan !== null && !view.group);

  const complete = async (event: FormEvent) => {
    event.preventDefault();
    const parsed = count.trim() === '' ? null : parseAmount(count);
    if (count.trim() !== '' && (parsed === null || !Number.isInteger(parsed) || parsed < 0)) {
      return action.fail('cultivation.error.count');
    }
    if (withCount && requiredCount.has(task.kind) && parsed === null) {
      return action.fail('cultivation.error.countRequired');
    }
    await action.run(async () => {
      await completeTask(
        getRepository(),
        workspaceId,
        task.id,
        { occurredOn: date, count: withCount ? parsed : null },
        followUpsFor(
          library,
          view.group?.group.plantRef ?? view.plan?.entry.plantRef ?? null,
          disabledSequences,
        ),
      );
      return fill(t('tasks.completed'), { name });
    });
  };

  const move = async (event: FormEvent) => {
    event.preventDefault();
    if (!due) return action.fail('stock.error.date');
    const ok = await action.run(async () => {
      await updateTask(getRepository(), workspaceId, task.id, { due });
      return fill(t('tasks.moved'), { name, date: formatGardenDate(due, locale) });
    });
    if (ok) setMode('view');
  };

  const window =
    task.latest && task.latest !== task.due
      ? fill(t('tasks.window'), {
          due: formatGardenDate(task.due, locale),
          latest: formatGardenDate(task.latest, locale),
        })
      : fill(t('tasks.dueOn'), { due: formatGardenDate(task.due, locale) });
  const timingKey: MessageKey | null =
    task.status === 'planned'
      ? timing === 'overdue'
        ? 'tasks.timing.overdue'
        : timing === 'today'
          ? 'tasks.timing.today'
          : null
      : task.status === 'done'
        ? 'tasks.status.done'
        : 'tasks.status.skipped';

  return (
    <li className="stack" data-testid="task">
      <span>
        <strong>{name}</strong>{' '}
        {timingKey && (
          <span
            className={
              timing === 'overdue' && task.status === 'planned' ? 'badge badge--warning' : 'badge'
            }
          >
            {t(timingKey)}
          </span>
        )}
      </span>
      <span className="muted">
        {window}
        {view.area && ` · ${view.area.path.join(' / ')}`}
        {task.origin === 'sequence' && ` · ${t('tasks.origin.sequence')}`}
        {task.origin === 'rule' && ` · ${t('tasks.origin.rule')}`}
        {task.origin === 'plan' && ` · ${t('tasks.origin.plan')}`}
      </span>
      {view.plan && task.status === 'planned' && (
        <span className="muted" data-testid="task-plan-need">
          {fill(t(view.plan.need.unit === 'seed' ? 'plan.need.seeds' : 'plan.need.plants'), {
            count: String(view.plan.need.needed),
          })}
          {view.plan.need.missing > 0 &&
            ` · ${fill(t('plan.need.missing'), { count: String(view.plan.need.missing) })}`}
        </span>
      )}
      {!props.hideGroup && view.group && (
        <span>
          <a href={hrefForGroup(view.group.group.id)}>{view.group.name}</a>
        </span>
      )}
      {task.note && <span className="muted">{task.note}</span>}
      {task.status === 'planned' && mode === 'view' && (
        <div className="actions">
          <button
            type="button"
            className="primary"
            aria-label={fill(t('tasks.completeNamed'), { name })}
            onClick={() => setMode('done')}
          >
            {t('tasks.complete')}
          </button>
          <button
            type="button"
            aria-label={fill(t('tasks.moveNamed'), { name })}
            onClick={() => setMode('move')}
          >
            {t('tasks.move')}
          </button>
          <button
            type="button"
            aria-label={fill(t('tasks.skipNamed'), { name })}
            disabled={action.busy}
            onClick={() =>
              void action.run(async () => {
                await setTaskSkipped(getRepository(), workspaceId, task.id, true);
                return fill(t('tasks.skipped'), { name });
              })
            }
          >
            {t('tasks.skip')}
          </button>
        </div>
      )}
      {task.status === 'skipped' && (
        <div className="actions">
          <button
            type="button"
            aria-label={fill(t('tasks.reopenNamed'), { name })}
            disabled={action.busy}
            onClick={() =>
              void action.run(async () => {
                await setTaskSkipped(getRepository(), workspaceId, task.id, false);
                return fill(t('tasks.reopened'), { name });
              })
            }
          >
            {t('tasks.reopen')}
          </button>
        </div>
      )}
      {task.status === 'planned' && mode === 'done' && (
        <form
          className="inline-form"
          onSubmit={(event) => void complete(event)}
          aria-label={fill(t('tasks.completeNamed'), { name })}
        >
          <div className="form-field">
            <label htmlFor={ids.date}>{t('stock.book.date')}</label>
            <input
              id={ids.date}
              type="date"
              value={date}
              onChange={(event) => setDate(event.target.value)}
            />
          </div>
          {withCount && (
            <div className="form-field">
              <label htmlFor={ids.count}>
                {t(`cultivation.countFor.${task.kind as 'germination'}`)}
              </label>
              <input
                id={ids.count}
                inputMode="numeric"
                value={count}
                onChange={(event) => setCount(event.target.value)}
                size={6}
              />
            </div>
          )}
          <button type="submit" className="primary" disabled={action.busy}>
            {t('tasks.completeSubmit')}
          </button>
          <button type="button" onClick={() => setMode('view')}>
            {t('plant.cancel')}
          </button>
        </form>
      )}
      {task.status === 'planned' && mode === 'move' && (
        <form
          className="inline-form"
          onSubmit={(event) => void move(event)}
          aria-label={fill(t('tasks.moveNamed'), { name })}
        >
          <div className="form-field">
            <label htmlFor={ids.due}>{t('tasks.newDue')}</label>
            <input
              id={ids.due}
              type="date"
              value={due}
              onChange={(event) => setDue(event.target.value)}
            />
          </div>
          <button type="submit" className="primary" disabled={action.busy}>
            {t('locations.save')}
          </button>
          <button type="button" onClick={() => setMode('view')}>
            {t('plant.cancel')}
          </button>
        </form>
      )}
      {action.view(`task-${task.id}`)}
    </li>
  );
}
