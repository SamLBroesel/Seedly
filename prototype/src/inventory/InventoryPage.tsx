import { useCallback, useEffect, useId, useState, type FormEvent, type ReactNode } from 'react';
import { ZodError } from 'zod';
import { getRepository } from '../data/instance';
import { DomainError, type LotView } from '../data/repository';
import { useLiveQuery } from '../data/useLiveQuery';
import type { Locale } from '../i18n';
import { units, type Movement, type Unit, type Workspace } from '../domain/model';
import { formatQuantity, inventoryText, parseQuantity, type InventoryMessageKey } from './messages';

type T = (key: InventoryMessageKey) => string;
type Run = (action: () => Promise<unknown>) => Promise<boolean>;

const bookableReasons = ['inbound', 'outbound', 'correction'] as const;

export function InventoryPage({ locale }: { locale: Locale }) {
  const t: T = (key) => inventoryText(locale, key);
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  useEffect(() => {
    let cancelled = false;
    getRepository()
      .ensureWorkspace(inventoryText(locale, 'defaultWorkspace'))
      .then((ws) => {
        if (!cancelled) setWorkspace(ws);
      })
      .catch((error: unknown) => {
        if (!cancelled) setMessage({ kind: 'error', text: describe(error, locale) });
      });
    return () => {
      cancelled = true;
    };
    // Der Arbeitsbereich wird nur einmal angelegt; ein Sprachwechsel benennt ihn nicht um.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const run: Run = useCallback(
    async (action) => {
      try {
        await action();
        setMessage({ kind: 'ok', text: inventoryText(locale, 'saved') });
        return true;
      } catch (error) {
        setMessage({ kind: 'error', text: describe(error, locale) });
        return false;
      }
    },
    [locale],
  );

  return (
    <div className="stack">
      <section className="card">
        <h1 tabIndex={-1}>{t('heading')}</h1>
        <p>{t('intro')}</p>
        <p className="muted">
          {t('workspace')}: {workspace ? workspace.name : t('loading')}
        </p>
        <div aria-live="polite" className="form-feedback">
          {message?.kind === 'ok' && <p role="status">{message.text}</p>}
        </div>
        {message?.kind === 'error' && (
          <p role="alert" className="form-error">
            {message.text}
          </p>
        )}
      </section>
      {workspace && (
        <>
          <NewLotForm t={t} run={run} workspaceId={workspace.id} />
          <LotList t={t} run={run} locale={locale} workspaceId={workspace.id} />
        </>
      )}
      <OutboxPanel t={t} locale={locale} />
    </div>
  );
}

function describe(error: unknown, locale: Locale): string {
  if (error instanceof DomainError) return inventoryText(locale, `error.${error.code}`);
  if (error instanceof ZodError) return inventoryText(locale, 'error.invalid');
  const detail = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
  return `${inventoryText(locale, 'error.storage')} ${detail}`;
}

function submitForm(run: Run, action: (data: FormData) => Promise<unknown>) {
  return (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    void run(() => action(data)).then((ok) => {
      if (ok) form.reset();
    });
  };
}

function text(data: FormData, name: string): string {
  const value = data.get(name);
  return typeof value === 'string' ? value : '';
}

function Field(props: { label: string; hint?: string; children: (id: string) => ReactNode }) {
  const id = useId();
  return (
    <div className="form-field">
      <label htmlFor={id}>{props.label}</label>
      {props.children(id)}
      {props.hint && <small className="muted">{props.hint}</small>}
    </div>
  );
}

function NewLotForm({ t, run, workspaceId }: { t: T; run: Run; workspaceId: string }) {
  return (
    <section className="card" aria-labelledby="new-lot-heading">
      <h2 id="new-lot-heading">{t('newLotHeading')}</h2>
      <form
        className="form-grid"
        onSubmit={submitForm(run, (data) => {
          const initial = text(data, 'initial');
          const unit = text(data, 'unit') as Unit;
          return getRepository().createLot({
            workspaceId,
            name: text(data, 'name'),
            unit,
            ...(initial.trim() ? { initialQuantity: parseQuantity(initial) } : {}),
          });
        })}
      >
        <Field label={t('name')}>
          {(id) => <input id={id} name="name" required maxLength={200} autoComplete="off" />}
        </Field>
        <Field label={t('unit')}>
          {(id) => (
            <select id={id} name="unit" defaultValue="piece">
              {units.map((unit) => (
                <option key={unit} value={unit}>
                  {t(`unitName.${unit}`)}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field label={t('initialQuantity')}>
          {(id) => <input id={id} name="initial" inputMode="decimal" autoComplete="off" />}
        </Field>
        <div className="form-submit">
          <button type="submit" className="primary">
            {t('create')}
          </button>
        </div>
      </form>
    </section>
  );
}

function LotList(props: { t: T; run: Run; locale: Locale; workspaceId: string }) {
  const { t, workspaceId } = props;
  const lots = useLiveQuery(() => getRepository().listLots(workspaceId), `lots:${workspaceId}`);
  return (
    <section className="card" aria-labelledby="lots-heading">
      <h2 id="lots-heading">{t('lotsHeading')}</h2>
      {lots.status === 'loading' && <p>{t('loading')}</p>}
      {lots.status === 'error' && <p role="alert">{describe(lots.error, props.locale)}</p>}
      {lots.status === 'ready' && lots.value.length === 0 && <p>{t('noLots')}</p>}
      {lots.status === 'ready' && lots.value.length > 0 && (
        <ul className="lot-list">
          {lots.value.map((view) => (
            <li key={view.lot.id}>
              <LotCard {...props} view={view} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function LotCard({ t, run, locale, view }: { t: T; run: Run; locale: Locale; view: LotView }) {
  const { lot, stock } = view;
  const headingId = useId();
  const unitLabel = t(`unit.${lot.unit}`);
  return (
    <article className="lot" aria-labelledby={headingId} data-testid="lot">
      <header className="lot-header">
        <h3 id={headingId}>{lot.name}</h3>
        <p className="lot-stock">
          <span className="visually-hidden">{t('stock')}: </span>
          <strong data-testid="stock">
            {formatQuantity(stock.quantity, locale)} {unitLabel}
          </strong>
        </p>
      </header>
      {stock.negative && (
        <p className="warning">
          <span aria-hidden="true">⚠ </span>
          {t('negativeStock')}
        </p>
      )}
      {stock.incompatibleCount > 0 && (
        <p className="warning">
          {t('incompatible')} {stock.incompatibleCount}
        </p>
      )}

      <details>
        <summary>{t('movementHeading')}</summary>
        <form
          className="form-grid"
          onSubmit={submitForm(run, (data) =>
            getRepository().addMovement({
              lotId: lot.id,
              quantity: parseQuantity(text(data, 'quantity')),
              reason: text(data, 'reason') as (typeof bookableReasons)[number],
            }),
          )}
        >
          <Field label={`${t('quantity')} (${unitLabel})`} hint={t('quantityHint')}>
            {(id) => (
              <input id={id} name="quantity" required inputMode="decimal" autoComplete="off" />
            )}
          </Field>
          <Field label={t('reason')}>
            {(id) => (
              <select id={id} name="reason" defaultValue="inbound">
                {bookableReasons.map((reason) => (
                  <option key={reason} value={reason}>
                    {t(`reason.${reason}`)}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <div className="form-submit">
            <button type="submit">{t('book')}</button>
          </div>
        </form>
        <MovementHistory t={t} locale={locale} lotId={lot.id} unitLabel={unitLabel} />
      </details>

      <details>
        <summary>{t('tasksHeading')}</summary>
        <TaskSection t={t} run={run} locale={locale} lotId={lot.id} unitLabel={unitLabel} />
      </details>

      <details>
        <summary>{t('notesHeading')}</summary>
        <NoteSection t={t} run={run} locale={locale} lotId={lot.id} />
      </details>

      <details>
        <summary>{t('renameHeading')}</summary>
        <form
          className="form-grid"
          onSubmit={submitForm(run, (data) =>
            getRepository().renameLot(lot.id, text(data, 'name')),
          )}
        >
          <Field label={t('newName')}>
            {(id) => (
              <input
                id={id}
                name="name"
                required
                maxLength={200}
                defaultValue={lot.name}
                autoComplete="off"
              />
            )}
          </Field>
          <div className="form-submit">
            <button type="submit">{t('rename')}</button>
          </div>
        </form>
        <div className="actions">
          <button
            type="button"
            onClick={() => {
              if (window.confirm(t('confirmDelete').replace('{name}', lot.name))) {
                void run(() => getRepository().deleteLot(lot.id));
              }
            }}
          >
            {t('delete')}
          </button>
        </div>
      </details>
    </article>
  );
}

function MovementHistory(props: { t: T; locale: Locale; lotId: string; unitLabel: string }) {
  const { t, lotId } = props;
  const movements = useLiveQuery(() => getRepository().listMovements(lotId), `movements:${lotId}`);
  if (movements.status !== 'ready') return null;
  return (
    <>
      <h4>{t('historyHeading')}</h4>
      {movements.value.length === 0 ? (
        <p className="muted">{t('noMovements')}</p>
      ) : (
        <ul className="plain-list">
          {movements.value.map((movement) => (
            <li key={movement.id}>
              <MovementLine {...props} movement={movement} />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function MovementLine(props: { t: T; locale: Locale; unitLabel: string; movement: Movement }) {
  const { t, locale, movement } = props;
  const sign = movement.quantity > 0 ? '+' : '';
  return (
    <>
      <time dateTime={new Date(movement.occurredAt).toISOString()}>
        {formatTime(movement.occurredAt, locale)}
      </time>{' '}
      {sign}
      {formatQuantity(movement.quantity, locale)} {props.unitLabel} ·{' '}
      {t(`reason.${movement.reason}`)}
    </>
  );
}

function TaskSection(props: { t: T; run: Run; locale: Locale; lotId: string; unitLabel: string }) {
  const { t, run, lotId } = props;
  const tasks = useLiveQuery(() => getRepository().listTasks(lotId), `tasks:${lotId}`);
  return (
    <>
      <form
        className="form-grid"
        onSubmit={submitForm(run, (data) =>
          getRepository().createTask({
            lotId,
            title: text(data, 'title'),
            quantity: parseQuantity(text(data, 'quantity')),
          }),
        )}
      >
        <Field label={t('taskTitle')}>
          {(id) => <input id={id} name="title" required maxLength={200} autoComplete="off" />}
        </Field>
        <Field label={`${t('taskQuantity')} (${props.unitLabel})`}>
          {(id) => (
            <input id={id} name="quantity" required inputMode="decimal" autoComplete="off" />
          )}
        </Field>
        <div className="form-submit">
          <button type="submit">{t('addTask')}</button>
        </div>
      </form>
      {tasks.status === 'ready' &&
        (tasks.value.length === 0 ? (
          <p className="muted">{t('noTasks')}</p>
        ) : (
          <ul className="plain-list">
            {tasks.value.map((task) => (
              <li key={task.id} className="row">
                <span>
                  {task.title} · −{formatQuantity(task.quantity, props.locale)} {props.unitLabel} ·{' '}
                  {task.status === 'done' ? t('taskDone') : t('taskOpen')}
                </span>
                {task.status === 'open' && (
                  <button
                    type="button"
                    onClick={() => void run(() => getRepository().completeTask(task.id))}
                  >
                    {t('completeTask')}
                    <span className="visually-hidden">: {task.title}</span>
                  </button>
                )}
              </li>
            ))}
          </ul>
        ))}
    </>
  );
}

function NoteSection(props: { t: T; run: Run; locale: Locale; lotId: string }) {
  const { t, run, lotId, locale } = props;
  const notes = useLiveQuery(() => getRepository().listNotes(lotId), `notes:${lotId}`);
  return (
    <>
      <form
        className="form-grid"
        onSubmit={submitForm(run, (data) =>
          getRepository().addNote({ lotId, text: text(data, 'text') }),
        )}
      >
        <Field label={t('noteText')}>
          {(id) => <textarea id={id} name="text" required maxLength={5000} rows={3} />}
        </Field>
        <div className="form-submit">
          <button type="submit">{t('addNote')}</button>
        </div>
      </form>
      {notes.status === 'ready' &&
        (notes.value.length === 0 ? (
          <p className="muted">{t('noNotes')}</p>
        ) : (
          <ul className="plain-list">
            {notes.value.map((note) => (
              <li key={note.id} className="row">
                <span>
                  <time dateTime={new Date(note.createdAt).toISOString()}>
                    {formatTime(note.createdAt, locale)}
                  </time>{' '}
                  {note.text}
                </span>
                <button
                  type="button"
                  onClick={() => void run(() => getRepository().deleteNote(note.id))}
                >
                  {t('deleteNote')}
                </button>
              </li>
            ))}
          </ul>
        ))}
    </>
  );
}

function OutboxPanel({ t, locale }: { t: T; locale: Locale }) {
  const summary = useLiveQuery(() => getRepository().outboxSummary(10), 'outbox');
  if (summary.status !== 'ready') return null;
  const { deviceId, pending, recent } = summary.value;
  return (
    <section className="card" aria-labelledby="outbox-heading">
      <h2 id="outbox-heading">{t('outboxHeading')}</h2>
      <dl className="facts">
        <div>
          <dt>{t('device')}</dt>
          <dd>{deviceId ?? t('noDevice')}</dd>
        </div>
        <div>
          <dt>{t('pending')}</dt>
          <dd data-testid="outbox-pending">{pending}</dd>
        </div>
      </dl>
      {recent.length > 0 && (
        <>
          <h3>{t('recentOps')}</h3>
          <ol className="log" reversed>
            {recent.map((op) => (
              <li key={op.operationId}>
                #{op.deviceSeq} {formatTime(op.createdAt, locale)} {op.entityType} {op.action}{' '}
                {op.entityId.slice(-8)}
              </li>
            ))}
          </ol>
        </>
      )}
    </section>
  );
}

function formatTime(ms: number, locale: Locale): string {
  return new Date(ms).toLocaleString(locale === 'de' ? 'de-DE' : 'en-GB', {
    dateStyle: 'short',
    timeStyle: 'medium',
  });
}
