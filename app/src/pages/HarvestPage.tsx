import { useId, useState } from 'react';
import { useCultivation } from '../cultivation/useCultivation';
import { hashParams, hrefFor, hrefForGroup, hrefForIndividual } from '../router';
import { Heading, useT } from '../ui';
import { AddEvent, HarvestSummary } from './GroupPage';
import { plantLabel } from './IndividualPlants';

// Ernte erfassen (0.5 Schritt 2, Schnellaktion): Anbaugruppe und gegebenenfalls Einzelpflanze
// wählen, dann das Ereignisformular mit vorgewählter Ernte. Von einer Gruppe oder Pflanze aus ist
// die Auswahl vorbelegt.

export function HarvestPage() {
  const t = useT();
  const state = useCultivation();
  const ids = { group: useId(), plant: useId() };
  const [params] = useState(() => hashParams());
  const [groupId, setGroupId] = useState(params.get('gruppe') ?? '');
  const [plantId, setPlantId] = useState(params.get('pflanze') ?? '');

  if (state.status !== 'ready') {
    return (
      <section className="card">
        <Heading>{t('harvest.heading')}</Heading>
        {state.status === 'loading' ? (
          <p role="status">{t('garden.loading')}</p>
        ) : (
          <p role="alert">{t('garden.loadFailed')}</p>
        )}
      </section>
    );
  }

  // Vorbelegte Pflanze ohne Gruppe: die Gruppe der Pflanze.
  const presetPlant = plantId ? state.plantById.get(plantId) : undefined;
  const chosenGroupId = groupId || presetPlant?.plant.groupId || '';
  const entry = chosenGroupId ? state.groupById.get(chosenGroupId) : undefined;
  const usable = entry && entry.group.deletedAt === null && entry.summary.status !== 'closed';
  const groups = state.groups.filter(
    (group) => group.summary.status !== 'closed' || group.group.id === chosenGroupId,
  );
  const living = entry ? entry.plants.filter((view) => view.state.status === 'alive') : [];
  const plant = living.find((view) => view.plant.id === plantId);

  return (
    <>
      <p>
        <a href={hrefFor('garden')}>{t('cultivation.back')}</a>
      </p>
      <section className="card">
        <Heading>{t('harvest.heading')}</Heading>
        <p className="muted">{t('harvest.intro')}</p>
        {groups.length === 0 ? (
          <p>{t('harvest.noGroups')}</p>
        ) : (
          <div className="inline-form">
            <div className="form-field">
              <label htmlFor={ids.group}>{t('harvest.group')}</label>
              <select
                id={ids.group}
                value={chosenGroupId}
                onChange={(event) => {
                  setGroupId(event.target.value);
                  setPlantId('');
                }}
                data-testid="harvest-group"
              >
                <option value="">{t('harvest.chooseGroup')}</option>
                {groups.map((group) => (
                  <option key={group.group.id} value={group.group.id}>
                    {group.name}
                  </option>
                ))}
              </select>
            </div>
            {living.length > 0 && (
              <div className="form-field">
                <label htmlFor={ids.plant}>{t('harvest.plant')}</label>
                <select
                  id={ids.plant}
                  value={plant ? plant.plant.id : ''}
                  onChange={(event) => setPlantId(event.target.value)}
                  data-testid="harvest-plant"
                >
                  <option value="">{t('harvest.wholeGroup')}</option>
                  {living.map((view) => (
                    <option key={view.plant.id} value={view.plant.id}>
                      {plantLabel(t, view.plant)}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
        )}
        {entry && (
          <>
            <HarvestSummary
              events={plant ? plant.events : entry.events}
              testId="harvest-page-total"
            />
            <p>
              <a href={plant ? hrefForIndividual(plant.plant.id) : hrefForGroup(entry.group.id)}>
                {plant ? t('harvest.openPlant') : t('harvest.openGroup')}
              </a>
            </p>
          </>
        )}
      </section>
      {entry && usable && (
        <AddEvent
          key={`${entry.group.id}:${plant?.plant.id ?? ''}`}
          state={state}
          entry={entry}
          plant={plant}
          initialKind="harvest"
        />
      )}
      {entry && !usable && <p className="card">{t('harvest.groupClosed')}</p>}
    </>
  );
}
