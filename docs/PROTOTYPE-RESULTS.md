# Phase 0 – Testergebnisse

Gemäß SEEDLY-PROTOTYPE.md. Ergebnis: offen / bestanden / fehlgeschlagen. Reale Geräte- und Kontotests werden vom Auftraggeber durchgeführt; keine Zugangsdaten in Nachweisen.

| ID | Datum | Umgebung (Browser/OS, Build-Commit, OAuth-Scope) | Ergebnis | Nachweis | Restproblem | Entscheidung |
|---|---|---|---|---|---|---|
| P01 | 2026-12-07 | Build `f4f64a5`; `https://samlbroesel.github.io/Seedly/`; PC Windows/Chrome, Android-Tablet/Chrome, Android-Smartphone/Chrome; kein OAuth | bestanden | Manuell durch Auftraggeber: Actions-Lauf grün, Startseite mit Logo/Favicon, Navigation + Reload auf `#/diagnose`, Deep-Link im neuen Tab, DE/EN und Hell/Dunkel bleiben nach Reload erhalten, auf allen drei Geräten. Automatisiert: 12 Playwright-Smoketests (Desktop/Mobil) in CI. | iOS nicht getestet (kein Gerät) | Hash-Routing und relative Asset-Pfade bestätigt |
| P02 | | | offen | | | |
| P03 | | | offen | | | |
| P04 | | | offen | | | |
| P05 | | | offen | | | |
| P06 | | | offen | | | |
| P07 | | | offen | | | |
| P08 | | | offen | | | |
| P09 | | | offen | | | |
| P10 | | | offen | | | |
| P11 | | | offen | | | |
| P12 | | | offen | | | |
| P13 | | | offen | | | |
| P14 | | | offen | | | |
| P15 | | | offen | | | |
| P16 | | | offen | | | |
