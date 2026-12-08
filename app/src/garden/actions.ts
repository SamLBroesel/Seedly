import { DomainError, type Repository } from '../data/repository';
import { buildTree } from '../data/tree';
import { gardenAreaSchema, type AreaFields, type GardenArea } from './model';

// Schreibaktionen für Gärten und Flächen. Prüfungen gelten für dieses Gerät; Zyklen oder
// gelöschte Eltern aus dem Abgleich repariert der Baum beim Lesen (data/tree.ts).

export type AreaInput = Pick<AreaFields, 'name' | 'kind'> & Partial<AreaFields>;

const empty: Omit<AreaFields, 'name' | 'kind'> = {
  parentId: null,
  lengthM: null,
  widthM: null,
  volumeL: null,
  light: null,
  sheltered: null,
  note: null,
};

function check(fields: Partial<AreaFields>): void {
  const result = gardenAreaSchema.partial().safeParse(fields);
  if (!result.success) throw new DomainError('invalid', 'Ungültige Angaben zur Fläche');
}

export async function createArea(
  repository: Repository,
  workspaceId: string,
  input: AreaInput,
): Promise<GardenArea> {
  const fields = { ...empty, ...input };
  check(fields);
  return repository.mutate(async (ctx) => {
    if (fields.parentId !== null) await activeArea(repository, workspaceId, fields.parentId);
    return ctx.create('gardenArea', workspaceId, {
      id: ctx.newId(),
      workspaceId,
      ...fields,
      deletedAt: null,
    });
  });
}

export async function updateArea(
  repository: Repository,
  workspaceId: string,
  id: string,
  changes: Partial<AreaFields>,
): Promise<void> {
  check(changes);
  await repository.mutate(async (ctx) => {
    await activeArea(repository, workspaceId, id);
    if (changes.parentId !== undefined && changes.parentId !== null) {
      await activeArea(repository, workspaceId, changes.parentId);
      const all = await repository.db.gardenAreas
        .where('workspaceId')
        .equals(workspaceId)
        .toArray();
      if (buildTree(all, 'de').subtree(id).has(changes.parentId)) {
        throw new DomainError('invalid', 'Eine Fläche kann nicht in sich selbst liegen');
      }
    }
    await ctx.update('gardenArea', workspaceId, id, changes);
  });
}

/**
 * Löscht eine Fläche. Unterflächen wandern ausdrücklich zur übergeordneten Fläche (oder nach
 * oben); was ein anderes Gerät gleichzeitig hineinlegt, zeigt der Baum beim nächsten Vorfahren.
 */
export async function deleteArea(
  repository: Repository,
  workspaceId: string,
  id: string,
): Promise<void> {
  await repository.mutate(async (ctx) => {
    const area = await activeArea(repository, workspaceId, id);
    const children = (
      await repository.db.gardenAreas.where('workspaceId').equals(workspaceId).toArray()
    ).filter((child) => child.parentId === id && child.deletedAt === null);
    for (const child of children) {
      await ctx.update('gardenArea', workspaceId, child.id, { parentId: area.parentId });
    }
    await ctx.remove('gardenArea', workspaceId, id);
  });
}

async function activeArea(
  repository: Repository,
  workspaceId: string,
  id: string,
): Promise<GardenArea> {
  const area = await repository.db.gardenAreas.get(id);
  if (!area || area.workspaceId !== workspaceId) {
    throw new DomainError('not-found', 'Fläche nicht gefunden');
  }
  if (area.deletedAt !== null) throw new DomainError('deleted', 'Fläche ist gelöscht');
  return area;
}
