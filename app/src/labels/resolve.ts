import type { SeedlyDatabase } from '../data/db';
import { hrefForGroup, hrefForIndividual, hrefForInventoryAt, hrefForLot } from '../router';
import type { LabelKind } from './model';

// QR-Adresse `#/q/<ID>` (0.4 Schritt 4, E4): sucht die ID unter den Arten mit Etiketten und
// nennt Arbeitsbereich und Zielseite. Gesucht wird auf diesem Gerät; IDs sind zufällig und über
// Arbeitsbereiche eindeutig. Steht das Objekt in einem anderen Arbeitsbereich auf dem Gerät,
// wechselt die App dorthin; sonst „nicht gefunden“.

export interface ResolvedTarget {
  kind: LabelKind;
  workspaceId: string;
  href: string;
  /** Im Arbeitsbereich gelöscht (die Zielseite zeigt das an). */
  deleted: boolean;
}

const lookups: {
  kind: LabelKind;
  table: (db: SeedlyDatabase) => {
    get(id: string): Promise<{ workspaceId: string; deletedAt: number | null } | undefined>;
  };
  href: (id: string) => string;
}[] = [
  { kind: 'group', table: (db) => db.cultivationGroups, href: hrefForGroup },
  { kind: 'plant', table: (db) => db.individualPlants, href: hrefForIndividual },
  { kind: 'lot', table: (db) => db.lots, href: hrefForLot },
  { kind: 'location', table: (db) => db.storageLocations, href: hrefForInventoryAt },
];

export async function resolveTarget(
  db: SeedlyDatabase,
  id: string,
): Promise<ResolvedTarget | null> {
  for (const lookup of lookups) {
    const row = await lookup.table(db).get(id);
    if (!row) continue;
    // Ohne den Arbeitsbereich (lokal gelöscht) gibt es keine Seite dafür.
    if (!(await db.workspaces.get(row.workspaceId))) return null;
    return {
      kind: lookup.kind,
      workspaceId: row.workspaceId,
      href: lookup.href(id),
      deleted: row.deletedAt !== null,
    };
  }
  return null;
}
