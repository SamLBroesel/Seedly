import type { HarvestTotals } from '../cultivation/harvest';
import { translate, type Locale, type MessageKey } from '../i18n';
import { noAreaKey, type SeasonStats } from './season';

// CSV-Export der Statistik (0.5 Schritt 3, E4). Eine Datei je Saison im „langen“ Format
// (Bereich, Name, Kennzahl, Wert, Einheit, ungefähr), damit Tabellenprogramme filtern und
// pivotieren können. Deutsch: Semikolon und Dezimalkomma (Excel in deutscher Einstellung),
// Englisch: Komma und Dezimalpunkt. UTF-8 mit BOM. Texte, die mit =, +, -, @ beginnen, werden
// mit ' entschärft (keine Formeln aus eigenen Namen).

type Row = [
  section: string,
  name: string,
  metric: string,
  value: string,
  unit: string,
  approx: string,
];

export function csvSeparator(locale: Locale): string {
  return locale === 'de' ? ';' : ',';
}

function cell(value: string, separator: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /["\n\r]/.test(safe) || safe.includes(separator) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function statsCsv(stats: SeasonStats, locale: Locale): string {
  const t = (key: MessageKey) => translate(locale, key);
  const number = new Intl.NumberFormat(locale === 'de' ? 'de-DE' : 'en-GB', {
    useGrouping: false,
    maximumFractionDigits: 3,
  });
  const yes = t('stats.csv.yes');
  const rows: Row[] = [];
  const add = (
    section: MessageKey,
    name: string,
    metric: MessageKey,
    value: number,
    unit = '',
    approximate = false,
  ) => {
    rows.push([t(section), name, t(metric), number.format(value), unit, approximate ? yes : '']);
  };
  const totals = (section: MessageKey, name: string, value: HarvestTotals) => {
    if (value.weight) {
      add(
        section,
        name,
        'stats.csv.weight',
        value.weight.value / 1000,
        'kg',
        value.weight.approximate,
      );
    }
    if (value.piece) {
      add(
        section,
        name,
        'stats.csv.pieces',
        value.piece.value,
        t('unitName.piece'),
        value.piece.approximate,
      );
    }
    if (value.portion) {
      add(
        section,
        name,
        'stats.csv.portions',
        value.portion.value,
        t('unitName.portion'),
        value.portion.approximate,
      );
    }
    add(section, name, 'stats.csv.harvests', value.harvests);
    if (value.unmeasured > 0) add(section, name, 'stats.csv.unmeasured', value.unmeasured);
  };

  for (const row of stats.yieldByPlant) totals('stats.csv.yieldPlant', row.name, row.totals);
  for (const row of stats.yieldByArea) {
    totals('stats.csv.yieldArea', row.key === noAreaKey ? t('stats.noArea') : row.name, row.totals);
  }
  for (const row of stats.germinationByPlant) {
    add('stats.csv.germinationPlant', row.name, 'stats.csv.sown', row.sown);
    add('stats.csv.germinationPlant', row.name, 'stats.csv.germinated', row.germinated);
    add('stats.csv.germinationPlant', row.name, 'stats.csv.rateSowing', row.rate, '%');
  }
  for (const row of stats.germinationByLot) {
    if (row.sowing)
      add('stats.csv.germinationLot', row.name, 'stats.csv.rateSowing', row.sowing.rate, '%');
    if (row.test)
      add('stats.csv.germinationLot', row.name, 'stats.csv.rateTest', row.test.rate, '%');
    if (row.manufacturer !== null) {
      add(
        'stats.csv.germinationLot',
        row.name,
        'stats.csv.rateManufacturer',
        row.manufacturer,
        '%',
      );
    }
  }
  for (const row of stats.losses) add('stats.csv.losses', row.name, 'stats.csv.lost', row.lost);
  for (const row of stats.plan.rows) {
    add('stats.csv.plan', row.name, 'stats.csv.target', row.target);
    if (row.achieved !== null) {
      add('stats.csv.plan', row.name, 'stats.csv.achieved', row.achieved, '', row.approximate);
    }
    rows.push([
      t('stats.csv.plan'),
      row.name,
      t('stats.csv.status'),
      t(`stats.plan.status.${row.status}`),
      '',
      '',
    ]);
  }
  const tasks = stats.tasks;
  for (const [metric, value] of [
    ['stats.csv.tasksTotal', tasks.total],
    ['stats.csv.tasksDone', tasks.done],
    ['stats.csv.tasksOnTime', tasks.onTime],
    ['stats.csv.tasksSkipped', tasks.skipped],
    ['stats.csv.tasksOpen', tasks.open],
    ['stats.csv.tasksOverdue', tasks.overdue],
  ] as const) {
    add('stats.csv.tasks', '', metric, value);
  }

  const separator = csvSeparator(locale);
  const header: Row = [
    t('stats.csv.section'),
    t('stats.csv.name'),
    t('stats.csv.metric'),
    t('stats.csv.value'),
    t('stats.csv.unit'),
    t('stats.csv.approximate'),
  ];
  const lines = [header, ...rows].map((row) =>
    row.map((value) => cell(value, separator)).join(separator),
  );
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}

export function statsCsvFileName(season: number): string {
  return `seedly-statistik-${season}.csv`;
}
