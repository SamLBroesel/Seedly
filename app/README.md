# Seedly

Local-first Garten-PWA auf GitHub Pages (`https://samlbroesel.github.io/Seedly/`). Plan: `docs/SEEDLY-0.1-PLAN.md`, Entscheidungen: `docs/SEEDLY-DECISIONS.md`. Der Phase-0-Prototyp liegt als Referenz unter `../prototype` und ist nicht mehr online.

## Befehle

```sh
npm ci                # Abhängigkeiten
npm run dev           # Entwicklung: http://localhost:5173/Seedly/
npm run lint          # ESLint
npm run format:check  # Prettier
npm run typecheck     # TypeScript strict
npm test              # Unit-Tests (Vitest)
npm run build         # Build nach dist/ inkl. Geheimnis-Prüfung des Bundles
npm run test:e2e      # Playwright gegen den Build (vorher npm run build); lokal mit installiertem Chrome
```

Branding-Assets werden vor `dev`/`build` aus `../assets/branding` kopiert (`scripts/copy-branding.mjs`); die Kopien sind nicht versioniert.

## Konfiguration

- `SEEDLY_BASE`: Unterpfad, Standard `/Seedly/`; in CI aus dem Repository-Namen.
- `.env.local` nach Vorlage `.env.example` (ab Schritt 5). Werte sind öffentliche Kennungen, trotzdem nicht committen; in GitHub als **Repository-Variable** `VITE_DROPBOX_APP_KEY`.
- Namen getrennt vom Prototyp (D3): localStorage-Schlüssel mit Präfix `seedly.app.` (`src/storageKeys.ts`).

## Stand 0.1

| Schritt | Inhalt                                                                                                         | Status                                      |
| ------- | -------------------------------------------------------------------------------------------------------------- | ------------------------------------------- |
| 1       | Gerüst, Branding, Hash-Routing, DE/EN, Light/Dark, CSP, PWA, CI und Deployment                                 | Gerätetest bestanden (2026-12-08)           |
| 2       | App-Shell, Navigation (mobil unten), Einstellungen, Diagnose mit Geräteprotokoll, Barrierefreiheit (axe)       | Gerätetest bestanden (Radio-Befund behoben) |
| 3       | Lokale Datenbank `seedly` v1, atomarer Schreibpfad über Entitäts-Registrierung, Migrationsrahmen mit Sicherung | Gerätetest bestanden                        |
| 4       | Arbeitsbereiche anlegen, umbenennen, wechseln, lokal löschen (mit Sicherung); Prototyp-Reste entfernen         | Gerätetest bestanden (Kopfzeile korrigiert) |
| 5       | Abgleich mit Dropbox: Verknüpfung je Arbeitsbereich, Beitritt, Konflikte, Fehlersimulation unter Diagnose      | Gerätetest bestanden                        |
| 6       | Sicherung `.seedly` (Format 2): Prüfung, Vorschau, Wiederherstellen als neues Gerät; Hinweis auf Sicherung     | automatisiert grün                          |
| 7       | Abschluss: Ergebnisse in `docs/RESULTS-0.1.md`, Doku nachgeführt, Version 0.1.0                                | freigegeben (2026-12-08)                    |

## Stand 0.2 (Plan: `docs/SEEDLY-0.2-PLAN.md`)

| Schritt | Inhalt                                                                                              | Status                                        |
| ------- | --------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| 1       | Pflanzenbibliothek: Startliste (88), Überschreibung je Feld, eigene Arten/Sorten, Kategorien, Suche | automatisiert grün                            |
| 2       | Bestand, Lagerorte, Bewegungen, Keimtests                                                           | automatisiert grün (Gerätetest A entfällt)    |
| 3       | Fotos, Suche, Einkauf, Übersicht                                                                    | automatisiert grün                            |
| 4       | Abschluss: Leistungsmessung, `docs/RESULTS-0.2.md`, Version 0.2.0                                   | automatisiert grün, Gerätetest B mit Ende 0.3 |

## Stand 0.3 (Plan: `docs/SEEDLY-0.3-PLAN.md`)

| Schritt | Inhalt                                                                                                              | Status                                      |
| ------- | ------------------------------------------------------------------------------------------------------------------- | ------------------------------------------- |
| 1       | Gärten und Flächen (Schema v6), Navigation Übersicht · Garten · Bestand mit Reitern, Einstellungen in der Kopfzeile | automatisiert grün                          |
| 2       | Anbaugruppen und Ereignisse, Aussaat bucht Bestand (Schema v7)                                                      | automatisiert grün                          |
| 3       | Aufgaben, Kalender, Aussaatempfehlungen (Schema v8)                                                                 | automatisiert grün                          |
| 4       | Abschluss 0.3: Leistungsmessung, `docs/RESULTS-0.3.md`, Version 0.3.0; gemeinsamer Gerätetest (inkl. B aus 0.2)     | automatisiert grün, Gerätetest mit Ende 0.4 |

## Stand 0.4 (Plan: `docs/SEEDLY-0.4-PLAN.md`)

| Schritt | Inhalt                                                                                                | Status                               |
| ------- | ----------------------------------------------------------------------------------------------------- | ------------------------------------ |
| 1       | Ablaufwerte je Pflanze, eigene Regeln (Schema v9), Reiter „Regeln“ im Kalender                        | automatisiert grün                   |
| 2       | Anbauplanung mit Saatgutbedarf (Schema v10), Reiter „Planung“ im Garten                               | automatisiert grün                   |
| 3       | Einzelpflanzen (Schema v11), Seite einer Pflanze                                                      | automatisiert grün                   |
| 4       | Etiketten mit QR-Code, Seite `#/etiketten`, QR-Adresse `#/q/<ID>`                                     | automatisiert grün                   |
| 5       | Abschluss 0.4: Leistungsmessung, `docs/RESULTS-0.4.md`, Version 0.4.0; gemeinsamer Gerätetest 0.2–0.4 | automatisiert grün, Gerätetest offen |

## Stand 0.5 (Plan: `docs/SEEDLY-0.5-PLAN.md`)

| Schritt | Inhalt                                                                                   | Status                               |
| ------- | ---------------------------------------------------------------------------------------- | ------------------------------------ |
| 1       | Tagebuch mit Fotos (Schema v12), Reiter „Tagebuch“ im Garten, Zeitleiste mit Ereignissen | automatisiert grün                   |
| 2       | Ernte (Qualität, Verwendung, kg) und Messwerte                                           | automatisiert grün                   |
| 3       | Statistik mit Diagrammen und CSV                                                         | automatisiert grün                   |
| 4       | Saisonrückblick (druckbar)                                                               | automatisiert grün                   |
| 5       | Abschluss 0.5: Leistungsmessung, `docs/RESULTS-0.5.md`, Version 0.5.0; Gerätetest 0.5    | automatisiert grün, Gerätetest offen |
