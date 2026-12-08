import { useId, useMemo, useState, type FormEvent } from 'react';
import { getRepository } from '../data/instance';
import { fill } from '../i18n';
import { createCategory, createPlant, deleteCategory } from '../library/actions';
import { systemCategories, type PlantCategory } from '../library/model';
import { matchesSearch, type ResolvedLibrary, type ResolvedPlant } from '../library/resolve';
import { useLibrary } from '../library/useLibrary';
import { hrefForPlant } from '../router';
import { Heading, useT, type Translate } from '../ui';
import { useAction } from './useAction';
import { InventoryTabs } from './InventoryTabs';

/** Pflanzenbibliothek: Startliste und eigene Pflanzen, Suche, Kategorien, eigene Art anlegen. */
export function PlantsPage() {
  const t = useT();
  const state = useLibrary();
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const searchId = useId();
  const categoryId = useId();

  return (
    <>
      <InventoryTabs current="plants" />
      <section className="card">
        <Heading>{t('plants.heading')}</Heading>
        <p className="muted">{t('plants.intro')}</p>
        <div className="inline-form" role="search">
          <div className="form-field">
            <label htmlFor={searchId}>{t('plants.search')}</label>
            <input
              id={searchId}
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              autoComplete="off"
              data-testid="plant-search"
            />
          </div>
          <div className="form-field">
            <label htmlFor={categoryId}>{t('plants.category')}</label>
            <select
              id={categoryId}
              value={category}
              onChange={(event) => setCategory(event.target.value)}
            >
              <option value="">{t('plants.category.all')}</option>
              {systemCategories.map((key) => (
                <option key={key} value={key}>
                  {t(`category.${key}`)}
                </option>
              ))}
              {state.status === 'ready' &&
                state.categories.map((own) => (
                  <option key={own.id} value={own.id}>
                    {own.name}
                  </option>
                ))}
            </select>
          </div>
        </div>
      </section>
      {state.status === 'loading' && (
        <section className="card">
          <p role="status">{t('plants.loading')}</p>
        </section>
      )}
      {state.status === 'error' && (
        <section className="card">
          <p role="alert">{t('plants.loadFailed')}</p>
        </section>
      )}
      {state.status === 'ready' && (
        <>
          <PlantList library={state.library} query={query} category={category} />
          <CreateSpecies workspaceId={state.workspaceId} />
          <OwnCategories workspaceId={state.workspaceId} categories={state.categories} />
        </>
      )}
    </>
  );
}

function PlantList(props: { library: ResolvedLibrary; query: string; category: string }) {
  const t = useT();
  const { library, query, category } = props;
  const searching = query.trim() !== '';
  const shown = useMemo(
    () =>
      library.list.filter(
        (plant) =>
          // Ohne Suche nur Arten; Sorten stehen bei ihrer Art. Mit Suche alles Passende.
          (searching ? matchesSearch(plant, query) : plant.kind === 'species') &&
          (category === '' || (plant.values.categories ?? []).includes(category)),
      ),
    [library, query, category, searching],
  );
  return (
    <section className="card" aria-labelledby="plant-list">
      <h2 id="plant-list">{fill(t('plants.count'), { count: shown.length })}</h2>
      {shown.length === 0 ? (
        <p>{t('plants.noResults')}</p>
      ) : (
        <ul className="plain-list plant-list" data-testid="plants">
          {shown.map((plant) => (
            <PlantItem key={plant.ref} plant={plant} library={library} t={t} />
          ))}
        </ul>
      )}
    </section>
  );
}

function PlantItem(props: { plant: ResolvedPlant; library: ResolvedLibrary; t: Translate }) {
  const { plant, library, t } = props;
  const varieties = plant.kind === 'species' ? library.varietiesOf(plant.ref).length : 0;
  const parent = plant.parentRef ? library.byRef.get(plant.parentRef) : undefined;
  const adjusted = Object.values(plant.origins).includes('override');
  return (
    <li className="row" data-testid="plant">
      <span>
        <a href={hrefForPlant(plant.ref)}>{plant.values.name}</a>
        {plant.source === 'own' && <span className="badge">{t('plants.own')}</span>}
        {adjusted && <span className="badge">{t('plants.adjusted')}</span>}
        {plant.values.botanicalName && (
          <span className="muted plant-botanical"> {plant.values.botanicalName}</span>
        )}
      </span>
      <span className="muted">
        {parent && fill(t('plants.varietyOf'), { name: parent.values.name ?? '' })}
        {varieties > 0 && fill(t('plants.varieties'), { count: varieties })}
      </span>
    </li>
  );
}

function CreateSpecies({ workspaceId }: { workspaceId: string }) {
  const t = useT();
  const nameId = useId();
  const [name, setName] = useState('');
  const { busy, run, view, fail } = useAction();
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (name.trim() === '') return fail('plant.error.required');
    const ok = await run(async () => {
      const plant = await createPlant(getRepository(), workspaceId, {
        kind: 'species',
        parent: null,
        fields: { name: name.trim() },
      });
      window.location.hash = hrefForPlant(plant.id);
      return fill(t('plants.created'), { name: plant.name ?? '' });
    });
    if (ok) setName('');
  };
  return (
    <section className="card" aria-labelledby="plant-create">
      <h2 id="plant-create">{t('plants.create.heading')}</h2>
      <p className="muted">{t('plants.create.intro')}</p>
      <form className="inline-form" onSubmit={(event) => void submit(event)}>
        <div className="form-field">
          <label htmlFor={nameId}>{t('plants.create.name')}</label>
          <input
            id={nameId}
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={200}
            autoComplete="off"
          />
        </div>
        <button type="submit" className="primary" disabled={busy}>
          {t('plants.create.submit')}
        </button>
      </form>
      {view('plant-create')}
    </section>
  );
}

function OwnCategories(props: { workspaceId: string; categories: PlantCategory[] }) {
  const t = useT();
  const nameId = useId();
  const [name, setName] = useState('');
  const { busy, run, view, fail } = useAction();
  const add = async (event: FormEvent) => {
    event.preventDefault();
    if (name.trim() === '') return fail('plant.error.required');
    const ok = await run(async () => {
      const category = await createCategory(getRepository(), props.workspaceId, name.trim());
      return fill(t('plants.categories.added'), { name: category.name });
    });
    if (ok) setName('');
  };
  return (
    <section className="card" aria-labelledby="plant-categories">
      <h2 id="plant-categories">{t('plants.categories.heading')}</h2>
      <p className="muted">{t('plants.categories.intro')}</p>
      {props.categories.length === 0 ? (
        <p>{t('plants.categories.none')}</p>
      ) : (
        <ul className="plain-list">
          {props.categories.map((category) => (
            <li key={category.id} className="row">
              <span>{category.name}</span>
              <button
                type="button"
                disabled={busy}
                aria-label={fill(t('plants.categories.deleteNamed'), { name: category.name })}
                onClick={() =>
                  void run(async () => {
                    await deleteCategory(getRepository(), props.workspaceId, category.id);
                    return fill(t('plants.categories.deleted'), { name: category.name });
                  })
                }
              >
                {t('plants.categories.delete')}
              </button>
            </li>
          ))}
        </ul>
      )}
      <form className="inline-form" onSubmit={(event) => void add(event)}>
        <div className="form-field">
          <label htmlFor={nameId}>{t('plants.categories.name')}</label>
          <input
            id={nameId}
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={200}
            autoComplete="off"
          />
        </div>
        <button type="submit" disabled={busy}>
          {t('plants.categories.add')}
        </button>
      </form>
      {view('plant-category')}
    </section>
  );
}
