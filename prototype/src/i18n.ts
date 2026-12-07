export const supportedLocales = ['de', 'en'] as const;
export type Locale = (typeof supportedLocales)[number];

const de = {
  'app.title': 'Seedly – Prototyp',
  'app.skipToContent': 'Zum Inhalt springen',
  'app.prototypeNotice':
    'Technischer Machbarkeitsnachweis (Phase 0). Nur Testdaten verwenden – keine privaten Gartendaten.',
  'nav.label': 'Hauptnavigation',
  'nav.home': 'Start',
  'nav.diagnostics': 'Diagnose',
  'nav.driveTest': 'Drive-Test',
  'nav.dropboxTest': 'Dropbox-Test',
  'settings.language': 'Sprache',
  'settings.theme': 'Darstellung',
  'settings.theme.system': 'System',
  'settings.theme.light': 'Hell',
  'settings.theme.dark': 'Dunkel',
  'status.online': 'Online',
  'status.offline': 'Offline',
  'status.connection': 'Verbindung',
  'home.heading': 'Willkommen',
  'home.text':
    'Diese Test-PWA prüft, ob Seedly ohne eigenen Server auf GitHub Pages betrieben werden kann. Funktionen werden schrittweise gemäß SEEDLY-PHASE0-PLAN.md ergänzt.',
  'home.nextSteps':
    'Noch nicht enthalten: Offline-Start, lokale Datenbank, Synchronisierung. Der Drive-Test prüft vorab Anmeldung und Ordnerfreigaben.',
  'diagnostics.heading': 'Diagnose',
  'diagnostics.intro': 'Diese Angaben gehören in jedes Testprotokoll.',
  'diagnostics.version': 'Version',
  'diagnostics.commit': 'Build-Commit',
  'diagnostics.builtAt': 'Build-Zeitpunkt',
  'diagnostics.basePath': 'Basis-Pfad',
  'diagnostics.displayMode': 'Anzeigemodus',
  'diagnostics.displayMode.standalone': 'Installiert (standalone)',
  'diagnostics.displayMode.browser': 'Browser-Tab',
  'diagnostics.userAgent': 'Browser (User-Agent)',
  'notFound.heading': 'Seite nicht gefunden',
  'notFound.text': 'Diese Adresse gibt es im Prototyp nicht.',
  'notFound.back': 'Zur Startseite',
} as const;

export type MessageKey = keyof typeof de;

const en: Record<MessageKey, string> = {
  'app.title': 'Seedly – Prototype',
  'app.skipToContent': 'Skip to content',
  'app.prototypeNotice':
    'Technical feasibility study (phase 0). Use test data only – no private garden data.',
  'nav.label': 'Main navigation',
  'nav.home': 'Home',
  'nav.diagnostics': 'Diagnostics',
  'nav.driveTest': 'Drive test',
  'nav.dropboxTest': 'Dropbox test',
  'settings.language': 'Language',
  'settings.theme': 'Appearance',
  'settings.theme.system': 'System',
  'settings.theme.light': 'Light',
  'settings.theme.dark': 'Dark',
  'status.online': 'Online',
  'status.offline': 'Offline',
  'status.connection': 'Connection',
  'home.heading': 'Welcome',
  'home.text':
    'This test PWA checks whether Seedly can run on GitHub Pages without a server of its own. Features are added step by step according to SEEDLY-PHASE0-PLAN.md.',
  'home.nextSteps':
    'Not included yet: offline start, local database, synchronization. The Drive test checks sign-in and folder sharing up front.',
  'diagnostics.heading': 'Diagnostics',
  'diagnostics.intro': 'Include this information in every test report.',
  'diagnostics.version': 'Version',
  'diagnostics.commit': 'Build commit',
  'diagnostics.builtAt': 'Build time',
  'diagnostics.basePath': 'Base path',
  'diagnostics.displayMode': 'Display mode',
  'diagnostics.displayMode.standalone': 'Installed (standalone)',
  'diagnostics.displayMode.browser': 'Browser tab',
  'diagnostics.userAgent': 'Browser (user agent)',
  'notFound.heading': 'Page not found',
  'notFound.text': 'This address does not exist in the prototype.',
  'notFound.back': 'Back to home',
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
