import { useMemo } from 'react';
import { useCultivation } from '../cultivation/useCultivation';
import { fill } from '../i18n';
import { gardenDate } from '../inventory/actions';
import { hrefFor } from '../router';
import { agendaOf, plantsInStock, recommendationsFor } from '../tasks/calendar';
import { useT } from '../ui';
import { TaskItem } from './TaskItem';

/** Höchstens so viele Aufgaben in der Übersicht; der Rest im Kalender. */
const shown = 5;

/** Übersicht „Heute“ (0.3 Schritt 3): Überfälliges und Fälliges, Empfehlungen des Monats (C3). */
export function TodayOverview() {
  const t = useT();
  const state = useCultivation();
  const ready = state.status === 'ready' ? state : null;
  const stocked = useMemo(
    () =>
      plantsInStock(
        (ready?.inventory.lots ?? []).map((entry) => ({
          plantRef: entry.lot.plantRef,
          quantity: entry.stock.quantity,
          deleted: entry.lot.deletedAt !== null,
        })),
      ),
    [ready?.inventory.lots],
  );
  if (!ready) return null;
  const today = gardenDate();
  const agenda = agendaOf(
    ready.tasks
      .filter((view) => view.open)
      .map((view) => ({ ...view, id: view.task.id, due: view.task.due, latest: view.task.latest })),
    today,
    today,
  );
  const due = [...agenda.overdue, ...agenda.today];
  const recommendations = recommendationsFor(
    Number(today.slice(5, 7)),
    ready.inventory.library,
    stocked,
    false,
  );
  return (
    <section className="card" aria-labelledby="home-today">
      <h2 id="home-today">{t('home.today.heading')}</h2>
      {due.length === 0 ? (
        <p data-testid="home-today-summary">{t('home.today.none')}</p>
      ) : (
        <>
          <p data-testid="home-today-summary">
            {fill(t('home.today.summary'), {
              overdue: agenda.overdue.length,
              today: agenda.today.length,
            })}
          </p>
          <ul className="plain-list" data-testid="home-today">
            {due.slice(0, shown).map((view) => (
              <TaskItem
                key={view.task.id}
                view={view}
                workspaceId={ready.workspaceId}
                library={ready.inventory.library}
                disabledSequences={ready.disabledSequences}
              />
            ))}
          </ul>
        </>
      )}
      {recommendations.length > 0 && (
        <p data-testid="home-recommendations">
          {fill(t('home.today.recommendations'), {
            names: recommendations
              .slice(0, 4)
              .map((entry) => entry.plant.values.name)
              .join(', '),
            count: recommendations.length,
          })}
        </p>
      )}
      <p>
        <a href={hrefFor('calendar')}>{t('home.today.calendarLink')}</a>
      </p>
    </section>
  );
}
