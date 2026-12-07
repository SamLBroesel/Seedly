# Phase 0 – Testergebnisse

Gemäß SEEDLY-PROTOTYPE.md. Ergebnis: offen / bestanden / fehlgeschlagen. Reale Geräte- und Kontotests werden vom Auftraggeber durchgeführt; keine Zugangsdaten in Nachweisen.

| ID | Datum | Umgebung (Browser/OS, Build-Commit, OAuth-Scope) | Ergebnis | Nachweis | Restproblem | Entscheidung |
|---|---|---|---|---|---|---|
| P01 | 2026-12-07 | Build `f4f64a5`; `https://samlbroesel.github.io/Seedly/`; PC Windows/Chrome, Android-Tablet/Chrome, Android-Smartphone/Chrome; kein OAuth | bestanden | Manuell durch Auftraggeber: Actions-Lauf grün, Startseite mit Logo/Favicon, Navigation + Reload auf `#/diagnose`, Deep-Link im neuen Tab, DE/EN und Hell/Dunkel bleiben nach Reload erhalten, auf allen drei Geräten. Automatisiert: 12 Playwright-Smoketests (Desktop/Mobil) in CI. | iOS nicht getestet (kein Gerät) | Hash-Routing und relative Asset-Pfade bestätigt |
| P02 | 2026-12-07 | Build `8d09fbc`; Pages; PC Windows/Chrome, Android-Tablet/Chrome, Android-Smartphone/Chrome | bestanden | Manuell durch Auftraggeber: Installation auf allen drei Geräten, Start der installierten App im Standalone-Modus, Neustart ohne Netz funktioniert. Automatisiert: Playwright-Test Offline-Neustart (Desktop/Mobil) in CI. | Werte „Dauerhafter Speicher“ je Gerät nicht einzeln protokolliert → P16; iOS nicht getestet | Precache der App-Shell, Update nur nach Bestätigung |
| P03 | 2026-12-07 | Build `9264c9f`; Pages; Android-Geräte/Chrome (Auftraggeber) | bestanden | Manuell durch Auftraggeber: Anlegen, Buchen, Aufgabe erledigen, Notiz, Umbenennen, Löschen, auch offline; Daten nach Neustart vorhanden. Automatisiert: Atomaritätstest mit erzwungenem Fehler (keine Fachdaten, keine Outbox, kein Zählersprung), Neustart-Test, E2E offline (Desktop/Mobil). | Android-Zifferntastatur erlaubt kein Minuszeichen → Entnahme nicht eingebbar; behoben in Schritt 4 (Art der Buchung bestimmt die Richtung, Menge ohne Vorzeichen) | Outbox atomar mit Fachdaten bestätigt |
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

## Zusätzlicher Spike: Dropbox als Provider (nicht Teil von P01–P16)

| Prüfung | Datum | Umgebung | Ergebnis | Nachweis |
|---|---|---|---|---|
| Anmeldung PKCE ohne Secret, Refresh-Token | 2026-12-07 | Build `ac37b89`/`38740a3`; Pages; PC Windows/Chrome, Android-Smartphone/Chrome; ein Dropbox-Konto; App-Ordner-Zugriff | bestanden | Access-Token 240 min; Verbindung bleibt nach Neuladen ohne Anmeldung erhalten |
| Automatische Token-Erneuerung | 2026-12-07 | wie oben | bestanden | Simulierter Ablauf → HTTP 401 → Erneuerung ohne Nutzeraktion → Aufruf erfolgreich wiederholt |
| Konflikt beim Anlegen (`add`, ohne Umbenennen) | 2026-12-07 | wie oben | bestanden | Zweiter Upload auf denselben Pfad stets `409 path/conflict`, auch bei identischem Inhalt; genau 1 Datei |
| Bedingtes Überschreiben mit Revision (`update`) | 2026-12-07 | wie oben | bestanden | Aktuelle Revision akzeptiert, veraltete Revision `409 path/conflict` |
| Auflisten, Lesen | 2026-12-07 | wie oben | bestanden | 3/3 Dateien gelesen |
| Änderungscursor über zwei Geräte | 2026-12-07 | PC + Smartphone, fester Ordner `/Seedly-Test` | bestanden | Schreiben auf beiden Geräten; „Änderungen seit Cursor“ liefert genau die neuen Dateien |
| Trennen/Widerruf | 2026-12-07 | Pages; PC Windows/Chrome | bestanden | Token widerrufen und lokal gelöscht; App in Dropbox unter „Verbundene Apps“ entfernt |

Folgerungen für das Sync-Design: Wiederholter Upload eines Operationspakets unter deterministischem Pfad ist sicher; ein 409 wird über `content_hash` als „bereits hochgeladen“ erkannt. Snapshots/Zustandsdateien können mit Revision bedingt aktualisiert werden. Neue Pakete werden über den Cursor statt durch vollständiges Auflisten gefunden.
