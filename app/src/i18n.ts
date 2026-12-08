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
  'db.outdated':
    'Seedly wurde in einem anderen Fenster aktualisiert. Bitte dieses Fenster neu laden.',
  'db.reload': 'Neu laden',
  'db.migrated':
    'Die lokalen Daten wurden von Version {from} auf {to} aktualisiert. Vorher wurde eine Sicherung angelegt (Einstellungen → Lokale Sicherungen).',
  'db.failed.migration':
    'Die Aktualisierung der lokalen Daten ist fehlgeschlagen. Es ging nichts verloren: Die bisherigen Daten sind unverändert gespeichert.',
  'db.failed.backup':
    'Vor der Aktualisierung konnte keine Sicherung angelegt werden. Deshalb wurde nichts verändert.',
  'db.failed.newer-version':
    'Die gespeicherten Daten stammen aus einer neueren Seedly-Version. Bitte die App aktualisieren.',
  'db.failed.open': 'Die lokale Datenbank konnte nicht geöffnet werden.',
  'db.keptVersion': 'Erhalten: Daten in Version {version}.',
  'db.detail': 'Technische Angabe',
  'backups.heading': 'Lokale Sicherungen',
  'backups.intro':
    'Vor jeder Aktualisierung der Datenstruktur sichert Seedly den vollständigen lokalen Stand in diesem Browser.',
  'backups.none': 'Keine lokalen Sicherungen vorhanden.',
  'backups.download': 'Herunterladen',
  'backups.entry.migration': '{date}: vor Aktualisierung v{from} → v{to}, {rows} Datensätze',
  'backups.entry.delete': '{date}: vor dem Löschen eines Arbeitsbereichs, {rows} Datensätze',
  'backups.entry.import': '{date}: vor dem Wiederherstellen einer Sicherung, {rows} Datensätze',
  'diagnostics.database': 'Lokale Datenbank',
  'diagnostics.database.opening': 'wird geöffnet',
  'diagnostics.database.ready': 'Version {version}',
  'diagnostics.database.migrated': 'Version {version} (bei diesem Start von {from} aktualisiert)',
  'diagnostics.database.failed': 'Fehler ({reason}), Daten in Version {stored} erhalten',
  'diagnostics.database.outdated': 'veraltet – bitte neu laden',
  'diagnostics.device': 'Gerätekennung',
  'diagnostics.pending': 'Nicht übertragene Änderungen',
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
  'db.outdated': 'Seedly was updated in another window. Please reload this window.',
  'db.reload': 'Reload',
  'db.migrated':
    'Local data was updated from version {from} to {to}. A backup was created first (Settings → Local backups).',
  'db.failed.migration':
    'Updating the local data failed. Nothing was lost: the previous data is stored unchanged.',
  'db.failed.backup': 'No backup could be created before the update, so nothing was changed.',
  'db.failed.newer-version':
    'The stored data comes from a newer Seedly version. Please update the app.',
  'db.failed.open': 'The local database could not be opened.',
  'db.keptVersion': 'Preserved: data in version {version}.',
  'db.detail': 'Technical detail',
  'backups.heading': 'Local backups',
  'backups.intro':
    'Before every update of the data structure, Seedly saves the complete local state in this browser.',
  'backups.none': 'No local backups available.',
  'backups.download': 'Download',
  'backups.entry.migration': '{date}: before update v{from} → v{to}, {rows} records',
  'backups.entry.delete': '{date}: before deleting a workspace, {rows} records',
  'backups.entry.import': '{date}: before restoring a backup, {rows} records',
  'diagnostics.database': 'Local database',
  'diagnostics.database.opening': 'opening',
  'diagnostics.database.ready': 'version {version}',
  'diagnostics.database.migrated': 'version {version} (updated from {from} on this start)',
  'diagnostics.database.failed': 'error ({reason}), data kept in version {stored}',
  'diagnostics.database.outdated': 'outdated – please reload',
  'diagnostics.device': 'Device ID',
  'diagnostics.pending': 'Changes not yet transferred',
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
