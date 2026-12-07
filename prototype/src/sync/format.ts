import { z } from 'zod';
import {
  attachmentSchema,
  entityTypeSchema,
  lotSchema,
  movementSchema,
  noteSchema,
  operationSchema,
  schemaVersion,
  taskSchema,
  workspaceSchema,
  type Operation,
} from '../domain/model';

// Ablage (A7, provider-neutral): Workspaces/<wsId>/Operations/<deviceId>/<von>-<bis>.json
// (unveränderlich) und Workspaces/<wsId>/snapshot.json (bedingt überschrieben).

const seqWidth = 10;

export function workspaceRoot(workspaceId: string): string {
  return `Workspaces/${workspaceId}`;
}

export function operationsPrefix(workspaceId: string): string {
  return `${workspaceRoot(workspaceId)}/Operations/`;
}

export function packPath(workspaceId: string, deviceId: string, from: number, to: number): string {
  const pad = (value: number) => value.toString().padStart(seqWidth, '0');
  return `${operationsPrefix(workspaceId)}${deviceId}/${pad(from)}-${pad(to)}.json`;
}

/** Anhang-Inhalt, inhaltsadressiert: gleicher Hash = gleicher Pfad = gleicher Inhalt. */
export function attachmentPath(workspaceId: string, sha256: string): string {
  return `${workspaceRoot(workspaceId)}/Attachments/${sha256}`;
}

export function snapshotPath(workspaceId: string): string {
  return `${workspaceRoot(workspaceId)}/snapshot.json`;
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
    workspaceId: z.uuid(),
    deviceId: z.uuid(),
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

export const snapshotSchema = z.object({
  format: z.literal('seedly-snapshot'),
  formatVersion: z.literal(1),
  schemaVersion: z.literal(schemaVersion),
  workspaceId: z.uuid(),
  deviceId: z.uuid(),
  createdAt: z.number().int().nonnegative(),
  /** Enthaltener Operationsstand: je Gerät höchste lückenlos enthaltene Sequenz. */
  vector: z.record(z.string(), z.number().int().nonnegative()),
  tables: z.object({
    workspaces: z.array(workspaceSchema),
    lots: z.array(lotSchema),
    movements: z.array(movementSchema),
    notes: z.array(noteSchema),
    tasks: z.array(taskSchema),
    // Ab Schritt 8; ältere Snapshots haben keine Anhänge.
    attachments: z.array(attachmentSchema).default([]),
    versions: z.array(
      z.object({
        key: z.string(),
        workspaceId: z.uuid(),
        entityType: entityTypeSchema,
        entityId: z.uuid(),
        fields: z.record(z.string(), z.string()),
      }),
    ),
  }),
});
export type Snapshot = z.infer<typeof snapshotSchema>;
