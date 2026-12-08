import { describe, expect, it } from 'vitest';
import {
  createDeviceLog,
  deviceLogKey,
  deviceLogLimit,
  formatDeviceReport,
  formatDuration,
} from './deviceLog';

function memoryStorage() {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
    removeItem: (key: string) => void data.delete(key),
  };
}

describe('Geräteprotokoll (P16)', () => {
  it('speichert Einträge dauerhaft und liest sie nach Neustart wieder', () => {
    const storage = memoryStorage();
    let now = 1000;
    const log = createDeviceLog(storage, () => now);
    log.add('start', 'browser');
    now = 2000;
    log.add('hidden');
    const restarted = createDeviceLog(storage);
    expect(restarted.list()).toEqual([
      { at: 1000, kind: 'start', detail: 'browser' },
      { at: 2000, kind: 'hidden', detail: '' },
    ]);
  });

  it('begrenzt die Anzahl und behält die neuesten', () => {
    const storage = memoryStorage();
    let now = 0;
    const log = createDeviceLog(storage, () => (now += 1));
    for (let index = 0; index < deviceLogLimit + 5; index += 1) log.add('sync', String(index));
    const entries = log.list();
    expect(entries).toHaveLength(deviceLogLimit);
    expect(entries[0]?.detail).toBe('5');
  });

  it('übersteht beschädigte Daten und vollen Speicher', () => {
    const storage = memoryStorage();
    storage.data.set(deviceLogKey, '{kaputt');
    const log = createDeviceLog(storage);
    expect(log.list()).toEqual([]);
    const full = {
      ...storage,
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
    };
    const fullLog = createDeviceLog(full);
    expect(() => fullLog.add('start')).not.toThrow();
    expect(fullLog.list()).toHaveLength(1);
  });

  it('leeren benachrichtigt die Anzeige', () => {
    const log = createDeviceLog(memoryStorage());
    let calls = 0;
    log.subscribe(() => (calls += 1));
    log.add('start');
    log.clear();
    expect(calls).toBe(2);
    expect(log.list()).toEqual([]);
  });

  it('Bericht zeigt Abstände zwischen Einträgen (Pausen ablesbar)', () => {
    const start = new Date(2026, 11, 8, 8, 0, 0).getTime();
    const report = formatDeviceReport(
      [['Version', '0.0.1']],
      [
        { at: start, kind: 'hidden', detail: '' },
        { at: start + (4 * 60 + 12) * 60_000, kind: 'visible', detail: '' },
      ],
    );
    expect(report).toContain('Version: 0.0.1');
    expect(report).toContain('2026-12-08 08:00:00 hidden');
    expect(report).toContain('2026-12-08 12:12:00 (+4 h 12 min) visible');
  });

  it('formatiert Dauern', () => {
    expect(formatDuration(30_000)).toBe('30 s');
    expect(formatDuration(5 * 60_000)).toBe('5 min');
    expect(formatDuration(3 * 24 * 3_600_000 + 2 * 3_600_000)).toBe('3 d 2 h');
  });
});
