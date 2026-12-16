import { useId, useMemo, useState, type FormEvent } from 'react';
import { getRepository } from '../data/instance';
import { fill } from '../i18n';
import { createLocation, deleteLocation, updateLocation } from '../inventory/actions';
import type { LocationNode } from '../inventory/stock';
import { useInventory } from '../inventory/useInventory';
import { hrefFor, hrefForLabels } from '../router';
import { Heading, useT } from '../ui';
import { LocationSelect } from './InventoryFields';
import { useAction } from './useAction';
import { InventoryTabs } from './InventoryTabs';

type Ready = Extract<ReturnType<typeof useInventory>, { status: 'ready' }>;

/** Lagerorte als Baum: anlegen, umbenennen, verschieben (nicht in sich selbst), löschen. */
export function LocationsPage() {
  const t = useT();
  const state = useInventory();
  return (
    <>
      <InventoryTabs current="locations" />
      <section className="card">
        <Heading>{t('locations.heading')}</Heading>
        <p className="muted">{t('locations.intro')}</p>
        <p>
          <a href={hrefFor('inventory')}>{t('lot.back')}</a>
        </p>
      </section>
      {state.status === 'loading' && (
        <section className="card">
          <p role="status">{t('inventory.loading')}</p>
        </section>
      )}
      {state.status === 'error' && (
        <section className="card">
          <p role="alert">{t('inventory.loadFailed')}</p>
        </section>
      )}
      {state.status === 'ready' && (
        <>
          <LocationList state={state} />
          <AddLocation state={state} />
        </>
      )}
    </>
  );
}

function LocationList({ state }: { state: Ready }) {
  const t = useT();
  const counts = useMemo(() => {
    const result = new Map<string, number>();
    for (const entry of state.lots) {
      const id = entry.location?.item.id;
      if (id) result.set(id, (result.get(id) ?? 0) + 1);
    }
    return result;
  }, [state.lots]);
  return (
    <section className="card" aria-labelledby="location-list">
      <h2 id="location-list">{fill(t('locations.count'), { count: state.tree.flat.length })}</h2>
      {state.tree.flat.length === 0 ? (
        <p>{t('locations.empty')}</p>
      ) : (
        <ul className="plain-list" data-testid="locations">
          {state.tree.flat.map((node) => (
            <LocationItem
              key={node.item.id}
              node={node}
              lots={counts.get(node.item.id) ?? 0}
              state={state}
            />
          ))}
        </ul>
      )}
    </section>
  );
}

function LocationItem(props: { node: LocationNode; lots: number; state: Ready }) {
  const t = useT();
  const { node, state } = props;
  const { item: location } = node;
  const [mode, setMode] = useState<'view' | 'edit' | 'delete'>('view');
  const [name, setName] = useState(location.name);
  const [parentId, setParentId] = useState(location.parentId);
  const nameId = useId();
  const { busy, run, view, fail } = useAction();
  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (name.trim() === '') return fail('plant.error.required');
    const ok = await run(async () => {
      await updateLocation(getRepository(), state.workspaceId, location.id, {
        name: name.trim(),
        parentId,
      });
      return fill(t('locations.saved'), { name: name.trim() });
    });
    if (ok) setMode('view');
  };
  return (
    <li
      className="stack location"
      style={{ marginInlineStart: `${Math.min(node.depth, 6) * 1.25}rem` }}
      data-testid="location"
    >
      <span className="row">
        <span>
          <strong>{location.name}</strong>
          {node.depth > 0 && <span className="muted"> {node.path.slice(0, -1).join(' / ')}</span>}
          {node.cycleBroken && <span className="badge badge--warning">{t('locations.cycle')}</span>}
        </span>
        <span className="muted">{fill(t('locations.lots'), { count: props.lots })}</span>
      </span>
      {mode === 'view' && (
        <div className="actions">
          <button
            type="button"
            aria-label={fill(t('locations.editNamed'), { name: location.name })}
            onClick={() => setMode('edit')}
          >
            {t('locations.edit')}
          </button>
          <button
            type="button"
            aria-label={fill(t('locations.deleteNamed'), { name: location.name })}
            onClick={() => setMode('delete')}
          >
            {t('locations.delete')}
          </button>
          <a
            href={hrefForLabels([location.id])}
            aria-label={fill(t('labels.actionNamed'), { name: location.name })}
          >
            {t('labels.action')}
          </a>
        </div>
      )}
      {mode === 'edit' && (
        <form className="inline-form" onSubmit={(event) => void save(event)}>
          <div className="form-field">
            <label htmlFor={nameId}>{t('locations.name')}</label>
            <input
              id={nameId}
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={200}
              autoComplete="off"
            />
          </div>
          <LocationSelect
            tree={state.tree}
            value={parentId}
            onChange={setParentId}
            label={t('locations.parent')}
            noneLabel={t('locations.top')}
            exclude={state.tree.subtree(location.id)}
          />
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
        <div className="confirm" role="group" aria-label={t('locations.delete')}>
          <p>
            {fill(t('locations.deleteConfirm'), {
              name: location.name,
              target:
                node.path.length > 1 ? node.path.slice(0, -1).join(' / ') : t('locations.top'),
            })}
          </p>
          <div className="actions">
            <button
              type="button"
              className="danger"
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  await deleteLocation(getRepository(), state.workspaceId, location.id);
                  return fill(t('locations.deleted'), { name: location.name });
                })
              }
            >
              {t('locations.deleteYes')}
            </button>
            <button type="button" onClick={() => setMode('view')}>
              {t('plant.cancel')}
            </button>
          </div>
        </div>
      )}
      {view(`location-${location.id}`)}
    </li>
  );
}

function AddLocation({ state }: { state: Ready }) {
  const t = useT();
  const nameId = useId();
  const [name, setName] = useState('');
  const [parentId, setParentId] = useState<string | null>(null);
  const { busy, run, view, fail } = useAction();
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (name.trim() === '') return fail('plant.error.required');
    const ok = await run(async () => {
      const location = await createLocation(getRepository(), state.workspaceId, {
        name: name.trim(),
        parentId,
      });
      return fill(t('locations.added'), { name: location.name });
    });
    if (ok) setName('');
  };
  return (
    <section className="card" aria-labelledby="location-add">
      <h2 id="location-add">{t('locations.add.heading')}</h2>
      <form
        className="inline-form"
        onSubmit={(event) => void submit(event)}
        data-testid="location-add"
      >
        <div className="form-field">
          <label htmlFor={nameId}>{t('locations.name')}</label>
          <input
            id={nameId}
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={200}
            autoComplete="off"
          />
        </div>
        <LocationSelect
          tree={state.tree}
          value={parentId}
          onChange={setParentId}
          label={t('locations.parent')}
          noneLabel={t('locations.top')}
        />
        <button type="submit" className="primary" disabled={busy}>
          {t('locations.add.submit')}
        </button>
      </form>
      {view('location-add')}
    </section>
  );
}
