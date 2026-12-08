export const supportedLocales = ['de', 'en'] as const;
export type Locale = (typeof supportedLocales)[number];

const de = {
  'app.title': 'Seedly – Prototyp',
  'app.skipToContent': 'Zum Inhalt springen',
  'app.prototypeNotice':
    'Technischer Machbarkeitsnachweis (Phase 0). Nur Testdaten verwenden – keine privaten Gartendaten.',
  'nav.label': 'Hauptnavigation',
  'nav.home': 'Start',
  'nav.inventory': 'Bestand',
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
    'Enthalten: Offline-Start und lokale Datenbank mit Outbox (Seite „Bestand“). Noch nicht enthalten: Synchronisierung zwischen Geräten.',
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
  'pwa.offlineReady': 'Seedly ist jetzt auch offline verfügbar.',
  'pwa.updateAvailable': 'Eine neue Version von Seedly ist verfügbar.',
  'pwa.updateNow': 'Jetzt aktualisieren',
  'pwa.later': 'Später',
  'pwa.close': 'Schließen',
  'diagnostics.serviceWorker': 'Service Worker',
  'diagnostics.serviceWorker.active': 'aktiv – App-Shell offline verfügbar',
  'diagnostics.serviceWorker.registered': 'registriert',
  'diagnostics.serviceWorker.inactive': 'nicht aktiv (z. B. Entwicklungsserver)',
  'diagnostics.serviceWorker.unsupported': 'nicht unterstützt',
  'diagnostics.storagePersisted': 'Dauerhafter Speicher',
  'diagnostics.storagePersisted.yes': 'ja – Browser löscht Daten nicht automatisch',
  'diagnostics.storagePersisted.no': 'nein – Browser darf Daten bei Platzmangel löschen',
  'diagnostics.storageUsage': 'Speicher belegt / verfügbar',
  'diagnostics.requestPersistence': 'Dauerhaften Speicher anfordern',
  'diagnostics.unknown': 'unbekannt',
  'diagnostics.database': 'Lokale Datenbank',
  'diagnostics.database.opening': 'wird geöffnet',
  'diagnostics.database.ready': 'Schema v{version}',
  'diagnostics.database.migrated': 'Schema v{version} (bei diesem Start von v{from} aktualisiert)',
  'diagnostics.database.failed': 'Fehler ({reason}), Daten in v{stored} erhalten',
  'diagnostics.database.outdated': 'veraltet – bitte neu laden',
  'deviceLog.heading': 'Geräteprotokoll (P16)',
  'deviceLog.intro':
    'Hält Starts, Hintergrund, Netzwechsel, Abgleiche und Token-Erneuerungen mit Uhrzeit fest. Bleibt nur auf diesem Gerät; enthält keine Konto-Daten und keine Inhalte.',
  'deviceLog.empty': 'Noch keine Einträge.',
  'deviceLog.recent': 'Letzte {count} Einträge',
  'deviceLog.copy': 'Bericht kopieren',
  'deviceLog.copied': 'Bericht in die Zwischenablage kopiert.',
  'deviceLog.copyFailed': 'Kopieren nicht möglich – Text unten markieren und kopieren.',
  'deviceLog.clear': 'Protokoll leeren',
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
  'nav.inventory': 'Inventory',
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
    'Included: offline start and local database with outbox (“Inventory” page). Not included yet: synchronisation between devices.',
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
  'pwa.offlineReady': 'Seedly is now available offline.',
  'pwa.updateAvailable': 'A new version of Seedly is available.',
  'pwa.updateNow': 'Update now',
  'pwa.later': 'Later',
  'pwa.close': 'Close',
  'diagnostics.serviceWorker': 'Service worker',
  'diagnostics.serviceWorker.active': 'active – app shell available offline',
  'diagnostics.serviceWorker.registered': 'registered',
  'diagnostics.serviceWorker.inactive': 'not active (e.g. development server)',
  'diagnostics.serviceWorker.unsupported': 'not supported',
  'diagnostics.storagePersisted': 'Persistent storage',
  'diagnostics.storagePersisted.yes': 'yes – browser will not delete data automatically',
  'diagnostics.storagePersisted.no': 'no – browser may delete data when space is low',
  'diagnostics.storageUsage': 'Storage used / available',
  'diagnostics.requestPersistence': 'Request persistent storage',
  'diagnostics.unknown': 'unknown',
  'diagnostics.database': 'Local database',
  'diagnostics.database.opening': 'opening',
  'diagnostics.database.ready': 'schema v{version}',
  'diagnostics.database.migrated': 'schema v{version} (updated from v{from} on this start)',
  'diagnostics.database.failed': 'error ({reason}), data kept in v{stored}',
  'diagnostics.database.outdated': 'outdated – please reload',
  'deviceLog.heading': 'Device log (P16)',
  'deviceLog.intro':
    'Records starts, background, network changes, syncs and token renewals with time. Stays on this device only; contains no account data and no content.',
  'deviceLog.empty': 'No entries yet.',
  'deviceLog.recent': 'Last {count} entries',
  'deviceLog.copy': 'Copy report',
  'deviceLog.copied': 'Report copied to the clipboard.',
  'deviceLog.copyFailed': 'Copying not possible – select and copy the text below.',
  'deviceLog.clear': 'Clear log',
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
