# Version 0.3 – Umsetzungsplan (Entwurf)

Status: **Freigegeben (C1–C3 entschieden 2026-12-08, jeweils wie vorgeschlagen; C4–C9 als Vorschlag).** Erstellt 2026-12-08. Der Auftraggeber hat den Start von 0.3 freigegeben und Gerätetest B von 0.2 auf das Ende von 0.3 verschoben („ich möchte erst gegen Ende testen“). Grundlage: ROADMAP (0.3 = Gartenhierarchie, Anbaugruppen, Ereignisse, grundlegende Aufgaben und Kalender), FEATURES F02/F03/F05, DOMAIN, CALENDAR, UI, Ergebnisse 0.2. Mit **[E]** markierte Punkte brauchen eine Entscheidung des Auftraggebers; alles andere ist Vorschlag.

**Arbeitsweise (Wunsch Auftraggeber):** große Schritte, **ein** Gerätetest am Ende (zusammen mit Gerätetest B aus 0.2). Innerhalb eines Schritts weiterhin Commits mit Tests, Migration und Doku; CI bei jedem Commit grün.

## 1. Ziel und Abgrenzung

**Ziel:** Seedly bildet ab, was im Garten wächst. Gärten und Flächen anlegen; Anbaugruppen von der Aussaat bis zur Ernte mit Ereignissen begleiten; die Aussaat bucht das Saatgut aus dem Bestand ab; Aufgaben und ein Kalender zeigen, was ansteht – offline, abgeglichen, gesichert.

**Nicht in 0.3:** maßstabsgetreuer Planer, Flächenbelegung, Fruchtfolge, Mischkultur (0.6); Anbauplanung mit Zielmengen, Einzelpflanzen, dynamische Regeln, Etiketten (0.4); Tagebuch, Ernte mit Statistik, Saisonrückblick (0.5; in 0.3 nur einfaches Ernteereignis mit Menge); Wetter, Regeleditor, externe Kalender, Push/E-Mail (0.7).

**Gesetzt:** wie 0.2 (Registrierung, Konfliktregeln aus Phase 0, Migration mit Sicherung, Sicherung `.seedly`, Dropbox je Arbeitsbereich). Anforderung aus F02: „automatische Buchung bei Aussaat/Pflanzung“. Invarianten aus DOMAIN: keine Zyklen in der Flächenhierarchie, Gruppenaufteilung erhält Herkunft und Mengen, Verluste ausdrücklich, keine Doppelbuchung bei erneutem Abschluss, Ereignisse ohne Pflicht zu allen Phasen.

## 2. Entscheidungen

| #      | Frage                              | Optionen                                                                                                                                                                                                                                                                                                                                                                       | Vorschlag                                                                                                                                  |
| ------ | ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------ |
| **C1** | Navigation **[E]**                 | (a) Vier Punkte: Übersicht, Garten, Kalender, Bestand (Pflanzen und Bestand zusammen, mit Reitern); Einstellungen als Symbol in der Kopfzeile neben der Suche; (b) fünf Punkte: Übersicht, Garten, Kalender, Pflanzen, Bestand; Einstellungen in der Kopfzeile; (c) wie bisher, Garten und Kalender nur über die Übersicht                                                     | (a): mobil weiterhin höchstens vier Punkte (B4); Pflanzen und Bestand gehören fachlich zusammen (UI-Entwurf „Pflanzen & Bestand“)          |
| **C2** | Automatische Folgeaufgaben **[E]** | (a) Feste, mitgelieferte Abläufe ohne Regeleditor: nach einem Ereignis werden Folgeaufgaben angelegt (z. B. Vorkultur → Keimkontrolle nach Keimdauer der Art → Pikieren → Auspflanzen im Monat „Auspflanzen“), einzeln abwählbar; (b) nur als Vorschläge, die man übernimmt; (c) nur manuelle Aufgaben                                                                         | (a): das ist der Kern von „Aufgaben aus tatsächlichen Tätigkeiten“; Regeln selbst bearbeiten erst ab 0.4/0.7                               |
| **C3** | Aussaatempfehlungen **[E]**        | (a) Aus den Monatsangaben der Bibliothek („Aussaat drinnen/draußen“, „Auspflanzen“) für Pflanzen, die im Bestand sind; Schalter „alle Pflanzen“; (b) für alle Pflanzen der Bibliothek; (c) keine Empfehlungen in 0.3                                                                                                                                                           | (a): nützlich ohne Überflutung; Empfehlungen sind Kalendereinträge der Art „Empfehlung“, keine Aufgaben                                    |
| C4     | Flächen                            | Garten → Flächen beliebig verschachtelt; Typen Beet, Hochbeet, Gewächshaus, Frühbeet, Gefäß, Balkon, Fensterbank/Anzucht, Sonstiges; optional Länge × Breite (m) oder Volumen (l), Licht (sonnig/halbschattig/schattig), geschützt ja/nein, Notiz                                                                                                                              | Vorschlag; Geometrie erst mit dem Planer (0.6). Lagerorte bleiben ein eigener Baum                                                         |
| C5     | Anbaugruppe                        | Art/Sorte aus der Bibliothek (oder eigene Bezeichnung), Fläche, Anzahl mit Einheit und „ca.“, Herkunftscharge, Herkunftsgruppe (bei Aufteilung), Notiz; Status wird aus den Ereignissen abgeleitet (gesät, gekeimt, pikiert, gepflanzt, erntet, abgeschlossen)                                                                                                                 | Vorschlag; mehrjährige Gruppen laufen über den Jahreswechsel weiter, Abschluss nur ausdrücklich                                            |
| C6     | Ereignisse                         | Vorkultur (Aussaat drinnen), Direktsaat, Keimung (Anzahl gekeimt), Pikieren, Auspflanzen (Fläche), Gießen, Düngen, Schnitt, Verlust (Anzahl), Ernte (Menge, einfach), Saatgut gewonnen (legt Charge an), Abschluss, Notiz; Datum als Gartendatum                                                                                                                               | Vorschlag; Symbole aus dem Branding vorhanden (pre-grow, direct-sow, prick-out, plant-out, water, fertilize, prune, harvest, seed-collect) |
| C7     | Buchung bei Aussaat                | Aussaat mit gewählter Charge bucht in **derselben Transaktion** eine Entnahme mit Verweis auf das Ereignis; Löschen des Ereignisses bucht zurück (Gegenbuchung); Charge optional. Keimung auf einer Aussaat ergibt die tatsächliche Keimquote an der Charge                                                                                                                    | Umsetzung der Anforderung F02; keine Doppelbuchung durch abgeleitete IDs                                                                   |
| C8     | Aufteilen                          | Gruppe aufteilen (z. B. beim Pikieren oder Auspflanzen in zwei Beete): neue Gruppe mit Herkunftsgruppe, Anzahl wandert; Zusammenführen erst später (F03: „als Entwurf“)                                                                                                                                                                                                        | Vorschlag                                                                                                                                  |
| C9     | Aufgaben und Kalender              | Aufgabe mit Titel, Typ (wie Ereignisse), Bezug (Gruppe, Fläche, Charge), frühester/empfohlener/spätester Termin, Status geplant/erledigt/übersprungen, Herkunft (manuell, Ablauf, Empfehlung); überfällig dynamisch. Abschluss einer Aufgabe vom Typ eines Ereignisses legt das Ereignis an (atomar, einmalig). Ansichten: Liste „Heute und anstehend“ und Monat; Woche später | Vorschlag; Benachrichtigungen nur in der App (Übersicht), kein Push                                                                        |

## 3. Schritte

### Schritt 1 – Gärten und Flächen

- Schema v6 (Migration mit Sicherung): Garten, Fläche (Baum, ohne Zyklen auch nach Abgleich – gleiche Logik wie Lagerorte), Typ und Angaben nach C4.
- Seiten „Garten“: Gärten und Flächen als Baum, anlegen, bearbeiten, verschieben, löschen mit Rückfrage (Anbaugruppen auf gelöschten Flächen bleiben sichtbar beim nächsten aktiven Vorfahren).
- Navigation nach C1.
- **Akzeptanz:** Unit-Tests Baum und Zyklen über zwei Geräte, Migration, E2E offline, axe.

- **Umsetzung (2026-12-08):** Schema v6 (`gardenAreas`), ein Baum für Gärten und Flächen mit Art, Maßen, Licht, Schutz und Notiz; Baumlogik aus den Lagerorten verallgemeinert (`data/tree.ts`); Seite „Garten“ `#/garten`; Navigation nach C1 (Kalender folgt in Schritt 3). Details in DECISIONS.

### Schritt 2 – Anbaugruppen und Ereignisse

- Schema v7: Anbaugruppe (C5), Ereignis (C6), Bewegung erhält optionalen Ereignisverweis (Nutzlast-Schema erhöht; ältere Geräte stellen solche Operationen bis zum Update in Quarantäne).
- Aussaat bucht Bestand (C7), Keimung ergibt die tatsächliche Keimquote, Aufteilen (C8), Verlust, einfache Ernte, „Saatgut gewonnen“ legt eine Charge an.
- Seiten: Anbau (Liste nach Garten/Fläche/Status), Detail einer Gruppe mit Zeitleiste der Ereignisse; „Aussäen“ direkt von der Charge und von der Pflanze aus.
- **Akzeptanz:** Unit-Tests: Aussaat + Buchung atomar, Löschen bucht zurück, keine Doppelbuchung, Aufteilen erhält Summen, gleichzeitige Ereignisse auf zwei Geräten, gleichzeitiges Löschen von Gruppe und Ereignis; Sicherung enthält alles; E2E offline.

- **Umsetzung (2026-12-08):** Schema v7 (Anbaugruppen, Ereignisse, Ereignisbezug an Bewegungen), Nutzlast-Schema 2; Seiten „Anbau“ `#/garten` (Flächen jetzt `#/garten/flaechen`) und Anbaugruppe; „Aus dieser Charge aussäen“ an der Charge. Details in DECISIONS.

### Schritt 3 – Aufgaben, Kalender, Übersicht

- Schema v8: Aufgabe (C9) mit eindeutigem Ausführungsschlüssel für automatisch angelegte Aufgaben (abgeleitete ID: zwei Geräte legen dieselbe Folgeaufgabe nicht doppelt an).
- Abläufe nach C2, Aussaatempfehlungen nach C3; Abschluss einer Aufgabe legt das Ereignis an (einmalig, auch bei Abschluss auf zwei Geräten).
- Kalender: Liste „Heute und anstehend“ mit Überfälligen, Monatsansicht, Filter nach Garten/Fläche/Typ. Übersicht: „Heute“, Überfälliges, Empfehlungen des Monats.
- **Akzeptanz:** Unit-Tests der Abläufe (Termine aus Keimdauer und Monatsangaben), Doppelabschluss über zwei Geräte, Empfehlungen je Monat; E2E: Aussaat → Folgeaufgaben → Abschluss → Ereignis; axe.

- **Umsetzung (2026-12-08):** Schema v8 (Aufgaben), feste Abläufe, Kalender `#/kalender` als vierter Navigationspunkt, „Heute“ in der Übersicht, Aufgaben an der Anbaugruppe. Details und Vorgaben der Abläufe in DECISIONS.

### Schritt 4 – Abschluss 0.3

- Leistung mit dem Datenbestand aus 0.2 plus z. B. 300 Anbaugruppen, 3 000 Ereignissen, 1 000 Aufgaben (Messläufe erweitern); `RESULTS-0.3.md`; Doku; Version 0.3.0.
- **Gerätetest (Meilenstein):** Checkliste von Gerätetest B (0.2) plus Garten, Anbau, Aufgaben und Kalender; danach Freigabe von 0.2 und 0.3.

- **Umsetzung (2026-12-08):** Messläufe erweitert (300 Gruppen, 3 000 Ereignisse, 1 000 Aufgaben), Ergebnisse und Checkliste des gemeinsamen Gerätetests in [RESULTS-0.3.md](RESULTS-0.3.md), Version 0.3.0.

## 4. Risiken

| #   | Risiko                                              | Gegenmaßnahme                                                                                                      |
| --- | --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| W1  | Befunde aus 0.2 erst im gemeinsamen Gerätetest      | Automatisierte Tests je Schritt; Befunde werden vor der Freigabe behoben; Migrationen bleiben mit Sicherung        |
| W2  | Doppelte Aufgaben oder Buchungen durch zwei Geräte  | Abgeleitete IDs für automatisch Angelegtes und für Buchungen aus Ereignissen; Szenarien über zwei Geräte           |
| W3  | Ältere Geräte (0.2) im Abgleich mit 0.3-Daten       | Unbekannte Arten und neuere Nutzlast-Schemas in Quarantäne, Hinweis „bitte aktualisieren“ (aus 0.1)                |
| W4  | Viele Ereignisse und Aufgaben machen Seiten langsam | Messung in Schritt 4; Liste schrittweise zeichnen (Vorschlag aus 0.2) bei Bedarf                                   |
| W5  | Feste Abläufe passen nicht für jede Kultur          | Jede Folgeaufgabe abwählbar und verschiebbar; Termine aus Bibliothekswerten, die man je Pflanze überschreiben kann |
