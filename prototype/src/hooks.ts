import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { parseHash, type Route } from './router';

function subscribeToHash(onChange: () => void) {
  window.addEventListener('hashchange', onChange);
  return () => window.removeEventListener('hashchange', onChange);
}

export function useRoute(): Route {
  const hash = useSyncExternalStore(subscribeToHash, () => window.location.hash);
  return parseHash(hash);
}

function subscribeToConnection(onChange: () => void) {
  window.addEventListener('online', onChange);
  window.addEventListener('offline', onChange);
  return () => {
    window.removeEventListener('online', onChange);
    window.removeEventListener('offline', onChange);
  };
}

export function useOnline(): boolean {
  return useSyncExternalStore(subscribeToConnection, () => navigator.onLine);
}

export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const mediaQuery = window.matchMedia(query);
      mediaQuery.addEventListener('change', onChange);
      return () => mediaQuery.removeEventListener('change', onChange);
    },
    [query],
  );
  return useSyncExternalStore(subscribe, () => window.matchMedia(query).matches);
}

/** Einstellungswert in localStorage; ungültige gespeicherte Werte fallen auf den Standard zurück. */
export function useStoredSetting<T extends string>(
  key: string,
  isValid: (value: unknown) => value is T,
  fallback: () => T,
): [T, (value: T) => void] {
  const [value, setValue] = useState<T>(() => {
    const stored = readStorage(key);
    return isValid(stored) ? stored : fallback();
  });

  const update = useCallback(
    (next: T) => {
      setValue(next);
      writeStorage(key, next);
    },
    [key],
  );

  return [value, update];
}

function readStorage(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null; // z. B. Speicher blockiert; Standardwert verwenden
  }
}

function writeStorage(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch (error) {
    console.warn('Einstellung konnte nicht gespeichert werden', { key, error });
  }
}

/** Setzt den Fokus nach Seitenwechsel auf die Hauptüberschrift (Screenreader, Tastatur). */
export function useFocusHeadingOnRouteChange(route: Route): void {
  const previousRoute = useRef(route.name);
  useEffect(() => {
    if (previousRoute.current === route.name) return;
    previousRoute.current = route.name;
    document.querySelector<HTMLElement>('main h1')?.focus();
  }, [route.name]);
}
