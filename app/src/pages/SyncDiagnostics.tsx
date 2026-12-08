import { useState } from 'react';
import { useRepositoryQuery } from '../data/useRepositoryQuery';
import { fill, type MessageKey } from '../i18n';
import type { Fault } from '../sync/faults';
import { useSync } from '../sync/instance';
import { useT } from '../ui';
import { useWorkspaces } from '../workspace';

const faultKinds = ['rate-limit', 'server', 'network', 'lost-response', 'quota'] as const;
type FaultKind = (typeof faultKinds)[number];

function faultOf(kind: FaultKind): Fault {
  // Verlorene Antwort nur beim Hochladen sinnvoll: Paket liegt in Dropbox, Quittung fehlt.
  if (kind === 'lost-response') return { kind, method: 'createIfAbsent' };
  if (kind === 'rate-limit') return { kind, retryAfterSeconds: 5 };
  return { kind };
}

/**
 * Abgleich in der Diagnose: Zustand für Fehlermeldungen und die Fehlersimulation (bleibt im
 * Produkt, nur hier erreichbar; Entscheidung Auftraggeber 2026-12-08).
 */
export function SyncDiagnostics() {
  const t = useT();
  const { services, state } = useSync();
  const workspaces = useWorkspaces();
  const [kind, setKind] = useState<FaultKind>('server');
  const links = useRepositoryQuery((repository) => repository.db.syncState.count(), 'diag-links');
  const quarantine = useRepositoryQuery(
    (repository) => repository.db.quarantine.toArray(),
    'diag-quarantine',
  );
  if (!services || !state) return null;
  const { controller, session } = services;
  const connected = state.phase === 'connected';
  const run = state.lastRun;
  const rows: [MessageKey, string][] = [
    ['diagnostics.sync.phase', t(`diagnostics.sync.phase.${state.phase}`)],
    ['diagnostics.sync.links', links.status === 'ready' ? String(links.value) : '–'],
    [
      'diagnostics.sync.lastRun',
      run
        ? `${new Date(run.at).toISOString()} · ${run.status} · ${run.durationMs} ms · ↑${run.uploaded} ↓${run.downloaded} ✓${run.applied} · K${run.conflicts} · Q${run.quarantined} · F↑${run.attachmentsUploaded} F↓${run.attachmentsDownloaded} W${run.attachmentsWaiting} R${run.attachmentsRejected}`
        : '–',
    ],
    ['diagnostics.sync.issue', state.issue ? `${state.issue.kind}: ${state.issue.detail}` : '–'],
    [
      'diagnostics.sync.snapshot',
      state.lastSnapshot
        ? `${new Date(state.lastSnapshot.at).toISOString()} · ${state.lastSnapshot.outcome}`
        : '–',
    ],
  ];
  const activeId = workspaces.status === 'ready' ? (workspaces.active?.id ?? null) : null;
  return (
    <>
      <h2>{t('diagnostics.sync.heading')}</h2>
      <dl className="facts" data-testid="sync-diagnostics">
        {rows.map(([label, value]) => (
          <div key={label}>
            <dt>{t(label)}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      {quarantine.status === 'ready' && quarantine.value.length > 0 && (
        <>
          <h3>{t('diagnostics.sync.quarantine')}</h3>
          <ul className="plain-list log-list">
            {quarantine.value.map((entry) => (
              <li key={entry.id}>
                <code>{entry.path}</code> – {entry.reason}
              </li>
            ))}
          </ul>
        </>
      )}
      <h3>{t('diagnostics.faults.heading')}</h3>
      <p className="muted">{t('diagnostics.faults.intro')}</p>
      {!connected ? (
        <p>{t('diagnostics.faults.notConnected')}</p>
      ) : (
        <>
          <div className="inline-form">
            <label className="form-field">
              <span>{t('diagnostics.faults.kind')}</span>
              <select
                value={kind}
                onChange={(event) => setKind(event.target.value as FaultKind)}
                data-testid="fault-kind"
              >
                {faultKinds.map((option) => (
                  <option key={option} value={option}>
                    {t(`diagnostics.faults.${option}`)}
                  </option>
                ))}
              </select>
            </label>
            <button type="button" onClick={() => controller.injectFault(faultOf(kind))}>
              {t('diagnostics.faults.inject')}
            </button>
          </div>
          <p role="status" data-testid="fault-pending">
            {fill(t('diagnostics.faults.pending'), { count: controller.pendingFaults })}
          </p>
          <div className="actions">
            <button type="button" onClick={() => controller.clearFaults()}>
              {t('diagnostics.faults.clear')}
            </button>
            <button type="button" onClick={() => session?.simulateExpiry()}>
              {t('diagnostics.faults.expire')}
            </button>
            <button
              type="button"
              disabled={!activeId}
              onClick={() => activeId && void controller.writeSnapshot(activeId)}
            >
              {t('diagnostics.faults.snapshot')}
            </button>
          </div>
        </>
      )}
    </>
  );
}
