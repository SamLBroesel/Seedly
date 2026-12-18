import { useMemo, useState } from 'react';
import { formatHarvestTotals, formatWeight } from '../cultivation/harvest';
import { useCultivation } from '../cultivation/useCultivation';
import { fill } from '../i18n';
import { formatGardenDate } from '../inventory/format';
import { hashParams, hrefFor, hrefForPlanning, hrefForReview } from '../router';
import { useDeviceSettings } from '../settings';
import { highlights, reviewNotes, reviewPhotos, shorten } from '../stats/review';
import type { PlanRow, SeasonStats } from '../stats/season';
import { Heading, useT, type Translate } from '../ui';
import { describeSubject, useJournal } from './JournalPage';
import { PhotoPreview } from './PhotoSection';
import {
  Chart,
  SeasonSelect,
  StatsTable,
  YieldTable,
  amount,
  useSeasonStats,
} from './StatisticsPage';

// Saisonrückblick (0.5 Schritt 4, E4): Zusammenfassung, Ertrag, Bestes und Schwächstes,
// Keimquoten, ausgewählte Fotos und Notizen einer Saison; druckbar auf A4 (Browser-Druck,
// „Als PDF speichern“, wie die Etiketten). Alles wird aus den Daten berechnet.

type Ready = Extract<ReturnType<typeof useCultivation>, { status: 'ready' }>;

export function ReviewPage() {
  const t = useT();
  const state = useCultivation();
  if (state.status !== 'ready') {
    return (
      <section className="card">
        <Heading>{t('review.heading')}</Heading>
        {state.status === 'loading' ? (
          <p role="status">{t('garden.loading')}</p>
        ) : (
          <p role="alert">{t('garden.loadFailed')}</p>
        )}
      </section>
    );
  }
  return <Review state={state} />;
}

function linkedSeason(): number | undefined {
  const value = Number(hashParams().get('saison'));
  return Number.isInteger(value) && value >= 2000 && value <= 2100 ? value : undefined;
}

function Review({ state }: { state: Ready }) {
  const t = useT();
  const [{ locale }] = useDeviceSettings();
  const [initial] = useState(linkedSeason);
  const { season, setSeason, seasons, stats } = useSeasonStats(state, initial);
  const journal = useJournal(state.workspaceId);
  const choose = (next: number) => {
    setSeason(next);
    // Adresse mitführen, damit Neuladen und Teilen dieselbe Saison zeigen.
    history.replaceState(null, '', hrefForReview(next));
  };
  const picks = useMemo(() => highlights(stats), [stats]);
  const material = useMemo(() => {
    if (journal.status !== 'ready' || !journal.value) return null;
    const { entries, photosOf } = journal.value;
    return {
      photos: reviewPhotos(entries, photosOf, season),
      notes: reviewNotes(entries, season),
    };
  }, [journal, season]);

  return (
    <article className="season-review" data-testid="season-review">
      <p className="no-print">
        <a href={hrefFor('statistics')}>{t('review.back')}</a>
      </p>
      <section className="card">
        <Heading>{fill(t('review.title'), { year: String(season) })}</Heading>
        <div className="inline-form no-print">
          <SeasonSelect season={season} seasons={seasons} onChange={choose} />
        </div>
        <div className="actions no-print">
          <button type="button" className="primary" onClick={() => window.print()}>
            {t('labels.print')}
          </button>
          <a className="button-link" href={hrefForPlanning(undefined, season + 1)}>
            {fill(t('review.planNext'), { year: String(season + 1) })}
          </a>
        </div>
        <p className="muted no-print">{t('review.printHint')}</p>
        {stats.empty ? (
          <p data-testid="review-empty">{t('stats.empty')}</p>
        ) : (
          <Summary stats={stats} />
        )}
      </section>
      {!stats.empty && (
        <>
          <section className="card review-section" aria-labelledby="review-yield">
            <h2 id="review-yield">{t('stats.yield.heading')}</h2>
            {stats.harvest.harvests === 0 ? (
              <p className="muted">{t('stats.yield.none')}</p>
            ) : (
              <>
                <Chart
                  title={t('stats.yield.chartPlant')}
                  bars={stats.yieldByPlant
                    .filter((row) => row.totals.weight)
                    .map((row) => ({
                      key: row.key,
                      label: row.name,
                      value: row.totals.weight?.value ?? 0,
                      text: amount(
                        row.totals.weight,
                        (value) => formatWeight(value, locale),
                        locale,
                      ),
                    }))}
                />
                <YieldTable rows={stats.yieldByPlant} first="plant" />
              </>
            )}
          </section>
          <Highlights stats={stats} picks={picks} />
          {stats.germinationByPlant.length > 0 && (
            <section className="card review-section" aria-labelledby="review-germination">
              <h2 id="review-germination">{t('stats.germination.heading')}</h2>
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
                  cells: [
                    row.name,
                    String(row.sown),
                    String(row.germinated),
                    fill(t('stats.percent'), { value: String(row.rate) }),
                  ],
                }))}
                testId="review-germination"
              />
            </section>
          )}
        </>
      )}
      {material && material.photos.length > 0 && (
        <section className="card review-section" aria-labelledby="review-photos">
          <h2 id="review-photos">{t('review.photos')}</h2>
          <ul className="review-photos" data-testid="review-photos">
            {material.photos.map(({ entry, photo }) => (
              <li key={photo.id}>
                <figure>
                  <PhotoPreview attachment={photo} />
                  <figcaption>
                    {formatGardenDate(entry.occurredOn, locale)}
                    {entry.subject && ` · ${describeSubject(state, entry.subject, t).label}`}
                  </figcaption>
                </figure>
              </li>
            ))}
          </ul>
        </section>
      )}
      {material && material.notes.length > 0 && (
        <section className="card review-section" aria-labelledby="review-notes">
          <h2 id="review-notes">{t('review.notes')}</h2>
          <ul className="plain-list review-notes" data-testid="review-notes">
            {material.notes.map((entry) => (
              <li key={entry.id}>
                <p className="muted">
                  {formatGardenDate(entry.occurredOn, locale)}
                  {entry.subject && ` · ${describeSubject(state, entry.subject, t).label}`}
                </p>
                <p>{shorten(entry.text ?? '')}</p>
              </li>
            ))}
          </ul>
        </section>
      )}
    </article>
  );
}

function Summary({ stats }: { stats: SeasonStats }) {
  const t = useT();
  const [{ locale }] = useDeviceSettings();
  const amounts = formatHarvestTotals(stats.harvest, locale);
  const items: [string, string][] = [
    [t('review.summary.groups'), String(stats.groups)],
    [t('review.summary.harvest'), amounts.length > 0 ? amounts.join(', ') : '–'],
    [t('review.summary.harvests'), String(stats.harvest.harvests)],
    [t('review.summary.losses'), String(stats.lostTotal)],
    [
      t('review.summary.plan'),
      stats.plan.rows.length === 0
        ? '–'
        : fill(t('review.summary.planValue'), {
            achieved: String(stats.plan.achieved),
            target: String(stats.plan.target),
          }),
    ],
    [
      t('review.summary.tasks'),
      stats.tasks.total === 0
        ? '–'
        : fill(t('review.summary.tasksValue'), {
            done: String(stats.tasks.done),
            total: String(stats.tasks.total),
          }),
    ],
  ];
  return (
    <dl className="stat-tiles" data-testid="review-summary">
      {items.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function planText(row: PlanRow, t: Translate): string {
  return fill(t('review.planRow'), {
    name: row.name,
    achieved: row.achieved === null ? '–' : String(row.achieved),
    target: String(row.target),
  });
}

function Highlights({
  stats,
  picks,
}: {
  stats: SeasonStats;
  picks: ReturnType<typeof highlights>;
}) {
  const t = useT();
  const [{ locale }] = useDeviceSettings();
  const best: string[] = [];
  for (const row of picks.topYield) {
    best.push(
      fill(t('review.best.yield'), {
        name: row.name,
        amount: formatHarvestTotals(row.totals, locale).join(', '),
      }),
    );
  }
  if (picks.bestGermination) {
    best.push(
      fill(t('review.best.germination'), {
        name: picks.bestGermination.name,
        rate: String(picks.bestGermination.rate),
        sown: String(picks.bestGermination.sown),
      }),
    );
  }
  for (const row of picks.targetsReached) best.push(planText(row, t));
  const weak: string[] = [];
  if (picks.weakGermination) {
    weak.push(
      fill(t('review.weak.germination'), {
        name: picks.weakGermination.name,
        rate: String(picks.weakGermination.rate),
        sown: String(picks.weakGermination.sown),
      }),
    );
  }
  if (picks.mostLosses) {
    weak.push(
      fill(t('review.weak.losses'), {
        name: picks.mostLosses.name,
        count: String(picks.mostLosses.lost),
      }),
    );
  }
  for (const row of picks.targetsMissed) weak.push(planText(row, t));
  for (const row of picks.notStarted) {
    weak.push(fill(t('review.weak.notStarted'), { name: row.name, target: String(row.target) }));
  }
  if (stats.tasks.overdue > 0) {
    weak.push(fill(t('review.weak.overdue'), { count: String(stats.tasks.overdue) }));
  }
  return (
    <section className="card review-section" aria-labelledby="review-highlights">
      <h2 id="review-highlights">{t('review.highlights')}</h2>
      <div className="review-columns">
        <div>
          <h3>{t('review.best')}</h3>
          {best.length === 0 ? (
            <p className="muted">{t('review.nothing')}</p>
          ) : (
            <ul data-testid="review-best">
              {best.map((text) => (
                <li key={text}>{text}</li>
              ))}
            </ul>
          )}
        </div>
        <div>
          <h3>{t('review.weak')}</h3>
          {weak.length === 0 ? (
            <p className="muted">{t('review.nothing')}</p>
          ) : (
            <ul data-testid="review-weak">
              {weak.map((text) => (
                <li key={text}>{text}</li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}
