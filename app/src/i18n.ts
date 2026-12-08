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
  'workspaces.heading': 'Arbeitsbereiche',
  'workspaces.intro':
    'Ein Arbeitsbereich fasst zusammen, was zusammengehört, z. B. ein Garten. Sie liegen nur auf diesem Gerät, bis du sie mit der Cloud verbindest.',
  'workspaces.defaultName': 'Mein Garten',
  'workspaces.current': 'Aktiver Arbeitsbereich',
  'workspaces.newName': 'Name für neuen Arbeitsbereich',
  'workspaces.create': 'Anlegen',
  'workspaces.created': '„{name}“ angelegt und ausgewählt.',
  'workspaces.list': 'Deine Arbeitsbereiche',
  'workspaces.active': 'aktiv',
  'workspaces.switch': 'Zu „{name}“ wechseln',
  'workspaces.rename': 'Umbenennen',
  'workspaces.renameLabel': 'Neuer Name für „{name}“',
  'workspaces.renamed': 'Umbenannt in „{name}“.',
  'workspaces.save': 'Speichern',
  'workspaces.cancel': 'Abbrechen',
  'workspaces.delete': 'Löschen',
  'workspaces.deleteConfirm':
    '„{name}“ mit allen Daten von diesem Gerät löschen? Vorher wird eine lokale Sicherung angelegt (Einstellungen → Lokale Sicherungen).',
  'workspaces.deleteFinal': 'Endgültig löschen',
  'workspaces.deleted': '„{name}“ gelöscht. Eine lokale Sicherung wurde vorher angelegt.',
  'workspaces.lastHint': 'Der letzte Arbeitsbereich kann nicht gelöscht werden.',
  'workspaces.linkedHint': 'Mit Dropbox verknüpft: zum Löschen erst die Verknüpfung lösen.',
  'home.workspace': 'Aktiver Arbeitsbereich: {name}.',
  'home.workspaceLink': 'Arbeitsbereiche verwalten',
  'settings.workspacesLink': 'Arbeitsbereiche verwalten',
  'leftovers.heading': 'Reste des Prototyps',
  'leftovers.text':
    'In diesem Browser liegen noch Daten des Seedly-Prototyps (nur Testdaten). Seedly nutzt sie nicht und übernimmt sie nicht.',
  'leftovers.remove': 'Prototyp-Daten entfernen',
  'leftovers.confirm': 'Endgültig entfernen',
  'leftovers.removed': 'Prototyp-Daten entfernt.',
  'leftovers.failed':
    'Entfernen nicht möglich – ist der Prototyp noch in einem anderen Fenster offen?',
  'error.name': 'Bitte einen Namen eingeben (höchstens 200 Zeichen).',
  'error.not-found': 'Nicht gefunden – vielleicht in einem anderen Fenster gelöscht.',
  'error.workspace-linked':
    'Dieser Arbeitsbereich ist mit Dropbox verknüpft. Bitte erst unter Einstellungen → Abgleich die Verknüpfung lösen.',
  'error.last-workspace': 'Der letzte Arbeitsbereich kann nicht gelöscht werden.',
  'error.unexpected': 'Unerwarteter Fehler.',
  'settings.syncLink': 'Abgleich mit Dropbox',
  'sync.heading': 'Abgleich',
  'sync.intro':
    'Seedly kann Arbeitsbereiche über deine eigene Dropbox zwischen deinen Geräten abgleichen. Seedly sieht dort nur seinen eigenen App-Ordner. Ohne Verbindung bleibt alles nur auf diesem Gerät.',
  'sync.unavailable':
    'In dieser Version ist kein Abgleich eingerichtet. Deine Daten bleiben auf diesem Gerät.',
  'sync.preparing': 'Abgleich wird vorbereitet …',
  'sync.disconnected': 'Nicht mit Dropbox verbunden.',
  'sync.connect': 'Mit Dropbox verbinden',
  'sync.connectOffline': 'Zum Verbinden wird eine Internetverbindung gebraucht.',
  'sync.connected': 'Mit Dropbox verbunden.',
  'sync.disconnect': 'Verbindung trennen',
  'sync.disconnectHint':
    'Trennen beendet den Zugriff von Seedly auf Dropbox. Deine Daten bleiben auf diesem Gerät und in Dropbox; Verknüpfungen gelten wieder, wenn du dich mit demselben Konto verbindest.',
  'sync.now': 'Jetzt abgleichen',
  'sync.running': 'Abgleich läuft …',
  'sync.progress.list': 'Abgleich läuft: Änderungen in Dropbox suchen …',
  'sync.progress.upload': 'Abgleich läuft: Änderungen senden ({done} von {total}) …',
  'sync.progress.download': 'Abgleich läuft: Änderungen laden ({done} von {total}) …',
  'sync.progress.apply': 'Abgleich läuft: Änderungen übernehmen ({done} von {total}) …',
  'sync.progress.wait': 'Dropbox antwortet gerade nicht. Neuer Versuch in {seconds} s …',
  'sync.progress.snapshot': 'Abgleich läuft: Stand in Dropbox sichern …',
  'sync.progress.link': 'Arbeitsbereich wird aus Dropbox geladen …',
  'sync.lastRun': 'Zuletzt abgeglichen: {time}. Gesendet: {uploaded}, übernommen: {applied}.',
  'sync.never': 'Noch nicht abgeglichen.',
  'sync.otherWindow': 'Seedly gleicht gerade in einem anderen Fenster ab. Dieses Fenster wartet.',
  'sync.outcome.created':
    '„{name}“ liegt jetzt in deiner Dropbox. Weitere Geräte treten diesem Arbeitsbereich beim Verbinden bei.',
  'sync.outcome.joined':
    'Du bist „{name}“ aus deiner Dropbox beigetreten. Dein bisheriger Arbeitsbereich bleibt auf diesem Gerät getrennt erhalten.',
  'sync.outcome.resumed': 'Abgleich von „{name}“ fortgesetzt.',
  'sync.choose.heading': 'Welchen Arbeitsbereich möchtest du öffnen?',
  'sync.choose.text':
    'In deiner Dropbox liegen mehrere Arbeitsbereiche. Wähle, welchem dieses Gerät beitreten soll; weitere kannst du später hinzunehmen.',
  'sync.workspaces': 'Arbeitsbereiche auf diesem Gerät',
  'sync.status.linked': 'in Dropbox',
  'sync.status.local': 'nur auf diesem Gerät',
  'sync.status.missing': 'Ordner in Dropbox fehlt',
  'sync.status.lastSync': 'zuletzt abgeglichen {time}',
  'sync.status.pending': '{count} Änderungen noch nicht gesendet',
  'sync.link': '„{name}“ in Dropbox ablegen',
  'sync.unlink': 'Verknüpfung von „{name}“ lösen',
  'sync.unlinkConfirm':
    '„{name}“ bleibt auf diesem Gerät vollständig erhalten, wird aber nicht mehr abgeglichen. In Dropbox wird nichts gelöscht.',
  'sync.unlinkFinal': 'Verknüpfung lösen',
  'sync.cancel': 'Abbrechen',
  'sync.remote.heading': 'In Dropbox, nicht auf diesem Gerät',
  'sync.remote.none': 'Keine weiteren Arbeitsbereiche in deiner Dropbox.',
  'sync.remote.unknown': 'Noch nicht abgefragt.',
  'sync.remote.refresh': 'Liste aktualisieren',
  'sync.remote.unnamed': 'Arbeitsbereich ohne Namen (noch kein Stand gesichert)',
  'sync.remote.join': '„{name}“ beitreten',
  'sync.issue.offline':
    'Du bist offline. Seedly gleicht automatisch ab, sobald wieder eine Verbindung besteht. Deine Änderungen bleiben gespeichert.',
  'sync.issue.auth':
    'Die Anmeldung bei Dropbox ist nicht mehr gültig (z. B. Zugriff in Dropbox entfernt). Bitte neu verbinden. Deine Daten bleiben erhalten.',
  'sync.issue.session':
    'Die Anmeldung bei Dropbox hat nicht geklappt ({detail}). Bitte erneut verbinden.',
  'sync.issue.quota':
    'Deine Dropbox ist voll. Seedly kann nichts mehr ablegen; deine Änderungen bleiben auf diesem Gerät, bis wieder Platz ist.',
  'sync.issue.network':
    'Dropbox ist gerade nicht erreichbar. Seedly versucht es später erneut; deine Änderungen bleiben gespeichert.',
  'sync.issue.server':
    'Dropbox hat einen Fehler gemeldet. Seedly versucht es später erneut; deine Änderungen bleiben gespeichert.',
  'sync.issue.rate-limit':
    'Dropbox bremst gerade zu viele Anfragen. Seedly versucht es später erneut.',
  'sync.issue.remote-missing':
    'Der Ordner von „{name}“ fehlt in deiner Dropbox (gelöscht?). Der Abgleich ist angehalten; auf diesem Gerät bleibt alles erhalten. Du kannst die Verknüpfung lösen.',
  'sync.issue.pack-mismatch':
    'In Dropbox liegt eine Datei mit anderem Inhalt als erwartet. Der Abgleich ist angehalten; bitte die Diagnose an den Support geben.',
  'sync.issue.other':
    'Der Abgleich ist fehlgeschlagen ({detail}). Deine Änderungen bleiben gespeichert.',
  'sync.conflicts.heading': 'Konflikte',
  'sync.conflicts.none': 'Keine offenen Konflikte.',
  'sync.conflicts.intro':
    'Wurde dasselbe auf zwei Geräten gleichzeitig geändert, übernimmt Seedly auf allen Geräten dieselbe Fassung und zeigt die andere hier.',
  'sync.conflict.field':
    '{entity}: „{field}“ wurde auf zwei Geräten geändert. Übernommen: „{kept}“, nicht übernommen: „{other}“.',
  'sync.conflict.deleted':
    '{entity}: wurde gelöscht, während „{field}“ auf einem anderen Gerät geändert wurde. Die Löschung bleibt; die Änderung war „{other}“.',
  'sync.conflict.acknowledge': 'Gesehen',
  'sync.field.name': 'Name',
  'sync.entity.workspace': 'Arbeitsbereich „{name}“',
  'sync.quarantine':
    '{count} Dateien in Dropbox konnten nicht gelesen werden und wurden übersprungen (z. B. aus einer neueren Seedly-Version). Einzelheiten in der Diagnose.',
  'diagnostics.sync.heading': 'Abgleich',
  'diagnostics.sync.phase': 'Abgleich',
  'diagnostics.sync.phase.unavailable': 'nicht eingerichtet (kein App-Key)',
  'diagnostics.sync.phase.disconnected': 'nicht verbunden',
  'diagnostics.sync.phase.connected': 'verbunden',
  'diagnostics.sync.links': 'Verknüpfte Arbeitsbereiche',
  'diagnostics.sync.lastRun': 'Letzter Abgleich',
  'diagnostics.sync.issue': 'Letzter Fehler',
  'diagnostics.sync.snapshot': 'Letzter Snapshot',
  'diagnostics.sync.quarantine': 'Übersprungene Dateien',
  'diagnostics.faults.heading': 'Fehlersimulation',
  'diagnostics.faults.intro':
    'Nur für Tests: Die nächsten Anfragen dieses Fensters an Dropbox schlagen absichtlich fehl. Erfolg wird nie vorgetäuscht; nach dem Neuladen ist nichts mehr eingereiht.',
  'diagnostics.faults.kind': 'Fehlerart',
  'diagnostics.faults.rate-limit': '429 Zu viele Anfragen (Retry-After 5 s)',
  'diagnostics.faults.server': '500 Serverfehler',
  'diagnostics.faults.network': 'Netzabbruch',
  'diagnostics.faults.lost-response': 'Antwort geht nach dem Schreiben verloren',
  'diagnostics.faults.quota': 'Dropbox voll',
  'diagnostics.faults.inject': 'Fehler einreihen',
  'diagnostics.faults.pending': 'Eingereiht: {count}',
  'diagnostics.faults.clear': 'Alle entfernen',
  'diagnostics.faults.expire': 'Ablauf des Access-Tokens simulieren',
  'diagnostics.faults.snapshot': 'Snapshot des aktiven Arbeitsbereichs schreiben',
  'diagnostics.faults.notConnected': 'Erst mit Dropbox verbinden.',
  'backupFile.heading': 'Sicherung und Wiederherstellung',
  'backupFile.intro':
    'Sichert alle Arbeitsbereiche dieses Geräts in eine .seedly-Datei. Bewahre sie außerhalb des Browsers auf, z. B. in deinen Dateien. Beim Wiederherstellen werden alle Daten dieses Geräts ersetzt; der bisherige Stand wird vorher als lokale Sicherung abgelegt.',
  'backupFile.export': 'Sicherung herunterladen',
  'backupFile.import': 'Sicherung wiederherstellen …',
  'backupFile.exporting': 'Sicherung wird erstellt …',
  'backupFile.checking': 'Datei wird geprüft …',
  'backupFile.restoring': 'Wird wiederhergestellt …',
  'backupFile.exported': 'Sicherung erstellt: {name} ({size}).',
  'backupFile.restored':
    'Sicherung wiederhergestellt. Dieses Gerät gilt nun als neues Gerät; Arbeitsbereiche in Dropbox werden beim nächsten Abgleich ergänzt.',
  'backupFile.preview.heading': 'Inhalt der Sicherung',
  'backupFile.preview.meta': 'Erstellt am {date} mit Seedly {app}.',
  'backupFile.preview.workspace': '{name}: {items} Einträge',
  'backupFile.preview.linked': '(in Dropbox)',
  'backupFile.preview.pending': '({count} Änderungen noch nicht übertragen)',
  'backupFile.preview.warning':
    'Wiederherstellen ersetzt alle Daten auf diesem Gerät. Der bisherige Stand wird vorher lokal gesichert.',
  'backupFile.restore': 'Ersetzen und wiederherstellen',
  'backupFile.cancel': 'Abbrechen',
  'backupFile.error.not-seedly':
    'Diese Datei ist keine Seedly-Sicherung. Es wurde nichts geändert.',
  'backupFile.error.prototype':
    'Diese Sicherung stammt aus dem Seedly-Prototyp und kann nicht übernommen werden. Es wurde nichts geändert.',
  'backupFile.error.unsupported-version':
    'Diese Sicherung hat ein Format, das diese Version nicht kennt. Es wurde nichts geändert.',
  'backupFile.error.newer-version':
    'Diese Sicherung stammt aus einer neueren Seedly-Version. Bitte Seedly aktualisieren. Es wurde nichts geändert.',
  'backupFile.error.truncated':
    'Die Datei ist unvollständig und kann nicht wiederhergestellt werden. Es wurde nichts geändert.',
  'backupFile.error.damaged':
    'Die Datei ist beschädigt oder verändert und kann nicht wiederhergestellt werden. Es wurde nichts geändert.',
  'backupFile.error.too-large': 'Die Datei ist zu groß. Es wurde nichts geändert.',
  'backupFile.error.other': 'Das hat nicht geklappt: {detail}. Es wurde nichts geändert.',
  'backupFile.reminder.never':
    'Deine Daten liegen nur auf diesem Gerät, und es gibt noch keine Sicherung. Lade regelmäßig eine Sicherung herunter oder lege Arbeitsbereiche in Dropbox ab.',
  'backupFile.reminder.old':
    'Deine Daten liegen nur auf diesem Gerät. Die letzte Sicherung ist vom {date}. Lade regelmäßig eine Sicherung herunter oder lege Arbeitsbereiche in Dropbox ab.',
  'backupFile.reminder.link': 'Zur Sicherung',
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
  'workspaces.heading': 'Workspaces',
  'workspaces.intro':
    'A workspace groups what belongs together, e.g. one garden. Workspaces stay on this device until you connect them to the cloud.',
  'workspaces.defaultName': 'My garden',
  'workspaces.current': 'Active workspace',
  'workspaces.newName': 'Name for new workspace',
  'workspaces.create': 'Create',
  'workspaces.created': '“{name}” created and selected.',
  'workspaces.list': 'Your workspaces',
  'workspaces.active': 'active',
  'workspaces.switch': 'Switch to “{name}”',
  'workspaces.rename': 'Rename',
  'workspaces.renameLabel': 'New name for “{name}”',
  'workspaces.renamed': 'Renamed to “{name}”.',
  'workspaces.save': 'Save',
  'workspaces.cancel': 'Cancel',
  'workspaces.delete': 'Delete',
  'workspaces.deleteConfirm':
    'Delete “{name}” with all its data from this device? A local backup is created first (Settings → Local backups).',
  'workspaces.deleteFinal': 'Delete permanently',
  'workspaces.deleted': '“{name}” deleted. A local backup was created first.',
  'workspaces.lastHint': 'The last workspace cannot be deleted.',
  'workspaces.linkedHint': 'Linked to Dropbox: unlink it first to delete it.',
  'home.workspace': 'Active workspace: {name}.',
  'home.workspaceLink': 'Manage workspaces',
  'settings.workspacesLink': 'Manage workspaces',
  'leftovers.heading': 'Prototype leftovers',
  'leftovers.text':
    'This browser still holds data from the Seedly prototype (test data only). Seedly does not use or import it.',
  'leftovers.remove': 'Remove prototype data',
  'leftovers.confirm': 'Remove permanently',
  'leftovers.removed': 'Prototype data removed.',
  'leftovers.failed': 'Removal not possible – is the prototype still open in another window?',
  'error.name': 'Please enter a name (at most 200 characters).',
  'error.not-found': 'Not found – perhaps deleted in another window.',
  'error.workspace-linked':
    'This workspace is linked to Dropbox. Please unlink it first under Settings → Sync.',
  'error.last-workspace': 'The last workspace cannot be deleted.',
  'error.unexpected': 'Unexpected error.',
  'settings.syncLink': 'Sync with Dropbox',
  'sync.heading': 'Sync',
  'sync.intro':
    'Seedly can sync workspaces between your devices through your own Dropbox. Seedly only sees its own app folder there. Without a connection everything stays on this device.',
  'sync.unavailable': 'Sync is not set up in this version. Your data stays on this device.',
  'sync.preparing': 'Preparing sync …',
  'sync.disconnected': 'Not connected to Dropbox.',
  'sync.connect': 'Connect to Dropbox',
  'sync.connectOffline': 'Connecting requires an internet connection.',
  'sync.connected': 'Connected to Dropbox.',
  'sync.disconnect': 'Disconnect',
  'sync.disconnectHint':
    'Disconnecting ends Seedly’s access to Dropbox. Your data stays on this device and in Dropbox; links apply again when you connect the same account.',
  'sync.now': 'Sync now',
  'sync.running': 'Syncing …',
  'sync.progress.list': 'Syncing: looking for changes in Dropbox …',
  'sync.progress.upload': 'Syncing: sending changes ({done} of {total}) …',
  'sync.progress.download': 'Syncing: loading changes ({done} of {total}) …',
  'sync.progress.apply': 'Syncing: applying changes ({done} of {total}) …',
  'sync.progress.wait': 'Dropbox is not responding right now. Retrying in {seconds} s …',
  'sync.progress.snapshot': 'Syncing: saving the current state to Dropbox …',
  'sync.progress.link': 'Loading workspace from Dropbox …',
  'sync.lastRun': 'Last synced: {time}. Sent: {uploaded}, applied: {applied}.',
  'sync.never': 'Not synced yet.',
  'sync.otherWindow': 'Seedly is syncing in another window. This window waits.',
  'sync.outcome.created':
    '“{name}” is now in your Dropbox. Other devices join this workspace when they connect.',
  'sync.outcome.joined':
    'You joined “{name}” from your Dropbox. Your previous workspace stays separate on this device.',
  'sync.outcome.resumed': 'Resumed syncing “{name}”.',
  'sync.choose.heading': 'Which workspace do you want to open?',
  'sync.choose.text':
    'Your Dropbox contains several workspaces. Choose which one this device should join; you can add more later.',
  'sync.workspaces': 'Workspaces on this device',
  'sync.status.linked': 'in Dropbox',
  'sync.status.local': 'this device only',
  'sync.status.missing': 'folder missing in Dropbox',
  'sync.status.lastSync': 'last synced {time}',
  'sync.status.pending': '{count} changes not sent yet',
  'sync.link': 'Put “{name}” in Dropbox',
  'sync.unlink': 'Unlink “{name}”',
  'sync.unlinkConfirm':
    '“{name}” stays complete on this device but is no longer synced. Nothing is deleted in Dropbox.',
  'sync.unlinkFinal': 'Unlink',
  'sync.cancel': 'Cancel',
  'sync.remote.heading': 'In Dropbox, not on this device',
  'sync.remote.none': 'No other workspaces in your Dropbox.',
  'sync.remote.unknown': 'Not checked yet.',
  'sync.remote.refresh': 'Refresh list',
  'sync.remote.unnamed': 'Unnamed workspace (no state saved yet)',
  'sync.remote.join': 'Join “{name}”',
  'sync.issue.offline':
    'You are offline. Seedly syncs automatically once a connection is back. Your changes are kept.',
  'sync.issue.auth':
    'The Dropbox sign-in is no longer valid (e.g. access removed in Dropbox). Please connect again. Your data is kept.',
  'sync.issue.session': 'Signing in to Dropbox did not work ({detail}). Please connect again.',
  'sync.issue.quota':
    'Your Dropbox is full. Seedly cannot store anything; your changes stay on this device until there is space again.',
  'sync.issue.network':
    'Dropbox cannot be reached right now. Seedly retries later; your changes are kept.',
  'sync.issue.server': 'Dropbox reported an error. Seedly retries later; your changes are kept.',
  'sync.issue.rate-limit': 'Dropbox is throttling too many requests. Seedly retries later.',
  'sync.issue.remote-missing':
    'The folder of “{name}” is missing in your Dropbox (deleted?). Sync is paused; everything is kept on this device. You can unlink it.',
  'sync.issue.pack-mismatch':
    'Dropbox contains a file with unexpected content. Sync is paused; please pass the diagnostics on to support.',
  'sync.issue.other': 'Sync failed ({detail}). Your changes are kept.',
  'sync.conflicts.heading': 'Conflicts',
  'sync.conflicts.none': 'No open conflicts.',
  'sync.conflicts.intro':
    'When the same thing was changed on two devices at once, Seedly keeps the same version on all devices and shows the other one here.',
  'sync.conflict.field':
    '{entity}: “{field}” was changed on two devices. Kept: “{kept}”, not kept: “{other}”.',
  'sync.conflict.deleted':
    '{entity}: was deleted while “{field}” was changed on another device. The deletion stays; the change was “{other}”.',
  'sync.conflict.acknowledge': 'Seen',
  'sync.field.name': 'Name',
  'sync.entity.workspace': 'Workspace “{name}”',
  'sync.quarantine':
    '{count} files in Dropbox could not be read and were skipped (e.g. from a newer Seedly version). Details in diagnostics.',
  'diagnostics.sync.heading': 'Sync',
  'diagnostics.sync.phase': 'Sync',
  'diagnostics.sync.phase.unavailable': 'not set up (no app key)',
  'diagnostics.sync.phase.disconnected': 'not connected',
  'diagnostics.sync.phase.connected': 'connected',
  'diagnostics.sync.links': 'Linked workspaces',
  'diagnostics.sync.lastRun': 'Last sync',
  'diagnostics.sync.issue': 'Last error',
  'diagnostics.sync.snapshot': 'Last snapshot',
  'diagnostics.sync.quarantine': 'Skipped files',
  'diagnostics.faults.heading': 'Fault simulation',
  'diagnostics.faults.intro':
    'For tests only: the next requests of this window to Dropbox fail on purpose. Success is never faked; after reloading nothing is queued.',
  'diagnostics.faults.kind': 'Fault',
  'diagnostics.faults.rate-limit': '429 Too many requests (Retry-After 5 s)',
  'diagnostics.faults.server': '500 Server error',
  'diagnostics.faults.network': 'Network drop',
  'diagnostics.faults.lost-response': 'Response lost after writing',
  'diagnostics.faults.quota': 'Dropbox full',
  'diagnostics.faults.inject': 'Queue fault',
  'diagnostics.faults.pending': 'Queued: {count}',
  'diagnostics.faults.clear': 'Remove all',
  'diagnostics.faults.expire': 'Simulate access token expiry',
  'diagnostics.faults.snapshot': 'Write snapshot of the active workspace',
  'diagnostics.faults.notConnected': 'Connect to Dropbox first.',
  'backupFile.heading': 'Backup and restore',
  'backupFile.intro':
    'Saves all workspaces of this device to a .seedly file. Keep it outside the browser, e.g. in your files. Restoring replaces all data on this device; the current state is kept as a local backup first.',
  'backupFile.export': 'Download backup',
  'backupFile.import': 'Restore backup …',
  'backupFile.exporting': 'Creating backup …',
  'backupFile.checking': 'Checking file …',
  'backupFile.restoring': 'Restoring …',
  'backupFile.exported': 'Backup created: {name} ({size}).',
  'backupFile.restored':
    'Backup restored. This device now counts as a new device; workspaces in Dropbox are brought up to date with the next sync.',
  'backupFile.preview.heading': 'Backup contents',
  'backupFile.preview.meta': 'Created on {date} with Seedly {app}.',
  'backupFile.preview.workspace': '{name}: {items} entries',
  'backupFile.preview.linked': '(in Dropbox)',
  'backupFile.preview.pending': '({count} changes not yet sent)',
  'backupFile.preview.warning':
    'Restoring replaces all data on this device. The current state is backed up locally first.',
  'backupFile.restore': 'Replace and restore',
  'backupFile.cancel': 'Cancel',
  'backupFile.error.not-seedly': 'This file is not a Seedly backup. Nothing was changed.',
  'backupFile.error.prototype':
    'This backup comes from the Seedly prototype and cannot be taken over. Nothing was changed.',
  'backupFile.error.unsupported-version':
    'This backup uses a format this version does not know. Nothing was changed.',
  'backupFile.error.newer-version':
    'This backup comes from a newer Seedly version. Please update Seedly. Nothing was changed.',
  'backupFile.error.truncated':
    'The file is incomplete and cannot be restored. Nothing was changed.',
  'backupFile.error.damaged':
    'The file is damaged or was modified and cannot be restored. Nothing was changed.',
  'backupFile.error.too-large': 'The file is too large. Nothing was changed.',
  'backupFile.error.other': 'That did not work: {detail}. Nothing was changed.',
  'backupFile.reminder.never':
    'Your data is only on this device and there is no backup yet. Download a backup regularly or put workspaces in Dropbox.',
  'backupFile.reminder.old':
    'Your data is only on this device. The last backup is from {date}. Download a backup regularly or put workspaces in Dropbox.',
  'backupFile.reminder.link': 'Go to backup',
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
