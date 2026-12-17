import { Dexie, type DexieOptions, type EntityTable, type Table, type Transaction } from 'dexie';
import type {
  GerminationTest,
  Lot,
  Movement,
  ShoppingItem,
  StockRule,
  StorageLocation,
} from '../inventory/model';
import type { CultivationEvent, CultivationGroup, IndividualPlant } from '../cultivation/model';
import type { Task } from '../tasks/model';
import type { Rule } from '../rules/model';
import type { PlanEntry } from '../planning/model';
import type { GardenArea } from '../garden/model';
import type { Plant, PlantCategory, PlantOverride } from '../library/model';
import type { Attachment, StoredBlob, Transfer } from '../photos/model';
import type { JournalEntry } from '../journal/model';
import type { OutboxEntry, Workspace } from './model';
import type { HlcState } from './hlc';

/** Gerätezustand je Installation; liegt in derselben Datenbank wie die Outbox. */
export interface DeviceMeta {
  key: 'device';
  deviceId: string;
  hlc: HlcState | null;
  /** Höchste vergebene Sequenznummer je Arbeitsbereich (lückenlos). */
  workspaceSeqs: Record<string, number>;
  createdAt: number;
}

/** HLC der letzten wirksamen Änderung je Feld einer Entität (Grundlage der Konflikterkennung). */
export interface FieldVersions {
  /** `<entityType>:<entityId>` */
  key: string;
  workspaceId: string;
  entityType: string;
  entityId: string;
  fields: Record<string, string>;
}

/** Angewandte fremde Operation (Idempotenz, Cursor). Ab Schritt 5 genutzt. */
export interface AppliedOperation {
  operationId: string;
  workspaceId: string;
  deviceId: string;
  deviceSeq: number;
  hlc: string;
  appliedAt: number;
}

/**
 * Verknüpfung eines Arbeitsbereichs mit der Cloud und Sync-Zustand (ab Schritt 5). Eine Zeile =
 * verknüpft. Cursor = höchste lückenlos angewandte Sequenz je fremdem Gerät.
 */
export interface SyncState {
  workspaceId: string;
  /** Cloud-Konto der Verknüpfung (Dropbox-Kontokennung); anderes Konto = nicht abgleichen. */
  account: string;
  linkedAt: number;
  cursors: Record<string, number>;
  lastSyncAt: number | null;
  lastError: string | null;
  lastSnapshotAt: number | null;
}

/** Lokal sichtbarer Konflikt; jedes Gerät führt seine eigene Liste. */
export interface Conflict {
  id: string;
  workspaceId: string;
  entityType: string;
  entityId: string;
  kind: string;
  field: string | null;
  localValue: unknown;
  remoteValue: unknown;
  outcome: 'remote' | 'local' | 'deleted' | 'kept';
  operationId: string;
  createdAt: number;
  acknowledgedAt: number | null;
}

/** Nicht verwendbare entfernte Datei; wird angezeigt statt die App abstürzen zu lassen. */
export interface QuarantineEntry {
  id: string;
  workspaceId: string;
  path: string;
  reason: string;
  detectedAt: number;
  /** Datenbankversion beim Erkennen; eine neuere App prüft erneut. */
  dbVersion: number;
}

export type SeedlyDatabase = Dexie & {
  workspaces: EntityTable<Workspace, 'id'>;
  outbox: EntityTable<OutboxEntry, 'operationId'>;
  meta: EntityTable<DeviceMeta, 'key'>;
  versions: EntityTable<FieldVersions, 'key'>;
  appliedOps: EntityTable<AppliedOperation, 'operationId'>;
  syncState: EntityTable<SyncState, 'workspaceId'>;
  conflicts: EntityTable<Conflict, 'id'>;
  quarantine: EntityTable<QuarantineEntry, 'id'>;
  plants: EntityTable<Plant, 'id'>;
  plantOverrides: EntityTable<PlantOverride, 'id'>;
  plantCategories: EntityTable<PlantCategory, 'id'>;
  storageLocations: EntityTable<StorageLocation, 'id'>;
  lots: EntityTable<Lot, 'id'>;
  movements: EntityTable<Movement, 'id'>;
  germinationTests: EntityTable<GerminationTest, 'id'>;
  stockRules: EntityTable<StockRule, 'id'>;
  shoppingItems: EntityTable<ShoppingItem, 'id'>;
  attachments: EntityTable<Attachment, 'id'>;
  /** Fotoinhalte, nur lokal (nie als Operation). */
  blobs: EntityTable<StoredBlob, 'sha256'>;
  /**
   * Upload-/Download-Zustand der Fotoinhalte, nur lokal; Schlüssel [Arbeitsbereich, SHA-256]:
   * Derselbe Inhalt in zwei Arbeitsbereichen wird in beide Cloud-Ordner übertragen.
   */
  transfers: Table<Transfer, [string, string]>;
  gardenAreas: EntityTable<GardenArea, 'id'>;
  cultivationGroups: EntityTable<CultivationGroup, 'id'>;
  cultivationEvents: EntityTable<CultivationEvent, 'id'>;
  tasks: EntityTable<Task, 'id'>;
  rules: EntityTable<Rule, 'id'>;
  planEntries: EntityTable<PlanEntry, 'id'>;
  individualPlants: EntityTable<IndividualPlant, 'id'>;
  journalEntries: EntityTable<JournalEntry, 'id'>;
};

/** Eigener Name, getrennt vom Prototyp (`seedly-prototype`, D3). */
export const defaultDatabaseName = 'seedly';

/**
 * Eine Schema-Version. Neue Versionen nur anhängen, bestehende nie ändern. `upgrade` läuft in
 * der Versionswechsel-Transaktion: Wirft sie, rollt IndexedDB zurück und die Daten bleiben in
 * der alten Version vollständig erhalten.
 */
export interface SchemaVersion {
  version: number;
  stores: Record<string, string | null>;
  upgrade?: (tx: Transaction) => Promise<void>;
}

/** Schema-Versionen; veröffentlichte Versionen sind eingefroren (v1 = 0.1). */
export const schemaVersions: readonly SchemaVersion[] = [
  {
    version: 1,
    stores: {
      workspaces: 'id',
      outbox: 'operationId, [workspaceId+deviceSeq], status',
      meta: 'key',
      versions: 'key, workspaceId',
      appliedOps: 'operationId, [deviceId+deviceSeq], workspaceId',
      syncState: 'workspaceId',
      conflicts: 'id, workspaceId',
      quarantine: 'id, workspaceId',
    },
  },
  /** Schema v2 (0.2): Pflanzenbibliothek – eigene Arten/Sorten, Überschreibungen, Kategorien. */
  {
    version: 2,
    stores: {
      plants: 'id, workspaceId',
      plantOverrides: 'id, workspaceId',
      plantCategories: 'id, workspaceId',
    },
  },
  /** Schema v3 (0.2): Bestand – Lagerorte, Chargen, Bewegungen, Keimtests. */
  {
    version: 3,
    stores: {
      storageLocations: 'id, workspaceId',
      lots: 'id, workspaceId',
      movements: 'id, workspaceId, lotId',
      germinationTests: 'id, workspaceId, lotId',
    },
  },
  /** Schema v4 (0.2): Mindestbestand und Einkaufsliste. */
  {
    version: 4,
    stores: {
      stockRules: 'id, workspaceId',
      shoppingItems: 'id, workspaceId',
    },
  },
  /** Schema v5 (0.2): Fotos an Chargen – Metadaten, lokale Inhalte, Übertragungszustand. */
  {
    version: 5,
    stores: {
      attachments: 'id, workspaceId, lotId, sha256',
      blobs: 'sha256',
      transfers: '[workspaceId+sha256], workspaceId, status',
    },
  },
  /** Schema v6 (0.3): Gärten und Flächen als ein Baum. */
  {
    version: 6,
    stores: {
      gardenAreas: 'id, workspaceId',
    },
  },
  /**
   * Schema v7 (0.3): Anbaugruppen und Ereignisse; Bewegungen erhalten den Ereignisbezug
   * (bestehende Bewegungen: null, damit gelesene Zeilen dem Schema entsprechen).
   */
  {
    version: 7,
    stores: {
      cultivationGroups: 'id, workspaceId, originLotId',
      cultivationEvents: 'id, workspaceId, groupId',
      movements: 'id, workspaceId, lotId, eventId',
    },
    upgrade: async (tx) => {
      await tx
        .table('movements')
        .toCollection()
        .modify((movement: { eventId?: string | null }) => {
          if (movement.eventId === undefined) movement.eventId = null;
        });
    },
  },
  /** 0.3 Schritt 3: Aufgaben (C9); Abläufe (C2) suchen über Gruppe und auslösendes Ereignis. */
  {
    version: 8,
    stores: {
      tasks: 'id, workspaceId, groupId, sourceEventId',
    },
  },
  /**
   * 0.4 Schritt 1: eigene Regeln (E3). Neue Felder an Pflanzen, Arbeitsbereichen und Aufgaben sind
   * optional und brauchen keine Umschreibung bestehender Zeilen.
   */
  {
    version: 9,
    stores: {
      rules: 'id, workspaceId',
    },
  },
  /** 0.4 Schritt 2: Anbauplanung (E1); Aufgaben erhalten optional den Planbezug. */
  {
    version: 10,
    stores: {
      planEntries: 'id, workspaceId, season',
    },
  },
  /**
   * 0.4 Schritt 3: Einzelpflanzen (E2). Ereignisse erhalten optional den Pflanzenbezug; bestehende
   * Zeilen bleiben unverändert (fehlend = ganze Gruppe).
   */
  {
    version: 11,
    stores: {
      individualPlants: 'id, workspaceId, groupId',
    },
  },
  /**
   * 0.5 Schritt 1: Tagebuch (E1). Fotos erhalten optional den Eintragsbezug (E5); bestehende Fotos
   * behalten ihre Charge und werden nicht umgeschrieben.
   */
  {
    version: 12,
    stores: {
      journalEntries: 'id, workspaceId, subject.id',
      attachments: 'id, workspaceId, lotId, sha256, entryId',
    },
  },
];

export function latestVersion(versions: readonly SchemaVersion[] = schemaVersions): number {
  const last = versions.at(-1);
  if (!last) throw new Error('Keine Schema-Version definiert');
  return last.version;
}

export const currentDatabaseVersion = latestVersion();

export function openDatabase(
  name: string = defaultDatabaseName,
  options?: DexieOptions,
  versions: readonly SchemaVersion[] = schemaVersions,
): SeedlyDatabase {
  const db = new Dexie(name, options) as SeedlyDatabase;
  for (const { version, stores, upgrade } of versions) {
    const declared = db.version(version).stores(stores);
    if (upgrade) declared.upgrade(upgrade);
  }
  return db;
}

/** Alle Tabellen der Datenbank (für Transaktionen über alles, Sicherung, Ersetzen). */
export function allTables(db: SeedlyDatabase): Table[] {
  return db.tables;
}

export function versionKey(entityType: string, entityId: string): string {
  return `${entityType}:${entityId}`;
}
