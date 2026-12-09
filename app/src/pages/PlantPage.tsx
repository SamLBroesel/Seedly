import { useId, useState, type FormEvent } from 'react';
import { getRepository } from '../data/instance';
import { fill } from '../i18n';
import {
  createPlant,
  deletePlant,
  setSystemPlantFields,
  updatePlant,
  type PlantFieldChanges,
} from '../library/actions';
import { fromDraft, ownChanges, toDraft, type Draft, type FieldError } from '../library/form';
import {
  emptyPlantFields,
  plantFieldNames,
  type PlantCategory,
  type PlantFieldName,
  type PlantFieldValues,
} from '../library/model';
import { systemKeyOf, type ResolvedLibrary, type ResolvedPlant } from '../library/resolve';
import { systemFields, type SystemLibrary } from '../library/system';
import { useLibrary } from '../library/useLibrary';
import { hrefFor, hrefForPlant, hrefForPlanning, hrefForSowing } from '../router';
import { useDeviceSettings } from '../settings';
import { Heading, useT } from '../ui';
import { FieldInput, PlantFacts } from './PlantFields';
import { useAction } from './useAction';

/** Eine Pflanze: Angaben mit Herkunft, bearbeiten, Sorten, löschen (nur eigene). */
export function PlantPage({ plantRef }: { plantRef: string }) {
  const t = useT();
  const state = useLibrary();
  if (state.status === 'loading') return <p role="status">{t('plants.loading')}</p>;
  if (state.status === 'error') return <p role="alert">{t('plants.loadFailed')}</p>;
  const plant = state.library.byRef.get(plantRef);
  if (!plant) {
    return (
      <section className="card">
        <Heading>{t('plant.notFound')}</Heading>
        <p>
          <a href={hrefFor('plants')}>{t('plant.back')}</a>
        </p>
      </section>
    );
  }
  return (
    <PlantDetail
      key={plant.ref}
      plant={plant}
      library={state.library}
      system={state.system}
      workspaceId={state.workspaceId}
      categories={state.categories}
    />
  );
}

/** Wert, gegen den eigene Angaben verglichen werden: Bibliothek bzw. Art; null bei eigener Art. */
function baseValues(
  plant: ResolvedPlant,
  library: ResolvedLibrary,
  system: SystemLibrary,
  locale: 'de' | 'en',
): PlantFieldValues | null {
  const key = systemKeyOf(plant.ref);
  if (key !== null) {
    const entry = system.plants.find((candidate) => candidate.key === key);
    return entry ? systemFields(entry, locale) : emptyPlantFields();
  }
  if (plant.kind === 'variety' && plant.parentRef) {
    return library.byRef.get(plant.parentRef)?.values ?? null;
  }
  return null;
}

/** Bisher gespeicherte eigene Angaben (Überschreibung bzw. Felder der eigenen Pflanze). */
function currentOwn(plant: ResolvedPlant): Partial<PlantFieldValues> {
  const own: Partial<Record<PlantFieldName, unknown>> = {};
  for (const field of plantFieldNames) {
    const origin = plant.origins[field];
    if (origin === 'override' || origin === 'own') own[field] = plant.values[field];
  }
  return own as Partial<PlantFieldValues>;
}

function PlantDetail(props: {
  plant: ResolvedPlant;
  library: ResolvedLibrary;
  system: SystemLibrary;
  workspaceId: string;
  categories: PlantCategory[];
}) {
  const { plant, library, system, workspaceId, categories } = props;
  const t = useT();
  const [{ locale }] = useDeviceSettings();
  const [editing, setEditing] = useState(false);
  const action = useAction();
  const parent = plant.parentRef ? library.byRef.get(plant.parentRef) : undefined;
  const base = baseValues(plant, library, system, locale);
  const systemKey = systemKeyOf(plant.ref);

  const save = (edited: PlantFieldValues) =>
    action.run(async () => {
      const keep: PlantFieldName[] = plant.source === 'own' ? ['name', 'synonyms'] : [];
      const changes: PlantFieldChanges = ownChanges(edited, base, currentOwn(plant), keep);
      if (systemKey !== null) {
        await setSystemPlantFields(getRepository(), workspaceId, systemKey, changes);
      } else if (Object.keys(changes).length > 0) {
        await updatePlant(getRepository(), workspaceId, plant.ref, changes);
      }
      setEditing(false);
      return t('plant.saved');
    });

  return (
    <>
      <section className="card">
        <p>
          <a href={hrefFor('plants')}>{t('plant.back')}</a>
        </p>
        <Heading>{plant.values.name}</Heading>
        {plant.values.botanicalName && (
          <p className="plant-botanical" lang="la">
            {plant.values.botanicalName}
          </p>
        )}
        {parent && (
          <p>
            {t('plant.parent')} <a href={hrefForPlant(parent.ref)}>{parent.values.name}</a>
          </p>
        )}
        <p className="muted" data-testid="plant-source">
          {plant.source === 'system'
            ? fill(t('plant.source.system'), { source: system.source[locale] })
            : t('plant.source.own')}
        </p>
        {plant.deleted && <p role="status">{t('plant.deleted')}</p>}
        {plant.missing && (
          <p role="status">
            {plant.source === 'system' ? t('plant.missingSystem') : t('plant.missingParent')}
          </p>
        )}
        {action.view('plant')}
        {editing ? (
          <PlantForm
            plant={plant}
            base={base}
            categories={categories}
            busy={action.busy}
            onSave={(values) => void save(values)}
            onCancel={() => setEditing(false)}
          />
        ) : (
          <>
            <PlantFacts
              values={plant.values}
              origins={plant.origins}
              parentName={parent?.values.name ?? null}
              locale={locale}
              t={t}
              categories={categories}
            />
            {!plant.deleted && (
              <div className="actions">
                <button type="button" className="primary" onClick={() => setEditing(true)}>
                  {t('plant.edit')}
                </button>
              </div>
            )}
            {/* 0.4 (E9): von der Pflanze aus aussäen oder planen */}
            {!plant.deleted && (
              <p data-testid="plant-links">
                <a href={hrefForSowing({ plantRef: plant.ref })}>{t('plant.sow')}</a>
                {' · '}
                <a href={hrefForPlanning(plant.ref)}>{t('plant.plan')}</a>
              </p>
            )}
          </>
        )}
      </section>
      {plant.kind === 'species' && !plant.deleted && (
        <Varieties plant={plant} library={library} workspaceId={workspaceId} />
      )}
      {plant.source === 'own' && !plant.deleted && (
        <DeletePlant plant={plant} workspaceId={workspaceId} />
      )}
    </>
  );
}

function PlantForm(props: {
  plant: ResolvedPlant;
  base: PlantFieldValues | null;
  categories: PlantCategory[];
  busy: boolean;
  onSave: (values: PlantFieldValues) => void;
  onCancel: () => void;
}) {
  const { plant, base, categories, busy } = props;
  const t = useT();
  const [{ locale }] = useDeviceSettings();
  const [draft, setDraft] = useState<Draft>(() => toDraft(plant.values));
  const [errors, setErrors] = useState<Partial<Record<PlantFieldName, FieldError>>>({});
  const baseDraft = base ? toDraft(base) : null;
  // Eigene Sorte: Name und weitere Namen werden nie geerbt.
  const inheritable = (field: PlantFieldName) =>
    baseDraft !== null && !(plant.source === 'own' && (field === 'name' || field === 'synonyms'));

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const { values, errors: found } = fromDraft(draft);
    if (plant.source === 'own' && values.name === null) found.name = 'required';
    setErrors(found);
    if (Object.keys(found).length > 0) {
      const first = plantFieldNames.find((field) => found[field]);
      document
        .querySelector<HTMLElement>(`[data-field="${first}"] input, [data-field="${first}"] select`)
        ?.focus();
      return;
    }
    props.onSave(values);
  };

  return (
    <form className="plant-form" onSubmit={submit} noValidate data-testid="plant-form">
      {Object.keys(errors).length > 0 && (
        <p role="alert" className="form-error">
          {t('plant.formError')}
        </p>
      )}
      {plantFieldNames.map((field) => {
        const differs =
          inheritable(field) && JSON.stringify(draft[field]) !== JSON.stringify(baseDraft?.[field]);
        return (
          <FieldInput
            key={field}
            field={field}
            value={draft[field]}
            onChange={(value) => setDraft((current) => ({ ...current, [field]: value }))}
            error={errors[field]}
            ownValue={differs}
            onReset={
              inheritable(field) && baseDraft
                ? () => setDraft((current) => ({ ...current, [field]: baseDraft[field] }))
                : null
            }
            locale={locale}
            t={t}
            categories={categories}
          />
        );
      })}
      <div className="actions">
        <button type="submit" className="primary" disabled={busy} data-testid="plant-save">
          {t('plant.save')}
        </button>
        <button type="button" onClick={props.onCancel}>
          {t('plant.cancel')}
        </button>
      </div>
    </form>
  );
}

function Varieties(props: { plant: ResolvedPlant; library: ResolvedLibrary; workspaceId: string }) {
  const t = useT();
  const nameId = useId();
  const [name, setName] = useState('');
  const action = useAction();
  const varieties = props.library.varietiesOf(props.plant.ref);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (name.trim() === '') return action.fail('plant.error.required');
    const ok = await action.run(async () => {
      const variety = await createPlant(getRepository(), props.workspaceId, {
        kind: 'variety',
        parent: props.plant.ref,
        fields: { name: name.trim() },
      });
      return fill(t('plants.created'), { name: variety.name ?? '' });
    });
    if (ok) setName('');
  };
  return (
    <section className="card" aria-labelledby="plant-varieties">
      <h2 id="plant-varieties">{t('plant.varieties.heading')}</h2>
      {varieties.length === 0 ? (
        <p>{t('plant.varieties.none')}</p>
      ) : (
        <ul className="plain-list" data-testid="varieties">
          {varieties.map((variety) => (
            <li key={variety.ref} className="row">
              <a href={hrefForPlant(variety.ref)}>{variety.values.name}</a>
            </li>
          ))}
        </ul>
      )}
      <form className="inline-form" onSubmit={(event) => void submit(event)}>
        <div className="form-field">
          <label htmlFor={nameId}>{t('plant.variety.name')}</label>
          <input
            id={nameId}
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={200}
            autoComplete="off"
          />
        </div>
        <button type="submit" disabled={action.busy}>
          {t('plant.variety.create')}
        </button>
      </form>
      {action.view('plant-variety')}
    </section>
  );
}

function DeletePlant(props: { plant: ResolvedPlant; workspaceId: string }) {
  const t = useT();
  const [confirming, setConfirming] = useState(false);
  const action = useAction();
  const name = props.plant.values.name ?? '';
  return (
    <section className="card" aria-labelledby="plant-delete">
      <h2 id="plant-delete">{t('plant.delete.heading')}</h2>
      {confirming ? (
        <div className="confirm" role="group" aria-label={t('plant.delete.heading')}>
          <p>{fill(t('plant.delete.confirm'), { name })}</p>
          <div className="actions">
            <button
              type="button"
              className="danger"
              disabled={action.busy}
              onClick={() =>
                void action.run(async () => {
                  await deletePlant(getRepository(), props.workspaceId, props.plant.ref);
                  window.location.hash = hrefFor('plants');
                  return fill(t('plant.delete.done'), { name });
                })
              }
            >
              {t('plant.delete.yes')}
            </button>
            <button type="button" onClick={() => setConfirming(false)}>
              {t('plant.cancel')}
            </button>
          </div>
        </div>
      ) : (
        <button type="button" onClick={() => setConfirming(true)}>
          {fill(t('plant.delete.button'), { name })}
        </button>
      )}
      {action.view('plant-delete')}
    </section>
  );
}
