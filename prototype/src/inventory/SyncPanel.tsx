import { useState, useSyncExternalStore } from 'react';
import { buildInfo } from '../buildInfo';
import { createSnapshot } from '../data/backup';
import { currentDatabaseVersion, defaultDatabaseName } from '../data/db';
import { getRepository } from '../data/instance';
import { useLiveQuery } from '../data/useLiveQuery';
import { useOnline } from '../hooks';
import type { Locale } from '../i18n';
import type { Fault } from '../sync/faults';
import type { SyncControllerState } from '../sync/controller';
import type { SyncServices } from '../sync/instance';
import { fill } from './messages';
import { isSyncMessageKey, syncText, type SyncMessageKey } from './syncMessages';

// Gerätetest P15: welche simulierten Fehler angeboten werden und wo sie greifen.
const faults: { key: SyncMessageKey; fault: Fault | readonly Fault[] }[] = [
  { key: 'fault.rate-limit', fault: { kind: 'rate-limit', retryAfterSeconds: 2 } },
  { key: 'fault.server', fault: { kind: 'server' } },
  { key: 'fault.network', fault: { kind: 'network' } },
  { key: 'fault.lost-response', fault: { kind: 'lost-response', method: 'createIfAbsent' } },
  { key: 'fault.quota', fault: { kind: 'quota', method: 'createIfAbsent' } },
  // P12: zwei Teile gehen durch, dann scheitern alle Wiederholungen → Abbruch, Fortsetzung später.
  {
    key: 'fault.upload-abort',
    fault: [
      { kind: 'network', method: 'appendUpload', skip: 2 },
      ...Array.from({ length: 4 }, () => ({ kind: 'network', method: 'appendUpload' }) as const),
    ],
  },
];

export function SyncPanel(props: {
  locale: Locale;
  services: SyncServices;
  onBackupCreated: () => void;
  onMessage: (message: { kind: 'ok' | 'error'; text: string }) => void;
}) {
  const { locale, services, onBackupCreated, onMessage } = props;
  const { session, controller } = services;
  const t = (key: SyncMessageKey) => syncText(locale, key);
  const state = useSyncExternalStore(controller.subscribe, controller.getState);
  const auth = useSyncExternalStore(
    session?.subscribe ?? noSubscribe,
    session?.getState ?? disconnected,
  );
  const online = useOnline();
  const [queued, setQueued] = useState(0);
  const workspaces = useLiveQuery(async () => {
    const db = getRepository().db;
    const list = await getRepository().listWorkspaces();
    return Promise.all(
      list.map(async (ws) => ({ ...ws, linked: (await db.syncState.get(ws.id)) !== undefined })),
    );
  }, 'workspaces');

  const run = (action: () => Promise<unknown>) => {
    void action()
      .then(() => setQueued(controller.pendingFaults))
      .catch((error: unknown) =>
        onMessage({ kind: 'error', text: error instanceof Error ? error.message : String(error) }),
      );
  };

  const remove = (id: string, name: string) => {
    if (!window.confirm(fill(t('deleteConfirm'), { name }))) return;
    run(async () => {
      await createSnapshot({
        databaseName: defaultDatabaseName,
        toVersion: currentDatabaseVersion,
        appVersion: buildInfo.version,
        reason: 'before-delete',
      });
      onBackupCreated();
      await controller.deleteLocalWorkspace(id);
      onMessage({ kind: 'ok', text: t('deleted') });
    });
  };

  const result = state.lastResult;
  const connected = auth.status === 'connected';
  const busy = state.phase === 'syncing' || state.phase === 'linking';
  const snapshotKey = state.lastSnapshot ? `snapshot.${state.lastSnapshot.outcome}` : null;
  const lastError = explainError(state.lastError, t);

  return (
    <section className="card" aria-labelledby="sync-heading" data-testid="sync-card">
      <h2 id="sync-heading">{t('heading')}</h2>
      <p className="muted">{t('intro')}</p>
      {!session && <p>{t('notConfigured')}</p>}
      {session && (
        <>
          <dl className="facts">
            <div>
              <dt>{t('status')}</dt>
              <dd data-testid="sync-status" aria-live="polite">
                {auth.status === 'connecting' ? t('connecting') : t(`phase.${state.phase}`)}
              </dd>
            </div>
            {state.linkedWorkspaceId && (
              <div>
                <dt>{t('linked')}</dt>
                <dd>
                  {workspaceName(workspaces, state.linkedWorkspaceId) ??
                    state.linkedWorkspaceId.slice(-8)}
                </dd>
              </div>
            )}
            {connected && (
              <div>
                <dt>{t('lastSync')}</dt>
                <dd data-testid="sync-last">
                  {state.lastSyncAt ? formatTime(state.lastSyncAt, locale) : t('never')}
                </dd>
              </div>
            )}
            {result && (
              <div>
                <dt>↑↓</dt>
                <dd data-testid="sync-result">
                  {fill(t('lastResult'), {
                    up: result.uploadedOperations,
                    down: result.downloadedOperations,
                    applied: result.appliedOperations,
                    deferred: result.deferredOperations,
                  })}
                  {result.quarantined.length > 0 &&
                    ` · ${fill(t('quarantined'), { count: result.quarantined.length })}`}
                </dd>
              </div>
            )}
            {state.lastTransfer && state.lastTransfer.status === 'ok' && (
              <div>
                <dt>{t('transfer')}</dt>
                <dd data-testid="sync-transfer">
                  {fill(t('transferResult'), {
                    up: state.lastTransfer.uploaded,
                    down: state.lastTransfer.downloaded,
                    waiting: state.lastTransfer.waiting,
                  })}
                  {state.lastTransfer.rejected.length > 0 &&
                    ` · ${fill(t('transferRejected'), { count: state.lastTransfer.rejected.length })}`}
                </dd>
              </div>
            )}
            {state.progress && (
              <div>
                <dt>{t('phase.syncing')}</dt>
                <dd data-testid="sync-progress">{describeProgress(state.progress, t)}</dd>
              </div>
            )}
            {state.lastDurationMs !== null && (
              <div>
                <dt>{t('duration')}</dt>
                <dd data-testid="sync-duration">
                  {fill(t('seconds'), { seconds: formatSeconds(state.lastDurationMs, locale) })}
                </dd>
              </div>
            )}
            {state.lastSnapshot && snapshotKey && isSyncMessageKey(snapshotKey) && (
              <div>
                <dt>{t('snapshot')}</dt>
                <dd>
                  {formatTime(state.lastSnapshot.at, locale)}: {t(snapshotKey)}
                </dd>
              </div>
            )}
          </dl>
          {connected && !online && <p role="status">{t('offline')}</p>}
          {connected && state.otherWindow && <p role="status">{t('otherWindow')}</p>}
          {state.linkOutcome && connected && (
            <p role="status">{t(`outcome.${state.linkOutcome}`)}</p>
          )}
          {lastError && (
            <p role="alert" className="form-error" data-testid="sync-error">
              {t('lastError')}: {lastError}
            </p>
          )}
          {state.phase === 'choose' && (
            <div role="group" aria-labelledby="sync-choose">
              <p id="sync-choose">{t('chooseIntro')}</p>
              <ul className="plain-list">
                {state.choices.map((choice) => (
                  <li key={choice.id} className="row">
                    <span>{choice.name ?? fill(t('unnamed'), { id: choice.id.slice(-8) })}</span>
                    <button type="button" onClick={() => run(() => controller.join(choice.id))}>
                      {t('join')}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <div className="actions">
            {!connected && (
              <button
                type="button"
                disabled={auth.status === 'connecting'}
                onClick={() => run(() => session.startLogin('#/bestand'))}
              >
                {t('connect')}
              </button>
            )}
            {connected && (
              <>
                <button
                  type="button"
                  disabled={busy || !online || !state.linkedWorkspaceId}
                  onClick={() => run(() => controller.syncNow())}
                >
                  {t('syncNow')}
                </button>
                <button
                  type="button"
                  disabled={busy || !online || !state.linkedWorkspaceId}
                  onClick={() => run(() => controller.writeSnapshot())}
                >
                  {t('writeSnapshot')}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => run(() => session.disconnect())}
                >
                  {t('disconnect')}
                </button>
              </>
            )}
          </div>
          {connected && (
            <details>
              <summary>{t('faultsHeading')}</summary>
              <p className="muted">{t('faultsIntro')}</p>
              <div className="actions">
                {faults.map(({ key, fault }) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => {
                      for (const one of Array.isArray(fault) ? fault : [fault]) {
                        // Kopie: die Warteschlange zählt `skip` herunter.
                        controller.injectFault({ ...one } as Fault);
                      }
                      setQueued(controller.pendingFaults);
                    }}
                  >
                    {t(key)}
                  </button>
                ))}
              </div>
              {queued > 0 && <p role="status">{fill(t('faultsQueued'), { count: queued })}</p>}
            </details>
          )}
        </>
      )}

      {workspaces.status === 'ready' && workspaces.value.length > 1 && (
        <>
          <h3>{t('workspacesHeading')}</h3>
          <ul className="plain-list" data-testid="workspaces">
            {workspaces.value.map((ws) => {
              const isActive = ws.id === state.activeWorkspace?.id;
              return (
                <li key={ws.id} className="row">
                  <span>
                    {ws.name} ({ws.linked ? t('tag.linked') : t('tag.local')})
                    {isActive && <strong> · {t('active')}</strong>}
                  </span>
                  {!isActive && (
                    <button
                      type="button"
                      onClick={() => run(() => controller.switchWorkspace(ws.id))}
                    >
                      {t('switchTo')}
                    </button>
                  )}
                  {!ws.linked && ws.id !== state.linkedWorkspaceId && (
                    <button type="button" onClick={() => remove(ws.id, ws.name)}>
                      {t('delete')}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
}

function describeProgress(
  progress: NonNullable<SyncControllerState['progress']>,
  t: (key: SyncMessageKey) => string,
): string {
  switch (progress.step) {
    case 'list':
    case 'snapshot':
      return t(`progress.${progress.step}`);
    case 'wait':
      return fill(t('progress.wait'), {
        seconds: Math.ceil(progress.delayMs / 1000),
        reason: progress.reason,
      });
    case 'attachment-upload':
    case 'attachment-download':
      return fill(t(`progress.${progress.step}`), {
        index: progress.index + 1,
        count: progress.count,
        percent: progress.total > 0 ? Math.floor((progress.done / progress.total) * 100) : 0,
      });
    default:
      return fill(t(`progress.${progress.step}`), {
        done: progress.done + (progress.step === 'apply' ? 0 : 1),
        total: progress.total,
      });
  }
}

function formatSeconds(ms: number, locale: Locale): string {
  return new Intl.NumberFormat(locale === 'de' ? 'de-DE' : 'en-GB', {
    maximumFractionDigits: 1,
  }).format(ms / 1000);
}

/** Bekannte Fehlerarten verständlich erklären; sonst die technische Angabe zeigen. */
function explainError(error: string | null, t: (key: SyncMessageKey) => string): string | null {
  if (!error) return null;
  if (error === 'offline') return t('offline');
  if (error === 'remote-missing') return t('error.remote-missing');
  if (error === 'auth: access_denied') return t('error.cancelled');
  if (error.startsWith('auth')) return `${t('error.auth')} (${error})`;
  if (error.startsWith('quota')) return t('error.quota');
  return error;
}

const noSubscribe = () => () => undefined;
const disconnectedState = { status: 'disconnected' } as const;
const disconnected = () => disconnectedState;

function workspaceName(
  workspaces: ReturnType<typeof useLiveQuery<{ id: string; name: string }[]>>,
  id: string,
): string | null {
  if (workspaces.status !== 'ready') return null;
  return workspaces.value.find((ws) => ws.id === id)?.name ?? null;
}

function formatTime(ms: number, locale: Locale): string {
  return new Date(ms).toLocaleString(locale === 'de' ? 'de-DE' : 'en-GB', {
    dateStyle: 'short',
    timeStyle: 'medium',
  });
}
