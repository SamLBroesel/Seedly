import { describe, expect, it } from 'vitest';
import { detectLocale, fill, isLocale, translate } from './i18n';

describe('detectLocale', () => {
  it('nimmt die erste unterstützte Sprache', () => {
    expect(detectLocale(['fr-FR', 'en-GB', 'de-DE'])).toBe('en');
  });

  it('erkennt Regionsvarianten', () => {
    expect(detectLocale(['de-AT'])).toBe('de');
  });

  it('fällt ohne passende Sprache auf Deutsch zurück', () => {
    expect(detectLocale(['fr', 'it'])).toBe('de');
    expect(detectLocale([])).toBe('de');
  });
});

describe('isLocale', () => {
  it('akzeptiert nur unterstützte Sprachen', () => {
    expect(isLocale('en')).toBe(true);
    expect(isLocale('EN')).toBe(false);
    expect(isLocale(null)).toBe(false);
  });
});

describe('translate', () => {
  it('liefert sprachabhängige Texte', () => {
    expect(translate('de', 'nav.home')).toBe('Übersicht');
    expect(translate('en', 'nav.home')).toBe('Overview');
  });
});

describe('fill', () => {
  it('ersetzt bekannte Platzhalter und lässt unbekannte stehen', () => {
    expect(fill('{a} und {b}', { a: 1 })).toBe('1 und {b}');
  });
});
