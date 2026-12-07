import { describe, expect, it } from 'vitest';
import { hrefFor, parseHash } from './router';

describe('parseHash', () => {
  it('leerer Hash ist die Startseite', () => {
    expect(parseHash('')).toEqual({ name: 'home' });
    expect(parseHash('#')).toEqual({ name: 'home' });
    expect(parseHash('#/')).toEqual({ name: 'home' });
  });

  it('erkennt Diagnose auch mit Schrägstrich am Ende und Query', () => {
    expect(parseHash('#/diagnose')).toEqual({ name: 'diagnostics' });
    expect(parseHash('#/diagnose/')).toEqual({ name: 'diagnostics' });
    expect(parseHash('#/diagnose?x=1')).toEqual({ name: 'diagnostics' });
  });

  it('unbekannte Pfade ergeben not-found', () => {
    expect(parseHash('#/gibt-es-nicht')).toEqual({ name: 'not-found', path: '/gibt-es-nicht' });
  });
});

describe('hrefFor', () => {
  it('erzeugt Hash-Links, die parseHash zurückübersetzt', () => {
    expect(parseHash(hrefFor('diagnostics'))).toEqual({ name: 'diagnostics' });
    expect(parseHash(hrefFor('home'))).toEqual({ name: 'home' });
    expect(parseHash(hrefFor('inventory'))).toEqual({ name: 'inventory' });
    expect(parseHash(hrefFor('drive-test'))).toEqual({ name: 'drive-test' });
    expect(parseHash(hrefFor('dropbox-test'))).toEqual({ name: 'dropbox-test' });
  });
});
