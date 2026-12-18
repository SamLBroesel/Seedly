import { fill } from '../i18n';
import { useT } from '../ui';

// Lange Listen zuerst gekürzt zeigen (0.4 Schritt 5 im Kalender, 0.5 Schritt 3 auch für Bestand
// und Monatsansicht, E9): „Alle n anzeigen“ klappt auf, „Nur die ersten m anzeigen“ wieder zu.

export function ShowAllToggle(props: {
  all: boolean;
  onToggle: (all: boolean) => void;
  total: number;
  limit: number;
  /** ID der Liste, die der Knopf steuert. */
  controls: string;
  testId: string;
}) {
  const t = useT();
  return (
    <div className="actions">
      <button
        type="button"
        aria-expanded={props.all}
        aria-controls={props.controls}
        onClick={() => props.onToggle(!props.all)}
        data-testid={props.testId}
      >
        {props.all
          ? fill(t('calendar.showFirst'), { count: props.limit })
          : fill(t('calendar.showAll'), { count: props.total })}
      </button>
    </div>
  );
}

/** Die ersten `limit` Einträge über gruppierte Listen hinweg (z. B. Aufgaben nach Tag). */
export function firstOfGroups<K, T>(
  groups: Iterable<readonly [K, readonly T[]]>,
  limit: number,
): [K, T[]][] {
  const result: [K, T[]][] = [];
  let left = limit;
  for (const [key, items] of groups) {
    if (left <= 0) break;
    result.push([key, items.slice(0, left)]);
    left -= items.length;
  }
  return result;
}
