import { useId, useMemo, useState, type FormEvent } from 'react';
import { getRepository } from '../data/instance';
import { fill } from '../i18n';
import { createLot, gardenDate } from '../inventory/actions';
import { formatStock, parseAmount } from '../inventory/format';
import { materialTypes, units, wholeUnits, type MaterialType, type Unit } from '../inventory/model';
import { useInventory, type LotView } from '../inventory/useInventory';
import { normalizeSearch } from '../library/resolve';
import { hashParams, hrefFor, hrefForLot } from '../router';
import { useDeviceSettings } from '../settings';
import { Heading, useT } from '../ui';
import { LocationSelect, LotBadges, PlantSelect } from './InventoryFields';
import { useAction } from './useAction';
import { InventoryTabs } from './InventoryTabs';
import { ShowAllToggle } from './ShowAll';

/** Zuerst so viele Chargen zeigen (E9, wie der Kalender); die Überschrift nennt alle. */
export const lotListLimit = 50;

/** Bestand: Chargen mit Menge und Lagerort, Filter, neue Charge (B4: Lagerorte hier erreichbar). */
export function InventoryPage() {
  const t = useT();
  const state = useInventory();
  const [query, setQuery] = useState('');
  // Vorauswahl aus der Adresse (Etikett am Lagerort, 0.4 Schritt 4).
  const [locationId, setLocationId] = useState<string | null>(() => hashParams().get('ort'));
  const searchId = useId();
  // Unbekannter oder gelöschter Ort aus der Adresse: kein Filter.
  const location =
    state.status === 'ready' && locationId !== null && state.tree.byId.has(locationId)
      ? locationId
      : null;

  return (
    <>
      <InventoryTabs current="inventory" />
      <section className="card">
        <Heading>{t('inventory.heading')}</Heading>
        <p className="muted">{t('inventory.intro')}</p>
        <p>
          <a href={hrefFor('locations')}>{t('inventory.locationsLink')}</a> ·{' '}
          <a href={hrefFor('shopping')}>{t('inventory.shoppingLink')}</a>
        </p>
        {state.status === 'ready' && (
          <div className="inline-form" role="search">
            <div className="form-field">
              <label htmlFor={searchId}>{t('inventory.search')}</label>
              <input
                id={searchId}
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                autoComplete="off"
                data-testid="lot-search"
              />
            </div>
            <LocationSelect
              tree={state.tree}
              value={location}
              onChange={setLocationId}
              label={t('inventory.filterLocation')}
              noneLabel={t('inventory.allLocations')}
            />
          </div>
        )}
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
          <LotList
            lots={state.lots}
            query={query}
            within={location ? state.tree.subtree(location) : null}
          />
          <CreateLot />
        </>
      )}
    </>
  );
}

function LotList(props: { lots: LotView[]; query: string; within: Set<string> | null }) {
  const t = useT();
  const [{ locale }] = useDeviceSettings();
  const { lots, query, within } = props;
  const listId = useId();
  const [all, setAll] = useState(false);
  const matching = useMemo(() => {
    const needle = normalizeSearch(query);
    return lots.filter(
      (entry) =>
        (needle === '' ||
          normalizeSearch(
            [entry.name, entry.lot.supplier, entry.lot.note, ...(entry.location?.path ?? [])]
              .filter(Boolean)
              .join(' '),
          ).includes(needle)) &&
        (within === null || (entry.location !== null && within.has(entry.location.item.id))),
    );
  }, [lots, query, within]);
  const limited = matching.length > lotListLimit;
  const shown = limited && !all ? matching.slice(0, lotListLimit) : matching;
  return (
    <section className="card" aria-labelledby="lot-list">
      <h2 id="lot-list">{fill(t('inventory.count'), { count: matching.length })}</h2>
      {matching.length === 0 ? (
        <p>{lots.length === 0 ? t('inventory.empty') : t('inventory.noResults')}</p>
      ) : (
        <ul className="plain-list" data-testid="lots" id={listId}>
          {shown.map((entry) => (
            <li key={entry.lot.id} className="row" data-testid="lot">
              <span>
                <a href={hrefForLot(entry.lot.id)}>{entry.name}</a>{' '}
                <span className="muted">{t(`material.${entry.lot.materialType}`)}</span>
                {entry.lot.organic && <span className="badge">{t('lot.organic')}</span>}
                <LotBadges entry={entry} />
                {entry.location && (
                  <span className="muted lot-location"> {entry.location.path.join(' / ')}</span>
                )}
              </span>
              <span
                data-testid="lot-stock"
                className={entry.stock.negative ? 'negative' : undefined}
              >
                {formatStock(entry.stock, locale)}
                {entry.stock.negative && (
                  <span className="badge badge--warning">{t('stock.negative')}</span>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
      {limited && (
        <ShowAllToggle
          all={all}
          onToggle={setAll}
          total={matching.length}
          limit={lotListLimit}
          controls={listId}
          testId="lots-all"
        />
      )}
    </section>
  );
}

function CreateLot() {
  const t = useT();
  const state = useInventory();
  const ids = {
    label: useId(),
    material: useId(),
    unit: useId(),
    amount: useId(),
    approx: useId(),
  };
  const [plantRef, setPlantRef] = useState<string | null>(null);
  const [label, setLabel] = useState('');
  const [materialType, setMaterialType] = useState<MaterialType>('seed');
  const [unit, setUnit] = useState<Unit>('piece');
  const [amount, setAmount] = useState('');
  const [approximate, setApproximate] = useState(false);
  const [locationId, setLocationId] = useState<string | null>(null);
  const { busy, run, view, fail } = useAction();
  if (state.status !== 'ready') return null;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (plantRef === null && label.trim() === '') return fail('lot.error.name');
    let initial = null;
    if (unit === 'unknown') {
      initial = { amount: null, approximate: false, occurredOn: gardenDate() };
    } else if (amount.trim() !== '') {
      const value = parseAmount(amount);
      if (value === null || value <= 0) return fail('stock.error.amount');
      if (wholeUnits.includes(unit) && !Number.isInteger(value)) return fail('stock.error.whole');
      initial = { amount: value, approximate, occurredOn: gardenDate() };
    }
    const ok = await run(async () => {
      const lot = await createLot(
        getRepository(),
        state.workspaceId,
        {
          plantRef,
          label: label.trim() === '' ? null : label.trim(),
          materialType,
          unit,
          locationId,
        },
        initial,
      );
      window.location.hash = hrefForLot(lot.id);
      return t('lot.created');
    });
    if (ok) {
      setLabel('');
      setAmount('');
      setApproximate(false);
    }
  };

  return (
    <section className="card" aria-labelledby="lot-create">
      <h2 id="lot-create">{t('lot.create.heading')}</h2>
      <p className="muted">{t('lot.create.intro')}</p>
      <form className="stack" onSubmit={(event) => void submit(event)} data-testid="lot-create">
        <PlantSelect
          library={state.library}
          value={plantRef}
          onChange={setPlantRef}
          testId="lot-plant"
        />
        <div className="form-field">
          <label htmlFor={ids.label}>{t('lot.field.label')}</label>
          <input
            id={ids.label}
            value={label}
            onChange={(event) => setLabel(event.target.value)}
            maxLength={200}
            autoComplete="off"
          />
        </div>
        <div className="inline-form">
          <div className="form-field">
            <label htmlFor={ids.material}>{t('lot.field.materialType')}</label>
            <select
              id={ids.material}
              value={materialType}
              onChange={(event) => setMaterialType(event.target.value as MaterialType)}
            >
              {materialTypes.map((type) => (
                <option key={type} value={type}>
                  {t(`material.${type}`)}
                </option>
              ))}
            </select>
          </div>
          <div className="form-field">
            <label htmlFor={ids.unit}>{t('lot.field.unit')}</label>
            <select
              id={ids.unit}
              value={unit}
              onChange={(event) => setUnit(event.target.value as Unit)}
            >
              {units.map((option) => (
                <option key={option} value={option}>
                  {t(`unitName.${option}`)}
                </option>
              ))}
            </select>
          </div>
          {unit !== 'unknown' && (
            <div className="form-field">
              <label htmlFor={ids.amount}>{t('lot.field.initialAmount')}</label>
              <input
                id={ids.amount}
                inputMode="decimal"
                value={amount}
                onChange={(event) => setAmount(event.target.value)}
                autoComplete="off"
              />
            </div>
          )}
        </div>
        {unit !== 'unknown' && (
          <div className="check">
            <input
              id={ids.approx}
              type="checkbox"
              checked={approximate}
              onChange={(event) => setApproximate(event.target.checked)}
            />
            <label htmlFor={ids.approx}>{t('stock.approximateLabel')}</label>
          </div>
        )}
        <LocationSelect
          tree={state.tree}
          value={locationId}
          onChange={setLocationId}
          label={t('lot.field.location')}
        />
        <div className="actions">
          <button type="submit" className="primary" disabled={busy}>
            {t('lot.create.submit')}
          </button>
        </div>
      </form>
      {view('lot-create')}
    </section>
  );
}
