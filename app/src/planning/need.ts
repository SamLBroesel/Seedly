import type { PlanEntry, PlanMethod } from './model';

// Bedarfsrechnung (E6), rein funktional. Saatgut = Ziel ÷ Keimquote ÷ Anwuchsfaktor × (1 +
// Reserve), aufgerundet. Bestand zählt nur Stück-Chargen; Chargen in Gramm, Tüte oder ohne
// Menge werden genannt, aber nicht verrechnet (keine scheinexakten Mengen, F02).

/** Keimquote ohne Keimtest oder Aussaat der Charge. */
export const defaultGerminationPercent = 70;
/** Anwuchsfaktor je Verfahren: Vorkultur 80 %, Direktsaat 60 %, Jungpflanzen 100 %. */
export const defaultEstablishmentPercent: Record<PlanMethod, number> = {
  'sow-indoor': 80,
  'sow-direct': 60,
  'plant-out': 100,
};
export const defaultReservePercent = 20;

/** Was die Rechnung über eine Charge wissen muss (aus dem Bestand). */
export interface LotInfo {
  id: string;
  plantRef: string | null;
  unit: string;
  /** Bestand; null bei „Menge unbekannt“. */
  quantity: number | null;
  approximate: boolean;
  /** Jüngster abgeschlossener Keimtest in Prozent. */
  testPercent: number | null;
  /** Tatsächliche Keimquote aus Aussaaten in Prozent. */
  sowingPercent: number | null;
  /** Keimquote laut Hersteller in Prozent (0.5, E9); fehlt bei älteren Aufrufern. */
  manufacturerPercent?: number | null;
  deleted: boolean;
}

export type RateSource = 'test' | 'sowing' | 'manufacturer' | 'default' | 'none';

export interface StockCount {
  /** Summe der Stück-Chargen (nicht negativ). */
  pieces: number;
  approximate: boolean;
  /** Chargen ohne Stückzahl (Gramm, Tüte, Portion, unbekannt): nicht verrechnet. */
  uncounted: number;
  lots: number;
}

export interface Need {
  /** Saatgut (Korn) bzw. bei Jungpflanzen Pflanzen. */
  unit: 'seed' | 'plant';
  needed: number;
  ratePercent: number;
  rateSource: RateSource;
  establishmentPercent: number;
  reservePercent: number;
  stock: StockCount;
  /** Fehlende Stück; 0 = gedeckt. Bei nicht verrechneten Chargen nur ein Hinweis. */
  missing: number;
}

/**
 * Keimquote: Keimtest der Charge, sonst tatsächliche Aussaaten, sonst Angabe des Herstellers
 * (0.5, E9), sonst Vorgabe. Eigene Erfahrung geht vor der Herstellerangabe.
 */
export function rateOf(lot: LotInfo | null): { percent: number; source: RateSource } {
  if (lot?.testPercent != null && lot.testPercent > 0) {
    return { percent: lot.testPercent, source: 'test' };
  }
  if (lot?.sowingPercent != null && lot.sowingPercent > 0) {
    return { percent: lot.sowingPercent, source: 'sowing' };
  }
  if (lot?.manufacturerPercent != null && lot.manufacturerPercent > 0) {
    return { percent: lot.manufacturerPercent, source: 'manufacturer' };
  }
  return { percent: defaultGerminationPercent, source: 'default' };
}

/** Bestand für einen Eintrag: gewählte Charge, sonst alle aktiven Chargen genau dieser Pflanze. */
export function stockFor(
  plantRef: string,
  lotId: string | null,
  lots: readonly LotInfo[],
): StockCount {
  const relevant = lots.filter((lot) =>
    lotId ? lot.id === lotId : !lot.deleted && lot.plantRef === plantRef,
  );
  let pieces = 0;
  let approximate = false;
  let uncounted = 0;
  for (const lot of relevant) {
    if (lot.unit === 'piece' && lot.quantity !== null) {
      pieces += Math.max(0, lot.quantity);
      approximate ||= lot.approximate;
    } else {
      uncounted += 1;
    }
  }
  return { pieces, approximate, uncounted, lots: relevant.length };
}

export function needOf(
  entry: Pick<
    PlanEntry,
    'plantRef' | 'targetCount' | 'method' | 'lotId' | 'establishmentPercent' | 'reservePercent'
  >,
  lots: readonly LotInfo[],
): Need {
  const establishmentPercent =
    entry.establishmentPercent ?? defaultEstablishmentPercent[entry.method];
  const reservePercent = entry.reservePercent ?? defaultReservePercent;
  const stock = stockFor(entry.plantRef, entry.lotId, lots);
  if (entry.method === 'plant-out') {
    const needed = Math.ceil(
      (entry.targetCount / (establishmentPercent / 100)) * (1 + reservePercent / 100),
    );
    return {
      unit: 'plant',
      needed,
      ratePercent: 100,
      rateSource: 'none',
      establishmentPercent,
      reservePercent,
      stock,
      missing: Math.max(0, needed - stock.pieces),
    };
  }
  const lot = entry.lotId ? (lots.find((candidate) => candidate.id === entry.lotId) ?? null) : null;
  const rate = rateOf(lot);
  // Kleine Rundungsreste (z. B. 0,7 × 0,8) nicht zu einem Korn mehr aufrunden.
  const exact =
    (entry.targetCount / ((rate.percent / 100) * (establishmentPercent / 100))) *
    (1 + reservePercent / 100);
  const needed = Math.ceil(Math.round(exact * 1e6) / 1e6);
  return {
    unit: 'seed',
    needed,
    ratePercent: rate.percent,
    rateSource: rate.source,
    establishmentPercent,
    reservePercent,
    stock,
    missing: Math.max(0, needed - stock.pieces),
  };
}

export interface PlantNeed {
  plantRef: string;
  /** Summe der offenen Einträge (geplant) mit Saatgut. */
  needed: number;
  entries: number;
  stock: StockCount;
  missing: number;
}

/**
 * Bedarf und Bestand je Pflanze für eine Saison: nur geplante (noch nicht gestartete) Einträge
 * mit Aussaat; Bestand aller Chargen der Pflanze (eine Charge zählt nur einmal).
 */
export function seasonNeeds(entries: readonly PlanEntry[], lots: readonly LotInfo[]): PlantNeed[] {
  const byPlant = new Map<string, { needed: number; entries: number }>();
  for (const entry of entries) {
    if (entry.deletedAt !== null || entry.status !== 'planned' || entry.method === 'plant-out') {
      continue;
    }
    const need = needOf(entry, lots);
    const current = byPlant.get(entry.plantRef) ?? { needed: 0, entries: 0 };
    byPlant.set(entry.plantRef, {
      needed: current.needed + need.needed,
      entries: current.entries + 1,
    });
  }
  return [...byPlant.entries()].map(([plantRef, value]) => {
    const stock = stockFor(plantRef, null, lots);
    return { plantRef, ...value, stock, missing: Math.max(0, value.needed - stock.pieces) };
  });
}
