import { buildTree, effectiveNode, type Tree, type TreeNode } from '../data/tree';
import type { GerminationTest, Lot, Movement, StorageLocation } from './model';

// Reine Rechenlogik des Bestands (DOMAIN-Invarianten), ohne Datenbank testbar.

export interface StockSummary {
  /** null bei „Menge unbekannt“. */
  quantity: number | null;
  unit: Lot['unit'];
  /** Mindestens eine mitgerechnete Buchung ist geschätzt („ca.“). */
  approximate: boolean;
  /** Negativer Bestand (z. B. gleichzeitige Entnahmen auf zwei Geräten): anzeigen, nicht verlieren. */
  negative: boolean;
  /** Buchungen in anderer Einheit als die Charge: nicht mitgerechnet, aber sichtbar. */
  incompatible: number;
  movements: number;
}

// Gegen Gleitkommareste bei Gramm (0,1 + 0,2).
const precision = 1e6;

export function signedAmount(movement: Pick<Movement, 'kind' | 'amount'>): number {
  const amount = movement.amount ?? 0;
  if (movement.kind === 'in' || movement.kind === 'correction') return amount;
  if (movement.kind === 'out') return -amount;
  return 0;
}

export function computeStock(
  lot: Pick<Lot, 'id' | 'unit'>,
  movements: readonly Movement[],
): StockSummary {
  let sum = 0;
  let approximate = false;
  let incompatible = 0;
  let counted = 0;
  for (const movement of movements) {
    if (movement.lotId !== lot.id || movement.kind === 'relocate') continue;
    if (movement.unit !== lot.unit) {
      incompatible += 1;
      continue;
    }
    sum += signedAmount(movement);
    approximate ||= movement.approximate;
    counted += 1;
  }
  const quantity = lot.unit === 'unknown' ? null : Math.round(sum * precision) / precision || 0;
  return {
    quantity,
    unit: lot.unit,
    approximate,
    negative: quantity !== null && quantity < 0,
    incompatible,
    movements: counted,
  };
}

/** Bewegungen neueste zuerst (Datum, dann Erfassung, dann ID für gleiche Reihenfolge überall). */
export function sortMovements(movements: readonly Movement[]): Movement[] {
  return [...movements].sort(
    (a, b) =>
      b.occurredOn.localeCompare(a.occurredOn) ||
      b.createdAt - a.createdAt ||
      b.id.localeCompare(a.id),
  );
}

/** Keimquote in Prozent (gerundet); null, solange das Ergebnis aussteht. */
export function germinationRate(
  test: Pick<GerminationTest, 'tested' | 'germinated'>,
): number | null {
  if (test.germinated === null) return null;
  return Math.round((Math.min(test.germinated, test.tested) / test.tested) * 100);
}

// ---------- Lagerorte ----------

/** Lagerort im Baum (allgemeine Baumlogik in data/tree.ts, Zyklen deterministisch aufgetrennt). */
export type LocationNode = TreeNode<StorageLocation>;
export type LocationTree = Tree<StorageLocation>;

/** Baum der aktiven Lagerorte. */
export function buildLocationTree(
  locations: readonly StorageLocation[],
  locale: string,
): LocationTree {
  return buildTree(locations, locale);
}

/**
 * Wirksamer Lagerort einer Charge: der eigene, oder bei gelöschtem Ort der nächste aktive
 * übergeordnete; null = ohne Lagerort.
 */
export function effectiveLocation(
  locationId: string | null,
  all: ReadonlyMap<string, StorageLocation>,
  tree: LocationTree,
): LocationNode | null {
  return effectiveNode(locationId, all, tree);
}
