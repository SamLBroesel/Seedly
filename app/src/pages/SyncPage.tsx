import { useState, useSyncExternalStore } from 'react';
import { useRepositoryQuery } from '../data/useRepositoryQuery';
import type { Conflict, SyncState } from '../data/db';
import { databaseStore, getRepository } from '../data/instance';
import type { Workspace } from '../data/model';
import { useOnline } from '../hooks';
import { fill, type MessageKey } from '../i18n';
import { useDeviceSettings } from '../settings';
import type { SyncControllerState, SyncIssue } from '../sync/controller';
import { syncConfigured, useSync, type SyncServices } from '../sync/instance';
import { Heading, useT, type Translate } from '../ui';
import { useWorkspaces } from '../workspace';

/** Abgleich mit Dropbox: Verbindung, Verknüpfung je Arbeitsbereich, Beitreten, Konflikte. */
export function SyncPage() {
  const t = useT();
  const { services, state } = useSync();
  const database = useSyncExternalStore(databaseStore.subscribe, databaseStore.getState);
  // Die Dienste starten erst mit der Datenbank; bis dahin nicht „nicht eingerichtet“ melden.
  const preparing =
    syncConfigured() && (database.status === 'opening' || database.status === 'ready');
  return (
    <>
      <section className="card">
        <Heading>{t('sync.heading')}</Heading>
        <p className="muted">{t('sync.intro')}</p>
        {services && state ? (
          <Connection services={services} state={state} />
        ) : preparing ? (
          <p data-testid="sync-preparing">{t('sync.preparing')}</p>
        ) : (
          <p>{t('sync.unavailable')}</p>
        )}
      </section>
      {services && state?.phase === 'connected' && state.needsChoice && (
        <Choice services={services} state={state} />
      )}
      {services && state && state.phase !== 'unavailable' && (
        <Workspaces services={services} state={state} />
      )}
      {state && state.phase !== 'unavailable' && <Conflicts />}
    </>
  );
}

function Connection({ services, state }: { services: SyncServices; state: SyncControllerState }) {
  const t = useT();
  const [{ locale }] = useDeviceSettings();
  const online = useOnline();
  const workspaces = useWorkspaces();
  const nameOf = (id: string | null) =>
    (workspaces.status === 'ready' && workspaces.workspaces.find((ws) => ws.id === id)?.name) ||
    '–';
  const { session, controller } = services;
  if (state.phase === 'unavailable' || !session) return <p>{t('sync.unavailable')}</p>;

  if (state.phase === 'disconnected') {
    return (
      <>
        <p data-testid="sync-status">{t('sync.disconnected')}</p>
        {state.issue && <IssueText issue={state.issue} nameOf={nameOf} />}
        <button
          type="button"
          className="primary"
          disabled={!online}
          aria-describedby={online ? undefined : 'connect-offline'}
          onClick={() => void session.startLogin('#/abgleich')}
        >
          {t('sync.connect')}
        </button>
        {!online && (
          <p className="muted" id="connect-offline">
            {t('sync.connectOffline')}
          </p>
        )}
      </>
    );
  }

  return (
    <>
      <p data-testid="sync-status">{t('sync.connected')}</p>
      <div aria-live="polite" data-testid="sync-progress">
        {state.running ? (
          <p>{progressText(state, t)}</p>
        ) : (
          <LastRun state={state} locale={locale} />
        )}
        {state.otherWindow && <p>{t('sync.otherWindow')}</p>}
        {state.linkOutcome && (
          <p data-testid="sync-outcome">
            {fill(t(`sync.outcome.${state.linkOutcome.kind}`), {
              name: nameOf(state.linkOutcome.workspaceId),
            })}
          </p>
        )}
      </div>
      {state.issue && <IssueText issue={state.issue} nameOf={nameOf} />}
      <div className="actions">
        <button
          type="button"
          className="primary"
          disabled={state.running || !online}
          onClick={() => void controller.syncNow()}
        >
          {t('sync.now')}
        </button>
        <button type="button" onClick={() => void session.disconnect()}>
          {t('sync.disconnect')}
        </button>
      </div>
      <p className="muted">{t('sync.disconnectHint')}</p>
    </>
  );
}

function LastRun({ state, locale }: { state: SyncControllerState; locale: string }) {
  const t = useT();
  if (!state.lastRun) return <p>{t('sync.never')}</p>;
  return (
    <p data-testid="sync-last-run">
      {fill(t('sync.lastRun'), {
        time: new Date(state.lastRun.at).toLocaleString(locale),
        uploaded: state.lastRun.uploaded,
        applied: state.lastRun.applied,
      })}
      {(state.lastRun.attachmentsUploaded > 0 || state.lastRun.attachmentsDownloaded > 0) &&
        ` ${fill(t('sync.lastRun.photos'), {
          uploaded: state.lastRun.attachmentsUploaded,
          downloaded: state.lastRun.attachmentsDownloaded,
        })}`}
      {state.lastRun.attachmentsWaiting > 0 &&
        ` ${fill(t('sync.photosWaiting'), { count: state.lastRun.attachmentsWaiting })}`}
      {state.lastRun.attachmentsRejected > 0 &&
        ` ${fill(t('sync.photosRejected'), { count: state.lastRun.attachmentsRejected })}`}
    </p>
  );
}

function progressText(state: SyncControllerState, t: Translate): string {
  const photo = state.transferProgress;
  if (photo) {
    return fill(t(`sync.progress.${photo.step}`), {
      index: photo.index + 1,
      count: photo.count,
      percent: photo.total > 0 ? Math.floor((photo.done / photo.total) * 100) : 0,
    });
  }
  const progress = state.progress;
  if (!progress) return t('sync.running');
  switch (progress.step) {
    case 'list':
    case 'snapshot':
    case 'link':
      return t(`sync.progress.${progress.step}`);
    case 'wait':
      return fill(t('sync.progress.wait'), { seconds: Math.ceil(progress.delayMs / 1000) });
    default:
      return fill(t(`sync.progress.${progress.step}`), {
        done: progress.done,
        total: progress.total,
      });
  }
}

const issueKeys: Partial<Record<SyncIssue['kind'], MessageKey>> = {
  offline: 'sync.issue.offline',
  auth: 'sync.issue.auth',
  session: 'sync.issue.session',
  quota: 'sync.issue.quota',
  network: 'sync.issue.network',
  server: 'sync.issue.server',
  'rate-limit': 'sync.issue.rate-limit',
  'remote-missing': 'sync.issue.remote-missing',
  'pack-mismatch': 'sync.issue.pack-mismatch',
  'not-found': 'sync.issue.not-found',
};

function IssueText({ issue, nameOf }: { issue: SyncIssue; nameOf: (id: string | null) => string }) {
  const t = useT();
  const key = issueKeys[issue.kind] ?? 'sync.issue.other';
  return (
    <p role="alert" className="form-error" data-testid="sync-issue">
      {fill(t(key), { name: nameOf(issue.workspaceId), detail: issue.detail || issue.kind })}
    </p>
  );
}

function Choice({ services, state }: { services: SyncServices; state: SyncControllerState }) {
  const t = useT();
  return (
    <section className="card" aria-labelledby="sync-choose">
      <h2 id="sync-choose">{t('sync.choose.heading')}</h2>
      <p>{t('sync.choose.text')}</p>
      <ul className="plain-list">
        {(state.remote ?? []).map((remote) => (
          <li key={remote.id} className="row">
            <span>{remote.name ?? t('sync.remote.unnamed')}</span>
            <button
              type="button"
              disabled={state.running}
              onClick={() => void services.controller.join(remote.id)}
            >
              {fill(t('sync.remote.join'), { name: remote.name ?? '…' })}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function useLinks(): SyncState[] {
  const links = useRepositoryQuery((repository) => repository.db.syncState.toArray(), 'sync-links');
  return links.status === 'ready' ? links.value : [];
}

function usePending(): Record<string, number> {
  const pending = useRepositoryQuery(async (repository) => {
    const counts: Record<string, number> = {};
    await repository.db.outbox
      .where('status')
      .equals('pending')
      .each((entry) => {
        counts[entry.workspaceId] = (counts[entry.workspaceId] ?? 0) + 1;
      });
    return counts;
  }, 'sync-pending');
  return pending.status === 'ready' ? pending.value : {};
}

function Workspaces({ services, state }: { services: SyncServices; state: SyncControllerState }) {
  const t = useT();
  const workspaces = useWorkspaces();
  const links = useLinks();
  const pending = usePending();
  const quarantine = useRepositoryQuery(
    (repository) => repository.db.quarantine.count(),
    'sync-quarantine',
  );
  if (workspaces.status !== 'ready') return null;
  const local = new Set(workspaces.workspaces.map((ws) => ws.id));
  const remoteOnly = (state.remote ?? []).filter((remote) => !local.has(remote.id));
  const connected = state.phase === 'connected';
  return (
    <>
      <section className="card" aria-labelledby="sync-workspaces">
        <h2 id="sync-workspaces">{t('sync.workspaces')}</h2>
        <ul className="plain-list" data-testid="sync-workspaces">
          {workspaces.workspaces.map((workspace) => (
            <WorkspaceRow
              key={workspace.id}
              workspace={workspace}
              link={links.find((entry) => entry.workspaceId === workspace.id) ?? null}
              pending={pending[workspace.id] ?? 0}
              missing={state.remoteMissing.includes(workspace.id)}
              services={services}
              connected={connected}
              running={state.running}
            />
          ))}
        </ul>
        {quarantine.status === 'ready' && quarantine.value > 0 && (
          <p className="muted">{fill(t('sync.quarantine'), { count: quarantine.value })}</p>
        )}
      </section>
      {connected && (
        <section className="card" aria-labelledby="sync-remote">
          <h2 id="sync-remote">{t('sync.remote.heading')}</h2>
          {state.remote === null ? (
            <p>{t('sync.remote.unknown')}</p>
          ) : remoteOnly.length === 0 ? (
            <p>{t('sync.remote.none')}</p>
          ) : (
            <ul className="plain-list" data-testid="sync-remote">
              {remoteOnly.map((remote) => (
                <li key={remote.id} className="row">
                  <span>{remote.name ?? t('sync.remote.unnamed')}</span>
                  <button
                    type="button"
                    disabled={state.running}
                    onClick={() => void services.controller.join(remote.id)}
                  >
                    {fill(t('sync.remote.join'), { name: remote.name ?? '…' })}
                  </button>
                </li>
              ))}
            </ul>
          )}
          <button type="button" onClick={() => void services.controller.refreshRemote()}>
            {t('sync.remote.refresh')}
          </button>
        </section>
      )}
    </>
  );
}

function WorkspaceRow(props: {
  workspace: Workspace;
  link: SyncState | null;
  pending: number;
  missing: boolean;
  services: SyncServices;
  connected: boolean;
  running: boolean;
}) {
  const t = useT();
  const [{ locale }] = useDeviceSettings();
  const { workspace, link, pending, missing, services, connected, running } = props;
  const [confirm, setConfirm] = useState(false);
  const status = missing
    ? t('sync.status.missing')
    : link
      ? t('sync.status.linked')
      : t('sync.status.local');
  return (
    <li className="workspace" data-testid="sync-workspace">
      <div className="row">
        <span>
          <strong>{workspace.name}</strong> <span className="badge">{status}</span>
          {link?.lastSyncAt && (
            <span className="muted">
              {' '}
              ·{' '}
              {fill(t('sync.status.lastSync'), {
                time: new Date(link.lastSyncAt).toLocaleString(locale),
              })}
            </span>
          )}
          {link && pending > 0 && (
            <span className="muted"> · {fill(t('sync.status.pending'), { count: pending })}</span>
          )}
        </span>
        <span className="actions">
          {!link && connected && (
            <button
              type="button"
              disabled={running}
              onClick={() => void services.controller.linkWorkspace(workspace.id)}
            >
              {fill(t('sync.link'), { name: workspace.name })}
            </button>
          )}
          {link && !confirm && (
            <button type="button" onClick={() => setConfirm(true)}>
              {fill(t('sync.unlink'), { name: workspace.name })}
            </button>
          )}
        </span>
      </div>
      {link && confirm && (
        <div className="confirm" role="group" aria-label={t('sync.unlinkFinal')}>
          <p>{fill(t('sync.unlinkConfirm'), { name: workspace.name })}</p>
          <div className="actions">
            <button
              type="button"
              className="primary"
              onClick={() => {
                setConfirm(false);
                void services.controller.unlink(workspace.id);
              }}
            >
              {t('sync.unlinkFinal')}
            </button>
            <button type="button" onClick={() => setConfirm(false)}>
              {t('sync.cancel')}
            </button>
          </div>
        </div>
      )}
    </li>
  );
}

function Conflicts() {
  const t = useT();
  const conflicts = useRepositoryQuery(
    (repository) => repository.openConflicts(),
    'sync-conflicts',
  );
  const workspaces = useWorkspaces();
  const list = conflicts.status === 'ready' ? conflicts.value : [];
  const nameOf = (id: string) =>
    (workspaces.status === 'ready' && workspaces.workspaces.find((ws) => ws.id === id)?.name) ||
    '–';
  return (
    <section className="card" aria-labelledby="sync-conflicts">
      <h2 id="sync-conflicts">{t('sync.conflicts.heading')}</h2>
      <p className="muted">{t('sync.conflicts.intro')}</p>
      {list.length === 0 ? (
        <p>{t('sync.conflicts.none')}</p>
      ) : (
        <ul className="plain-list" data-testid="sync-conflicts">
          {list.map((conflict) => (
            <li key={conflict.id} className="row">
              <span>{describeConflict(conflict, nameOf, t)}</span>
              <button
                type="button"
                onClick={() => void getRepository().acknowledgeConflict(conflict.id)}
              >
                {t('sync.conflict.acknowledge')}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

const fieldKeys: Record<string, MessageKey> = { name: 'sync.field.name' };

function describeConflict(conflict: Conflict, nameOf: (id: string) => string, t: Translate) {
  const entity =
    conflict.entityType === 'workspace'
      ? fill(t('sync.entity.workspace'), { name: nameOf(conflict.entityId) })
      : conflict.entityType;
  const field = conflict.field
    ? fieldKeys[conflict.field]
      ? t(fieldKeys[conflict.field] as MessageKey)
      : conflict.field
    : '–';
  const text = (value: unknown) => (typeof value === 'string' ? value : JSON.stringify(value));
  if (conflict.outcome === 'deleted') {
    return fill(t('sync.conflict.deleted'), {
      entity,
      field,
      other: text(conflict.remoteValue ?? conflict.localValue),
    });
  }
  const remoteKept = conflict.outcome === 'remote';
  return fill(t('sync.conflict.field'), {
    entity,
    field,
    kept: text(remoteKept ? conflict.remoteValue : conflict.localValue),
    other: text(remoteKept ? conflict.localValue : conflict.remoteValue),
  });
}
