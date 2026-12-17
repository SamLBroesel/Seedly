import { useId, useState, type FormEvent } from 'react';
import { deleteEvent } from '../cultivation/actions';
import { sortEvents } from '../cultivation/lifecycle';
import { eventIcons, isGroupEvent, type CultivationEvent } from '../cultivation/model';
import { deletePlant, updatePlant } from '../cultivation/plants';
import { useCultivation, type GroupView, type PlantView } from '../cultivation/useCultivation';
import { getRepository } from '../data/instance';
import { fill } from '../i18n';
import { formatGardenDate } from '../inventory/format';
import { hrefFor, hrefForGroup, hrefForHarvest, hrefForLabels } from '../router';
import { useDeviceSettings } from '../settings';
import { Heading, useT } from '../ui';
import { AddEvent, HarvestSummary, QuickActions, eventDetails } from './GroupPage';
import { JournalSection } from './JournalSection';
import { PlantStatusBadge, plantLabel } from './IndividualPlants';
import { LocationSelect } from './InventoryFields';
import { useAction } from './useAction';

// Seite einer Einzelpflanze (0.4 Schritt 3, E2): Status, Fläche, eigener Verlauf (eigene
// Ereignisse und die der ganzen Gruppe), Ereignis nur für diese Pflanze, bearbeiten, löschen.

type Ready = Extract<ReturnType<typeof useCultivation>, { status: 'ready' }>;

export function IndividualPlantPage({ plantId }: { plantId: string }) {
  const t = useT();
  const state = useCultivation();
  const plant = state.status === 'ready' ? state.plantById.get(plantId) : undefined;
  const group =
    plant && state.status === 'ready' ? state.groupById.get(plant.plant.groupId) : undefined;
  return (
    <>
      <p>
        {group ? (
          <a href={hrefForGroup(group.group.id)}>{t('individual.back')}</a>
        ) : (
          <a href={hrefFor('garden')}>{t('cultivation.back')}</a>
        )}
      </p>
      {state.status === 'loading' && (
        <section className="card">
          <Heading>{t('individual.heading')}</Heading>
          <p role="status">{t('garden.loading')}</p>
        </section>
      )}
      {state.status === 'error' && (
        <section className="card">
          <Heading>{t('individual.heading')}</Heading>
          <p role="alert">{t('garden.loadFailed')}</p>
        </section>
      )}
      {state.status === 'ready' && (!plant || !group) && (
        <section className="card">
          <Heading>{t('individual.notFound')}</Heading>
        </section>
      )}
      {state.status === 'ready' && plant && group && (
        <PlantDetail state={state} plant={plant} group={group} />
      )}
    </>
  );
}

function PlantDetail({
  state,
  plant,
  group,
}: {
  state: Ready;
  plant: PlantView;
  group: GroupView;
}) {
  const t = useT();
  const deleted = plant.plant.deletedAt !== null || group.group.deletedAt !== null;
  const label = plantLabel(t, plant.plant);
  const alive = plant.state.status === 'alive';
  return (
    <>
      <section className="card">
        <Heading>{`${group.name} · ${label}`}</Heading>
        {deleted && <p className="badge badge--warning">{t('individual.deleted')}</p>}
        <p data-testid="plant-facts">
          {alive ? (
            <span className="badge">{t('individual.status.alive')}</span>
          ) : (
            <PlantStatusBadge view={plant} />
          )}
          {plant.area && <span className="muted"> · {plant.area.path.join(' / ')}</span>}
        </p>
        <p>
          {t('individual.group')} <a href={hrefForGroup(group.group.id)}>{group.name}</a>
        </p>
        <HarvestSummary events={plant.events} testId="plant-harvest" />
        {plant.plant.note && <p className="muted">{plant.plant.note}</p>}
        {!deleted && (
          <p>
            <a href={hrefForLabels([plant.plant.id])}>{t('labels.action')}</a>
          </p>
        )}
        {!deleted && alive && (
          <QuickActions
            harvest={hrefForHarvest({ plantId: plant.plant.id })}
            subject={`plant:${plant.plant.id}`}
          />
        )}
      </section>
      <PlantTimeline state={state} plant={plant} group={group} readOnly={deleted} />
      <JournalSection subject={{ kind: 'plant', id: plant.plant.id }} readOnly={deleted} />
      {!deleted && alive && group.summary.status !== 'closed' && (
        <AddEvent state={state} entry={group} plant={plant} />
      )}
      {!deleted && <EditPlant state={state} plant={plant} label={`${group.name} · ${label}`} />}
    </>
  );
}

/** Eigene Ereignisse der Pflanze und Ereignisse ihrer jetzigen Gruppe, chronologisch. */
function PlantTimeline({
  state,
  plant,
  group,
  readOnly,
}: {
  state: Ready;
  plant: PlantView;
  group: GroupView;
  readOnly: boolean;
}) {
  const t = useT();
  const [{ locale }] = useDeviceSettings();
  const action = useAction();
  const [confirm, setConfirm] = useState<string | null>(null);
  const events: CultivationEvent[] = sortEvents([
    ...plant.events,
    ...group.events.filter((event) => isGroupEvent(event) && event.kind !== 'split'),
  ]);
  return (
    <section className="card" aria-labelledby="plant-timeline">
      <h2 id="plant-timeline">{t('cultivation.timeline')}</h2>
      {events.length === 0 ? (
        <p>{t('cultivation.timeline.empty')}</p>
      ) : (
        <ol className="plain-list" data-testid="plant-events">
          {events.map((event) => {
            const icon = eventIcons[event.kind];
            const kindLabel = t(`event.${event.kind}`);
            const date = formatGardenDate(event.occurredOn, locale);
            const own = !isGroupEvent(event);
            // Bei eigenen Ereignissen nennt die Zeile die übrigen Pflanzen nicht noch einmal.
            const details = eventDetails(
              own ? { ...event, plantIds: null } : event,
              state,
              t,
              locale,
            );
            return (
              <li key={event.id} className="stack" data-testid="plant-event">
                <span className="row">
                  <span>
                    {icon && (
                      <img
                        className="event-icon"
                        src={`branding/icons/${icon}.svg`}
                        alt=""
                        width="24"
                        height="24"
                      />
                    )}
                    <span className="muted">{date}</span> <strong>{kindLabel}</strong>
                    {details.map((detail) => (
                      <span key={detail}> · {detail}</span>
                    ))}
                    {!own && <span className="muted"> · {t('individual.groupEvent')}</span>}
                    {event.note && <span className="muted"> – {event.note}</span>}
                  </span>
                  {!readOnly && own && event.kind !== 'split' && confirm !== event.id && (
                    <button
                      type="button"
                      aria-label={fill(t('cultivation.event.deleteNamed'), {
                        label: kindLabel,
                        date,
                      })}
                      onClick={() => setConfirm(event.id)}
                    >
                      {t('locations.delete')}
                    </button>
                  )}
                </span>
                {confirm === event.id && (
                  <div className="confirm" role="group" aria-label={t('locations.delete')}>
                    <p>{t('cultivation.event.deleteConfirm')}</p>
                    <div className="actions">
                      <button
                        type="button"
                        className="danger"
                        disabled={action.busy}
                        onClick={() =>
                          void action
                            .run(async () => {
                              await deleteEvent(getRepository(), state.workspaceId, event.id);
                              return fill(t('cultivation.event.deleted'), { label: kindLabel });
                            })
                            .then(() => setConfirm(null))
                        }
                      >
                        {t('cultivation.event.deleteYes')}
                      </button>
                      <button type="button" onClick={() => setConfirm(null)}>
                        {t('plant.cancel')}
                      </button>
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      )}
      {action.view('plant-events')}
    </section>
  );
}

function EditPlant({ state, plant, label }: { state: Ready; plant: PlantView; label: string }) {
  const t = useT();
  const ids = { name: useId(), note: useId() };
  const [mode, setMode] = useState<'view' | 'edit' | 'delete'>('view');
  const [name, setName] = useState(plant.plant.name ?? '');
  const [areaId, setAreaId] = useState(plant.plant.areaId);
  const [note, setNote] = useState(plant.plant.note ?? '');
  const { busy, run, view } = useAction();
  const save = async (event: FormEvent) => {
    event.preventDefault();
    const ok = await run(async () => {
      await updatePlant(getRepository(), state.workspaceId, plant.plant.id, {
        name: name.trim() || null,
        areaId,
        note: note.trim() || null,
      });
      return t('cultivation.saved');
    });
    if (ok) setMode('view');
  };
  return (
    <section className="card" aria-labelledby="plant-edit">
      <h2 id="plant-edit">{t('individual.edit.heading')}</h2>
      {mode === 'view' && (
        <div className="actions">
          <button type="button" onClick={() => setMode('edit')}>
            {t('cultivation.edit')}
          </button>
          <button type="button" onClick={() => setMode('delete')}>
            {t('individual.delete')}
          </button>
        </div>
      )}
      {mode === 'edit' && (
        <form className="stack" onSubmit={(event) => void save(event)} data-testid="plant-edit">
          <div className="inline-form">
            <div className="form-field">
              <label htmlFor={ids.name}>{t('individual.name')}</label>
              <input
                id={ids.name}
                value={name}
                onChange={(event) => setName(event.target.value)}
                maxLength={200}
                autoComplete="off"
              />
            </div>
            <LocationSelect
              tree={state.tree}
              value={areaId}
              onChange={setAreaId}
              label={t('individual.area')}
              noneLabel={t('individual.areaGroup')}
            />
          </div>
          <div className="form-field">
            <label htmlFor={ids.note}>{t('garden.note')}</label>
            <input
              id={ids.note}
              value={note}
              onChange={(event) => setNote(event.target.value)}
              maxLength={2000}
              autoComplete="off"
            />
          </div>
          <div className="actions">
            <button type="submit" className="primary" disabled={busy}>
              {t('locations.save')}
            </button>
            <button type="button" onClick={() => setMode('view')}>
              {t('plant.cancel')}
            </button>
          </div>
        </form>
      )}
      {mode === 'delete' && (
        <div className="confirm" role="group" aria-label={t('individual.delete')}>
          <p>{fill(t('individual.deleteConfirm'), { name: label })}</p>
          <div className="actions">
            <button
              type="button"
              className="danger"
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  await deletePlant(getRepository(), state.workspaceId, plant.plant.id);
                  return fill(t('individual.deletedNamed'), { name: label });
                }).then((ok) => ok && setMode('view'))
              }
            >
              {t('individual.deleteYes')}
            </button>
            <button type="button" onClick={() => setMode('view')}>
              {t('plant.cancel')}
            </button>
          </div>
        </div>
      )}
      {view('plant-edit')}
    </section>
  );
}
