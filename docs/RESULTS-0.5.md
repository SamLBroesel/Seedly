# Version 0.5 – Ergebnisse

Stand: 2026-12-18 (in Arbeit). Grundlage: [SEEDLY-0.5-PLAN.md](SEEDLY-0.5-PLAN.md). Ergebnis je Schritt: offen / bestanden / fehlgeschlagen. Einzelheiten zu jeder Umsetzung: [SEEDLY-DECISIONS.md](SEEDLY-DECISIONS.md).

**Freigabe 0.5: offen.** Sie folgt nach dem Gerätetest am Ende von 0.5. Offen sind außerdem der gemeinsame Gerätetest 0.2–0.4 ([RESULTS-0.3.md](RESULTS-0.3.md)) und der lokal zu langsame E2E-Test „zwei Geräte …“ (Abgleich, Desktop).

## Schritte

| Schritt | Inhalt                                                                             | Automatisiert                                                                                                                             | Gerätetest   |
| ------- | ---------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- | ------------ |
| 1       | Tagebuch mit Fotos, Zeitleiste mit den Ereignissen des Anbaus, Filter (Schema v12) | bestanden (Reihenfolge, Filter, gelöschte Bezüge, zwei Geräte mit Fotos, Migration v11→v12 mit Foto aus 0.4, E2E, axe)                    | Punkte 1–5   |
| 2       | Ernte mit Qualität, Verwendung und kg; Messwerte; Schnellaktionen                  | bestanden (Summen g/kg mit „ca.“, mehrere Ernten je Gruppe und Pflanze, Messwert-Verlauf, zwei Geräte, Schema 7 und Quarantäne, E2E, axe) | Punkte 6–9   |
| 3       | Statistik; Keimquote laut Hersteller; gekürzte Listen                              | bestanden (Kennzahlen mit Grenzfällen, CSV de/en, Hersteller-Keimquote im Bedarf, gekürzte Listen, E2E mit CSV-Download, axe)             | Punkte 10–12 |
| 4       | Saisonrückblick (druckbar)                                                         | bestanden (Auswahl Bestes/Schwächstes, Fotos und Notizen über die Monate, Kürzen, E2E mit Druckmedium und Planungslink, axe)              | Punkt 13     |
| 5       | Abschluss: Leistungsmessung, Doku, Version 0.5.0                                   | offen                                                                                                                                     | offen        |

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

## Freigabe

Offen.
