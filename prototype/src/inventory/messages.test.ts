import { describe, expect, it } from 'vitest';
import { formatQuantity, parseQuantity } from './messages';

describe('parseQuantity', () => {
  it('liest ganze Zahlen, Vorzeichen und Dezimalkomma', () => {
    expect(parseQuantity('12')).toBe(12);
    expect(parseQuantity('-20')).toBe(-20);
    expect(parseQuantity(' +2,5 ')).toBe(2.5);
    expect(parseQuantity('0.25')).toBe(0.25);
  });

  it('lehnt leere und unvollständige Eingaben ab', () => {
    for (const value of ['', '  ', 'abc', '1e3', '1,2,3', '--1']) {
      expect(parseQuantity(value)).toBeNaN();
    }
  });
});

describe('formatQuantity', () => {
  it('formatiert je Sprache', () => {
    expect(formatQuantity(1234.5, 'de')).toBe('1.234,5');
    expect(formatQuantity(1234.5, 'en')).toBe('1,234.5');
    expect(formatQuantity(-3, 'de')).toBe('-3');
  });
});
