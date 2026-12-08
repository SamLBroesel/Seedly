import { describe, expect, it } from 'vitest';
import { isThemePreference, resolveTheme } from './theme';

describe('resolveTheme', () => {
  it('folgt bei "system" der Systemeinstellung', () => {
    expect(resolveTheme('system', true)).toBe('dark');
    expect(resolveTheme('system', false)).toBe('light');
  });

  it('manuelle Auswahl gewinnt gegen das System', () => {
    expect(resolveTheme('light', true)).toBe('light');
    expect(resolveTheme('dark', false)).toBe('dark');
  });
});

describe('isThemePreference', () => {
  it('prüft gespeicherte Werte', () => {
    expect(isThemePreference('dark')).toBe(true);
    expect(isThemePreference('blau')).toBe(false);
  });
});
