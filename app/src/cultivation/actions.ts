import { derivedId } from '../data/hash';
import { uuidv7 } from '../data/ids';
import { DomainError, type MutationContext, type Repository } from '../data/repository';
import {
  applyTaskRules,
  followUpTaskId,
  onEventDeleted,
  onGroupDeleted,
  type FollowUpOptions,
  type TaskPlan,
} from '../tasks/rules';
import { bookMovement, createLot, reversalId, reverseMovement } from '../inventory/actions';
import { gardenDateSchema, type Lot, type Unit } from '../inventory/model';
import { summarizeGroups } from './lifecycle';
import { activePlant, livingPlantsOf, plantsOfGroup } from './plants';
import {
  cultivationEventSchema,
  cultivationGroupSchema,
  isPlantEventKind,
  type CultivationEvent,
  type CultivationGroup,
  type HarvestQuality,
  type HarvestUnit,
  type HarvestUse,
  type SimpleEventKind,
} from './model';

// Schreibaktionen des Anbaus (0.3 Schritt 2). Alles über den allgemeinen Schreibpfad; eine
// Aussaat mit Charge bucht in derselben Transaktion ab (C7), Löschen bucht zurück.

export interface StartInput {
  plantRef: string | null;
  label: string | null;
  areaId: string | null;
  /** Wie der Anbau beginnt: Vorkultur, Direktsaat, Jungpflanzen setzen oder nur geplant. */
  start: 'sow-indoor' | 'sow-direct' | 'plant-out' | 'planned';
  occurredOn: string;
  count: number | null;
  approximate: boolean;
  /** Charge, aus der gesät bzw. gepflanzt wird (optional). */
  lotId: string | null;
  /** Entnahme in der Einheit der Charge; bei Stück standardmäßig die Anzahl. */
  lotAmount: number | null;
  note: string | null;
}

export interface EventInput {
  kind: SimpleEventKind;
  occurredOn: string;
  count?: number | null;
  approximate?: boolean;
  amount?: number | null;
  unit?: HarvestUnit | null;
  /** Ernte (0.5, E2). */
  quality?: HarvestQuality | null;
  use?: HarvestUse | null;
  areaId?: string | null;
  lotId?: string | null;
  lotAmount?: number | null;
  note?: string | null;
  /**
   * Einzelpflanzen (0.4, E2): Ereignis nur für diese lebenden Pflanzen der Gruppe. Nennt die
   * Auswahl alle lebenden Pflanzen, gilt es für die Gruppe (außer Verlust, der die Pflanzen nennt).
   */
  plantIds?: readonly string[] | null;
}

const text = (value: string | null | undefined) =>
  value === null || value === undefined || value.trim() === '' ? null : value.trim();

export interface EventIds {
  eventId: string;
  /** Buchung aus der Charge, aus dem Ereignis abgeleitet (0.4: keine Doppelbuchung). */
  movementId: string;
  plan: TaskPlan | null;
}

/** Abgeleitete ID der Buchung eines Ereignisses. */
export function eventMovementId(eventId: string): Promise<string> {
  return derivedId(`seedly-event-movement:${eventId}`);
}

/** Vor der Transaktion: IDs des Ereignisses, seiner Buchung und der Folgeaufgabe (WebCrypto). */
export async function prepareEvent(
  followUps: FollowUpOptions | null,
  eventId: string = uuidv7(),
): Promise<EventIds> {
  return {
    eventId,
    movementId: await eventMovementId(eventId),
    plan: { followUpId: await followUpTaskId(eventId), followUps },
  };
}

/**
 * Legt eine Anbaugruppe an, mit erstem Ereignis und gegebenenfalls Buchung aus der Charge.
 * Mit `followUps` legt der feste Ablauf die nächste Tätigkeit als Aufgabe an (C2).
 */
export async function startCultivation(
  repository: Repository,
  workspaceId: string,
  input: StartInput,
  followUps: FollowUpOptions | null = null,
): Promise<CultivationGroup> {
  const ids = await prepareEvent(followUps);
  return repository.mutate((ctx) =>
    startCultivationIn(ctx, repository, workspaceId, input, ids, ctx.newId()),
  );
}

/**
 * Innerhalb einer Transaktion: Gruppe mit vorgegebener ID anlegen (0.4: aus einer Planung mit
 * abgeleiteter ID, damit zwei Geräte dieselbe Gruppe anlegen). Gibt es die Gruppe schon, wird
 * sie zurückgegeben, ohne etwas zu ändern.
 */
export async function startCultivationIn(
  ctx: MutationContext,
  repository: Repository,
  workspaceId: string,
  input: StartInput,
  ids: EventIds,
  groupId: string,
): Promise<CultivationGroup> {
  const existing = await repository.db.cultivationGroups.get(groupId);
  if (existing) return existing;
  const label = text(input.label);
  if (input.areaId !== null) await activeArea(repository, workspaceId, input.areaId);
  const lot = input.lotId ? await activeLot(repository, workspaceId, input.lotId) : null;
  // Ohne eigene Angabe gilt die Pflanze (oder Bezeichnung) der Charge.
  const plantRef = input.plantRef ?? lot?.plantRef ?? null;
  const name = label ?? (plantRef === null ? (lot?.label ?? null) : null);
  if (plantRef === null && name === null) {
    throw new DomainError('invalid', 'Pflanze oder Bezeichnung fehlt');
  }
  const group = await ctx.create('cultivationGroup', workspaceId, {
    id: groupId,
    workspaceId,
    plantRef,
    label: name,
    areaId: input.areaId,
    originLotId: lot?.id ?? null,
    parentGroupId: null,
    note: text(input.note),
    deletedAt: null,
  });
  checkGroup(group);
  if (input.start !== 'planned') {
    await addEventIn(
      ctx,
      repository,
      workspaceId,
      group,
      {
        kind: input.start,
        occurredOn: input.occurredOn,
        count: input.count,
        approximate: input.approximate,
        areaId: input.start === 'plant-out' ? input.areaId : null,
        lotId: lot?.id ?? null,
        lotAmount: input.lotAmount,
      },
      ids,
    );
  }
  return group;
}

export async function updateGroup(
  repository: Repository,
  workspaceId: string,
  id: string,
  changes: Partial<Pick<CultivationGroup, 'label' | 'areaId' | 'note' | 'plantRef'>>,
): Promise<void> {
  await repository.mutate(async (ctx) => {
    const group = await activeGroup(repository, workspaceId, id);
    const next = { ...group, ...changes };
    if (changes.label !== undefined) next.label = text(changes.label);
    if (changes.note !== undefined) next.note = text(changes.note);
    if (next.plantRef === null && next.label === null) {
      throw new DomainError('invalid', 'Pflanze oder Bezeichnung fehlt');
    }
    if (changes.areaId) await activeArea(repository, workspaceId, changes.areaId);
    checkGroup(next);
    const { label, areaId, note, plantRef } = next;
    await ctx.update('cultivationGroup', workspaceId, id, { label, areaId, note, plantRef });
  });
}

/**
 * Löscht eine Gruppe (Löschmarkierung). Ereignisse bleiben als Historie; Buchungen aus Aussaaten
 * bleiben bestehen (das Saatgut ist verbraucht). Eine durch Aufteilen entstandene Gruppe gibt
 * ihre Pflanzen an die Herkunftsgruppe zurück (das Aufteilen-Ereignis wird mit gelöscht).
 */
export async function deleteGroup(
  repository: Repository,
  workspaceId: string,
  id: string,
): Promise<void> {
  await repository.mutate(async (ctx) => {
    await activeGroup(repository, workspaceId, id);
    const splits = (
      await repository.db.cultivationEvents.where('workspaceId').equals(workspaceId).toArray()
    ).filter(
      (event) => event.kind === 'split' && event.targetGroupId === id && event.deletedAt === null,
    );
    for (const split of splits) await ctx.remove('cultivationEvent', workspaceId, split.id);
    // Einzelpflanzen: aus einer Aufteilung übernommene gehen an die Herkunftsgruppe zurück, die
    // übrigen werden mit gelöscht.
    const returned = new Map(
      splits.flatMap((split) => (split.plantIds ?? []).map((plantId) => [plantId, split.groupId])),
    );
    for (const plant of await plantsOfGroup(repository, workspaceId, id)) {
      const back = returned.get(plant.id);
      const parent = back ? await repository.db.cultivationGroups.get(back) : undefined;
      if (parent && parent.deletedAt === null) {
        await ctx.update('individualPlant', workspaceId, plant.id, { groupId: parent.id });
      } else {
        await ctx.remove('individualPlant', workspaceId, plant.id);
      }
    }
    await onGroupDeleted(ctx, repository, workspaceId, id);
    await ctx.remove('cultivationGroup', workspaceId, id);
  });
}

/** Erfasst ein Ereignis an einer Gruppe (C6); Auspflanzen setzt die Fläche der Gruppe. */
export async function addEvent(
  repository: Repository,
  workspaceId: string,
  groupId: string,
  input: EventInput,
  followUps: FollowUpOptions | null = null,
): Promise<CultivationEvent> {
  const ids = await prepareEvent(followUps);
  return repository.mutate(async (ctx) => {
    const group = await activeGroup(repository, workspaceId, groupId);
    return addEventIn(ctx, repository, workspaceId, group, input, ids);
  });
}

/** Für den Abschluss von Aufgaben: Ereignis mit vorgegebener (abgeleiteter) ID erfassen. */
export { addEventIn as recordEventIn };

async function addEventIn(
  ctx: MutationContext,
  repository: Repository,
  workspaceId: string,
  group: CultivationGroup,
  input: EventInput,
  ids: EventIds,
): Promise<CultivationEvent> {
  const { kind } = input;
  const plantIds = await selectPlants(repository, workspaceId, group.id, kind, input.plantIds);
  const counted = ['sow-indoor', 'sow-direct', 'germination', 'prick-out', 'plant-out', 'loss'];
  // Für einzelne Pflanzen zählt die Auswahl (Verlust); andere Anzahlen gelten nur für die Gruppe.
  const count =
    plantIds !== null
      ? kind === 'loss'
        ? plantIds.length
        : null
      : counted.includes(kind)
        ? (input.count ?? null)
        : null;
  if (kind === 'loss' && (count === null || count <= 0)) {
    throw new DomainError('invalid', 'Verlust ohne Anzahl');
  }
  if (kind === 'germination' && count === null) {
    throw new DomainError('invalid', 'Keimung ohne Anzahl');
  }
  const harvest = kind === 'harvest';
  const areaId = kind === 'prick-out' || kind === 'plant-out' ? (input.areaId ?? null) : null;
  if (areaId !== null) await activeArea(repository, workspaceId, areaId);
  const booking =
    plantIds === null &&
    (kind === 'sow-indoor' || kind === 'sow-direct' || kind === 'plant-out') &&
    input.lotId;
  const lot = booking ? await activeLot(repository, workspaceId, input.lotId as string) : null;
  const event = await ctx.create('cultivationEvent', workspaceId, {
    id: ids.eventId,
    workspaceId,
    groupId: group.id,
    kind,
    occurredOn: checkDate(input.occurredOn),
    count,
    // Ungefähr: eine Anzahl der Gruppe oder die Menge einer Ernte (auch je Pflanze, E7).
    approximate: harvest
      ? !!input.amount && (input.approximate ?? false)
      : plantIds === null && count !== null && (input.approximate ?? false),
    amount: harvest ? (input.amount ?? null) : null,
    unit: harvest && input.amount ? (input.unit ?? 'piece') : null,
    ...(harvest ? { quality: input.quality ?? null, use: input.use ?? null } : {}),
    areaId,
    lotId: lot?.id ?? null,
    targetGroupId: null,
    ...(plantIds !== null ? { plantIds } : {}),
    note: text(input.note),
    deletedAt: null,
  });
  checkEvent(event);
  if (lot) {
    await bookMovement(repository, workspaceId, lot.id, {
      kind: 'out',
      amount: bookingAmount(lot, count, input.lotAmount ?? null),
      approximate: input.approximate ?? false,
      occurredOn: event.occurredOn,
      eventId: event.id,
      id: ids.movementId,
    });
  }
  if (plantIds !== null) {
    // Einzelne Pflanzen: Fläche nur an ihnen; Aufgaben und Abläufe der Gruppe bleiben unberührt.
    if (areaId !== null) {
      for (const id of plantIds) {
        await ctx.update('individualPlant', workspaceId, id, { areaId });
      }
    }
    return event;
  }
  if (areaId !== null && areaId !== group.areaId) {
    await ctx.update('cultivationGroup', workspaceId, group.id, { areaId });
  }
  // Aufgabenregeln: offene Aufgaben gleicher Art erledigt, ggf. Folgeaufgabe (C2).
  await applyTaskRules(ctx, repository, workspaceId, group, event, ids.plan);
  return event;
}

/**
 * Prüft die Auswahl einzelner Pflanzen für ein Ereignis; null = ganze Gruppe. Bei einzeln
 * geführten Gruppen braucht ein Verlust die Pflanzen, damit die Anzahl stimmt.
 */
async function selectPlants(
  repository: Repository,
  workspaceId: string,
  groupId: string,
  kind: SimpleEventKind,
  requested: readonly string[] | null | undefined,
): Promise<string[] | null> {
  if (!requested || requested.length === 0) {
    if (kind === 'loss' && (await plantsOfGroup(repository, workspaceId, groupId)).length > 0) {
      throw new DomainError('invalid', 'Verlust: Pflanzen wählen');
    }
    return null;
  }
  if (!isPlantEventKind(kind)) {
    throw new DomainError('invalid', 'Dieses Ereignis gilt nur für die ganze Gruppe');
  }
  const living = await livingPlantsOf(repository, workspaceId, groupId);
  const unique = new Set(requested);
  const chosen = living.filter((plant) => unique.has(plant.id));
  if (chosen.length !== unique.size) {
    for (const id of unique) await activePlant(repository, workspaceId, id);
    throw new DomainError('invalid', 'Pflanze lebt nicht mehr oder gehört nicht zur Gruppe');
  }
  if (kind !== 'loss' && chosen.length === living.length) return null;
  return chosen.map((plant) => plant.id);
}

/** Entnahme aus der Charge: eigene Angabe, sonst bei Stück die Anzahl; unbekannt bleibt unbekannt. */
function bookingAmount(lot: Lot, count: number | null, amount: number | null): number | null {
  const unit: Unit = lot.unit;
  if (unit === 'unknown') return null;
  if (amount !== null) return amount;
  if (unit === 'piece' && count !== null && count > 0) return count;
  throw new DomainError('invalid', 'Entnahme aus der Charge fehlt');
}

type EventChanges = Partial<Pick<CultivationEvent, 'occurredOn' | 'note' | 'quality' | 'use'>>;

/**
 * Ändert Datum oder Notiz eines Ereignisses, bei einer Ernte auch Qualität und Verwendung
 * (Mengen: löschen und neu erfassen).
 */
export async function updateEvent(
  repository: Repository,
  workspaceId: string,
  id: string,
  changes: EventChanges,
): Promise<void> {
  await repository.mutate(async (ctx) => {
    const event = await activeEvent(repository, workspaceId, id);
    const checked: EventChanges = {};
    if (changes.occurredOn !== undefined) checked.occurredOn = checkDate(changes.occurredOn);
    if (changes.note !== undefined) checked.note = text(changes.note);
    if (changes.quality !== undefined || changes.use !== undefined) {
      if (event.kind !== 'harvest') throw new DomainError('invalid', 'Nur bei einer Ernte');
      const parsed = cultivationEventSchema
        .pick({ quality: true, use: true })
        .safeParse({ quality: changes.quality, use: changes.use });
      if (!parsed.success) throw new DomainError('invalid', 'Ungültige Angaben zur Ernte');
      if (changes.quality !== undefined) checked.quality = parsed.data.quality ?? null;
      if (changes.use !== undefined) checked.use = parsed.data.use ?? null;
    }
    await ctx.update('cultivationEvent', workspaceId, id, checked);
  });
}

/**
 * Löscht ein Ereignis. Eine Buchung aus diesem Ereignis wird per Gegenbuchung zurückgenommen;
 * die ID der Gegenbuchung ist abgeleitet, damit zwei Geräte nicht doppelt zurückbuchen.
 * Aufteilen nimmt man zurück, indem man die neue Gruppe löscht.
 */
export async function deleteEvent(
  repository: Repository,
  workspaceId: string,
  id: string,
): Promise<void> {
  const movements = await repository.db.movements.where('eventId').equals(id).toArray();
  const reversals = await Promise.all(
    movements.map(async (movement) => ({ movement, id: await reversalId(movement.id) })),
  );
  await repository.mutate(async (ctx) => {
    const event = await activeEvent(repository, workspaceId, id);
    if (event.kind === 'split') {
      throw new DomainError('invalid', 'Aufteilen: die neue Gruppe löschen');
    }
    for (const reversal of reversals) {
      if (reversal.movement.amount === null || (await repository.db.movements.get(reversal.id))) {
        continue;
      }
      const lot = await repository.db.lots.get(reversal.movement.lotId);
      if (!lot || lot.deletedAt !== null) continue;
      await reverseMovement(repository, workspaceId, reversal.movement.id, reversal.id);
    }
    await onEventDeleted(ctx, repository, workspaceId, id);
    await ctx.remove('cultivationEvent', workspaceId, id);
  });
}

/** Teilt Pflanzen in eine neue Gruppe ab (C8), z. B. beim Auspflanzen in ein zweites Beet. */
export async function splitGroup(
  repository: Repository,
  workspaceId: string,
  groupId: string,
  input: {
    count: number;
    areaId: string | null;
    occurredOn: string;
    label?: string | null;
    /** Einzeln geführte Gruppe (0.4, E2): diese lebenden Pflanzen ziehen mit um. */
    plantIds?: readonly string[] | null;
  },
): Promise<CultivationGroup> {
  return repository.mutate(async (ctx) => {
    const source = await activeGroup(repository, workspaceId, groupId);
    const individual = (await plantsOfGroup(repository, workspaceId, groupId)).length > 0;
    let moving: string[] | null = null;
    let count = input.count;
    if (individual) {
      const living = await livingPlantsOf(repository, workspaceId, groupId);
      const wanted = new Set(input.plantIds ?? []);
      moving = living.filter((plant) => wanted.has(plant.id)).map((plant) => plant.id);
      if (moving.length === 0) throw new DomainError('invalid', 'Pflanzen wählen');
      if (moving.length !== wanted.size) {
        throw new DomainError('invalid', 'Pflanze lebt nicht mehr oder gehört nicht zur Gruppe');
      }
      count = moving.length;
    } else {
      if (input.plantIds && input.plantIds.length > 0) {
        throw new DomainError('invalid', 'Gruppe wird nicht einzeln geführt');
      }
      if (!Number.isInteger(count) || count <= 0) {
        throw new DomainError('invalid', 'Anzahl fehlt');
      }
      const [groups, events] = await Promise.all([
        repository.db.cultivationGroups.where('workspaceId').equals(workspaceId).toArray(),
        repository.db.cultivationEvents.where('workspaceId').equals(workspaceId).toArray(),
      ]);
      const available = summarizeGroups(groups, events).get(groupId)?.count ?? null;
      if (available !== null && count > available) {
        throw new DomainError('invalid', 'Mehr als vorhanden');
      }
    }
    if (input.areaId !== null) await activeArea(repository, workspaceId, input.areaId);
    const target = await ctx.create('cultivationGroup', workspaceId, {
      id: ctx.newId(),
      workspaceId,
      plantRef: source.plantRef,
      label: input.label === undefined ? source.label : text(input.label),
      areaId: input.areaId,
      originLotId: source.originLotId,
      parentGroupId: source.id,
      note: null,
      deletedAt: null,
    });
    checkGroup(target);
    await ctx.create('cultivationEvent', workspaceId, {
      id: ctx.newId(),
      workspaceId,
      groupId: source.id,
      kind: 'split',
      occurredOn: checkDate(input.occurredOn),
      count,
      approximate: false,
      amount: null,
      unit: null,
      areaId: input.areaId,
      lotId: null,
      targetGroupId: target.id,
      ...(moving !== null ? { plantIds: moving } : {}),
      note: null,
      deletedAt: null,
    });
    // Umziehende Pflanzen: neue Gruppe; mit Zielfläche gilt die Fläche der neuen Gruppe.
    for (const id of moving ?? []) {
      await ctx.update('individualPlant', workspaceId, id, {
        groupId: target.id,
        ...(input.areaId !== null ? { areaId: null } : {}),
      });
    }
    return target;
  });
}

/** Saatgut gewonnen (F04): legt eine neue Charge an und vermerkt sie als Ereignis. */
export async function collectSeed(
  repository: Repository,
  workspaceId: string,
  groupId: string,
  input: { occurredOn: string; amount: number | null; unit: Unit; note?: string | null },
): Promise<Lot> {
  return repository.mutate(async (ctx) => {
    const group = await activeGroup(repository, workspaceId, groupId);
    const year = Number(checkDate(input.occurredOn).slice(0, 4));
    const lot = await createLot(
      repository,
      workspaceId,
      {
        plantRef: group.plantRef,
        label: group.label,
        materialType: 'seed',
        unit: input.unit,
        harvestYear: year,
        supplier: null,
        note: null,
      },
      input.unit === 'unknown'
        ? null
        : { amount: input.amount, approximate: true, occurredOn: input.occurredOn },
    );
    const event = await ctx.create('cultivationEvent', workspaceId, {
      id: ctx.newId(),
      workspaceId,
      groupId,
      kind: 'seed-collect',
      occurredOn: input.occurredOn,
      count: null,
      approximate: false,
      amount: null,
      unit: null,
      areaId: null,
      lotId: lot.id,
      targetGroupId: null,
      note: text(input.note),
      deletedAt: null,
    });
    checkEvent(event);
    return lot;
  });
}

// ---------- Hilfen ----------

function checkDate(value: string): string {
  if (!gardenDateSchema.safeParse(value).success) {
    throw new DomainError('invalid', 'Ungültiges Datum');
  }
  return value;
}

function checkGroup(group: Omit<CultivationGroup, 'createdAt' | 'updatedAt'>): void {
  if (!cultivationGroupSchema.omit({ createdAt: true, updatedAt: true }).safeParse(group).success) {
    throw new DomainError('invalid', 'Ungültige Angaben zum Anbau');
  }
}

function checkEvent(event: Omit<CultivationEvent, 'createdAt' | 'updatedAt'>): void {
  if (!cultivationEventSchema.omit({ createdAt: true, updatedAt: true }).safeParse(event).success) {
    throw new DomainError('invalid', 'Ungültige Angaben zum Ereignis');
  }
}

async function activeGroup(repository: Repository, workspaceId: string, id: string) {
  const group = await repository.db.cultivationGroups.get(id);
  if (!group || group.workspaceId !== workspaceId) {
    throw new DomainError('not-found', 'Anbau nicht gefunden');
  }
  if (group.deletedAt !== null) throw new DomainError('deleted', 'Anbau ist gelöscht');
  return group;
}

async function activeEvent(repository: Repository, workspaceId: string, id: string) {
  const event = await repository.db.cultivationEvents.get(id);
  if (!event || event.workspaceId !== workspaceId) {
    throw new DomainError('not-found', 'Ereignis nicht gefunden');
  }
  if (event.deletedAt !== null) throw new DomainError('deleted', 'Ereignis ist gelöscht');
  return event;
}

async function activeLot(repository: Repository, workspaceId: string, id: string) {
  const lot = await repository.db.lots.get(id);
  if (!lot || lot.workspaceId !== workspaceId) {
    throw new DomainError('not-found', 'Charge nicht gefunden');
  }
  if (lot.deletedAt !== null) throw new DomainError('deleted', 'Charge ist gelöscht');
  return lot;
}

async function activeArea(repository: Repository, workspaceId: string, id: string) {
  const area = await repository.db.gardenAreas.get(id);
  if (!area || area.workspaceId !== workspaceId) {
    throw new DomainError('not-found', 'Fläche nicht gefunden');
  }
  if (area.deletedAt !== null) throw new DomainError('deleted', 'Fläche ist gelöscht');
  return area;
}
