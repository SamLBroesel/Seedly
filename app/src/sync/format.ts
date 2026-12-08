import { z } from 'zod';
import { idSchema, operationSchema, payloadSchemaVersion, type Operation } from '../data/model';
import { workspaceOf, type EntityRegistry } from '../data/entities';

// Ablage in der Cloud (A7, provider-neutral, aus Phase 0):
// Workspaces/<wsId>/Operations/<deviceId>/<von>-<bis>.json (unveränderlich) und
// Workspaces/<wsId>/snapshot.json (bedingt überschrieben), Fotoinhalte unter
// Workspaces/<wsId>/Attachments/<sha256> (inhaltsadressiert, 0.2). Wurzel je Provider (Dropbox: /Seedly-App).

const seqWidth = 10;

export const workspacesFolder = 'Workspaces/';

export function workspaceRoot(workspaceId: string): string {
  return `${workspacesFolder}${workspaceId}`;
}

export function operationsPrefix(workspaceId: string): string {
  return `${workspaceRoot(workspaceId)}/Operations/`;
}

export function packPath(workspaceId: string, deviceId: string, from: number, to: number): string {
  const pad = (value: number) => value.toString().padStart(seqWidth, '0');
  return `${operationsPrefix(workspaceId)}${deviceId}/${pad(from)}-${pad(to)}.json`;
}

export function snapshotPath(workspaceId: string): string {
  return `${workspaceRoot(workspaceId)}/snapshot.json`;
}

/** Fotoinhalt, inhaltsadressiert: gleicher Hash = gleicher Pfad = gleicher Inhalt. */
export function attachmentPath(workspaceId: string, sha256: string): string {
  return `${workspaceRoot(workspaceId)}/Attachments/${sha256}`;
}

/** Zerlegt einen Paketpfad; null bei fremden oder ungültigen Namen. */
export function parsePackPath(path: string): { deviceId: string; from: number; to: number } | null {
  const match = /\/Operations\/([0-9a-f-]{36})\/(\d{10})-(\d{10})\.json$/.exec(path);
  if (!match?.[1] || !match[2] || !match[3]) return null;
  const from = Number(match[2]);
  const to = Number(match[3]);
  if (from < 1 || to < from) return null;
  return { deviceId: match[1], from, to };
}

export const packSchema = z
  .object({
    format: z.literal('seedly-operations'),
    formatVersion: z.literal(1),
    workspaceId: idSchema,
    deviceId: idSchema,
    fromSeq: z.number().int().positive(),
    toSeq: z.number().int().positive(),
    operations: z.array(operationSchema).min(1),
  })
  .superRefine((pack, ctx) => {
    const seqs = pack.operations.map((op) => op.deviceSeq);
    const contiguous = seqs.every((seq, index) => seq === pack.fromSeq + index);
    if (!contiguous || seqs.at(-1) !== pack.toSeq) {
      ctx.addIssue({ code: 'custom', message: 'Sequenzen nicht lückenlos' });
    }
    if (pack.operations.some((op) => op.deviceId !== pack.deviceId)) {
      ctx.addIssue({ code: 'custom', message: 'Fremde deviceId im Paket' });
    }
    if (pack.operations.some((op) => op.workspaceId !== pack.workspaceId)) {
      ctx.addIssue({ code: 'custom', message: 'Fremder Arbeitsbereich im Paket' });
    }
  });
export type Pack = z.infer<typeof packSchema>;

export function serializePack(operations: readonly Operation[]): string {
  const first = operations[0];
  const last = operations.at(-1);
  if (!first || !last) throw new Error('Leeres Paket');
  const pack: Pack = {
    format: 'seedly-operations',
    formatVersion: 1,
    workspaceId: first.workspaceId,
    deviceId: first.deviceId,
    fromSeq: first.deviceSeq,
    toSeq: last.deviceSeq,
    operations: operations.map((op) => operationSchema.parse(op)),
  };
  return JSON.stringify(pack);
}

const versionsRowSchema = z.object({
  key: z.string().min(1),
  workspaceId: idSchema,
  entityType: z.string().min(1).max(50),
  entityId: idSchema,
  fields: z.record(z.string(), z.string()),
});

/**
 * Snapshot (P13): vollständiger Stand eines Arbeitsbereichs mit Sequenzvektor. Anders als im
 * Prototyp allgemein nach Entitätsart (Registrierung) statt mit festen Tabellen.
 */
export const snapshotSchema = z.object({
  format: z.literal('seedly-snapshot'),
  formatVersion: z.literal(1),
  /** Nutzlast-Schema der Entitäten; ein älteres Gerät lehnt neuere Snapshots ab. */
  schemaVersion: z.number().int().positive(),
  workspaceId: idSchema,
  deviceId: idSchema,
  createdAt: z.number().int().nonnegative(),
  /** Enthaltener Operationsstand: je Gerät höchste lückenlos enthaltene Sequenz. */
  vector: z.record(z.string(), z.number().int().nonnegative()),
  entities: z.record(z.string(), z.array(z.record(z.string(), z.unknown()))),
  versions: z.array(versionsRowSchema),
});
export type Snapshot = z.infer<typeof snapshotSchema>;

/**
 * Liest und prüft einen Snapshot vollständig: Format, Schema-Version, jede Entität mit ihrem
 * Schema und Zugehörigkeit zum Arbeitsbereich. Wirft bei jeder Abweichung (nichts wird halb
 * übernommen).
 */
export function parseSnapshot(
  content: string,
  workspaceId: string,
  registry: EntityRegistry,
): Snapshot {
  const snapshot = snapshotSchema.parse(JSON.parse(content));
  if (snapshot.workspaceId !== workspaceId) throw new Error('Fremder Arbeitsbereich');
  if (snapshot.schemaVersion > payloadSchemaVersion) {
    throw new Error(`Snapshot aus neuerer Version (Schema ${snapshot.schemaVersion})`);
  }
  for (const [type, rows] of Object.entries(snapshot.entities)) {
    const definition = registry[type];
    if (!definition) throw new Error(`Unbekannte Entitätsart ${type}`);
    snapshot.entities[type] = rows.map((row) => {
      const entity = definition.schema.parse(row) as Record<string, unknown>;
      if (workspaceOf(definition, entity) !== workspaceId) {
        throw new Error(`${type} gehört zu einem anderen Arbeitsbereich`);
      }
      return entity;
    });
  }
  for (const row of snapshot.versions) {
    if (row.workspaceId !== workspaceId) throw new Error('Feldversion eines anderen Bereichs');
  }
  return snapshot;
}
