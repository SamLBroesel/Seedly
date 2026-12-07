import { describe, expect, it } from 'vitest';
import { base64UrlEncode, createCodeChallenge, createCodeVerifier } from './pkce';

describe('PKCE', () => {
  it('berechnet die Challenge gemäß RFC 7636, Anhang B', async () => {
    await expect(createCodeChallenge('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk')).resolves.toBe(
      'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM',
    );
  });

  it('erzeugt URL-sichere Verifier mit zulässiger Länge', () => {
    const verifier = createCodeVerifier();
    expect(verifier).toMatch(/^[A-Za-z0-9_-]{43,128}$/);
    expect(createCodeVerifier()).not.toBe(verifier);
  });

  it('kodiert Base64 URL-sicher ohne Füllzeichen', () => {
    expect(base64UrlEncode(new Uint8Array([251, 255]))).toBe('-_8');
  });
});
