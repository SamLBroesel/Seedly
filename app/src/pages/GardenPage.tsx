import { useId, useState, type FormEvent } from 'react';
import { getRepository } from '../data/instance';
import { createArea, deleteArea, updateArea } from '../garden/actions';
import { areaKinds, areaSize, type AreaFields, type AreaKind } from '../garden/model';
import { useGarden, type AreaNode } from '../garden/useGarden';
import { fill } from '../i18n';
import { hrefForJournal } from '../router';
import { parseAmount } from '../inventory/format';
import { formatNumber } from '../library/format';
import { lightLevels } from '../library/model';
import { useDeviceSettings } from '../settings';
import { Heading, useT } from '../ui';
import { GardenTabs } from './GardenTabs';
import { LocationSelect } from './InventoryFields';
import { useAction } from './useAction';

type Ready = Extract<ReturnType<typeof useGarden>, { status: 'ready' }>;

/** Gärten und Flächen als Baum (0.3 Schritt 1): anlegen, bearbeiten, verschieben, löschen. */
export function GardenPage() {
  const t = useT();
  const state = useGarden();
  return (
    <>
      <GardenTabs current="areas" />
      <section className="card">
        <Heading>{t('garden.heading')}</Heading>
        <p className="muted">{t('garden.intro')}</p>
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
          <AreaList state={state} />
          <AddArea state={state} />
        </>
      )}
    </>
  );
}

function AreaList({ state }: { state: Ready }) {
  const t = useT();
  return (
    <section className="card" aria-labelledby="area-list">
      <h2 id="area-list">{fill(t('garden.count'), { count: state.tree.flat.length })}</h2>
      {state.tree.flat.length === 0 ? (
        <p>{t('garden.empty')}</p>
      ) : (
        <ul className="plain-list" data-testid="areas">
          {state.tree.flat.map((node) => (
            <AreaItem key={node.item.id} node={node} state={state} />
          ))}
        </ul>
      )}
    </section>
  );
}

/** Kurzbeschreibung: Art, Maße, Licht, geschützt. */
function useAreaFacts() {
  const t = useT();
  const [{ locale }] = useDeviceSettings();
  return (area: AreaFields) => {
    const facts = [t(`area.kind.${area.kind}`)];
    const size = areaSize(area);
    if (area.lengthM !== null && area.widthM !== null && size !== null) {
      facts.push(
        fill(t('garden.dimensions'), {
          length: formatNumber(area.lengthM, locale),
          width: formatNumber(area.widthM, locale),
          size: formatNumber(size, locale),
        }),
      );
    }
    if (area.volumeL !== null) {
      facts.push(fill(t('garden.volumeValue'), { value: formatNumber(area.volumeL, locale) }));
    }
    if (area.light) facts.push(t(`light.${area.light}`));
    if (area.sheltered) facts.push(t('garden.sheltered.yes'));
    return facts.join(' · ');
  };
}

function AreaItem(props: { node: AreaNode; state: Ready }) {
  const t = useT();
  const facts = useAreaFacts();
  const { node, state } = props;
  const area = node.item;
  const [mode, setMode] = useState<'view' | 'edit' | 'delete'>('view');
  const { busy, run, view } = useAction();
  return (
    <li
      className="stack location"
      style={{ marginInlineStart: `${Math.min(node.depth, 6) * 1.25}rem` }}
      data-testid="area"
    >
      <span className="row">
        <span>
          <strong>{area.name}</strong>
          {node.depth > 0 && <span className="muted"> {node.path.slice(0, -1).join(' / ')}</span>}
          {node.cycleBroken && <span className="badge badge--warning">{t('locations.cycle')}</span>}
        </span>
        <span className="muted">{facts(area)}</span>
      </span>
      {area.note && <p className="muted">{area.note}</p>}
      {mode === 'view' && (
        <div className="actions">
          <button
            type="button"
            aria-label={fill(t('locations.editNamed'), { name: area.name })}
            onClick={() => setMode('edit')}
          >
            {t('locations.edit')}
          </button>
          <button
            type="button"
            aria-label={fill(t('locations.deleteNamed'), { name: area.name })}
            onClick={() => setMode('delete')}
          >
            {t('locations.delete')}
          </button>
          <a
            href={hrefForJournal(`area:${area.id}`)}
            aria-label={fill(t('journal.areaLinkNamed'), { name: area.name })}
          >
            {t('journal.areaLink')}
          </a>
        </div>
      )}
      {mode === 'edit' && (
        <AreaForm
          state={state}
          initial={area}
          exclude={state.tree.subtree(area.id)}
          submitLabel={t('locations.save')}
          onCancel={() => setMode('view')}
          onSubmit={async (fields) => {
            const ok = await run(async () => {
              await updateArea(getRepository(), state.workspaceId, area.id, fields);
              return fill(t('locations.saved'), { name: fields.name });
            });
            if (ok) setMode('view');
            return ok;
          }}
        />
      )}
      {mode === 'delete' && (
        <div className="confirm" role="group" aria-label={t('locations.delete')}>
          <p>
            {fill(t('garden.deleteConfirm'), {
              name: area.name,
              target: node.path.length > 1 ? node.path.slice(0, -1).join(' / ') : t('garden.top'),
            })}
          </p>
          <div className="actions">
            <button
              type="button"
              className="danger"
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  await deleteArea(getRepository(), state.workspaceId, area.id);
                  return fill(t('locations.deleted'), { name: area.name });
                })
              }
            >
              {t('garden.deleteYes')}
            </button>
            <button type="button" onClick={() => setMode('view')}>
              {t('plant.cancel')}
            </button>
          </div>
        </div>
      )}
      {view(`area-${area.id}`)}
    </li>
  );
}

function AddArea({ state }: { state: Ready }) {
  const t = useT();
  const { run, view } = useAction();
  const [round, setRound] = useState(0);
  return (
    <section className="card" aria-labelledby="area-add">
      <h2 id="area-add">{t('garden.add.heading')}</h2>
      <AreaForm
        // Neu aufbauen nach dem Anlegen und sobald der erste Garten da ist (Vorschlag „Beet“).
        key={`${round}:${state.tree.flat.length > 0}`}
        state={state}
        testId="area-add"
        submitLabel={t('locations.add.submit')}
        onSubmit={async (fields) => {
          const ok = await run(async () => {
            const area = await createArea(getRepository(), state.workspaceId, fields);
            return fill(t('locations.added'), { name: area.name });
          });
          if (ok) setRound((value) => value + 1);
          return ok;
        }}
      />
      {view('area-add')}
    </section>
  );
}

const blank: AreaFields = {
  name: '',
  parentId: null,
  kind: 'garden',
  lengthM: null,
  widthM: null,
  volumeL: null,
  light: null,
  sheltered: null,
  note: null,
};

/** Eingaben einer Fläche; Zahlen mit Komma oder Punkt. */
function AreaForm(props: {
  state: Ready;
  initial?: AreaFields;
  exclude?: ReadonlySet<string>;
  submitLabel: string;
  testId?: string;
  onSubmit: (fields: AreaFields) => Promise<boolean>;
  onCancel?: () => void;
}) {
  const t = useT();
  const [{ locale }] = useDeviceSettings();
  const initial = props.initial ?? blank;
  const ids = {
    name: useId(),
    kind: useId(),
    length: useId(),
    width: useId(),
    volume: useId(),
    light: useId(),
    sheltered: useId(),
    note: useId(),
  };
  const number = (value: number | null) => (value === null ? '' : formatNumber(value, locale));
  const [name, setName] = useState(initial.name);
  // Neue Fläche: erst ein Garten, danach ist „Beet“ der häufigste Fall.
  const [kind, setKind] = useState<AreaKind>(
    props.initial === undefined && props.state.tree.flat.length > 0 ? 'bed' : initial.kind,
  );
  const [parentId, setParentId] = useState(initial.parentId);
  const [length, setLength] = useState(number(initial.lengthM));
  const [width, setWidth] = useState(number(initial.widthM));
  const [volume, setVolume] = useState(number(initial.volumeL));
  const [light, setLight] = useState(initial.light ?? '');
  const [sheltered, setSheltered] = useState(
    initial.sheltered === null ? '' : initial.sheltered ? 'yes' : 'no',
  );
  const [note, setNote] = useState(initial.note ?? '');
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (name.trim() === '') return setError(t('plant.error.required'));
    // Leer = keine Angabe; sonst positive Zahl (Komma oder Punkt).
    const measures = [length, width, volume].map((text) =>
      text.trim() === '' ? null : (parseAmount(text) ?? Number.NaN),
    );
    if (measures.some((value) => value !== null && !(value > 0))) {
      return setError(t('garden.error.measure'));
    }
    setError(null);
    await props.onSubmit({
      name: name.trim(),
      kind,
      parentId,
      lengthM: measures[0] ?? null,
      widthM: measures[1] ?? null,
      volumeL: measures[2] ?? null,
      light: light === '' ? null : (light as AreaFields['light']),
      sheltered: sheltered === '' ? null : sheltered === 'yes',
      note: note.trim() === '' ? null : note.trim(),
    });
  };

  return (
    <form className="stack" onSubmit={(event) => void submit(event)} data-testid={props.testId}>
      <div className="inline-form">
        <div className="form-field">
          <label htmlFor={ids.name}>{t('locations.name')}</label>
          <input
            id={ids.name}
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={200}
            autoComplete="off"
          />
        </div>
        <div className="form-field">
          <label htmlFor={ids.kind}>{t('garden.kind')}</label>
          <select
            id={ids.kind}
            value={kind}
            onChange={(event) => setKind(event.target.value as AreaKind)}
          >
            {areaKinds.map((value) => (
              <option key={value} value={value}>
                {t(`area.kind.${value}`)}
              </option>
            ))}
          </select>
        </div>
        <LocationSelect
          tree={props.state.tree}
          value={parentId}
          onChange={setParentId}
          label={t('garden.parent')}
          noneLabel={t('garden.top')}
          exclude={props.exclude}
        />
      </div>
      <fieldset className="inline-form">
        <legend>{t('garden.details')}</legend>
        <div className="form-field">
          <label htmlFor={ids.length}>{t('garden.length')}</label>
          <input
            id={ids.length}
            inputMode="decimal"
            value={length}
            onChange={(event) => setLength(event.target.value)}
            size={6}
          />
        </div>
        <div className="form-field">
          <label htmlFor={ids.width}>{t('garden.width')}</label>
          <input
            id={ids.width}
            inputMode="decimal"
            value={width}
            onChange={(event) => setWidth(event.target.value)}
            size={6}
          />
        </div>
        <div className="form-field">
          <label htmlFor={ids.volume}>{t('garden.volume')}</label>
          <input
            id={ids.volume}
            inputMode="decimal"
            value={volume}
            onChange={(event) => setVolume(event.target.value)}
            size={6}
          />
        </div>
        <div className="form-field">
          <label htmlFor={ids.light}>{t('garden.light')}</label>
          <select id={ids.light} value={light} onChange={(event) => setLight(event.target.value)}>
            <option value="">{t('garden.unknown')}</option>
            {lightLevels.map((value) => (
              <option key={value} value={value}>
                {t(`light.${value}`)}
              </option>
            ))}
          </select>
        </div>
        <div className="form-field">
          <label htmlFor={ids.sheltered}>{t('garden.sheltered')}</label>
          <select
            id={ids.sheltered}
            value={sheltered}
            onChange={(event) => setSheltered(event.target.value)}
          >
            <option value="">{t('garden.unknown')}</option>
            <option value="yes">{t('garden.yes')}</option>
            <option value="no">{t('garden.no')}</option>
          </select>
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
      </fieldset>
      {error && (
        <p role="alert" className="form-error">
          {error}
        </p>
      )}
      <div className="actions">
        <button type="submit" className="primary">
          {props.submitLabel}
        </button>
        {props.onCancel && (
          <button type="button" onClick={props.onCancel}>
            {t('plant.cancel')}
          </button>
        )}
      </div>
    </form>
  );
}
