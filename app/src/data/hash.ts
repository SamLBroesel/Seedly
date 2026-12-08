/** SHA-256 als Hex-Zeichenkette (WebCrypto; im Browser nur in sicherem Kontext verfügbar). */
export async function sha256Hex(data: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', data);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}
