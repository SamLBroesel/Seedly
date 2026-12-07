import type { Direction, Lot, Movement, Unit } from './model';

export interface StockSummary {
  quantity: number;
  unit: Unit;
  movementCount: number;
  /** Bewegungen mit abweichender Einheit (z. B. aus fehlerhaftem Import); nicht mitgezählt. */
  incompatibleCount: number;
  /** Negativer Bestand wird angezeigt und nicht blockiert (konkurrierende Entnahmen, SEEDLY-SYNC). */
  negative: boolean;
}

// Rundung gegen Gleitkommareste bei Grammangaben (0,1 + 0,2).
const precision = 1e6;

export function computeStock(
  lot: Pick<Lot, 'id' | 'unit'>,
  movements: readonly Pick<Movement, 'lotId' | 'direction' | 'amount' | 'unit'>[],
): StockSummary {
  let sum = 0;
  let movementCount = 0;
  let incompatibleCount = 0;
  for (const movement of movements) {
    if (movement.lotId !== lot.id) continue;
    if (movement.unit !== lot.unit) {
      incompatibleCount += 1;
      continue;
    }
    sum += signedAmount(movement.direction, movement.amount);
    movementCount += 1;
  }
  const quantity = Math.round(sum * precision) / precision || 0;
  return { quantity, unit: lot.unit, movementCount, incompatibleCount, negative: quantity < 0 };
}

export function signedAmount(direction: Direction, amount: number): number {
  return direction === 'in' ? amount : -amount;
}

/** Menge einer Buchung: immer positiv; Stück und Tüten ganzzahlig, Gramm mit Nachkommastellen. */
export function isValidAmount(amount: number, unit: Unit): boolean {
  return amount > 0 && isValidQuantityForUnit(amount, unit);
}

/** Stück und Tüten sind ganzzahlig, Gramm darf Nachkommastellen haben. */
export function isValidQuantityForUnit(quantity: number, unit: Unit): boolean {
  if (!Number.isFinite(quantity) || quantity === 0) return false;
  return unit === 'gram' ? true : Number.isInteger(quantity);
}
