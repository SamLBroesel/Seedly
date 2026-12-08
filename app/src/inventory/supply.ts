import type { GerminationTest, Lot, Movement, ShoppingItem, StockRule, Unit } from './model';
import { computeStock, germinationRate } from './stock';

// Haltbarkeit (B9) und Mindestbestand (B8): reine Rechenlogik, ohne Datenbank testbar.

export interface ShelfLife {
  /** Letztes Jahr, in dem das Material als haltbar gilt. */
  year: number;
  /** Packungsangabe oder Erntejahr + Haltbarkeit der Art (Richtwert). */
  source: 'package' | 'harvest';
  status: 'expired' | 'soon' | 'ok';
}

/**
 * Haltbarkeit einer Charge: Packungsangabe, sonst (nur Saatgut) Erntejahr + Haltbarkeit der
 * Art. Ohne Angaben null. „bald“ = läuft im laufenden Jahr ab.
 */
export function shelfLife(
  lot: Pick<Lot, 'bestBeforeYear' | 'harvestYear' | 'materialType'>,
  viabilityYears: number | null,
  currentYear: number,
): ShelfLife | null {
  let year: number;
  let source: ShelfLife['source'];
  if (lot.bestBeforeYear !== null) {
    year = lot.bestBeforeYear;
    source = 'package';
  } else if (lot.materialType === 'seed' && lot.harvestYear !== null && viabilityYears !== null) {
    year = lot.harvestYear + Math.floor(viabilityYears);
    source = 'harvest';
  } else {
    return null;
  }
  const status = year < currentYear ? 'expired' : year === currentYear ? 'soon' : 'ok';
  return { year, source, status };
}

/** Jüngster abgeschlossener Keimtest (für die Anzeige neben der Haltbarkeit). */
export function latestGermination(tests: readonly GerminationTest[]): GerminationTest | null {
  const done = tests
    .filter((test) => test.deletedAt === null && germinationRate(test) !== null)
    .sort((a, b) => b.startedOn.localeCompare(a.startedOn) || b.createdAt - a.createdAt);
  return done[0] ?? null;
}

export function ruleKey(target: { plantRef: string } | { lotId: string }, unit: Unit): string {
  return 'plantRef' in target ? `plant:${target.plantRef}:${unit}` : `lot:${target.lotId}:${unit}`;
}

export interface Shortage {
  rule: StockRule;
  /** Summe der mitgerechneten Chargen; Chargen mit unbekannter Menge zählen nicht. */
  current: number;
  approximate: boolean;
  lotIds: string[];
}

/**
 * Regeln, deren Bestand unter dem Minimum liegt. Pflanzenregel: Summe aller aktiven Chargen
 * genau dieser Pflanze in der Einheit der Regel (Sorten zählen nicht zur Art). Chargenregel:
 * Bestand der Charge, falls sie aktiv ist und die Einheit passt.
 */
export function findShortages(
  rules: readonly StockRule[],
  lots: readonly Lot[],
  movements: readonly Movement[],
): Shortage[] {
  const active = lots.filter((lot) => lot.deletedAt === null);
  const byLot = new Map<string, Movement[]>();
  for (const movement of movements) {
    const list = byLot.get(movement.lotId);
    if (list) list.push(movement);
    else byLot.set(movement.lotId, [movement]);
  }
  const shortages: Shortage[] = [];
  for (const rule of rules) {
    if (rule.minimum === null) continue;
    const counted = active.filter(
      (lot) =>
        lot.unit === rule.unit &&
        (rule.lotId !== null ? lot.id === rule.lotId : lot.plantRef === rule.plantRef),
    );
    if (rule.lotId !== null && counted.length === 0) continue; // Charge gelöscht
    let current = 0;
    let approximate = false;
    for (const lot of counted) {
      const stock = computeStock(lot, byLot.get(lot.id) ?? []);
      current += stock.quantity ?? 0;
      approximate ||= stock.approximate;
    }
    current = Math.round(current * 1e6) / 1e6;
    if (current < rule.minimum) {
      shortages.push({ rule, current, approximate, lotIds: counted.map((lot) => lot.id) });
    }
  }
  return shortages;
}

/** Offener Einkaufseintrag zur selben Pflanze bzw. mit gleichem Titel (kein Doppelvorschlag). */
export function isOnList(
  items: readonly ShoppingItem[],
  plantRef: string | null,
  title: string,
): boolean {
  const normalized = title.trim().toLocaleLowerCase();
  return items.some(
    (item) =>
      item.deletedAt === null &&
      item.doneAt === null &&
      (plantRef !== null
        ? item.plantRef === plantRef
        : item.title.trim().toLocaleLowerCase() === normalized),
  );
}
