import { useId, useMemo, useState, type FormEvent } from 'react';
import { useCultivation } from '../cultivation/useCultivation';
import { getRepository } from '../data/instance';
import { fill } from '../i18n';
import { addShoppingItem, gardenDate } from '../inventory/actions';
import { formatGardenDate } from '../inventory/format';
import type { ResolvedLibrary } from '../library/resolve';
import {
  copyPlanToSeason,
  createPlanEntry,
  deletePlanEntry,
  setPlanDiscarded,
  updatePlanEntry,
  type PlanInput,
} from '../planning/actions';
import { planMethods, type PlanEntry, type PlanMethod } from '../planning/model';
import { needOf, seasonNeeds, type Need } from '../planning/need';
import { hashParams, hrefForGroup } from '../router';
import { useDeviceSettings } from '../settings';
import { Heading, useT, type Translate } from '../ui';
import { LotSelect } from './CultivationPage';
import { GardenTabs } from './GardenTabs';
import { LocationSelect, PlantSelect } from './InventoryFields';
import { useAction } from './useAction';

// Anbauplanung (0.4 Schritt 2, E1/E6/E7): Saisonplan, Bedarf gegen Bestand, Einkaufsliste,
// Übernahme ins nächste Jahr. Die Aussaat selbst erledigt man über die Aufgabe des Eintrags.

type Ready = Extract<ReturnType<typeof useCultivation>, { status: 'ready' }>;

export function PlanningPage() {
  const t = useT();
  const state = useCultivation();
  return (
    <>
      <GardenTabs current="planning" />
      <section className="card">
        <Heading>{t('plan.heading')}</Heading>
        <p className="muted">{t('plan.intro')}</p>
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
      {state.status === 'ready' && <Planning state={state} />}
    </>
  );
}

export function plantLabel(library: ResolvedLibrary, entry: Pick<PlanEntry, 'plantRef' | 'label'>) {
  const name = library.byRef.get(entry.plantRef)?.values.name ?? '?';
  return entry.label ? `${name} – ${entry.label}` : name;
}

function Planning({ state }: { state: Ready }) {
  const t = useT();
  const [season, setSeason] = useState(() => {
    // Saison aus dem Link (Rückblick: „Nächste Saison planen“), sonst die aktuelle.
    const linked = Number(hashParams().get('saison'));
    return Number.isInteger(linked) && linked >= 2000 && linked <= 2100
      ? linked
      : Number(gardenDate().slice(0, 4));
  });
  const preset = useMemo(() => {
    const ref = hashParams().get('pflanze');
    return ref && state.inventory.library.byRef.has(ref) ? ref : null;
  }, [state.inventory.library]);
  const [editing, setEditing] = useState<PlanEntry | 'new' | null>(preset ? 'new' : null);
  const entries = state.plans
    .filter((entry) => entry.season === season)
    .sort(
      (a, b) =>
        a.plannedOn.localeCompare(b.plannedOn) ||
        plantLabel(state.inventory.library, a).localeCompare(
          plantLabel(state.inventory.library, b),
        ) ||
        a.id.localeCompare(b.id),
    );
  return (
    <>
      <section className="card" aria-labelledby="plan-season">
        <h2 id="plan-season" aria-live="polite">
          {fill(t('plan.season'), { year: String(season) })}
        </h2>
        <div className="actions">
          <button type="button" onClick={() => setSeason(season - 1)}>
            {fill(t('plan.seasonPrevious'), { year: String(season - 1) })}
          </button>
          <button type="button" onClick={() => setSeason(season + 1)}>
            {fill(t('plan.seasonNext'), { year: String(season + 1) })}
          </button>
        </div>
      </section>
      <Needs state={state} entries={entries} />
      <section className="card" aria-labelledby="plan-entries">
        <h2 id="plan-entries">{t('plan.entries')}</h2>
        {entries.length === 0 && <p className="muted">{t('plan.none')}</p>}
        <ul className="plain-list" data-testid="plan-entries">
          {entries.map((entry) => (
            <EntryItem
              key={entry.id}
              entry={entry}
              state={state}
              onEdit={() => setEditing(entry)}
            />
          ))}
        </ul>
        {editing === null && (
          <div className="actions">
            <button type="button" onClick={() => setEditing('new')}>
              {t('plan.new')}
            </button>
          </div>
        )}
      </section>
      {editing !== null && (
        <EntryForm
          key={editing === 'new' ? 'new' : editing.id}
          entry={editing === 'new' ? null : editing}
          season={season}
          presetPlant={editing === 'new' ? preset : null}
          state={state}
          onDone={() => setEditing(null)}
        />
      )}
      <CopySeason state={state} season={season} count={entries.length} />
    </>
  );
}

/** Bedarf und Bestand je Pflanze (E6), mit „Fehlendes auf die Einkaufsliste“. */
function Needs({ state, entries }: { state: Ready; entries: PlanEntry[] }) {
  const t = useT();
  const action = useAction();
  const library = state.inventory.library;
  const needs = seasonNeeds(entries, state.lotInfos);
  if (needs.length === 0) return null;
  return (
    <section className="card" aria-labelledby="plan-needs">
      <h2 id="plan-needs">{t('plan.needs')}</h2>
      <ul className="plain-list" data-testid="plan-needs">
        {needs.map((need) => {
          const name = library.byRef.get(need.plantRef)?.values.name ?? '?';
          return (
            <li key={need.plantRef} className="row">
              <span>
                <strong>{name}</strong>{' '}
                <span className="muted">
                  {fill(t('plan.needs.line'), {
                    needed: String(need.needed),
                    stock: `${need.stock.approximate ? t('plan.approx') : ''}${need.stock.pieces}`,
                  })}
                  {need.stock.uncounted > 0 &&
                    ` · ${fill(t('plan.needs.uncounted'), { count: String(need.stock.uncounted) })}`}
                </span>{' '}
                {need.missing > 0 ? (
                  <span className="badge badge--warning">
                    {fill(t('plan.need.missing'), { count: String(need.missing) })}
                  </span>
                ) : (
                  <span className="badge">{t('plan.needs.covered')}</span>
                )}
              </span>
              {need.missing > 0 && (
                <button
                  type="button"
                  disabled={action.busy}
                  aria-label={fill(t('plan.needs.shopNamed'), { name })}
                  onClick={() =>
                    void action.run(async () => {
                      await addShoppingItem(getRepository(), state.workspaceId, {
                        title: name,
                        plantRef: need.plantRef,
                        quantity: fill(t('plan.needs.quantity'), { count: String(need.missing) }),
                        note: null,
                      });
                      return fill(t('plan.needs.shopped'), { name });
                    })
                  }
                >
                  {t('plan.needs.shop')}
                </button>
              )}
            </li>
          );
        })}
      </ul>
      {action.view('plan-needs')}
    </section>
  );
}

function needText(need: Need, t: Translate): string {
  const head = fill(t(need.unit === 'seed' ? 'plan.need.seeds' : 'plan.need.plants'), {
    count: String(need.needed),
  });
  const parts = [
    need.unit === 'seed'
      ? fill(
          t(`plan.need.rate.${need.rateSource as 'test' | 'sowing' | 'manufacturer' | 'default'}`),
          {
            percent: String(need.ratePercent),
          },
        )
      : null,
    fill(t('plan.need.establishment'), { percent: String(need.establishmentPercent) }),
    fill(t('plan.need.reserve'), { percent: String(need.reservePercent) }),
  ].filter(Boolean);
  return `${head} (${parts.join(', ')})`;
}

function EntryItem(props: { entry: PlanEntry; state: Ready; onEdit: () => void }) {
  const { entry, state, onEdit } = props;
  const t = useT();
  const [{ locale }] = useDeviceSettings();
  const action = useAction();
  const [confirm, setConfirm] = useState(false);
  const library = state.inventory.library;
  const name = plantLabel(library, entry);
  const need = needOf(entry, state.lotInfos);
  const area = entry.areaId ? state.tree.byId.get(entry.areaId) : undefined;
  const group = entry.groupId ? state.groupById.get(entry.groupId) : undefined;
  return (
    <li className="stack" data-testid="plan-entry">
      <span>
        <strong>{name}</strong> <span className="badge">{t(`plan.status.${entry.status}`)}</span>
      </span>
      <span className="muted">
        {fill(t('plan.entry.line'), {
          method: t(`plan.method.${entry.method}`),
          date: formatGardenDate(entry.plannedOn, locale),
          count: String(entry.targetCount),
        })}
        {area && ` · ${area.path.join(' / ')}`}
      </span>
      {entry.status === 'planned' && (
        <span className="muted" data-testid="plan-entry-need">
          {needText(need, t)}
          {need.missing > 0 &&
            ` · ${fill(t('plan.need.missing'), { count: String(need.missing) })}`}
        </span>
      )}
      {group && (
        <span>
          <a href={hrefForGroup(group.group.id)}>{group.name}</a>
        </span>
      )}
      {!confirm && entry.status !== 'started' && (
        <div className="actions">
          {entry.status === 'planned' && (
            <button type="button" onClick={onEdit} aria-label={fill(t('plan.editNamed'), { name })}>
              {t('plan.edit')}
            </button>
          )}
          <button
            type="button"
            disabled={action.busy}
            aria-label={fill(
              t(entry.status === 'planned' ? 'plan.discardNamed' : 'plan.restoreNamed'),
              { name },
            )}
            onClick={() =>
              void action.run(async () => {
                await setPlanDiscarded(
                  getRepository(),
                  state.workspaceId,
                  entry.id,
                  entry.status === 'planned',
                );
                return fill(t(entry.status === 'planned' ? 'plan.discarded' : 'plan.restored'), {
                  name,
                });
              })
            }
          >
            {t(entry.status === 'planned' ? 'plan.discard' : 'plan.restore')}
          </button>
          <button
            type="button"
            aria-label={fill(t('plan.deleteNamed'), { name })}
            onClick={() => setConfirm(true)}
          >
            {t('locations.delete')}
          </button>
        </div>
      )}
      {confirm && (
        <div className="confirm" role="group" aria-label={t('locations.delete')}>
          <p>{t('plan.deleteConfirm')}</p>
          <div className="actions">
            <button
              type="button"
              className="danger"
              disabled={action.busy}
              onClick={() =>
                void action
                  .run(async () => {
                    await deletePlanEntry(getRepository(), state.workspaceId, entry.id);
                    return fill(t('plan.deleted'), { name });
                  })
                  .then(() => setConfirm(false))
              }
            >
              {t('plan.deleteYes')}
            </button>
            <button type="button" onClick={() => setConfirm(false)}>
              {t('plant.cancel')}
            </button>
          </div>
        </div>
      )}
      {action.view('plan-entry')}
    </li>
  );
}

/** Vorschlag für den Termin: erster Monat der passenden Monatsangabe in der Saison, sonst heute. */
function suggestedDate(
  library: ResolvedLibrary,
  plantRef: string | null,
  method: PlanMethod,
  season: number,
): string {
  const values = plantRef ? library.byRef.get(plantRef)?.values : undefined;
  const months =
    method === 'sow-indoor'
      ? values?.sowIndoors
      : method === 'sow-direct'
        ? values?.sowOutdoors
        : values?.plantOut;
  const today = gardenDate();
  if (months && months.length > 0) {
    const month = months[0] as number;
    const date = `${season}-${String(month).padStart(2, '0')}-01`;
    return date < today && season === Number(today.slice(0, 4)) ? today : date;
  }
  return season === Number(today.slice(0, 4)) ? today : `${season}-03-01`;
}

const wholeNumber = (text: string, min: number, max: number): number | null => {
  if (!/^\d+$/.test(text.trim())) return null;
  const value = Number(text.trim());
  return value >= min && value <= max ? value : null;
};

function EntryForm(props: {
  entry: PlanEntry | null;
  season: number;
  presetPlant: string | null;
  state: Ready;
  onDone: () => void;
}) {
  const { entry, season, presetPlant, state, onDone } = props;
  const t = useT();
  const id = useId();
  const library = state.inventory.library;
  const [plantRef, setPlantRef] = useState<string | null>(entry?.plantRef ?? presetPlant);
  const [label, setLabel] = useState(entry?.label ?? '');
  const [method, setMethod] = useState<PlanMethod>(entry?.method ?? 'sow-indoor');
  const [target, setTarget] = useState(String(entry?.targetCount ?? 10));
  const [date, setDate] = useState(
    entry?.plannedOn ?? suggestedDate(library, presetPlant, 'sow-indoor', season),
  );
  const [dateTouched, setDateTouched] = useState(entry !== null);
  const [areaId, setAreaId] = useState<string | null>(entry?.areaId ?? null);
  const [lotId, setLotId] = useState<string | null>(entry?.lotId ?? null);
  const [establishment, setEstablishment] = useState(
    entry?.establishmentPercent == null ? '' : String(entry.establishmentPercent),
  );
  const [reserve, setReserve] = useState(
    entry?.reservePercent == null ? '' : String(entry.reservePercent),
  );
  const [note, setNote] = useState(entry?.note ?? '');
  const action = useAction();
  const lots = state.inventory.lots.filter((view) => plantRef && view.lot.plantRef === plantRef);

  // Ohne eigenen Termin folgt der Vorschlag der Pflanze und dem Verfahren.
  const changePlant = (ref: string | null) => {
    setPlantRef(ref);
    setLotId(null);
    if (!dateTouched) setDate(suggestedDate(library, ref, method, season));
  };
  const changeMethod = (value: PlanMethod) => {
    setMethod(value);
    if (!dateTouched) setDate(suggestedDate(library, plantRef, value, season));
  };

  const targetCount = wholeNumber(target, 1, 100_000);
  const establishmentPercent =
    establishment.trim() === '' ? null : wholeNumber(establishment, 1, 100);
  const reservePercent = reserve.trim() === '' ? null : wholeNumber(reserve, 0, 300);
  const preview =
    plantRef && targetCount !== null
      ? needOf(
          {
            plantRef,
            targetCount,
            method,
            lotId,
            establishmentPercent,
            reservePercent,
          },
          state.lotInfos,
        )
      : null;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!plantRef) return action.fail('plan.error.plant');
    if (targetCount === null) return action.fail('plan.error.target');
    if (!date || date.slice(0, 4) !== String(season)) return action.fail('plan.error.date');
    if (establishment.trim() !== '' && establishmentPercent === null) {
      return action.fail('plan.error.percent');
    }
    if (reserve.trim() !== '' && reservePercent === null) return action.fail('plan.error.percent');
    const input: PlanInput = {
      season,
      plantRef,
      label,
      targetCount,
      method,
      plannedOn: date,
      areaId,
      lotId,
      establishmentPercent,
      reservePercent,
      note,
    };
    const name = plantLabel(library, { plantRef, label: label.trim() || null });
    const ok = await action.run(async () => {
      if (entry) {
        await updatePlanEntry(getRepository(), state.workspaceId, entry.id, input);
        return fill(t('plan.saved'), { name });
      }
      await createPlanEntry(getRepository(), state.workspaceId, input, name);
      return fill(t('plan.created'), { name });
    });
    if (ok) onDone();
  };

  return (
    <section className="card" aria-labelledby={`${id}-heading`}>
      <h2 id={`${id}-heading`}>{t(entry ? 'plan.form.edit' : 'plan.form.new')}</h2>
      <form className="stack" onSubmit={(event) => void submit(event)} data-testid="plan-form">
        <div className="inline-form">
          <PlantSelect library={library} value={plantRef} onChange={changePlant} />
          <div className="form-field">
            <label htmlFor={`${id}-label`}>{t('cultivation.label')}</label>
            <input
              id={`${id}-label`}
              value={label}
              maxLength={200}
              autoComplete="off"
              onChange={(event) => setLabel(event.target.value)}
            />
          </div>
        </div>
        <div className="inline-form">
          <div className="form-field">
            <label htmlFor={`${id}-method`}>{t('plan.field.method')}</label>
            <select
              id={`${id}-method`}
              value={method}
              onChange={(event) => changeMethod(event.target.value as PlanMethod)}
            >
              {planMethods.map((value) => (
                <option key={value} value={value}>
                  {t(`plan.method.${value}`)}
                </option>
              ))}
            </select>
          </div>
          <div className="form-field">
            <label htmlFor={`${id}-target`}>{t('plan.field.target')}</label>
            <input
              id={`${id}-target`}
              inputMode="numeric"
              value={target}
              onChange={(event) => setTarget(event.target.value)}
            />
          </div>
          <div className="form-field">
            <label htmlFor={`${id}-date`}>{t('plan.field.date')}</label>
            <input
              id={`${id}-date`}
              type="date"
              value={date}
              onChange={(event) => {
                setDate(event.target.value);
                setDateTouched(true);
              }}
            />
          </div>
        </div>
        <div className="inline-form">
          <LocationSelect
            tree={state.tree}
            value={areaId}
            onChange={setAreaId}
            label={t('cultivation.area')}
            noneLabel={t('cultivation.areaNone')}
          />
          <LotSelect lots={lots} value={lotId} onChange={setLotId} label={t('cultivation.lot')} />
        </div>
        <div className="inline-form">
          <div className="form-field">
            <label htmlFor={`${id}-establishment`}>{t('plan.field.establishment')}</label>
            <input
              id={`${id}-establishment`}
              inputMode="numeric"
              placeholder={preview ? String(preview.establishmentPercent) : ''}
              value={establishment}
              onChange={(event) => setEstablishment(event.target.value)}
            />
          </div>
          <div className="form-field">
            <label htmlFor={`${id}-reserve`}>{t('plan.field.reserve')}</label>
            <input
              id={`${id}-reserve`}
              inputMode="numeric"
              placeholder={preview ? String(preview.reservePercent) : ''}
              value={reserve}
              onChange={(event) => setReserve(event.target.value)}
            />
          </div>
        </div>
        <div className="form-field">
          <label htmlFor={`${id}-note`}>{t('lot.field.note')}</label>
          <textarea
            id={`${id}-note`}
            rows={2}
            maxLength={2000}
            value={note}
            onChange={(event) => setNote(event.target.value)}
          />
        </div>
        {preview && (
          <p className="muted" aria-live="polite" data-testid="plan-form-need">
            {needText(preview, t)}
            {' · '}
            {preview.missing > 0
              ? fill(t('plan.need.missing'), { count: String(preview.missing) })
              : t('plan.needs.covered')}
          </p>
        )}
        <div className="actions">
          <button type="submit" className="primary" disabled={action.busy}>
            {t(entry ? 'plan.save' : 'plan.create')}
          </button>
          <button type="button" onClick={onDone}>
            {t('plant.cancel')}
          </button>
        </div>
        {action.view('plan-form')}
      </form>
    </section>
  );
}

/** Plan in die nächste Saison übernehmen (E7), mit Rückfrage. */
function CopySeason({ state, season, count }: { state: Ready; season: number; count: number }) {
  const t = useT();
  const action = useAction();
  const [confirm, setConfirm] = useState(false);
  if (count === 0) return null;
  const next = season + 1;
  return (
    <section className="card" aria-labelledby="plan-copy">
      <h2 id="plan-copy">{fill(t('plan.copy.heading'), { year: String(next) })}</h2>
      <p className="muted">{t('plan.copy.intro')}</p>
      {!confirm ? (
        <div className="actions">
          <button type="button" onClick={() => setConfirm(true)}>
            {fill(t('plan.copy.button'), { year: String(next) })}
          </button>
        </div>
      ) : (
        <div className="confirm" role="group" aria-label={t('plan.copy.confirmLabel')}>
          <p>{fill(t('plan.copy.confirm'), { from: String(season), year: String(next) })}</p>
          <div className="actions">
            <button
              type="button"
              className="primary"
              disabled={action.busy}
              onClick={() =>
                void action
                  .run(async () => {
                    const copied = await copyPlanToSeason(
                      getRepository(),
                      state.workspaceId,
                      season,
                      next,
                      (entry) => plantLabel(state.inventory.library, entry),
                    );
                    return fill(t('plan.copy.done'), {
                      count: String(copied),
                      year: String(next),
                    });
                  })
                  .then(() => setConfirm(false))
              }
            >
              {t('plan.copy.yes')}
            </button>
            <button type="button" onClick={() => setConfirm(false)}>
              {t('plant.cancel')}
            </button>
          </div>
        </div>
      )}
      {action.view('plan-copy')}
    </section>
  );
}
