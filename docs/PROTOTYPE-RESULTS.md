# Phase 0 – Testergebnisse

Gemäß SEEDLY-PROTOTYPE.md. Ergebnis: offen / bestanden / fehlgeschlagen. Reale Geräte- und Kontotests werden vom Auftraggeber durchgeführt; keine Zugangsdaten in Nachweisen.

| ID | Datum | Umgebung (Browser/OS, Build-Commit, OAuth-Scope) | Ergebnis | Nachweis | Restproblem | Entscheidung |
|---|---|---|---|---|---|---|
| P01 | 2026-12-07 | Build `f4f64a5`; `https://samlbroesel.github.io/Seedly/`; PC Windows/Chrome, Android-Tablet/Chrome, Android-Smartphone/Chrome; kein OAuth | bestanden | Manuell durch Auftraggeber: Actions-Lauf grün, Startseite mit Logo/Favicon, Navigation + Reload auf `#/diagnose`, Deep-Link im neuen Tab, DE/EN und Hell/Dunkel bleiben nach Reload erhalten, auf allen drei Geräten. Automatisiert: 12 Playwright-Smoketests (Desktop/Mobil) in CI. | iOS nicht getestet (kein Gerät) | Hash-Routing und relative Asset-Pfade bestätigt |
| P02 | | | offen | | | |
| P03 | | | offen | | | |
| P04 | | | offen | | | |
| P05 | 2026-12-07 | Build `fb6a8fb`; Pages; PC Windows/Chrome | bestanden | Anmeldung mit `drive.file` ok (Token 60 min); simulierter Tokenablauf → HTTP 401 erkannt, Anmeldung als abgelaufen markiert; erneute Autorisierung danach ok; Abbruch des Anmeldefensters erkannt (`popup_closed`); Widerruf und erneute Zustimmung ok; Bundle-Prüfung ohne Secrets (CI) | Echter Ablauf nach 60 min und Häufigkeit der Neuanmeldung im Alltag → P16 | Google erfordert ca. stündlich eine erneute Autorisierung (kein Refresh-Token im Browser); Vergleich mit Dropbox (PKCE + Refresh-Token) folgt |
| P06 | 2026-12-07 | Build `fb6a8fb`; Pages; PC Windows/Chrome, zwei Google-Konten; Scope `drive.file` | fehlgeschlagen (Freigabe) / bestanden (ein Konto) | Konto A: Ordner anlegen, Datei schreiben, auflisten, lesen ok; Idempotenz: zweiter Upload mit gleicher ID → HTTP 409 `fileIdInUse`, genau 1 Datei. Konto B nach Picker-Auswahl des freigegebenen Ordners: Ordner-Metadaten HTTP 404, Dateien von A nicht sichtbar, eigene Datei in den Ordner schreiben möglich. | Protokoll Konto B noch nicht abgelegt; Variante „Dateien im Picker wählen“ nicht getestet | Zusammenarbeit zurückgestellt; Local/Personal Mode mit `drive.file`; kein voller `drive`-Scope (SEEDLY-DECISIONS 2026-12-07) |
| P07 | | | offen | | | |
| P08 | | | offen | | | |
| P09 | | | offen | | | |
| P10 | | | offen | | | |
| P11 | 2026-12-07 | – | zurückgestellt | – | Freigaben mit `drive.file` technisch nicht möglich (siehe P06) | Akzeptierte Abweichung: Zusammenarbeit später mit anderem Provider |
| P12 | | | offen | | | |
| P13 | | | offen | | | |
| P14 | | | offen | | | |
| P15 | | | offen | | | |
| P16 | | | offen | | | |
