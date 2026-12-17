import { useId, useState, type FormEvent } from 'react';
import {
  addEvent,
  collectSeed,
  deleteEvent,
  deleteGroup,
  splitGroup,
  updateGroup,
  type EventInput,
} from '../cultivation/actions';
import { formatHarvestTotals, harvestTotals } from '../cultivation/harvest';
import {
  eventIcons,
  harvestQualities,
  harvestUnits,
  harvestUses,
  isPlantEventKind,
  plantEventKinds,
  simpleEventKinds,
  type CultivationEvent,
  type HarvestQuality,
  type HarvestUnit,
  type HarvestUse,
  type SimpleEventKind,
} from '../cultivation/model';
import {
  followUpsFor,
  useCultivation,
  type GroupView,
  type PlantView,
} from '../cultivation/useCultivation';
import { IndividualPlants, PlantChecklist, plantLabel } from './IndividualPlants';
import { TaskItem } from './TaskItem';
import { getRepository } from '../data/instance';
import { fill } from '../i18n';
import { gardenDate } from '../inventory/actions';
import { formatAmount, formatGardenDate, parseAmount } from '../inventory/format';
import { units, type Unit } from '../inventory/model';
import {
  hashParams,
  hrefFor,
  hrefForGroup,
  hrefForHarvest,
  hrefForJournal,
  hrefForLabels,
  hrefForLot,
} from '../router';
import { JournalSection } from './JournalSection';
import { useDeviceSettings } from '../settings';
import { Heading, useT } from '../ui';
import { GroupFacts, LotSelect } from './CultivationPage';
import { LocationSelect } from './InventoryFields';
import { useAction } from './useAction';

type Ready = Extract<ReturnType<typeof useCultivation>, { status: 'ready' }>;

/** Eine Anbaugruppe (0.3 Schritt 2): Zeitleiste der Ereignisse, erfassen, aufteilen, Saatgut. */
export function GroupPage({ groupId }: { groupId: string }) {
  const t = useT();
  const state = useCultivation();
  const entry = state.status === 'ready' ? state.groupById.get(groupId) : undefined;
  return (
    <>
      <p>
        <a href={hrefFor('garden')}>{t('cultivation.back')}</a>
      </p>
      {state.status === 'loading' && (
        <section className="card">
          <Heading>{t('cultivation.heading')}</Heading>
          <p role="status">{t('garden.loading')}</p>
        </section>
      )}
      {state.status === 'error' && (
        <section className="card">
          <Heading>{t('cultivation.heading')}</Heading>
          <p role="alert">{t('garden.loadFailed')}</p>
        </section>
      )}
      {state.status === 'ready' && !entry && (
        <section className="card">
          <Heading>{t('cultivation.notFound')}</Heading>
        </section>
      )}
      {state.status === 'ready' && entry && <GroupDetail state={state} entry={entry} />}
    </>
  );
}

function GroupDetail({ state, entry }: { state: Ready; entry: GroupView }) {
  const t = useT();
  const deleted = entry.group.deletedAt !== null;
  const { summary, group } = entry;
  const origin = group.originLotId ? state.inventory.lotById.get(group.originLotId) : undefined;
  const parent = group.parentGroupId ? state.groupById.get(group.parentGroupId) : undefined;
  return (
    <>
      <section className="card">
        <Heading>{entry.name}</Heading>
        {deleted && <p className="badge badge--warning">{t('cultivation.deleted')}</p>}
        <p data-testid="group-facts">
          <GroupFacts entry={entry} />
        </p>
        {summary.sown !== null && summary.germinated !== null && summary.sown > 0 && (
          <p data-testid="group-germination">
            {fill(t('cultivation.germinationRate'), {
              germinated: summary.germinated,
              sown: summary.sown,
              rate: Math.round((Math.min(summary.germinated, summary.sown) / summary.sown) * 100),
            })}
          </p>
        )}
        {origin && (
          <p>
            {t('cultivation.originLot')} <a href={hrefForLot(origin.lot.id)}>{origin.name}</a>
          </p>
        )}
        {parent && (
          <p>
            {t('cultivation.parentGroup')} <a href={hrefForGroup(parent.group.id)}>{parent.name}</a>
          </p>
        )}
        <HarvestSummary events={entry.events} testId="group-harvest" />
        {group.note && <p className="muted">{group.note}</p>}
        {!deleted && (
          <p>
            <a href={hrefForLabels([group.id, ...entry.plants.map((plant) => plant.plant.id)])}>
              {t('labels.action')}
            </a>
          </p>
        )}
        {!deleted && (
          <QuickActions
            harvest={hrefForHarvest({ groupId: group.id })}
            subject={`group:${group.id}`}
          />
        )}
      </section>
      <IndividualPlants state={state} entry={entry} readOnly={deleted} />
      <GroupTasks state={state} entry={entry} />
      <Timeline state={state} entry={entry} readOnly={deleted} />
      <JournalSection subject={{ kind: 'group', id: group.id }} readOnly={deleted} />
      {!deleted && (
        <>
          <AddEvent state={state} entry={entry} onSeed={focusCollectSeed} />
          <SplitGroup state={state} entry={entry} />
          <CollectSeed state={state} entry={entry} />
          <EditGroup state={state} entry={entry} />
        </>
      )}
    </>
  );
}

/** Schnellaktionen (0.5 Schritt 2): Ernte erfassen, Tagebuch, Messwert, mit vorbelegtem Bezug. */
export function QuickActions({ harvest, subject }: { harvest: string; subject: string | null }) {
  const t = useT();
  return (
    <nav className="actions" aria-label={t('quick.heading')} data-testid="quick-actions">
      <a className="button-link" href={harvest}>
        {t('quick.harvest')}
      </a>
      <a className="button-link" href={hrefForJournal(subject, { write: true })}>
        {t('quick.journal')}
      </a>
      <a className="button-link" href={hrefForJournal(subject, { write: true, measure: true })}>
        {t('quick.measure')}
      </a>
    </nav>
  );
}

/** Erntesummen je Einheit (E7): „Geerntet: ca. 2,35 kg · 12 Stück (3 Ernten)“. */
export function HarvestSummary({
  events,
  testId,
}: {
  events: readonly CultivationEvent[];
  testId: string;
}) {
  const t = useT();
  const [{ locale }] = useDeviceSettings();
  const totals = harvestTotals(events);
  if (totals.harvests === 0) return null;
  const parts = formatHarvestTotals(totals, locale);
  return (
    <p data-testid={testId}>
      {fill(t(parts.length > 0 ? 'harvest.total' : 'harvest.totalNone'), {
        amounts: parts.join(' · '),
        count: totals.harvests,
      })}
    </p>
  );
}

/** Springt zum Formular „Saatgut gewinnen“ (nach einer Ernte mit Verwendung „Saatgut“). */
function focusCollectSeed(): void {
  const input = document.querySelector<HTMLInputElement>('[data-testid="group-seed"] input');
  input?.scrollIntoView({ block: 'center' });
  input?.focus();
}

export function eventDetails(
  event: CultivationEvent,
  state: Ready,
  t: ReturnType<typeof useT>,
  locale: 'de' | 'en',
): string[] {
  const details: string[] = [];
  if (event.count !== null) {
    details.push(
      fill(t(event.approximate ? 'cultivation.countApprox' : 'cultivation.count'), {
        count: event.count,
      }),
    );
  }
  if (event.amount !== null && event.unit) {
    const amount = formatAmount(event.amount, event.unit, locale);
    details.push(event.approximate ? fill(t('stock.approximate'), { value: amount }) : amount);
  }
  if (event.quality) details.push(t(`harvest.quality.${event.quality}`));
  if (event.use) details.push(t(`harvest.use.${event.use}`));
  if (event.areaId) {
    const node = state.tree.byId.get(event.areaId);
    details.push(node ? node.path.join(' / ') : t('cultivation.areaDeleted'));
  }
  if (event.plantIds && event.plantIds.length > 0) {
    const labels = event.plantIds.map((id) => {
      const plant = state.plantById.get(id);
      return plant ? plantLabel(t, plant.plant) : '?';
    });
    details.push(fill(t('individual.inEvent'), { plants: labels.join(', ') }));
  }
  return details;
}

function Timeline({
  state,
  entry,
  readOnly,
}: {
  state: Ready;
  entry: GroupView;
  readOnly: boolean;
}) {
  const t = useT();
  const [{ locale }] = useDeviceSettings();
  const action = useAction();
  const [confirm, setConfirm] = useState<string | null>(null);
  const incoming = [...state.groupById.values()]
    .flatMap((other) => other.events)
    .filter((event) => event.kind === 'split' && event.targetGroupId === entry.group.id);
  return (
    <section className="card" aria-labelledby="group-timeline">
      <h2 id="group-timeline">{t('cultivation.timeline')}</h2>
      {entry.events.length === 0 && incoming.length === 0 ? (
        <p>{t('cultivation.timeline.empty')}</p>
      ) : (
        <ol className="plain-list" data-testid="events">
          {incoming.map((event) => (
            <li key={event.id} className="row" data-testid="event">
              <span>
                <span className="muted">{formatGardenDate(event.occurredOn, locale)}</span>{' '}
                {fill(t('cultivation.splitIn'), { count: event.count ?? 0 })}
              </span>
            </li>
          ))}
          {entry.events.map((event) => {
            const icon = eventIcons[event.kind];
            const label = t(`event.${event.kind}`);
            const date = formatGardenDate(event.occurredOn, locale);
            const target = event.targetGroupId ? state.groupById.get(event.targetGroupId) : null;
            const lot = event.lotId ? state.inventory.lotById.get(event.lotId) : null;
            return (
              <li key={event.id} className="stack" data-testid="event">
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
                    <span className="muted">{date}</span> <strong>{label}</strong>
                    {eventDetails(event, state, t, locale).map((detail) => (
                      <span key={detail}> · {detail}</span>
                    ))}
                    {lot && (
                      <span>
                        {' · '}
                        <a href={hrefForLot(lot.lot.id)}>
                          {event.kind === 'seed-collect'
                            ? fill(t('cultivation.newLot'), { name: lot.name })
                            : fill(t('cultivation.fromLot'), { name: lot.name })}
                        </a>
                      </span>
                    )}
                    {target && (
                      <span>
                        {' · '}
                        <a href={hrefForGroup(target.group.id)}>{target.name}</a>
                      </span>
                    )}
                    {event.note && <span className="muted"> – {event.note}</span>}
                  </span>
                  {!readOnly && event.kind !== 'split' && confirm !== event.id && (
                    <button
                      type="button"
                      aria-label={fill(t('cultivation.event.deleteNamed'), { label, date })}
                      onClick={() => setConfirm(event.id)}
                    >
                      {t('locations.delete')}
                    </button>
                  )}
                </span>
                {confirm === event.id && (
                  <div className="confirm" role="group" aria-label={t('locations.delete')}>
                    <p>
                      {event.lotId && event.kind !== 'seed-collect'
                        ? t('cultivation.event.deleteBooked')
                        : t('cultivation.event.deleteConfirm')}
                    </p>
                    <div className="actions">
                      <button
                        type="button"
                        className="danger"
                        disabled={action.busy}
                        onClick={() =>
                          void action
                            .run(async () => {
                              await deleteEvent(getRepository(), state.workspaceId, event.id);
                              return fill(t('cultivation.event.deleted'), { label });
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
      {action.view('events')}
    </section>
  );
}

const countedKinds = [
  'sow-indoor',
  'sow-direct',
  'germination',
  'prick-out',
  'plant-out',
  'loss',
] as const satisfies readonly SimpleEventKind[];
type CountedKind = (typeof countedKinds)[number];
const isCounted = (kind: SimpleEventKind): kind is CountedKind =>
  (countedKinds as readonly SimpleEventKind[]).includes(kind);

/**
 * Ereignis erfassen: für die Gruppe, bei einzeln geführten Gruppen wahlweise für ausgewählte
 * Pflanzen (0.4, E2), oder auf der Seite einer Pflanze nur für diese (`plant`).
 */
export function AddEvent({
  state,
  entry,
  plant,
  initialKind,
  onSeed,
}: {
  state: Ready;
  entry: GroupView;
  plant?: PlantView | undefined;
  /** Vorgewählte Art (Schnellaktion „Ernte erfassen“). */
  initialKind?: SimpleEventKind;
  /** Nach einer Ernte für Saatgut: zum Formular „Saatgut gewinnen“; sonst Link zur Gruppe. */
  onSeed?: () => void;
}) {
  const t = useT();
  const ids = {
    kind: useId(),
    date: useId(),
    count: useId(),
    amount: useId(),
    unit: useId(),
    quality: useId(),
    use: useId(),
    note: useId(),
    lotAmount: useId(),
  };
  const harvestApproxId = useId();
  const approxId = useId();
  const targetName = useId();
  const kinds: readonly SimpleEventKind[] = plant ? plantEventKinds : simpleEventKinds;
  const [kind, setKind] = useState<SimpleEventKind>(
    initialKind ?? (plant ? 'water' : 'germination'),
  );
  const [target, setTarget] = useState<'group' | 'plants'>('group');
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [date, setDate] = useState(gardenDate());
  const [count, setCount] = useState('');
  const [approximate, setApproximate] = useState(false);
  const [amount, setAmount] = useState('');
  const [unit, setUnit] = useState<HarvestUnit>('piece');
  const [quality, setQuality] = useState<HarvestQuality | ''>('');
  const [use, setUse] = useState<HarvestUse | ''>('');
  const [harvestApprox, setHarvestApprox] = useState(false);
  const [seedHint, setSeedHint] = useState(false);
  const [areaId, setAreaId] = useState<string | null>(null);
  const [lotId, setLotId] = useState<string | null>(null);
  const [lotAmount, setLotAmount] = useState('');
  const [note, setNote] = useState('');
  const [followUps, setFollowUps] = useState(true);
  const followId = useId();
  const { busy, run, view, fail } = useAction();
  const living = entry.plants.filter((view) => view.state.status === 'alive');
  // Auswahl einzelner Pflanzen: nur bei einzeln geführten Gruppen; ein Verlust nennt immer Pflanzen.
  const canChoose = !plant && living.length > 0 && isPlantEventKind(kind);
  const forPlants = plant !== undefined || (canChoose && (kind === 'loss' || target === 'plants'));
  const counted = isCounted(kind) && !forPlants;
  const withArea = kind === 'prick-out' || kind === 'plant-out';
  const withLot =
    !forPlants && (kind === 'sow-indoor' || kind === 'sow-direct' || kind === 'plant-out');
  const lot = lotId ? state.inventory.lotById.get(lotId) : undefined;
  const needsAmount = lot !== undefined && lot.lot.unit !== 'piece' && lot.lot.unit !== 'unknown';
  const plantRef = entry.group.plantRef;
  const lots = state.inventory.lots.filter(
    (candidate) =>
      plantRef === null ||
      candidate.lot.plantRef === plantRef ||
      state.inventory.library.byRef.get(candidate.lot.plantRef ?? '')?.parentRef === plantRef,
  );

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const parsedCount = count.trim() === '' ? null : parseAmount(count);
    if (count.trim() !== '' && (parsedCount === null || !Number.isInteger(parsedCount))) {
      return fail('cultivation.error.count');
    }
    if ((kind === 'germination' || (kind === 'loss' && !forPlants)) && parsedCount === null) {
      return fail('cultivation.error.countRequired');
    }
    const plantIds = plant ? [plant.plant.id] : forPlants ? [...selected] : null;
    if (plantIds !== null && plantIds.length === 0) return fail('individual.error.select');
    const parsedAmount = amount.trim() === '' ? null : parseAmount(amount);
    if (
      kind === 'harvest' &&
      amount.trim() !== '' &&
      !(parsedAmount !== null && parsedAmount > 0)
    ) {
      return fail('stock.error.amount');
    }
    const booked = lotAmount.trim() === '' ? null : parseAmount(lotAmount);
    if (withLot && needsAmount && !(booked !== null && booked > 0)) {
      return fail('cultivation.error.amount');
    }
    const input: EventInput = {
      kind,
      occurredOn: date,
      count: counted ? parsedCount : null,
      approximate: kind === 'harvest' ? harvestApprox : approximate,
      amount: kind === 'harvest' ? parsedAmount : null,
      unit: kind === 'harvest' ? unit : null,
      quality: kind === 'harvest' && quality !== '' ? quality : null,
      use: kind === 'harvest' && use !== '' ? use : null,
      areaId: withArea ? areaId : null,
      lotId: withLot ? lotId : null,
      lotAmount: withLot && needsAmount ? booked : null,
      note: note.trim() || null,
      plantIds,
    };
    setSeedHint(false);
    const ok = await run(async () => {
      await addEvent(
        getRepository(),
        state.workspaceId,
        entry.group.id,
        input,
        followUps
          ? followUpsFor(state.inventory.library, entry.group.plantRef, state.disabledSequences)
          : null,
      );
      return fill(t('cultivation.event.added'), { label: t(`event.${kind}`) });
    });
    if (ok) {
      setSeedHint(kind === 'harvest' && use === 'seed');
      setCount('');
      setAmount('');
      setHarvestApprox(false);
      setNote('');
      setLotAmount('');
      setSelected(new Set());
    }
  };

  return (
    <section className="card" aria-labelledby="event-add">
      <h2 id="event-add">
        {plant ? t('individual.event.heading') : t('cultivation.event.heading')}
      </h2>
      <form className="stack" onSubmit={(event) => void submit(event)} data-testid="event-add">
        <div className="inline-form">
          <div className="form-field">
            <label htmlFor={ids.kind}>{t('cultivation.event.kind')}</label>
            <select
              id={ids.kind}
              value={kind}
              onChange={(event) => setKind(event.target.value as SimpleEventKind)}
            >
              {kinds.map((value) => (
                <option key={value} value={value}>
                  {t(`event.${value}`)}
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
          {counted && (
            <>
              <div className="form-field">
                <label htmlFor={ids.count}>{t(`cultivation.countFor.${kind}`)}</label>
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
            </>
          )}
          {withArea && (
            <LocationSelect
              tree={state.tree}
              value={areaId}
              onChange={setAreaId}
              label={t('cultivation.area')}
              noneLabel={t('cultivation.areaKeep')}
            />
          )}
          {kind === 'harvest' && (
            <>
              <div className="form-field">
                <label htmlFor={ids.amount}>{t('cultivation.harvestAmount')}</label>
                <input
                  id={ids.amount}
                  inputMode="decimal"
                  value={amount}
                  onChange={(event) => setAmount(event.target.value)}
                  size={6}
                />
              </div>
              <div className="form-field">
                <label htmlFor={ids.unit}>{t('cultivation.harvestUnit')}</label>
                <select
                  id={ids.unit}
                  value={unit}
                  onChange={(event) => setUnit(event.target.value as HarvestUnit)}
                >
                  {harvestUnits.map((value) => (
                    <option key={value} value={value}>
                      {t(`unitName.${value}`)}
                    </option>
                  ))}
                </select>
              </div>
              <div className="check">
                <input
                  id={harvestApproxId}
                  type="checkbox"
                  checked={harvestApprox}
                  onChange={(event) => setHarvestApprox(event.target.checked)}
                />
                <label htmlFor={harvestApproxId}>{t('cultivation.approximate')}</label>
              </div>
              <div className="form-field">
                <label htmlFor={ids.quality}>{t('harvest.quality')}</label>
                <select
                  id={ids.quality}
                  value={quality}
                  onChange={(event) => setQuality(event.target.value as HarvestQuality | '')}
                >
                  <option value="">{t('harvest.notGiven')}</option>
                  {harvestQualities.map((value) => (
                    <option key={value} value={value}>
                      {t(`harvest.quality.${value}`)}
                    </option>
                  ))}
                </select>
              </div>
              <div className="form-field">
                <label htmlFor={ids.use}>{t('harvest.use')}</label>
                <select
                  id={ids.use}
                  value={use}
                  onChange={(event) => setUse(event.target.value as HarvestUse | '')}
                >
                  <option value="">{t('harvest.notGiven')}</option>
                  {harvestUses.map((value) => (
                    <option key={value} value={value}>
                      {t(`harvest.use.${value}`)}
                    </option>
                  ))}
                </select>
              </div>
            </>
          )}
        </div>
        {canChoose && kind !== 'loss' && (
          <fieldset className="choice">
            <legend>{t('individual.for')}</legend>
            {(['group', 'plants'] as const).map((option) => (
              <label key={option}>
                <input
                  type="radio"
                  name={targetName}
                  value={option}
                  checked={target === option}
                  onChange={() => setTarget(option)}
                />
                {t(`individual.for.${option}`)}
              </label>
            ))}
          </fieldset>
        )}
        {canChoose && kind === 'loss' && <p className="muted">{t('individual.lossHint')}</p>}
        {canChoose && forPlants && (
          <PlantChecklist
            plants={living}
            selected={selected}
            onChange={setSelected}
            legend={t('individual.select')}
          />
        )}
        {withLot && (
          <div className="inline-form">
            <LotSelect lots={lots} value={lotId} onChange={setLotId} label={t('cultivation.lot')} />
            {needsAmount && lot && (
              <div className="form-field">
                <label htmlFor={ids.lotAmount}>
                  {fill(t('cultivation.lotAmount'), { unit: t(`unitName.${lot.lot.unit}`) })}
                </label>
                <input
                  id={ids.lotAmount}
                  inputMode="decimal"
                  value={lotAmount}
                  onChange={(event) => setLotAmount(event.target.value)}
                  size={6}
                />
              </div>
            )}
          </div>
        )}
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
        <div className="check">
          <input
            id={followId}
            type="checkbox"
            checked={followUps}
            onChange={(event) => setFollowUps(event.target.checked)}
          />
          <label htmlFor={followId}>{t('tasks.followUps')}</label>
        </div>
        <div className="actions">
          <button type="submit" className="primary" disabled={busy}>
            {t('cultivation.event.submit')}
          </button>
        </div>
      </form>
      {view('event-add')}
      {seedHint && (
        <p data-testid="harvest-seed-hint">
          {t('harvest.seedHint')}{' '}
          {onSeed ? (
            <button type="button" onClick={onSeed}>
              {t('harvest.seedAction')}
            </button>
          ) : (
            <a href={`${hrefForGroup(entry.group.id)}?saatgut=1`}>{t('harvest.seedAction')}</a>
          )}
        </p>
      )}
    </section>
  );
}

function SplitGroup({ state, entry }: { state: Ready; entry: GroupView }) {
  const t = useT();
  const ids = { count: useId(), date: useId() };
  const [count, setCount] = useState('');
  const [date, setDate] = useState(gardenDate());
  const [areaId, setAreaId] = useState<string | null>(null);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const { busy, run, view, fail } = useAction();
  const [created, setCreated] = useState<string | null>(null);
  // Einzeln geführt (0.4, E2): Die ausgewählten Pflanzen ziehen in die neue Gruppe um.
  const tracked = entry.plants.length > 0;
  const living = entry.plants.filter((plant) => plant.state.status === 'alive');
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const parsed = tracked ? selected.size : parseAmount(count);
    if (tracked && parsed === 0) return fail('individual.error.select');
    if (parsed === null || !Number.isInteger(parsed) || parsed <= 0) {
      return fail('cultivation.error.countRequired');
    }
    setCreated(null);
    const ok = await run(async () => {
      const group = await splitGroup(getRepository(), state.workspaceId, entry.group.id, {
        count: parsed,
        areaId,
        occurredOn: date,
        plantIds: tracked ? [...selected] : null,
      });
      setCreated(group.id);
      return fill(t('cultivation.split.done'), { count: parsed });
    });
    if (ok) {
      setCount('');
      setSelected(new Set());
    }
  };
  if (tracked && living.length === 0) return null;
  return (
    <section className="card" aria-labelledby="group-split">
      <h2 id="group-split">{t('cultivation.split.heading')}</h2>
      <p className="muted">{t('cultivation.split.intro')}</p>
      <form
        className={tracked ? 'stack' : 'inline-form'}
        onSubmit={(event) => void submit(event)}
        data-testid="group-split"
      >
        {tracked ? (
          <PlantChecklist
            plants={living}
            selected={selected}
            onChange={setSelected}
            legend={t('individual.split.select')}
          />
        ) : (
          <div className="form-field">
            <label htmlFor={ids.count}>{t('cultivation.split.count')}</label>
            <input
              id={ids.count}
              inputMode="numeric"
              value={count}
              onChange={(event) => setCount(event.target.value)}
              size={6}
            />
          </div>
        )}
        <LocationSelect
          tree={state.tree}
          value={areaId}
          onChange={setAreaId}
          label={t('cultivation.area')}
          noneLabel={t('cultivation.areaNone')}
        />
        <div className="form-field">
          <label htmlFor={ids.date}>{t('stock.book.date')}</label>
          <input
            id={ids.date}
            type="date"
            value={date}
            onChange={(event) => setDate(event.target.value)}
          />
        </div>
        <button type="submit" disabled={busy}>
          {t('cultivation.split.submit')}
        </button>
      </form>
      {view('group-split')}
      {created && (
        <p>
          <a href={hrefForGroup(created)}>{t('cultivation.split.open')}</a>
        </p>
      )}
    </section>
  );
}

function CollectSeed({ state, entry }: { state: Ready; entry: GroupView }) {
  const t = useT();
  const ids = { amount: useId(), unit: useId(), date: useId() };
  const [amount, setAmount] = useState('');
  const [unit, setUnit] = useState<Unit>('gram');
  const [date, setDate] = useState(gardenDate());
  const { busy, run, view, fail } = useAction();
  const [lotId, setLotId] = useState<string | null>(null);
  // Von einer Ernte mit Verwendung „Saatgut“ (Seite einer Pflanze): gleich hierher.
  const [focus] = useState(() => hashParams().get('saatgut') === '1');
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const parsed = amount.trim() === '' ? null : parseAmount(amount);
    if (unit !== 'unknown' && !(parsed !== null && parsed > 0)) return fail('stock.error.amount');
    setLotId(null);
    await run(async () => {
      const lot = await collectSeed(getRepository(), state.workspaceId, entry.group.id, {
        occurredOn: date,
        amount: unit === 'unknown' ? null : parsed,
        unit,
      });
      setLotId(lot.id);
      return t('cultivation.seed.done');
    });
  };
  return (
    <section className="card" aria-labelledby="group-seed">
      <h2 id="group-seed">{t('cultivation.seed.heading')}</h2>
      <form
        className="inline-form"
        onSubmit={(event) => void submit(event)}
        data-testid="group-seed"
      >
        <div className="form-field">
          <label htmlFor={ids.amount}>{t('cultivation.seed.amount')}</label>
          <input
            id={ids.amount}
            inputMode="decimal"
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
            size={6}
            disabled={unit === 'unknown'}
            autoFocus={focus}
          />
        </div>
        <div className="form-field">
          <label htmlFor={ids.unit}>{t('cultivation.harvestUnit')}</label>
          <select
            id={ids.unit}
            value={unit}
            onChange={(event) => setUnit(event.target.value as Unit)}
          >
            {units.map((value) => (
              <option key={value} value={value}>
                {t(`unitName.${value}`)}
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
        <button type="submit" disabled={busy}>
          {t('cultivation.seed.submit')}
        </button>
      </form>
      {view('group-seed')}
      {lotId && (
        <p>
          <a href={hrefForLot(lotId)}>{t('cultivation.seed.open')}</a>
        </p>
      )}
    </section>
  );
}

function EditGroup({ state, entry }: { state: Ready; entry: GroupView }) {
  const t = useT();
  const ids = { label: useId(), note: useId() };
  const [mode, setMode] = useState<'view' | 'edit' | 'delete'>('view');
  const [label, setLabel] = useState(entry.group.label ?? '');
  const [areaId, setAreaId] = useState(entry.group.areaId);
  const [note, setNote] = useState(entry.group.note ?? '');
  const { busy, run, view } = useAction();
  const save = async (event: FormEvent) => {
    event.preventDefault();
    const ok = await run(async () => {
      await updateGroup(getRepository(), state.workspaceId, entry.group.id, {
        label: label.trim() || null,
        areaId,
        note: note.trim() || null,
      });
      return t('cultivation.saved');
    });
    if (ok) setMode('view');
  };
  return (
    <section className="card" aria-labelledby="group-edit">
      <h2 id="group-edit">{t('cultivation.edit.heading')}</h2>
      {mode === 'view' && (
        <div className="actions">
          <button type="button" onClick={() => setMode('edit')}>
            {t('cultivation.edit')}
          </button>
          <button type="button" onClick={() => setMode('delete')}>
            {t('cultivation.delete')}
          </button>
        </div>
      )}
      {mode === 'edit' && (
        <form className="stack" onSubmit={(event) => void save(event)}>
          <div className="inline-form">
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
            <LocationSelect
              tree={state.tree}
              value={areaId}
              onChange={setAreaId}
              label={t('cultivation.area')}
              noneLabel={t('cultivation.areaNone')}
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
        <div className="confirm" role="group" aria-label={t('cultivation.delete')}>
          <p>{fill(t('cultivation.deleteConfirm'), { name: entry.name })}</p>
          <div className="actions">
            <button
              type="button"
              className="danger"
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  await deleteGroup(getRepository(), state.workspaceId, entry.group.id);
                  return fill(t('cultivation.deletedNamed'), { name: entry.name });
                }).then((ok) => ok && setMode('view'))
              }
            >
              {t('cultivation.deleteYes')}
            </button>
            <button type="button" onClick={() => setMode('view')}>
              {t('plant.cancel')}
            </button>
          </div>
        </div>
      )}
      {view('group-edit')}
    </section>
  );
}

/** Aufgaben der Gruppe (offene zuerst; erledigte und übersprungene darunter). */
function GroupTasks({ state, entry }: { state: Ready; entry: GroupView }) {
  const t = useT();
  const tasks = state.tasks.filter((view) => view.task.groupId === entry.group.id);
  const open = tasks.filter((view) => view.open);
  const closed = tasks.filter((view) => view.task.status !== 'planned').slice(-5);
  if (tasks.length === 0) return null;
  return (
    <section className="card" aria-labelledby="group-tasks">
      <h2 id="group-tasks">{t('tasks.heading')}</h2>
      {open.length === 0 ? (
        <p>{t('tasks.noneOpen')}</p>
      ) : (
        <ul className="plain-list" data-testid="group-tasks">
          {open.map((view) => (
            <TaskItem
              key={view.task.id}
              view={view}
              workspaceId={state.workspaceId}
              library={state.inventory.library}
              disabledSequences={state.disabledSequences}
              hideGroup
            />
          ))}
        </ul>
      )}
      {closed.length > 0 && (
        <details>
          <summary>{t('tasks.history')}</summary>
          <ul className="plain-list">
            {closed.map((view) => (
              <TaskItem
                key={view.task.id}
                view={view}
                workspaceId={state.workspaceId}
                library={state.inventory.library}
                disabledSequences={state.disabledSequences}
                hideGroup
              />
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
