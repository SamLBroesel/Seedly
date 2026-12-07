const pending = new Map<string, Promise<void>>();

/** Lädt ein externes Skript genau einmal. Erst bei Bedarf, damit lokale Funktionen offline bleiben. */
export function loadScript(src: string): Promise<void> {
  const existing = pending.get(src);
  if (existing) return existing;
  const promise = new Promise<void>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = src;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => {
      pending.delete(src);
      script.remove();
      reject(new Error(`Skript konnte nicht geladen werden: ${src}`));
    };
    document.head.append(script);
  });
  pending.set(src, promise);
  return promise;
}
