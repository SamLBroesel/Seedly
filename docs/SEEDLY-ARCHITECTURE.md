# Architektur
## Rahmen (bestätigt)
GitHub Pages einzige verfügbare Hosting-Umgebung; benutzereigener Cloud-Speicher optional pro Nutzer (zuerst Dropbox, Google Drive vorgesehen; Entscheidung 2026-12-07). Kein verpflichtender Server. Tech Stack nicht vom Nutzer vorgegeben. Frühere ASP.NET/PostgreSQL-Serverarchitektur ist verworfen.
## Baseline (angenommener Vorschlag, durch Phase 0 zu validieren)
TypeScript, React, Vite, Tailwind/shadcn, IndexedDB/Dexie, Workbox/Vite PWA, Dropbox API v2 mit PKCE (zuerst), Google Identity Services und Drive API v3 (später). Konva für Planer, React Flow für Regeln, React Grid Layout für Dashboard, ECharts, pdfmake, ExcelJS, i18next, Zod, Vitest, Playwright. Bibliotheken und Lizenzen vor Auswahl prüfen; keine unnötigen Abhängigkeiten installieren.
## Schichten
UI -> Anwendungsfälle -> Fachlogik -> lokale Repository-Schnittstellen -> IndexedDB. Sync Engine und Provider unabhängig von Fachlogik. Adapter für KI, Wetter, Kalender, Sensoren, Dateiimport. Statische versionierte Pflanzenbibliothek. Service Worker für App-Shell, Offline-Start und kontrollierte Updates. GitHub Actions baut und veröffentlicht statische Dateien; keine privaten Daten im Deployment. GitHub-Pages-Unterpfad und Routing testen.
## Betriebsarten
Local Mode ohne Konto; Personal Cloud Mode mit eigenem Cloud-Speicher (ein Konto, mehrere Geräte); Shared Workspace Mode zurückgestellt (P06: mit Drive `drive.file` nicht tragfähig; Verfahren/Provider später). Eine gemeinsame PWA genügt. Wechsel ohne Datenverlust; Cloud trennen ohne ungewollte Löschung. Browserdaten können gelöscht/evakuiert werden: persistente Speicherung anfragen, Backup anbieten, Quoten behandeln.
## Grenzen
Keine verlässlichen Hintergrundjobs, zeitgesteuerten Push-/E-Mail-Warnungen oder zentralen fachlichen Berechtigungen ohne Zusatzdienst. Keine serverseitigen Geheimnisse im Frontend. Externe APIs müssen Browserzugriff/CORS und Authentifizierung unterstützen. Öffentliche Community zunächst über GitHub denkbar. GitHub Actions nicht als privater Nutzer-Backend-Ersatz verwenden.
## Erweiterbarkeit
SyncProvider zuerst für Dropbox, dann Google Drive, Dateiimport/export, später OneDrive, WebDAV/Nextcloud oder Server. Kein Plugin-System in Phase 0. Fachlogik unabhängig vom Provider. Datenformate versionieren; Migrationen testen.
## Stand nach Phase 0 (2026-12-08, Ergebnis des Prototyps; Übernahme in 0.1 nach Freigabe)
- Tragfähig nachgewiesen: Local Mode und Personal Cloud Mode mit Dropbox (App-Ordner, PKCE ohne Secret, Refresh-Token) auf GitHub Pages ohne Backend; Offline-Start, atomare lokale Änderungen mit Outbox, Migration mit Sicherung, operationsbasierter Abgleich mit Konfliktliste, Fotos mit wiederaufnehmbarem Upload, Sicherung/Wiederherstellung als Datei (P01–P15, siehe PROTOTYPE-RESULTS.md).
- Nicht tragfähig: geteilte Arbeitsbereiche über Google Drive mit `drive.file` (P06); Shared Workspace Mode bleibt zurückgestellt.
- Bewährte Bausteine des Prototyps (Wegwerf-Code, Formate übernehmbar): React/TypeScript/Vite, Dexie, Zod, vite-plugin-pwa, Vitest mit Fake-Provider und fake-indexeddb, Playwright. Für den Prototyp nicht genutzt: Tailwind/shadcn, i18next und die übrigen Baseline-Bibliotheken. **Entschieden 2026-12-08 (E8):** 0.1 bleibt ebenso schlank; weitere Bibliotheken erst bei konkretem Bedarf und nach Lizenzprüfung.
- Grenzen der Plattform (P16, Matrix G1–G9): kein Abgleich bei geschlossener oder verborgener App, kein Hintergrundsync, Speicher ohne „dauerhaft“ löschbar, iOS ungetestet. Abgleich nur im sichtbaren Fenster, weil Android Hintergrundfenster einfriert.
- Vorschläge für 0.1 (nicht entschieden, außer wo vermerkt): Abgleich beim App-Start statt erst auf der Bestandsseite; Origin bleibt `samlbroesel.github.io` (entschieden 2026-12-08, bei Wachstum eigene Domain, später eigener Host); Sicherung streamen statt ganz im Speicher.
## Stand nach 0.2 (2026-12-08; Ergebnisse in RESULTS-0.2.md)

- Datenbank `seedly` Schema v5 (v2 Bibliothek, v3 Bestand, v4 Mindestbestand/Einkauf, v5 Fotos), jede Stufe mit Migration und vorheriger lokaler Sicherung. Neue Arten tragen sich in die Registrierung ein (Pflanze, Überschreibung, Kategorie, Lagerort, Charge, Bewegung, Keimtest, Mindestbestand, Einkaufseintrag, Foto); Bewegungen sind unveränderlich, Mindestbestände haben abgeleitete IDs (UUID v8), damit gleichzeitiges Anlegen eine Regel ergibt.
- Fachlogik als reine Funktionen (`src/inventory/stock.ts`, `supply.ts`, `search.ts`, `src/library/resolve.ts`), Seiten lesen live über `useRepositoryQuery`. Systembibliothek als versionierte Datei im Build.
- Fotos: Metadaten als Entität, Inhalte lokal in `blobs` (Schlüssel SHA-256), Übertragungszustand in `transfers` je Arbeitsbereich; Inhalte sind nicht Teil von Operationen und Snapshots.
- Leistung mit 500 Chargen/5 000 Bewegungen/200 Fotos gemessen (RESULTS-0.2.md); Messläufe auf Anforderung (`src/perf`, `e2e/performance.spec.ts`).
- Offen für später: Liste schrittweise zeichnen, Code-Splitting, Sicherung streamen, Kompaktierung, Aufräumen von Outbox und lokalen Sicherungen.

## Stand nach 0.1 (2026-12-08, Projekt `app/`; Ergebnisse in RESULTS-0.1.md)

- Stack wie entschieden (E8): React 19, TypeScript strict, Vite, Dexie, Zod, vite-plugin-pwa; Tests mit Vitest, fake-indexeddb, Playwright, axe. Eigenes Übersetzungsmodul statt i18next, kein Tailwind/shadcn.
- Schichten im Code: Seiten (`src/pages`) → Repository mit allgemeinem Schreibpfad `mutate` (`src/data/repository.ts`) → Dexie-Datenbank `seedly` (v1). Fachliche Entitätsarten werden in einer **Registrierung** (`src/data/entities.ts`: Schema, Tabelle, Konfliktfelder, unveränderlich, Löschmarkierung, Arbeitsbereichsfeld) beschrieben; Schreibpfad, Abgleich, Snapshot und Sicherung arbeiten allgemein darüber. Neue Fachmodule ab 0.2 tragen sich dort ein und bringen eine Schema-Version mit (Migration mit vorheriger lokaler Sicherung).
- Betriebsarten: Local Mode ohne Konto (erster Start legt einen Arbeitsbereich an) und Personal Cloud Mode mit Dropbox; jeder Arbeitsbereich wird einzeln verknüpft. Shared Workspace Mode und Google Drive nicht in 0.1.
- Abgleich startet mit der App (D4), läuft nur im sichtbaren Fenster, Auslöser: Start, online, sichtbar, alle 60 s, 2 s nach lokalen Änderungen.
- Sicherung unabhängig vom Abgleich: `.seedly`-Datei (Format 2) des ganzen Geräts; Wiederherstellen ersetzt alle Daten nach lokaler Sicherung, in einer Transaktion, als neues Gerät.
- Bereitstellung: GitHub Pages unter `/Seedly/` (D2), CI prüft und veröffentlicht nur `app/dist`; CSP ohne Fremdskripte, Verbindungen nur zur Dropbox-API; localStorage-Schlüssel mit Präfix `seedly.app.`.
- Offen für später: Kompaktierung, Anhänge (ab 0.2, D7), Sicherung streamen statt ganz im Speicher, automatisches Aufräumen alter lokaler Sicherungen, zweiter Provider.
