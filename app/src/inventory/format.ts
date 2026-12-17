import { fill, translate, type Locale } from '../i18n';
import { formatNumber } from '../library/format';
import type { HarvestUnit } from '../cultivation/model';
import type { Movement, Unit } from './model';
import type { StockSummary } from './stock';

// Anzeige von Mengen (B3): Zahl mit Einheit, „ca.“ bei Schätzung, „Menge unbekannt“.

export function formatAmount(amount: number, unit: Unit | HarvestUnit, locale: Locale): string {
  if (unit === 'unknown') return translate(locale, 'unit.unknown');
  const form = amount === 1 ? 'one' : 'other';
  return fill(translate(locale, `unit.${unit}.${form}`), { value: formatNumber(amount, locale) });
}

export function formatStock(stock: StockSummary, locale: Locale): string {
  if (stock.quantity === null) return translate(locale, 'unit.unknown');
  const text = formatAmount(stock.quantity, stock.unit, locale);
  return stock.approximate ? fill(translate(locale, 'stock.approximate'), { value: text }) : text;
}

/** Menge einer Bewegung mit Vorzeichen aus Sicht des Bestands (+12, −3); leer ohne Menge. */
export function formatMovementAmount(movement: Movement, locale: Locale): string {
  if (movement.kind === 'relocate' || movement.amount === null) return '';
  const signed = movement.kind === 'out' ? -movement.amount : movement.amount;
  const sign = signed > 0 ? '+' : '−';
  const text = `${sign}${formatAmount(Math.abs(signed), movement.unit, locale)}`;
  return movement.approximate
    ? fill(translate(locale, 'stock.approximate'), { value: text })
    : text;
}

/** Kommazahl aus einem Eingabefeld (Dezimalkomma erlaubt); null bei leer oder ungültig. */
export function parseAmount(text: string): number | null {
  const trimmed = text.trim().replace(',', '.');
  if (trimmed === '' || !/^-?\d+(\.\d+)?$/.test(trimmed)) return null;
  return Number(trimmed);
}

export function formatGardenDate(date: string, locale: Locale): string {
  const [year, month, day] = date.split('-').map(Number);
  return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' }).format(
    new Date(Date.UTC(year ?? 1970, (month ?? 1) - 1, day ?? 1)),
  );
}
