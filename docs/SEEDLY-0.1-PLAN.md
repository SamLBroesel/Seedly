# Version 0.1 – Umsetzungsplan (Entwurf)

Status: **Freigegeben (D1, D2, D4, D5 entschieden 2026-12-08; D3, D6, D7 als Vorschlag umgesetzt).** Erstellt 2026-12-08 nach Freigabe der Produktentwicklung. Mit **[E]** markierte Punkte brauchen eine Entscheidung des Auftraggebers. Grundlage: ROADMAP (0.1 = App-Shell, Branding, Sprache, lokale Arbeitsbereiche, DB, Sync-Basis, Backup), Ergebnisse und Entscheidungen aus Phase 0 (DECISIONS, PROTOTYPE-RESULTS, SYNC „Stand nach Phase 0“).

## 1. Ziel und Abgrenzung

**Ziel:** Ein installierbares Fundament, auf dem ab 0.2 die Fachmodule entstehen: Seedly startet offline, verwaltet lokale Arbeitsbereiche ohne Konto, gleicht sie optional über Dropbox zwischen Geräten ab und lässt sich vollständig sichern und wiederherstellen. Qualität von Anfang an: DE/EN, Light/Dark, Tastatur, Kontrast, Datenschutz.

**Nicht in 0.1:** Fachmodule (Pflanzenbibliothek, Pflanzmaterial, Lagerorte, Garten, Kalender usw. ab 0.2), geteilte Arbeitsbereiche, Google Drive als Provider, Kompaktierung, Verschlüsselung, Dashboard-Editor.

**Gesetzt (entschieden):** GitHub Pages unter `samlbroesel.github.io` (E1), schlanker Stack wie im Prototyp (E8), Dropbox als erster Provider, Konfliktregeln und Beitrittsregel aus Phase 0, Sicherung als `.seedly`-Datei, Wiederherstellung als neues Gerät, Fotos ≤ 2048 px / Ziel 1–2 MB / Limit 5 MB.

## 2. Entscheidungen vor dem Start

| #      | Frage                                | Optionen                                                                                                                                                                                                            | Vorschlag                                                                                                                                                                                                                                                                                                                     |
| ------ | ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **D1** | Codebasis **[E]**                    | (a) Neues Projekt `app/`, bewährte Module aus dem Prototyp **geprüft übernehmen** (HLC, IDs, Sync-Engine, Dropbox-Client, Sicherungsformat) mit ihren Tests; (b) alles neu schreiben; (c) Prototyp weiterentwickeln | (a): Die Module sind getestet und auf Geräten bestanden; „Wegwerf“ heißt, dass nichts ungeprüft übernommen wird. Prototyp-UI und Spikes (Drive, Dropbox-Test) werden nicht übernommen.                                                                                                                                        |
| **D2** | Bereitstellung **[E]**               | (a) Produkt ersetzt den Prototyp unter `/Seedly/`, Prototyp bleibt im Repository, nicht mehr online; (b) beide online, Prototyp unter `/Seedly/prototype/`                                                          | (a): Pages liefert ein Artefakt je Repo; beide teilen Origin, Service-Worker-Bereich und Speicherschlüssel (`seedly.*`), das führt zu Kollisionen. Umschalten erst, wenn Schritt 1 grün ist.                                                                                                                                  |
| **D3** | Daten aus dem Prototyp               | (a) nicht übernehmen (nur Testdaten); (b) Import der Prototyp-Sicherung                                                                                                                                             | (a). Produkt nutzt eigene Namen: Datenbank `seedly`, Schlüssel `seedly.app.*`, Dropbox-Wurzel `/Seedly-App` (gleiche Dropbox-App, Prototyp-Ordner bleibt unberührt und kann manuell gelöscht werden). Beim ersten Start räumt das Produkt Prototyp-Reste im Browser nicht stillschweigend weg, sondern bietet das Löschen an. |
| **D4** | Abgleich beim App-Start (E2) **[E]** | (a) Abgleich startet mit der App, unabhängig von der Seite; (b) wie Prototyp nur auf einer Seite                                                                                                                    | (a), Befund P16/G1.                                                                                                                                                                                                                                                                                                           |
| **D5** | Fachinhalt in 0.1 **[E]**            | (a) Nur Fundament; erste Fachdaten ab 0.2 (Pflanzmaterial); (b) einfache Chargen/Bewegungen aus dem Prototyp schon in 0.1                                                                                           | (a), wie Roadmap. Sync und Sicherung werden in 0.1 mit Arbeitsbereichen, Einstellungen und Konfliktliste real geprüft; automatisierte Tests nutzen eine Test-Entität. Schritt 1 von 0.2 folgt direkt.                                                                                                                         |
| D6     | Navigation                           | Nur vorhandene Bereiche anzeigen, keine Platzhalter für Module späterer Versionen                                                                                                                                   | Vorschlag; entspricht „Nicht unterstützte Funktionen sichtbar kennzeichnen statt Erfolg vortäuschen“.                                                                                                                                                                                                                         |
| D7     | Anhänge                              | Anhang-Infrastruktur (Blob-Speicher, wiederaufnehmbarer Upload) erst mit dem ersten Modul, das Fotos braucht (0.2)                                                                                                  | Vorschlag; in 0.1 gibt es nichts, woran ein Foto hängt. Das Sicherungsformat sieht Anhänge bereits vor.                                                                                                                                                                                                                       |

## 3. Schritte

Jeder Schritt: Akzeptanzkriterien vorab, Unit-/Integrationstests, E2E wo Browserverhalten zählt, Doku in DECISIONS, Commit. Gerätetests nur, wo angegeben; der Auftraggeber führt sie durch.

### Schritt 1 – Projektgerüst `app/`

- Vite, React, TypeScript strict (Einstellungen wie Prototyp), ESLint, Prettier, Vitest, Playwright; CI baut und testet `app/` (und weiter `prototype/`), Pages liefert nach D2 das Produkt.
- Branding-Assets aus `assets/branding` (Pfade prüfen), `theme.css`, Light/Dark, Hash-Routing, DE/EN-Modul, CSP per Meta-Tag, Bundle-Prüfung auf Geheimnisse, PWA mit Update-Hinweis.
- **Akzeptanz:** Build unter `/Seedly/`, Reload und Deep-Link, Offline-Start nach erstem Laden, Sprache/Darstellung bleiben erhalten, keine Konsolenfehler, CI grün. Gerätetest: Installation auf Handy/Tablet/PC ersetzt die Prototyp-Installation sauber (Hinweis zum Neuinstallieren falls nötig).

- **Umsetzung (2026-12-08):** `app/` angelegt, CI veröffentlicht das Produkt; Details in DECISIONS.

### Schritt 2 – App-Shell, Einstellungen, Diagnose

- Kopfzeile mit Arbeitsbereichswechsel, Navigation (Desktop seitlich, mobil unten) nur mit vorhandenen Bereichen, Startseite „Übersicht“ mit Sync- und Speicherstatus.
- Einstellungen: Sprache, Darstellung, dauerhafter Speicher, Dropbox verbinden/trennen. Diagnose inkl. Geräteprotokoll (aus Schritt 10 Phase 0).
- **Akzeptanz:** Tastaturbedienung aller Elemente, sichtbarer Fokus, Skip-Link, Kontrast AA in beiden Themes, Touch-Ziele ≥ 44 px, reduzierte Bewegung respektiert; automatisierte Barrierefreiheitsprüfung der Seiten (Vorschlag: axe-core als Dev-Abhängigkeit, Lizenz MPL-2.0, nur in Tests **[E]**).

- **Umsetzung (2026-12-08):** Navigation, Einstellungen, Diagnose mit Geräteprotokoll, axe-Prüfung (Entscheidung: nur Testabhängigkeit). Details in DECISIONS.

### Schritt 3 – Lokale Datenbank und Schreibpfad

- Dexie-Datenbank `seedly` v1: `workspaces`, `settings` (arbeitsbereichsbezogen), `outbox`, `versions` (Feldversionen), `appliedOps`, `syncState`, `conflicts`, `quarantine`, `meta`; Gerät mit `deviceId`, HLC, Sequenzen je Arbeitsbereich.
- Allgemeiner Schreibpfad: jede Änderung = Fachdaten + Operation(en) + Feldversionen in **einer** Transaktion, Zod-Prüfung vor dem Schreiben, Löschmarkierungen.
- Migrationsrahmen: Sicherung vor jeder Versionsänderung, Abbruch rollt zurück, neuere Datenbank wird nicht geöffnet, andere Tabs werden zum Neuladen aufgefordert.
- **Akzeptanz:** Atomaritätstest mit erzwungenem Fehler, Neustart-Test, Migrationstest mit einer künstlichen v2 (Erfolg, Abbruch, Sicherungsfehler).

- **Umsetzung (2026-12-08):** Datenbank `seedly` v1, Registrierung der Entitätsarten, allgemeiner atomarer Schreibpfad, Migrationsrahmen mit Versionsliste; Details in DECISIONS.

### Schritt 4 – Arbeitsbereiche (Local Mode)

- Erster Start ohne Konto: Arbeitsbereich mit vorgeschlagenem Namen anlegen; mehrere Arbeitsbereiche anlegen, umbenennen, wechseln, löschen (vorher lokale Sicherung, verknüpfte nicht ohne Trennen).
- Hinweis auf Prototyp-Reste im Browser mit Angebot zum Löschen (D3).
- **Akzeptanz:** alles offline, nach Neuladen erhalten, Löschen nur mit Bestätigung und Sicherung; E2E.

- **Umsetzung (2026-12-08):** Arbeitsbereiche verwalten, Prototyp-Reste entfernen; Details und Vorschläge in DECISIONS.

### Schritt 5 – Sync-Basis mit Dropbox

- Provider-Schnittstelle, Fake-Provider, Vertragstests, Dropbox-Provider (PKCE, Refresh-Token, App-Ordner, Wurzel nach D3), Engine mit Paketen, Snapshot, Cursor, Quarantäne, Backoff, Web-Lock, Abgleich nur im sichtbaren Fenster, Start nach D4.
- Beitritt „Erstes Gerät legt an“, Auswahl bei mehreren Cloud-Arbeitsbereichen, Konfliktliste mit Quittieren, verständliche Fehler (Anmeldung, Speicher voll, Ordner gelöscht).
- Szenario-Tests aus Phase 0 (P07–P10, P13, P15) auf die Test-Entität übertragen. Fehler-Simulation nur in Entwicklungs-/Testbuilds **[E]** (im Prototyp war sie für Tester sichtbar).
- **Akzeptanz:** alle Szenario-Tests grün; Gerätetest: zwei Geräte, Arbeitsbereich anlegen/umbenennen offline und online, Beitritt eines dritten Geräts, Tokenerneuerung ohne Anmeldung.

- **Umsetzung (2026-12-08):** Provider-Schnittstelle, Fake- und Dropbox-Provider (Wurzel `/Seedly-App`), Engine, Beitrittsregel, Seite „Abgleich“, Konfliktliste, Fehlersimulation unter Diagnose (Abweichung von **[E]**: Entscheidung Auftraggeber). Jeder Arbeitsbereich wird einzeln verknüpft (Entscheidung Auftraggeber). Details in DECISIONS.

### Schritt 6 – Sicherung und Wiederherstellung

- `.seedly` für das Produkt (Format aus Phase 0, `format: seedly-backup`, eigene Formatversion), ganzes Gerät, Prüfung, Vorschau, lokale Sicherung vor dem Ersetzen, atomares Ersetzen, neues Gerät; Hinweis auf regelmäßige Sicherung, solange keine Cloud verbunden ist.
- **Akzeptanz:** Rundlauf-, Manipulations- und Rollback-Tests, E2E Export → Datenbank löschen → Import; Gerätetest Rundlauf.

- **Umsetzung (2026-12-08):** Formatversion 2, Prüfung mit Vorschau, lokale Sicherung, Ersetzen in einer Transaktion, Wiederherstellen als neues Gerät, Hinweis auf der Übersicht. Vorschläge zur Bestätigung (Ablehnung von Prototyp-Sicherungen, 7-Tage-Hinweis) in DECISIONS.

### Schritt 7 – Abschluss 0.1

- Gerätetests gesammelt, Ergebnisse in `RESULTS-0.1.md`, offene P16-Zeitspannen bei Gelegenheit nachholen, DECISIONS/ARCHITECTURE/SYNC nachführen, Versionsnummer 0.1.0, Freigabe durch den Auftraggeber.

- **Umsetzung (2026-12-08):** Ergebnisse in [RESULTS-0.1.md](RESULTS-0.1.md); ARCHITECTURE, SYNC und SECURITY um „Stand nach 0.1“ ergänzt; Version `0.1.0`. Offen: Gerätetest Schritt 6, Bestätigung der Vorschläge, Freigabe durch den Auftraggeber.

## 4. Risiken

| #   | Risiko                                                                                     | Gegenmaßnahme                                                                                      |
| --- | ------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------- |
| U1  | Kollision mit Prototyp auf demselben Origin (Speicherschlüssel, Service Worker, Datenbank) | Eigene Namen (D3), Prototyp nicht mehr online (D2), Test mit vorhandenen Prototyp-Daten im Browser |
| U2  | Übernommene Module tragen Prototyp-Annahmen mit (z. B. feste Entitätsarten)                | Review je Modul beim Übernehmen, Entitätsarten über Registrierung statt fester Liste               |
| U3  | 0.1 ohne Fachinhalt ist für den Alltag noch nicht nützlich                                 | Bewusst (D5); 0.2 startet direkt danach                                                            |
| U4  | Installierte Prototyp-App auf den Geräten                                                  | Update-Hinweis; ggf. Neuinstallation, im Gerätetest Schritt 1 geprüft                              |
