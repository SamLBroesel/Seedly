# Seedly – Entwicklungsauftrag
Seedly ist eine local-first Garten-PWA. GitHub Pages ist die einzige vorausgesetzte Betriebsumgebung; benutzereigener Cloud-Speicher ist optional (zuerst Dropbox, Google Drive vorgesehen; Entscheidung 2026-12-07). Kein verpflichtendes Backend.

## Arbeitsweise
- Zuerst docs/SEEDLY-PROTOTYPE.md lesen und Phase 0 umsetzen. Keine Produktentwicklung vor dokumentierter Freigabe durch den Auftraggeber.
- Anforderungen und Vorschläge unterscheiden; offene Entscheidungen nicht stillschweigend treffen. Architekturentscheidungen und Testergebnisse in SEEDLY-DECISIONS.md nachführen.
- Kleine vertikale Inkremente mit Akzeptanzkriterien, Tests, Migrationen und Dokumentation. Keine echten Zugangsdaten committen. Keine destruktiven Migrationen ohne Sicherung.
- Offline, Barrierefreiheit, Deutsch/Englisch, Datenschutz und gemeinsame Arbeitsbereiche von Anfang an berücksichtigen.
- Branding-Assets wiederverwenden; tatsächliche Dateipfade prüfen. Keine neuen Markenfarben ohne Abstimmung.

## Tickets (GitHub-Issues)
- Ein Issue mit Label `claude` oder `@claude` (`.github/workflows/claude.yml`) ist der Auftrag, die Änderung auf einem eigenen Branch zu committen, zu pushen, selbst den Pull Request anzulegen und Auto-Merge einzuschalten.
- Vor dem Commit `npm --prefix app run typecheck`, `… lint`, `… format:check`, `… test` und `… build`. Nicht grün → nicht committen, sondern im Issue sagen, was fehlt.
- Nur Fertiges committen. Rückfragen, offene Entscheidungen und Vorschläge gehören als Kommentar ins Issue, nicht als Commit (ein Commit wird nach grüner CI automatisch veröffentlicht).
- `gh pr create --base main --title "<Titel des Issues>" --body "Closes #<Nummer> …"` (Text: was sich für den Nutzer ändert, was von Hand zu prüfen ist, am Ende „🤖 Generated with [Claude Code](https://claude.com/claude-code)“), danach `gh pr merge <Nummer> --auto --squash --delete-branch`. Gibt es für den Branch schon einen offenen Pull Request (`gh pr list --head <Branch>`), nur weitere Commits pushen.
- Niemals direkt auf `main` pushen und nie ohne `--auto` mergen. GitHub mergt erst, wenn die Prüfungen aus `.github/workflows/pages.yml` grün sind (inklusive E2E-Tests); der Merge veröffentlicht.
- Im Abschlusskommentar im Issue kurz sagen, was sich ändert, was von Hand zu prüfen ist, und den Link zum Pull Request nennen.
- Das Produkt liegt in `app/`. Befehle von der Repository-Wurzel aus mit `npm --prefix app run …` ausführen (typecheck, test, lint, format, build); nur diese sind im Workflow freigegeben.

## Dokumente
- [ SEEDLY-BRANDING ](docs/SEEDLY-BRANDING.md)
- [ SEEDLY-VISION ](docs/SEEDLY-VISION.md)
- [ SEEDLY-FEATURES ](docs/SEEDLY-FEATURES.md)
- [ SEEDLY-DOMAIN ](docs/SEEDLY-DOMAIN.md)
- [ SEEDLY-CALENDAR ](docs/SEEDLY-CALENDAR.md)
- [ SEEDLY-UI ](docs/SEEDLY-UI.md)
- [ SEEDLY-DESIGN ](docs/SEEDLY-DESIGN.md)
- [ SEEDLY-ARCHITECTURE ](docs/SEEDLY-ARCHITECTURE.md)
- [ SEEDLY-SYNC ](docs/SEEDLY-SYNC.md)
- [ SEEDLY-SECURITY ](docs/SEEDLY-SECURITY.md)
- [ SEEDLY-INTEGRATIONS ](docs/SEEDLY-INTEGRATIONS.md)
- [ SEEDLY-PROTOTYPE ](docs/SEEDLY-PROTOTYPE.md)
- [ SEEDLY-ROADMAP ](docs/SEEDLY-ROADMAP.md)
- [ SEEDLY-TESTING ](docs/SEEDLY-TESTING.md)
- [ SEEDLY-DECISIONS ](docs/SEEDLY-DECISIONS.md)
