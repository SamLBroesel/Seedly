import { useId, useState, type FormEvent } from 'react';
import { getRepository } from '../data/instance';
import { fill, type Locale } from '../i18n';
import {
  bookMovement,
  createGerminationTest,
  deleteGerminationTest,
  deleteLot,
  gardenDate,
  relocateLot,
  reverseMovement,
  setStockRule,
  updateGerminationTest,
  updateLot,
} from '../inventory/actions';
import {
  formatGardenDate,
  formatMovementAmount,
  formatStock,
  parseAmount,
} from '../inventory/format';
import {
  materialTypes,
  units,
  wholeUnits,
  type GerminationTest,
  type LotFields,
  type MaterialType,
  type Movement,
  type Unit,
} from '../inventory/model';
import { germinationRate, sortMovements } from '../inventory/stock';
import { useInventory, type LotView } from '../inventory/useInventory';
import { formatNumber } from '../library/format';
import { hrefFor, hrefForPlant } from '../router';
import { useDeviceSettings } from '../settings';
import { Heading, useT } from '../ui';
import { LocationSelect, PlantSelect, ShelfInfo } from './InventoryFields';
import { LotCultivation } from './LotCultivation';
import { PhotoSection } from './PhotoSection';
import { JournalSection } from './JournalSection';
import { useAction } from './useAction';

type Ready = Extract<ReturnType<typeof useInventory>, { status: 'ready' }>;

/** Eine Charge: Bestand, buchen, Verlauf, umlagern, Keimtests, Angaben, löschen. */
export function LotPage({ lotId }: { lotId: string }) {
  const t = useT();
  const state = useInventory();
  if (state.status === 'loading') return <p role="status">{t('inventory.loading')}</p>;
  if (state.status === 'error') return <p role="alert">{t('inventory.loadFailed')}</p>;
  const entry = state.lotById.get(lotId);
  if (!entry) {
    return (
      <section className="card">
        <Heading>{t('lot.notFound')}</Heading>
        <p>
          <a href={hrefFor('inventory')}>{t('lot.back')}</a>
        </p>
      </section>
    );
  }
  const deleted = entry.lot.deletedAt !== null;
  return (
    <>
      <LotSummary entry={entry} state={state} />
      {!deleted && <BookForm key={`book-${entry.lot.id}`} entry={entry} state={state} />}
      <PhotoSection
        workspaceId={state.workspaceId}
        owner={{ kind: 'lot', id: entry.lot.id }}
        readOnly={deleted}
      />
      <LotCultivation lotId={entry.lot.id} readOnly={deleted} name={entry.name} />
      <JournalSection subject={{ kind: 'lot', id: entry.lot.id }} readOnly={deleted} />
      <History entry={entry} state={state} readOnly={deleted} />
      {!deleted && <Relocate key={`move-${entry.lot.id}`} entry={entry} state={state} />}
      {!deleted && entry.lot.unit !== 'unknown' && (
        <MinimumStock key={`min-${entry.lot.id}-${entry.lot.unit}`} entry={entry} state={state} />
      )}
      <GerminationTests entry={entry} state={state} readOnly={deleted} />
      {!deleted && <EditLot key={`edit-${entry.lot.id}`} entry={entry} state={state} />}
      {!deleted && <DeleteLot entry={entry} state={state} />}
    </>
  );
}

function LotSummary({ entry, state }: { entry: LotView; state: Ready }) {
  const t = useT();
  const [{ locale }] = useDeviceSettings();
  const { lot, stock } = entry;
  const yesNo = (value: boolean | null) =>
    value === null ? null : value ? t('lot.yes') : t('lot.no');
  const rows: [string, string, string | null][] = [
    ['materialType', t('lot.field.materialType'), t(`material.${lot.materialType}`)],
    ['location', t('lot.field.location'), entry.location?.path.join(' / ') ?? t('location.none')],
    ['supplier', t('lot.field.supplier'), lot.supplier],
    ['productCode', t('lot.field.productCode'), lot.productCode],
    ['purchaseYear', t('lot.field.purchaseYear'), lot.purchaseYear?.toString() ?? null],
    ['harvestYear', t('lot.field.harvestYear'), lot.harvestYear?.toString() ?? null],
    ['bestBeforeYear', t('lot.field.bestBeforeYear'), lot.bestBeforeYear?.toString() ?? null],
    [
      'manufacturerGermination',
      t('lot.field.manufacturerGermination'),
      lot.manufacturerGermination == null
        ? null
        : fill(t('stats.percent'), { value: String(lot.manufacturerGermination) }),
    ],
    ['organic', t('lot.field.organic'), yesNo(lot.organic)],
    ['hybrid', t('lot.field.hybrid'), yesNo(lot.hybrid)],
    [
      'price',
      t('lot.field.price'),
      lot.price === null
        ? null
        : new Intl.NumberFormat(locale, { style: 'currency', currency: 'EUR' }).format(lot.price),
    ],
    ['note', t('lot.field.note'), lot.note],
  ];
  const plant = lot.plantRef ? state.library.byRef.get(lot.plantRef) : undefined;
  return (
    <section className="card">
      <Heading>{entry.name}</Heading>
      <p>
        <a href={hrefFor('inventory')}>{t('lot.back')}</a>
      </p>
      {lot.deletedAt !== null && (
        <p className="notice notice--block" role="status">
          {t('lot.deletedNotice')}
        </p>
      )}
      <p className="stock-line">
        {t('stock.current')} <strong data-testid="lot-stock">{formatStock(stock, locale)}</strong>
        {stock.negative && <span className="badge badge--warning">{t('stock.negative')}</span>}
      </p>
      {stock.negative && <p className="muted">{t('stock.negativeHint')}</p>}
      {stock.incompatible > 0 && (
        <p className="muted" data-testid="lot-incompatible">
          {fill(t('stock.incompatible'), { count: stock.incompatible })}
        </p>
      )}
      <ShelfInfo entry={entry} />
      <dl className="facts" data-testid="lot-facts">
        {lot.plantRef && (
          <div data-field="plant">
            <dt>{t('lot.field.plant')}</dt>
            <dd>
              {plant && !plant.deleted ? (
                <a href={hrefForPlant(plant.ref)}>{plant.values.name}</a>
              ) : (
                t('lot.plantMissing')
              )}
            </dd>
          </div>
        )}
        {rows
          .filter(([, , value]) => value !== null)
          .map(([field, label, value]) => (
            <div key={field} data-field={field}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
      </dl>
    </section>
  );
}

function BookForm({ entry, state }: { entry: LotView; state: Ready }) {
  const t = useT();
  const ids = { amount: useId(), approx: useId(), date: useId(), note: useId() };
  const unit = entry.lot.unit;
  const [kind, setKind] = useState<'in' | 'out' | 'correction'>('out');
  const [amount, setAmount] = useState('');
  const [approximate, setApproximate] = useState(false);
  const [date, setDate] = useState(gardenDate);
  const [note, setNote] = useState('');
  const { busy, run, view, fail } = useAction();

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    let value: number | null = null;
    if (unit !== 'unknown') {
      value = parseAmount(amount);
      if (value === null || (kind === 'correction' ? value === 0 : value <= 0)) {
        return fail(kind === 'correction' ? 'stock.error.correction' : 'stock.error.amount');
      }
      if (wholeUnits.includes(unit) && !Number.isInteger(value)) return fail('stock.error.whole');
    }
    if (date === '') return fail('stock.error.date');
    const ok = await run(async () => {
      await bookMovement(getRepository(), state.workspaceId, entry.lot.id, {
        kind,
        amount: value,
        approximate: unit !== 'unknown' && approximate,
        occurredOn: date,
        note,
      });
      return t(`stock.booked.${kind}`);
    });
    if (ok) {
      setAmount('');
      setNote('');
      setApproximate(false);
    }
  };

  return (
    <section className="card" aria-labelledby="lot-book">
      <h2 id="lot-book">{t('stock.book.heading')}</h2>
      <form className="stack" onSubmit={(event) => void submit(event)} data-testid="lot-book">
        <fieldset className="choice">
          <legend>{t('stock.book.kind')}</legend>
          {(['out', 'in', 'correction'] as const).map((option) => (
            <label key={option}>
              <input
                type="radio"
                name={`kind-${entry.lot.id}`}
                value={option}
                checked={kind === option}
                onChange={() => setKind(option)}
              />
              {t(`movement.${option}`)}
            </label>
          ))}
        </fieldset>
        {kind === 'correction' && <p className="muted">{t('stock.book.correctionHint')}</p>}
        <div className="inline-form">
          {unit !== 'unknown' && (
            <div className="form-field">
              <label htmlFor={ids.amount}>
                {fill(t('stock.book.amount'), { unit: t(`unitName.${unit}`) })}
              </label>
              <input
                id={ids.amount}
                inputMode={kind === 'correction' ? 'text' : 'decimal'}
                value={amount}
                onChange={(event) => setAmount(event.target.value)}
                autoComplete="off"
              />
            </div>
          )}
          <div className="form-field">
            <label htmlFor={ids.date}>{t('stock.book.date')}</label>
            <input
              id={ids.date}
              type="date"
              value={date}
              onChange={(event) => setDate(event.target.value)}
            />
          </div>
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
        <div className="form-field">
          <label htmlFor={ids.note}>{t('stock.book.note')}</label>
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
            {t('stock.book.submit')}
          </button>
        </div>
      </form>
      {view('lot-book')}
    </section>
  );
}

function History(props: { entry: LotView; state: Ready; readOnly: boolean }) {
  const t = useT();
  const [{ locale }] = useDeviceSettings();
  const { entry, state } = props;
  const action = useAction();
  const movements = sortMovements(entry.movements);
  const reversed = new Set(movements.map((m) => m.correctsId).filter((id) => id !== null));
  const placeName = (id: string | null) =>
    id === null
      ? t('location.none')
      : (state.tree.byId.get(id)?.path.join(' / ') ??
        fill(t('location.deletedNamed'), { name: state.locations.get(id)?.name ?? '?' }));
  return (
    <section className="card" aria-labelledby="lot-history">
      <h2 id="lot-history">{t('stock.history.heading')}</h2>
      {movements.length === 0 ? (
        <p>{t('stock.history.empty')}</p>
      ) : (
        <ul className="plain-list" data-testid="lot-history">
          {movements.map((movement) => (
            <li key={movement.id} className="row" data-testid="movement">
              <span>
                <span className="muted">{formatGardenDate(movement.occurredOn, locale)}</span>{' '}
                {movementLabel(movement, t)}
                {movement.eventId && (
                  <span className="badge">{t('stock.history.fromCultivation')}</span>
                )}
                {movement.kind === 'relocate' && (
                  <span>
                    {' '}
                    {fill(t('stock.history.relocated'), {
                      from: placeName(movement.fromLocationId),
                      to: placeName(movement.toLocationId),
                    })}
                  </span>
                )}
                {movement.note && <span className="muted"> – {movement.note}</span>}
                {reversed.has(movement.id) && (
                  <span className="badge">{t('stock.history.reversed')}</span>
                )}
                {movement.unit !== entry.lot.unit && (
                  <span className="badge badge--warning">{t('stock.history.otherUnit')}</span>
                )}
              </span>
              <span className="row-end">
                <strong>{formatMovementAmount(movement, locale)}</strong>
                {!props.readOnly &&
                  movement.kind !== 'relocate' &&
                  movement.amount !== null &&
                  movement.correctsId === null &&
                  !reversed.has(movement.id) && (
                    <button
                      type="button"
                      disabled={action.busy}
                      aria-label={fill(t('stock.history.reverseNamed'), {
                        date: formatGardenDate(movement.occurredOn, locale),
                        amount: formatMovementAmount(movement, locale),
                      })}
                      onClick={() =>
                        void action.run(async () => {
                          await reverseMovement(getRepository(), state.workspaceId, movement.id);
                          return t('stock.history.reverseDone');
                        })
                      }
                    >
                      {t('stock.history.reverse')}
                    </button>
                  )}
              </span>
            </li>
          ))}
        </ul>
      )}
      {action.view('lot-history')}
    </section>
  );
}

function movementLabel(movement: Movement, t: ReturnType<typeof useT>): string {
  if (movement.correctsId !== null) return t('movement.reversal');
  return t(`movement.${movement.kind}`);
}

function Relocate({ entry, state }: { entry: LotView; state: Ready }) {
  const t = useT();
  const [target, setTarget] = useState<string | null>(entry.location?.item.id ?? null);
  const { busy, run, view } = useAction();
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => {
      await relocateLot(getRepository(), state.workspaceId, entry.lot.id, target, gardenDate());
      return t('stock.relocate.done');
    });
  };
  return (
    <section className="card" aria-labelledby="lot-relocate">
      <h2 id="lot-relocate">{t('stock.relocate.heading')}</h2>
      {state.tree.flat.length === 0 ? (
        <p>
          {t('stock.relocate.noLocations')}{' '}
          <a href={hrefFor('locations')}>{t('inventory.locationsLink')}</a>
        </p>
      ) : (
        <form className="inline-form" onSubmit={submit}>
          <LocationSelect
            tree={state.tree}
            value={target}
            onChange={setTarget}
            label={t('stock.relocate.target')}
            testId="lot-relocate-target"
          />
          <button type="submit" disabled={busy || target === entry.lot.locationId}>
            {t('stock.relocate.submit')}
          </button>
        </form>
      )}
      {view('lot-relocate')}
    </section>
  );
}

function GerminationTests(props: { entry: LotView; state: Ready; readOnly: boolean }) {
  const t = useT();
  const [{ locale }] = useDeviceSettings();
  const tests = [...props.entry.tests].sort(
    (a, b) => b.startedOn.localeCompare(a.startedOn) || b.createdAt - a.createdAt,
  );
  return (
    <section className="card" aria-labelledby="lot-germination">
      <h2 id="lot-germination">{t('germination.heading')}</h2>
      <p className="muted">{t('germination.intro')}</p>
      {tests.length === 0 ? (
        <p>{t('germination.none')}</p>
      ) : (
        <ul className="plain-list" data-testid="germination-tests">
          {tests.map((test) => (
            <GerminationItem
              key={test.id}
              test={test}
              workspaceId={props.state.workspaceId}
              locale={locale}
              readOnly={props.readOnly}
            />
          ))}
        </ul>
      )}
      {!props.readOnly && (
        <AddGerminationTest lotId={props.entry.lot.id} workspaceId={props.state.workspaceId} />
      )}
    </section>
  );
}

function GerminationItem(props: {
  test: GerminationTest;
  workspaceId: string;
  locale: Locale;
  readOnly: boolean;
}) {
  const t = useT();
  const { test, locale } = props;
  const resultId = useId();
  const [result, setResult] = useState('');
  const { busy, run, view, fail } = useAction();
  const rate = germinationRate(test);
  const saveResult = (event: FormEvent) => {
    event.preventDefault();
    const value = parseAmount(result);
    if (value === null || !Number.isInteger(value) || value < 0 || value > test.tested) {
      return fail('germination.error.germinated');
    }
    void run(async () => {
      await updateGerminationTest(getRepository(), props.workspaceId, test.id, {
        germinated: value,
      });
      return t('germination.saved');
    });
  };
  return (
    <li className="stack germination" data-testid="germination-test">
      <span>
        <span className="muted">{formatGardenDate(test.startedOn, locale)}</span>{' '}
        {rate === null ? (
          fill(t('germination.pending'), { tested: test.tested })
        ) : (
          <strong>
            {fill(t('germination.result'), {
              rate: formatNumber(rate, locale),
              germinated: test.germinated ?? 0,
              tested: test.tested,
            })}
          </strong>
        )}
        {test.tested < 20 && rate !== null && (
          <span className="muted"> {t('germination.smallSample')}</span>
        )}
        {test.days !== null && (
          <span className="muted"> · {fill(t('unit.days'), { value: test.days })}</span>
        )}
        {test.conditions && <span className="muted"> · {test.conditions}</span>}
      </span>
      {!props.readOnly && (
        <div className="inline-form">
          {rate === null && (
            <form className="inline-form" onSubmit={saveResult}>
              <div className="form-field">
                <label htmlFor={resultId}>{t('germination.field.germinated')}</label>
                <input
                  id={resultId}
                  inputMode="numeric"
                  value={result}
                  onChange={(event) => setResult(event.target.value)}
                  autoComplete="off"
                />
              </div>
              <button type="submit" disabled={busy}>
                {t('germination.saveResult')}
              </button>
            </form>
          )}
          <button
            type="button"
            disabled={busy}
            aria-label={fill(t('germination.deleteNamed'), {
              date: formatGardenDate(test.startedOn, locale),
            })}
            onClick={() =>
              void run(async () => {
                await deleteGerminationTest(getRepository(), props.workspaceId, test.id);
                return t('germination.deleted');
              })
            }
          >
            {t('germination.delete')}
          </button>
        </div>
      )}
      {view(`germination-${test.id}`)}
    </li>
  );
}

function AddGerminationTest(props: { lotId: string; workspaceId: string }) {
  const t = useT();
  const ids = { date: useId(), tested: useId(), germinated: useId(), days: useId(), cond: useId() };
  const [date, setDate] = useState(gardenDate);
  const [tested, setTested] = useState('');
  const [germinated, setGerminated] = useState('');
  const [days, setDays] = useState('');
  const [conditions, setConditions] = useState('');
  const { busy, run, view, fail } = useAction();
  const whole = (text: string) => {
    const value = parseAmount(text);
    return value !== null && Number.isInteger(value) && value >= 0 ? value : null;
  };
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const testedValue = whole(tested);
    if (testedValue === null || testedValue < 1) return fail('germination.error.tested');
    const germinatedValue = germinated.trim() === '' ? null : whole(germinated);
    if (germinated.trim() !== '' && (germinatedValue === null || germinatedValue > testedValue)) {
      return fail('germination.error.germinated');
    }
    const daysValue = days.trim() === '' ? null : whole(days);
    if (days.trim() !== '' && (daysValue === null || daysValue > 365)) {
      return fail('germination.error.days');
    }
    if (date === '') return fail('stock.error.date');
    const ok = await run(async () => {
      await createGerminationTest(getRepository(), props.workspaceId, props.lotId, {
        startedOn: date,
        tested: testedValue,
        germinated: germinatedValue,
        days: daysValue,
        conditions: conditions.trim() === '' ? null : conditions.trim(),
      });
      return t('germination.added');
    });
    if (ok) {
      setTested('');
      setGerminated('');
      setDays('');
      setConditions('');
    }
  };
  return (
    <form className="stack" onSubmit={(event) => void submit(event)} data-testid="germination-add">
      <h3>{t('germination.add.heading')}</h3>
      <div className="inline-form">
        <div className="form-field">
          <label htmlFor={ids.date}>{t('germination.field.startedOn')}</label>
          <input
            id={ids.date}
            type="date"
            value={date}
            onChange={(event) => setDate(event.target.value)}
          />
        </div>
        <div className="form-field">
          <label htmlFor={ids.tested}>{t('germination.field.tested')}</label>
          <input
            id={ids.tested}
            inputMode="numeric"
            value={tested}
            onChange={(event) => setTested(event.target.value)}
            autoComplete="off"
          />
        </div>
        <div className="form-field">
          <label htmlFor={ids.germinated}>{t('germination.field.germinatedOptional')}</label>
          <input
            id={ids.germinated}
            inputMode="numeric"
            value={germinated}
            onChange={(event) => setGerminated(event.target.value)}
            autoComplete="off"
          />
        </div>
        <div className="form-field">
          <label htmlFor={ids.days}>{t('germination.field.days')}</label>
          <input
            id={ids.days}
            inputMode="numeric"
            value={days}
            onChange={(event) => setDays(event.target.value)}
            autoComplete="off"
          />
        </div>
      </div>
      <div className="form-field">
        <label htmlFor={ids.cond}>{t('germination.field.conditions')}</label>
        <input
          id={ids.cond}
          value={conditions}
          onChange={(event) => setConditions(event.target.value)}
          maxLength={500}
          autoComplete="off"
        />
      </div>
      <div className="actions">
        <button type="submit" disabled={busy}>
          {t('germination.add.submit')}
        </button>
      </div>
      {view('germination-add')}
    </form>
  );
}

type TriState = '' | 'yes' | 'no';
const toTri = (value: boolean | null): TriState => (value === null ? '' : value ? 'yes' : 'no');
const fromTri = (value: TriState) => (value === '' ? null : value === 'yes');

function EditLot({ entry, state }: { entry: LotView; state: Ready }) {
  const t = useT();
  const { lot } = entry;
  const booked = entry.movements.some((movement) => movement.kind !== 'relocate');
  const [open, setOpen] = useState(false);
  const [plantRef, setPlantRef] = useState(lot.plantRef);
  const [text, setText] = useState({
    label: lot.label ?? '',
    supplier: lot.supplier ?? '',
    productCode: lot.productCode ?? '',
    purchaseYear: lot.purchaseYear?.toString() ?? '',
    harvestYear: lot.harvestYear?.toString() ?? '',
    bestBeforeYear: lot.bestBeforeYear?.toString() ?? '',
    price: lot.price === null ? '' : lot.price.toString().replace('.', ','),
    manufacturerGermination: lot.manufacturerGermination?.toString() ?? '',
    note: lot.note ?? '',
  });
  const [materialType, setMaterialType] = useState<MaterialType>(lot.materialType);
  const [unit, setUnit] = useState<Unit>(lot.unit);
  const [organic, setOrganic] = useState<TriState>(toTri(lot.organic));
  const [hybrid, setHybrid] = useState<TriState>(toTri(lot.hybrid));
  const { busy, run, view, fail } = useAction();
  const fieldIds = {
    label: useId(),
    supplier: useId(),
    productCode: useId(),
    purchaseYear: useId(),
    harvestYear: useId(),
    bestBeforeYear: useId(),
    price: useId(),
    manufacturerGermination: useId(),
    note: useId(),
    material: useId(),
    unit: useId(),
    organic: useId(),
    hybrid: useId(),
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const optional = (value: string) => (value.trim() === '' ? null : value.trim());
    const year = (value: string) => {
      if (value.trim() === '') return null;
      const number = parseAmount(value);
      return number !== null && Number.isInteger(number) && number >= 1900 && number <= 2200
        ? number
        : Number.NaN;
    };
    const years = {
      purchaseYear: year(text.purchaseYear),
      harvestYear: year(text.harvestYear),
      bestBeforeYear: year(text.bestBeforeYear),
    };
    if (Object.values(years).some((value) => Number.isNaN(value))) return fail('lot.error.year');
    const price = text.price.trim() === '' ? null : parseAmount(text.price);
    if (text.price.trim() !== '' && (price === null || price < 0)) return fail('lot.error.price');
    const manufacturer =
      text.manufacturerGermination.trim() === '' ? null : parseAmount(text.manufacturerGermination);
    if (
      text.manufacturerGermination.trim() !== '' &&
      (manufacturer === null ||
        !Number.isInteger(manufacturer) ||
        manufacturer < 1 ||
        manufacturer > 100)
    ) {
      return fail('lot.error.manufacturerGermination');
    }
    const label = optional(text.label);
    if (plantRef === null && label === null) return fail('lot.error.name');
    const changes: Partial<LotFields> = {
      plantRef,
      label,
      materialType,
      supplier: optional(text.supplier),
      productCode: optional(text.productCode),
      ...years,
      organic: fromTri(organic),
      hybrid: fromTri(hybrid),
      price,
      manufacturerGermination: manufacturer,
      note: optional(text.note),
      ...(booked ? {} : { unit }),
    };
    const ok = await run(async () => {
      await updateLot(getRepository(), state.workspaceId, lot.id, changes);
      return t('lot.saved');
    });
    if (ok) setOpen(false);
  };

  const textField = (field: keyof typeof text, label: string, numeric = false) => (
    <div className="form-field" data-field={field}>
      <label htmlFor={fieldIds[field]}>{label}</label>
      <input
        id={fieldIds[field]}
        value={text[field]}
        inputMode={numeric ? 'decimal' : undefined}
        onChange={(event) => setText((current) => ({ ...current, [field]: event.target.value }))}
        maxLength={field === 'note' ? 2000 : 200}
        autoComplete="off"
      />
    </div>
  );
  const triField = (
    id: string,
    label: string,
    value: TriState,
    onChange: (value: TriState) => void,
  ) => (
    <div className="form-field">
      <label htmlFor={id}>{label}</label>
      <select id={id} value={value} onChange={(event) => onChange(event.target.value as TriState)}>
        <option value="">{t('lot.unknown')}</option>
        <option value="yes">{t('lot.yes')}</option>
        <option value="no">{t('lot.no')}</option>
      </select>
    </div>
  );

  return (
    <section className="card" aria-labelledby="lot-edit">
      <h2 id="lot-edit">{t('lot.edit.heading')}</h2>
      {!open ? (
        <button type="button" onClick={() => setOpen(true)}>
          {t('lot.edit.open')}
        </button>
      ) : (
        <form className="stack" onSubmit={(event) => void submit(event)} data-testid="lot-edit">
          <PlantSelect library={state.library} value={plantRef} onChange={setPlantRef} />
          {textField('label', t('lot.field.label'))}
          <div className="inline-form">
            <div className="form-field">
              <label htmlFor={fieldIds.material}>{t('lot.field.materialType')}</label>
              <select
                id={fieldIds.material}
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
              <label htmlFor={fieldIds.unit}>{t('lot.field.unit')}</label>
              <select
                id={fieldIds.unit}
                value={unit}
                disabled={booked}
                aria-describedby={booked ? `${fieldIds.unit}-hint` : undefined}
                onChange={(event) => setUnit(event.target.value as Unit)}
              >
                {units.map((option) => (
                  <option key={option} value={option}>
                    {t(`unitName.${option}`)}
                  </option>
                ))}
              </select>
              {booked && (
                <p id={`${fieldIds.unit}-hint`} className="muted">
                  {t('lot.unitLocked')}
                </p>
              )}
            </div>
          </div>
          {textField('supplier', t('lot.field.supplier'))}
          {textField('productCode', t('lot.field.productCode'))}
          <div className="inline-form">
            {textField('purchaseYear', t('lot.field.purchaseYear'), true)}
            {textField('harvestYear', t('lot.field.harvestYear'), true)}
            {textField('bestBeforeYear', t('lot.field.bestBeforeYear'), true)}
          </div>
          <div className="inline-form">
            {triField(fieldIds.organic, t('lot.field.organic'), organic, setOrganic)}
            {triField(fieldIds.hybrid, t('lot.field.hybrid'), hybrid, setHybrid)}
            {textField('price', t('lot.field.priceEur'), true)}
          </div>
          {textField('manufacturerGermination', t('lot.field.manufacturerGermination'), true)}
          {textField('note', t('lot.field.note'))}
          <div className="actions">
            <button type="submit" className="primary" disabled={busy}>
              {t('lot.edit.save')}
            </button>
            <button type="button" onClick={() => setOpen(false)}>
              {t('plant.cancel')}
            </button>
          </div>
        </form>
      )}
      {view('lot-edit')}
    </section>
  );
}

function DeleteLot({ entry, state }: { entry: LotView; state: Ready }) {
  const t = useT();
  const [confirming, setConfirming] = useState(false);
  const action = useAction();
  return (
    <section className="card" aria-labelledby="lot-delete">
      <h2 id="lot-delete">{t('lot.delete.heading')}</h2>
      {confirming ? (
        <div className="confirm" role="group" aria-label={t('lot.delete.heading')}>
          <p>{fill(t('lot.delete.confirm'), { name: entry.name })}</p>
          <div className="actions">
            <button
              type="button"
              className="danger"
              disabled={action.busy}
              onClick={() =>
                void action.run(async () => {
                  await deleteLot(getRepository(), state.workspaceId, entry.lot.id);
                  window.location.hash = hrefFor('inventory');
                  return t('lot.delete.done');
                })
              }
            >
              {t('lot.delete.yes')}
            </button>
            <button type="button" onClick={() => setConfirming(false)}>
              {t('plant.cancel')}
            </button>
          </div>
        </div>
      ) : (
        <button type="button" onClick={() => setConfirming(true)}>
          {fill(t('lot.delete.button'), { name: entry.name })}
        </button>
      )}
      {action.view('lot-delete')}
    </section>
  );
}

/** Mindestbestand (B8) für diese Charge und, falls eine Pflanze gewählt ist, für alle ihre Chargen. */
function MinimumStock({ entry, state }: { entry: LotView; state: Ready }) {
  const t = useT();
  const { lot } = entry;
  const unit = lot.unit;
  const plant = lot.plantRef ? state.library.byRef.get(lot.plantRef) : undefined;
  const ruleFor = (match: (rule: Ready['rules'][number]) => boolean) =>
    state.rules.find((rule) => rule.unit === unit && match(rule))?.minimum ?? null;
  return (
    <section className="card" aria-labelledby="lot-minimum">
      <h2 id="lot-minimum">{t('minimum.heading')}</h2>
      <p className="muted">{t('minimum.intro')}</p>
      <MinimumForm
        label={fill(t('minimum.lot'), { unit: t(`unitName.${unit}`) })}
        current={ruleFor((rule) => rule.lotId === lot.id)}
        unit={unit}
        testId="minimum-lot"
        save={(minimum) =>
          setStockRule(getRepository(), state.workspaceId, { lotId: lot.id }, unit, minimum)
        }
      />
      {lot.plantRef && plant && !plant.deleted && (
        <MinimumForm
          label={fill(t('minimum.plant'), {
            name: plant.values.name ?? '',
            unit: t(`unitName.${unit}`),
          })}
          current={ruleFor((rule) => rule.lotId === null && rule.plantRef === lot.plantRef)}
          unit={unit}
          testId="minimum-plant"
          save={(minimum) =>
            setStockRule(
              getRepository(),
              state.workspaceId,
              { plantRef: lot.plantRef ?? '' },
              unit,
              minimum,
            )
          }
        />
      )}
    </section>
  );
}

function MinimumForm(props: {
  label: string;
  current: number | null;
  unit: Unit;
  testId: string;
  save: (minimum: number | null) => Promise<void>;
}) {
  const t = useT();
  const id = useId();
  const [{ locale }] = useDeviceSettings();
  const [text, setText] = useState(
    props.current === null ? '' : formatNumber(props.current, locale),
  );
  const { busy, run, view, fail } = useAction();
  const submit = (event: FormEvent) => {
    event.preventDefault();
    let minimum: number | null = null;
    if (text.trim() !== '') {
      minimum = parseAmount(text);
      if (minimum === null || minimum <= 0) return fail('stock.error.amount');
      if (wholeUnits.includes(props.unit) && !Number.isInteger(minimum)) {
        return fail('stock.error.whole');
      }
    }
    void run(async () => {
      await props.save(minimum);
      return minimum === null ? t('minimum.removed') : t('minimum.saved');
    });
  };
  return (
    <form className="inline-form" onSubmit={submit} data-testid={props.testId}>
      <div className="form-field">
        <label htmlFor={id}>{props.label}</label>
        <input
          id={id}
          inputMode="decimal"
          value={text}
          onChange={(event) => setText(event.target.value)}
          aria-describedby={`${id}-hint`}
          autoComplete="off"
        />
        <span id={`${id}-hint`} className="muted">
          {t('minimum.hint')}
        </span>
      </div>
      <button type="submit" disabled={busy}>
        {t('minimum.save')}
      </button>
      {view(props.testId)}
    </form>
  );
}
