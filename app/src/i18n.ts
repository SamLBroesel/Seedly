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
  'nav.settings': 'Einstellungen',
  'settings.heading': 'Einstellungen',
  'settings.intro': 'Diese Einstellungen gelten nur für dieses Gerät.',
  'settings.language': 'Sprache',
  'settings.language.de': 'Deutsch',
  'settings.language.en': 'English',
  'settings.storage': 'Speicher',
  'settings.help': 'Hilfe bei Problemen',
  'settings.diagnosticsLink': 'Diagnose und Geräteprotokoll',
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
  'home.data.heading': 'Deine Daten',
  'home.data.local':
    'Seedly speichert alles in diesem Browser auf diesem Gerät. Ein Konto ist nicht nötig.',
  'home.data.settingsLink': 'Zu den Einstellungen',
  'storage.persisted':
    'Dauerhafter Speicher ist aktiv: Der Browser löscht die Daten nicht von sich aus.',
  'storage.notPersisted':
    'Der Browser darf die Daten bei Platzmangel löschen. Dauerhafter Speicher verhindert das.',
  'storage.request': 'Dauerhaften Speicher anfordern',
  'storage.denied':
    'Der Browser hat abgelehnt. Er entscheidet selbst, meist eher bei installierter und häufig genutzter App; später erneut versuchen.',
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
  'diagnostics.unknown': 'unbekannt',
  'pwa.offlineReady': 'Seedly ist jetzt auch offline verfügbar.',
  'pwa.updateAvailable': 'Eine neue Version von Seedly ist verfügbar.',
  'pwa.updateNow': 'Jetzt aktualisieren',
  'pwa.later': 'Später',
  'pwa.close': 'Schließen',
  'deviceLog.heading': 'Geräteprotokoll',
  'deviceLog.intro':
    'Hält Starts, Hintergrund, Netzwechsel und später Abgleiche mit Uhrzeit fest. Bleibt nur auf diesem Gerät; enthält keine Konto-Daten und keine Inhalte.',
  'deviceLog.empty': 'Noch keine Einträge.',
  'deviceLog.recent': 'Letzte {count} Einträge',
  'deviceLog.copy': 'Bericht kopieren',
  'deviceLog.copied': 'Bericht in die Zwischenablage kopiert.',
  'deviceLog.copyFailed': 'Kopieren nicht möglich – Text unten markieren und kopieren.',
  'deviceLog.clear': 'Protokoll leeren',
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
  'nav.settings': 'Settings',
  'settings.heading': 'Settings',
  'settings.intro': 'These settings apply to this device only.',
  'settings.language': 'Language',
  'settings.language.de': 'Deutsch',
  'settings.language.en': 'English',
  'settings.storage': 'Storage',
  'settings.help': 'Help with problems',
  'settings.diagnosticsLink': 'Diagnostics and device log',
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
  'home.data.heading': 'Your data',
  'home.data.local': 'Seedly stores everything in this browser on this device. No account needed.',
  'home.data.settingsLink': 'Go to settings',
  'storage.persisted':
    'Persistent storage is active: the browser will not delete the data on its own.',
  'storage.notPersisted':
    'The browser may delete the data when space is low. Persistent storage prevents this.',
  'storage.request': 'Request persistent storage',
  'storage.denied':
    'The browser declined. It decides on its own, usually more readily for an installed, frequently used app; try again later.',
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
  'diagnostics.unknown': 'unknown',
  'pwa.offlineReady': 'Seedly is now available offline.',
  'pwa.updateAvailable': 'A new version of Seedly is available.',
  'pwa.updateNow': 'Update now',
  'pwa.later': 'Later',
  'pwa.close': 'Close',
  'deviceLog.heading': 'Device log',
  'deviceLog.intro':
    'Records starts, background, network changes and later syncs with time. Stays on this device only; contains no account data and no content.',
  'deviceLog.empty': 'No entries yet.',
  'deviceLog.recent': 'Last {count} entries',
  'deviceLog.copy': 'Copy report',
  'deviceLog.copied': 'Report copied to the clipboard.',
  'deviceLog.copyFailed': 'Copying not possible – select and copy the text below.',
  'deviceLog.clear': 'Clear log',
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
