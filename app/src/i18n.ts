// Eigenes Übersetzungsmodul (Entscheidung E8: kein i18next). Deutsch ist Referenz; Englisch muss
// jeden Schlüssel haben (Typprüfung).
export const supportedLocales = ['de', 'en'] as const;
export type Locale = (typeof supportedLocales)[number];

const de = {
  'app.title': 'Seedly',
  'app.skipToContent': 'Zum Inhalt springen',
  'nav.label': 'Hauptnavigation',
  'nav.home': 'Übersicht',
  'nav.diagnostics': 'Diagnose',
  'settings.language': 'Sprache',
  'settings.theme': 'Darstellung',
  'settings.theme.system': 'System',
  'settings.theme.light': 'Hell',
  'settings.theme.dark': 'Dunkel',
  'status.online': 'Online',
  'status.offline': 'Offline',
  'status.connection': 'Verbindung',
  'home.heading': 'Willkommen bei Seedly',
  'home.text':
    'Seedly ist dein Gartenbegleiter – lokal auf diesem Gerät, auch ohne Internet. Diese Version legt das Fundament; Arbeitsbereiche, Abgleich und Sicherung folgen in den nächsten Schritten.',
  'diagnostics.heading': 'Diagnose',
  'diagnostics.intro': 'Diese Angaben helfen bei Fehlermeldungen und Gerätetests.',
  'diagnostics.version': 'Version',
  'diagnostics.commit': 'Build-Commit',
  'diagnostics.builtAt': 'Build-Zeitpunkt',
  'diagnostics.basePath': 'Basis-Pfad',
  'diagnostics.displayMode': 'Anzeigemodus',
  'diagnostics.displayMode.standalone': 'Installiert (standalone)',
  'diagnostics.displayMode.browser': 'Browser-Tab',
  'diagnostics.userAgent': 'Browser (User-Agent)',
  'diagnostics.serviceWorker': 'Service Worker',
  'diagnostics.serviceWorker.active': 'aktiv – App offline verfügbar',
  'diagnostics.serviceWorker.registered': 'registriert',
  'diagnostics.serviceWorker.inactive': 'nicht aktiv (z. B. Entwicklungsserver)',
  'diagnostics.serviceWorker.unsupported': 'nicht unterstützt',
  'diagnostics.storagePersisted': 'Dauerhafter Speicher',
  'diagnostics.storagePersisted.yes': 'ja – Browser löscht Daten nicht automatisch',
  'diagnostics.storagePersisted.no': 'nein – Browser darf Daten bei Platzmangel löschen',
  'diagnostics.storageUsage': 'Speicher belegt / verfügbar',
  'diagnostics.requestPersistence': 'Dauerhaften Speicher anfordern',
  'diagnostics.unknown': 'unbekannt',
  'pwa.offlineReady': 'Seedly ist jetzt auch offline verfügbar.',
  'pwa.updateAvailable': 'Eine neue Version von Seedly ist verfügbar.',
  'pwa.updateNow': 'Jetzt aktualisieren',
  'pwa.later': 'Später',
  'pwa.close': 'Schließen',
  'notFound.heading': 'Seite nicht gefunden',
  'notFound.text': 'Diese Adresse gibt es in Seedly nicht (mehr).',
  'notFound.back': 'Zur Übersicht',
} as const;

export type MessageKey = keyof typeof de;

const en: Record<MessageKey, string> = {
  'app.title': 'Seedly',
  'app.skipToContent': 'Skip to content',
  'nav.label': 'Main navigation',
  'nav.home': 'Overview',
  'nav.diagnostics': 'Diagnostics',
  'settings.language': 'Language',
  'settings.theme': 'Appearance',
  'settings.theme.system': 'System',
  'settings.theme.light': 'Light',
  'settings.theme.dark': 'Dark',
  'status.online': 'Online',
  'status.offline': 'Offline',
  'status.connection': 'Connection',
  'home.heading': 'Welcome to Seedly',
  'home.text':
    'Seedly is your garden companion – stored locally on this device, even without internet. This version lays the foundation; workspaces, sync and backup follow in the next steps.',
  'diagnostics.heading': 'Diagnostics',
  'diagnostics.intro': 'This information helps with bug reports and device tests.',
  'diagnostics.version': 'Version',
  'diagnostics.commit': 'Build commit',
  'diagnostics.builtAt': 'Build time',
  'diagnostics.basePath': 'Base path',
  'diagnostics.displayMode': 'Display mode',
  'diagnostics.displayMode.standalone': 'Installed (standalone)',
  'diagnostics.displayMode.browser': 'Browser tab',
  'diagnostics.userAgent': 'Browser (user agent)',
  'diagnostics.serviceWorker': 'Service worker',
  'diagnostics.serviceWorker.active': 'active – app available offline',
  'diagnostics.serviceWorker.registered': 'registered',
  'diagnostics.serviceWorker.inactive': 'not active (e.g. development server)',
  'diagnostics.serviceWorker.unsupported': 'not supported',
  'diagnostics.storagePersisted': 'Persistent storage',
  'diagnostics.storagePersisted.yes': 'yes – browser does not delete data automatically',
  'diagnostics.storagePersisted.no': 'no – browser may delete data when space is low',
  'diagnostics.storageUsage': 'Storage used / available',
  'diagnostics.requestPersistence': 'Request persistent storage',
  'diagnostics.unknown': 'unknown',
  'pwa.offlineReady': 'Seedly is now available offline.',
  'pwa.updateAvailable': 'A new version of Seedly is available.',
  'pwa.updateNow': 'Update now',
  'pwa.later': 'Later',
  'pwa.close': 'Close',
  'notFound.heading': 'Page not found',
  'notFound.text': 'This address does not exist in Seedly (anymore).',
  'notFound.back': 'Back to overview',
};

const messages: Record<Locale, Record<MessageKey, string>> = { de, en };

export function isLocale(value: unknown): value is Locale {
  return typeof value === 'string' && (supportedLocales as readonly string[]).includes(value);
}

/** Wählt die erste unterstützte Sprache aus den Browserpräferenzen, sonst Deutsch. */
export function detectLocale(preferredLanguages: readonly string[]): Locale {
  for (const language of preferredLanguages) {
    const primary = language.toLowerCase().split('-')[0];
    if (isLocale(primary)) return primary;
  }
  return 'de';
}

export function translate(locale: Locale, key: MessageKey): string {
  return messages[locale][key];
}

/** Platzhalter {name} ersetzen. */
export function fill(text: string, values: Record<string, string | number>): string {
  return text.replace(/\{(\w+)\}/g, (match, key: string) =>
    key in values ? String(values[key]) : match,
  );
}
