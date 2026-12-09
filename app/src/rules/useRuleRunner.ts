import { useEffect, useState } from 'react';
import { getDeviceLog } from '../deviceLog';
import { useRepositoryQuery } from '../data/useRepositoryQuery';
import { getRepository } from '../data/instance';
import { gardenDate } from '../inventory/actions';
import { useLibrary } from '../library/useLibrary';
import { plantInfoOf } from './engine';
import { runRules } from './runner';

// Führt die eigenen Regeln aus (0.4, E8): beim Start, wenn sich Regeln, Gruppen oder Ereignisse
// ändern (auch durch den Abgleich) und beim Tageswechsel. Nur bei geöffneter App (CALENDAR).

let queue: Promise<unknown> = Promise.resolve();

/** Läufe nacheinander, nie parallel (ein Lauf liest, bevor er schreibt). */
function enqueue(job: () => Promise<unknown>): void {
  queue = queue.then(job, job).catch((error: unknown) => {
    getDeviceLog().add('rules', error instanceof Error ? error.message : String(error));
  });
}

export function useRuleRunner(): void {
  const library = useLibrary();
  const resolved = library.status === 'ready' ? library.library : null;
  const workspaceId = library.status === 'ready' ? library.workspaceId : null;
  const [today, setToday] = useState(gardenDate);

  // Änderungsmarke: Die Abfrage läuft neu, sobald sich eine der Tabellen ändert.
  const marker = useRepositoryQuery(
    async (repository) => {
      if (!workspaceId) return null;
      const db = repository.db;
      const [rules, groups, events] = await Promise.all([
        db.rules.where('workspaceId').equals(workspaceId).toArray(),
        db.cultivationGroups.where('workspaceId').equals(workspaceId).toArray(),
        db.cultivationEvents.where('workspaceId').equals(workspaceId).toArray(),
      ]);
      if (!rules.some((rule) => rule.enabled && rule.deletedAt === null)) return 'none';
      const latest = (rows: { updatedAt: number }[]) =>
        rows.reduce((max, row) => Math.max(max, row.updatedAt), 0);
      return [rules, groups, events].map((rows) => `${rows.length}:${latest(rows)}`).join('|');
    },
    `rule-runner:${workspaceId ?? 'none'}`,
  );
  const token = marker.status === 'ready' ? marker.value : null;

  useEffect(() => {
    const timer = window.setInterval(() => setToday(gardenDate()), 10 * 60 * 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!resolved || !workspaceId || token === null || token === 'none') return;
    const lib = resolved;
    enqueue(async () => {
      const result = await runRules(getRepository(), workspaceId, today, (ref) =>
        plantInfoOf(lib, ref),
      );
      if (result.created > 0 || result.ended > 0) {
        getDeviceLog().add('rules', `+${result.created} −${result.ended}`);
      }
    });
  }, [resolved, workspaceId, token, today]);
}
