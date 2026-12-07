import {
  movementSchema,
  movementV1Schema,
  schemaVersion,
  type Movement,
  type Operation,
} from './model';

/**
 * v1 → v2: vorzeichenbehaftete Menge wird zu Richtung + positiver Menge.
 * Wirft bei ungültigen Altdaten; die Migration bricht dann vollständig ab (P04).
 */
export function migrateMovementV1(record: unknown): Movement {
  const old = movementV1Schema.parse(record);
  const { quantity, ...rest } = old;
  return movementSchema.parse({
    ...rest,
    direction: quantity > 0 ? 'in' : 'out',
    amount: Math.abs(quantity),
  });
}

/**
 * Hebt eine Operation auf das aktuelle Schema an, ohne die gespeicherte Operation zu ändern.
 * Operationen sind unveränderlich; die Sync-Engine (Schritt 5) wendet die angehobene Form an.
 */
export function upcastOperation(operation: Operation): Operation {
  if (operation.schemaVersion === schemaVersion) return operation;
  if (operation.entityType === 'movement' && operation.action === 'create') {
    return { ...operation, schemaVersion, payload: { ...migrateMovementV1(operation.payload) } };
  }
  return { ...operation, schemaVersion };
}
