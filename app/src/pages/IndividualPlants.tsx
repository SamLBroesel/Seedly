import { useId, useState, type FormEvent } from 'react';
import { maxPlantsPerGroup, type IndividualPlant } from '../cultivation/model';
import { addPlants } from '../cultivation/plants';
import type { GroupView, PlantView, useCultivation } from '../cultivation/useCultivation';
import { getRepository } from '../data/instance';
import { fill } from '../i18n';
import { formatGardenDate, parseAmount } from '../inventory/format';
import { hrefForIndividual } from '../router';
import { useDeviceSettings } from '../settings';
import { useT } from '../ui';
import { useAction } from './useAction';

// Einzelpflanzen an der Anbaugruppe (0.4 Schritt 3, E2): einzeln führen, Liste, Auswahl für
// Ereignisse und Aufteilen.

type Ready = Extract<ReturnType<typeof useCultivation>, { status: 'ready' }>;

/** „Nr. 3“ bzw. „Nr. 3 – Ochsenherz“. */
export function plantLabel(
  t: ReturnType<typeof useT>,
  plant: Pick<IndividualPlant, 'number' | 'name'>,
): string {
  return plant.name
    ? fill(t('individual.named'), { number: plant.number, name: plant.name })
    : fill(t('individual.number'), { number: plant.number });
}

/** Status einer Pflanze als Kennzeichen (nichts, solange sie lebt). */
export function PlantStatusBadge({ view }: { view: PlantView }) {
  const t = useT();
  const [{ locale }] = useDeviceSettings();
  if (view.state.status === 'alive') return null;
  return (
    <span className={`badge ${view.state.status === 'lost' ? 'badge--warning' : 'status-closed'}`}>
      {t(`individual.status.${view.state.status}`)}
      {view.state.since &&
        ` ${fill(t('individual.since'), { date: formatGardenDate(view.state.since, locale) })}`}
    </span>
  );
}

/** Auswahl lebender Pflanzen (Kontrollkästchen in einer Gruppe mit Beschriftung). */
export function PlantChecklist({
  plants,
  selected,
  onChange,
  legend,
}: {
  plants: readonly PlantView[];
  selected: ReadonlySet<string>;
  onChange: (next: Set<string>) => void;
  legend: string;
}) {
  const t = useT();
  const toggle = (id: string, checked: boolean) => {
    const next = new Set(selected);
    if (checked) next.add(id);
    else next.delete(id);
    onChange(next);
  };
  return (
    <fieldset className="field-group" data-testid="plant-checklist">
      <legend>{legend}</legend>
      <div className="check-grid">
        {plants.map((view) => (
          <label key={view.plant.id}>
            <input
              type="checkbox"
              checked={selected.has(view.plant.id)}
              onChange={(event) => toggle(view.plant.id, event.target.checked)}
            />
            <span>{plantLabel(t, view.plant)}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** Karte „Einzelpflanzen“ auf der Seite einer Anbaugruppe. */
export function IndividualPlants({
  state,
  entry,
  readOnly,
}: {
  state: Ready;
  entry: GroupView;
  readOnly: boolean;
}) {
  const t = useT();
  const countId = useId();
  const tracked = entry.plants.length > 0;
  const room = maxPlantsPerGroup - entry.plants.length;
  const suggested = tracked ? 1 : Math.min(Math.max(entry.summary.count ?? 1, 1), room);
  const [count, setCount] = useState(String(suggested));
  const { busy, run, view, fail } = useAction();
  if (readOnly && !tracked) return null;
  const counts = entry.summary.plants;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const parsed = parseAmount(count);
    if (parsed === null || !Number.isInteger(parsed) || parsed < 1 || parsed > room) {
      return fail('individual.error.count');
    }
    const ok = await run(async () => {
      const created = await addPlants(getRepository(), state.workspaceId, entry.group.id, parsed);
      return fill(t('individual.added'), { count: created.length });
    });
    if (ok) setCount('1');
  };

  return (
    <section className="card" aria-labelledby="group-plants">
      <h2 id="group-plants">{t('individual.heading')}</h2>
      {!tracked && <p className="muted">{t('individual.intro')}</p>}
      {tracked && counts && (
        <p data-testid="plant-summary">
          {fill(t('individual.summary'), {
            alive: counts.alive,
            lost: counts.lost,
            closed: counts.closed,
          })}
        </p>
      )}
      {tracked && (
        <ul className="plain-list" data-testid="plants">
          {entry.plants.map((plant) => {
            const label = plantLabel(t, plant.plant);
            return (
              <li key={plant.plant.id} className="row" data-testid="plant">
                <span>
                  <a
                    href={hrefForIndividual(plant.plant.id)}
                    aria-label={fill(t('individual.open'), { label })}
                  >
                    {label}
                  </a>{' '}
                  <PlantStatusBadge view={plant} />
                  {plant.plant.areaId && plant.area && (
                    <span className="muted"> · {plant.area.path.join(' / ')}</span>
                  )}
                </span>
              </li>
            );
          })}
        </ul>
      )}
      {!readOnly && room > 0 && (
        <form
          className="inline-form"
          onSubmit={(event) => void submit(event)}
          data-testid="plants-add"
        >
          <div className="form-field">
            <label htmlFor={countId}>{tracked ? t('individual.add') : t('individual.count')}</label>
            <input
              id={countId}
              inputMode="numeric"
              value={count}
              onChange={(event) => setCount(event.target.value)}
              size={4}
            />
          </div>
          <button type="submit" disabled={busy}>
            {tracked ? t('individual.addSubmit') : t('individual.track')}
          </button>
        </form>
      )}
      {view('plants-add')}
    </section>
  );
}
