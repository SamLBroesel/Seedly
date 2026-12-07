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
