/** SHA-256 als Hex-Zeichenkette (WebCrypto; im Browser nur in sicherem Kontext verfügbar). */
export async function sha256Hex(data: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', data);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

/**
 * Stabile UUID (Version 8) aus einem Text: Geräte, die dieselbe Sache ohne Absprache anlegen
 * (z. B. Überschreibung eines Systemeintrags, Mindestbestand), erhalten dieselbe ID.
 */
export async function derivedId(text: string): Promise<string> {
  const hex = await sha256Hex(new TextEncoder().encode(text).buffer as ArrayBuffer);
  const variant = ((parseInt(hex.slice(16, 17), 16) & 0x3) | 0x8).toString(16);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-8${hex.slice(13, 16)}-${variant}${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}
