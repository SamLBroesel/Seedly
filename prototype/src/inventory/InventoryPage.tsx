import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
  type FormEvent,
  type ReactNode,
} from 'react';
import { ZodError } from 'zod';
import { listSnapshots, readSnapshot, snapshotToJson, type SnapshotInfo } from '../data/backup';
import { defaultDatabaseName } from '../data/db';
import { databaseStore, getRepository, type DatabaseState } from '../data/instance';
import { DomainError, type LotView } from '../data/repository';
import { useLiveQuery } from '../data/useLiveQuery';
import { getSyncServices } from '../sync/instance';
import { ExportPanel } from './ExportPanel';
import { PhotoSection } from './PhotoSection';
import { SyncPanel } from './SyncPanel';
import type { Locale } from '../i18n';
import { units, type Movement, type Unit } from '../domain/model';
import {
  fill,
  formatQuantity,
  inventoryText,
  parseQuantity,
  type InventoryMessageKey,
} from './messages';

type T = (key: InventoryMessageKey) => string;
type Run = (action: () => Promise<unknown>) => Promise<boolean>;

// Art der Buchung bestimmt die Richtung; die Menge wird ohne Vorzeichen eingegeben
// (Android-Zifferntastaturen bieten oft kein Minus).
const bookingKinds = {
  inbound: { reason: 'inbound', direction: 'in' },
  outbound: { reason: 'outbound', direction: 'out' },
  'correction-in': { reason: 'correction', direction: 'in' },
  'correction-out': { reason: 'correction', direction: 'out' },
} as const;
type BookingKind = keyof typeof bookingKinds;

function isBookingKind(value: string): value is BookingKind {
  return Object.hasOwn(bookingKinds, value);
}

export function InventoryPage({ locale }: { locale: Locale }) {
  const t: T = (key) => inventoryText(locale, key);
  const database = useSyncExternalStore(databaseStore.subscribe, databaseStore.getState);
  switch (database.status) {
    case 'opening':
      return (
        <section className="card">
          <h1 tabIndex={-1}>{t('heading')}</h1>
          <p role="status">{t('db.opening')}</p>
        </section>
      );
    case 'outdated':
      return (
        <section className="card">
          <h1 tabIndex={-1}>{t('heading')}</h1>
          <p role="alert">{t('db.outdated')}</p>
          <div className="actions">
            <button type="button" className="primary" onClick={() => window.location.reload()}>
              {t('db.reload')}
            </button>
          </div>
        </section>
      );
    case 'failed':
      return <DatabaseFailure t={t} locale={locale} state={database} />;
    case 'ready':
      return <InventoryContent t={t} locale={locale} state={database} />;
  }
}

function DatabaseFailure(props: {
  t: T;
  locale: Locale;
  state: Extract<DatabaseState, { status: 'failed' }>;
}) {
  const { t, locale, state } = props;
  return (
    <div className="stack">
      <section className="card">
        <h1 tabIndex={-1}>{t('heading')}</h1>
        <p role="alert" className="form-error">
          {t(`db.failed.${state.reason}`)}
        </p>
        {state.storedVersion !== null && state.reason !== 'newer-version' && (
          <p>{fill(t('db.keptVersion'), { version: state.storedVersion })}</p>
        )}
        <p className="muted">
          {t('db.detail')}: <code>{state.detail}</code>
        </p>
      </section>
      <BackupPanel t={t} locale={locale} />
    </div>
  );
}

function InventoryContent(props: {
  t: T;
  locale: Locale;
  state: Extract<DatabaseState, { status: 'ready' }>;
}) {
  const { t, locale, state } = props;
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [backupVersion, setBackupVersion] = useState(0);
  // Einmal je Tab: Sitzung, Controller und aktiver Arbeitsbereich (siehe sync/instance).
  const [services] = useState(() =>
    getSyncServices(state.repository, inventoryText(locale, 'defaultWorkspace')),
  );
  // Nur den aktiven Arbeitsbereich beobachten: Fortschrittsmeldungen des Abgleichs sollen
  // nicht die ganze Seite neu zeichnen.
  const workspace = useSyncExternalStore(
    services.controller.subscribe,
    () => services.controller.getState().activeWorkspace,
  );

  useEffect(() => {
    let cancelled = false;
    services.ready.catch((error: unknown) => {
      if (!cancelled) setMessage({ kind: 'error', text: describe(error, locale) });
    });
    return () => {
      cancelled = true;
    };
  }, [services, locale]);

  // Auslöser: online, sichtbar, Intervall, neue lokale Änderungen.
  useEffect(() => services.controller.attach(), [services]);

  // Sichtbare Rückmeldung, solange gespeichert wird; nach kurzer Zeit mit Grund, falls die
  // lokale Datenbank belegt ist (z. B. Abgleich oder ein anderes Seedly-Fenster).
  const [saving, setSaving] = useState<'none' | 'saving' | 'slow'>('none');
  const savingCount = useRef(0);
  const slowTimer = useRef<number | undefined>(undefined);
  const run: Run = useCallback(
    async (action) => {
      savingCount.current += 1;
      setSaving((current) => (current === 'slow' ? 'slow' : 'saving'));
      window.clearTimeout(slowTimer.current);
      slowTimer.current = window.setTimeout(() => setSaving('slow'), slowSaveMs);
      try {
        await action();
        setMessage({ kind: 'ok', text: inventoryText(locale, 'saved') });
        return true;
      } catch (error) {
        setMessage({ kind: 'error', text: describe(error, locale) });
        return false;
      } finally {
        savingCount.current -= 1;
        if (savingCount.current === 0) {
          window.clearTimeout(slowTimer.current);
          setSaving('none');
        }
      }
    },
    [locale],
  );

  return (
    <div className="stack">
      <section className="card">
        <h1 tabIndex={-1}>{t('heading')}</h1>
        <p>{t('intro')}</p>
        {state.migratedFrom !== null && (
          <p className="notice-inline" role="status" data-testid="migration-notice">
            {fill(t('db.migrated'), { from: state.migratedFrom, to: state.version })}
          </p>
        )}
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
          <ConflictPanel t={t} run={run} locale={locale} workspaceId={workspace.id} />
          <LotList t={t} run={run} locale={locale} workspaceId={workspace.id} />
        </>
      )}
      <div className="save-status" role="status" aria-live="polite" data-testid="save-status">
        {saving === 'saving' && t('saving')}
        {saving === 'slow' && t('savingSlow')}
      </div>
      <SyncPanel
        locale={locale}
        services={services}
        onBackupCreated={() => setBackupVersion((v) => v + 1)}
        onMessage={setMessage}
      />
      <OutboxPanel t={t} locale={locale} />
      <ExportPanel t={t} locale={locale} services={services} />
      <BackupPanel key={backupVersion} t={t} locale={locale} />
    </div>
  );
}

const backupEntryKey = {
  'before-migration': 'backupEntry',
  'before-delete': 'backupEntryDelete',
  'before-import': 'backupEntryImport',
} as const;

function BackupPanel({ t, locale }: { t: T; locale: Locale }) {
  const [snapshots, setSnapshots] = useState<SnapshotInfo[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    listSnapshots(defaultDatabaseName)
      .then((list) => {
        if (!cancelled) setSnapshots(list);
      })
      .catch((reason: unknown) => {
        if (!cancelled) setError(describe(reason, locale));
      });
    return () => {
      cancelled = true;
    };
  }, [locale]);

  const download = async (info: SnapshotInfo) => {
    const snapshot = await readSnapshot(defaultDatabaseName, info.id);
    if (!snapshot) return;
    const url = URL.createObjectURL(
      new Blob([snapshotToJson(snapshot)], { type: 'application/json' }),
    );
    const link = document.createElement('a');
    link.href = url;
    link.download = `seedly-sicherung-v${info.fromVersion}-${new Date(info.createdAt).toISOString().slice(0, 19).replace(/:/g, '-')}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <section className="card" aria-labelledby="backups-heading">
      <h2 id="backups-heading">{t('backupsHeading')}</h2>
      <p className="muted">{t('backupsIntro')}</p>
      {error && <p role="alert">{error}</p>}
      {snapshots?.length === 0 && <p>{t('noBackups')}</p>}
      {snapshots && snapshots.length > 0 && (
        <ul className="plain-list" data-testid="backups">
          {snapshots.map((info) => (
            <li key={info.id} className="row">
              <span>
                {fill(
                  t(backupEntryKey[info.reason as keyof typeof backupEntryKey] ?? 'backupEntry'),
                  {
                    date: formatTime(info.createdAt, locale),
                    from: info.fromVersion,
                    to: info.toVersion,
                    rows: info.rowCount,
                  },
                )}
              </span>
              <button type="button" onClick={() => void download(info).catch(() => undefined)}>
                {t('download')}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function describe(error: unknown, locale: Locale): string {
  if (error instanceof DomainError) return inventoryText(locale, `error.${error.code}`);
  if (error instanceof ZodError) return inventoryText(locale, 'error.invalid');
  const detail = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
  return `${inventoryText(locale, 'error.storage')} ${detail}`;
}

/** Wartezeit, ab der das Speichern als „dauert länger“ erklärt wird. */
const slowSaveMs = 1500;

/** Formular absenden; solange gespeichert wird, ist es gesperrt (kein doppeltes Anlegen). */
function submitForm(run: Run, action: (data: FormData) => Promise<unknown>) {
  return (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    if (form.getAttribute('aria-busy') === 'true') return;
    form.setAttribute('aria-busy', 'true');
    const data = new FormData(form);
    void run(() => action(data)).then((ok) => {
      form.removeAttribute('aria-busy');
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
          onSubmit={submitForm(run, (data) => {
            const kind = text(data, 'kind');
            if (!isBookingKind(kind)) return Promise.reject(new Error(`Unbekannte Art ${kind}`));
            return getRepository().addMovement({
              lotId: lot.id,
              amount: parseQuantity(text(data, 'quantity')),
              ...bookingKinds[kind],
            });
          })}
        >
          <Field label={t('kind')}>
            {(id) => (
              <select id={id} name="kind" defaultValue="outbound">
                {(Object.keys(bookingKinds) as BookingKind[]).map((kind) => (
                  <option key={kind} value={kind}>
                    {t(`kind.${kind}`)}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field label={`${t('quantity')} (${unitLabel})`} hint={t('quantityHint')}>
            {(id) => (
              <input
                id={id}
                name="quantity"
                required
                inputMode="decimal"
                autoComplete="off"
                pattern="[0-9]+([.,][0-9]+)?"
              />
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
        <summary>{t('photosHeading')}</summary>
        <PhotoSection t={t} run={run} locale={locale} lotId={lot.id} />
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
  const sign = movement.direction === 'in' ? '+' : '−';
  return (
    <>
      <time dateTime={new Date(movement.occurredAt).toISOString()}>
        {formatTime(movement.occurredAt, locale)}
      </time>{' '}
      {sign}
      {formatQuantity(movement.amount, locale)} {props.unitLabel} · {t(`reason.${movement.reason}`)}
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

function ConflictPanel(props: { t: T; run: Run; locale: Locale; workspaceId: string }) {
  const { t, run, locale, workspaceId } = props;
  const conflicts = useLiveQuery(
    () => getRepository().listOpenConflicts(workspaceId),
    `conflicts:${workspaceId}`,
  );
  // Ohne offene Konflikte keine eigene Karte (bis zum echten Sync in Schritt 7 der Normalfall).
  if (conflicts.status !== 'ready' || conflicts.value.length === 0) return null;
  return (
    <section className="card" aria-labelledby="conflicts-heading" data-testid="conflicts">
      <h2 id="conflicts-heading">
        {t('conflictsHeading')} ({conflicts.value.length})
      </h2>
      <p className="muted">{t('conflictsIntro')}</p>
      <ul className="plain-list">
        {conflicts.value.map((conflict) => (
          <li key={conflict.id} className="row">
            <span>
              <strong>{t(`entity.${conflict.entityType}`)}</strong> ·{' '}
              {fill(t(`conflict.${conflict.kind}`), {
                field: conflict.field ? fieldLabel(t, conflict.field) : '',
                local: showValue(conflict.localValue, locale),
                remote: showValue(conflict.remoteValue, locale),
              })}{' '}
              {t(`outcome.${conflict.outcome}`)}
            </span>
            <button
              type="button"
              onClick={() => void run(() => getRepository().acknowledgeConflict(conflict.id))}
            >
              {t('acknowledge')}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function fieldLabel(t: T, field: string): string {
  const known = ['name', 'unit', 'text', 'title', 'quantity', 'status'] as const;
  return (known as readonly string[]).includes(field)
    ? t(`field.${field as (typeof known)[number]}`)
    : field;
}

function showValue(value: unknown, locale: Locale): string {
  if (value === null || value === undefined) return '–';
  if (typeof value === 'number') return formatQuantity(value, locale);
  if (typeof value === 'string') return value;
  if (typeof value === 'object' && 'amount' in value && typeof value.amount === 'number') {
    return formatQuantity(value.amount, locale);
  }
  return JSON.stringify(value);
}

function OutboxPanel({ t, locale }: { t: T; locale: Locale }) {
  const summary = useLiveQuery(() => getRepository().outboxSummary(10), 'outbox');
  if (summary.status !== 'ready') return null;
  const { deviceId, pending, recent, quarantined } = summary.value;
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
        {quarantined > 0 && (
          <div>
            <dt>{t('quarantined')}</dt>
            <dd>{quarantined}</dd>
          </div>
        )}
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
