import { describe, expect, it } from 'vitest';
import { resolveLibrary } from '../library/resolve';
import { loadSystemLibrary } from '../library/system';
import { globalSearch, type SearchableLot } from './search';
import { buildLocationTree } from './stock';

// 0.2 Schritt 3b: globale Suche (B7).

const ws = '019b0000-0000-7000-8000-000000000001';
const id = (n: number) => `019b0000-0000-7000-8000-${n.toString(16).padStart(12, '0')}`;

describe('Globale Suche', async () => {
  const library = resolveLibrary({
    system: await loadSystemLibrary(),
    overrides: [],
    plants: [],
    locale: 'de',
  });
  const tree = buildLocationTree(
    [
      {
        id: id(1),
        workspaceId: ws,
        name: 'Kühlschrank',
        parentId: null,
        note: 'Gemüsefach unten',
        createdAt: 0,
        updatedAt: 0,
        deletedAt: null,
      },
    ],
    'de',
  );
  const lot = (n: number, plantRef: string | null, label: string | null, extra = {}) =>
    ({
      lot: { id: id(n), plantRef, label, supplier: null, productCode: null, note: null, ...extra },
      name: label ?? library.byRef.get(plantRef ?? '')?.values.name ?? '?',
      location: tree.byId.get(id(1)) ?? null,
    }) satisfies SearchableLot;
  const lots = [
    lot(10, 'system:carrot', null, { supplier: 'Bingenheimer Saatgut' }),
    lot(11, null, 'Tomate „Ochsenherz“ vom Nachbarn', { productCode: 'X-42' }),
  ];
  const search = (query: string) => globalSearch({ library, lots, tree }, query);

  it('findet Charge über Synonym der Pflanze und ohne Umlaute', () => {
    const results = search('karotte');
    expect(results.lots.map((entry) => entry.lot.id)).toEqual([id(10)]);
    expect(results.plants.map((plant) => plant.values.name)).toContain('Möhre');
    expect(search('ochsenherz').lots).toHaveLength(1);
    expect(search('bingenheimer mohre').lots.map((entry) => entry.lot.id)).toEqual([id(10)]);
    expect(search('x-42').lots).toHaveLength(1);
  });

  it('findet Lagerorte über Name und Notiz; Chargen über ihren Lagerort', () => {
    expect(search('kuhlschrank').locations).toHaveLength(1);
    expect(search('gemusefach').locations).toHaveLength(1);
    expect(search('kuhlschrank').lots).toHaveLength(2);
  });

  it('leere Suche liefert nichts; alle Wörter müssen passen', () => {
    expect(search('   ')).toEqual({ plants: [], lots: [], locations: [] });
    expect(search('karotte ochsenherz').lots).toEqual([]);
  });
});
