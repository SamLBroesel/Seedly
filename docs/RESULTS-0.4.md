# Version 0.4 – Ergebnisse

Stand: 2026-12-16. Grundlage: [SEEDLY-0.4-PLAN.md](SEEDLY-0.4-PLAN.md). Ergebnis je Schritt: offen / bestanden / fehlgeschlagen. Einzelheiten zu jeder Umsetzung: [SEEDLY-DECISIONS.md](SEEDLY-DECISIONS.md).

**Freigabe 0.2, 0.3 und 0.4: offen.** Sie folgt nach dem gemeinsamen Gerätetest. Dessen Checkliste steht in [RESULTS-0.3.md](RESULTS-0.3.md#gemeinsamer-gerätetest-meilenstein-02--03--04): Teil A aus 0.2, Teil B aus 0.3, Teil C (Punkte 21–40) aus 0.4.

## Schritte

| Schritt | Inhalt                                                                                                 | Automatisiert                                                                                         | Gerätetest           |
| ------- | ------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------- | -------------------- |
| 1       | Ablaufwerte in der Bibliothek, feste Abläufe abschaltbar, eigene Regeln mit Testlauf (Schema v9)       | bestanden (Regeln einmalig und regelmäßig, Versionen, zwei Geräte ohne Doppel, E2E offline, axe)      | Punkte 21–25         |
| 2       | Anbauplanung je Saison, Saatgutbedarf, Einkaufsliste, Planaufgabe startet den Anbau (Schema v10)       | bestanden (Bedarf mit Keim- und Anwuchsquote, Übernahme in die nächste Saison, zwei Geräte, E2E, axe) | Punkte 26–30         |
| 3       | Einzelpflanzen mit eigener Seite, Verlust, Ereignissen und Aufteilen (Schema v11)                      | bestanden (Nummern auf zwei Geräten eindeutig, Zählung der Gruppe, Migration v10→v11, E2E, axe)       | Punkte 31–35         |
| 4       | Etiketten mit QR-Code, Druck auf A4, Weiterleitung `#/q/<ID>`                                          | bestanden (Maße in mm, QR im Browser gelesen, Weiterleitung je Art und Arbeitsbereich, E2E, axe)      | Punkte 36–39         |
| 5       | Abschluss: Leistungsmessung, drei Befunde behoben (Regellauf, Nachtrag, Kalender), Doku, Version 0.4.0 | bestanden (alle Prüfungen, Messung unten)                                                             | **Gerätetest offen** |

## Automatisierte Nachweise (Stand Abschluss)

- Vitest: 37 Dateien, 341 Tests bestanden, 1 übersprungen (Leistungsmessung, läuft nur auf Anforderung).
- Playwright (Desktop und Pixel 7): **vollständiger Lauf steht noch aus** (einzeln grün: Etiketten, Regeln mit gekürztem Kalender, Kalender, Inventar, Barrierefreiheit). axe auf allen Seiten in Hell und Dunkel, neu mit Etiketten.
- Typprüfung, ESLint, Prettier, Build mit Bundle-Prüfung (keine Geheimnisse).

## Leistung (Schritt 5)

Datenbestand aus 0.3 (500 Chargen, 5 000 Bewegungen, 200 Fotos zu je 400 KB, 20 Flächen, 300 Anbaugruppen, 3 000 Ereignisse, 1 000 Aufgaben) plus **200 Planeinträge**, **500 Einzelpflanzen** (50 Gruppen zu je 10, mit eigenen Ereignissen) und **30 Regeln** (20 einmalig, 10 wöchentlich bis zur Ernte). Die Regeln legen 1 529 Aufgaben an; zusammen 2 729 Aufgaben, 12 910 Operationen, Sicherung 108 MB. Aufruf wie in 0.3:

```
SEEDLY_PERF=1 SEEDLY_PERF_OUT=<Ordner> npx vitest run src/perf     # Logik, Sicherung, Abgleich (Node)
SEEDLY_PERF_OUT=<Ordner> npx playwright test performance           # Browser (nach npm run build)
```

Mit `SEEDLY_PERF_RULE_DAY=<früherer Tag>` laufen die Regeln in Node für einen früheren Tag. Der Browser muss dann beim Start die fehlenden Aufgaben nachtragen.

**Wichtig zur Einordnung:** Der Entwicklungsrechner war am 2026-12-16 deutlich langsamer als bei der Messung zu 0.3 am 2026-12-08: Auch unveränderte Teile brauchten 2- bis 4-mal so lange. Deshalb ist **0.3.0 am selben Tag auf demselben Rechner noch einmal gemessen** worden (gleiches Messprogramm, gleiche Wartezeiten). Nur diese Spalten sind vergleichbar. Die mobilen Werte (vierfach gedrosselte CPU) schwanken zwischen Läufen um ein Mehrfaches; sie sind Anhaltspunkte.

**Im Browser** (echtes IndexedDB; Zeiten einschließlich Aufwand von Playwright):

| Messung                                   | 0.4 Desktop | 0.4 mobil   | 0.3.0 Desktop (gleicher Tag) | 0.3.0 mobil (gleicher Tag) |
| ----------------------------------------- | ----------- | ----------- | ---------------------------- | -------------------------- |
| Sicherung einlesen und vollständig prüfen | 4,3 s       | 13,0 s      | 6,4 s                        | 21,1 s                     |
| Wiederherstellen (alle Daten ersetzen)    | 14,0 s      | 50,2 s      | 8,7 s                        | 46,4 s                     |
| Start bis Übersicht                       | 2,9 s       | 9,0 s       | 2,0 s                        | 7,9 s                      |
| Bestandsliste mit 500 Chargen             | 0,4 s       | 3,7 s       | 0,4 s                        | 4,9 s                      |
| Seite einer Charge / mit erstem Foto      | 0,6 / 1,1 s | 2,4 / 6,4 s | 0,4 / 0,8 s                  | 2,3 / 8,1 s                |
| Anbau mit 300 Gruppen                     | 0,7 s       | 3,8 s       | 0,6 s                        | 4,9 s                      |
| Seite einer Anbaugruppe                   | 0,4 s       | 2,5 s       | 0,4 s                        | 3,7 s                      |
| **Gruppe mit 10 Einzelpflanzen**          | 0,2 s       | 0,9 s       | –                            | –                          |
| **Seite einer Einzelpflanze**             | 0,2 s       | 2,1 s       | –                            | –                          |
| **Planung mit 200 Einträgen**             | 0,6 s       | 2,6 s       | –                            | –                          |
| **Regeln (30)**                           | 0,3 s       | 1,9 s       | –                            | –                          |
| **Etiketten: 100 Stück mit QR-Code**      | 1,6 s       | 4,2 s       | –                            | –                          |
| Kalender (2 729 Aufgaben, 0.3: 1 000)     | 1,8 s       | 10,5 s      | 4,0 s                        | 18,4 s                     |
| Globale Suche                             | 0,4 s       | 1,9 s       | 0,4 s                        | 2,4 s                      |
| Sicherung exportieren (mit allen Fotos)   | 6,9 s       | 6,4 s       | 5,4 s                        | 7,4 s                      |

Belegter Speicher nach dem Wiederherstellen: 40 MB (0.3: 32 MB). Bundle: Hauptdatei 863 KB (242 KB gzip; 0.3: 769/218 KB), dazu der QR-Baustein mit 21 KB, nur auf der Etikettenseite geladen.

**In Node** (fake-indexeddb, Datenbankzeiten nur Obergrenzen; derselbe langsame Tag):

| Messung                                                        | Zeit          |
| -------------------------------------------------------------- | ------------- |
| Regeln: erster Lauf (1 529 Aufgaben anlegen)                   | 1,7 s         |
| Regeln: Lauf ohne Änderung (bei jeder Änderung im Anbau)       | 0,4 s         |
| Anbau laden / berechnen (mit Einzelpflanzen und Planeinträgen) | 146 / 50 ms   |
| Saatgutbedarf der Saison (200 Einträge, 78 Pflanzen)           | 12 ms         |
| Sicherung exportieren / einlesen und prüfen                    | 1,3 s / 1,4 s |
| Lokale Sicherung vor einer Migration (34 031 Zeilen)           | 2,1 s         |
| Erster Upload aller 12 910 Operationen (130 Pakete)            | 12,0 s        |
| Beitritt über Snapshot + Nachholen                             | 2,8 s         |
| Beitritt ohne Snapshot (alle Operationen anwenden)             | 9,3 s         |
| Abgleich ohne neue Daten                                       | 0,4 s         |

### Befunde der Messung, behoben

1. **Regellauf ohne Änderung dauerte 9,5 s** (Node), länger als der erste Lauf. Der Lauf startet bei jeder Änderung an Regeln, Gruppen oder Ereignissen. Ursache: Für das Ende regelmäßiger Aufgaben wurden die Ereignisse ein zweites Mal abgefragt und für jede der rund 1 500 offenen Aufgaben einzeln gefiltert. Jetzt verwendet der Lauf die schon geladenen Ereignisse und bestimmt das Ende einmal je Regel und Gruppe: **0,3–0,4 s**.
2. **Nachtrag beim Start blockierte die App.** Wird die App einige Tage nicht geöffnet, legen die Regeln beim nächsten Start alle inzwischen fälligen Wiederholungen an (in der Messung 768 Aufgaben nach 8 Tagen). Das geschah in einer einzigen Schreibtransaktion über alle Tabellen; Seiten warteten so lange (Fotos einer Charge über 5 s). Jetzt schreibt der Lauf in Paketen zu 50 Aufgaben, Seiten kommen dazwischen dran. Die Aufgaben-IDs sind abgeleitet; ein abgebrochener Lauf wird beim nächsten vollständig. Spürbar bleibt der Nachtrag trotzdem: In den ersten Sekunden danach sind Seiten langsamer (Messung mit Nachtrag, Desktop, noch ohne gekürzten Kalender: Foto einer Charge 7,9 s statt 0,9 s, Kalender 9,6 s). Siehe Vorschlag 2.
3. **Kalender mit vielen fälligen Aufgaben** (Vorschlag 1 aus 0.3, umgesetzt): Er zeichnete alle Aufgaben der Abschnitte „Überfällig“, „Heute“ und „Nächste 14 Tage“ mit Bedienelementen, mit den Regeln weit über tausend: Desktop 8,7 s, mobil 62,6 s. Jetzt zeigt jeder Abschnitt zuerst 30 Aufgaben; „Alle n anzeigen“ klappt auf, „Nur die ersten 30 anzeigen“ wieder zu (`aria-expanded`). Die Überschrift nennt weiter die Gesamtzahl. Ergebnis: Desktop **1,8 s**, mobil **10,5 s** (0.3.0 am selben Tag: 4,0 / 18,4 s). Die Monatsansicht ist unverändert.

**Bewertung:** Bei gleichem Rechnerzustand liegt 0.4 trotz fast dreimal so vieler Aufgaben und der neuen Daten auf dem Niveau von 0.3; der Kalender ist schneller. Die neuen Seiten (Planung, Regeln, Einzelpflanzen, Etiketten) liegen auf dem Desktop unter 2 s. Langsam bleiben Wiederherstellen und Export einer 108-MB-Sicherung (wie in 0.3) und der erste Start nach längerer Pause mit vielen Regeln. Kompaktierung (Risiko V4) ist weiter nicht nötig.

## Abweichungen vom Plan und Vorschläge

Abweichungen (Details in DECISIONS):

- **Schritt 2:** Eine Hersteller-Keimquote gibt es nicht; das Feld fehlt an der Charge. Die Stufe in der Bedarfsrechnung entfällt; die Rechnung nimmt Keimtest, tatsächliche Keimquote aus Aussaaten oder die Vorgabe.
- **Schritt 3:** Der Status einer Einzelpflanze (lebt, verloren, abgeschlossen) wird aus ihren Ereignissen abgeleitet, nicht als Feld gespeichert. So können zwei Geräte ihn nicht widersprüchlich setzen.
- **Schritt 5:** Kalender gekürzt (Befund 3) und Regellauf in Paketen (Befund 2); beides war nicht geplant.

Vorschläge für später (keine Voraussetzung für die Freigabe, **[E]** = braucht Entscheidung):

1. Feld „Keimquote laut Hersteller“ an der Charge, als weitere Stufe der Bedarfsrechnung **[E]**.
2. Nachtrag der Regeln beim Start nur für die nächsten Tage, den Rest im Leerlauf. Alternative: Wiederholungen erst anlegen, wenn sie in den Horizont rücken, statt alle verpassten nachzuholen. **[E]**, weil sich damit ändert, welche verpassten Termine erscheinen.
3. Monats- und Bestandsliste ebenso kürzen wie den Kalender (Vorschlag 1 aus 0.2 und 0.3, Rest).
4. Etiketten: eigene Vorlagen (Maße frei wählbar) und Druck direkt aus der Liste des Anbaus **[E]**.
5. Seiten nachladen (Code-Splitting): Die Hauptdatei ist um weitere 94 KB gewachsen.

## Gerätetest

Gemeinsam für 0.2, 0.3 und 0.4: Checkliste in [RESULTS-0.3.md](RESULTS-0.3.md#gemeinsamer-gerätetest-meilenstein-02--03--04), Punkte 1–40. Punkt 1 prüft das Update auf `0.4.0` (Migration bis Schema v11). Befunde bitte je Punkt melden; danach folgen Behebung und Freigabe.

## Freigabe

Offen. Nach dem Gerätetest: Befunde beheben oder als Vorschlag aufnehmen, dann Freigabe von 0.2, 0.3 und 0.4 durch den Auftraggeber.
