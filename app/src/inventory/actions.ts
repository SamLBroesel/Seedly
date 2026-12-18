import { derivedId } from '../data/hash';
import { DomainError, type Repository } from '../data/repository';
import {
  gardenDateSchema,
  germinationTestSchema,
  lotFieldNames,
  lotSchema,
  movementSchema,
  stockRuleSchema,
  wholeUnits,
  type GerminationTest,
  type Lot,
  type LotFieldName,
  type LotFields,
  type Movement,
  type ShoppingItem,
  type StorageLocation,
  type Unit,
} from './model';
import { buildLocationTree, signedAmount } from './stock';
import { ruleKey } from './supply';

// Schreibaktionen des Bestands. Alles über den allgemeinen Schreibpfad (eine Transaktion,
// Operationen in der Outbox). Prüfungen hier betreffen nur dieses Gerät; was der Abgleich
// trotzdem zusammenführt (Zyklen, Buchungen auf gelöschte Chargen, andere Einheit), fängt die
// Rechenlogik in stock.ts sichtbar ab.

/** Heutiges Gartendatum in der Zeitzone des Geräts (ohne Uhrzeit). */
export function gardenDate(date: Date = new Date()): string {
  const pad = (value: number) => value.toString().padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

// ---------- Lagerorte ----------

export interface LocationInput {
  name: string;
  parentId: string | null;
  note?: string | null;
}

export async function createLocation(
  repository: Repository,
  workspaceId: string,
  input: LocationInput,
): Promise<StorageLocation> {
  return repository.mutate(async (ctx) => {
    if (input.parentId !== null) await activeLocation(repository, workspaceId, input.parentId);
    return ctx.create('storageLocation', workspaceId, {
      id: ctx.newId(),
      workspaceId,
      name: input.name,
      parentId: input.parentId,
      note: input.note ?? null,
      deletedAt: null,
    });
  });
}

export async function updateLocation(
  repository: Repository,
  workspaceId: string,
  id: string,
  changes: Partial<LocationInput>,
): Promise<void> {
  await repository.mutate(async (ctx) => {
    if (changes.parentId !== undefined && changes.parentId !== null) {
      await activeLocation(repository, workspaceId, changes.parentId);
      const all = await repository.db.storageLocations
        .where('workspaceId')
        .equals(workspaceId)
        .toArray();
      if (buildLocationTree(all, 'de').subtree(id).has(changes.parentId)) {
        throw new DomainError('invalid', 'Ein Lagerort kann nicht in sich selbst liegen');
      }
    }
    await ctx.update('storageLocation', workspaceId, id, changes);
  });
}

/**
 * Löscht einen Lagerort. Unterorte und Chargen wandern ausdrücklich zum übergeordneten Ort
 * (oder nach oben). Was ein anderes Gerät gleichzeitig hineinlegt, zeigt die Rechenlogik
 * ebenfalls beim nächsten aktiven Vorfahren.
 */
export async function deleteLocation(
  repository: Repository,
  workspaceId: string,
  id: string,
): Promise<void> {
  await repository.mutate(async (ctx) => {
    const location = await activeLocation(repository, workspaceId, id);
    const children = await repository.db.storageLocations
      .where('workspaceId')
      .equals(workspaceId)
      .filter((child) => child.parentId === id && child.deletedAt === null)
      .toArray();
    for (const child of children) {
      await ctx.update('storageLocation', workspaceId, child.id, { parentId: location.parentId });
    }
    const lots = await repository.db.lots
      .where('workspaceId')
      .equals(workspaceId)
      .filter((lot) => lot.locationId === id && lot.deletedAt === null)
      .toArray();
    for (const lot of lots) {
      await ctx.update('lot', workspaceId, lot.id, { locationId: location.parentId });
    }
    await ctx.remove('storageLocation', workspaceId, id);
  });
}

// ---------- Chargen ----------

export type LotInput = Partial<LotFields> & Pick<LotFields, 'materialType' | 'unit'>;

export interface InitialStock {
  amount: number | null;
  approximate: boolean;
  occurredOn: string;
}

export function emptyLotFields(): LotFields {
  return {
    plantRef: null,
    label: null,
    materialType: 'seed',
    unit: 'piece',
    locationId: null,
    supplier: null,
    productCode: null,
    purchaseYear: null,
    harvestYear: null,
    bestBeforeYear: null,
    organic: null,
    hybrid: null,
    price: null,
    manufacturerGermination: null,
    note: null,
  };
}

/** Legt eine Charge an, auf Wunsch mit Anfangsbestand als Zugang (eine Transaktion). */
export async function createLot(
  repository: Repository,
  workspaceId: string,
  input: LotInput,
  initial: InitialStock | null = null,
): Promise<Lot> {
  const fields = { ...emptyLotFields(), ...checkLotFields(input) };
  requireLabel(fields);
  return repository.mutate(async (ctx) => {
    if (fields.locationId !== null) {
      await activeLocation(repository, workspaceId, fields.locationId);
    }
    const lot = await ctx.create('lot', workspaceId, {
      id: ctx.newId(),
      workspaceId,
      ...fields,
      deletedAt: null,
    });
    if (initial !== null) {
      await ctx.create('movement', workspaceId, {
        id: ctx.newId(),
        workspaceId,
        lotId: lot.id,
        kind: 'in',
        ...checkAmount('in', lot.unit, initial.amount),
        unit: lot.unit,
        approximate: initial.approximate,
        occurredOn: checkDate(initial.occurredOn),
        fromLocationId: null,
        toLocationId: null,
        correctsId: null,
        eventId: null,
        note: null,
      });
    }
    return lot;
  });
}

/**
 * Ändert Angaben einer Charge. Den Lagerort ändert nur `relocateLot` (Bewegung im Verlauf);
 * die Einheit nur, solange nichts gebucht ist (keine Umrechnung, B3).
 */
export async function updateLot(
  repository: Repository,
  workspaceId: string,
  id: string,
  changes: Partial<LotFields>,
): Promise<void> {
  if ('locationId' in changes) {
    throw new DomainError('invalid', 'Lagerort nur über Umlagern ändern');
  }
  const checked = checkLotFields(changes);
  await repository.mutate(async (ctx) => {
    const current = await activeLot(repository, workspaceId, id);
    requireLabel({ ...current, ...checked });
    if (checked.unit !== undefined && checked.unit !== current.unit) {
      const booked = await repository.db.movements
        .where('lotId')
        .equals(id)
        .filter((movement) => movement.kind !== 'relocate')
        .count();
      if (booked > 0) throw new DomainError('invalid', 'Einheit nach Buchungen nicht änderbar');
    }
    await ctx.update('lot', workspaceId, id, checked);
  });
}

export async function deleteLot(
  repository: Repository,
  workspaceId: string,
  id: string,
): Promise<void> {
  await repository.mutate((ctx) => ctx.remove('lot', workspaceId, id));
}

// ---------- Bewegungen ----------

export interface BookingInput {
  kind: 'in' | 'out' | 'correction';
  /** Zugang/Entnahme positiv; Korrektur mit Vorzeichen; null bei „Menge unbekannt“. */
  amount: number | null;
  approximate: boolean;
  occurredOn: string;
  note?: string | null;
  /** Buchung aus einem Anbauereignis (Aussaat, 0.3). */
  eventId?: string | null;
  /**
   * Vorgegebene (abgeleitete) ID, z. B. aus dem Ereignis: Erfassen zwei Geräte dasselbe Ereignis,
   * entsteht genau eine Buchung (Bewegungen sind unveränderlich, eine zweite Anlage wird beim
   * Abgleich ignoriert). Lokal schon vorhanden: keine zweite Buchung.
   */
  id?: string;
}

export async function bookMovement(
  repository: Repository,
  workspaceId: string,
  lotId: string,
  input: BookingInput,
): Promise<Movement> {
  return repository.mutate(async (ctx) => {
    const lot = await activeLot(repository, workspaceId, lotId);
    if (input.id) {
      const existing = await repository.db.movements.get(input.id);
      if (existing) return existing;
    }
    return ctx.create('movement', workspaceId, {
      id: input.id ?? ctx.newId(),
      workspaceId,
      lotId,
      kind: input.kind,
      ...checkAmount(input.kind, lot.unit, input.amount),
      unit: lot.unit,
      approximate: input.approximate,
      occurredOn: checkDate(input.occurredOn),
      fromLocationId: null,
      toLocationId: null,
      correctsId: null,
      eventId: input.eventId ?? null,
      note: checkNote(input.note ?? null),
    });
  });
}

/** Lagert eine Charge um: Bewegung im Verlauf und neuer Lagerort an der Charge. */
export async function relocateLot(
  repository: Repository,
  workspaceId: string,
  lotId: string,
  toLocationId: string | null,
  occurredOn: string,
): Promise<void> {
  await repository.mutate(async (ctx) => {
    const lot = await activeLot(repository, workspaceId, lotId);
    if (lot.locationId === toLocationId) return;
    if (toLocationId !== null) await activeLocation(repository, workspaceId, toLocationId);
    await ctx.create('movement', workspaceId, {
      id: ctx.newId(),
      workspaceId,
      lotId,
      kind: 'relocate',
      amount: null,
      unit: lot.unit,
      approximate: false,
      occurredOn: checkDate(occurredOn),
      fromLocationId: lot.locationId,
      toLocationId,
      correctsId: null,
      eventId: null,
      note: null,
    });
    await ctx.update('lot', workspaceId, lotId, { locationId: toLocationId });
  });
}

/** ID der Gegenbuchung: abgeleitet, damit zwei Geräte dieselbe Buchung nur einmal stornieren. */
export function reversalId(movementId: string): Promise<string> {
  return derivedId(`seedly-reversal:${movementId}`);
}

/**
 * Storniert eine Buchung per Gegenbuchung mit Korrekturbezug (DOMAIN). Die ursprüngliche
 * Bewegung bleibt unverändert im Verlauf. Die Gegenbuchung ist vollständig aus der Buchung
 * abgeleitet (ID, Gartendatum, Zeitstempel): Stornieren zwei Geräte gleichzeitig, entsteht genau
 * eine, inhaltsgleiche Bewegung (unveränderliche Entitäten mit gleicher ID sind immer gleich).
 * `id` (aus `reversalId`) muss vorab berechnet sein, wenn der Aufruf in einer bestehenden
 * Transaktion läuft (WebCrypto beendet sie sonst).
 */
export async function reverseMovement(
  repository: Repository,
  workspaceId: string,
  movementId: string,
  id?: string,
): Promise<Movement> {
  const reversal = id ?? (await reversalId(movementId));
  return repository.mutate(async (ctx) => {
    const original = await repository.db.movements.get(movementId);
    if (!original || original.workspaceId !== workspaceId) {
      throw new DomainError('not-found', 'Buchung nicht gefunden');
    }
    if (original.kind === 'relocate' || original.amount === null) {
      throw new DomainError('invalid', 'Buchung ohne Menge kann nicht storniert werden');
    }
    const reversed = await repository.db.movements
      .where('lotId')
      .equals(original.lotId)
      .filter((movement) => movement.correctsId === movementId)
      .count();
    if (reversed > 0) throw new DomainError('invalid', 'Buchung ist bereits storniert');
    await activeLot(repository, workspaceId, original.lotId);
    return ctx.create('movement', workspaceId, {
      id: reversal,
      workspaceId,
      lotId: original.lotId,
      kind: 'correction',
      amount: -signedAmount(original),
      unit: original.unit,
      approximate: original.approximate,
      occurredOn: original.occurredOn,
      fromLocationId: null,
      toLocationId: null,
      correctsId: movementId,
      eventId: null,
      note: null,
      createdAt: original.createdAt,
      updatedAt: original.createdAt,
    });
  });
}

// ---------- Keimtests ----------

export type GerminationInput = Pick<
  GerminationTest,
  'startedOn' | 'tested' | 'germinated' | 'days' | 'conditions'
>;

export async function createGerminationTest(
  repository: Repository,
  workspaceId: string,
  lotId: string,
  input: GerminationInput,
): Promise<GerminationTest> {
  checkGermination(input);
  return repository.mutate(async (ctx) => {
    await activeLot(repository, workspaceId, lotId);
    return ctx.create('germinationTest', workspaceId, {
      id: ctx.newId(),
      workspaceId,
      lotId,
      ...input,
      deletedAt: null,
    });
  });
}

export async function updateGerminationTest(
  repository: Repository,
  workspaceId: string,
  id: string,
  changes: Partial<GerminationInput>,
): Promise<void> {
  await repository.mutate(async (ctx) => {
    const current = await repository.db.germinationTests.get(id);
    if (current) checkGermination({ ...current, ...changes });
    await ctx.update('germinationTest', workspaceId, id, changes);
  });
}

export async function deleteGerminationTest(
  repository: Repository,
  workspaceId: string,
  id: string,
): Promise<void> {
  await repository.mutate((ctx) => ctx.remove('germinationTest', workspaceId, id));
}

// ---------- Prüfungen ----------

async function activeLocation(
  repository: Repository,
  workspaceId: string,
  id: string,
): Promise<StorageLocation> {
  const location = await repository.db.storageLocations.get(id);
  if (!location || location.workspaceId !== workspaceId) {
    throw new DomainError('not-found', 'Lagerort nicht gefunden');
  }
  if (location.deletedAt !== null) throw new DomainError('deleted', 'Lagerort ist gelöscht');
  return location;
}

async function activeLot(repository: Repository, workspaceId: string, id: string): Promise<Lot> {
  const lot = await repository.db.lots.get(id);
  if (!lot || lot.workspaceId !== workspaceId) {
    throw new DomainError('not-found', 'Charge nicht gefunden');
  }
  if (lot.deletedAt !== null) throw new DomainError('deleted', 'Charge ist gelöscht');
  return lot;
}

function requireLabel(fields: Pick<LotFields, 'plantRef' | 'label'>): void {
  if (fields.plantRef === null && (fields.label === null || fields.label.trim() === '')) {
    throw new DomainError('invalid', 'Pflanze oder Bezeichnung fehlt');
  }
}

function checkLotFields(changes: Partial<LotFields>): Partial<LotFields> {
  const shape = lotSchema.shape;
  const checked: Record<string, unknown> = {};
  for (const [field, value] of Object.entries(changes) as [LotFieldName, unknown][]) {
    if (!lotFieldNames.includes(field))
      throw new DomainError('invalid', `Unbekanntes Feld ${field}`);
    if (value === undefined) continue;
    const result = shape[field].safeParse(value);
    if (!result.success) throw new DomainError('invalid', `Ungültiger Wert für ${field}`);
    checked[field] = result.data;
  }
  return checked as Partial<LotFields>;
}

function checkAmount(
  kind: Movement['kind'],
  unit: Unit,
  amount: number | null,
): { amount: number | null } {
  if (unit === 'unknown') {
    if (amount !== null) throw new DomainError('invalid', 'Menge unbekannt: keine Menge buchen');
    return { amount: null };
  }
  if (amount === null || !Number.isFinite(amount)) {
    throw new DomainError('invalid', 'Menge fehlt');
  }
  if (kind === 'correction' ? amount === 0 : amount <= 0) {
    throw new DomainError('invalid', 'Menge muss größer als null sein');
  }
  if (wholeUnits.includes(unit) && !Number.isInteger(amount)) {
    throw new DomainError('invalid', 'Menge muss ganzzahlig sein');
  }
  if (!movementSchema.shape.amount.safeParse(amount).success) {
    throw new DomainError('invalid', 'Menge zu groß');
  }
  return { amount };
}

function checkDate(value: string): string {
  if (!gardenDateSchema.safeParse(value).success)
    throw new DomainError('invalid', 'Ungültiges Datum');
  return value;
}

function checkNote(value: string | null): string | null {
  if (value === null || value.trim() === '') return null;
  if (!movementSchema.shape.note.safeParse(value).success) {
    throw new DomainError('invalid', 'Notiz zu lang');
  }
  return value.trim();
}

function checkGermination(input: GerminationInput): void {
  const shape = germinationTestSchema.shape;
  const valid =
    gardenDateSchema.safeParse(input.startedOn).success &&
    shape.tested.safeParse(input.tested).success &&
    shape.germinated.safeParse(input.germinated).success &&
    shape.days.safeParse(input.days).success &&
    shape.conditions.safeParse(input.conditions).success;
  if (!valid) throw new DomainError('invalid', 'Ungültige Angaben zum Keimtest');
  if (input.germinated !== null && input.germinated > input.tested) {
    throw new DomainError('invalid', 'Mehr gekeimt als getestet');
  }
}

// ---------- Mindestbestand und Einkauf (B8) ----------

export function stockRuleId(
  workspaceId: string,
  target: { plantRef: string } | { lotId: string },
  unit: Unit,
): Promise<string> {
  return derivedId(`seedly-stock-rule:${workspaceId}:${ruleKey(target, unit)}`);
}

/** Setzt oder entfernt (`null`) den Mindestbestand für eine Charge oder eine Pflanze. */
export async function setStockRule(
  repository: Repository,
  workspaceId: string,
  target: { plantRef: string } | { lotId: string },
  unit: Unit,
  minimum: number | null,
): Promise<void> {
  if (unit === 'unknown') throw new DomainError('invalid', 'Ohne Menge kein Mindestbestand');
  if (minimum !== null && !stockRuleSchema.shape.minimum.safeParse(minimum).success) {
    throw new DomainError('invalid', 'Ungültiger Mindestbestand');
  }
  if (minimum !== null && wholeUnits.includes(unit) && !Number.isInteger(minimum)) {
    throw new DomainError('invalid', 'Menge muss ganzzahlig sein');
  }
  const id = await stockRuleId(workspaceId, target, unit);
  await repository.mutate(async (ctx) => {
    if (await repository.db.stockRules.get(id)) {
      await ctx.update('stockRule', workspaceId, id, { minimum });
      return;
    }
    if (minimum === null) return;
    await ctx.create('stockRule', workspaceId, {
      id,
      workspaceId,
      plantRef: 'plantRef' in target ? target.plantRef : null,
      lotId: 'lotId' in target ? target.lotId : null,
      unit,
      minimum,
    });
  });
}

export interface ShoppingInput {
  title: string;
  plantRef?: string | null;
  quantity?: string | null;
  note?: string | null;
}

export async function addShoppingItem(
  repository: Repository,
  workspaceId: string,
  input: ShoppingInput,
): Promise<ShoppingItem> {
  return repository.mutate((ctx) =>
    ctx.create('shoppingItem', workspaceId, {
      id: ctx.newId(),
      workspaceId,
      title: input.title,
      plantRef: input.plantRef ?? null,
      quantity: blankToNull(input.quantity),
      note: blankToNull(input.note),
      doneAt: null,
      deletedAt: null,
    }),
  );
}

export async function setShoppingItemDone(
  repository: Repository,
  workspaceId: string,
  id: string,
  done: boolean,
): Promise<void> {
  await repository.mutate((ctx) =>
    ctx.update('shoppingItem', workspaceId, id, { doneAt: done ? ctx.now : null }),
  );
}

/**
 * „Gekauft“ und gleich als Charge erfassen: Eintrag erledigt, neue Charge mit Kaufjahr
 * (Einheit Tüte, 1 Stück Zugang) in einer Transaktion. Liefert die neue Charge.
 */
export async function purchaseAsLot(
  repository: Repository,
  workspaceId: string,
  itemId: string,
  year: number,
  occurredOn: string,
): Promise<Lot> {
  return repository.mutate(async (ctx) => {
    const item = await repository.db.shoppingItems.get(itemId);
    if (!item || item.workspaceId !== workspaceId || item.deletedAt !== null) {
      throw new DomainError('not-found', 'Eintrag nicht gefunden');
    }
    await ctx.update('shoppingItem', workspaceId, itemId, { doneAt: ctx.now });
    // createLot öffnet eine eigene Transaktion; Dexie verschachtelt sie in diese.
    return createLot(
      repository,
      workspaceId,
      {
        plantRef: item.plantRef,
        label: item.plantRef === null ? item.title : null,
        materialType: 'seed',
        unit: 'packet',
        purchaseYear: year,
      },
      { amount: 1, approximate: false, occurredOn },
    );
  });
}

export async function deleteShoppingItem(
  repository: Repository,
  workspaceId: string,
  id: string,
): Promise<void> {
  await repository.mutate((ctx) => ctx.remove('shoppingItem', workspaceId, id));
}

/** Erledigte Einträge entfernen (Löschmarkierung, abgleichbar). */
export async function clearDoneShoppingItems(
  repository: Repository,
  workspaceId: string,
): Promise<number> {
  return repository.mutate(async (ctx) => {
    const done = await repository.db.shoppingItems
      .where('workspaceId')
      .equals(workspaceId)
      .filter((item) => item.deletedAt === null && item.doneAt !== null)
      .toArray();
    for (const item of done) await ctx.remove('shoppingItem', workspaceId, item.id);
    return done.length;
  });
}

function blankToNull(value: string | null | undefined): string | null {
  return value === undefined || value === null || value.trim() === '' ? null : value.trim();
}
