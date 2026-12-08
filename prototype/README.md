# Seedly – Phase-0-Prototyp

Technischer Machbarkeitsnachweis gemäß `docs/SEEDLY-PROTOTYPE.md` und `docs/SEEDLY-PHASE0-PLAN.md`.
**Wegwerf-Prototyp** (Entscheidung 2026-12-07): In 0.1 werden Formate, Konfliktregeln, Testszenarien und Erkenntnisse übernommen, nicht zwingend dieser Code. Nur Testdaten verwenden. **Seit Version 0.1 nicht mehr online** (D2); das Produkt liegt unter `../app`.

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

- `SEEDLY_BASE`: Unterpfad, Standard `/Seedly/`. In CI aus dem Repository-Namen abgeleitet; bei Umzug auf ein anderes Konto/Repo anpassen.
- `.env.local` nach Vorlage `.env.example` (ab Schritt 1b). Die Werte sind öffentlich, aber beschränkt; trotzdem nicht committen. In GitHub als **Repository-Variablen** (nicht Secrets) hinterlegen: `VITE_GOOGLE_CLIENT_ID`, `VITE_GOOGLE_PICKER_API_KEY`, `VITE_GOOGLE_APP_ID`, `VITE_DROPBOX_APP_KEY`.

## Stand

| Schritt | Inhalt                                                                                       | Status                                                       |
| ------- | -------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| 1       | Gerüst, Branding, Hash-Routing, DE/EN, Light/Dark, CSP, CI, Pages-Deployment (P01)           | P01 bestanden (2026-12-07)                                   |
| 1b      | OAuth + Drive-Spike (P05/P06), Testseite `#/drive-test`                                      | P05 bestanden; P06: Freigaben mit drive.file nicht tragfähig |
| 1c      | Dropbox-Spike (PKCE, Refresh-Token, Konflikte, Revision, Cursor), Testseite `#/dropbox-test` | bestanden (2026-12-07)                                       |
| 2       | PWA: Offline-Start (Precache), Update-Hinweis, Speicherstatus (P02)                          | P02 bestanden (2026-12-07)                                   |
| 3       | Lokale DB (Dexie) mit atomarer Outbox, Bestandsseite `#/bestand` (P03)                       | P03 bestanden (2026-12-07)                                   |
| 4       | Schema v2 (Bewegung mit Richtung), Sicherung vor Migration, Fehlerpfade (P04)                | P04 bestanden (2026-12-07)                                   |
| 5       | Sync-Engine mit Fake-Provider (P07–P10, P13, P15 automatisiert), Konfliktliste               | automatisiert grün; real siehe Schritt 7                     |
| 7       | DropboxProvider, Sync-Karte auf `#/bestand`, Beitritt, Fehler-Simulation (P07–P10, P13, P15) | P07–P10, P13, P15 bestanden (2026-12-07)                     |
| 8       | Fotos je Charge, wiederaufnehmbarer Upload, Hash-Prüfung (P12)                               | P12 bestanden (2026-12-07)                                   |
| 9       | Sicherung `.seedly` mit Fotos, Prüfung, Vorschau, Wiederherstellung als neues Gerät (P14)    | P14 bestanden (2026-12-08)                                   |
| 10      | Geräteprotokoll auf `#/diagnose`, Grenzen-Matrix, Freigabevorlage (P16)                      | P16 dokumentiert; Zeitspannen später                         |
