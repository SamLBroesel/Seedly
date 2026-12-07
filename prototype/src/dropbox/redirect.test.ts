import { describe, expect, it } from 'vitest';
import { parseDropboxRedirect, rememberDropboxReturn, takeDropboxReturn } from './redirect';

describe('parseDropboxRedirect', () => {
  it('erkennt einen erfolgreichen Rücksprung', () => {
    expect(parseDropboxRedirect('?code=abc&state=xyz')).toEqual({
      code: 'abc',
      state: 'xyz',
      error: null,
      errorDescription: null,
    });
  });

  it('erkennt einen Abbruch', () => {
    expect(
      parseDropboxRedirect('?error=access_denied&error_description=The+user+denied&state=s'),
    ).toMatchObject({ code: null, error: 'access_denied', errorDescription: 'The user denied' });
  });

  it('ignoriert normale Aufrufe', () => {
    expect(parseDropboxRedirect('')).toBeNull();
    expect(parseDropboxRedirect('?foo=1')).toBeNull();
  });
});

describe('Rücksprungseite', () => {
  const storage = () => {
    const items = new Map<string, string>();
    return {
      getItem: (key: string) => items.get(key) ?? null,
      setItem: (key: string, value: string) => void items.set(key, value),
      removeItem: (key: string) => void items.delete(key),
    } as Storage;
  };

  it('führt zur gemerkten Seite zurück, genau einmal', () => {
    const s = storage();
    rememberDropboxReturn('#/bestand', s);
    expect(takeDropboxReturn(s)).toBe('#/bestand');
    expect(takeDropboxReturn(s)).toBe('#/dropbox-test');
  });

  it('ignoriert fremde Ziele', () => {
    const s = storage();
    rememberDropboxReturn('https://example.org', s);
    expect(takeDropboxReturn(s)).toBe('#/dropbox-test');
  });
});
