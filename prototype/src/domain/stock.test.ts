import { describe, expect, it } from 'vitest';
import { computeStock, isValidQuantityForUnit } from './stock';

const lot = { id: 'lot-1', unit: 'piece' as const };

describe('computeStock', () => {
  it('summiert Zu- und Abgänge additiv (100 − 20 + 50 = 130)', () => {
    const stock = computeStock(lot, [
      { lotId: 'lot-1', quantity: 100, unit: 'piece' },
      { lotId: 'lot-1', quantity: -20, unit: 'piece' },
      { lotId: 'lot-1', quantity: 50, unit: 'piece' },
    ]);
    expect(stock).toEqual({
      quantity: 130,
      unit: 'piece',
      movementCount: 3,
      incompatibleCount: 0,
      negative: false,
    });
  });

  it('ignoriert Bewegungen anderer Chargen', () => {
    const stock = computeStock(lot, [
      { lotId: 'lot-1', quantity: 5, unit: 'piece' },
      { lotId: 'lot-2', quantity: 99, unit: 'piece' },
    ]);
    expect(stock.quantity).toBe(5);
  });

  it('zählt Bewegungen mit unverträglicher Einheit nicht mit, weist sie aber aus', () => {
    const stock = computeStock(lot, [
      { lotId: 'lot-1', quantity: 10, unit: 'piece' },
      { lotId: 'lot-1', quantity: 500, unit: 'gram' },
    ]);
    expect(stock.quantity).toBe(10);
    expect(stock.incompatibleCount).toBe(1);
  });

  it('zeigt negativen Bestand an, statt ihn zu verhindern', () => {
    const stock = computeStock(lot, [
      { lotId: 'lot-1', quantity: 10, unit: 'piece' },
      { lotId: 'lot-1', quantity: -8, unit: 'piece' },
      { lotId: 'lot-1', quantity: -8, unit: 'piece' },
    ]);
    expect(stock.quantity).toBe(-6);
    expect(stock.negative).toBe(true);
  });

  it('rundet Gleitkommareste bei Gramm', () => {
    const grams = { id: 'g', unit: 'gram' as const };
    const stock = computeStock(grams, [
      { lotId: 'g', quantity: 0.1, unit: 'gram' },
      { lotId: 'g', quantity: 0.2, unit: 'gram' },
    ]);
    expect(stock.quantity).toBe(0.3);
  });

  it('liefert 0 ohne Bewegungen', () => {
    expect(computeStock(lot, []).quantity).toBe(0);
  });
});

describe('isValidQuantityForUnit', () => {
  it('erlaubt Nachkommastellen nur bei Gramm', () => {
    expect(isValidQuantityForUnit(2.5, 'gram')).toBe(true);
    expect(isValidQuantityForUnit(2.5, 'piece')).toBe(false);
    expect(isValidQuantityForUnit(-3, 'packet')).toBe(true);
  });

  it('lehnt 0 und nicht endliche Werte ab', () => {
    expect(isValidQuantityForUnit(0, 'gram')).toBe(false);
    expect(isValidQuantityForUnit(Number.NaN, 'piece')).toBe(false);
    expect(isValidQuantityForUnit(Infinity, 'gram')).toBe(false);
  });
});
