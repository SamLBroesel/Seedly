import type { GerminationTest, Lot, Movement, StorageLocation } from './model';

// Reine Rechenlogik des Bestands (DOMAIN-Invarianten), ohne Datenbank testbar.

export interface StockSummary {
  /** null bei „Menge unbekannt“. */
  quantity: number | null;
  unit: Lot['unit'];
  /** Mindestens eine mitgerechnete Buchung ist geschätzt („ca.“). */
  approximate: boolean;
  /** Negativer Bestand (z. B. gleichzeitige Entnahmen auf zwei Geräten): anzeigen, nicht verlieren. */
  negative: boolean;
  /** Buchungen in anderer Einheit als die Charge: nicht mitgerechnet, aber sichtbar. */
  incompatible: number;
  movements: number;
}

// Gegen Gleitkommareste bei Gramm (0,1 + 0,2).
const precision = 1e6;

export function signedAmount(movement: Pick<Movement, 'kind' | 'amount'>): number {
  const amount = movement.amount ?? 0;
  if (movement.kind === 'in' || movement.kind === 'correction') return amount;
  if (movement.kind === 'out') return -amount;
  return 0;
}

export function computeStock(
  lot: Pick<Lot, 'id' | 'unit'>,
  movements: readonly Movement[],
): StockSummary {
  let sum = 0;
  let approximate = false;
  let incompatible = 0;
  let counted = 0;
  for (const movement of movements) {
    if (movement.lotId !== lot.id || movement.kind === 'relocate') continue;
    if (movement.unit !== lot.unit) {
      incompatible += 1;
      continue;
    }
    sum += signedAmount(movement);
    approximate ||= movement.approximate;
    counted += 1;
  }
  const quantity = lot.unit === 'unknown' ? null : Math.round(sum * precision) / precision || 0;
  return {
    quantity,
    unit: lot.unit,
    approximate,
    negative: quantity !== null && quantity < 0,
    incompatible,
    movements: counted,
  };
}

/** Bewegungen neueste zuerst (Datum, dann Erfassung, dann ID für gleiche Reihenfolge überall). */
export function sortMovements(movements: readonly Movement[]): Movement[] {
  return [...movements].sort(
    (a, b) =>
      b.occurredOn.localeCompare(a.occurredOn) ||
      b.createdAt - a.createdAt ||
      b.id.localeCompare(a.id),
  );
}

/** Keimquote in Prozent (gerundet); null, solange das Ergebnis aussteht. */
export function germinationRate(
  test: Pick<GerminationTest, 'tested' | 'germinated'>,
): number | null {
  if (test.germinated === null) return null;
  return Math.round((Math.min(test.germinated, test.tested) / test.tested) * 100);
}

// ---------- Lagerorte ----------

export interface LocationNode {
  location: StorageLocation;
  /** Namen vom obersten Lagerort bis zu diesem. */
  path: string[];
  depth: number;
  children: LocationNode[];
  /** Im Abgleich entstandener Zyklus wurde hier aufgetrennt (Ort steht oben). */
  cycleBroken: boolean;
}

export interface LocationTree {
  roots: LocationNode[];
  byId: Map<string, LocationNode>;
  /** In Baumreihenfolge (für Auswahllisten). */
  flat: LocationNode[];
  /** Nachfahren eines Orts einschließlich sich selbst (Verschieben darf nicht hinein). */
  subtree(id: string): Set<string>;
}

/**
 * Baum der aktiven Lagerorte. Fehlender oder gelöschter Elternort: Ort steht oben. Zyklen
 * (zwei Geräte verschieben gleichzeitig A unter B und B unter A) werden deterministisch an dem
 * Ort mit der kleinsten ID aufgetrennt, damit alle Geräte denselben Baum zeigen.
 */
export function buildLocationTree(
  locations: readonly StorageLocation[],
  locale: string,
): LocationTree {
  const all = new Map(locations.map((location) => [location.id, location]));
  const active = new Map(
    locations.filter((location) => location.deletedAt === null).map((l) => [l.id, l]),
  );
  // Gelöschter Elternort: nächster aktiver Vorfahre (wie bei Chargen, effectiveLocation).
  const parentOf = new Map<string, string | null>();
  for (const location of active.values()) {
    let parent = location.parentId;
    const seen = new Set<string>([location.id]);
    while (parent !== null && !active.has(parent) && !seen.has(parent)) {
      seen.add(parent);
      parent = all.get(parent)?.parentId ?? null;
    }
    parentOf.set(location.id, parent !== null && active.has(parent) ? parent : null);
  }
  const broken = new Set<string>();
  for (const id of [...active.keys()].sort()) {
    const seen: string[] = [];
    let current: string | null = id;
    while (current !== null && !seen.includes(current)) {
      seen.push(current);
      current = parentOf.get(current) ?? null;
    }
    if (current !== null) {
      // Zyklus: kleinste ID im Kreis wird Wurzel.
      const cycle = seen.slice(seen.indexOf(current));
      const cut = [...cycle].sort()[0] as string;
      parentOf.set(cut, null);
      broken.add(cut);
    }
  }
  const collator = new Intl.Collator(locale, { sensitivity: 'base', numeric: true });
  const byId = new Map<string, LocationNode>();
  const build = (location: StorageLocation, path: string[], depth: number): LocationNode => {
    const node: LocationNode = {
      location,
      path: [...path, location.name],
      depth,
      children: [],
      cycleBroken: broken.has(location.id),
    };
    byId.set(location.id, node);
    node.children = [...active.values()]
      .filter((child) => parentOf.get(child.id) === location.id)
      .sort((a, b) => collator.compare(a.name, b.name) || a.id.localeCompare(b.id))
      .map((child) => build(child, node.path, depth + 1));
    return node;
  };
  const roots = [...active.values()]
    .filter((location) => parentOf.get(location.id) === null)
    .sort((a, b) => collator.compare(a.name, b.name) || a.id.localeCompare(b.id))
    .map((location) => build(location, [], 0));
  const flat: LocationNode[] = [];
  const walk = (node: LocationNode) => {
    flat.push(node);
    node.children.forEach(walk);
  };
  roots.forEach(walk);
  return {
    roots,
    byId,
    flat,
    subtree(id) {
      const result = new Set<string>();
      const node = byId.get(id);
      const collect = (current: LocationNode) => {
        result.add(current.location.id);
        current.children.forEach(collect);
      };
      if (node) collect(node);
      return result;
    },
  };
}

/**
 * Wirksamer Lagerort einer Charge: der eigene, oder bei gelöschtem Ort der nächste aktive
 * übergeordnete; null = ohne Lagerort.
 */
export function effectiveLocation(
  locationId: string | null,
  all: ReadonlyMap<string, StorageLocation>,
  tree: LocationTree,
): LocationNode | null {
  let current = locationId;
  const seen = new Set<string>();
  while (current !== null && !seen.has(current)) {
    seen.add(current);
    const node = tree.byId.get(current);
    if (node) return node;
    current = all.get(current)?.parentId ?? null;
  }
  return null;
}
