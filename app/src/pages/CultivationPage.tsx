import { useId, useMemo, useState, type FormEvent } from 'react';
import { startCultivation, type StartInput } from '../cultivation/actions';
import type { GroupStatus } from '../cultivation/lifecycle';
import { followUpsFor, useCultivation, type GroupView } from '../cultivation/useCultivation';
import { getRepository } from '../data/instance';
import { fill } from '../i18n';
import { gardenDate } from '../inventory/actions';
import { formatGardenDate, formatStock, parseAmount } from '../inventory/format';
import type { LotView } from '../inventory/useInventory';
import { hashParams, hrefForGroup } from '../router';
import { useDeviceSettings } from '../settings';
import { Heading, useT } from '../ui';
import { GardenTabs } from './GardenTabs';
import { LocationSelect, PlantSelect } from './InventoryFields';
import { useAction } from './useAction';

type Ready = Extract<ReturnType<typeof useCultivation>, { status: 'ready' }>;

/** Anbau (0.3 Schritt 2): Gruppen mit Status und Anzahl, Anbau beginnen (Aussaat bucht ab). */
export function CultivationPage() {
  const t = useT();
  const state = useCultivation();
  return (
    <>
      <GardenTabs current="garden" />
      <section className="card">
        <Heading>{t('cultivation.heading')}</Heading>
        <p className="muted">{t('cultivation.intro')}</p>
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
      {state.status === 'ready' && (
        <>
          <GroupList state={state} />
          <StartForm state={state} />
        </>
      )}
    </>
  );
}

export function GroupFacts({ entry }: { entry: GroupView }) {
  const t = useT();
  const [{ locale }] = useDeviceSettings();
  const { summary } = entry;
  return (
    <>
      <span className={`badge status-${summary.status}`}>
        {t(`cultivation.status.${summary.status}`)}
      </span>
      {summary.count !== null && (
        <span>
          {' '}
          {fill(t(summary.approximate ? 'cultivation.countApprox' : 'cultivation.count'), {
            count: summary.count,
          })}
        </span>
      )}
      {entry.area && <span className="muted"> · {entry.area.path.join(' / ')}</span>}
      {summary.startedOn && (
        <span className="muted">
          {' '}
          · {fill(t('cultivation.since'), { date: formatGardenDate(summary.startedOn, locale) })}
        </span>
      )}
    </>
  );
}

type Filter = 'active' | 'closed' | 'all';

function GroupList({ state }: { state: Ready }) {
  const t = useT();
  const filterId = useId();
  const [filter, setFilter] = useState<Filter>('active');
  const closed = (status: GroupStatus) => status === 'closed';
  const shown = state.groups.filter((entry) =>
    filter === 'all' ? true : (filter === 'closed') === closed(entry.summary.status),
  );
  return (
    <section className="card" aria-labelledby="group-list">
      <h2 id="group-list">{fill(t('cultivation.list'), { count: shown.length })}</h2>
      <div className="form-field">
        <label htmlFor={filterId}>{t('cultivation.filter')}</label>
        <select
          id={filterId}
          value={filter}
          onChange={(event) => setFilter(event.target.value as Filter)}
        >
          <option value="active">{t('cultivation.filter.active')}</option>
          <option value="closed">{t('cultivation.filter.closed')}</option>
          <option value="all">{t('cultivation.filter.all')}</option>
        </select>
      </div>
      {shown.length === 0 ? (
        <p>{t('cultivation.empty')}</p>
      ) : (
        <ul className="plain-list" data-testid="groups">
          {shown.map((entry) => (
            <li key={entry.group.id} className="stack" data-testid="group">
              <a href={hrefForGroup(entry.group.id)}>
                <strong>{entry.name}</strong>
              </a>
              <span>
                <GroupFacts entry={entry} />
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Charge zur Auswahl: Name, Bestand. */
export function LotSelect(props: {
  lots: readonly LotView[];
  value: string | null;
  onChange: (value: string | null) => void;
  label: string;
}) {
  const t = useT();
  const [{ locale }] = useDeviceSettings();
  const id = useId();
  return (
    <div className="form-field">
      <label htmlFor={id}>{props.label}</label>
      <select
        id={id}
        value={props.value ?? ''}
        onChange={(event) => props.onChange(event.target.value || null)}
      >
        <option value="">{t('cultivation.lotNone')}</option>
        {props.lots.map((entry) => (
          <option key={entry.lot.id} value={entry.lot.id}>
            {entry.name} ({formatStock(entry.stock, locale)})
          </option>
        ))}
      </select>
    </div>
  );
}

function StartForm({ state }: { state: Ready }) {
  const t = useT();
  const { inventory } = state;
  // Vorauswahl aus der Adresse: Charge („Aus dieser Charge aussäen“) oder Pflanze (Empfehlung).
  const preselected = useMemo(() => {
    const params = hashParams();
    const id = params.get('charge');
    const ref = params.get('pflanze');
    return {
      lotId: id && inventory.lotById.get(id)?.lot.deletedAt === null ? id : null,
      plantRef: ref && inventory.library.byRef.has(ref) ? ref : null,
    };
  }, [inventory.lotById, inventory.library]);
  const ids = { label: useId(), start: useId(), date: useId(), count: useId(), amount: useId() };
  const approxId = useId();
  const [lotId, setLotId] = useState<string | null>(preselected.lotId);
  const lot = lotId ? inventory.lotById.get(lotId) : undefined;
  const [plantRef, setPlantRef] = useState<string | null>(
    lot?.lot.plantRef ?? preselected.plantRef,
  );
  const [followUps, setFollowUps] = useState(true);
  const followId = useId();
  const [label, setLabel] = useState('');
  const [start, setStart] = useState<StartInput['start']>('sow-indoor');
  const [date, setDate] = useState(gardenDate());
  const [count, setCount] = useState('');
  const [approximate, setApproximate] = useState(false);
  const [areaId, setAreaId] = useState<string | null>(null);
  const [lotAmount, setLotAmount] = useState('');
  const { busy, run, view, fail } = useAction();
  const [created, setCreated] = useState<{ id: string; name: string } | null>(null);

  // Chargen passend zur Pflanze (Sorten einer Art eingeschlossen); ohne Pflanze alle.
  const lots = inventory.lots.filter((entry) => {
    if (plantRef === null) return true;
    const ref = entry.lot.plantRef;
    return ref === plantRef || (ref && inventory.library.byRef.get(ref)?.parentRef === plantRef);
  });
  const needsAmount = lot !== undefined && lot.lot.unit !== 'piece' && lot.lot.unit !== 'unknown';

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setCreated(null);
    const parsedCount = count.trim() === '' ? null : parseAmount(count);
    if (parsedCount !== null && (!Number.isInteger(parsedCount) || parsedCount < 0)) {
      return fail('cultivation.error.count');
    }
    if (count.trim() !== '' && parsedCount === null) return fail('cultivation.error.count');
    const amount = lotAmount.trim() === '' ? null : parseAmount(lotAmount);
    if (needsAmount && (amount === null || amount <= 0)) return fail('cultivation.error.amount');
    const ok = await run(async () => {
      const group = await startCultivation(
        getRepository(),
        state.workspaceId,
        {
          plantRef,
          label: label.trim() || null,
          areaId,
          start,
          occurredOn: date,
          count: parsedCount,
          approximate,
          lotId: start === 'planned' ? null : lotId,
          lotAmount: needsAmount ? amount : null,
          note: null,
        },
        followUps
          ? followUpsFor(
              inventory.library,
              plantRef ?? lot?.lot.plantRef ?? null,
              state.disabledSequences,
            )
          : null,
      );
      const name =
        (plantRef && inventory.library.byRef.get(plantRef)?.values.name) ||
        label.trim() ||
        lot?.name ||
        '?';
      setCreated({ id: group.id, name });
      return fill(t('cultivation.started'), { name });
    });
    if (ok) {
      setCount('');
      setLabel('');
      setLotAmount('');
    }
  };

  return (
    <section className="card" aria-labelledby="group-start">
      <h2 id="group-start">{t('cultivation.start.heading')}</h2>
      <form className="stack" onSubmit={(event) => void submit(event)} data-testid="group-start">
        <div className="inline-form">
          <PlantSelect
            library={inventory.library}
            value={plantRef}
            onChange={(value) => {
              setPlantRef(value);
              setLotId(null);
            }}
          />
          <div className="form-field">
            <label htmlFor={ids.label}>{t('cultivation.label')}</label>
            <input
              id={ids.label}
              value={label}
              onChange={(event) => setLabel(event.target.value)}
              maxLength={200}
              autoComplete="off"
            />
          </div>
        </div>
        <div className="inline-form">
          <div className="form-field">
            <label htmlFor={ids.start}>{t('cultivation.start')}</label>
            <select
              id={ids.start}
              value={start}
              onChange={(event) => setStart(event.target.value as StartInput['start'])}
            >
              {(['sow-indoor', 'sow-direct', 'plant-out', 'planned'] as const).map((value) => (
                <option key={value} value={value}>
                  {t(`cultivation.start.${value}`)}
                </option>
              ))}
            </select>
          </div>
          <div className="form-field">
            <label htmlFor={ids.date}>{t('stock.book.date')}</label>
            <input
              id={ids.date}
              type="date"
              value={date}
              onChange={(event) => setDate(event.target.value)}
            />
          </div>
          <div className="form-field">
            <label htmlFor={ids.count}>{t('cultivation.countField')}</label>
            <input
              id={ids.count}
              inputMode="numeric"
              value={count}
              onChange={(event) => setCount(event.target.value)}
              size={6}
            />
          </div>
          <div className="check">
            <input
              id={approxId}
              type="checkbox"
              checked={approximate}
              onChange={(event) => setApproximate(event.target.checked)}
            />
            <label htmlFor={approxId}>{t('cultivation.approximate')}</label>
          </div>
          <LocationSelect
            tree={state.tree}
            value={areaId}
            onChange={setAreaId}
            label={t('cultivation.area')}
            noneLabel={t('cultivation.areaNone')}
          />
        </div>
        {start !== 'planned' && (
          <div className="inline-form">
            <LotSelect lots={lots} value={lotId} onChange={setLotId} label={t('cultivation.lot')} />
            {needsAmount && lot && (
              <div className="form-field">
                <label htmlFor={ids.amount}>
                  {fill(t('cultivation.lotAmount'), { unit: t(`unitName.${lot.lot.unit}`) })}
                </label>
                <input
                  id={ids.amount}
                  inputMode="decimal"
                  value={lotAmount}
                  onChange={(event) => setLotAmount(event.target.value)}
                  size={6}
                />
              </div>
            )}
          </div>
        )}
        {lot && start !== 'planned' && (
          <p className="muted">
            {lot.lot.unit === 'piece'
              ? t('cultivation.bookingPiece')
              : lot.lot.unit === 'unknown'
                ? t('cultivation.bookingUnknown')
                : t('cultivation.bookingAmount')}
          </p>
        )}
        {start !== 'planned' && (
          <div className="check">
            <input
              id={followId}
              type="checkbox"
              checked={followUps}
              onChange={(event) => setFollowUps(event.target.checked)}
            />
            <label htmlFor={followId}>{t('tasks.followUps')}</label>
          </div>
        )}
        <div className="actions">
          <button type="submit" className="primary" disabled={busy}>
            {t('cultivation.start.submit')}
          </button>
        </div>
      </form>
      {view('group-start')}
      {created && (
        <p>
          <a href={hrefForGroup(created.id)}>
            {fill(t('cultivation.open'), { name: created.name })}
          </a>
        </p>
      )}
    </section>
  );
}
