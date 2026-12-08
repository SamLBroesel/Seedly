import type { Locale } from '../i18n';

// Anzeige von Bibliothekswerten (sprachabhängig, ohne Übersetzungsschlüssel).

const intlLocale = (locale: Locale) => (locale === 'de' ? 'de-DE' : 'en-GB');

export function monthNames(locale: Locale, style: 'long' | 'short' = 'long'): string[] {
  const format = new Intl.DateTimeFormat(intlLocale(locale), { month: style, timeZone: 'UTC' });
  return Array.from({ length: 12 }, (_, index) => format.format(Date.UTC(2026, index, 15)));
}

/**
 * Monate als zusammenhängende Spannen, auch über den Jahreswechsel:
 * [3,4,5,8] → „März–Mai, August“; [1,2,11,12] → „November–Februar“.
 */
export function formatMonths(months: readonly number[], locale: Locale): string {
  if (months.length === 0) return '';
  if (months.length === 12) return locale === 'de' ? 'ganzjährig' : 'all year';
  const names = monthNames(locale);
  const set = new Set(months);
  // Beginn so wählen, dass eine Spanne über den Jahreswechsel nicht geteilt wird.
  const start =
    [...set].sort((a, b) => a - b).find((month) => !set.has(month === 1 ? 12 : month - 1)) ?? 1;
  const runs: [number, number][] = [];
  for (let offset = 0; offset < 12; offset += 1) {
    const month = ((start - 1 + offset) % 12) + 1;
    if (!set.has(month)) continue;
    const last = runs.at(-1);
    const previous = month === 1 ? 12 : month - 1;
    if (last && last[1] === previous) last[1] = month;
    else runs.push([month, month]);
  }
  return runs
    .map(([from, to]) => (from === to ? names[from - 1] : `${names[from - 1]}–${names[to - 1]}`))
    .join(', ');
}

export function formatNumber(value: number, locale: Locale): string {
  return new Intl.NumberFormat(intlLocale(locale), { maximumFractionDigits: 1 }).format(value);
}

export function formatRange(range: { min: number; max: number }, locale: Locale): string {
  return range.min === range.max
    ? formatNumber(range.min, locale)
    : `${formatNumber(range.min, locale)}–${formatNumber(range.max, locale)}`;
}
