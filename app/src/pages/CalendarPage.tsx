import { useId, useMemo, useState, type FormEvent } from 'react';
import { useCultivation, type TaskView } from '../cultivation/useCultivation';
import { getRepository } from '../data/instance';
import { fill } from '../i18n';
import { gardenDate } from '../inventory/actions';
import { formatGardenDate } from '../inventory/format';
import { hrefForSowing } from '../router';
import { useDeviceSettings } from '../settings';
import { createTask } from '../tasks/actions';
import {
  agendaOf,
  plantsInStock,
  recommendationsFor,
  shiftMonth,
  tasksByDay,
} from '../tasks/calendar';
import { taskKinds, type TaskKind } from '../tasks/model';
import { addDays } from '../tasks/sequences';
import { Heading, useT } from '../ui';
import { CalendarTabs } from './CalendarTabs';
import { LocationSelect } from './InventoryFields';
import { firstOfGroups, ShowAllToggle } from './ShowAll';
import { TaskItem } from './TaskItem';
import { useAction } from './useAction';

type Ready = Extract<ReturnType<typeof useCultivation>, { status: 'ready' }>;

/** Tage voraus in „Heute und anstehend“. */
const horizonDays = 14;

/** Kalender (0.3 Schritt 3, C9): Heute und anstehend, Monat, Empfehlungen (C3), eigene Aufgaben. */
export function CalendarPage() {
  const t = useT();
  const state = useCultivation();
  return (
    <>
      <CalendarTabs current="calendar" />
      <section className="card">
        <Heading>{t('calendar.heading')}</Heading>
        <p className="muted">{t('calendar.intro')}</p>
      </section>
      {state.status === 'loading' && (
        <section className="card">
          <p role="status">{t('garden.loading')}</p>
        </section>
      )}
      {state.status === 'error' && (
        <section className="card">
          <p role="alert">{t('garden.loadFailed')}</p>
        </section>
      )}
      {state.status === 'ready' && <Calendar state={state} />}
    </>
  );
}

function Calendar({ state }: { state: Ready }) {
  const t = useT();
  const kindId = useId();
  const [areaId, setAreaId] = useState<string | null>(null);
  const [kind, setKind] = useState<TaskKind | ''>('');
  // Filter: Fläche schließt Unterflächen ein.
  const filtered = state.tasks.filter((view) => {
    if (kind && view.task.kind !== kind) return false;
    if (areaId === null) return true;
    return view.area !== null && view.area.path.length > 0 && isWithin(state, view, areaId);
  });
  return (
    <>
      <section className="card" aria-labelledby="calendar-filter">
        <h2 id="calendar-filter">{t('calendar.filter')}</h2>
        <div className="inline-form">
          <LocationSelect
            tree={state.tree}
            value={areaId}
            onChange={setAreaId}
            label={t('cultivation.area')}
            noneLabel={t('calendar.allAreas')}
          />
          <div className="form-field">
            <label htmlFor={kindId}>{t('calendar.kind')}</label>
            <select
              id={kindId}
              value={kind}
              onChange={(event) => setKind(event.target.value as TaskKind | '')}
            >
              <option value="">{t('calendar.allKinds')}</option>
              {taskKinds.map((value) => (
                <option key={value} value={value}>
                  {t(`taskKind.${value}`)}
                </option>
              ))}
            </select>
          </div>
        </div>
      </section>
      <Agenda state={state} tasks={filtered.filter((view) => view.open)} />
      <Month state={state} tasks={filtered} />
      <NewTask state={state} />
    </>
  );
}

/** Liegt die wirksame Fläche der Aufgabe in `areaId` (oder darunter)? */
function isWithin(state: Ready, view: TaskView, areaId: string): boolean {
  let node = view.area;
  while (node) {
    if (node.item.id === areaId) return true;
    node = node.item.parentId ? (state.tree.byId.get(node.item.parentId) ?? null) : null;
  }
  return false;
}

/**
 * Je Abschnitt zunächst die ersten Aufgaben (0.4 Schritt 5, Vorschlag 1 aus 0.3): Mit Regeln
 * entstehen leicht Hunderte gleichzeitig fällige Aufgaben, jede mit Bedienelementen; alle auf
 * einmal zu zeichnen dauerte auf einem langsamen Telefon zu lange.
 */
export const agendaSectionLimit = 30;

function TaskList({ state, tasks, testId }: { state: Ready; tasks: TaskView[]; testId: string }) {
  const t = useT();
  const listId = useId();
  const [all, setAll] = useState(false);
  const limited = tasks.length > agendaSectionLimit;
  const shown = limited && !all ? tasks.slice(0, agendaSectionLimit) : tasks;
  return (
    <>
      <ul className="plain-list" id={listId} data-testid={testId}>
        {shown.map((view) => (
          <TaskItem
            key={view.task.id}
            view={view}
            workspaceId={state.workspaceId}
            library={state.inventory.library}
            disabledSequences={state.disabledSequences}
          />
        ))}
      </ul>
      {limited && (
        <div className="actions">
          <button
            type="button"
            aria-expanded={all}
            aria-controls={listId}
            onClick={() => setAll(!all)}
            data-testid={`${testId}-all`}
          >
            {all
              ? fill(t('calendar.showFirst'), { count: agendaSectionLimit })
              : fill(t('calendar.showAll'), { count: tasks.length })}
          </button>
        </div>
      )}
    </>
  );
}

function Agenda({ state, tasks }: { state: Ready; tasks: TaskView[] }) {
  const t = useT();
  const today = gardenDate();
  const agenda = agendaOf(
    tasks.map((view) => ({
      ...view,
      id: view.task.id,
      due: view.task.due,
      latest: view.task.latest,
    })),
    today,
    addDays(today, horizonDays),
  );
  const empty = agenda.overdue.length + agenda.today.length + agenda.upcoming.length === 0;
  return (
    <section className="card" aria-labelledby="calendar-agenda">
      <h2 id="calendar-agenda">{t('calendar.agenda')}</h2>
      {empty && <p>{t('calendar.agenda.empty')}</p>}
      {agenda.overdue.length > 0 && (
        <>
          <h3>{fill(t('calendar.overdue'), { count: agenda.overdue.length })}</h3>
          <TaskList state={state} tasks={agenda.overdue} testId="agenda-overdue" />
        </>
      )}
      {agenda.today.length > 0 && (
        <>
          <h3>{fill(t('calendar.today'), { count: agenda.today.length })}</h3>
          <TaskList state={state} tasks={agenda.today} testId="agenda-today" />
        </>
      )}
      {agenda.upcoming.length > 0 && (
        <>
          <h3>
            {fill(t('calendar.upcoming'), { count: agenda.upcoming.length, days: horizonDays })}
          </h3>
          <TaskList state={state} tasks={agenda.upcoming} testId="agenda-upcoming" />
        </>
      )}
    </section>
  );
}

function Month({ state, tasks }: { state: Ready; tasks: TaskView[] }) {
  const t = useT();
  const [{ locale }] = useDeviceSettings();
  const allId = useId();
  const [month, setMonth] = useState(gardenDate().slice(0, 7));
  const [all, setAll] = useState(false);
  const daysId = useId();
  const [allDays, setAllDays] = useState(false);
  const title = new Intl.DateTimeFormat(locale, {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${month}-01T00:00:00Z`));
  const visible = tasks.filter((view) => view.open || view.task.status !== 'planned');
  const days = tasksByDay(
    visible.map((view) => ({ ...view, id: view.task.id, due: view.task.due })),
    month,
  );
  // Ganzer Monat zuerst mit den ersten Aufgaben (E9, wie die Abschnitte oben).
  const total = [...days.values()].reduce((sum, entries) => sum + entries.length, 0);
  const monthLimited = total > agendaSectionLimit;
  const shownDays = monthLimited && !allDays ? firstOfGroups(days, agendaSectionLimit) : [...days];
  const stocked = useMemo(
    () =>
      plantsInStock(
        state.inventory.lots.map((entry) => ({
          plantRef: entry.lot.plantRef,
          quantity: entry.stock.quantity,
          deleted: entry.lot.deletedAt !== null,
        })),
      ),
    [state.inventory.lots],
  );
  const recommendations = recommendationsFor(
    Number(month.slice(5, 7)),
    state.inventory.library,
    stocked,
    all,
  );
  return (
    <section className="card" aria-labelledby="calendar-month">
      <h2 id="calendar-month" aria-live="polite">
        {title}
      </h2>
      <div className="actions">
        <button type="button" onClick={() => setMonth(shiftMonth(month, -1))}>
          {t('calendar.previous')}
        </button>
        <button type="button" onClick={() => setMonth(gardenDate().slice(0, 7))}>
          {t('calendar.current')}
        </button>
        <button type="button" onClick={() => setMonth(shiftMonth(month, 1))}>
          {t('calendar.next')}
        </button>
      </div>
      <h3>{t('calendar.monthTasks')}</h3>
      {days.size === 0 ? (
        <p>{t('calendar.monthEmpty')}</p>
      ) : (
        <ul className="plain-list" data-testid="month-days" id={daysId}>
          {shownDays.map(([day, entries]) => (
            <li key={day}>
              <h4>{formatGardenDate(day, locale)}</h4>
              <TaskList state={state} tasks={entries} testId="month-tasks" />
            </li>
          ))}
        </ul>
      )}
      {monthLimited && (
        <ShowAllToggle
          all={allDays}
          onToggle={setAllDays}
          total={total}
          limit={agendaSectionLimit}
          controls={daysId}
          testId="month-all"
        />
      )}
      <h3>{t('calendar.recommendations')}</h3>
      <div className="check">
        <input
          id={allId}
          type="checkbox"
          checked={all}
          onChange={(event) => setAll(event.target.checked)}
        />
        <label htmlFor={allId}>{t('calendar.recommendations.all')}</label>
      </div>
      {recommendations.length === 0 ? (
        <p>{all ? t('calendar.recommendations.noneAll') : t('calendar.recommendations.none')}</p>
      ) : (
        <ul className="plain-list" data-testid="recommendations">
          {recommendations.map((entry) => (
            <li key={entry.plant.ref} className="row">
              <span>
                <strong>{entry.plant.values.name}</strong>{' '}
                <span className="muted">
                  {entry.kinds.map((value) => t(`recommendation.${value}`)).join(', ')}
                </span>
                {entry.inStock && <span className="badge">{t('calendar.inStock')}</span>}
              </span>
              <a
                href={hrefForSowing({ plantRef: entry.plant.ref })}
                aria-label={fill(t('calendar.startNamed'), { name: entry.plant.values.name ?? '' })}
              >
                {t('calendar.start')}
              </a>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function NewTask({ state }: { state: Ready }) {
  const t = useT();
  const ids = { title: useId(), kind: useId(), group: useId(), due: useId(), note: useId() };
  const [title, setTitle] = useState('');
  const [kind, setKind] = useState<TaskKind>('other');
  const [groupId, setGroupId] = useState<string | null>(null);
  const [areaId, setAreaId] = useState<string | null>(null);
  const [due, setDue] = useState(gardenDate());
  const [note, setNote] = useState('');
  const { busy, run, view, fail } = useAction();
  const groups = state.groups.filter((entry) => entry.summary.status !== 'closed');

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!title.trim() && (groupId === null || kind === 'other')) {
      return fail('tasks.error.title');
    }
    if (!due) return fail('stock.error.date');
    const ok = await run(async () => {
      await createTask(getRepository(), state.workspaceId, {
        title: title.trim() || null,
        kind,
        groupId,
        areaId: groupId === null ? areaId : null,
        due,
        note: note.trim() || null,
      });
      return t('tasks.created');
    });
    if (ok) {
      setTitle('');
      setNote('');
    }
  };

  return (
    <section className="card" aria-labelledby="task-new">
      <h2 id="task-new">{t('tasks.new.heading')}</h2>
      <form className="stack" onSubmit={(event) => void submit(event)} data-testid="task-new">
        <div className="inline-form">
          <div className="form-field">
            <label htmlFor={ids.title}>{t('tasks.title')}</label>
            <input
              id={ids.title}
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              maxLength={200}
              autoComplete="off"
            />
          </div>
          <div className="form-field">
            <label htmlFor={ids.kind}>{t('calendar.kind')}</label>
            <select
              id={ids.kind}
              value={kind}
              onChange={(event) => setKind(event.target.value as TaskKind)}
            >
              {taskKinds.map((value) => (
                <option key={value} value={value}>
                  {t(`taskKind.${value}`)}
                </option>
              ))}
            </select>
          </div>
          <div className="form-field">
            <label htmlFor={ids.due}>{t('tasks.due')}</label>
            <input
              id={ids.due}
              type="date"
              value={due}
              onChange={(event) => setDue(event.target.value)}
            />
          </div>
        </div>
        <div className="inline-form">
          <div className="form-field">
            <label htmlFor={ids.group}>{t('tasks.group')}</label>
            <select
              id={ids.group}
              value={groupId ?? ''}
              onChange={(event) => setGroupId(event.target.value || null)}
            >
              <option value="">{t('tasks.groupNone')}</option>
              {groups.map((entry) => (
                <option key={entry.group.id} value={entry.group.id}>
                  {entry.name}
                </option>
              ))}
            </select>
          </div>
          {groupId === null && (
            <LocationSelect
              tree={state.tree}
              value={areaId}
              onChange={setAreaId}
              label={t('cultivation.area')}
              noneLabel={t('cultivation.areaNone')}
            />
          )}
        </div>
        <div className="form-field">
          <label htmlFor={ids.note}>{t('garden.note')}</label>
          <input
            id={ids.note}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            maxLength={2000}
            autoComplete="off"
          />
        </div>
        <div className="actions">
          <button type="submit" className="primary" disabled={busy}>
            {t('tasks.new.submit')}
          </button>
        </div>
      </form>
      {view('task-new')}
    </section>
  );
}
