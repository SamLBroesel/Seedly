import { useId } from 'react';
import { fill, type Locale, type MessageKey } from '../i18n';
import { fieldKinds, type Draft, type DraftValue, type FieldError } from '../library/form';
import { formatMonths, formatNumber, formatRange, monthNames } from '../library/format';
import {
  hardinessLevels,
  lifespans,
  lightLevels,
  plantFieldNames,
  systemCategories,
  type PlantCategory,
  type PlantFieldName,
  type PlantFieldValues,
} from '../library/model';
import type { FieldOrigin } from '../library/resolve';
import type { Translate } from '../ui';

// Anzeige und Eingabe der Bibliotheksfelder (eine Stelle für Beschriftung, Einheiten, Werte).

export const fieldLabel = (field: PlantFieldName): MessageKey => `field.${field}`;

const selectOptions: Partial<Record<PlantFieldName, readonly string[]>> = {
  lifespan: lifespans,
  hardiness: hardinessLevels,
  light: lightLevels,
};

function optionLabel(field: PlantFieldName, value: string, t: Translate, own: PlantCategory[]) {
  if (field === 'categories') {
    if ((systemCategories as readonly string[]).includes(value)) {
      return t(`category.${value as (typeof systemCategories)[number]}`);
    }
    return own.find((category) => category.id === value)?.name ?? t('plant.unknownCategory');
  }
  return t(`${field}.${value}` as MessageKey);
}

/** Wert als Text; null bei fehlender Angabe. */
export function formatField(
  field: PlantFieldName,
  values: PlantFieldValues,
  locale: Locale,
  t: Translate,
  categories: PlantCategory[],
): string | null {
  const value = values[field];
  if (value === null) return null;
  switch (field) {
    case 'synonyms':
      return (value as string[]).join(', ');
    case 'categories':
    case 'light':
      return (value as string[]).map((item) => optionLabel(field, item, t, categories)).join(', ');
    case 'lifespan':
    case 'hardiness':
      return optionLabel(field, value as string, t, categories);
    case 'sowIndoors':
    case 'sowOutdoors':
    case 'plantOut':
    case 'harvest':
      return formatMonths(value as number[], locale);
    case 'germinationTempC':
      return `${formatRange(value as { min: number; max: number }, locale)} °C`;
    case 'germinationDays':
      return fill(t('unit.days'), {
        value: formatRange(value as { min: number; max: number }, locale),
      });
    case 'prickOutDays':
    case 'plantOutDays':
    case 'harvestDays':
      return fill(t('unit.days'), { value: formatNumber(value as number, locale) });
    case 'sowingDepthCm':
      return value === 0
        ? t('field.sowingDepthCm.surface')
        : `${formatNumber(value as number, locale)} cm`;
    case 'spacingCm': {
      const { row, plant } = value as { row: number | null; plant: number | null };
      const text = (number: number | null) =>
        number === null ? '–' : formatNumber(number, locale);
      return fill(t('unit.spacing'), { row: text(row), plant: text(plant) });
    }
    case 'seedViabilityYears':
      return fill(t('unit.years'), { value: formatNumber(value as number, locale) });
    default:
      return String(value);
  }
}

/** Alle Felder mit Wert und Herkunft (eigene Angabe, geerbt). */
export function PlantFacts(props: {
  values: PlantFieldValues;
  origins: Partial<Record<PlantFieldName, FieldOrigin>>;
  parentName: string | null;
  locale: Locale;
  t: Translate;
  categories: PlantCategory[];
}) {
  const { values, origins, parentName, locale, t, categories } = props;
  return (
    <dl className="plant-facts" data-testid="plant-facts">
      {plantFieldNames
        .filter((field) => field !== 'name')
        .map((field) => {
          const text = formatField(field, values, locale, t, categories);
          const origin = origins[field];
          return (
            <div key={field} data-field={field}>
              <dt>{t(fieldLabel(field))}</dt>
              <dd>
                {text ?? <span className="muted">{t('plant.empty')}</span>}
                {origin === 'override' && (
                  <span className="origin" data-testid="origin-override">
                    {t('plant.origin.override')}
                  </span>
                )}
                {origin === 'inherited' && parentName && (
                  <span className="origin">
                    {fill(t('plant.origin.inherited'), { name: parentName })}
                  </span>
                )}
              </dd>
            </div>
          );
        })}
    </dl>
  );
}

/** Eingabe eines Felds; `onReset` nur, wenn es einen Bibliotheks- bzw. geerbten Wert gibt. */
export function FieldInput(props: {
  field: PlantFieldName;
  value: DraftValue;
  onChange: (value: DraftValue) => void;
  error: FieldError | undefined;
  ownValue: boolean;
  onReset: (() => void) | null;
  locale: Locale;
  t: Translate;
  categories: PlantCategory[];
}) {
  const { field, value, onChange, error, ownValue, onReset, locale, t, categories } = props;
  const id = useId();
  const errorId = `${id}-error`;
  const kind = fieldKinds[field];
  const describedBy = error ? errorId : undefined;
  const label = t(fieldLabel(field));
  const extras = (
    <>
      {ownValue && <span className="origin">{t('plant.origin.override')}</span>}
      {onReset && ownValue && (
        <button
          type="button"
          className="link-button"
          onClick={onReset}
          aria-label={fill(t('plant.resetNamed'), { field: label })}
        >
          {t('plant.reset')}
        </button>
      )}
      {error && (
        <span id={errorId} className="form-error">
          {t(`plant.error.${error}`)}
        </span>
      )}
    </>
  );

  if (kind === 'months' || kind === 'multi') {
    const selected = value as (number | string)[];
    const longMonths = monthNames(locale, 'long');
    const options: { value: number | string; label: string; name?: string }[] =
      kind === 'months'
        ? monthNames(locale, 'short').map((name, index) => ({
            value: index + 1,
            label: name,
            // Voller Name für Screenreader; enthält die sichtbare Kurzform (WCAG 2.5.3).
            name: longMonths[index] ?? name,
          }))
        : (field === 'categories'
            ? [...systemCategories, ...categories.map((category) => category.id)]
            : (selectOptions[field] ?? [])
          ).map((option) => ({ value: option, label: optionLabel(field, option, t, categories) }));
    const toggle = (option: number | string) =>
      onChange(
        (selected.includes(option)
          ? selected.filter((item) => item !== option)
          : [...selected, option]) as DraftValue,
      );
    return (
      <fieldset className="field-group" data-field={field} aria-describedby={describedBy}>
        <legend>{label}</legend>
        <div className={kind === 'months' ? 'month-grid' : 'check-grid'}>
          {options.map((option) => (
            <label key={String(option.value)}>
              <input
                type="checkbox"
                aria-label={option.name}
                checked={selected.includes(option.value)}
                onChange={() => toggle(option.value)}
              />
              <span>{option.label}</span>
            </label>
          ))}
        </div>
        {extras}
      </fieldset>
    );
  }

  if (kind === 'range' || kind === 'spacing') {
    const parts = kind === 'range' ? (['min', 'max'] as const) : (['row', 'plant'] as const);
    const record = value as Record<string, string>;
    const unit =
      field === 'germinationTempC'
        ? '°C'
        : field === 'germinationDays'
          ? t('unit.daysShort')
          : 'cm';
    return (
      <fieldset className="field-group" data-field={field} aria-describedby={describedBy}>
        <legend>
          {label} ({unit})
        </legend>
        <div className="pair">
          {parts.map((part) => (
            <label key={part}>
              <span>{t(`field.part.${part}`)}</span>
              <input
                inputMode="decimal"
                value={record[part] ?? ''}
                aria-invalid={error ? true : undefined}
                onChange={(event) =>
                  onChange({ ...record, [part]: event.target.value } as DraftValue)
                }
              />
            </label>
          ))}
        </div>
        {extras}
      </fieldset>
    );
  }

  const common = {
    id,
    'aria-describedby': describedBy,
    'aria-invalid': error ? true : undefined,
  } as const;
  let input;
  if (kind === 'select') {
    input = (
      <select
        {...common}
        value={value as string}
        onChange={(event) => onChange(event.target.value)}
      >
        <option value="">{t('plant.empty')}</option>
        {(selectOptions[field] ?? []).map((option) => (
          <option key={option} value={option}>
            {optionLabel(field, option, t, categories)}
          </option>
        ))}
      </select>
    );
  } else if (kind === 'textarea') {
    input = (
      <textarea
        {...common}
        rows={3}
        maxLength={2000}
        value={value as string}
        onChange={(event) => onChange(event.target.value)}
      />
    );
  } else {
    input = (
      <input
        {...common}
        inputMode={kind === 'number' ? 'decimal' : undefined}
        maxLength={kind === 'list' ? 2000 : 200}
        value={value as string}
        onChange={(event) => onChange(event.target.value)}
      />
    );
  }
  const timing = field === 'prickOutDays' || field === 'plantOutDays' || field === 'harvestDays';
  const unit =
    field === 'sowingDepthCm'
      ? 'cm'
      : field === 'seedViabilityYears'
        ? t('unit.yearsShort')
        : timing
          ? t('unit.daysShort')
          : null;
  return (
    <div className="form-field" data-field={field}>
      <label htmlFor={id}>
        {label}
        {unit && ` (${unit})`}
      </label>
      {input}
      {field === 'synonyms' && <span className="muted">{t('field.synonyms.hint')}</span>}
      {field === 'sowingDepthCm' && <span className="muted">{t('field.sowingDepthCm.hint')}</span>}
      {timing && <span className="muted">{t(`field.${field}.hint`)}</span>}
      {extras}
    </div>
  );
}

export type { Draft };
