# Version 0.5 – Ergebnisse

Stand: 2026-12-18 (automatisiert abgeschlossen, Gerätetest offen). Grundlage: [SEEDLY-0.5-PLAN.md](SEEDLY-0.5-PLAN.md). Ergebnis je Schritt: offen / bestanden / fehlgeschlagen. Einzelheiten zu jeder Umsetzung: [SEEDLY-DECISIONS.md](SEEDLY-DECISIONS.md).

**Freigabe 0.5: offen.** Sie folgt nach dem Gerätetest am Ende von 0.5. Offen ist außerdem der gemeinsame Gerätetest 0.2–0.4 ([RESULTS-0.3.md](RESULTS-0.3.md)). Der E2E-Test „zwei Geräte …“ (Abgleich, Desktop), der lokal mehrfach das 30-s-Limit überschritt, lief im vollständigen Lauf zum Abschluss innerhalb des Limits; geklärt ist die Ursache damit nicht.

## Schritte

| Schritt | Inhalt                                                                             | Automatisiert                                                                                                                             | Gerätetest   |
| ------- | ---------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- | ------------ |
| 1       | Tagebuch mit Fotos, Zeitleiste mit den Ereignissen des Anbaus, Filter (Schema v12) | bestanden (Reihenfolge, Filter, gelöschte Bezüge, zwei Geräte mit Fotos, Migration v11→v12 mit Foto aus 0.4, E2E, axe)                    | Punkte 1–5   |
| 2       | Ernte mit Qualität, Verwendung und kg; Messwerte; Schnellaktionen                  | bestanden (Summen g/kg mit „ca.“, mehrere Ernten je Gruppe und Pflanze, Messwert-Verlauf, zwei Geräte, Schema 7 und Quarantäne, E2E, axe) | Punkte 6–9   |
| 3       | Statistik; Keimquote laut Hersteller; gekürzte Listen                              | bestanden (Kennzahlen mit Grenzfällen, CSV de/en, Hersteller-Keimquote im Bedarf, gekürzte Listen, E2E mit CSV-Download, axe)             | Punkte 10–12 |
| 4       | Saisonrückblick (druckbar)                                                         | bestanden (Auswahl Bestes/Schwächstes, Fotos und Notizen über die Monate, Kürzen, E2E mit Druckmedium und Planungslink, axe)              | Punkt 13     |
| 5       | Abschluss: Leistungsmessung, Größenanzeige der Sicherung, Doku, Version 0.5.0      | bestanden (alle Prüfungen, Messung unten)                                                                                                 | Punkt 14     |

## Automatisierte Nachweise (Stand Abschluss)

- Vitest: 43 Dateien, 381 Tests bestanden, 1 übersprungen (Leistungsmessung, läuft nur auf Anforderung).
- Playwright, **vollständiger Lauf** (Desktop und Pixel 7): 95 bestanden, 3 übersprungen (Leistungsmessung in beiden Projekten, ein Test nur für schmale Bildschirme), 9,0 min. Enthält die Abgleich-Tests mit zwei Geräten und axe auf allen Seiten in Hell und Dunkel.
- Typprüfung, ESLint, Prettier, Build mit Bundle-Prüfung (keine Geheimnisse).

## Leistung (Schritt 5)

Datenbestand aus 0.4 (500 Chargen, 5 000 Bewegungen, 200 Fotos zu je 400 KB, 20 Flächen, 300 Anbaugruppen, 3 000 Ereignisse, 1 000 Aufgaben, 200 Planeinträge, 500 Einzelpflanzen, 30 Regeln) plus **1 000 Tagebucheinträge** (über März bis November verteilt, an Gruppen, Flächen, Chargen, Einzelpflanzen und dem ganzen Garten), **300 Fotos** daran (je 400 KB), **2 000 Messwerte** (400 Einträge mit je 5) und **600 Ernten** (3 je Gruppe an 200 Gruppen, kg, g, Stück und Portionen gemischt). Zusammen 14 093 Operationen, 500 Fotos, Sicherung 230 MB (0.4: 108 MB). Aufruf wie in 0.4 (siehe [RESULTS-0.4.md](RESULTS-0.4.md#leistung-schritt-5)).

**Abweichung beim Datenbestand:** Die Ernten entstehen vor dem Regellauf, damit der Bestand in sich stimmig ist. Wiederkehrende Regelaufgaben „bis zur Ernte“ enden dann bei der Ernte. Erntet man alle 300 Gruppen, legen die Regeln gar keine Aufgaben mehr an (erster Versuch: 0 statt 1 529). Deshalb bleiben 100 Gruppen ohne Ernte; die Regeln legen 612 Aufgaben an, zusammen **1 812 Aufgaben** (0.4: 2 729). Der Kalender ist deshalb nicht mit 0.4 vergleichbar.

**Im Browser** (echtes IndexedDB; Zeiten einschließlich Aufwand von Playwright). Die Spalten 0.4 stammen vom 2026-12-16. Die Vergleichsmessung von 0.4.0 am selben Tag im Browser wurde abgebrochen, weil der Rechner zu wenig Arbeitsspeicher frei hatte (nur der Node-Teil liegt vor, siehe unten).

| Messung                                    | 0.5 Desktop | 0.5 mobil   | 0.4 Desktop | 0.4 mobil   |
| ------------------------------------------ | ----------- | ----------- | ----------- | ----------- |
| Sicherung einlesen und vollständig prüfen  | 8,5 s       | 30,6 s      | 4,3 s       | 13,0 s      |
| Wiederherstellen (alle Daten ersetzen)     | 15,2 s      | 77,7 s      | 14,0 s      | 50,2 s      |
| Start bis Übersicht                        | 1,8 s       | 11,8 s      | 2,9 s       | 9,0 s       |
| Bestandsliste mit 500 Chargen (zuerst 50)  | 0,3 s       | 4,4 s       | 0,4 s       | 3,7 s       |
| Seite einer Charge / mit erstem Foto       | 0,4 / 2,3 s | 3,5 / 7,8 s | 0,6 / 1,1 s | 2,4 / 6,4 s |
| Anbau mit 300 Gruppen                      | 1,2 s       | 10,3 s      | 0,7 s       | 3,8 s       |
| Seite einer Anbaugruppe                    | 0,5 s       | 4,8 s       | 0,4 s       | 2,5 s       |
| Gruppe mit 10 Einzelpflanzen               | 0,2 s       | 2,7 s       | 0,2 s       | 0,9 s       |
| Seite einer Einzelpflanze                  | 0,3 s       | 2,9 s       | 0,2 s       | 2,1 s       |
| Planung mit 200 Einträgen                  | 0,6 s       | 6,4 s       | 0,6 s       | 2,6 s       |
| Regeln (30)                                | 0,3 s       | 4,4 s       | 0,3 s       | 1,9 s       |
| Etiketten: 100 Stück mit QR-Code           | 1,4 s       | 14,2 s      | 1,6 s       | 4,2 s       |
| Kalender (0.5: 1 812 Aufgaben, 0.4: 2 729) | 0,5 s       | 8,4 s       | 1,8 s       | 10,5 s      |
| Globale Suche                              | 0,2 s       | 1,4 s       | 0,4 s       | 1,9 s       |
| **Tagebuch: Zeitleiste, erste 50**         | 1,5 s       | 7,9 s       | –           | –           |
| **Tagebuch: weitere 50**                   | 0,5 s       | 7,0 s       | –           | –           |
| **Statistik der Saison**                   | 0,6 s       | 7,2 s       | –           | –           |
| **Saisonrückblick mit Fotos**              | 1,2 s       | 24,2 s      | –           | –           |
| Sicherung exportieren (mit allen Fotos)    | 7,2 s       | 16,7 s      | 6,9 s       | 6,4 s       |

Belegter Speicher nach dem Wiederherstellen: 47 MB (0.4: 40 MB). Bundle: Hauptdatei 946 KB (262 KB gzip; 0.4: 863/242 KB), dazu wie bisher der QR-Baustein mit 21 KB.

**In Node** (fake-indexeddb, Datenbankzeiten nur Obergrenzen). Hier liegt 0.4.0 vom selben Tag und Rechner vor:

| Messung                                               | 0.5                   | 0.4.0 (gleicher Tag)  |
| ----------------------------------------------------- | --------------------- | --------------------- |
| Regeln: erster Lauf                                   | 1,1 s (612 neu)       | 2,0 s (1 822 neu)     |
| Regeln: Lauf ohne Änderung                            | 0,4 s                 | 0,6 s                 |
| Anbau laden / berechnen                               | 215 / 66 ms           | 191 / 57 ms           |
| **Tagebuch laden**                                    | 50 ms                 | –                     |
| **Zeitleiste: alles (4 700 Einträge und Ereignisse)** | 36 ms                 | –                     |
| **Zeitleiste: ein Garten mit seinen Beeten**          | 21 ms                 | –                     |
| **Verläufe der Messwerte**                            | 22 ms                 | –                     |
| **Statistik der Saison / als CSV**                    | 128 / 42 ms           | –                     |
| **Rückblick: Auswahl, Fotos, Notizen**                | 21 ms                 | –                     |
| Sicherung exportieren / einlesen und prüfen           | 2,2 / 2,7 s           | 1,8 / 2,3 s           |
| Lokale Sicherung vor einer Migration                  | 3,8 s (37 780 Zeilen) | 4,2 s (34 910 Zeilen) |
| Erster Upload aller Operationen                       | 16,0 s (141 Pakete)   | 15,2 s (133 Pakete)   |
| Beitritt über Snapshot + Nachholen                    | 2,3 s                 | 1,6 s                 |
| Beitritt ohne Snapshot (alle Operationen anwenden)    | **27,4 s**            | 13,5 s                |
| Abgleich ohne neue Daten                              | **1,5 s**             | 0,7 s                 |
| Fotos hochladen / herunterladen                       | 27,7 / 2,0 s (500)    | 8,6 / 0,9 s (200)     |

### Befunde der Messung

1. **Beitritt ohne Snapshot und Abgleich ohne neue Daten brauchen doppelt so lange wie in 0.4.0** (Node, gleicher Tag), obwohl es nur 7 % mehr Operationen sind. Die Ursache ist nicht geklärt. Der übliche Beitritt über den Snapshot ist kaum betroffen (2,3 s). Die Zeiten sind Obergrenzen (fake-indexeddb). **Nicht behoben;** Vorschlag 1.
2. **Rückblick auf dem gedrosselten Telefon 24 s** (Desktop 1,2 s). Der Rückblick rechnet dieselbe Statistik wie die Statistikseite (mobil 7,2 s), lädt das Tagebuch und zeigt bis zu 6 Fotos. Er ist damit benutzbar, aber spürbar langsam. **Nicht behoben;** Vorschlag 2.
3. **Größe der Fotos in der Sicherungsvorschau** stand als „190.7 MB“, also mit englischem Dezimalpunkt im deutschen Text. **Behoben:** Die Vorschau formatiert die Größe wie die übrige App („190,7 MB“, Einheit passend gewählt).

**Bewertung:** Auf dem Desktop liegt 0.5 bei allen Seiten aus 0.4 auf demselben Niveau, die neuen Seiten (Tagebuch, Statistik, Rückblick) liegen unter 2 s. Die mobilen Werte sind diesmal auch bei Seiten, deren Code und Daten sich nicht geändert haben, 2- bis 3-mal so hoch wie am 2026-12-16 (Etiketten 14,2 statt 4,2 s, Regeln 4,4 statt 1,9 s). Der Rechner hatte während der Messung wenig freien Arbeitsspeicher. Die mobilen Werte sind deshalb nur Anhaltspunkte; eine Vergleichsmessung von 0.4.0 im Browser am selben Tag steht aus. Sicherung und Wiederherstellen wachsen mit den Fotos (230 MB). Kompaktierung (Risiko V4) ist weiter nicht nötig.

## Abweichungen vom Plan und Vorschläge

Abweichungen (Details in DECISIONS):

- **Schritt 1:** Fotos am Tagebuch hängen über ein eigenes Feld `entryId` am Foto (E5 sah einen allgemeinen Bezug vor).
- **Schritt 3:** Die Keimquote laut Hersteller (Vorschlag 1 aus 0.4) und gekürzte Listen in Bestand und Monatsansicht (Vorschlag 3 aus 0.4) kamen hinzu.
- **Schritt 5:** Ernten nur an 200 von 300 Gruppen (siehe oben); Größenanzeige der Sicherung behoben (Befund 3).

Vorschläge für später (keine Voraussetzung für die Freigabe, **[E]** = braucht Entscheidung):

1. Abgleich ohne neue Daten und Beitritt ohne Snapshot genauer messen (Profil im Browser), Ursache der Verdopplung finden.
2. Rückblick und Statistik schneller: Statistik einmal je Saison berechnen und zwischen den Seiten weitergeben, Fotos des Rückblicks erst laden, wenn sie sichtbar werden.
3. Seiten nachladen (Code-Splitting): Die Hauptdatei ist um weitere 83 KB gewachsen.
4. Offene Vorschläge aus 0.4: Nachtrag der Regeln beim Start **[E]**, eigene Etikettenvorlagen **[E]**.

## Gerätetest 0.5

Auf dem Handy (installierte App) und einem zweiten Gerät, beide mit demselben Arbeitsbereich und Dropbox verbunden. Ergebnis je Punkt mit Gerät und Browser notieren.

1. **Eintrag mit Foto an einer Gruppe** (Garten → eine Anbaugruppe → Karte „Tagebuch“ → „Eintrag schreiben“): Das Tagebuch öffnet sich mit dem Formular, „Bezug“ ist die Gruppe. Offline einen Text schreiben, „Foto aufnehmen“ (Kamera öffnet sich), dazu ein Bild aus der Galerie, „Speichern“. Meldung „Eintrag mit 2 Foto(s) gespeichert.“; die Zeitleiste zeigt den Eintrag mit beiden Vorschaubildern und darunter die Ereignisse der Gruppe (z. B. Aussaat).
2. **Filter:** „Bezug“ auf „Alles“, dann auf ein Beet: Es erscheinen Einträge des Beets, der Gruppen darauf und deren Ereignisse. „Von“ und „Bis“ auf einen Tag ohne Einträge: „0 Einträge und Ereignisse“. „Filter zurücksetzen“.
3. **Eintrag ändern und löschen:** Den Eintrag „Öffnen“, „Bearbeiten“, Text ändern, speichern; ein weiteres Foto hinzufügen. App schließen und wieder öffnen: alles da. „Eintrag löschen“ → „Ja, löschen“: zurück im Tagebuch, der Eintrag und seine Fotos sind weg.
4. **Gelöschter Bezug:** Einen Eintrag an einem Beet schreiben, dann das Beet löschen (Garten → Flächen). Im Tagebuch steht der Eintrag weiter, als Bezug „Beet … (gelöscht)“.
5. **Zwei Geräte:** Auf Gerät A einen Eintrag mit Foto schreiben, abgleichen. Gerät B zeigt den Eintrag nach dem Abgleich, das Foto nach dem Laden („Wird beim nächsten Abgleich geladen“ verschwindet). Auf beiden Geräten offline demselben Eintrag je ein Foto hinzufügen, dann online abgleichen: Der Eintrag hat auf beiden Geräten beide Fotos.
6. **Ernte mit Waage** (Startseite → „Schnell erfassen“ → „Ernte erfassen“): Anbaugruppe wählen, Menge z. B. „1,2“, Einheit „Kilogramm“, Qualität „gut“, Verwendung „eingelagert“, „Erfassen“. „Geerntet: 1,2 kg (1 Ernte/n)“. Eine zweite Ernte in Gramm mit „ungefähr“ erfassen: die Summe steht in kg mit „ca.“. Bei einer einzeln geführten Gruppe eine Ernte nur für eine Pflanze erfassen: Sie erscheint auf der Seite der Pflanze mit eigener Summe.
7. **Saatgut aus einer Ernte:** Eine Ernte mit Verwendung „für Saatgut“ erfassen, im Hinweis „Saatgut gewinnen“ wählen: Das Formular „Saatgut gewinnen“ der Gruppe ist im Blick, der Cursor steht im Feld „Menge“. Saatgut anlegen; die neue Charge erscheint im Bestand.
8. **Messwerte am Beet:** An einer Gruppe „Messwert“ wählen: Tagebuch mit Bezug und einer Zeile „Größe 1“. Wuchshöhe eintragen, speichern. Später einen zweiten Wert und eine eigene Größe (Name und Einheit) eintragen. Im Tagebuch (Bezug gewählt) und an der Gruppe erscheint „Verlauf der Messwerte“ mit Tabelle und, ab zwei Werten, einer Linie.
9. **Zwei Geräte mit Ernte und Messwerten:** Gerät A erfasst eine Ernte in kg und einen Eintrag mit Messwert, abgleichen: Gerät B zeigt beides mit denselben Summen. Ein Gerät mit 0.5 Schritt 1 (oder älter) zeigt diese Änderungen nicht, sondern meldet beim Abgleich „… Dateien in Dropbox konnten nicht gelesen werden und wurden übersprungen“; nach dem Aktualisieren kommen sie an.

10. **Statistik einer Saison** (Garten → Reiter „Statistik“): Die laufende Saison ist gewählt. Es erscheinen Ertrag (Balken „Gewicht je Pflanze“ und „Gewicht je Fläche“ mit Tabellen), Keimquoten, Verluste, „Plan gegen Ergebnis“ und Aufgaben, passend zu dem, was in den Punkten 6–8 erfasst wurde. Eine Saison ohne Daten zeigt „Für diese Saison gibt es noch keine Daten.“ Auf dem Handy lassen sich breite Tabellen waagrecht schieben.
11. **CSV:** „Als CSV exportieren“: Die Datei `seedly-statistik-<Jahr>.csv` öffnet sich in Excel bzw. Numbers mit Spalten (Bereich, Name, Kennzahl, Wert, Einheit, ungefähr), Umlaute und Dezimalkomma stimmen.
12. **Keimquote laut Hersteller:** An einer Charge unter „Angaben bearbeiten“ z. B. 85 eintragen. In der Planung zeigt ein Eintrag mit dieser Charge (ohne Keimtest und Aussaat) „Keimquote 85 % laut Hersteller“; in der Statistik steht sie in „Keimquote je Charge“, sobald aus der Charge gesät wurde. Bestand mit mehr als 50 Chargen bzw. ein Monat mit mehr als 30 Aufgaben: zuerst gekürzt, „Alle … anzeigen“ klappt auf.
13. **Rückblick drucken:** Statistik → „Saisonrückblick“: Kacheln, Ertrag, „Was gut lief“ / „Was schwächer lief“, Keimquoten, Fotos und Notizen der Saison. „Drucken“ → Vorschau zeigt nur den Rückblick auf A4 mit Rand, ohne Navigation und Knöpfe; „Als PDF speichern“ ergibt ein lesbares PDF (Fotos sichtbar, keine abgeschnittenen Tabellen). „Saison <nächstes Jahr> planen“ öffnet die Planung mit der Folgesaison. Passen „Was gut lief“ und „Was schwächer lief“ so (Auswahlregeln siehe DECISIONS)?
14. **Update auf 0.5.0:** Installierte App öffnen, Update annehmen. Diagnose zeigt `0.5.0`. Arbeitsbereiche, Dropbox-Verknüpfung und alle Daten aus 0.4 sind noch da; unter Einstellungen → Lokale Sicherungen steht ein Eintrag „vor Aktualisierung v11 → v12“ (wenn das Gerät noch nicht auf einem Zwischenstand von 0.5 war). Ein zweites Gerät mit 0.4 meldet beim Abgleich übersprungene Dateien, bis es ebenfalls aktualisiert ist.

## Freigabe

Offen.
