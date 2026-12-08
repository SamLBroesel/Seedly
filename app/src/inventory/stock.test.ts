import { describe, expect, it } from 'vitest';
import type { Movement, StorageLocation } from './model';
import {
  buildLocationTree,
  computeStock,
  effectiveLocation,
  germinationRate,
  sortMovements,
} from './stock';

// 0.2 Schritt 2: Rechenlogik des Bestands (DOMAIN-Invarianten) ohne Datenbank.

const ws = '019b0000-0000-7000-8000-000000000001';
const lotId = '019b0000-0000-7000-8000-0000000000a1';
const now = Date.UTC(2026, 11, 8);
let counter = 0;

function id(n: number) {
  return `019b0000-0000-7000-8000-${n.toString(16).padStart(12, '0')}`;
}

function movement(input: Partial<Movement> & Pick<Movement, 'kind'>): Movement {
  counter += 1;
  return {
    id: id(0x1000 + counter),
    workspaceId: ws,
    lotId,
    amount: null,
    unit: 'piece',
    approximate: false,
    occurredOn: '2026-12-08',
    fromLocationId: null,
    toLocationId: null,
    correctsId: null,
    eventId: null,
    note: null,
    createdAt: now + counter,
    updatedAt: now + counter,
    ...input,
  };
}

function location(
  n: number,
  name: string,
  parent: number | null,
  deleted = false,
): StorageLocation {
  return {
    id: id(n),
    workspaceId: ws,
    name,
    parentId: parent === null ? null : id(parent),
    note: null,
    createdAt: now,
    updatedAt: now,
    deletedAt: deleted ? now : null,
  };
}

describe('Bestand aus Bewegungen', () => {
  const lot = { id: lotId, unit: 'piece' as const };

  it('Zugang, Entnahme, Korrektur; Umlagerung ändert die Menge nicht', () => {
    const stock = computeStock(lot, [
      movement({ kind: 'in', amount: 100 }),
      movement({ kind: 'out', amount: 30 }),
      movement({ kind: 'correction', amount: -5 }),
      movement({ kind: 'relocate', toLocationId: id(1) }),
    ]);
    expect(stock).toMatchObject({
      quantity: 65,
      negative: false,
      approximate: false,
      movements: 3,
    });
  });

  it('negativer Bestand bleibt sichtbar statt verloren', () => {
    const stock = computeStock(lot, [
      movement({ kind: 'in', amount: 10 }),
      movement({ kind: 'out', amount: 8 }),
      movement({ kind: 'out', amount: 8 }),
    ]);
    expect(stock).toMatchObject({ quantity: -6, negative: true });
  });

  it('eine geschätzte Buchung macht den Bestand zu „ca.“', () => {
    const stock = computeStock(lot, [
      movement({ kind: 'in', amount: 50, approximate: true }),
      movement({ kind: 'out', amount: 10 }),
    ]);
    expect(stock).toMatchObject({ quantity: 40, approximate: true });
  });

  it('Menge unbekannt: keine Zahl, Buchungen zählen trotzdem', () => {
    const stock = computeStock({ id: lotId, unit: 'unknown' }, [
      movement({ kind: 'in', unit: 'unknown' }),
      movement({ kind: 'out', unit: 'unknown' }),
    ]);
    expect(stock).toMatchObject({ quantity: null, negative: false, movements: 2 });
  });

  it('Buchungen in anderer Einheit werden nicht umgerechnet, sondern gezählt (B3)', () => {
    const stock = computeStock(lot, [
      movement({ kind: 'in', amount: 20 }),
      movement({ kind: 'in', amount: 12.5, unit: 'gram' }),
    ]);
    expect(stock).toMatchObject({ quantity: 20, incompatible: 1, movements: 1 });
  });

  it('Gramm ohne Gleitkommareste; fremde Chargen zählen nicht', () => {
    const stock = computeStock({ id: lotId, unit: 'gram' }, [
      movement({ kind: 'in', amount: 0.1, unit: 'gram' }),
      movement({ kind: 'in', amount: 0.2, unit: 'gram' }),
      movement({ kind: 'in', amount: 99, unit: 'gram', lotId: id(9) }),
    ]);
    expect(stock.quantity).toBe(0.3);
  });

  it('Storno per Gegenbuchung hebt die Buchung auf', () => {
    const out = movement({ kind: 'out', amount: 7 });
    const stock = computeStock(lot, [
      movement({ kind: 'in', amount: 20 }),
      out,
      movement({ kind: 'correction', amount: 7, correctsId: out.id }),
    ]);
    expect(stock.quantity).toBe(20);
  });

  it('Verlauf: neuestes Datum zuerst, bei gleichem Datum spätere Erfassung zuerst', () => {
    const early = movement({ kind: 'in', amount: 1, occurredOn: '2026-03-01' });
    const late = movement({ kind: 'in', amount: 1, occurredOn: '2026-05-01' });
    const sameDayLater = movement({ kind: 'out', amount: 1, occurredOn: '2026-05-01' });
    expect(sortMovements([early, late, sameDayLater]).map((m) => m.id)).toEqual([
      sameDayLater.id,
      late.id,
      early.id,
    ]);
  });
});

describe('Keimquote', () => {
  it('in Prozent mit Stichprobe; ausstehend = null', () => {
    expect(germinationRate({ tested: 20, germinated: 17 })).toBe(85);
    expect(germinationRate({ tested: 3, germinated: 1 })).toBe(33);
    expect(germinationRate({ tested: 10, germinated: null })).toBeNull();
    expect(germinationRate({ tested: 10, germinated: 12 })).toBe(100);
  });
});

describe('Lagerorte als Baum', () => {
  it('sortiert, mit Pfad und Tiefe; gelöschter Ort fehlt, Kinder rücken zum Vorfahren', () => {
    const tree = buildLocationTree(
      [
        location(1, 'Keller', null),
        location(2, 'Regal', 1, true),
        location(3, 'Kiste 10', 2),
        location(4, 'Kiste 2', 2),
        location(5, 'Küche', null),
      ],
      'de',
    );
    expect(tree.flat.map((node) => node.path.join(' / '))).toEqual([
      'Keller',
      'Keller / Kiste 2',
      'Keller / Kiste 10',
      'Küche',
    ]);
    expect(tree.byId.get(id(3))?.depth).toBe(1);
    expect(tree.subtree(id(1))).toEqual(new Set([id(1), id(3), id(4)]));
  });

  it('Zyklus aus dem Abgleich wird überall gleich am Ort mit der kleinsten ID aufgetrennt', () => {
    const locations = [location(7, 'A', 8), location(8, 'B', 9), location(9, 'C', 7)];
    for (const order of [locations, [...locations].reverse()]) {
      const tree = buildLocationTree(order, 'de');
      expect(tree.roots.map((node) => node.item.name)).toEqual(['A']);
      expect(tree.byId.get(id(7))?.cycleBroken).toBe(true);
      expect(tree.flat.map((node) => node.item.name)).toEqual(['A', 'C', 'B']);
    }
  });

  it('Ort zeigt auf sich selbst oder auf fehlenden Elternort: steht oben', () => {
    const tree = buildLocationTree([location(1, 'Selbst', 1), location(2, 'Waise', 99)], 'de');
    expect(tree.roots.map((node) => node.item.name)).toEqual(['Selbst', 'Waise']);
  });

  it('Charge in gelöschtem Ort liegt wirksam beim nächsten aktiven Vorfahren', () => {
    const all = [
      location(1, 'Keller', null),
      location(2, 'Regal', 1, true),
      location(3, 'Fach', 2, true),
    ];
    const tree = buildLocationTree(all, 'de');
    const byId = new Map(all.map((l) => [l.id, l]));
    expect(effectiveLocation(id(3), byId, tree)?.item.name).toBe('Keller');
    expect(effectiveLocation(null, byId, tree)).toBeNull();
    expect(effectiveLocation(id(99), byId, tree)).toBeNull();
  });
});
