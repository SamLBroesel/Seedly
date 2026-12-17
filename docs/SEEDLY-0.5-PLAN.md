# Version 0.5 – Umsetzungsplan

Status: **Plan beschlossen 2026-12-17** (Auftraggeber: „ja, übernehmen. Die Vorschläge ebenfalls“): E1–E4 jeweils Option (a), E5–E9 wie vorgeschlagen, einschließlich Feld „Keimquote laut Hersteller“ (E9). Start der Umsetzung noch nicht freigegeben. Erstellt 2026-12-17. Grundlage: ROADMAP (0.5 = Tagebuch, Ernte, Statistiken, Saisonrückblicke), FEATURES F04 („Notizen, Fotos, Messwerte, vollständige Ereignishistorie; automatische und manuelle Einträge. Ernte mit Menge, Qualität, Verwendung, Ertragsstatistik; mehrere Ernten pro Zyklus. Saatgutgewinnung erzeugt neue Charge. Automatische Saison- und Jahresrückblicke.“), DOMAIN (Harvest, JournalEntry, Measurement, Attachment), UI („Mein Garten: … Tagebuch, Ernte. Werkzeuge: Statistik“; Schnellaktionen Ernte, Tagebuch, Messwert), SYNC („Tagebuch/Fotos zusammenführen“), Vorschläge aus RESULTS-0.3 und RESULTS-0.4. Mit **[E]** markierte Punkte waren Entscheidungen des Auftraggebers.

**Voraussetzung:** 0.2, 0.3 und 0.4 sind noch nicht freigegeben; der gemeinsame Gerätetest (RESULTS-0.3, Punkte 1–40) steht aus. Offen ist außerdem der lokal zu langsame E2E-Test „zwei Geräte …“ (Abgleich, Desktop). Vorschlag: 0.5 erst beginnen, wenn der Auftraggeber den Start freigibt. Befunde aus dem Gerätetest gehen dann vor.

**Arbeitsweise:** wie 0.4 – große Schritte, ein Gerätetest am Ende von 0.5, je Schritt Tests, Migration und Doku, CI bei jedem Commit grün.

## 1. Ziel und Abgrenzung

**Ziel:** Seedly hält fest, was im Garten passiert, und zeigt, was dabei herauskam. Man schreibt Tagebuch mit Fotos und Messwerten, bezogen auf Beete, Anbaugruppen oder einzelne Pflanzen; die Ereignisse des Anbaus erscheinen dort automatisch. Ernten werden mit Menge, Qualität und Verwendung erfasst. Statistiken und ein Rückblick je Saison zeigen Erträge, Keimquoten und Verluste und helfen beim Planen der nächsten Saison.

**Nicht in 0.5:** Maßstabsplaner, Flächenbelegung, Fruchtfolge, Mischkultur (0.6); Wetter und Sensoren, auch automatische Messwerte (0.7); KI-Fotoerkennung (0.8); frei gestaltbare Dashboards und Berichte (0.9).

**Gesetzt:** wie 0.4 (Registrierung, Konfliktregeln, Migration mit Sicherung, Nutzlast-Schema mit Quarantäne für ältere Geräte, abgeleitete IDs für automatisch Angelegtes). Fotos bleiben verkleinert, ohne Ortsangaben, inhaltsadressiert und werden beim Abgleich übertragen (wie in 0.2). Statistiken werden aus den Daten berechnet und nie gespeichert (wie Status und Anzahl in 0.3/0.4).

## 2. Entscheidungen

| #      | Frage                           | Optionen                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Entscheidung                                                                                                               |
| ------ | ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| **E1** | Tagebuch **[E]**                | (a) Eigene Tagebucheinträge (Datum, Text, Fotos, optional bezogen auf Fläche, Anbaugruppe, Einzelpflanze oder Charge); die Seite „Tagebuch“ zeigt sie zusammen mit den Ereignissen des Anbaus als eine Zeitleiste, filterbar nach Bezug und Zeitraum; Ereignisse werden dafür nicht kopiert; (b) nur Notizen und Fotos an Ereignissen (Ereignis „Notiz“ gibt es schon); (c) Tagebuch ohne Bezüge, rein chronologisch                                                      | (a) angenommen: erfüllt „automatische und manuelle Einträge“; Beobachtungen am Beet brauchen keine Anbaugruppe             |
| **E2** | Ernte **[E]**                   | (a) Das bestehende Ereignis „Ernte“ wird erweitert: Qualität (gut / mittel / schlecht), Verwendung (frisch, gelagert, verarbeitet, verschenkt, Saatgut), Einheit zusätzlich Kilogramm, mehrere Ernten je Gruppe und auch je Einzelpflanze; Verwendung „Saatgut“ bietet „Saatgut gewinnen“ an; (b) eigene Entität „Ernte“ neben den Ereignissen (wie DOMAIN „Harvest“); (c) nur Summen je Saison                                                                           | (a) angenommen: Ernte ist schon ein Ereignis mit Menge und Einheit; keine zweite Quelle für dieselbe Tatsache              |
| **E3** | Messwerte **[E]**               | (a) Manuelle Messwerte als Teil eines Tagebucheintrags: Größe aus fester Liste (Wuchshöhe, Bodentemperatur, Lufttemperatur, Boden-pH, Bodenfeuchte, Niederschlag, Fruchtgewicht) oder eigene Größe mit Einheit, Wert, Bezug wie in E1; Verlauf je Bezug als Tabelle und einfaches Diagramm; (b) Messwerte erst mit den Sensoren (0.7); (c) wie (a) ohne eigene Größen                                                                                                     | (a) angenommen: F04 nennt Messwerte; Sensoren in 0.7 können dieselbe Struktur füllen                                       |
| **E4** | Statistik und Rückblick **[E]** | (a) Seite „Statistik“ mit Saison-Auswahl: Ertrag je Pflanze und je Fläche, Keimquoten (Aussaaten und Keimtests) je Pflanze und Charge, Verluste, Plan gegen Ergebnis (geplante gegen erreichte Pflanzen, aus 0.4), erledigte und übersprungene Aufgaben; dazu **Saisonrückblick** als eigene, druckbare Seite (Zusammenfassung, Bestes und Schwächstes, Fotos und Notizen der Saison), Export als CSV; (b) nur Tabellen ohne Rückblick; (c) Rückblick ohne Statistikseite | (a) angenommen: Rückblick als Druckansicht wie die Etiketten (Browser-Druck, „Als PDF speichern“), kein PDF-Baustein nötig |
| E5     | Fotos an mehr als Chargen       | Fotos hängen heute nur an Chargen (`lotId`). Neu: an Tagebucheinträgen. Der Anhang bekommt dafür einen allgemeinen Bezug (Art und ID); bestehende Fotos werden bei der Migration als „Charge“ übernommen. Nutzlast-Schema 6; ältere Geräte stellen Fotos mit neuem Bezug in Quarantäne                                                                                                                                                                                    | angenommen                                                                                                                 |
| E6     | Diagramme                       | Eigene einfache SVG-Diagramme (Balken, Linie) in den Markenfarben, jedes mit Tabelle als gleichwertiger Alternative (Screenreader, Druck); keine Diagrammbibliothek                                                                                                                                                                                                                                                                                                       | angenommen: wenige feste Diagrammarten; eine Bibliothek würde das Bundle stark vergrößern                                  |
| E7     | Mengen vergleichen              | Erträge nur innerhalb derselben Einheit summieren (kg und g werden umgerechnet; Stück und Portion bleiben getrennt); ungefähre Mengen werden als „ca.“ gekennzeichnet; keine Schätzung von Gewichten aus Stückzahlen                                                                                                                                                                                                                                                      | angenommen: keine scheinexakten Summen (wie E6 in 0.4)                                                                     |
| E8     | Saison                          | Saison = Gartenjahr wie in der Planung (0.4, E7); eine Gruppe zählt zur Saison ihres Beginns, eine Ernte zur Saison ihres Datums                                                                                                                                                                                                                                                                                                                                          | angenommen                                                                                                                 |
| E9     | Kleinigkeiten                   | Feld „Keimquote laut Hersteller“ an der Charge (Vorschlag 1 aus 0.4, geht in Statistik und Bedarf ein); Bestandsliste und Monatsansicht kürzen wie den Kalender (Vorschlag 3 aus 0.4)                                                                                                                                                                                                                                                                                     | angenommen, einschließlich Hersteller-Keimquote                                                                            |

## 3. Schritte

### Schritt 1 – Tagebuch und Fotos

- Schema v12: Tagebucheintrag (Datum, Text, Bezug: Fläche, Anbaugruppe, Einzelpflanze, Charge oder keiner). Anhänge mit allgemeinem Bezug (E5), Migration der bestehenden Fotos; Nutzlast-Schema 6.
- Seite „Tagebuch“ (Garten → Reiter „Tagebuch“): Zeitleiste aus Einträgen und Ereignissen, Filter nach Bezug und Zeitraum, neuer Eintrag mit Fotos; an Fläche, Gruppe, Pflanze und Charge ein Abschnitt „Tagebuch“ mit „Eintrag schreiben“ (Bezug vorbelegt).
- Abgleich: Text nach Feldregel (gleiches Feld auf zwei Geräten → Konflikt wie bisher), Fotos werden zusammengeführt (SYNC).
- **Akzeptanz:** Unit-Tests: Zeitleiste in richtiger Reihenfolge, Filter, Löschen eines Bezugs (Eintrag bleibt, Bezug entfällt sichtbar), Migration der Fotos v11→v12, zwei Geräte; E2E offline mit Foto; axe.
- **Umsetzung (2026-12-17):** Schema v12 (`journalEntries`, Index `entryId` an den Anhängen), Nutzlast-Schema 6; Reiter „Tagebuch“ im Garten (`#/garten/tagebuch`), Seite eines Eintrags `#/garten/tagebuch/<ID>`, Abschnitt „Tagebuch“ an Gruppe, Einzelpflanze und Charge, Link „Tagebuch“ je Fläche. **Abweichung von E5:** Statt eines allgemeinen Bezugs (Art und ID) mit Umschreiben der vorhandenen Fotos bekommt der Anhang ein zweites, optionales Feld `entryId`; `lotId` darf dafür leer sein. Vorhandene Fotos, Sicherungen, Snapshots und Operationen aus 0.2–0.4 bleiben unverändert gültig, es wird nichts migriert (R2 entfällt). Ein dritter Bezug käme als weiteres Feld dazu. Nicht umgesetzt: abschnittsweises Nachladen aus der Datenbank; die Zeitleiste lädt alle Einträge und zeigt je 50 (Messung in Schritt 5).

### Schritt 2 – Ernte und Messwerte

- Ereignis „Ernte“ mit Qualität, Verwendung, Einheit kg (E2), auch für Einzelpflanzen; Verwendung „Saatgut“ führt zu „Saatgut gewinnen“.
- Messwerte (E3) im Tagebucheintrag: Größe, Wert, Einheit; Verlauf je Bezug.
- Schnellaktionen in der Übersicht: „Ernte erfassen“, „Tagebuch“, „Messwert“ (UI), Kontext vorbelegt, wenn man von einer Gruppe kommt.
- **Akzeptanz:** Unit-Tests: Summen je Einheit mit Umrechnung g/kg, mehrere Ernten je Gruppe und Pflanze, Messwert-Verlauf, ältere Geräte (Quarantäne); E2E offline; axe.

### Schritt 3 – Statistik

- Seite „Statistik“ (E4) mit Saisonwahl: Ertrag je Pflanze und Fläche, Keimquoten, Verluste, Plan gegen Ergebnis, Aufgaben. Diagramme mit Tabelle (E6), Export als CSV.
- Rechnung rein aus den Daten, ohne neue Tabellen; Messung mit dem Datenbestand aus 0.4.
- **Akzeptanz:** Unit-Tests der Kennzahlen (auch Grenzfälle: keine Daten, nur ungefähre Mengen, gelöschte Gruppen), CSV-Inhalt; E2E; axe für Diagramme und Tabellen.

### Schritt 4 – Saisonrückblick

- Rückblick je Saison als Seite und Druckansicht (A4): Zusammenfassung, Ertrag, Bestes und Schwächstes, Keimquoten, ausgewählte Fotos und Notizen; Link „Nächste Saison planen“ in die Planung.
- **Akzeptanz:** Unit-Tests der Auswahl (Bestes/Schwächstes, Fotos), E2E Druckmedium wie bei den Etiketten, axe.

### Schritt 5 – Abschluss 0.5

- Leistung mit dem Datenbestand aus 0.4 plus z. B. 1 000 Tagebucheinträge, 300 Fotos, 2 000 Messwerte, 600 Ernten; RESULTS-0.5; Doku; Version 0.5.0.
- **Gerätetest:** Checkliste 0.5 (Foto am Beet aufnehmen, Ernte mit Waage, Rückblick drucken, zwei Geräte).

## 4. Risiken

| #   | Risiko                                                     | Gegenmaßnahme                                                                                               |
| --- | ---------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| R1  | Befunde aus dem Gerätetest 0.2–0.4 kommen während 0.5      | Start von 0.5 erst nach Freigabe; Befunde gehen vor                                                         |
| R2  | Migration der Fotos (allgemeiner Bezug) verliert Zuordnung | Lokale Sicherung vor der Migration (wie immer), Migrationstest mit Fotos, alte Geräte stellen in Quarantäne |
| R3  | Viele Fotos füllen Speicher und Cloud                      | Verkleinern wie bisher, Speicheranzeige in der Diagnose, Hinweis vor großen Mengen                          |
| R4  | Statistiken mit gemischten Einheiten wirken falsch         | Summen nur je Einheit (E7), „ca.“ für ungefähre Mengen, Tabelle neben jedem Diagramm                        |
| R5  | Seiten werden mit Jahren an Daten langsam                  | Kennzahlen je Saison, Zeitleiste abschnittsweise nachladen, Leistungsmessung in Schritt 5                   |
