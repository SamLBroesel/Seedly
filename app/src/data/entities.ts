import type { z } from 'zod';
import {
  plantCategorySchema,
  plantFieldNames,
  plantOverrideSchema,
  plantSchema,
} from '../library/model';
import {
  germinationTestSchema,
  lotFieldNames,
  lotSchema,
  movementSchema,
  shoppingItemSchema,
  stockRuleSchema,
  storageLocationSchema,
} from '../inventory/model';
import {
  cultivationEventSchema,
  cultivationGroupSchema,
  individualPlantSchema,
} from '../cultivation/model';
import { gardenAreaSchema } from '../garden/model';
import { taskSchema } from '../tasks/model';
import { ruleFieldNames, ruleSchema } from '../rules/model';
import { planEntryConflictFields, planEntrySchema } from '../planning/model';
import { attachmentSchema } from '../photos/model';
import { journalConflictFields, journalEntrySchema } from '../journal/model';
import { workspaceSchema } from './model';

// Registrierung der synchronisierten Entitätsarten. Neue Fachmodule tragen sich hier ein (plus
// Tabelle in einer neuen Schema-Version); Schreibpfad, Feldversionen und später Anwenden und
// Sicherung arbeiten nur über diese Beschreibung (Risiko U2: keine Sonderfälle je Art).

export interface EntityDefinition {
  /** Name in Operationen; nie ändern, sonst verstehen Geräte einander nicht mehr. */
  type: string;
  /** Dexie-Tabelle mit Primärschlüssel `id`. */
  table: string;
  /** Vollständige Entität; jede Änderung wird vor dem Schreiben damit geprüft. */
  schema: z.ZodType<{ id: string; updatedAt?: number }>;
  /** Felder, deren gleichzeitige Änderung als Konflikt angezeigt wird (übrige: still zusammengeführt). */
  conflictFields: readonly string[];
  /** Unveränderlich (z. B. Buchungen): keine Updates, keine Feldversionen. */
  immutable: boolean;
  /** Löschen per Markierung `deletedAt` (verhindert Wiederauferstehung beim Abgleich). */
  softDelete: boolean;
  /** Feld mit dem Arbeitsbereich der Entität (`id` beim Arbeitsbereich selbst). */
  workspaceField: 'id' | 'workspaceId';
}

/** Alle Entitätsarten; Tests ergänzen eigene Arten, ohne das Produkt zu verändern. */
export type EntityRegistry = Readonly<Record<string, EntityDefinition>>;

export const entityDefinitions = {
  workspace: {
    type: 'workspace',
    table: 'workspaces',
    schema: workspaceSchema,
    conflictFields: ['name'],
    immutable: false,
    softDelete: false,
    workspaceField: 'id',
  },
  // 0.2 Pflanzenbibliothek (Schema v2)
  plant: {
    type: 'plant',
    table: 'plants',
    schema: plantSchema,
    conflictFields: ['kind', 'parent', ...plantFieldNames],
    immutable: false,
    softDelete: true,
    workspaceField: 'workspaceId',
  },
  plantOverride: {
    type: 'plantOverride',
    table: 'plantOverrides',
    schema: plantOverrideSchema,
    conflictFields: plantFieldNames,
    immutable: false,
    softDelete: false,
    workspaceField: 'workspaceId',
  },
  plantCategory: {
    type: 'plantCategory',
    table: 'plantCategories',
    schema: plantCategorySchema,
    conflictFields: ['name'],
    immutable: false,
    softDelete: true,
    workspaceField: 'workspaceId',
  },
  // 0.2 Bestand (Schema v3)
  storageLocation: {
    type: 'storageLocation',
    table: 'storageLocations',
    schema: storageLocationSchema,
    conflictFields: ['name', 'parentId'],
    immutable: false,
    softDelete: true,
    workspaceField: 'workspaceId',
  },
  lot: {
    type: 'lot',
    table: 'lots',
    schema: lotSchema,
    conflictFields: lotFieldNames,
    immutable: false,
    softDelete: true,
    workspaceField: 'workspaceId',
  },
  // Bewegungen sind unveränderlich und additiv: gleichzeitige Buchungen gehen nie verloren.
  movement: {
    type: 'movement',
    table: 'movements',
    schema: movementSchema,
    conflictFields: [],
    immutable: true,
    softDelete: false,
    workspaceField: 'workspaceId',
  },
  germinationTest: {
    type: 'germinationTest',
    table: 'germinationTests',
    schema: germinationTestSchema,
    conflictFields: ['startedOn', 'tested', 'germinated', 'days', 'conditions'],
    immutable: false,
    softDelete: true,
    workspaceField: 'workspaceId',
  },
  // 0.2 Einkauf (Schema v4)
  stockRule: {
    type: 'stockRule',
    table: 'stockRules',
    schema: stockRuleSchema,
    conflictFields: ['minimum'],
    immutable: false,
    softDelete: false,
    workspaceField: 'workspaceId',
  },
  shoppingItem: {
    type: 'shoppingItem',
    table: 'shoppingItems',
    schema: shoppingItemSchema,
    conflictFields: ['title', 'quantity', 'note'],
    immutable: false,
    softDelete: true,
    workspaceField: 'workspaceId',
  },
  // 0.2 Fotos (Schema v5): nur Metadaten; Inhalte überträgt der Abgleich gesondert.
  attachment: {
    type: 'attachment',
    table: 'attachments',
    schema: attachmentSchema,
    conflictFields: ['caption'],
    immutable: false,
    softDelete: true,
    workspaceField: 'workspaceId',
  },
  gardenArea: {
    type: 'gardenArea',
    table: 'gardenAreas',
    schema: gardenAreaSchema,
    conflictFields: ['name', 'parentId', 'kind'],
    immutable: false,
    softDelete: true,
    workspaceField: 'workspaceId',
  },
  // 0.3 Anbau (Schema v7): Anzahl und Status werden aus den Ereignissen berechnet.
  cultivationGroup: {
    type: 'cultivationGroup',
    table: 'cultivationGroups',
    schema: cultivationGroupSchema,
    conflictFields: ['plantRef', 'label', 'areaId'],
    immutable: false,
    softDelete: true,
    workspaceField: 'workspaceId',
  },
  cultivationEvent: {
    type: 'cultivationEvent',
    table: 'cultivationEvents',
    schema: cultivationEventSchema,
    conflictFields: ['occurredOn', 'note', 'quality', 'use'],
    immutable: false,
    softDelete: true,
    workspaceField: 'workspaceId',
  },
  // 0.3 Schritt 3: Aufgaben (Schema v8). Automatisch angelegte Aufgaben haben abgeleitete IDs;
  // legen zwei Geräte dieselbe an, führt der Abgleich sie feldweise zusammen.
  task: {
    type: 'task',
    table: 'tasks',
    schema: taskSchema,
    conflictFields: ['title', 'due', 'status'],
    immutable: false,
    softDelete: true,
    workspaceField: 'workspaceId',
  },
  // 0.4 Schritt 1: eigene Regeln (Schema v9). Erzeugte Aufgaben tragen Regel und Version.
  rule: {
    type: 'rule',
    table: 'rules',
    schema: ruleSchema,
    conflictFields: ruleFieldNames,
    immutable: false,
    softDelete: true,
    workspaceField: 'workspaceId',
  },
  // 0.4 Schritt 2: Anbauplanung (Schema v10).
  planEntry: {
    type: 'planEntry',
    table: 'planEntries',
    schema: planEntrySchema,
    conflictFields: planEntryConflictFields,
    immutable: false,
    softDelete: true,
    workspaceField: 'workspaceId',
  },
  // 0.4 Schritt 3: Einzelpflanzen (Schema v11). IDs aus Gruppe und Nummer abgeleitet: Legen zwei
  // Geräte dieselben Pflanzen an, führt der Abgleich sie zusammen.
  individualPlant: {
    type: 'individualPlant',
    table: 'individualPlants',
    schema: individualPlantSchema,
    conflictFields: ['name', 'areaId', 'groupId'],
    immutable: false,
    softDelete: true,
    workspaceField: 'workspaceId',
  },
  // 0.5 Schritt 1: Tagebuch (Schema v12). Fotos daran sind Anhänge mit `entryId`.
  journalEntry: {
    type: 'journalEntry',
    table: 'journalEntries',
    schema: journalEntrySchema,
    conflictFields: journalConflictFields,
    immutable: false,
    softDelete: true,
    workspaceField: 'workspaceId',
  },
} as const satisfies Record<string, EntityDefinition>;

export type EntityType = keyof typeof entityDefinitions;

export function isEntityType(value: string): value is EntityType {
  return Object.hasOwn(entityDefinitions, value);
}

export function entityDefinition(type: EntityType): EntityDefinition {
  return entityDefinitions[type];
}

/** Arbeitsbereich einer Entität laut Registrierung; null, wenn das Feld fehlt. */
export function workspaceOf(definition: EntityDefinition, entity: Record<string, unknown>) {
  const value = entity[definition.workspaceField];
  return typeof value === 'string' ? value : null;
}

export type EntityOf<T extends EntityType> = z.infer<(typeof entityDefinitions)[T]['schema']>;
