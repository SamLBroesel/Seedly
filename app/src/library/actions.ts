import { sha256Hex } from '../data/hash';
import { DomainError, type Repository } from '../data/repository';
import {
  emptyPlantFields,
  plantFieldShapes,
  type Plant,
  type PlantCategory,
  type PlantFieldName,
  type PlantFieldValues,
} from './model';

// Schreibaktionen der Pflanzenbibliothek. Alles über den allgemeinen Schreibpfad (eine
// Transaktion, Operation in der Outbox); Systemdaten werden nie geschrieben.

export type PlantFieldChanges = Partial<PlantFieldValues>;

/**
 * ID der Überschreibung eines Systemeintrags in einem Arbeitsbereich: aus beiden abgeleitet
 * (UUID Version 8 aus SHA-256), damit Geräte ohne Absprache dieselbe Entität anlegen.
 */
export async function overrideId(workspaceId: string, systemKey: string): Promise<string> {
  const hex = await sha256Hex(
    new TextEncoder().encode(`seedly-plant-override:${workspaceId}:${systemKey}`)
      .buffer as ArrayBuffer,
  );
  const variant = ((parseInt(hex.slice(16, 17), 16) & 0x3) | 0x8).toString(16);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-8${hex.slice(13, 16)}-${variant}${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

/**
 * Eigene Angaben zu einem Systemeintrag setzen; `null` setzt ein Feld auf den Bibliothekswert
 * zurück. Legt die Überschreibung beim ersten Mal an (nur mit den gesetzten Feldern).
 */
export async function setSystemPlantFields(
  repository: Repository,
  workspaceId: string,
  systemKey: string,
  changes: PlantFieldChanges,
): Promise<void> {
  const id = await overrideId(workspaceId, systemKey);
  const checked = checkFields(changes);
  await repository.mutate(async (ctx) => {
    const existing = await repository.db.plantOverrides.get(id);
    if (existing) {
      await ctx.update('plantOverride', workspaceId, id, checked);
      return;
    }
    const set = Object.fromEntries(Object.entries(checked).filter(([, value]) => value !== null));
    if (Object.keys(set).length === 0) return;
    await ctx.create('plantOverride', workspaceId, { id, workspaceId, systemKey, ...set });
  });
}

export interface NewPlant {
  kind: 'species' | 'variety';
  /** Art einer Sorte: `system:<key>` oder ID einer eigenen Art. */
  parent: string | null;
  fields: PlantFieldChanges & { name: string };
}

export async function createPlant(
  repository: Repository,
  workspaceId: string,
  input: NewPlant,
): Promise<Plant> {
  if (input.kind === 'species' && input.parent !== null) {
    throw new DomainError('invalid', 'Eine Art hat keine übergeordnete Art');
  }
  if (input.kind === 'variety' && input.parent === null) {
    throw new DomainError('invalid', 'Eine Sorte braucht eine Art');
  }
  const fields = { ...emptyPlantFields(), ...checkFields(input.fields) };
  requireName(fields.name);
  return repository.mutate(async (ctx) => {
    const id = ctx.newId();
    return ctx.create('plant', workspaceId, {
      id,
      workspaceId,
      kind: input.kind,
      parent: input.parent,
      ...fields,
      deletedAt: null,
    });
  });
}

export async function updatePlant(
  repository: Repository,
  workspaceId: string,
  id: string,
  changes: PlantFieldChanges,
): Promise<void> {
  const checked = checkFields(changes);
  if ('name' in checked) requireName(checked.name ?? null);
  await repository.mutate((ctx) => ctx.update('plant', workspaceId, id, checked));
}

export async function deletePlant(
  repository: Repository,
  workspaceId: string,
  id: string,
): Promise<void> {
  await repository.mutate((ctx) => ctx.remove('plant', workspaceId, id));
}

export async function createCategory(
  repository: Repository,
  workspaceId: string,
  name: string,
): Promise<PlantCategory> {
  return repository.mutate(async (ctx) => {
    const id = ctx.newId();
    return ctx.create('plantCategory', workspaceId, { id, workspaceId, name, deletedAt: null });
  });
}

export async function renameCategory(
  repository: Repository,
  workspaceId: string,
  id: string,
  name: string,
): Promise<void> {
  await repository.mutate((ctx) => ctx.update('plantCategory', workspaceId, id, { name }));
}

export async function deleteCategory(
  repository: Repository,
  workspaceId: string,
  id: string,
): Promise<void> {
  await repository.mutate((ctx) => ctx.remove('plantCategory', workspaceId, id));
}

function requireName(name: string | null): void {
  if (name === null || name.trim() === '') {
    throw new DomainError('invalid', 'Name fehlt');
  }
}

/** Jedes Feld einzeln prüfen (verständlicher Fehler je Feld statt am Ende der Transaktion). */
function checkFields(changes: PlantFieldChanges): PlantFieldChanges {
  const checked: Record<string, unknown> = {};
  for (const [field, value] of Object.entries(changes) as [PlantFieldName, unknown][]) {
    if (!(field in plantFieldShapes)) throw new DomainError('invalid', `Unbekanntes Feld ${field}`);
    if (value === undefined) continue;
    if (value === null) {
      checked[field] = null;
      continue;
    }
    const result = plantFieldShapes[field].safeParse(value);
    if (!result.success) throw new DomainError('invalid', `Ungültiger Wert für ${field}`);
    checked[field] = result.data;
  }
  return checked as PlantFieldChanges;
}
