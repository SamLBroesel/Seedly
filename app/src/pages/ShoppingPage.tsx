import { useId, useState, type FormEvent } from 'react';
import { getRepository } from '../data/instance';
import { fill } from '../i18n';
import {
  addShoppingItem,
  clearDoneShoppingItems,
  deleteShoppingItem,
  gardenDate,
  purchaseAsLot,
  setShoppingItemDone,
} from '../inventory/actions';
import { formatAmount } from '../inventory/format';
import type { ShoppingItem } from '../inventory/model';
import { isOnList, type Shortage } from '../inventory/supply';
import { useInventory } from '../inventory/useInventory';
import { hrefFor, hrefForLot, hrefForPlant } from '../router';
import { useDeviceSettings } from '../settings';
import { Heading, useT } from '../ui';
import { PlantSelect } from './InventoryFields';
import { useAction } from './useAction';
import { InventoryTabs } from './InventoryTabs';

type Ready = Extract<ReturnType<typeof useInventory>, { status: 'ready' }>;

/** Name einer Mindestbestand-Regel: Pflanze der Bibliothek oder Charge. */
export function shortageName(shortage: Shortage, state: Ready): string {
  const { rule } = shortage;
  if (rule.lotId !== null) return state.lotById.get(rule.lotId)?.name ?? '?';
  return (rule.plantRef && state.library.byRef.get(rule.plantRef)?.values.name) ?? '?';
}

export function shortageHref(shortage: Shortage): string {
  const { rule } = shortage;
  if (rule.lotId !== null) return hrefForLot(rule.lotId);
  return rule.plantRef ? hrefForPlant(rule.plantRef) : hrefFor('inventory');
}

/** Einkauf (B8): Vorschläge aus dem Mindestbestand, eigene Einträge, abhaken, als Charge erfassen. */
export function ShoppingPage() {
  const t = useT();
  const state = useInventory();
  return (
    <>
      <InventoryTabs current="shopping" />
      <section className="card">
        <Heading>{t('shopping.heading')}</Heading>
        <p className="muted">{t('shopping.intro')}</p>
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
          <Suggestions state={state} />
          <OpenItems state={state} />
          <AddItem state={state} />
          <DoneItems state={state} />
        </>
      )}
    </>
  );
}

function Suggestions({ state }: { state: Ready }) {
  const t = useT();
  const [{ locale }] = useDeviceSettings();
  const { busy, run, view } = useAction();
  const open = state.shortages
    .map((shortage) => ({ shortage, name: shortageName(shortage, state) }))
    .filter(
      ({ shortage, name }) =>
        !isOnList(
          state.shopping,
          shortage.rule.lotId === null ? shortage.rule.plantRef : null,
          name,
        ),
    );
  return (
    <section className="card" aria-labelledby="shopping-suggestions">
      <h2 id="shopping-suggestions">{t('shopping.suggestions.heading')}</h2>
      {open.length === 0 ? (
        <p>{t('shopping.suggestions.none')}</p>
      ) : (
        <ul className="plain-list" data-testid="shopping-suggestions">
          {open.map(({ shortage, name }) => (
            <li key={shortage.rule.id} className="row" data-testid="shopping-suggestion">
              <span>
                <a href={shortageHref(shortage)}>{name}</a>{' '}
                <span className="muted">
                  {fill(t('shopping.below'), {
                    current: formatAmount(shortage.current, shortage.rule.unit, locale),
                    minimum: formatAmount(shortage.rule.minimum ?? 0, shortage.rule.unit, locale),
                  })}
                </span>
              </span>
              <button
                type="button"
                disabled={busy}
                aria-label={fill(t('shopping.suggestions.addNamed'), { name })}
                onClick={() =>
                  void run(async () => {
                    const lot = shortage.rule.lotId
                      ? state.lotById.get(shortage.rule.lotId)?.lot
                      : undefined;
                    await addShoppingItem(getRepository(), state.workspaceId, {
                      title: name,
                      plantRef: shortage.rule.plantRef ?? lot?.plantRef ?? null,
                    });
                    return fill(t('shopping.added'), { name });
                  })
                }
              >
                {t('shopping.suggestions.add')}
              </button>
            </li>
          ))}
        </ul>
      )}
      {view('shopping-suggestions')}
    </section>
  );
}

function OpenItems({ state }: { state: Ready }) {
  const t = useT();
  const items = state.shopping
    .filter((item) => item.doneAt === null)
    .sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));
  return (
    <section className="card" aria-labelledby="shopping-open">
      <h2 id="shopping-open">{fill(t('shopping.open.heading'), { count: items.length })}</h2>
      {items.length === 0 ? (
        <p>{t('shopping.open.none')}</p>
      ) : (
        <ul className="plain-list" data-testid="shopping-open">
          {items.map((item) => (
            <OpenItem key={item.id} item={item} state={state} />
          ))}
        </ul>
      )}
    </section>
  );
}

function OpenItem({ item, state }: { item: ShoppingItem; state: Ready }) {
  const t = useT();
  const { busy, run, view } = useAction();
  const plant = item.plantRef ? state.library.byRef.get(item.plantRef) : undefined;
  return (
    <li className="stack shopping-item" data-testid="shopping-item">
      <span>
        <strong>{item.title}</strong>
        {item.quantity && <span> · {item.quantity}</span>}
        {plant && !plant.deleted && plant.values.name !== item.title && (
          <span className="muted">
            {' '}
            · <a href={hrefForPlant(plant.ref)}>{plant.values.name}</a>
          </span>
        )}
        {item.note && <span className="muted"> – {item.note}</span>}
      </span>
      <div className="actions">
        <button
          type="button"
          disabled={busy}
          aria-label={fill(t('shopping.doneNamed'), { name: item.title })}
          onClick={() =>
            void run(async () => {
              await setShoppingItemDone(getRepository(), state.workspaceId, item.id, true);
              return fill(t('shopping.doneMessage'), { name: item.title });
            })
          }
        >
          {t('shopping.done')}
        </button>
        <button
          type="button"
          disabled={busy}
          aria-label={fill(t('shopping.purchaseNamed'), { name: item.title })}
          onClick={() =>
            void run(async () => {
              const lot = await purchaseAsLot(
                getRepository(),
                state.workspaceId,
                item.id,
                new Date().getFullYear(),
                gardenDate(),
              );
              window.location.hash = hrefForLot(lot.id);
              return t('lot.created');
            })
          }
        >
          {t('shopping.purchase')}
        </button>
        <button
          type="button"
          disabled={busy}
          aria-label={fill(t('shopping.deleteNamed'), { name: item.title })}
          onClick={() =>
            void run(async () => {
              await deleteShoppingItem(getRepository(), state.workspaceId, item.id);
              return fill(t('shopping.deleted'), { name: item.title });
            })
          }
        >
          {t('shopping.delete')}
        </button>
      </div>
      {view(`shopping-${item.id}`)}
    </li>
  );
}

function AddItem({ state }: { state: Ready }) {
  const t = useT();
  const ids = { title: useId(), quantity: useId(), note: useId() };
  const [title, setTitle] = useState('');
  const [quantity, setQuantity] = useState('');
  const [note, setNote] = useState('');
  const [plantRef, setPlantRef] = useState<string | null>(null);
  const { busy, run, view, fail } = useAction();
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const name =
      title.trim() || (plantRef ? (state.library.byRef.get(plantRef)?.values.name ?? '') : '');
    if (name === '') return fail('shopping.error.title');
    const ok = await run(async () => {
      await addShoppingItem(getRepository(), state.workspaceId, {
        title: name,
        plantRef,
        quantity,
        note,
      });
      return fill(t('shopping.added'), { name });
    });
    if (ok) {
      setTitle('');
      setQuantity('');
      setNote('');
      setPlantRef(null);
    }
  };
  return (
    <section className="card" aria-labelledby="shopping-add">
      <h2 id="shopping-add">{t('shopping.add.heading')}</h2>
      <form className="stack" onSubmit={(event) => void submit(event)} data-testid="shopping-add">
        <PlantSelect library={state.library} value={plantRef} onChange={setPlantRef} />
        <div className="inline-form">
          <div className="form-field">
            <label htmlFor={ids.title}>{t('shopping.field.title')}</label>
            <input
              id={ids.title}
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              maxLength={200}
              autoComplete="off"
            />
          </div>
          <div className="form-field">
            <label htmlFor={ids.quantity}>{t('shopping.field.quantity')}</label>
            <input
              id={ids.quantity}
              value={quantity}
              onChange={(event) => setQuantity(event.target.value)}
              maxLength={100}
              autoComplete="off"
            />
          </div>
        </div>
        <div className="form-field">
          <label htmlFor={ids.note}>{t('shopping.field.note')}</label>
          <input
            id={ids.note}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            maxLength={500}
            autoComplete="off"
          />
        </div>
        <div className="actions">
          <button type="submit" className="primary" disabled={busy}>
            {t('shopping.add.submit')}
          </button>
        </div>
      </form>
      {view('shopping-add')}
    </section>
  );
}

function DoneItems({ state }: { state: Ready }) {
  const t = useT();
  const { busy, run, view } = useAction();
  const items = state.shopping
    .filter((item) => item.doneAt !== null)
    .sort((a, b) => (b.doneAt ?? 0) - (a.doneAt ?? 0) || a.id.localeCompare(b.id));
  if (items.length === 0) return null;
  return (
    <section className="card" aria-labelledby="shopping-done">
      <h2 id="shopping-done">{fill(t('shopping.doneList.heading'), { count: items.length })}</h2>
      <ul className="plain-list" data-testid="shopping-done">
        {items.map((item) => (
          <li key={item.id} className="row">
            <span className="done-item">{item.title}</span>
            <button
              type="button"
              disabled={busy}
              aria-label={fill(t('shopping.reopenNamed'), { name: item.title })}
              onClick={() =>
                void run(async () => {
                  await setShoppingItemDone(getRepository(), state.workspaceId, item.id, false);
                  return fill(t('shopping.reopened'), { name: item.title });
                })
              }
            >
              {t('shopping.reopen')}
            </button>
          </li>
        ))}
      </ul>
      <div className="actions">
        <button
          type="button"
          disabled={busy}
          onClick={() =>
            void run(async () => {
              const count = await clearDoneShoppingItems(getRepository(), state.workspaceId);
              return fill(t('shopping.cleared'), { count });
            })
          }
        >
          {t('shopping.clear')}
        </button>
      </div>
      {view('shopping-done')}
    </section>
  );
}
