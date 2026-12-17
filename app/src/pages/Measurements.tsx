import { useId } from 'react';
import { fill, type Locale } from '../i18n';
import { formatGardenDate, parseAmount } from '../inventory/format';
import { measurementSeries, type MeasurementSeries } from '../journal/measurements';
import {
  maxMeasurements,
  measureQuantities,
  unitOf,
  type JournalEntry,
  type MeasureQuantity,
  type Measurement,
} from '../journal/model';
import { useDeviceSettings } from '../settings';
import { useT, type Translate } from '../ui';

// Messwerte im Tagebuch (0.5 Schritt 2, E3): Eingabe als Zeilen im Eintrag, Anzeige am Eintrag
// und Verlauf je Bezug als Tabelle mit einfachem Liniendiagramm (E6: Tabelle gleichwertig).

export interface MeasurementDraft {
  key: number;
  quantity: MeasureQuantity | 'custom';
  name: string;
  unit: string;
  value: string;
}

let nextKey = 1;

export function emptyDraft(): MeasurementDraft {
  nextKey += 1;
  return { key: nextKey, quantity: 'height', name: '', unit: '', value: '' };
}

export function toDrafts(measurements: readonly Measurement[] | undefined): MeasurementDraft[] {
  return (measurements ?? []).map((measurement) => {
    nextKey += 1;
    return {
      key: nextKey,
      quantity: measurement.quantity ?? 'custom',
      name: measurement.name ?? '',
      unit: measurement.unit ?? '',
      value: String(measurement.value),
    };
  });
}

/** Entwürfe prüfen; leere Zeilen (ohne Wert) entfallen. */
export function fromDrafts(
  drafts: readonly MeasurementDraft[],
): { ok: true; measurements: Measurement[] } | { ok: false; error: 'value' | 'name' } {
  const measurements: Measurement[] = [];
  for (const draft of drafts) {
    if (draft.value.trim() === '') continue;
    const value = parseAmount(draft.value);
    if (value === null) return { ok: false, error: 'value' };
    if (draft.quantity === 'custom') {
      if (draft.name.trim() === '') return { ok: false, error: 'name' };
      measurements.push({
        quantity: null,
        name: draft.name.trim(),
        unit: draft.unit.trim() || null,
        value,
      });
    } else {
      measurements.push({ quantity: draft.quantity, name: null, unit: null, value });
    }
  }
  return { ok: true, measurements };
}

export function quantityLabel(
  t: Translate,
  measurement: Pick<Measurement, 'quantity' | 'name'>,
): string {
  return measurement.quantity ? t(`measure.${measurement.quantity}`) : (measurement.name ?? '?');
}

export function formatMeasureValue(value: number, unit: string, locale: Locale): string {
  const number = new Intl.NumberFormat(locale === 'de' ? 'de-DE' : 'en-GB', {
    maximumFractionDigits: 2,
  }).format(value);
  if (!unit) return number;
  return `${number} ${unit}`;
}

/** Eingabezeilen für Messwerte (feste Größe oder eigene mit Name und Einheit). */
export function MeasurementFields(props: {
  drafts: MeasurementDraft[];
  onChange: (drafts: MeasurementDraft[]) => void;
}) {
  const t = useT();
  const { drafts, onChange } = props;
  const update = (key: number, changes: Partial<MeasurementDraft>) =>
    onChange(drafts.map((draft) => (draft.key === key ? { ...draft, ...changes } : draft)));
  return (
    <fieldset className="stack" data-testid="measurements">
      <legend>{t('measure.heading')}</legend>
      {drafts.length === 0 && <p className="muted">{t('measure.none')}</p>}
      {drafts.map((draft, index) => (
        <MeasurementRow
          key={draft.key}
          draft={draft}
          index={index + 1}
          onChange={(changes) => update(draft.key, changes)}
          onRemove={() => onChange(drafts.filter((other) => other.key !== draft.key))}
        />
      ))}
      {drafts.length < maxMeasurements && (
        <div className="actions">
          <button
            type="button"
            onClick={() => onChange([...drafts, emptyDraft()])}
            data-testid="measure-add"
          >
            {t('measure.add')}
          </button>
        </div>
      )}
    </fieldset>
  );
}

function MeasurementRow(props: {
  draft: MeasurementDraft;
  index: number;
  onChange: (changes: Partial<MeasurementDraft>) => void;
  onRemove: () => void;
}) {
  const t = useT();
  const ids = { quantity: useId(), name: useId(), unit: useId(), value: useId() };
  const { draft } = props;
  const unit =
    draft.quantity === 'custom'
      ? null
      : unitOf({ quantity: draft.quantity, unit: null, name: null, value: 0 });
  return (
    <div className="inline-form" data-testid="measure-row">
      <div className="form-field">
        <label htmlFor={ids.quantity}>{fill(t('measure.quantity'), { index: props.index })}</label>
        <select
          id={ids.quantity}
          value={draft.quantity}
          onChange={(event) =>
            props.onChange({ quantity: event.target.value as MeasurementDraft['quantity'] })
          }
        >
          {measureQuantities.map((quantity) => (
            <option key={quantity} value={quantity}>
              {t(`measure.${quantity}`)}
            </option>
          ))}
          <option value="custom">{t('measure.custom')}</option>
        </select>
      </div>
      {draft.quantity === 'custom' && (
        <>
          <div className="form-field">
            <label htmlFor={ids.name}>{t('measure.name')}</label>
            <input
              id={ids.name}
              value={draft.name}
              onChange={(event) => props.onChange({ name: event.target.value })}
              maxLength={100}
              size={14}
              autoComplete="off"
            />
          </div>
          <div className="form-field">
            <label htmlFor={ids.unit}>{t('measure.unit')}</label>
            <input
              id={ids.unit}
              value={draft.unit}
              onChange={(event) => props.onChange({ unit: event.target.value })}
              maxLength={20}
              size={6}
              autoComplete="off"
            />
          </div>
        </>
      )}
      <div className="form-field">
        <label htmlFor={ids.value}>
          {unit ? fill(t('measure.valueIn'), { unit }) : t('measure.value')}
        </label>
        <input
          id={ids.value}
          inputMode="decimal"
          value={draft.value}
          onChange={(event) => props.onChange({ value: event.target.value })}
          size={8}
          data-testid="measure-value"
        />
      </div>
      <button
        type="button"
        onClick={props.onRemove}
        aria-label={fill(t('measure.removeNamed'), { index: props.index })}
      >
        {t('journal.photos.remove')}
      </button>
    </div>
  );
}

/** Messwerte eines Eintrags als kurze Liste („Wuchshöhe: 42 cm“). */
export function MeasurementList({ measurements }: { measurements: readonly Measurement[] }) {
  const t = useT();
  const [{ locale }] = useDeviceSettings();
  if (measurements.length === 0) return null;
  return (
    <ul className="measure-list" aria-label={t('measure.heading')} data-testid="entry-measurements">
      {measurements.map((measurement, index) => (
        <li key={index}>
          {quantityLabel(t, measurement)}:{' '}
          <strong>{formatMeasureValue(measurement.value, unitOf(measurement), locale)}</strong>
        </li>
      ))}
    </ul>
  );
}

/** Verlauf je Größe: Tabelle und (ab zwei Werten) Liniendiagramm. Nichts ohne Messwerte. */
export function MeasurementHistory(props: { entries: readonly JournalEntry[] }) {
  const t = useT();
  const series = measurementSeries(props.entries);
  if (series.length === 0) return null;
  return (
    <div className="stack" data-testid="measure-history">
      <h3>{t('measure.history')}</h3>
      {series.map((item) => (
        <SeriesView key={item.key} series={item} />
      ))}
    </div>
  );
}

function SeriesView({ series }: { series: MeasurementSeries }) {
  const t = useT();
  const [{ locale }] = useDeviceSettings();
  const label = quantityLabel(t, series);
  const caption = series.unit ? `${label} (${series.unit})` : label;
  return (
    <div className="measure-series" data-testid="measure-series">
      {series.points.length >= 2 && (
        <LineChart values={series.points.map((point) => point.value)} />
      )}
      <table>
        <caption>{caption}</caption>
        <thead>
          <tr>
            <th scope="col">{t('journal.field.date')}</th>
            <th scope="col">{t('measure.value')}</th>
          </tr>
        </thead>
        <tbody>
          {series.points.map((point, index) => (
            <tr key={`${point.entryId}-${index}`}>
              <td>{formatGardenDate(point.date, locale)}</td>
              <td>{formatMeasureValue(point.value, series.unit, locale)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const chart = { width: 320, height: 120, pad: 8 };

/**
 * Einfaches Liniendiagramm (E6) ohne Achsenbeschriftung; die Tabelle daneben trägt die Werte,
 * deshalb ist das Diagramm für Screenreader ausgeblendet.
 */
export function LineChart({ values }: { values: readonly number[] }) {
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const step = (chart.width - 2 * chart.pad) / Math.max(1, values.length - 1);
  const points = values.map((value, index) => ({
    x: chart.pad + index * step,
    y: chart.height - chart.pad - ((value - min) / span) * (chart.height - 2 * chart.pad),
  }));
  return (
    <svg
      className="line-chart"
      viewBox={`0 0 ${chart.width} ${chart.height}`}
      aria-hidden="true"
      focusable="false"
      data-testid="line-chart"
    >
      <polyline
        points={points.map((point) => `${point.x},${point.y}`).join(' ')}
        fill="none"
        stroke="var(--primary)"
        strokeWidth="2"
      />
      {points.map((point, index) => (
        <circle key={index} cx={point.x} cy={point.y} r="3" fill="var(--primary)" />
      ))}
    </svg>
  );
}
