// UUIDv7 (RFC 9562): 48 Bit Unix-Millisekunden + Zufall. Zeitlich grob sortierbar,
// ohne Koordination auf jedem Gerät erzeugbar (A5).
export type RandomFill = (bytes: Uint8Array<ArrayBuffer>) => void;

const defaultRandom: RandomFill = (bytes) => {
  crypto.getRandomValues(bytes);
};

export function uuidv7(nowMs: number = Date.now(), random: RandomFill = defaultRandom): string {
  if (!Number.isSafeInteger(nowMs) || nowMs < 0 || nowMs >= 2 ** 48) {
    throw new RangeError(`Ungültiger Zeitstempel für UUIDv7: ${nowMs}`);
  }
  const bytes = new Uint8Array(16);
  random(bytes);
  let ms = nowMs;
  for (let index = 5; index >= 0; index -= 1) {
    bytes[index] = ms % 256;
    ms = Math.floor(ms / 256);
  }
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x70; // Version 7
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80; // Variante RFC 9562
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** Liest den Zeitanteil einer UUIDv7 (Millisekunden seit 1970). */
export function uuidv7Time(id: string): number {
  return parseInt(id.replace(/-/g, '').slice(0, 12), 16);
}
