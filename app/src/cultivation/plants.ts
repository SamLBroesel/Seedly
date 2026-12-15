import { derivedId } from '../data/hash';
import { DomainError, type MutationContext, type Repository } from '../data/repository';
import { plantStates } from './lifecycle';
import {
  individualPlantSchema,
  maxPlantsPerGroup,
  type IndividualPlant,
  type CultivationGroup,
} from './model';

// Einzelpflanzen (0.4 Schritt 3, E2). Eine Gruppe wird „einzeln geführt“, sobald sie Pflanzen
// hat; ihre Anzahl ergibt sich dann aus den lebenden Pflanzen. IDs sind aus Gruppe und Nummer
// abgeleitet: Zwei Geräte, die dieselbe Gruppe gleichzeitig einzeln führen, legen dieselben
// Pflanzen an, und der Abgleich führt sie zusammen statt die Anzahl zu verdoppeln.

/** Abgeleitete ID der Pflanze Nr. `number`, angelegt in Gruppe `groupId`. */
export function plantId(groupId: string, number: number): Promise<string> {
  return derivedId(`seedly-plant:${groupId}:${number}`);
}

export interface PlantSlot {
  id: string;
  number: number;
}

/**
 * Vor der Transaktion (WebCrypto): IDs und Nummern für `count` neue Pflanzen der Gruppe. Nummern
 * zählen ab 1; übersprungen wird, was in der Gruppe schon vergeben ist (auch durch Aufteilen
 * übernommene Pflanzen) oder dessen ID es schon gibt (gelöscht oder weitergegeben). Auf zwei
 * Geräten mit gleichem Stand ergibt sich dasselbe.
 */
export async function prepareSlots(
  repository: Repository,
  workspaceId: string,
  groupId: string,
  count: number,
): Promise<PlantSlot[]> {
  if (!Number.isInteger(count) || count <= 0 || count > maxPlantsPerGroup) {
    throw new DomainError('invalid', 'Anzahl fehlt');
  }
  const plants = await repository.db.individualPlants
    .where('workspaceId')
    .equals(workspaceId)
    .toArray();
  const ids = new Set(plants.map((plant) => plant.id));
  const used = new Set(
    plants
      .filter((plant) => plant.groupId === groupId && plant.deletedAt === null)
      .map((plant) => plant.number),
  );
  const slots: PlantSlot[] = [];
  for (let number = 1; slots.length < count && number <= 100_000; number += 1) {
    if (used.has(number)) continue;
    const id = await plantId(groupId, number);
    if (!ids.has(id)) slots.push({ id, number });
  }
  return slots;
}

/** Nicht gelöschte Pflanzen einer Gruppe, nach Nummer. */
export async function plantsOfGroup(
  repository: Repository,
  workspaceId: string,
  groupId: string,
): Promise<IndividualPlant[]> {
  const plants = await repository.db.individualPlants.where('groupId').equals(groupId).toArray();
  return plants
    .filter((plant) => plant.workspaceId === workspaceId && plant.deletedAt === null)
    .sort((a, b) => a.number - b.number || a.id.localeCompare(b.id));
}

/** Lebende Pflanzen einer Gruppe (für Ereignisse, Aufteilen und die Anzahl). */
export async function livingPlantsOf(
  repository: Repository,
  workspaceId: string,
  groupId: string,
): Promise<IndividualPlant[]> {
  const plants = await plantsOfGroup(repository, workspaceId, groupId);
  if (plants.length === 0) return [];
  const events = await repository.db.cultivationEvents
    .where('workspaceId')
    .equals(workspaceId)
    .toArray();
  const states = plantStates(plants, events);
  return plants.filter((plant) => states.get(plant.id)?.status === 'alive');
}

/**
 * „Einzeln führen“ bzw. weitere Pflanzen hinzufügen: legt `count` nummerierte Pflanzen an
 * (höchstens 100 je Gruppe). Die Gruppe zählt danach nur noch ihre lebenden Pflanzen.
 */
export async function addPlants(
  repository: Repository,
  workspaceId: string,
  groupId: string,
  count: number,
): Promise<IndividualPlant[]> {
  const slots = await prepareSlots(repository, workspaceId, groupId, count);
  return repository.mutate(async (ctx) => {
    await activeGroupOf(repository, workspaceId, groupId);
    const existing = await plantsOfGroup(repository, workspaceId, groupId);
    if (existing.length + slots.length > maxPlantsPerGroup) {
      throw new DomainError('invalid', `Höchstens ${maxPlantsPerGroup} Pflanzen je Gruppe`);
    }
    const created: IndividualPlant[] = [];
    for (const slot of slots) {
      // Zwischen Vorbereitung und Transaktion angelegt (z. B. Abgleich): nicht doppelt anlegen.
      if (await repository.db.individualPlants.get(slot.id)) continue;
      if (existing.some((plant) => plant.number === slot.number)) continue;
      created.push(await createPlantIn(ctx, workspaceId, groupId, slot));
    }
    return created;
  });
}

async function createPlantIn(
  ctx: MutationContext,
  workspaceId: string,
  groupId: string,
  slot: PlantSlot,
): Promise<IndividualPlant> {
  const plant = await ctx.create('individualPlant', workspaceId, {
    id: slot.id,
    workspaceId,
    groupId,
    number: slot.number,
    name: null,
    areaId: null,
    note: null,
    deletedAt: null,
  });
  individualPlantSchema.parse(plant);
  return plant;
}

const text = (value: string | null | undefined) =>
  value === null || value === undefined || value.trim() === '' ? null : value.trim();

/** Name, eigene Fläche oder Notiz einer Pflanze ändern. */
export async function updatePlant(
  repository: Repository,
  workspaceId: string,
  id: string,
  changes: Partial<Pick<IndividualPlant, 'name' | 'areaId' | 'note'>>,
): Promise<void> {
  await repository.mutate(async (ctx) => {
    const plant = await activePlant(repository, workspaceId, id);
    await activeGroupOf(repository, workspaceId, plant.groupId);
    const checked: Partial<Pick<IndividualPlant, 'name' | 'areaId' | 'note'>> = {};
    if (changes.name !== undefined) checked.name = text(changes.name);
    if (changes.note !== undefined) checked.note = text(changes.note);
    if (changes.areaId !== undefined) {
      if (changes.areaId !== null) await activeAreaOf(repository, workspaceId, changes.areaId);
      checked.areaId = changes.areaId;
    }
    const next = { ...plant, ...checked };
    if (!individualPlantSchema.safeParse(next).success) {
      throw new DomainError('invalid', 'Ungültige Angaben zur Pflanze');
    }
    await ctx.update('individualPlant', workspaceId, id, checked);
  });
}

/**
 * Löscht eine Pflanze (irrtümlich angelegt). Ereignisse mit ihr bleiben als Historie. Eine
 * gestorbene Pflanze erfasst man dagegen als Verlust; das hält den Verlauf vollständig.
 */
export async function deletePlant(
  repository: Repository,
  workspaceId: string,
  id: string,
): Promise<void> {
  await repository.mutate(async (ctx) => {
    await activePlant(repository, workspaceId, id);
    await ctx.remove('individualPlant', workspaceId, id);
  });
}

// ---------- Hilfen (auch für actions.ts) ----------

export async function activePlant(repository: Repository, workspaceId: string, id: string) {
  const plant = await repository.db.individualPlants.get(id);
  if (!plant || plant.workspaceId !== workspaceId) {
    throw new DomainError('not-found', 'Pflanze nicht gefunden');
  }
  if (plant.deletedAt !== null) throw new DomainError('deleted', 'Pflanze ist gelöscht');
  return plant;
}

async function activeGroupOf(
  repository: Repository,
  workspaceId: string,
  id: string,
): Promise<CultivationGroup> {
  const group = await repository.db.cultivationGroups.get(id);
  if (!group || group.workspaceId !== workspaceId) {
    throw new DomainError('not-found', 'Anbau nicht gefunden');
  }
  if (group.deletedAt !== null) throw new DomainError('deleted', 'Anbau ist gelöscht');
  return group;
}

async function activeAreaOf(repository: Repository, workspaceId: string, id: string) {
  const area = await repository.db.gardenAreas.get(id);
  if (!area || area.workspaceId !== workspaceId || area.deletedAt !== null) {
    throw new DomainError('not-found', 'Fläche nicht gefunden');
  }
  return area;
}
