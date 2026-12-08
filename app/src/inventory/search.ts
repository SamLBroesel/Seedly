import {
  matchesSearch,
  normalizeSearch,
  type ResolvedLibrary,
  type ResolvedPlant,
} from '../library/resolve';
import type { LocationNode, LocationTree } from './stock';

// Globale Suche (B7) über Pflanzen, Chargen und Lagerorte; ohne Groß-/Kleinschreibung und
// Akzente, ß = ss. Chargen werden auch über alle Namen ihrer Pflanze gefunden („Karotte“).

export interface SearchableLot {
  lot: {
    id: string;
    plantRef: string | null;
    label: string | null;
    supplier: string | null;
    productCode: string | null;
    note: string | null;
  };
  name: string;
  location: LocationNode | null;
}

export interface SearchResults<L extends SearchableLot> {
  plants: ResolvedPlant[];
  lots: L[];
  locations: LocationNode[];
}

export function globalSearch<L extends SearchableLot>(
  input: { library: ResolvedLibrary; lots: readonly L[]; tree: LocationTree },
  query: string,
): SearchResults<L> {
  const words = normalizeSearch(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return { plants: [], lots: [], locations: [] };
  const all = (terms: string[]) => {
    const normalized = terms.map(normalizeSearch);
    return words.every((word) => normalized.some((term) => term.includes(word)));
  };
  const plants = input.library.list.filter((plant) => matchesSearch(plant, query));
  const lots = input.lots.filter((entry) => {
    const plant = entry.lot.plantRef ? input.library.byRef.get(entry.lot.plantRef) : undefined;
    const terms = [
      entry.name,
      entry.lot.label,
      entry.lot.supplier,
      entry.lot.productCode,
      entry.lot.note,
      ...(entry.location?.path ?? []),
    ].filter((term): term is string => term !== null);
    const normalized = [...terms.map(normalizeSearch), ...(plant?.search ?? [])];
    return words.every((word) => normalized.some((term) => term.includes(word)));
  });
  const locations = input.tree.flat.filter((node) => all([...node.path, node.location.note ?? '']));
  return { plants, lots, locations };
}
