import { describe, expect, it } from 'vitest';
import { migrateMovementV1, upcastOperation } from './migrations';
import type { Operation } from './model';

const base = {
  id: '019af7a0-0000-7000-8000-0000000000a1',
  workspaceId: '019af7a0-0000-7000-8000-000000000001',
  lotId: '019af7a0-0000-7000-8000-000000000002',
  unit: 'piece',
  reason: 'outbound',
  occurredAt: 1,
  createdAt: 1,
  taskId: null,
  executionKey: null,
};

describe('migrateMovementV1', () => {
  it('wandelt Vorzeichen in Richtung und positive Menge', () => {
    expect(migrateMovementV1({ ...base, quantity: -30 })).toMatchObject({
      direction: 'out',
      amount: 30,
    });
    const inbound = migrateMovementV1({ ...base, quantity: 2.5, unit: 'gram' });
    expect(inbound).toMatchObject({ direction: 'in', amount: 2.5 });
    expect(inbound).not.toHaveProperty('quantity');
  });

  it('wirft bei ungültigen Altdaten', () => {
    expect(() => migrateMovementV1({ ...base, quantity: 0 })).toThrow();
    expect(() => migrateMovementV1({ ...base })).toThrow();
    expect(() => migrateMovementV1({ ...base, quantity: 5, unit: 'liter' })).toThrow();
  });
});

describe('upcastOperation', () => {
  const op = (overrides: Partial<Operation>): Operation => ({
    operationId: '019af7a0-0000-7000-8000-0000000000b1',
    batchId: '019af7a0-0000-7000-8000-0000000000c1',
    workspaceId: base.workspaceId,
    deviceId: '019af7a0-0000-7000-8000-0000000000d1',
    actorId: null,
    deviceSeq: 1,
    hlc: 'x',
    entityType: 'movement',
    entityId: base.id,
    action: 'create',
    payload: { ...base, quantity: -4 },
    schemaVersion: 1,
    createdAt: 1,
    status: 'pending',
    ...overrides,
  });

  it('hebt v1-Bewegungen an, ohne das Original zu verändern', () => {
    const original = op({});
    const upcast = upcastOperation(original);
    expect(upcast.schemaVersion).toBe(2);
    expect(upcast.payload).toMatchObject({ direction: 'out', amount: 4 });
    expect(original.payload).toHaveProperty('quantity', -4);
  });

  it('lässt aktuelle Operationen und andere Entitäten fachlich unverändert', () => {
    const current = op({ schemaVersion: 2, payload: { direction: 'in', amount: 1 } });
    expect(upcastOperation(current)).toBe(current);
    const lot = op({ entityType: 'lot', payload: { name: 'x' } });
    expect(upcastOperation(lot).payload).toEqual({ name: 'x' });
  });
});
