import { useState, type FormEvent } from 'react';
import { useRepositoryQuery } from '../data/useRepositoryQuery';
import { buildInfo } from '../buildInfo';
import { createSnapshot } from '../data/backup';
import { currentDatabaseVersion, defaultDatabaseName } from '../data/db';
import { getRepository } from '../data/instance';
import type { Workspace } from '../data/model';
import { hrefFor } from '../router';
import { describeError } from '../errors';
import { fill } from '../i18n';
import { Heading, useT } from '../ui';
import { activeWorkspaceStore, useWorkspaces } from '../workspace';

type Message = { kind: 'status' | 'error'; text: string } | null;

/** Arbeitsbereiche verwalten (Local Mode): anlegen, umbenennen, wechseln, lokal löschen. */
export function WorkspacesPage() {
  const t = useT();
  const state = useWorkspaces();
  const [message, setMessage] = useState<Message>(null);
  const [busy, setBusy] = useState(false);
  const links = useRepositoryQuery(
    async (repository) =>
      new Set((await repository.db.syncState.toArray()).map((l) => l.workspaceId)),
    'workspace-links',
  );

  const run = async (action: () => Promise<string>) => {
    if (busy) return false;
    setBusy(true);
    setMessage(null);
    try {
      setMessage({ kind: 'status', text: await action() });
      return true;
    } catch (error) {
      setMessage({ kind: 'error', text: describeError(error, t) });
      return false;
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <section className="card">
        <Heading>{t('workspaces.heading')}</Heading>
        <p className="muted">{t('workspaces.intro')}</p>
        <CreateForm
          busy={busy}
          onCreate={(name) =>
            run(async () => {
              const workspace = await getRepository().createWorkspace(name);
              activeWorkspaceStore.select(workspace.id);
              return fill(t('workspaces.created'), { name: workspace.name });
            })
          }
        />
        <div aria-live="polite">
          {message?.kind === 'status' && (
            <p role="status" data-testid="workspace-message">
              {message.text}
            </p>
          )}
        </div>
        {message?.kind === 'error' && (
          <p role="alert" className="form-error" data-testid="workspace-error">
            {message.text}
          </p>
        )}
      </section>
      {state.status === 'ready' && (
        <section className="card" aria-labelledby="workspace-list">
          <h2 id="workspace-list">{t('workspaces.list')}</h2>
          <ul className="plain-list" data-testid="workspaces">
            {state.workspaces.map((workspace) => (
              <WorkspaceItem
                key={workspace.id}
                workspace={workspace}
                active={workspace.id === state.active?.id}
                last={state.workspaces.length === 1}
                linked={links.status === 'ready' && links.value.has(workspace.id)}
                busy={busy}
                run={run}
              />
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

function CreateForm(props: { busy: boolean; onCreate: (name: string) => Promise<boolean> }) {
  const t = useT();
  const [name, setName] = useState('');
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void props.onCreate(name).then((ok) => {
      if (ok) setName('');
    });
  };
  return (
    <form className="inline-form" onSubmit={submit} aria-busy={props.busy}>
      <label className="form-field">
        <span>{t('workspaces.newName')}</span>
        <input value={name} onChange={(event) => setName(event.target.value)} maxLength={200} />
      </label>
      <button type="submit" className="primary" disabled={props.busy}>
        {t('workspaces.create')}
      </button>
    </form>
  );
}

function WorkspaceItem(props: {
  workspace: Workspace;
  active: boolean;
  last: boolean;
  linked: boolean;
  busy: boolean;
  run: (action: () => Promise<string>) => Promise<boolean>;
}) {
  const t = useT();
  const { workspace, active, last, linked, busy, run } = props;
  const blocked = last || linked;
  const [mode, setMode] = useState<'view' | 'rename' | 'delete'>('view');
  const [name, setName] = useState(workspace.name);

  const rename = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => {
      const renamed = await getRepository().renameWorkspace(workspace.id, name);
      return fill(t('workspaces.renamed'), { name: renamed.name });
    }).then((ok) => {
      if (ok) setMode('view');
    });
  };

  const remove = () =>
    void run(async () => {
      // Keine destruktive Änderung ohne Sicherung.
      await createSnapshot({
        databaseName: defaultDatabaseName,
        toVersion: currentDatabaseVersion,
        appVersion: buildInfo.version,
        reason: 'before-delete',
      });
      await getRepository().deleteLocalWorkspace(workspace.id);
      return fill(t('workspaces.deleted'), { name: workspace.name });
    });

  return (
    <li className="workspace" data-testid="workspace" aria-current={active ? 'true' : undefined}>
      {mode === 'rename' ? (
        <form className="inline-form" onSubmit={rename}>
          <label className="form-field">
            <span>{fill(t('workspaces.renameLabel'), { name: workspace.name })}</span>
            <input value={name} onChange={(event) => setName(event.target.value)} maxLength={200} />
          </label>
          <button type="submit" className="primary" disabled={busy}>
            {t('workspaces.save')}
          </button>
          <button type="button" onClick={() => setMode('view')}>
            {t('workspaces.cancel')}
          </button>
        </form>
      ) : (
        <div className="row">
          <span>
            <strong>{workspace.name}</strong>
            {active && <span className="badge">{t('workspaces.active')}</span>}
            {linked && <span className="badge">{t('sync.status.linked')}</span>}
          </span>
          <span className="actions">
            {!active && (
              <button type="button" onClick={() => activeWorkspaceStore.select(workspace.id)}>
                {fill(t('workspaces.switch'), { name: workspace.name })}
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setName(workspace.name);
                setMode('rename');
              }}
            >
              {t('workspaces.rename')}
            </button>
            <button
              type="button"
              disabled={blocked}
              aria-describedby={blocked ? `last-${workspace.id}` : undefined}
              onClick={() => setMode('delete')}
            >
              {t('workspaces.delete')}
            </button>
          </span>
        </div>
      )}
      {blocked && (
        <p className="muted" id={`last-${workspace.id}`}>
          {last ? t('workspaces.lastHint') : t('workspaces.linkedHint')}{' '}
          {!last && <a href={hrefFor('sync')}>{t('settings.syncLink')}</a>}
        </p>
      )}
      {mode === 'delete' && (
        <div className="confirm" role="group" aria-label={t('workspaces.delete')}>
          <p>
            <strong>{fill(t('workspaces.deleteConfirm'), { name: workspace.name })}</strong>
          </p>
          <div className="actions">
            <button type="button" className="danger" disabled={busy} onClick={remove}>
              {t('workspaces.deleteFinal')}
            </button>
            <button type="button" onClick={() => setMode('view')}>
              {t('workspaces.cancel')}
            </button>
          </div>
        </div>
      )}
    </li>
  );
}
