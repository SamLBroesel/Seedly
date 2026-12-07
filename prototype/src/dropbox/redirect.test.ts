import { describe, expect, it } from 'vitest';
import { parseDropboxRedirect } from './redirect';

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
