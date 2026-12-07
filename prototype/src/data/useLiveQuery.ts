import { liveQuery } from 'dexie';
import { useEffect, useState } from 'react';

export type LiveResult<T> =
  { status: 'loading' } | { status: 'ready'; value: T } | { status: 'error'; error: unknown };

/**
 * Beobachtet eine Dexie-Abfrage und liefert bei jeder Änderung der gelesenen Daten neu
 * (auch aus anderen Tabs). `key` beschreibt die Abhängigkeiten der Abfrage.
 */
export function useLiveQuery<T>(query: () => Promise<T>, key: string): LiveResult<T> {
  const [state, setState] = useState<{ key: string; result: LiveResult<T> } | null>(null);
  useEffect(() => {
    const subscription = liveQuery(query).subscribe({
      next: (value) => setState({ key, result: { status: 'ready', value } }),
      error: (error: unknown) => setState({ key, result: { status: 'error', error } }),
    });
    return () => subscription.unsubscribe();
    // Die Abfrage wird über `key` identifiziert, nicht über die Funktionsreferenz.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return state?.key === key ? state.result : { status: 'loading' };
}
