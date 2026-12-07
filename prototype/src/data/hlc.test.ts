import { describe, expect, it } from 'vitest';
import { formatHlc, nextHlc, parseHlc, receiveHlc } from './hlc';

describe('Hybrid Logical Clock', () => {
  it('folgt der Uhr, solange sie vorwärts läuft', () => {
    expect(nextHlc(null, 100)).toEqual({ wallMs: 100, counter: 0 });
    expect(nextHlc({ wallMs: 100, counter: 3 }, 200)).toEqual({ wallMs: 200, counter: 0 });
  });

  it('bleibt monoton bei gleicher oder zurückgesprungener Uhr', () => {
    const first = nextHlc(null, 500);
    const same = nextHlc(first, 500);
    const back = nextHlc(same, 100);
    const a = formatHlc(first, 'd');
    const b = formatHlc(same, 'd');
    const c = formatHlc(back, 'd');
    expect(a < b && b < c).toBe(true);
    expect(back).toEqual({ wallMs: 500, counter: 2 });
  });

  it('übernimmt beim Empfang den späteren Zeitstempel', () => {
    expect(receiveHlc({ wallMs: 100, counter: 1 }, { wallMs: 300, counter: 4 }, 200)).toEqual({
      wallMs: 300,
      counter: 5,
    });
    expect(receiveHlc({ wallMs: 300, counter: 2 }, { wallMs: 300, counter: 4 }, 200)).toEqual({
      wallMs: 300,
      counter: 5,
    });
    expect(receiveHlc(null, { wallMs: 100, counter: 9 }, 400)).toEqual({ wallMs: 400, counter: 0 });
  });

  it('lässt sich formatieren und wieder einlesen', () => {
    const text = formatHlc({ wallMs: 1765108800000, counter: 12 }, 'device-1');
    expect(parseHlc(text)).toEqual({ wallMs: 1765108800000, counter: 12, deviceId: 'device-1' });
    expect(() => parseHlc('kaputt')).toThrow();
  });
});
