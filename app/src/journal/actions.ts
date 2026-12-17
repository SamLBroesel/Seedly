import type { SeedlyDatabase } from '../data/db';
import { DomainError, type Repository } from '../data/repository';
import {
  journalEntrySchema,
  maxJournalText,
  maxMeasurements,
  measurementSchema,
  type JournalEntry,
  type JournalSubject,
  type Measurement,
} from './model';

// Schreibaktionen des Tagebuchs (0.5 Schritt 1). Fotos hängt `addPhoto` mit Eintragsbezug an;
// Löschen eines Eintrags löscht seine Fotos in derselben Transaktion mit.

export interface JournalInput {
  occurredOn: string;
  text: string | null;
  subject: JournalSubject | null;
  /** Messwerte (0.5 Schritt 2, E3); beim Ändern: fehlt = unverändert. */
  measurements?: readonly Measurement[];
}

/**
 * Prüft Messwerte: feste Größe ohne Name und Einheit, eigene Größe mit Name. Leere Namen und
 * Einheiten werden zu null.
 */
export function cleanMeasurements(measurements: readonly Measurement[]): Measurement[] {
  if (measurements.length > maxMeasurements) throw new DomainError('invalid', 'Zu viele Messwerte');
  return measurements.map((measurement) => {
    const name = measurement.name?.trim() ? measurement.name.trim() : null;
    const unit = measurement.unit?.trim() ? measurement.unit.trim() : null;
    const parsed = measurementSchema.safeParse(
      measurement.quantity
        ? { quantity: measurement.quantity, name: null, unit: null, value: measurement.value }
        : { quantity: null, name, unit, value: measurement.value },
    );
    if (!parsed.success || (parsed.data.quantity === null && parsed.data.name === null)) {
      throw new DomainError('invalid', 'Ungültiger Messwert');
    }
    return parsed.data;
  });
}

function cleanText(text: string | null): string | null {
  const value = text?.trim() ? text.trim() : null;
  if (value !== null && value.length > maxJournalText) throw new DomainError('invalid', 'Zu lang');
  return value;
}

/** Der Bezug muss im Arbeitsbereich vorhanden sein; neu wählen kann man nur nicht gelöschte. */
async function checkSubject(
  db: SeedlyDatabase,
  workspaceId: string,
  subject: JournalSubject | null,
  allowDeleted: boolean,
): Promise<void> {
  if (!subject) return;
  const table = {
    area: db.gardenAreas,
    group: db.cultivationGroups,
    plant: db.individualPlants,
    lot: db.lots,
  }[subject.kind] as SeedlyDatabase['lots'];
  const row = await table.get(subject.id);
  if (!row || row.workspaceId !== workspaceId) {
    throw new DomainError('not-found', 'Bezug nicht gefunden');
  }
  if (!allowDeleted && row.deletedAt !== null) {
    throw new DomainError('deleted', 'Bezug ist gelöscht');
  }
}

/**
 * Neuer Eintrag. Ohne Text nur mit Messwerten oder wenn Fotos folgen (`withPhotos`): die
 * Oberfläche legt den Eintrag an und hängt danach die Fotos an.
 */
export async function createJournalEntry(
  repository: Repository,
  workspaceId: string,
  input: JournalInput,
  options: { withPhotos?: boolean } = {},
): Promise<JournalEntry> {
  const text = cleanText(input.text);
  const measurements = cleanMeasurements(input.measurements ?? []);
  if (text === null && measurements.length === 0 && !options.withPhotos) {
    throw new DomainError('invalid', 'Eintrag ohne Text und Fotos');
  }
  return repository.mutate(async (ctx) => {
    await checkSubject(repository.db, workspaceId, input.subject, false);
    const parsed = journalEntrySchema.safeParse({
      id: ctx.newId(),
      workspaceId,
      occurredOn: input.occurredOn,
      text,
      subject: input.subject,
      ...(measurements.length > 0 ? { measurements } : {}),
      createdAt: ctx.now,
      updatedAt: ctx.now,
      deletedAt: null,
    });
    if (!parsed.success) throw new DomainError('invalid', 'Ungültiger Eintrag');
    return ctx.create('journalEntry', workspaceId, parsed.data);
  });
}

export async function updateJournalEntry(
  repository: Repository,
  workspaceId: string,
  id: string,
  input: JournalInput,
): Promise<JournalEntry> {
  const text = cleanText(input.text);
  const measurements =
    input.measurements === undefined ? undefined : cleanMeasurements(input.measurements);
  return repository.mutate(async (ctx) => {
    const db = repository.db;
    const entry = await db.journalEntries.get(id);
    if (!entry || entry.workspaceId !== workspaceId) {
      throw new DomainError('not-found', 'Eintrag nicht gefunden');
    }
    if (entry.deletedAt !== null) throw new DomainError('deleted', 'Eintrag ist gelöscht');
    // Ein inzwischen gelöschter Bezug darf stehen bleiben, nur kein neuer gelöschter.
    const same =
      entry.subject !== null &&
      input.subject !== null &&
      entry.subject.kind === input.subject.kind &&
      entry.subject.id === input.subject.id;
    await checkSubject(db, workspaceId, input.subject, same);
    const measured = (measurements ?? entry.measurements ?? []).length > 0;
    if (text === null && !measured) {
      const photos = await db.attachments.where('entryId').equals(id).toArray();
      if (!photos.some((photo) => photo.deletedAt === null)) {
        throw new DomainError('invalid', 'Eintrag ohne Text und Fotos');
      }
    }
    return ctx.update('journalEntry', workspaceId, id, {
      occurredOn: input.occurredOn,
      text,
      subject: input.subject,
      ...(measurements !== undefined ? { measurements } : {}),
    });
  });
}

export async function deleteJournalEntry(
  repository: Repository,
  workspaceId: string,
  id: string,
): Promise<void> {
  await repository.mutate(async (ctx) => {
    const photos = await repository.db.attachments.where('entryId').equals(id).toArray();
    for (const photo of photos) {
      if (photo.deletedAt === null) await ctx.remove('attachment', workspaceId, photo.id);
    }
    await ctx.remove('journalEntry', workspaceId, id);
  });
}
