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

  it('unbekannte Pfade ergeben not-found (z. B. alte Prototyp-Adressen)', () => {
    expect(parseHash('#/bestand')).toEqual({ name: 'not-found', path: '/bestand' });
  });
});

describe('hrefFor', () => {
  it('erzeugt Hash-Links, die parseHash zurückübersetzt', () => {
    expect(parseHash(hrefFor('diagnostics'))).toEqual({ name: 'diagnostics' });
    expect(parseHash(hrefFor('home'))).toEqual({ name: 'home' });
    expect(parseHash(hrefFor('settings'))).toEqual({ name: 'settings' });
    expect(parseHash(hrefFor('workspaces'))).toEqual({ name: 'workspaces' });
  });
});
