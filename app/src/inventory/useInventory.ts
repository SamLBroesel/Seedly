import { useMemo } from 'react';
import { useRepositoryQuery } from '../data/useRepositoryQuery';
import type { ResolvedLibrary } from '../library/resolve';
import { useLibrary } from '../library/useLibrary';
import { useDeviceSettings } from '../settings';
import { useWorkspaces } from '../workspace';
import type {
  GerminationTest,
  Lot,
  Movement,
  ShoppingItem,
  StockRule,
  StorageLocation,
} from './model';
import {
  findShortages,
  latestGermination,
  shelfLife,
  type ShelfLife,
  type Shortage,
} from './supply';
import {
  buildLocationTree,
  computeStock,
  effectiveLocation,
  type LocationNode,
  type LocationTree,
  type StockSummary,
} from './stock';

export interface LotView {
  lot: Lot;
  /** Anzeigename: Pflanze der Bibliothek und/oder eigene Bezeichnung. */
  name: string;
  /** Pflanzenverweis zeigt auf nichts (mehr) oder auf eine gelöschte Pflanze. */
  plantMissing: boolean;
  stock: StockSummary;
  location: LocationNode | null;
  movements: Movement[];
  tests: GerminationTest[];
  /** Haltbarkeit (B9); null ohne Angaben. */
  shelf: ShelfLife | null;
  /** Jüngster abgeschlossener Keimtest. */
  germination: GerminationTest | null;
  /** Liegt unter einem Mindestbestand (eigene oder Pflanzenregel). */
  short: boolean;
}

export type InventoryState =
  | { status: 'loading' }
  | { status: 'error'; error: unknown }
  | {
      status: 'ready';
      workspaceId: string;
      library: ResolvedLibrary;
      tree: LocationTree;
      /** Alle Lagerorte einschließlich gelöschter (für Verlauf und wirksamen Ort). */
      locations: ReadonlyMap<string, StorageLocation>;
      /** Aktive Chargen, nach Name sortiert. */
      lots: LotView[];
      /** Alle Chargen einschließlich gelöschter (Detailseite zeigt „gelöscht“). */
      lotById: ReadonlyMap<string, LotView>;
      /** Aktive Regeln (Minimum gesetzt), Schlüssel = ID. */
      rules: StockRule[];
      shortages: Shortage[];
      /** Einkaufsliste ohne gelöschte Einträge. */
      shopping: ShoppingItem[];
      /** Alle Bewegungen des Arbeitsbereichs (für „zuletzt gebucht“). */
      movements: Movement[];
    };

/** Bestand des aktiven Arbeitsbereichs, live (auch Änderungen aus dem Abgleich). */
export function useInventory(): InventoryState {
  const [{ locale }] = useDeviceSettings();
  const workspaces = useWorkspaces();
  const workspaceId = workspaces.status === 'ready' ? (workspaces.active?.id ?? null) : null;
  const library = useLibrary();
  const data = useRepositoryQuery(
    async (repository) => {
      if (!workspaceId) return null;
      const db = repository.db;
      const [locations, lots, movements, tests, rules, shopping] = await Promise.all([
        db.storageLocations.where('workspaceId').equals(workspaceId).toArray(),
        db.lots.where('workspaceId').equals(workspaceId).toArray(),
        db.movements.where('workspaceId').equals(workspaceId).toArray(),
        db.germinationTests.where('workspaceId').equals(workspaceId).toArray(),
        db.stockRules.where('workspaceId').equals(workspaceId).toArray(),
        db.shoppingItems.where('workspaceId').equals(workspaceId).toArray(),
      ]);
      return { locations, lots, movements, tests, rules, shopping };
    },
    `inventory:${workspaceId ?? 'none'}`,
  );

  const view = useMemo(() => {
    if (library.status !== 'ready' || data.status !== 'ready' || !data.value) return null;
    const { locations, lots, movements, tests, rules, shopping } = data.value;
    const year = new Date().getFullYear();
    const shortages = findShortages(rules, lots, movements);
    const shortLots = new Set(shortages.flatMap((shortage) => shortage.lotIds));
    const tree = buildLocationTree(locations, locale);
    const all = new Map(locations.map((location) => [location.id, location]));
    const movementsOf = groupBy(movements, (movement) => movement.lotId);
    const testsOf = groupBy(
      tests.filter((test) => test.deletedAt === null),
      (test) => test.lotId,
    );
    const collator = new Intl.Collator(locale, { sensitivity: 'base', numeric: true });
    const lotById = new Map<string, LotView>();
    for (const lot of lots) {
      const plant = lot.plantRef ? library.library.byRef.get(lot.plantRef) : undefined;
      const plantName = plant?.values.name ?? null;
      const own = movementsOf.get(lot.id) ?? [];
      lotById.set(lot.id, {
        lot,
        name:
          plantName && lot.label ? `${plantName} – ${lot.label}` : (plantName ?? lot.label ?? '?'),
        plantMissing: lot.plantRef !== null && (!plant || plant.deleted || plant.missing),
        stock: computeStock(lot, own),
        location: effectiveLocation(lot.locationId, all, tree),
        movements: own,
        tests: testsOf.get(lot.id) ?? [],
        shelf: shelfLife(lot, plant?.values.seedViabilityYears ?? null, year),
        germination: latestGermination(testsOf.get(lot.id) ?? []),
        short: shortLots.has(lot.id),
      });
    }
    const active = [...lotById.values()]
      .filter((entry) => entry.lot.deletedAt === null)
      .sort((a, b) => collator.compare(a.name, b.name) || a.lot.id.localeCompare(b.lot.id));
    return {
      tree,
      locations: all,
      lots: active,
      lotById,
      rules: rules.filter((rule) => rule.minimum !== null),
      shortages,
      shopping: shopping.filter((item) => item.deletedAt === null),
      movements,
    };
  }, [library, data, locale]);

  if (library.status === 'error') return library;
  if (data.status === 'error') return { status: 'error', error: data.error };
  if (!view || !workspaceId || library.status !== 'ready') return { status: 'loading' };
  return { status: 'ready', workspaceId, library: library.library, ...view };
}

function groupBy<T>(items: readonly T[], key: (item: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const group = groups.get(key(item));
    if (group) group.push(item);
    else groups.set(key(item), [item]);
  }
  return groups;
}
