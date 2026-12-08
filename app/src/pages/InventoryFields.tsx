import { useId } from 'react';
import type { ResolvedLibrary } from '../library/resolve';
import type { LocationTree } from '../inventory/stock';
import { fill } from '../i18n';
import { useT } from '../ui';

// Gemeinsame Eingaben des Bestands (Auswahl von Lagerort und Pflanze).

export function LocationSelect(props: {
  tree: LocationTree;
  value: string | null;
  onChange: (value: string | null) => void;
  label: string;
  /** Diese Orte nicht anbieten (z. B. der Ort selbst und seine Unterorte). */
  exclude?: ReadonlySet<string>;
  noneLabel?: string;
  testId?: string;
}) {
  const t = useT();
  const id = useId();
  return (
    <div className="form-field">
      <label htmlFor={id}>{props.label}</label>
      <select
        id={id}
        value={props.value ?? ''}
        onChange={(event) => props.onChange(event.target.value || null)}
        data-testid={props.testId}
      >
        <option value="">{props.noneLabel ?? t('location.none')}</option>
        {props.tree.flat
          .filter((node) => !props.exclude?.has(node.location.id))
          .map((node) => (
            <option key={node.location.id} value={node.location.id}>
              {node.path.join(' / ')}
            </option>
          ))}
      </select>
    </div>
  );
}

export function PlantSelect(props: {
  library: ResolvedLibrary;
  value: string | null;
  onChange: (value: string | null) => void;
  testId?: string;
}) {
  const t = useT();
  const id = useId();
  const current = props.value ? props.library.byRef.get(props.value) : undefined;
  return (
    <div className="form-field">
      <label htmlFor={id}>{t('lot.field.plant')}</label>
      <select
        id={id}
        value={props.value ?? ''}
        onChange={(event) => props.onChange(event.target.value || null)}
        data-testid={props.testId}
      >
        <option value="">{t('lot.field.plantNone')}</option>
        {props.value && (!current || current.deleted) && (
          <option value={props.value}>{t('lot.plantMissing')}</option>
        )}
        {props.library.list.map((plant) => {
          const parent = plant.parentRef ? props.library.byRef.get(plant.parentRef) : undefined;
          return (
            <option key={plant.ref} value={plant.ref}>
              {parent
                ? `${plant.values.name ?? ''} (${fill(t('plants.varietyOf'), { name: parent.values.name ?? '' })})`
                : plant.values.name}
            </option>
          );
        })}
      </select>
    </div>
  );
}
