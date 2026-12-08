import { useEffect, useState } from 'react';
import { readStorageInfo, requestPersistentStorage, type StorageInfo } from './storage';

/** Speicherstatus des Browsers; `request` bittet um dauerhaften Speicher und liest neu. */
export function useStorageInfo(): {
  info: StorageInfo | null;
  request: () => Promise<boolean | null>;
} {
  const [info, setInfo] = useState<StorageInfo | null>(null);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let cancelled = false;
    void readStorageInfo().then((next) => {
      if (!cancelled) setInfo(next);
    });
    return () => {
      cancelled = true;
    };
  }, [version]);
  return {
    info,
    request: async () => {
      const granted = await requestPersistentStorage();
      setVersion((value) => value + 1);
      return granted;
    },
  };
}
