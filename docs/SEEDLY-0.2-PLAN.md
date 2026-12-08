# Version 0.2 – Umsetzungsplan (Entwurf)

Status: **Freigegeben (B1–B4 entschieden 2026-12-08, jeweils wie vorgeschlagen; B5–B9 als Vorschlag umgesetzt).** Erstellt 2026-12-08 nach Freigabe von 0.1. Grundlage: ROADMAP (0.2 = nutzbare Pflanzenbibliothek, Materialbestand, Lagerorte, Bewegungen, Keimtests, Suche, Einkauf), FEATURES F01/F02, DOMAIN, UI, Ergebnisse 0.1. Mit **[E]** markierte Punkte brauchen eine Entscheidung des Auftraggebers; alles andere ist Vorschlag.

**Arbeitsweise (Wunsch Auftraggeber):** größere Abschnitte, Gerätetests nur an zwei Meilensteinen. Innerhalb eines Schritts weiterhin kleine Commits mit Tests, Migration und Doku; CI muss bei jedem Commit grün sein.

## 1. Ziel und Abgrenzung

**Ziel:** Seedly wird im Alltag nützlich: Pflanzen nachschlagen, eigene Sorten anlegen, das vorhandene Saatgut und Pflanzmaterial mit Lagerort, Menge und Haltbarkeit erfassen, Entnahmen und Zugänge buchen, Keimtests festhalten, wissen, was nachzukaufen ist – offline, auf mehreren Geräten abgeglichen, gesichert.

**Nicht in 0.2:** Gärten/Beete, Anbau, Aussaat-Ereignisse und automatische Buchungen daraus (0.3), Kalender und Aufgaben (0.3), Barcode und KI-Erkennung (0.8), Community-Veröffentlichung (0.9), Dashboard-Editor, QR-Etiketten, Umrechnung zwischen Einheiten.

**Gesetzt:** Stack wie 0.1 (E8), Entitäts-Registrierung, Konfliktregeln aus Phase 0 (spätere HLC je Feld gewinnt, sichtbare Felder erzeugen Konflikteintrag, Löschen gewinnt, Bewegungen unveränderlich und additiv), Sicherung `.seedly`, Dropbox je Arbeitsbereich. Ab 0.2 sind die Daten echt: jede Schemaänderung mit Migration und vorheriger lokaler Sicherung.

## 2. Entscheidungen

| #      | Frage                                    | Optionen                                                                                                                                                                                                                                                                                                              | Vorschlag                                                                                                             |
| ------ | ---------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| **B1** | Mitgelieferte Pflanzenbibliothek **[E]** | (a) Kleine kuratierte Startbibliothek (ca. 80–120 verbreitete Gemüse, Kräuter, Blumen), Inhalte selbst zusammengestellt, eigene Lizenz, als versionierte Datei im Build; (b) Import aus offenen Quellen (z. B. Wikidata, CC0) mit großem Umfang, Anbaudaten fehlen dort meist; (c) zunächst leer, nur eigene Pflanzen | (a): sofort nutzbar, Quelle und Qualität kontrolliert; (b) später ergänzend, wenn Lizenz und Abdeckung geprüft sind   |
| **B2** | Fotos in 0.2 (D7) **[E]**                | (a) Fotos an Chargen (Tüte vorn/hinten) mit Verkleinerung, Abgleich und Sicherung, wie im Prototyp nachgewiesen; (b) Fotos erst mit Tagebuch (0.5)                                                                                                                                                                    | (a): Tütenfotos ersetzen viel Tipparbeit; Technik ist aus Phase 0 erprobt (P12)                                       |
| **B3** | Mengenarten **[E]**                      | Je Charge eine Einheit: Stück, Gramm, Tüte/Packung, Portion; zusätzlich „ca.“ (Schätzung) und „Menge unbekannt“; (b) zusätzlich qualitativ „wenig/mittel/viel“                                                                                                                                                        | Stück, Gramm, Tüte, Portion, „ca.“, „unbekannt“; qualitativ nur, wenn gewünscht. Keine Umrechnung zwischen Einheiten  |
| **B4** | Navigation **[E]**                       | (a) Hauptpunkte Übersicht, Pflanzen, Bestand, Einstellungen; Lagerorte, Keimtests, Einkauf innerhalb von Bestand; (b) Einkauf als eigener Hauptpunkt                                                                                                                                                                  | (a): mobil höchstens vier Punkte unten                                                                                |
| B5     | Felder der Bibliothek in 0.2             | Namen DE/EN, Synonyme, botanischer Name, Familie, Kategorien (mehrfach), Lebensdauer (ein-, zwei-, mehrjährig), Aussaat drinnen/draußen (Monate), Keimtemperatur und -dauer, Saattiefe, Abstände, Licht, Winterhärte, Haltbarkeit des Saatguts (Jahre), Notiz                                                         | Rest aus F01 (Boden, pH, Nährstoffe, Mischkultur, Krankheiten, Giftigkeit …) später ergänzbar, Schema ist erweiterbar |
| B6     | Eigene Daten zur Bibliothek              | Systemdaten bleiben unverändert; eigene **Überschreibungen je Feld** mit „Zurücksetzen“; eigene Arten und Sorten im Arbeitsbereich; Sorte erbt von der Art                                                                                                                                                            | Wie F01 und DOMAIN                                                                                                    |
| B7     | Suche                                    | Eine Suche über Pflanzen, Chargen, Lagerorte; Namen, Synonyme, botanische Namen, ohne Groß-/Kleinschreibung und Akzente; ohne Bibliothek (eigener Index im Speicher)                                                                                                                                                  | Vorschlag                                                                                                             |
| B8     | Einkauf                                  | Mindestbestand je Charge oder Sorte; Unterschreitung erscheint auf der Übersicht und als Vorschlag in der Einkaufsliste; Einkaufsliste mit eigenen Einträgen, abhaken, „gekauft“ legt auf Wunsch eine Charge an                                                                                                       | Vorschlag                                                                                                             |
| B9     | Haltbarkeit                              | Ablaufjahr aus Packungsangabe oder Erntejahr + Haltbarkeit der Art; Hinweis „bald ablaufend“ auf der Übersicht                                                                                                                                                                                                        | Vorschlag; Keimtest-Ergebnis wird daneben angezeigt, ersetzt die Angabe nicht                                         |

## 3. Schritte

### Schritt 1 – Pflanzenbibliothek

- Schema v2 (Migration mit Sicherung): eigene Arten und Sorten, Überschreibungen je Feld, Kategorien; Registrierung mit Konfliktregeln (Felder je HLC, Löschen gewinnt, Sorte ohne Art bleibt sichtbar).
- Systembibliothek als versionierte Datei im Build (B1), Laden ohne Netz, Updates der Bibliothek ohne Verlust eigener Überschreibungen; historische Bezüge bleiben auch, wenn ein Systemeintrag später fehlt.
- Seiten „Pflanzen“: Liste mit Kategorien und Suche, Detail mit Herkunft je Feld (System/eigen), bearbeiten, zurücksetzen, eigene Art/Sorte anlegen, löschen mit Rückfrage.
- **Akzeptanz:** Unit-Tests für Vererbung, Überschreiben, Zurücksetzen, Bibliotheks-Update, Konflikte über zwei Geräte; E2E offline anlegen/bearbeiten/suchen; axe; Sicherung enthält die neuen Daten.

- **Umsetzung (2026-12-08):** Schema v2, Startbibliothek mit 88 Einträgen, Überschreibung je Feld, eigene Arten/Sorten mit Vererbung, eigene Kategorien, Suche, Seiten „Pflanzen“ und Pflanzendetail. Details in DECISIONS.

### Schritt 2 – Bestand, Lagerorte, Bewegungen, Keimtests

- Lagerorte als Baum (ohne Zyklen, auch nicht durch Abgleich), Chargen mit Pflanzbezug, Materialtyp, Menge/Einheit/Genauigkeit (B3), Herkunft, Kauf-/Erntejahr, Haltbarkeit, F1/Bio, Preis, Notiz.
- Bewegungen: Zugang, Entnahme, Korrektur, Umlagerung; Bestand nur aus Bewegungen berechnet; negativer Bestand sichtbar statt verloren; Korrektur per Gegenbuchung.
- Keimtests mit Anzahl getestet/gekeimt, Datum, Bedingungen; Keimquote mit Stichprobe, getrennt von Herstellerangaben.
- **Akzeptanz:** Unit-Tests der Invarianten (DOMAIN), Szenarien über zwei Geräte (gleichzeitige Entnahmen, Umlagern vs. Löschen eines Lagerorts, Zyklen), Migration, E2E.
- **Gerätetest A (Meilenstein):** Bibliothek und Bestand auf zwei Geräten mit Dropbox, offline erfassen und buchen, Abgleich, Sicherung.

- **Umsetzung (2026-12-08):** Schema v3, Lagerorte als Baum, Chargen mit Pflanzbezug oder eigener Bezeichnung, unveränderliche Bewegungen mit Storno per Gegenbuchung, Keimtests; Seiten „Bestand“, Charge, „Lagerorte“. Details in DECISIONS. **Gerätetest A entfällt** (Entscheidung Auftraggeber 2026-12-08); Prüfung im Gerätetest B.

### Schritt 3 – Fotos, Suche, Einkauf, Übersicht

- Fotos an Chargen (falls B2 a): Verkleinerung, Speicher, Abgleich als Anhang (wiederaufnehmbarer Upload aus Phase 0), Sicherung mit Fotos (Formatversion 3 mit Übernahme von Format 2).
- Globale Suche (B7), Mindestbestand und Einkaufsliste (B8), Haltbarkeitshinweise (B9), Übersicht mit „Nachkaufen“, „bald ablaufend“, zuletzt gebucht.
- **Akzeptanz:** Tests für Upload-Abbruch und Wiederaufnahme, Integrität (Hash), Sicherung mit Fotos im Rundlauf, Suche mit Umlauten/Synonymen, E2E.

- **Umsetzung 3a (2026-12-08):** Haltbarkeit, Mindestbestand je Charge oder Pflanze, Einkaufsliste, Übersicht „Bestand im Blick“ (Schema v4). Details in DECISIONS.
- **Umsetzung 3b (2026-12-08):** Globale Suche `#/suche` über Pflanzen, Chargen und Lagerorte, Lupe in der Kopfzeile.
- **Umsetzung 3c (2026-12-08):** Fotos an Chargen mit Verkleinerung, wiederaufnehmbarem Upload, geprüftem Download; Sicherung Formatversion 3 (Schema v5). Schritt 3 damit vollständig.

### Schritt 4 – Abschluss 0.2

- Leistung mit realistischen Datenmengen (z. B. 500 Chargen, 5 000 Bewegungen, 200 Fotos) messen und dokumentieren; `RESULTS-0.2.md`; Doku nachführen; Version 0.2.0.
- **Gerätetest B (Meilenstein):** gesamter Ablauf inklusive Fotos und Wiederherstellen; danach Freigabe.

- **Umsetzung (2026-12-08):** Leistungsmessung mit dem Datenbestand des Plans, ein Befund im Abgleich behoben; Ergebnisse und Checkliste für Gerätetest B in [RESULTS-0.2.md](RESULTS-0.2.md); ARCHITECTURE, SYNC und SECURITY um „Stand nach 0.2“ ergänzt; Version `0.2.0`. **Gerätetest B offen.**

## 4. Risiken

| #   | Risiko                                                                  | Gegenmaßnahme                                                                                                                 |
| --- | ----------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| V1  | Inhalte der Startbibliothek fachlich falsch oder lizenzrechtlich unklar | Eigene Zusammenstellung mit Quellenfeld, Angaben als Richtwerte gekennzeichnet, jeder Wert überschreibbar                     |
| V2  | Ab 0.2 echte Daten: fehlerhafte Migration                               | Migration nur mit vorheriger Sicherung (aus 0.1), Migrationstests mit Daten aus 0.1                                           |
| V3  | Geräte mit unterschiedlichen App-Versionen im Abgleich                  | Unbekannte Arten/neuere Schemas gehen in Quarantäne und werden nach Update angewandt (aus 0.1); Hinweis „bitte aktualisieren“ |
| V4  | Viele Bewegungen ohne Kompaktierung machen den Beitritt langsam         | Snapshot enthält den Stand; Leistung in Schritt 4 messen, Kompaktierung bei Bedarf als eigener Schritt                        |
| V5  | Fotos füllen Speicher und Dropbox                                       | Verkleinerung (≤ 2048 px, Ziel 1–2 MB, Limit 5 MB, Entscheidung Phase 0), Speicherstatus sichtbar                             |
| V6  | Größere Schritte, Befunde später entdeckt                               | Automatisierte Tests je Teilinkrement, E2E mobil und Desktop, CI bei jedem Commit                                             |
