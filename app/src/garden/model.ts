import { z } from 'zod';
import { idSchema, nameSchema, timestampSchema } from '../data/model';
import { lightLevels } from '../library/model';

// Gärten und Flächen (0.3 Schritt 1, F03, Vorschlag C4). Ein Baum: oberste Knoten sind in der
// Regel Gärten, darunter beliebig verschachtelte Flächen. Geometrie folgt mit dem Planer (0.6);
// Lagerorte bleiben ein eigener Baum. Keine Zod-Refinements auf Objektebene (Abgleich leitet
// Teilschemas ab).

export const areaKinds = [
  'garden',
  'bed',
  'raised-bed',
  'greenhouse',
  'cold-frame',
  'container',
  'balcony',
  'indoor',
  'other',
] as const;
export type AreaKind = (typeof areaKinds)[number];

const measure = (max: number) => z.number().positive().max(max).nullable();

export const gardenAreaSchema = z.object({
  id: idSchema,
  workspaceId: idSchema,
  name: nameSchema,
  parentId: idSchema.nullable(),
  kind: z.enum(areaKinds),
  /** Länge und Breite in Metern (Rechteck als Näherung, bis der Planer Formen kennt). */
  lengthM: measure(10_000),
  widthM: measure(10_000),
  /** Volumen in Litern (Gefäße, Hochbeete). */
  volumeL: measure(1_000_000),
  light: z.enum(lightLevels).nullable(),
  /** Geschützt (Gewächshaus, Frühbeet, überdacht): später für Frost- und Wetterhinweise. */
  sheltered: z.boolean().nullable(),
  note: z.string().trim().min(1).max(2000).nullable(),
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
  deletedAt: timestampSchema.nullable(),
});
export type GardenArea = z.infer<typeof gardenAreaSchema>;

export const areaFieldNames = [
  'name',
  'parentId',
  'kind',
  'lengthM',
  'widthM',
  'volumeL',
  'light',
  'sheltered',
  'note',
] as const;
export type AreaFields = Pick<GardenArea, (typeof areaFieldNames)[number]>;

/** Fläche in m² (gerundet auf 0,01), wenn Länge und Breite bekannt sind. */
export function areaSize(area: Pick<GardenArea, 'lengthM' | 'widthM'>): number | null {
  if (area.lengthM === null || area.widthM === null) return null;
  return Math.round(area.lengthM * area.widthM * 100) / 100;
}
