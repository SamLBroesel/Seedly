import { describe, expect, it } from 'vitest';
import { formatBytes } from './storage';

describe('formatBytes', () => {
  it('formatiert Größen lokalisiert', () => {
    expect(formatBytes(512, 'de')).toBe('512 B');
    expect(formatBytes(1536, 'de')).toBe('1,5 KB');
    expect(formatBytes(5 * 1024 ** 3, 'en')).toBe('5.0 GB');
  });

  it('zeigt fehlende Werte als Strich', () => {
    expect(formatBytes(null, 'de')).toBe('–');
  });
});
