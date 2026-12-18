import { useId, useMemo, useState, type ReactNode } from 'react';
import { formatHarvestTotals, formatWeight, type HarvestSum } from '../cultivation/harvest';
import { useCultivation } from '../cultivation/useCultivation';
import { effectiveNode } from '../data/tree';
import { fill, translate, type Locale } from '../i18n';
import { gardenDate } from '../inventory/actions';
import { formatNumber } from '../library/format';
import { useDeviceSettings } from '../settings';
import { statsCsv, statsCsvFileName } from '../stats/csv';
import {
  noAreaKey,
  seasonStats,
  seasonsWithData,
  type SeasonStats,
  type YieldRow,
} from '../stats/season';
import { hrefForReview } from '../router';
import { Heading, useT } from '../ui';
import { GardenTabs } from './GardenTabs';

// Statistik (0.5 Schritt 3, E4/E6/E7): Kennzahlen einer Saison, jede Grafik mit gleichwertiger
// Tabelle (Screenreader, Druck); Export als CSV. Diagramme: eigene SVG-Balken in --primary,
// eine Reihe, keine Legende; die Tabelle darunter trägt die Werte.

type Ready = Extract<ReturnType<typeof useCultivation>, { status: 'ready' }>;

export function StatisticsPage() {
  const t = useT();
  const state = useCultivation();
  return (
    <>
      <GardenTabs current="statistics" />
      <section className="card">
        <Heading>{t('stats.heading')}</Heading>
        <p className="muted">{t('stats.intro')}</p>
      </section>
      {state.status === 'loading' && (
        <section className="card">
          <p role="status">{t('garden.loading')}</p>
        </section>
      )}
      {state.status === 'error' && (
        <section className="card">
          <p role="alert">{t('garden.loadFailed')}</p>
        </section>
      )}
      {state.status === 'ready' && <Statistics state={state} />}
    </>
  );
}

/** Daten und Saisons für Statistik und Rückblick (eine Berechnung je Saison). */
export function useSeasonStats(state: Ready, initialSeason?: number) {
  const today = gardenDate();
  const data = useMemo(() => {
    const groups = [...state.groupById.values()];
    const lots = [...state.inventory.lotById.values()];
    return {
      groups: groups.map((view) => view.group),
      events: groups.flatMap((view) => view.events),
      plants: [...state.plantById.values()].map((view) => view.plant),
      plans: state.plans,
      tasks: state.tasks.map((view) => view.task),
      lots: lots.map((view) => view.lot),
      tests: lots.flatMap((view) => view.tests),
      lotNames: new Map(lots.map((view) => [view.lot.id, view.name])),
    };
  }, [state]);
  const seasons = useMemo(() => seasonsWithData({ ...data, today }), [data, today]);
  const [season, setSeason] = useState(() => initialSeason ?? Number(today.slice(0, 4)));
  const stats = useMemo(
    () =>
      seasonStats({
        ...data,
        season,
        today,
        plantName: (ref) => state.inventory.library.byRef.get(ref)?.values.name ?? '?',
        lotName: (lot) => data.lotNames.get(lot.id) ?? '?',
        areaOf: (areaId) => {
          const node = effectiveNode(areaId, state.areas, state.tree);
          return node ? { id: node.item.id, name: node.path.join(' / ') } : null;
        },
      }),
    [data, season, today, state],
  );
  // Eine gewählte Saison ohne Daten (z. B. aus einem Link) bleibt wählbar.
  const choices = seasons.includes(season) ? seasons : [...seasons, season].sort((a, b) => b - a);
  return { season, setSeason, seasons: choices, stats };
}

/** Auswahl der Saison (Statistik und Rückblick). */
export function SeasonSelect(props: {
  season: number;
  seasons: readonly number[];
  onChange: (season: number) => void;
}) {
  const t = useT();
  const id = useId();
  return (
    <div className="form-field">
      <label htmlFor={id}>{t('stats.chooseSeason')}</label>
      <select
        id={id}
        value={props.season}
        data-testid="stats-season"
        onChange={(event) => props.onChange(Number(event.target.value))}
      >
        {props.seasons.map((year) => (
          <option key={year} value={year}>
            {year}
          </option>
        ))}
      </select>
    </div>
  );
}

function Statistics({ state }: { state: Ready }) {
  const t = useT();
  const [{ locale }] = useDeviceSettings();
  const { season, setSeason, seasons, stats } = useSeasonStats(state);

  const exportCsv = () => {
    const url = URL.createObjectURL(
      new Blob([statsCsv(stats, locale)], { type: 'text/csv;charset=utf-8' }),
    );
    const link = document.createElement('a');
    link.href = url;
    link.download = statsCsvFileName(season);
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  };

  return (
    <>
      <section className="card" aria-labelledby="stats-season-heading">
        <h2 id="stats-season-heading">{fill(t('stats.season'), { year: String(season) })}</h2>
        <div className="inline-form">
          <SeasonSelect season={season} seasons={seasons} onChange={setSeason} />
        </div>
        {stats.empty ? (
          <p data-testid="stats-empty">{t('stats.empty')}</p>
        ) : (
          <>
            <p data-testid="stats-overview">{overview(stats, locale)}</p>
            <div className="actions">
              <button type="button" onClick={exportCsv} data-testid="stats-export">
                {t('stats.export')}
              </button>
              <a className="button-link" href={hrefForReview(season)} data-testid="stats-review">
                {t('review.open')}
              </a>
            </div>
          </>
        )}
      </section>
      {!stats.empty && (
        <>
          <YieldSection stats={stats} />
          <GerminationSection stats={stats} />
          <LossSection stats={stats} />
          <PlanSection stats={stats} />
          <TaskSection stats={stats} />
        </>
      )}
    </>
  );
}

export function overview(stats: SeasonStats, locale: Locale): string {
  const t = (key: Parameters<typeof translate>[1]) => translate(locale, key);
  const parts = [fill(t('stats.groups'), { count: String(stats.groups) })];
  const amounts = formatHarvestTotals(stats.harvest, locale);
  if (amounts.length > 0) parts.push(fill(t('stats.harvested'), { amounts: amounts.join(', ') }));
  return parts.join(' · ');
}

const dash = '–';

export function amount(
  sum: HarvestSum | null,
  text: (value: number) => string,
  locale: Locale,
): string {
  if (!sum) return dash;
  const value = text(sum.value);
  return sum.approximate ? fill(translate(locale, 'stock.approximate'), { value }) : value;
}

export function YieldTable({ rows, first }: { rows: YieldRow[]; first: 'plant' | 'area' }) {
  const t = useT();
  const [{ locale }] = useDeviceSettings();
  return (
    <StatsTable
      caption={t(first === 'plant' ? 'stats.yield.byPlant' : 'stats.yield.byArea')}
      columns={[
        t(first === 'plant' ? 'stats.col.plant' : 'stats.col.area'),
        t('stats.col.weight'),
        t('stats.col.pieces'),
        t('stats.col.portions'),
        t('stats.col.harvests'),
      ]}
      rows={rows.map((row) => ({
        key: row.key,
        cells: [
          row.key === noAreaKey ? t('stats.noArea') : row.name,
          amount(row.totals.weight, (value) => formatWeight(value, locale), locale),
          amount(row.totals.piece, (value) => formatNumber(value, locale), locale),
          amount(row.totals.portion, (value) => formatNumber(value, locale), locale),
          String(row.totals.harvests),
        ],
      }))}
      testId={`stats-yield-${first}`}
    />
  );
}

function YieldSection({ stats }: { stats: SeasonStats }) {
  const t = useT();
  const [{ locale }] = useDeviceSettings();
  const weighed = (rows: YieldRow[]) =>
    rows
      .filter((row) => row.totals.weight)
      .map((row) => ({
        key: row.key,
        label: row.key === noAreaKey ? t('stats.noArea') : row.name,
        value: row.totals.weight?.value ?? 0,
        text: amount(row.totals.weight, (value) => formatWeight(value, locale), locale),
      }));
  return (
    <section className="card" aria-labelledby="stats-yield">
      <h2 id="stats-yield">{t('stats.yield.heading')}</h2>
      {stats.harvest.harvests === 0 ? (
        <p className="muted">{t('stats.yield.none')}</p>
      ) : (
        <>
          <Chart title={t('stats.yield.chartPlant')} bars={weighed(stats.yieldByPlant)} />
          <YieldTable rows={stats.yieldByPlant} first="plant" />
          <Chart title={t('stats.yield.chartArea')} bars={weighed(stats.yieldByArea)} />
          <YieldTable rows={stats.yieldByArea} first="area" />
          <p className="muted">{t('stats.yield.note')}</p>
        </>
      )}
    </section>
  );
}

function GerminationSection({ stats }: { stats: SeasonStats }) {
  const t = useT();
  const percent = (value: number | null | undefined) =>
    value === null || value === undefined
      ? dash
      : fill(t('stats.percent'), { value: String(value) });
  const none = stats.germinationByPlant.length === 0 && stats.germinationByLot.length === 0;
  return (
    <section className="card" aria-labelledby="stats-germination">
      <h2 id="stats-germination">{t('stats.germination.heading')}</h2>
      {none ? (
        <p className="muted">{t('stats.germination.none')}</p>
      ) : (
        <>
          {stats.germinationByPlant.length > 0 && (
            <>
              <Chart
                title={t('stats.germination.chart')}
                max={100}
                bars={stats.germinationByPlant.map((row) => ({
                  key: row.key,
                  label: row.name,
                  value: row.rate,
                  text: percent(row.rate),
                }))}
              />
              <StatsTable
                caption={t('stats.germination.byPlant')}
                columns={[
                  t('stats.col.plant'),
                  t('stats.col.sown'),
                  t('stats.col.germinated'),
                  t('stats.col.rate'),
                ]}
                rows={stats.germinationByPlant.map((row) => ({
                  key: row.key,
                  cells: [row.name, String(row.sown), String(row.germinated), percent(row.rate)],
                }))}
                testId="stats-germination-plant"
              />
            </>
          )}
          {stats.germinationByLot.length > 0 && (
            <StatsTable
              caption={t('stats.germination.byLot')}
              columns={[
                t('stats.col.lot'),
                t('stats.col.rateSowing'),
                t('stats.col.rateTest'),
                t('stats.col.rateManufacturer'),
              ]}
              rows={stats.germinationByLot.map((row) => ({
                key: row.lotId,
                cells: [
                  row.name,
                  percent(row.sowing?.rate),
                  percent(row.test?.rate),
                  percent(row.manufacturer),
                ],
              }))}
              testId="stats-germination-lot"
            />
          )}
        </>
      )}
    </section>
  );
}

function LossSection({ stats }: { stats: SeasonStats }) {
  const t = useT();
  return (
    <section className="card" aria-labelledby="stats-losses">
      <h2 id="stats-losses">{t('stats.losses.heading')}</h2>
      {stats.losses.length === 0 ? (
        <p className="muted">{t('stats.losses.none')}</p>
      ) : (
        <StatsTable
          caption={fill(t('stats.losses.total'), { count: String(stats.lostTotal) })}
          columns={[t('stats.col.plant'), t('stats.col.lost'), t('stats.col.events')]}
          rows={stats.losses.map((row) => ({
            key: row.key,
            cells: [row.name, String(row.lost), String(row.events)],
          }))}
          testId="stats-losses"
        />
      )}
    </section>
  );
}

function PlanSection({ stats }: { stats: SeasonStats }) {
  const t = useT();
  const [{ locale }] = useDeviceSettings();
  const { plan } = stats;
  const achieved = (value: number | null, approximate: boolean) =>
    value === null
      ? dash
      : approximate
        ? fill(translate(locale, 'stock.approximate'), { value: String(value) })
        : String(value);
  return (
    <section className="card" aria-labelledby="stats-plan">
      <h2 id="stats-plan">{t('stats.plan.heading')}</h2>
      {plan.rows.length === 0 ? (
        <p className="muted">{t('stats.plan.none')}</p>
      ) : (
        <>
          <p data-testid="stats-plan-summary">
            {fill(t('stats.plan.summary'), {
              achieved: achieved(plan.achieved, plan.approximate),
              target: String(plan.target),
              started: String(plan.started),
              entries: String(plan.rows.length),
              discarded: String(plan.discarded),
            })}
          </p>
          <StatsTable
            caption={t('stats.plan.table')}
            columns={[
              t('stats.col.plant'),
              t('stats.col.target'),
              t('stats.col.achieved'),
              t('stats.col.status'),
            ]}
            rows={plan.rows.map((row) => ({
              key: row.entryId,
              cells: [
                row.name,
                String(row.target),
                achieved(row.achieved, row.approximate),
                t(`stats.plan.status.${row.status}`),
              ],
            }))}
            testId="stats-plan"
          />
        </>
      )}
    </section>
  );
}

function TaskSection({ stats }: { stats: SeasonStats }) {
  const t = useT();
  const { tasks } = stats;
  const items = [
    ['stats.tasks.total', tasks.total],
    ['stats.tasks.done', tasks.done],
    ['stats.tasks.onTime', tasks.onTime],
    ['stats.tasks.skipped', tasks.skipped],
    ['stats.tasks.open', tasks.open],
    ['stats.tasks.overdue', tasks.overdue],
  ] as const;
  return (
    <section className="card" aria-labelledby="stats-tasks">
      <h2 id="stats-tasks">{t('stats.tasks.heading')}</h2>
      {tasks.total === 0 ? (
        <p className="muted">{t('stats.tasks.none')}</p>
      ) : (
        <dl className="stat-tiles" data-testid="stats-tasks">
          {items.map(([key, value]) => (
            <div key={key}>
              <dt>{t(key)}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  );
}

export function StatsTable({
  caption,
  columns,
  rows,
  testId,
}: {
  caption: ReactNode;
  columns: string[];
  rows: { key: string; cells: string[] }[];
  testId: string;
}) {
  const captionId = useId();
  return (
    // Auf schmalen Bildschirmen waagrecht scrollbar: als Bereich benannt und per Tastatur
    // erreichbar (axe „scrollable-region-focusable“, wie die Vorschau der Etiketten).
    <div className="table-scroll" role="region" aria-labelledby={captionId} tabIndex={0}>
      <table className="stats-table" data-testid={testId}>
        <caption id={captionId}>{caption}</caption>
        <thead>
          <tr>
            {columns.map((column, index) => (
              <th key={index} scope="col">
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.key}>
              {row.cells.map((value, index) =>
                index === 0 ? (
                  <th key={index} scope="row">
                    {value}
                  </th>
                ) : (
                  <td key={index}>{value}</td>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export interface Bar {
  key: string;
  label: string;
  value: number;
  text: string;
}

const chart = { width: 320, row: 34, bar: 12, labelGap: 14, valueSpace: 80 };

/**
 * Waagrechte Balken (E6): eine Reihe in --primary, Beschriftung in Textfarbe, Werte am Balken.
 * Für Screenreader verborgen; die Tabelle daneben enthält dieselben Werte.
 */
export function BarChart({ bars, max }: { bars: readonly Bar[]; max?: number }) {
  const top = Math.max(max ?? 0, ...bars.map((bar) => bar.value)) || 1;
  const span = chart.width - chart.valueSpace;
  const height = bars.length * chart.row;
  return (
    <svg
      className="bar-chart"
      viewBox={`0 0 ${chart.width} ${height}`}
      aria-hidden="true"
      focusable="false"
      data-testid="bar-chart"
    >
      {bars.map((bar, index) => {
        const y = index * chart.row;
        const width = Math.max(2, (bar.value / top) * span);
        return (
          <g key={bar.key}>
            <title>{`${bar.label}: ${bar.text}`}</title>
            <text x="0" y={y + 11} className="bar-chart__label">
              {bar.label}
            </text>
            <rect
              x="0"
              y={y + chart.labelGap}
              width={width}
              height={chart.bar}
              rx="4"
              fill="var(--primary)"
            />
            <text x={width + 6} y={y + chart.labelGap + 10} className="bar-chart__value">
              {bar.text}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

export function Chart({ title, bars, max }: { title: string; bars: Bar[]; max?: number }) {
  if (bars.length === 0) return null;
  return (
    <figure className="stats-chart">
      <figcaption>{title}</figcaption>
      <BarChart bars={bars} {...(max === undefined ? {} : { max })} />
    </figure>
  );
}
