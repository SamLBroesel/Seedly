export const themePreferences = ['system', 'light', 'dark'] as const;
export type ThemePreference = (typeof themePreferences)[number];

export function isThemePreference(value: unknown): value is ThemePreference {
  return typeof value === 'string' && (themePreferences as readonly string[]).includes(value);
}

/** theme.css kennt nur [data-theme="dark"]; hell ist der Standard. */
export function resolveTheme(preference: ThemePreference, systemPrefersDark: boolean) {
  if (preference === 'system') return systemPrefersDark ? 'dark' : 'light';
  return preference;
}
