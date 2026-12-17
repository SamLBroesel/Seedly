import {
  measureQuantities,
  seriesKey,
  unitOf,
  type JournalEntry,
  type MeasureQuantity,
} from './model';

// Verlauf der Messwerte (0.5 Schritt 2, E3): je Größe eine Reihe, aufsteigend nach Datum. Der
// Aufrufer wählt die Einträge (z. B. genau ein Bezug); gelöschte Einträge zählen nicht.

export interface MeasurementPoint {
  date: string;
  value: number;
  entryId: string;
}

export interface MeasurementSeries {
  key: string;
  /** Feste Größe; null = eigene Größe (`name`). */
  quantity: MeasureQuantity | null;
  name: string | null;
  unit: string;
  points: MeasurementPoint[];
}

export function measurementSeries(entries: readonly JournalEntry[]): MeasurementSeries[] {
  const byKey = new Map<string, MeasurementSeries & { order: number[] }>();
  for (const entry of entries) {
    if (entry.deletedAt !== null) continue;
    for (const measurement of entry.measurements ?? []) {
      const key = seriesKey(measurement);
      let series = byKey.get(key);
      if (!series) {
        series = {
          key,
          quantity: measurement.quantity,
          name: measurement.name,
          unit: unitOf(measurement),
          points: [],
          order: [],
        };
        byKey.set(key, series);
      }
      series.points.push({ date: entry.occurredOn, value: measurement.value, entryId: entry.id });
      series.order.push(entry.createdAt);
    }
  }
  const rank = (series: MeasurementSeries) =>
    series.quantity === null
      ? measureQuantities.length
      : measureQuantities.indexOf(series.quantity);
  return [...byKey.values()]
    .map(({ order, ...series }) => {
      const sorted = series.points
        .map((point, index) => ({ point, created: order[index] ?? 0 }))
        .sort(
          (a, b) =>
            a.point.date.localeCompare(b.point.date) ||
            a.created - b.created ||
            a.point.entryId.localeCompare(b.point.entryId),
        )
        .map(({ point }) => point);
      return { ...series, points: sorted };
    })
    .sort(
      (a, b) =>
        rank(a) - rank(b) ||
        (a.name ?? '').localeCompare(b.name ?? '') ||
        a.unit.localeCompare(b.unit),
    );
}
