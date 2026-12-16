import { useEffect, useId, useMemo, useState } from 'react';
import { useCultivation } from '../cultivation/useCultivation';
import { fill } from '../i18n';
import { formatGardenDate } from '../inventory/format';
import {
  groupLabel,
  locationLabel,
  lotLabel,
  plantLabelData,
  type ContentContext,
} from '../labels/content';
import {
  labelFields,
  labelKinds,
  labelTemplates,
  paginate,
  qrLink,
  sheetMargins,
  templateIds,
  type LabelData,
  type LabelField,
  type LabelKind,
  type LabelTemplate,
} from '../labels/model';
import { useLabelPreferences } from '../labels/preferences';
import { loadQr, qrMatrix, qrPath } from '../labels/qr';
import { hashParams } from '../router';
import { useDeviceSettings } from '../settings';
import { Heading, useT } from '../ui';
import { GardenTabs } from './GardenTabs';
import { plantLabel } from './IndividualPlants';

// Etiketten drucken (0.4 Schritt 4, E4): Auswahl aus Anbaugruppen, Einzelpflanzen, Chargen und
// Lagerorten, feste Vorlage, Angaben; Druck über den Browser („Drucken“ bzw. „Als PDF speichern“).
// Die Vorschau ist zugleich die Druckausgabe: A4-Bögen in Millimetern, eine Seite je Bogen.

type Ready = Extract<ReturnType<typeof useCultivation>, { status: 'ready' }>;
type QrFactory = Awaited<ReturnType<typeof loadQr>>;

export function LabelsPage() {
  const t = useT();
  const state = useCultivation();
  return (
    <>
      <div className="no-print">
        <GardenTabs current="labels" />
      </div>
      <section className="card no-print">
        <Heading>{t('labels.heading')}</Heading>
        <p className="muted">{t('labels.intro')}</p>
        {state.status === 'loading' && <p role="status">{t('labels.loading')}</p>}
        {state.status === 'error' && <p role="alert">{t('garden.loadFailed')}</p>}
      </section>
      {state.status === 'ready' && <LabelsEditor state={state} />}
    </>
  );
}

interface Candidate {
  data: LabelData;
  /** Text in der Auswahlliste. */
  title: string;
}

function useCandidates(state: Ready): Record<LabelKind, Candidate[]> {
  const t = useT();
  const [{ locale }] = useDeviceSettings();
  return useMemo(() => {
    const { inventory } = state;
    const context: ContentContext = {
      library: inventory.library,
      formatDate: (date) => formatGardenDate(date, locale),
      plantLabel: (plant) => plantLabel(t, plant),
    };
    const originOf = (lotId: string | null) => (lotId ? inventory.lotById.get(lotId) : undefined);
    const groups = state.groups.map((entry) => ({
      data: groupLabel(entry, context, originOf(entry.group.originLotId)),
      title: entry.name,
    }));
    const plants = state.groups.flatMap((entry) =>
      entry.plants
        .filter((plant) => plant.state.status === 'alive')
        .map((plant) => ({
          data: plantLabelData(plant, entry, context, originOf(entry.group.originLotId)),
          title: `${entry.name} · ${plantLabel(t, plant.plant)}`,
        })),
    );
    const lots = inventory.lots.map((entry) => ({
      data: lotLabel(entry, context),
      title: entry.name,
    }));
    const locations = inventory.tree.flat.map((node) => ({
      data: locationLabel(node),
      title: node.path.join(' / '),
    }));
    return { group: groups, plant: plants, lot: lots, location: locations };
  }, [state, locale, t]);
}

function LabelsEditor({ state }: { state: Ready }) {
  const t = useT();
  const candidates = useCandidates(state);
  const [preferences, setPreferences] = useLabelPreferences();
  const [selected, setSelected] = useState<ReadonlySet<string>>(
    () => new Set((hashParams().get('ids') ?? '').split(',').filter(Boolean)),
  );
  const [qr, setQr] = useState<QrFactory | null>(null);
  const templateName = useId();
  useEffect(() => {
    let active = true;
    void loadQr().then((factory) => {
      if (active) setQr(() => factory);
    });
    return () => {
      active = false;
    };
  }, []);

  const template = labelTemplates[preferences.template];
  const fields = new Set(preferences.fields);
  const chosen = labelKinds.flatMap((kind) =>
    candidates[kind].filter((candidate) => selected.has(candidate.data.id)),
  );
  const sheets = paginate(
    chosen.map((candidate) => candidate.data),
    template,
  );
  const toggle = (id: string, checked: boolean) => {
    const next = new Set(selected);
    if (checked) next.add(id);
    else next.delete(id);
    setSelected(next);
  };
  const toggleField = (field: LabelField, checked: boolean) =>
    setPreferences({
      ...preferences,
      fields: labelFields.filter((value) =>
        value === field ? checked : preferences.fields.includes(value),
      ),
    });

  return (
    <>
      <section className="card no-print" aria-labelledby="labels-select">
        <h2 id="labels-select">{t('labels.select.heading')}</h2>
        {labelKinds.map((kind) => {
          const list = candidates[kind];
          const count = list.filter((candidate) => selected.has(candidate.data.id)).length;
          return (
            <details key={kind} open={count > 0} data-testid={`labels-${kind}`}>
              <summary>{fill(t(`labels.select.${kind}`), { count })}</summary>
              {list.length === 0 ? (
                <p className="muted">{t('labels.select.empty')}</p>
              ) : (
                <div className="check-grid">
                  {list.map((candidate) => (
                    <label key={candidate.data.id}>
                      <input
                        type="checkbox"
                        checked={selected.has(candidate.data.id)}
                        onChange={(event) => toggle(candidate.data.id, event.target.checked)}
                      />
                      <span>{candidate.title}</span>
                    </label>
                  ))}
                </div>
              )}
            </details>
          );
        })}
        {selected.size > 0 && (
          <div className="actions">
            <button type="button" onClick={() => setSelected(new Set())}>
              {t('labels.select.none')}
            </button>
          </div>
        )}
      </section>

      <section className="card no-print" aria-labelledby="labels-layout">
        <h2 id="labels-layout" className="visually-hidden">
          {t('labels.template')}
        </h2>
        <fieldset className="choice" data-testid="labels-template">
          <legend>{t('labels.template')}</legend>
          {templateIds.map((id) => (
            <label key={id}>
              <input
                type="radio"
                name={templateName}
                value={id}
                checked={preferences.template === id}
                onChange={() => setPreferences({ ...preferences, template: id })}
              />
              {t(`labels.template.${id}`)}
            </label>
          ))}
        </fieldset>
        <fieldset className="field-group" data-testid="labels-fields">
          <legend>{t('labels.fields')}</legend>
          <div className="check-grid">
            {labelFields.map((field) => (
              <label key={field}>
                <input
                  type="checkbox"
                  checked={fields.has(field)}
                  onChange={(event) => toggleField(field, event.target.checked)}
                />
                <span>{t(`labels.field.${field}`)}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <p data-testid="labels-summary">
          {chosen.length === 0
            ? t('labels.nothing')
            : fill(t('labels.summary'), { count: chosen.length, sheets: sheets.length })}
        </p>
        <p className="muted">{t('labels.printHint')}</p>
        <div className="actions">
          <button
            type="button"
            className="primary"
            disabled={chosen.length === 0 || (fields.has('qr') && !qr)}
            onClick={() => window.print()}
          >
            {t('labels.print')}
          </button>
        </div>
      </section>

      {sheets.length > 0 && (
        <section
          className="label-preview"
          aria-label={t('labels.preview')}
          // Auf schmalen Bildschirmen waagrecht scrollbar: per Tastatur erreichbar.
          tabIndex={0}
        >
          <div className="label-sheets" data-testid="label-sheets">
            {sheets.map((page, index) => (
              <Sheet key={index} template={template} labels={page} fields={fields} qr={qr} />
            ))}
          </div>
        </section>
      )}
    </>
  );
}

function Sheet({
  template,
  labels,
  fields,
  qr,
}: {
  template: LabelTemplate;
  labels: readonly LabelData[];
  fields: ReadonlySet<LabelField>;
  qr: QrFactory | null;
}) {
  const margins = sheetMargins(template);
  return (
    <div
      className="label-sheet"
      data-testid="label-sheet"
      style={{
        paddingTop: `${margins.top}mm`,
        paddingLeft: `${margins.left}mm`,
        gridTemplateColumns: `repeat(${template.columns}, ${template.width}mm)`,
        gridAutoRows: `${template.height}mm`,
      }}
    >
      {labels.map((label) => (
        <Label key={label.id} template={template} label={label} fields={fields} qr={qr} />
      ))}
    </div>
  );
}

function Label({
  template,
  label,
  fields,
  qr,
}: {
  template: LabelTemplate;
  label: LabelData;
  fields: ReadonlySet<LabelField>;
  qr: QrFactory | null;
}) {
  const lines = [
    fields.has('variety') ? label.variety : null,
    fields.has('date') ? label.date : null,
    fields.has('place') ? label.place : null,
    fields.has('lot') ? label.lot : null,
  ].filter((line): line is string => Boolean(line));
  return (
    <div
      className={`label label--${template.id}`}
      data-testid="label"
      data-id={label.id}
      style={{ width: `${template.width}mm`, height: `${template.height}mm` }}
    >
      {fields.has('qr') && qr && (
        <QrCode factory={qr} id={label.id} name={label.name} size={template.qr} />
      )}
      <div className="label-text" style={{ fontSize: `${template.font}pt` }}>
        {fields.has('name') && <strong className="label-line">{label.name}</strong>}
        {lines.map((line, index) => (
          <span key={index} className="label-line label-line--small">
            {line}
          </span>
        ))}
      </div>
    </div>
  );
}

/** Ruhezone um den Code in Modulen (Kameras lesen ab 2 Modulen zuverlässig). */
const quietZone = 2;

function QrCode({
  factory,
  id,
  name,
  size,
}: {
  factory: QrFactory;
  id: string;
  name: string;
  size: number;
}) {
  const t = useT();
  const { path, modules } = useMemo(() => {
    const matrix = qrMatrix(factory, qrLink(window.location.href, id));
    return { path: qrPath(matrix), modules: matrix.length };
  }, [factory, id]);
  const box = modules + quietZone * 2;
  return (
    <svg
      className="label-qr"
      data-testid="label-qr"
      role="img"
      aria-label={fill(t('labels.qrAlt'), { name })}
      viewBox={`${-quietZone} ${-quietZone} ${box} ${box}`}
      width={`${size}mm`}
      height={`${size}mm`}
      shapeRendering="crispEdges"
    >
      <rect x={-quietZone} y={-quietZone} width={box} height={box} fill="#fff" />
      <path d={path} fill="#000" />
    </svg>
  );
}
