import { describe, expect, it } from 'vitest';
import { uuidv7, uuidv7Time } from './ids';

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe('uuidv7', () => {
  it('erzeugt das Format von Version 7 und Variante RFC 9562', () => {
    for (let index = 0; index < 50; index += 1) expect(uuidv7()).toMatch(uuidPattern);
  });

  it('kodiert den Zeitstempel in den ersten 48 Bit', () => {
    const time = Date.UTC(2026, 11, 7, 12, 0, 0, 123);
    const id = uuidv7(time, (bytes) => bytes.fill(0xff));
    expect(uuidv7Time(id)).toBe(time);
    expect(id).toMatch(uuidPattern);
  });

  it('sortiert spätere Zeitpunkte lexikographisch dahinter', () => {
    const zero = (bytes: Uint8Array) => bytes.fill(0);
    expect(uuidv7(1000, zero) < uuidv7(1001, zero)).toBe(true);
  });

  it('lehnt ungültige Zeitstempel ab', () => {
    expect(() => uuidv7(-1)).toThrow(RangeError);
    expect(() => uuidv7(2 ** 48)).toThrow(RangeError);
    expect(() => uuidv7(1.5)).toThrow(RangeError);
  });
});
