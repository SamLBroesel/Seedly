import type { GroupView, PlantView } from '../cultivation/useCultivation';
import type { LotView } from '../inventory/useInventory';
import type { LocationNode } from '../inventory/stock';
import type { ResolvedLibrary } from '../library/resolve';
import type { LabelData } from './model';

// Inhalt der Etiketten aus den Ansichten von Anbau und Bestand (0.4 Schritt 4). Reine Funktionen;
// Datumsformat und „Nr. 3“ kommen von außen (Sprache).

export interface ContentContext {
  library: ResolvedLibrary;
  formatDate: (date: string) => string;
  plantLabel: (plant: PlantView['plant']) => string;
}

/** Art und Sorte zu einem Pflanzenverweis; eigene Bezeichnung ergänzt die Sorte. */
export function namesOf(
  library: ResolvedLibrary,
  plantRef: string | null,
  label: string | null,
): { name: string; variety: string | null } {
  const plant = plantRef ? library.byRef.get(plantRef) : undefined;
  if (!plant) return { name: label ?? '?', variety: null };
  const parent = plant.parentRef ? library.byRef.get(plant.parentRef) : undefined;
  const name = parent ? parent.values.name : plant.values.name;
  const variety = parent ? plant.values.name : null;
  return {
    name: name ?? label ?? '?',
    variety: variety && label ? `${variety} – ${label}` : (variety ?? label),
  };
}

export function groupLabel(
  entry: GroupView,
  context: ContentContext,
  originLot: LotView | undefined,
): LabelData {
  const { name, variety } = namesOf(context.library, entry.group.plantRef, entry.group.label);
  return {
    kind: 'group',
    id: entry.group.id,
    name,
    variety,
    date: entry.summary.startedOn ? context.formatDate(entry.summary.startedOn) : null,
    place: entry.area ? entry.area.path.join(' / ') : null,
    lot: originLot ? originLot.name : null,
  };
}

export function plantLabelData(
  plant: PlantView,
  group: GroupView,
  context: ContentContext,
  originLot: LotView | undefined,
): LabelData {
  const base = groupLabel(group, context, originLot);
  return {
    ...base,
    kind: 'plant',
    id: plant.plant.id,
    name: `${base.name} · ${context.plantLabel(plant.plant)}`,
    place: plant.area ? plant.area.path.join(' / ') : null,
  };
}

export function lotLabel(entry: LotView, context: ContentContext): LabelData {
  const { name, variety } = namesOf(context.library, entry.lot.plantRef, entry.lot.label);
  const year = entry.lot.harvestYear ?? entry.lot.purchaseYear;
  return {
    kind: 'lot',
    id: entry.lot.id,
    name,
    variety,
    date: year === null ? null : String(year),
    place: entry.location ? entry.location.path.join(' / ') : null,
    lot: entry.lot.supplier,
  };
}

export function locationLabel(node: LocationNode): LabelData {
  return {
    kind: 'location',
    id: node.item.id,
    name: node.path.at(-1) ?? node.item.name,
    variety: null,
    date: null,
    place: node.path.length > 1 ? node.path.slice(0, -1).join(' / ') : null,
    lot: null,
  };
}
