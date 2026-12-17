import { fill, translate, type Locale } from '../i18n';
import { formatNumber } from '../library/format';
import type { CultivationEvent } from './model';

// Erntemengen zusammenfassen (0.5 Schritt 2, E2/E7): nur innerhalb derselben Einheit summieren;
// Gramm und Kilogramm werden umgerechnet, Stück und Portion bleiben getrennt. Eine Summe ist
// „ungefähr“, sobald eine ihrer Mengen ungefähr ist. Keine Schätzung von Gewichten aus Stückzahlen.

export interface HarvestSum {
  value: number;
  approximate: boolean;
}

export interface HarvestTotals {
  /** Gewicht in Gramm (g und kg). */
  weight: HarvestSum | null;
  piece: HarvestSum | null;
  portion: HarvestSum | null;
  /** Ernten ohne Mengenangabe. */
  unmeasured: number;
  /** Anzahl der Ernten. */
  harvests: number;
}

function add(sum: HarvestSum | null, value: number, approximate: boolean): HarvestSum {
  return sum === null
    ? { value, approximate }
    : { value: sum.value + value, approximate: sum.approximate || approximate };
}

/** Summen der nicht gelöschten Ernten unter den Ereignissen. */
export function harvestTotals(events: Iterable<CultivationEvent>): HarvestTotals {
  const totals: HarvestTotals = {
    weight: null,
    piece: null,
    portion: null,
    unmeasured: 0,
    harvests: 0,
  };
  for (const event of events) {
    if (event.kind !== 'harvest' || event.deletedAt !== null) continue;
    totals.harvests += 1;
    if (event.amount === null || event.unit === null) {
      totals.unmeasured += 1;
      continue;
    }
    switch (event.unit) {
      case 'gram':
        totals.weight = add(totals.weight, event.amount, event.approximate);
        break;
      case 'kilogram':
        totals.weight = add(totals.weight, event.amount * 1000, event.approximate);
        break;
      case 'piece':
        totals.piece = add(totals.piece, event.amount, event.approximate);
        break;
      case 'portion':
        totals.portion = add(totals.portion, event.amount, event.approximate);
        break;
    }
  }
  return totals;
}

/** Gewicht lesbar: ab 1 000 g in Kilogramm (zwei Nachkommastellen), sonst in Gramm. */
export function formatWeight(grams: number, locale: Locale): string {
  if (grams >= 1000) {
    const kilograms = Math.round(grams / 10) / 100;
    const value = new Intl.NumberFormat(locale === 'de' ? 'de-DE' : 'en-GB', {
      maximumFractionDigits: 2,
    }).format(kilograms);
    return fill(translate(locale, 'unit.kilogram.other'), { value });
  }
  return fill(translate(locale, 'unit.gram.other'), { value: formatNumber(grams, locale) });
}

/** Summen je Einheit als Texte („ca. 2,35 kg“, „12 Stück“); leer ohne Mengen. */
export function formatHarvestTotals(totals: HarvestTotals, locale: Locale): string[] {
  const approx = (sum: HarvestSum, text: string) =>
    sum.approximate ? fill(translate(locale, 'stock.approximate'), { value: text }) : text;
  const parts: string[] = [];
  if (totals.weight) parts.push(approx(totals.weight, formatWeight(totals.weight.value, locale)));
  for (const unit of ['piece', 'portion'] as const) {
    const sum = totals[unit];
    if (!sum) continue;
    const form = sum.value === 1 ? 'one' : 'other';
    const text = fill(translate(locale, `unit.${unit}.${form}`), {
      value: formatNumber(sum.value, locale),
    });
    parts.push(approx(sum, text));
  }
  return parts;
}
