import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { buildInfo } from '../buildInfo';
import { DropboxClient, type DropboxMetadata } from '../dropbox/api';
import { DropboxSession, type DropboxAuthEvent } from '../dropbox/auth';
import { takeDropboxRedirect } from '../dropbox/redirect';
import type { Locale } from '../i18n';
import { dropboxText, type DropboxMessageKey } from './dropboxMessages';
import { describeError, formatLog, maskEmail, type LogEntry, type LogOutcome } from './log';
import { LogPanel } from './LogPanel';

const appKey = import.meta.env.VITE_DROPBOX_APP_KEY?.trim() ?? '';
const folderStorageKey = 'seedly.dropbox.folder';

export function DropboxSpikePage({ locale }: { locale: Locale }) {
  if (!appKey) {
    return (
      <section className="card">
        <h1 tabIndex={-1}>{dropboxText(locale, 'heading')}</h1>
        <p role="alert">{dropboxText(locale, 'configMissing')} VITE_DROPBOX_APP_KEY</p>
      </section>
    );
  }
  return <DropboxSpike locale={locale} />;
}

function DropboxSpike({ locale }: { locale: Locale }) {
  const t = (key: DropboxMessageKey) => dropboxText(locale, key);
  const [entries, setEntries] = useState<LogEntry[]>([]);
  const [account, setAccount] = useState('');
  const [folder, setFolder] = useState<string | null>(() => localStorage.getItem(folderStorageKey));
  const [listed, setListed] = useState<DropboxMetadata[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  const log = useCallback((step: string, outcome: LogOutcome, detail: string) => {
    const time = new Date().toLocaleTimeString('de-DE', { hour12: false });
    setEntries((previous) => [...previous, { time, step, outcome, detail }]);
  }, []);

  const [session] = useState(
    () => new DropboxSession(appKey, `${window.location.origin}${import.meta.env.BASE_URL}`),
  );
  const [client] = useState(
    () =>
      new DropboxClient(session, undefined, (summary) =>
        log(
          'Token',
          'info',
          `HTTP 401 (${summary}) – Token wird automatisch erneuert und der Aufruf wiederholt`,
        ),
      ),
  );
  const auth = useSyncExternalStore(session.subscribe, session.getState);

  const loadAccount = useCallback(
    (startNote?: string) => {
      void client
        .getCurrentAccount()
        .then((result) => {
          if (startNote) log('Start', 'info', startNote);
          const label = `${maskEmail(result.email)} (${result.account_id})`;
          setAccount(label);
          log('Konto', 'info', label);
        })
        .catch((error: unknown) => log('Konto', 'error', describeError(error)));
    },
    [client, log],
  );

  useEffect(() => {
    const unsubscribe = session.onAuthEvent((event: DropboxAuthEvent) => {
      switch (event.type) {
        case 'connected':
          log(
            'Verbinden',
            'ok',
            `Access-Token ${Math.round(event.expiresInSeconds / 60)} min, Refresh-Token gespeichert, Scopes: ${event.scopes || '-'}`,
          );
          loadAccount();
          break;
        case 'refreshed':
          log(
            'Token',
            'ok',
            `erneuert ohne Nutzeraktion (${event.reason}), gültig ${Math.round(event.expiresInSeconds / 60)} min`,
          );
          break;
        case 'error':
          log(
            'Anmeldung',
            'error',
            `${event.code}${event.description ? `: ${event.description}` : ''}`,
          );
          break;
        case 'expiry-simulated':
          log(
            'Token-Ablauf',
            'info',
            'Access-Token durch ungültigen Wert ersetzt; nächster Aufruf sollte 401 liefern',
          );
          break;
        case 'disconnected':
          setAccount('');
          log(
            'Trennen',
            'ok',
            event.revoked
              ? 'Token bei Dropbox widerrufen, lokal gelöscht'
              : 'lokal gelöscht (Widerruf nicht bestätigt)',
          );
          break;
      }
    });
    const redirect = takeDropboxRedirect();
    if (redirect) void session.completeLogin(redirect);
    else if (session.getState().status === 'connected') {
      loadAccount('Gespeicherte Verbindung gefunden – kein erneutes Anmelden nötig');
    }
    return unsubscribe;
  }, [session, log, loadAccount]);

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

  async function run(step: string, action: () => Promise<string>) {
    setBusy(true);
    try {
      log(step, 'ok', await action());
    } catch (error) {
      log(step, 'error', describeError(error));
    } finally {
      setBusy(false);
    }
  }

  const requireFolder = () => {
    if (!folder) throw new Error('Kein Ordner angelegt');
    return folder;
  };

  const timestamp = () => new Date().toISOString().replace(/[:.]/g, '-');
  const operationContent = (note: string) =>
    JSON.stringify({
      kind: 'seedly-spike-operation',
      operationId: crypto.randomUUID(),
      createdAt: new Date().toISOString(),
      build: buildInfo.commit,
      note,
    });

  const createFolder = () =>
    run('Ordner anlegen', async () => {
      const created = await client.createFolder(`/Seedly-Test ${timestamp().slice(0, 16)}`);
      const path = created.path_display ?? `/${created.name}`;
      setFolder(path);
      setListed([]);
      setCursor(null);
      localStorage.setItem(folderStorageKey, path);
      return `„${path}“ angelegt (ID ${created.id ?? '?'})`;
    });

  const writeFile = () =>
    run('Datei schreiben', async () => {
      const file = await client.upload(
        `${requireFolder()}/op-${timestamp()}.json`,
        operationContent('Testdatei'),
        { '.tag': 'add' },
      );
      return `„${file.name}“ geschrieben, rev ${file.rev ?? '?'}, content_hash ${file.content_hash?.slice(0, 12) ?? '?'}…`;
    });

  const conflictTest = () =>
    run('Konflikt-Test', async () => {
      const path = `${requireFolder()}/konflikt-${timestamp()}.json`;
      const content = operationContent('erster Upload');
      const first = await client.upload(path, content, { '.tag': 'add' });
      const outcome = async (label: string, body: string) => {
        try {
          const result = await client.upload(path, body, { '.tag': 'add' });
          return `${label}: AKZEPTIERT (rev ${result.rev ?? '?'}${result.rev === first.rev ? ', unveränderte Revision' : ', NEUE Revision'})`;
        } catch (error) {
          return `${label}: abgelehnt – ${describeError(error)}`;
        }
      };
      const same = await outcome('Wiederholung mit gleichem Inhalt', content);
      const different = await outcome('anderer Inhalt', operationContent('zweiter Upload'));
      const copies = (await client.listFolder(requireFolder())).entries.filter((entry) =>
        entry.name.startsWith(path.split('/').pop()?.replace('.json', '') ?? '§'),
      ).length;
      return `erster Upload rev ${first.rev ?? '?'}; ${same}; ${different}; Dateien mit diesem Namen: ${copies}`;
    });

  const revisionTest = () =>
    run('Revision', async () => {
      const path = `${requireFolder()}/postfach-${timestamp()}.json`;
      const v1 = await client.upload(path, operationContent('Version 1'), { '.tag': 'add' });
      const v2 = await client.upload(path, operationContent('Version 2'), {
        '.tag': 'update',
        update: v1.rev ?? '',
      });
      let stale: string;
      try {
        await client.upload(path, operationContent('veraltete Version'), {
          '.tag': 'update',
          update: v1.rev ?? '',
        });
        stale = 'Update mit veralteter Revision AKZEPTIERT';
      } catch (error) {
        stale = `Update mit veralteter Revision abgelehnt – ${describeError(error)}`;
      }
      return `v1 rev ${v1.rev ?? '?'} → Update mit aktueller Revision ok (rev ${v2.rev ?? '?'}); ${stale}`;
    });

  const listFolder = () =>
    run('Auflisten', async () => {
      const result = await client.listFolder(requireFolder());
      setListed(result.entries);
      setCursor(result.cursor);
      return `${result.entries.length} Einträge: ${result.entries.map((entry) => entry.name).join(', ') || '-'}; Cursor gemerkt`;
    });

  const readAll = () =>
    run('Alle lesen', async () => {
      const files = listed.filter((entry) => entry['.tag'] === 'file');
      if (files.length === 0) return 'keine gelisteten Dateien – zuerst auflisten';
      const results = await Promise.all(
        files.map((file) =>
          client.downloadText(file.path_display ?? '').then(
            (text) => `${file.name}: ok (${text.length} Zeichen)`,
            (error: unknown) => `${file.name}: FEHLER ${describeError(error)}`,
          ),
        ),
      );
      return results.join('; ');
    });

  const changes = () =>
    run('Änderungen', async () => {
      if (!cursor) throw new Error('Kein Cursor – zuerst auflisten');
      const result = await client.listChanges(cursor);
      setCursor(result.cursor);
      if (result.entries.length === 0) return 'keine Änderungen seit dem Cursor';
      return `${result.entries.length} Änderungen: ${result.entries
        .map((entry) => `${entry['.tag']} ${entry.name}`)
        .join(', ')}`;
    });

  const refreshNow = () =>
    run('Token erneuern', async () => {
      await session.refresh('manuell');
      return 'ok';
    });

  const logText = formatLog(
    [
      ['Seedly-Build', `${buildInfo.version} / ${buildInfo.commit}`],
      ['Browser', navigator.userAgent],
      ['Provider', 'Dropbox (App-Ordner, PKCE)'],
      ['Konto', account || '-'],
    ],
    entries,
  );

  const connected = auth.status === 'connected';
  const disabled = busy || !connected;
  const minutesLeft =
    connected && auth.accessExpiresAt !== null
      ? Math.max(0, Math.round((auth.accessExpiresAt - now) / 60000))
      : null;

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
        </ol>
      </section>

      <section className="card" aria-labelledby="dropbox-auth-heading">
        <h2 id="dropbox-auth-heading">{t('authHeading')}</h2>
        <p role="status">
          {t('status')}: <strong>{t(`auth.${auth.status}`)}</strong>
          {account && ` · ${t('account')}: ${account}`}
          {connected &&
            ` · ${minutesLeft === null ? t('tokenUnknown') : `${t('tokenRemaining')} ${minutesLeft} ${t('minutes')}`}`}
        </p>
        <div className="actions">
          <button
            type="button"
            disabled={busy || connected}
            onClick={() => void session.startLogin()}
          >
            {t('connect')}
          </button>
          <button type="button" disabled={disabled} onClick={() => session.simulateExpiry()}>
            {t('simulateExpiry')}
          </button>
          <button type="button" disabled={disabled} onClick={() => void refreshNow()}>
            {t('refreshNow')}
          </button>
          <button type="button" disabled={disabled} onClick={() => void session.disconnect()}>
            {t('disconnect')}
          </button>
        </div>
      </section>

      <section className="card" aria-labelledby="dropbox-folder-heading">
        <h2 id="dropbox-folder-heading">{t('folderHeading')}</h2>
        <p>
          {t('currentFolder')}: <strong>{folder ?? t('noFolder')}</strong>
        </p>
        <div className="actions">
          <button type="button" disabled={disabled} onClick={() => void createFolder()}>
            {t('createFolder')}
          </button>
        </div>
      </section>

      <section className="card" aria-labelledby="dropbox-checks-heading">
        <h2 id="dropbox-checks-heading">{t('checksHeading')}</h2>
        <div className="actions">
          <button type="button" disabled={disabled || !folder} onClick={() => void writeFile()}>
            {t('writeFile')}
          </button>
          <button type="button" disabled={disabled || !folder} onClick={() => void conflictTest()}>
            {t('conflictTest')}
          </button>
          <button type="button" disabled={disabled || !folder} onClick={() => void revisionTest()}>
            {t('revisionTest')}
          </button>
        </div>
        <div className="actions">
          <button type="button" disabled={disabled || !folder} onClick={() => void listFolder()}>
            {t('listFolder')}
          </button>
          <button
            type="button"
            disabled={disabled || listed.length === 0}
            onClick={() => void readAll()}
          >
            {t('readAll')}
          </button>
          <button type="button" disabled={disabled || !cursor} onClick={() => void changes()}>
            {t('changes')}
          </button>
        </div>
      </section>

      <LogPanel
        heading={t('logHeading')}
        text={logText}
        entries={entries}
        labels={{
          copy: t('copyLog'),
          copied: t('copied'),
          clear: t('clearLog'),
          empty: t('emptyLog'),
        }}
        onClear={() => setEntries([])}
      />
    </div>
  );
}
