# Phase 0 – Freigabevorlage

Stand: 2026-12-08. **Freigegeben durch den Auftraggeber am 2026-12-08.** P16-Zeitspannen werden später auf den Geräten gemessen. Nachweise im Einzelnen: [PROTOTYPE-RESULTS.md](PROTOTYPE-RESULTS.md), Entscheidungen: [SEEDLY-DECISIONS.md](SEEDLY-DECISIONS.md).

## 1. Freigabekriterium (SEEDLY-PROTOTYPE)
„P01–P15 bestanden oder ausdrücklich akzeptierte Abweichung; P16 dokumentiert. Auftraggeber gibt Produktentwicklung ausdrücklich frei.“

| Test | Thema | Ergebnis |
|---|---|---|
| P01 | Gerüst, Pages, Routing, DE/EN, Light/Dark | bestanden |
| P02 | PWA, Offline-Start, Installation | bestanden |
| P03 | Lokale Daten, atomare Outbox, offline | bestanden |
| P04 | Migration mit Sicherung | bestanden |
| P05 | OAuth Google (`drive.file`) | bestanden |
| P06 | Drive-Scope und Freigaben | ein Konto bestanden; Freigabe mit `drive.file` **nicht tragfähig** → akzeptierte Abweichung (2026-12-07) |
| P07–P10 | Gerätesync, offline parallel, Wiederholung, Konflikte | bestanden (Dropbox) |
| P11 | Freigaben (Rollen) | **zurückgestellt** → akzeptierte Abweichung (2026-12-07) |
| P12 | Fotos, wiederaufnehmbarer Upload | bestanden |
| P13 | Snapshot, neues Gerät | bestanden |
| P14 | Sicherung und Wiederherstellung | bestanden |
| P15 | Fehler (Quota, 429/5xx, offline, ungültige Daten, mehrere Tabs) | bestanden |
| P16 | Grenzen auf Zielgeräten | dokumentiert als Erwartung (Matrix G1–G9); **Messung der Zeitspannen zurückgestellt** (Auftraggeber 2026-12-08), Korrektur nach späterem Test möglich |

## 2. Akzeptierte Abweichungen
- **Zusammenarbeit zurückgestellt:** Local Mode und Personal Cloud Mode (ein Konto, mehrere Geräte); keine geteilten Arbeitsbereiche, kein voller `drive`-Scope.
- **Dropbox statt Google Drive als erster Sync-Provider.** Drive bleibt über dieselbe Schnittstelle vorgesehen.
- **Kein iOS-Test** (kein Gerät); iOS-Grenzen nur aus Dokumentation.
- **P16-Zeitspannen nicht gemessen** (geschlossene App, Hintergrund, Tokenablauf nach Stunden, Speicherstatus): später, Prüfungen bleiben in der Matrix.
- **Wegwerf-Prototyp:** Übernommen werden Formate, Konfliktregeln, Testszenarien und Erkenntnisse, nicht der Code.

## 3. Was nach Phase 0 feststeht (Vorschlag zur Übernahme in 0.1)
- Architektur ohne Backend auf GitHub Pages trägt den Personal Cloud Mode.
- Operationsformat, Ablagestruktur, Konfliktregeln, Beitrittsregel und Sicherungsformat wie in SEEDLY-SYNC „Stand nach Phase 0“.
- Fotos: JPEG ≤ 2048 px, Ziel 1–2 MB, Limit 5 MB, inhaltsadressiert.
- Automatisierte Tests: Sync-Szenarien mit Fake-Provider, Vertragstests je Provider, E2E für Offline, Migration, Fotos, Sicherung.

## 4. Offene Entscheidungen für den Auftraggeber
Die Freigabe der Produktentwicklung setzt diese Entscheidungen nicht voraus; sie sind vor dem jeweiligen Inkrement zu treffen.

| # | Thema | Optionen / Vorschlag |
|---|---|---|
| E1 | Eigener Origin (R1) | **Entschieden 2026-12-08:** bleibt auf `samlbroesel.github.io` (alle Pages-Projekte unter Kontrolle des Auftraggebers); bei Wachstum zuerst eigene Domain, später eigener Host. |
| E2 | Abgleich beim App-Start | Vorschlag: Abgleich startet mit der App, nicht erst auf der Bestandsseite (Befund P16/G1). |
| E3 | Geteilte Arbeitsbereiche | Dropbox-Freigaben (App-Ordner prüfen), Postfach-Datei je Konto, Sync-Dienst. Eigener Spike nötig. |
| E4 | Kompaktierung des Operationslogs | Erst nach Nachweis sicherer Wiederanbindung lange offline befindlicher Geräte. |
| E5 | Verschlüsselung | Sicherungsdatei und Cloud-Ablage derzeit im Klartext. |
| E6 | Gleichzeitige Erstanlage | Sperrdatei oder bedingte Anlage, damit zwei neue Geräte keinen doppelten Arbeitsbereich anlegen. |
| E7 | Sicherung großer Datenmengen | Streamen statt ganz im Speicher. |
| E8 | Bibliotheken für 0.1 | **Entschieden 2026-12-08:** schlank wie im Prototyp, ohne Tailwind/shadcn und i18next. |
| E9 | Doku-Angleichung | „Google Drive als optionaler Cloud-Speicher“ provider-neutral formulieren (CLAUDE.md, ARCHITECTURE, SYNC). |

## 5. Freigabe
- [x] P16 dokumentiert (Erwartung; Messung der Zeitspannen später)
- [x] Abweichungen in Abschnitt 2 akzeptiert (Auftraggeber, 2026-12-08)
- [x] **Produktentwicklung freigegeben** – 2026-12-08, Auftraggeber: „Damit gebe ich die Entwicklung frei.“
