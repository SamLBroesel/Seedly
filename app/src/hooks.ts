import { useCallback, useEffect, useRef, useSyncExternalStore } from 'react';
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

/** Setzt den Fokus nach Seitenwechsel auf die Hauptüberschrift (Screenreader, Tastatur). */
export function useFocusHeadingOnRouteChange(route: Route): void {
  // Auch zwischen zwei Pflanzen (gleiche Seite, anderer Verweis) neu fokussieren.
  const key = JSON.stringify(route);
  const previousRoute = useRef(key);
  useEffect(() => {
    if (previousRoute.current === key) return;
    previousRoute.current = key;
    document.querySelector<HTMLElement>('main h1')?.focus();
  }, [key]);
}
