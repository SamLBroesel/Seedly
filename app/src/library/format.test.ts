import { describe, expect, it } from 'vitest';
import { formatMonths, formatRange } from './format';

describe('Anzeige', () => {
  it('Monate als Spannen, auch über den Jahreswechsel', () => {
    expect(formatMonths([3, 4, 5, 8], 'de')).toBe('März–Mai, August');
    expect(formatMonths([1, 2, 11, 12], 'de')).toBe('November–Februar');
    expect(formatMonths([5], 'en')).toBe('May');
    expect(formatMonths([3, 4, 8, 9], 'en')).toBe('March–April, August–September');
    expect(
      formatMonths(
        Array.from({ length: 12 }, (_, i) => i + 1),
        'de',
      ),
    ).toBe('ganzjährig');
    expect(formatMonths([], 'de')).toBe('');
  });

  it('Bereiche und Dezimalzahlen je Sprache', () => {
    expect(formatRange({ min: 0.5, max: 1.5 }, 'de')).toBe('0,5–1,5');
    expect(formatRange({ min: 8, max: 8 }, 'en')).toBe('8');
  });
});
