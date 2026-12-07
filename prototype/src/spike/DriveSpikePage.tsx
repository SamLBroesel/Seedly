import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { buildInfo } from '../buildInfo';
import { GoogleAuthSession, type AuthEvent } from '../google/auth';
import { readGoogleConfig, type GoogleConfig } from '../google/config';
import { DriveClient, DriveError, folderMimeType, type DriveFile } from '../google/driveApi';
import { openPicker, type PickerMode } from '../google/picker';
import type { Locale } from '../i18n';
import { describeError, formatLog, maskEmail, type LogEntry, type LogOutcome } from './log';
import { spikeText, type SpikeMessageKey } from './messages';

interface SelectedFolder {
  id: string;
  name: string;
}

const folderStorageKey = 'seedly.spike.folder';
const googleConfig = readGoogleConfig(import.meta.env);

export function DriveSpikePage({ locale }: { locale: Locale }) {
  const t = (key: SpikeMessageKey) => spikeText(locale, key);
  if (!googleConfig.config) {
    return (
      <section className="card">
        <h1 tabIndex={-1}>{t('heading')}</h1>
        <p role="alert">
          {t('configMissing')} {googleConfig.missing.join(', ')}
        </p>
      </section>
    );
  }
  return <DriveSpike config={googleConfig.config} locale={locale} />;
}

function DriveSpike({ config, locale }: { config: GoogleConfig; locale: Locale }) {
  const t = (key: SpikeMessageKey) => spikeText(locale, key);
  const [entries, setEntries] = useState<LogEntry[]>([]);
  const [account, setAccount] = useState<string>('');
  const [folder, setFolder] = useState<SelectedFolder | null>(readStoredFolder);
  const [listedFiles, setListedFiles] = useState<DriveFile[]>([]);
  const [fileId, setFileId] = useState('');
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  const log = useCallback((step: string, outcome: LogOutcome, detail: string) => {
    const time = new Date().toLocaleTimeString('de-DE', { hour12: false });
    setEntries((previous) => [...previous, { time, step, outcome, detail }]);
  }, []);

  const [session] = useState(() => new GoogleAuthSession(config.clientId));
  const [drive] = useState(() => new DriveClient(() => session.getAccessToken()));
  const auth = useSyncExternalStore(session.subscribe, session.getState);

  useEffect(() => {
    const handleAuthEvent = (event: AuthEvent) => {
      switch (event.type) {
        case 'granted':
          log(
            'Anmeldung',
            event.scopeGranted ? 'ok' : 'error',
            `Token erhalten, gültig ${Math.round(event.expiresInSeconds / 60)} min, drive.file ${event.scopeGranted ? 'erteilt' : 'NICHT erteilt'}`,
          );
          void drive
            .getUser()
            .then((user) => {
              const label = `${maskEmail(user.emailAddress)} (permissionId ${user.permissionId})`;
              setAccount(label);
              log('Konto', 'info', label);
            })
            .catch((error: unknown) => log('Konto', 'error', describeError(error)));
          break;
        case 'error':
          log(
            'Anmeldung',
            'error',
            `${event.code}${event.description ? `: ${event.description}` : ''}`,
          );
          break;
        case 'revoked':
          setAccount('');
          log('Abmeldung', 'ok', 'Zugriff widerrufen, Token verworfen');
          break;
        case 'expiry-simulated':
          log(
            'Token-Ablauf',
            'info',
            'Token durch ungültigen Wert ersetzt; nächster Drive-Aufruf sollte 401 liefern',
          );
          break;
      }
    };
    return session.onAuthEvent(handleAuthEvent);
  }, [session, drive, log]);

  useEffect(() => {
    const interval = window.setInterval(() => setNow(Date.now()), 15000);
    const onViolation = (event: SecurityPolicyViolationEvent) =>
      log('CSP', 'error', `${event.effectiveDirective} blockiert: ${event.blockedURI}`);
    document.addEventListener('securitypolicyviolation', onViolation);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener('securitypolicyviolation', onViolation);
    };
  }, [log]);

  function selectFolder(next: SelectedFolder | null) {
    setFolder(next);
    setListedFiles([]);
    if (next) localStorage.setItem(folderStorageKey, JSON.stringify(next));
    else localStorage.removeItem(folderStorageKey);
  }

  async function run(step: string, action: () => Promise<string>) {
    setBusy(true);
    try {
      log(step, 'ok', await action());
    } catch (error) {
      log(step, 'error', describeError(error));
      if (error instanceof DriveError && error.kind === 'auth') {
        session.markExpired(error.message);
        log(step, 'info', 'Anmeldung als abgelaufen markiert – bitte „Erneut autorisieren“');
      }
    } finally {
      setBusy(false);
    }
  }

  const requireFolder = (): SelectedFolder => {
    if (!folder) throw new Error('Kein Ordner gewählt');
    return folder;
  };

  const createFolder = () =>
    run('Ordner anlegen', async () => {
      const created = await drive.createFolder(
        `Seedly-Test ${new Date().toISOString().slice(0, 16)}`,
      );
      selectFolder({ id: created.id, name: created.name });
      return `„${created.name}“ angelegt, ID ${created.id}`;
    });

  const pick = (mode: PickerMode) =>
    run(mode === 'folder' ? 'Picker Ordner' : 'Picker Dateien', async () => {
      const token = session.getAccessToken();
      if (!token) throw new DriveError('auth', 401, 'notSignedIn', 'Nicht angemeldet');
      const result = await openPicker({
        mode,
        accessToken: token,
        apiKey: config.pickerApiKey,
        appId: config.appId,
        locale,
        title: t(mode === 'folder' ? 'pickerTitleFolder' : 'pickerTitleFiles'),
      });
      if (result.action === 'cancel') return 'abgebrochen';
      const pickedFolder = result.documents.find((doc) => doc.mimeType === folderMimeType);
      if (pickedFolder) selectFolder({ id: pickedFolder.id, name: pickedFolder.name });
      return `${result.documents.length} gewählt: ${result.documents
        .map((doc) => `${doc.name} [${doc.id}]`)
        .join(', ')}`;
    });

  const checkFolder = () =>
    run('Ordner-Rechte', async () => {
      const meta = await drive.getFile(requireFolder().id);
      const caps = meta.capabilities ?? {};
      return `„${meta.name}“ ownedByMe=${String(meta.ownedByMe)} canListChildren=${String(caps.canListChildren)} canAddChildren=${String(caps.canAddChildren)} canEdit=${String(caps.canEdit)}`;
    });

  const listFolder = () =>
    run('Auflisten', async () => {
      const files = await drive.listChildren(requireFolder().id);
      setListedFiles(files);
      if (files.length === 0) return '0 Dateien sichtbar';
      return `${files.length} Dateien sichtbar: ${files
        .map(
          (file) => `${file.name} [${file.id}] von ${file.lastModifyingUser?.permissionId ?? '?'}`,
        )
        .join('; ')}`;
    });

  const readAll = () =>
    run('Alle lesen', async () => {
      const results = await Promise.all(
        listedFiles
          .filter((file) => file.mimeType !== folderMimeType)
          .map((file) =>
            drive.readText(file.id).then(
              (text) => `${file.name}: ok (${text.length} Zeichen)`,
              (error: unknown) => `${file.name}: FEHLER ${describeError(error)}`,
            ),
          ),
      );
      if (results.length === 0) return 'keine gelisteten Dateien – zuerst auflisten';
      return results.join('; ');
    });

  const writeFile = () =>
    run('Datei schreiben', async () => {
      const target = requireFolder();
      const user = await drive.getUser();
      const id = await drive.generateId();
      const created = await drive.createJsonFile({
        id,
        name: `op-${new Date().toISOString().replace(/[:.]/g, '-')}.json`,
        parentId: target.id,
        content: JSON.stringify({
          kind: 'seedly-spike-operation',
          operationId: crypto.randomUUID(),
          actorPermissionId: user.permissionId,
          createdAt: new Date().toISOString(),
          build: buildInfo.commit,
        }),
      });
      return `„${created.name}“ geschrieben, ID ${created.id}`;
    });

  const idempotency = () =>
    run('Idempotenz', async () => {
      const target = requireFolder();
      const id = await drive.generateId();
      const file = { id, name: `idempotenz-${id}.json`, parentId: target.id, content: '{"try":1}' };
      await drive.createJsonFile(file);
      let second: string;
      try {
        await drive.createJsonFile({ ...file, content: '{"try":2}' });
        second = 'zweiter Upload mit gleicher ID AKZEPTIERT';
      } catch (error) {
        second = `zweiter Upload abgelehnt: ${describeError(error)}`;
      }
      const copies = (await drive.listChildren(target.id)).filter((f) => f.id === id).length;
      return `ID ${id}: ${second}; Dateien mit dieser ID im Ordner: ${copies}`;
    });

  const readById = () =>
    run('Lesen per ID', async () => {
      const id = fileId.trim();
      if (!id) throw new Error('Keine Datei-ID eingegeben');
      const meta = await drive.getFile(id);
      const text = await drive.readText(id);
      return `${meta.name} [${id}]: lesbar (${text.length} Zeichen), canEdit=${String(meta.capabilities?.canEdit)}`;
    });

  const logText = formatLog(
    [
      ['Seedly-Build', `${buildInfo.version} / ${buildInfo.commit}`],
      ['Browser', navigator.userAgent],
      ['Scope', 'drive.file'],
      ['Konto', account || '-'],
    ],
    entries,
  );

  async function copyLog() {
    await navigator.clipboard.writeText(logText);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  }

  const signedIn = auth.status === 'signed-in';
  const disabled = busy || !signedIn;
  const minutesLeft = signedIn ? Math.max(0, Math.round((auth.expiresAt - now) / 60000)) : null;

  return (
    <div className="stack">
      <section className="card">
        <h1 tabIndex={-1}>{t('heading')}</h1>
        <p>{t('intro')}</p>
        <h2>{t('procedureHeading')}</h2>
        <ol>
          <li>{t('procedure1')}</li>
          <li>{t('procedure2')}</li>
          <li>{t('procedure3')}</li>
          <li>{t('procedure4')}</li>
          <li>{t('procedure5')}</li>
        </ol>
      </section>

      <section className="card" aria-labelledby="auth-heading">
        <h2 id="auth-heading">{t('authHeading')}</h2>
        <p role="status">
          {t('authStatus')}: <strong>{t(`auth.${auth.status}`)}</strong>
          {account && ` · ${t('account')}: ${account}`}
          {minutesLeft !== null && ` · ${t('tokenRemaining')} ${minutesLeft} ${t('minutes')}`}
        </p>
        {signedIn && !auth.scopeGranted && <p role="alert">{t('scopeMissing')}</p>}
        <div className="actions">
          <button
            type="button"
            disabled={busy}
            onClick={() => void session.requestAccess('consent')}
          >
            {t('signIn')}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void session.requestAccess('select_account')}
          >
            {t('switchAccount')}
          </button>
          <button type="button" disabled={busy} onClick={() => void session.requestAccess('')}>
            {t('reauthorize')}
          </button>
          <button type="button" disabled={disabled} onClick={() => session.simulateExpiry()}>
            {t('simulateExpiry')}
          </button>
          <button
            type="button"
            disabled={busy || auth.status === 'signed-out'}
            onClick={() => session.revoke()}
          >
            {t('revoke')}
          </button>
        </div>
      </section>

      <section className="card" aria-labelledby="folder-heading">
        <h2 id="folder-heading">{t('folderHeading')}</h2>
        <p>
          {t('currentFolder')}:{' '}
          <strong data-testid="current-folder">
            {folder ? `${folder.name} [${folder.id}]` : t('noFolder')}
          </strong>
        </p>
        <div className="actions">
          <button type="button" disabled={disabled} onClick={() => void createFolder()}>
            {t('createFolder')}
          </button>
        </div>
      </section>

      <section className="card" aria-labelledby="picker-heading">
        <h2 id="picker-heading">{t('pickerHeading')}</h2>
        <div className="actions">
          <button type="button" disabled={disabled} onClick={() => void pick('folder')}>
            {t('pickFolder')}
          </button>
          <button type="button" disabled={disabled} onClick={() => void pick('files')}>
            {t('pickFiles')}
          </button>
        </div>
      </section>

      <section className="card" aria-labelledby="checks-heading">
        <h2 id="checks-heading">{t('checksHeading')}</h2>
        <div className="actions">
          <button type="button" disabled={disabled || !folder} onClick={() => void checkFolder()}>
            {t('checkFolder')}
          </button>
          <button type="button" disabled={disabled || !folder} onClick={() => void listFolder()}>
            {t('listFolder')}
          </button>
          <button
            type="button"
            disabled={disabled || listedFiles.length === 0}
            onClick={() => void readAll()}
          >
            {t('readAll')}
          </button>
          <button type="button" disabled={disabled || !folder} onClick={() => void writeFile()}>
            {t('writeFile')}
          </button>
          <button type="button" disabled={disabled || !folder} onClick={() => void idempotency()}>
            {t('idempotency')}
          </button>
        </div>
        <div className="actions">
          <label className="field">
            <span>{t('fileIdLabel')}</span>
            <input
              value={fileId}
              onChange={(event) => setFileId(event.target.value)}
              spellCheck={false}
              autoComplete="off"
            />
          </label>
          <button
            type="button"
            disabled={disabled || fileId.trim() === ''}
            onClick={() => void readById()}
          >
            {t('readById')}
          </button>
        </div>
      </section>

      <section className="card" aria-labelledby="log-heading">
        <h2 id="log-heading">{t('logHeading')}</h2>
        <div className="actions">
          <button type="button" disabled={entries.length === 0} onClick={() => void copyLog()}>
            {copied ? t('copied') : t('copyLog')}
          </button>
          <button type="button" disabled={entries.length === 0} onClick={() => setEntries([])}>
            {t('clearLog')}
          </button>
        </div>
        {entries.length === 0 ? (
          <p className="muted">{t('emptyLog')}</p>
        ) : (
          <pre className="log" data-testid="spike-log" aria-live="polite">
            {logText}
          </pre>
        )}
      </section>
    </div>
  );
}

function readStoredFolder(): SelectedFolder | null {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(folderStorageKey) ?? 'null');
    if (
      parsed &&
      typeof parsed === 'object' &&
      typeof (parsed as SelectedFolder).id === 'string' &&
      typeof (parsed as SelectedFolder).name === 'string'
    ) {
      return parsed as SelectedFolder;
    }
  } catch {
    // ungültiger gespeicherter Wert: ignorieren
  }
  return null;
}
