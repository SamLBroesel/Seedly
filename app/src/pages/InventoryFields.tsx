import { useId } from 'react';
import type { ResolvedLibrary } from '../library/resolve';
import type { Tree, TreeItem } from '../data/tree';
import { germinationRate } from '../inventory/stock';
import type { LotView } from '../inventory/useInventory';
import { fill } from '../i18n';
import { useT } from '../ui';

// Gemeinsame Eingaben des Bestands (Auswahl von Lagerort und Pflanze). Die Baumauswahl gilt
// für jeden Baum (Lagerorte, Gartenflächen).

export function LocationSelect(props: {
  tree: Tree<TreeItem>;
  value: string | null;
  onChange: (value: string | null) => void;
  label: string;
  /** Diese Orte nicht anbieten (z. B. der Ort selbst und seine Unterorte). */
  exclude?: ReadonlySet<string> | undefined;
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
          .filter((node) => !props.exclude?.has(node.item.id))
          .map((node) => (
            <option key={node.item.id} value={node.item.id}>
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

/** Kennzeichen einer Charge in Listen: abgelaufen, bald ablaufend, unter Mindestbestand. */
export function LotBadges({ entry }: { entry: LotView }) {
  const t = useT();
  return (
    <>
      {entry.shelf?.status === 'expired' && (
        <span className="badge badge--warning">{t('shelf.expired')}</span>
      )}
      {entry.shelf?.status === 'soon' && (
        <span className="badge badge--warning">{t('shelf.soon')}</span>
      )}
      {entry.short && <span className="badge badge--warning">{t('minimum.below')}</span>}
    </>
  );
}

/** Haltbarkeit mit Herkunft und jüngstem Keimtest (B9: Keimtest ersetzt die Angabe nicht). */
export function ShelfInfo({ entry }: { entry: LotView }) {
  const t = useT();
  const { shelf, germination } = entry;
  if (!shelf && !germination) return null;
  const rate = germination ? germinationRate(germination) : null;
  return (
    <p data-testid="lot-shelf">
      {shelf &&
        fill(t(shelf.source === 'package' ? 'shelf.package' : 'shelf.harvest'), {
          year: shelf.year,
        })}
      {shelf && shelf.status !== 'ok' && (
        <span className="badge badge--warning">
          {t(shelf.status === 'expired' ? 'shelf.expired' : 'shelf.soon')}
        </span>
      )}
      {germination && rate !== null && (
        <span className="muted">
          {shelf ? ' · ' : ''}
          {fill(t('shelf.germination'), { rate, year: germination.startedOn.slice(0, 4) })}
        </span>
      )}
    </p>
  );
}
