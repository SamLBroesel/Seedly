import { useState } from 'react';
import { describeError } from '../errors';
import type { MessageKey } from '../i18n';
import { useT } from '../ui';

/**
 * Eine Aktion mit Statusmeldung (Erfolg per aria-live, Fehler als Alarm); verhindert
 * Doppelauslösung, solange sie läuft.
 */
export function useAction() {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: 'status' | 'error'; text: string } | null>(null);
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
  const view = (testId: string) => (
    <>
      <div aria-live="polite">
        {message?.kind === 'status' && (
          <p role="status" data-testid={`${testId}-message`}>
            {message.text}
          </p>
        )}
      </div>
      {message?.kind === 'error' && (
        <p role="alert" className="form-error" data-testid={`${testId}-error`}>
          {message.text}
        </p>
      )}
    </>
  );
  return {
    busy,
    run,
    view,
    fail: (key: MessageKey) => setMessage({ kind: 'error', text: t(key) }),
  };
}
