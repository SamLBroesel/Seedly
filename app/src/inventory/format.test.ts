import { describe, expect, it } from 'vitest';
import type { Movement } from './model';
import { formatAmount, formatMovementAmount, formatStock, parseAmount } from './format';

describe('Mengen anzeigen und eingeben (B3)', () => {
  it('Einheit mit Einzahl/Mehrzahl, „ca.“ und „Menge unbekannt“', () => {
    expect(formatAmount(1, 'packet', 'de')).toBe('1 Tüte');
    expect(formatAmount(3, 'packet', 'de')).toBe('3 Tüten');
    expect(formatAmount(12.5, 'gram', 'de')).toBe('12,5 g');
    expect(formatAmount(2, 'portion', 'en')).toBe('2 portions');
    const stock = { unit: 'piece', negative: false, incompatible: 0, movements: 1 } as const;
    expect(formatStock({ ...stock, quantity: 40, approximate: true }, 'de')).toBe('ca. 40 Stück');
    expect(formatStock({ ...stock, quantity: null, approximate: false }, 'en')).toBe(
      'Quantity unknown',
    );
  });

  it('Bewegung mit Vorzeichen aus Sicht des Bestands', () => {
    const base = { unit: 'piece', approximate: false } as Movement;
    expect(formatMovementAmount({ ...base, kind: 'out', amount: 3 }, 'de')).toBe('−3 Stück');
    expect(formatMovementAmount({ ...base, kind: 'correction', amount: -2 }, 'de')).toBe(
      '−2 Stück',
    );
    expect(formatMovementAmount({ ...base, kind: 'in', amount: 5, approximate: true }, 'de')).toBe(
      'ca. +5 Stück',
    );
    expect(formatMovementAmount({ ...base, kind: 'relocate', amount: null }, 'de')).toBe('');
  });

  it('Eingabe mit Dezimalkomma und Vorzeichen; Unsinn ergibt null', () => {
    expect(parseAmount(' 12,5 ')).toBe(12.5);
    expect(parseAmount('-20')).toBe(-20);
    expect(parseAmount('')).toBeNull();
    expect(parseAmount('1e3')).toBeNull();
    expect(parseAmount('abc')).toBeNull();
  });
});
