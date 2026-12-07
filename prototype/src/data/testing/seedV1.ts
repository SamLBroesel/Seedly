// Testhilfen für P04: erzeugt eine Datenbank im Zustand von Schema v1 (Build 9264c9f)
// direkt über die IndexedDB-API – so, wie sie eine deployte v1 hinterlassen hat.

export interface SeedV1Input {
  name: string;
  rows: Record<string, unknown[]>;
}

/**
 * Eigenständig (keine Importe, keine äußeren Variablen), damit Playwright die Funktion per
 * `page.evaluate` im Browser ausführen kann. Dexie-Version 1 entspricht IndexedDB-Version 10.
 */
export function seedV1Database(input: SeedV1Input): Promise<void> {
  const stores: Record<string, { keyPath: string; indexes: string[] }> = {
    workspaces: { keyPath: 'id', indexes: [] },
    lots: { keyPath: 'id', indexes: ['workspaceId'] },
    movements: { keyPath: 'id', indexes: ['lotId', 'workspaceId', 'executionKey'] },
    notes: { keyPath: 'id', indexes: ['lotId', 'workspaceId'] },
    tasks: { keyPath: 'id', indexes: ['lotId', 'workspaceId'] },
    outbox: { keyPath: 'operationId', indexes: ['deviceSeq', 'status'] },
    meta: { keyPath: 'key', indexes: [] },
  };
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(input.name, 10);
    request.onupgradeneeded = () => {
      const db = request.result;
      for (const [storeName, definition] of Object.entries(stores)) {
        const store = db.createObjectStore(storeName, { keyPath: definition.keyPath });
        for (const index of definition.indexes) store.createIndex(index, index);
      }
    };
    request.onerror = () => reject(request.error ?? new Error('open fehlgeschlagen'));
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction(Object.keys(stores), 'readwrite');
      for (const [storeName, rows] of Object.entries(input.rows)) {
        for (const row of rows) tx.objectStore(storeName).put(row);
      }
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => reject(tx.error ?? new Error('Schreiben fehlgeschlagen'));
    };
  });
}

/** Feste v1-Beispieldaten: Charge mit +100 Anfangsbestand und −30 Entnahme (Bestand 70). */
export function buildV1Fixture(options: { corrupt?: boolean } = {}): Record<string, unknown[]> {
  const t = Date.UTC(2026, 11, 7, 10, 0, 0);
  const workspaceId = '019af7a0-0000-7000-8000-000000000001';
  const lotId = '019af7a0-0000-7000-8000-000000000002';
  const deviceId = '019af7a0-0000-7000-8000-0000000000d1';
  const movement = (suffix: string, quantity: number, reason: string) => ({
    id: `019af7a0-0000-7000-8000-0000000000${suffix}`,
    workspaceId,
    lotId,
    quantity,
    unit: 'piece',
    reason,
    occurredAt: t,
    createdAt: t,
    taskId: null,
    executionKey: null,
  });
  const movements = [
    movement('a1', 100, 'initial'),
    // Fehlerfall: Menge 0 ist in v2 nicht darstellbar → Migration muss abbrechen.
    movement('a2', options.corrupt ? 0 : -30, 'outbound'),
  ];
  const op = (seq: number, entityType: string, entityId: string, payload: object) => ({
    operationId: `019af7a0-0000-7000-8000-0000000000b${seq}`,
    batchId: '019af7a0-0000-7000-8000-0000000000c1',
    workspaceId,
    deviceId,
    actorId: null,
    deviceSeq: seq,
    hlc: `${t.toString().padStart(15, '0')}-${String(seq).padStart(6, '0')}-${deviceId}`,
    entityType,
    entityId,
    action: 'create',
    payload,
    schemaVersion: 1,
    createdAt: t,
    status: 'pending',
  });
  const workspace = { id: workspaceId, name: 'Mein Garten', createdAt: t, updatedAt: t };
  const lot = {
    id: lotId,
    workspaceId,
    name: 'Migrationstest',
    unit: 'piece',
    createdAt: t,
    updatedAt: t,
    deletedAt: null,
  };
  return {
    workspaces: [workspace],
    lots: [lot],
    movements,
    notes: [],
    tasks: [],
    outbox: [
      op(1, 'workspace', workspaceId, workspace),
      op(2, 'lot', lotId, lot),
      op(3, 'movement', movements[0]?.id as string, movements[0] ?? {}),
      op(4, 'movement', movements[1]?.id as string, movements[1] ?? {}),
    ],
    meta: [{ key: 'device', deviceId, deviceSeq: 4, hlc: { wallMs: t, counter: 3 } }],
  };
}
