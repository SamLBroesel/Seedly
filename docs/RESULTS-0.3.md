# Version 0.3 – Ergebnisse

Stand: 2026-12-08. Grundlage: [SEEDLY-0.3-PLAN.md](SEEDLY-0.3-PLAN.md). Ergebnis je Schritt: offen / bestanden / fehlgeschlagen. Gerätetests führt der Auftraggeber durch (Android-Smartphone und -Tablet mit Chrome, PC mit Windows/Chrome, GitHub Pages unter `samlbroesel.github.io/Seedly/`). Keine Zugangsdaten in Nachweisen. Einzelheiten zu jeder Umsetzung: [SEEDLY-DECISIONS.md](SEEDLY-DECISIONS.md).

**Freigabe 0.2 und 0.3: offen** (nach dem gemeinsamen Gerätetest unten; er enthält Gerätetest B aus [RESULTS-0.2.md](RESULTS-0.2.md)). **Der Gerätetest ist auf das Ende von 0.4 verschoben** (Auftraggeber 2026-12-09: „ich möchte am Ende testen“); die Checkliste unten wird mit jedem Schritt von 0.4 um Teil C ergänzt.

## Schritte

| Schritt | Inhalt                                                                                                                                | Automatisiert                                                                                                                    | Gerätetest           |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- | -------------------- |
| 1       | Gärten und Flächen als Baum (Schema v6); Navigation nach C1 (Übersicht · Garten · Kalender · Bestand), Einstellungen in der Kopfzeile | bestanden (Baum, Zyklen, Löschen mit Nachrücken, Migration, E2E offline)                                                         | im Gerätetest unten  |
| 2       | Anbaugruppen und Ereignisse; Aussaat bucht Bestand, Löschen bucht zurück; Keimquote aus Aussaaten; Aufteilen; Saatgut gewinnen (v7)   | bestanden (Buchung atomar, keine Doppelbuchung, gleichzeitiges Löschen auf zwei Geräten, Aufteilen, Sicherung, Migration, E2E)   | im Gerätetest unten  |
| 3       | Aufgaben mit festen Abläufen (C2), Kalender, Aussaatempfehlungen (C3), Übersicht „Heute“ (Schema v8)                                  | bestanden (Termine aus Keimdauer und Monaten, Erledigen einmalig auch auf zwei Geräten, Empfehlungen je Monat, E2E offline, axe) | im Gerätetest unten  |
| 4       | Abschluss: Leistungsmessung, Ergebnisse, Doku, Version 0.3.0                                                                          | bestanden (alle Prüfungen, Messung unten)                                                                                        | **Gerätetest offen** |

## Automatisierte Nachweise (Stand Abschluss)

- Vitest: 35 Dateien, 298 Tests bestanden, 1 übersprungen (Leistungsmessung, läuft nur auf Anforderung).
- Playwright (Desktop und Pixel 7): 79 bestanden, 3 übersprungen (einer nur für schmale Bildschirme, zwei Leistungsmessungen auf Anforderung). Enthält axe auf allen Seiten in Hell und Dunkel (neu: Anbau, Flächen, Kalender), Anbau und Kalender offline, Migration bis Schema v8.
- Typprüfung, ESLint, Prettier, Build mit Bundle-Prüfung (keine Geheimnisse).

## Leistung (Schritt 4)

Datenbestand aus 0.2 (500 Chargen, 5 000 Bewegungen, 200 Fotos zu je 400 KB) plus **20 Flächen**, **300 Anbaugruppen** (100 davon aus Chargen gesät), **3 000 Ereignisse**, **1 000 Aufgaben** (Termine 20 Tage zurück bis 40 Tage voraus; 354 davon am Stichtag fällig oder überfällig). Zusammen 10 351 Operationen, Sicherung 100 MB. Messung am 2026-12-08 auf dem Entwicklungsrechner (Windows 11, Chrome), wiederholbar wie in 0.2:

```
SEEDLY_PERF=1 SEEDLY_PERF_OUT=<Ordner> npx vitest run src/perf     # Logik, Sicherung, Abgleich (Node)
SEEDLY_PERF_OUT=<Ordner> npx playwright test performance           # Browser (nach npm run build)
```

**Im Browser** (echtes IndexedDB; „mobil“ = Pixel-7-Ansicht mit vierfach gedrosselter CPU; Zeiten einschließlich Aufwand von Playwright; in Klammern 0.2):

| Messung                                            | Desktop       | mobil (CPU ÷4) |
| -------------------------------------------------- | ------------- | -------------- |
| Sicherung (100 MB) einlesen und vollständig prüfen | 1,6 s (2,3 s) | 9,4 s (6,9 s)  |
| Wiederherstellen (alle Daten ersetzen)             | 2,9 s (2,4 s) | 5,7 s (8,6 s)  |
| Start bis Übersicht (mit „Heute“)                  | 0,7 s (1,2 s) | 1,6 s (3,9 s)  |
| Bestandsliste mit 500 Chargen                      | 0,1 s (0,2 s) | 0,7 s (2,1 s)  |
| Bestandsliste filtern                              | 0,2 s (0,1 s) | 0,5 s (1,0 s)  |
| Seite einer Charge                                 | 0,1 s (0,2 s) | 0,5 s (1,0 s)  |
| Charge mit Fotos bis zum ersten Vorschaubild       | 0,3 s (0,5 s) | 1,3 s (3,0 s)  |
| **Anbau mit 300 Gruppen**                          | 0,2 s         | 1,0 s          |
| **Seite einer Anbaugruppe**                        | 0,2 s         | 0,5 s          |
| **Kalender mit 1 000 Aufgaben (354 fällig)**       | 1,0 s         | 2,1 s          |
| Globale Suche                                      | 0,2 s (0,2 s) | 0,4 s (1,2 s)  |
| Sicherung exportieren (mit allen Fotos)            | 1,9 s (1,4 s) | 2,7 s (3,3 s)  |

Die Streuung zwischen den Läufen ist groß (mobil teils schneller als in 0.2 trotz mehr Daten); die Werte sind Anhaltspunkte, keine Bestehenskriterien.

**In Node** (fake-indexeddb, Datenbankzeiten nur Obergrenzen):

| Messung                                                       | Zeit          |
| ------------------------------------------------------------- | ------------- |
| Anbau laden (Gruppen, Ereignisse, Aufgaben)                   | 31 ms         |
| Anbau berechnen (Status und Anzahl aller Gruppen, Fälligkeit) | 10 ms         |
| Bestand laden / berechnen                                     | 34 ms / 6 ms  |
| Sicherung exportieren / einlesen und prüfen                   | 0,4 s / 0,7 s |
| Lokale Sicherung vor einer Migration (26 354 Zeilen)          | 0,8 s         |
| Erster Upload aller 10 351 Operationen (104 Pakete)           | 2,0 s         |
| Snapshot schreiben                                            | 0,5 s         |
| Beitritt über Snapshot + Nachholen                            | 0,3 s         |
| Beitritt ohne Snapshot (alle Operationen anwenden)            | 2,8 s         |
| Abgleich ohne neue Daten                                      | 0,2 s         |
| 200 Fotos hochladen / herunterladen und prüfen                | 3,0 s / 0,5 s |

**Bewertung:** Mit dem Datenbestand des Plans bleibt alles benutzbar; Desktop durchweg unter 3 s. Einziger spürbarer Punkt ist der Kalender, wenn sehr viele Aufgaben gleichzeitig fällig sind (354 im Test, alle mit Bedienelementen gezeichnet): 2 s auf dem gedrosselten Telefon. Realistisch sind eher 10–50 fällige Aufgaben; siehe Vorschlag 1. Kompaktierung (Risiko V4) ist weiter nicht nötig.

Bundle: Hauptdatei 769 KB (218 KB gzip; 0.2: 680/197 KB), CSS 10 KB. Belegter Speicher nach dem Wiederherstellen laut `navigator.storage.estimate()`: 32 MB.

## Abweichungen vom Plan und Vorschläge

Entschieden durch den Auftraggeber: C1–C3 wie vorgeschlagen. Vorschläge C4–C9 so umgesetzt, Widerspruch jederzeit möglich (Details in DECISIONS):

- **Storno mit Datum der Buchung:** Eine Gegenbuchung (auch beim Löschen einer Aussaat) trägt jetzt das Gartendatum und den Zeitstempel der stornierten Buchung, nicht den Tag des Stornierens. Nur so erzeugen zwei Geräte, die gleichzeitig dieselbe Buchung stornieren, genau eine Gegenbuchung.
- **Vorgaben der Abläufe** ohne Bibliothekswerte: Keimkontrolle Tag 7–21, Pikieren Tag 14 (spätestens 28) nach der Keimung, Auspflanzen frühestens 21 Tage nach dem Pikieren im Monat „Auspflanzen“, Ernte frühestens 30 Tage nach dem Auspflanzen im Monat „Ernte“. Ohne Monatsangabe entsteht keine Auspflanz- oder Ernteaufgabe.
- **Erledigen auf zwei Geräten:** ein Ereignis, eine Folgeaufgabe; abweichende Angaben (Datum, Anzahl) werden ohne Konfliktmeldung nach der letzten Änderung zusammengeführt.
- **Monatsansicht als Liste nach Tagen** statt Kalenderraster (zugänglicher, mobil lesbar); Wochenansicht später.
- **Ereignisse** sind nur in Datum und Notiz änderbar; Mengen durch Löschen und neu Erfassen. Buchungen aus dem Anbau sind im Verlauf der Charge gekennzeichnet.
- **Plan Schritt 2** nannte „Aussäen von der Pflanze aus“: umgesetzt über die Empfehlungen und die Adresse `#/garten?pflanze=<ref>`; ein eigener Knopf auf der Pflanzenseite fehlt noch (Vorschlag 3).

Vorschläge für später (keine Voraussetzung für die Freigabe, **[E]** = braucht Entscheidung):

1. Lange Abschnitte im Kalender kürzen (z. B. je Abschnitt die ersten 20, „alle anzeigen“), falls der Gerätetest den Kalender als träge zeigt. Gilt sinngemäß weiter für die Bestandsliste (Vorschlag 1 aus 0.2).
2. Folgeaufgaben-Vorgaben je Pflanze in der Bibliothek pflegbar machen (Pikier- und Abhärtezeit) **[E]**; Regeleditor bleibt für 0.4/0.7 vorgesehen.
3. Knopf „Aussäen“ auf der Seite einer Pflanze und Filter „nur Pflanzen mit Empfehlung“ in der Pflanzenliste.
4. Zusammenführen aufgeteilter Gruppen (F03, „als Entwurf“) und Mehrfachernte mit Summen je Saison.
5. Seiten nachladen (Code-Splitting): Die Hauptdatei wächst (+90 KB); noch kein Engpass.

## Gemeinsamer Gerätetest (Meilenstein 0.2 + 0.3 + 0.4)

Ablauf auf zwei Geräten mit Dropbox (z. B. Smartphone und PC), danach Wiederherstellen einer Sicherung auf einem weiteren Gerät oder in einem anderen Chrome-Profil. Bitte je Punkt „ok“ oder den Befund melden; bei Fehlern Einstellungen → Diagnose → „Bericht kopieren“ (enthält keine Zugangsdaten). Punkte 1–11 entsprechen Gerätetest B aus 0.2, angepasst an die neue Navigation; Teil C (ab Punkt 21) kommt aus 0.4 ([Plan](SEEDLY-0.4-PLAN.md)). Die Versionsangabe in Punkt 1 lautet dann `0.4.0`, die Sicherung „… → v“ nennt das letzte Schema.

**Teil A – aus 0.2**

1. **Update:** Installierte App öffnen, Update annehmen. Diagnose (Einstellungen-Symbol oben → Diagnose) zeigt `0.4.0`. Arbeitsbereiche und Dropbox-Verknüpfung sind noch da; unter Einstellungen → Lokale Sicherungen steht ein Eintrag „vor Aktualisierung v… → v11“.
2. **Pflanzen** (Bestand → Reiter „Pflanzen“): Suche „Paradeiser“ findet Tomate. Ein Feld überschreiben, danach zurücksetzen. Eigene Sorte unter einer Art anlegen.
3. **Bestand:** Lagerorte mit Unterort anlegen. Eine Charge mit Anfangsbestand anlegen, eine Entnahme buchen, die Entnahme stornieren (der Storno steht am Datum der Entnahme), die Charge umlagern, einen Keimtest erfassen.
4. **Offline:** Flugmodus, eine Charge anlegen und buchen, App neu laden (Daten bleiben), Netz an. Auf dem zweiten Gerät erscheint alles nach dem Abgleich.
5. **Gleichzeitig:** Beide Geräte offline, auf beiden von derselben Charge entnehmen, beide online. Beide Entnahmen sind auf beiden Geräten sichtbar; gegebenenfalls negativer Bestand mit Hinweis.
6. **Einkauf:** Mindestbestand setzen und unterschreiten. Die Übersicht zeigt „Nachkaufen“. Auf die Einkaufsliste setzen, „Gekauft und erfassen“: Es entsteht eine neue Charge.
7. **Fotos (Smartphone):** An einer Charge „Foto aufnehmen“ (Kamera) und „Bild auswählen“. Status „Wird gesendet (… %)“ → „In der Cloud gesichert“. Das zweite Gerät zeigt das Foto nach dem Abgleich. Während eines Uploads den Flugmodus einschalten, danach wieder aus: Der Upload setzt fort.
8. **Suche:** Mit der Lupe in der Kopfzeile nach einer Charge, einem Lagerort und einer Pflanze suchen.
9. **Sicherung:** Sicherung exportieren (Größe notieren). Auf einem anderen Gerät oder in einem anderen Chrome-Profil wiederherstellen; die Vorschau nennt die Zahl der Fotos. Danach ist alles da, Fotos, Anbau und Aufgaben inklusive. Ein Abgleich läuft ohne Fehler und ohne doppelte Buchungen oder Aufgaben.
10. **Darstellung:** Kurz Dunkel und Englisch ansehen; mobil die Navigation unten mit vier Punkten Übersicht · Garten · Kalender · Bestand, Einstellungen als Symbol oben.
11. **Gefühlte Geschwindigkeit:** Bestandsliste und Filtern auf dem Smartphone flüssig genug?

**Teil B – neu in 0.3**

12. **Flächen** (Garten → Reiter „Flächen“): Einen Garten mit zwei Beeten anlegen (eins mit Länge × Breite), ein Beet umbenennen, eins löschen (Unterflächen rücken nach oben).
13. **Aussaat aus der Charge:** An einer Stück-Charge „Aus dieser Charge aussäen“, Anzahl 20, „Nächste Schritte als Aufgaben anlegen“ angehakt. Die Charge zeigt 20 Stück weniger und im Verlauf „aus Anbau“.
14. **Folgeaufgaben:** An der neuen Anbaugruppe steht „Keimkontrolle“ mit Termin nach der Keimdauer der Pflanze. „Erledigen“ mit Anzahl gekeimt: Im Verlauf erscheint „Keimung“, die Gruppe zeigt die Keimquote, als nächste Aufgabe steht „Pikieren“.
15. **Kalender:** „Pikieren“ steht unter „Heute und anstehend“. Verschieben auf ein anderes Datum, danach überspringen und unter der Gruppe („Erledigt und übersprungen“) wieder öffnen. Eine eigene Aufgabe für heute anlegen: Sie erscheint in der Übersicht unter „Heute“.
16. **Empfehlungen:** Im Kalender zum März blättern: Für Saatgut im Bestand stehen Empfehlungen (z. B. Tomate „Aussaat drinnen“); mit „alle Pflanzen der Bibliothek zeigen“ werden es mehr. „Anbau beginnen“ öffnet das Formular mit vorgewählter Pflanze.
17. **Auspflanzen und Aufteilen:** An einer Gruppe „Auspflanzen“ in ein Beet erfassen (die Gruppe zeigt das Beet), danach 5 Pflanzen in eine neue Gruppe abteilen; Summen stimmen.
18. **Löschen mit Rückbuchung:** Die Aussaat aus Punkt 13 löschen: Die Charge hat wieder ihren alten Bestand, die offene Folgeaufgabe verschwindet.
19. **Zwei Geräte:** Auf beiden Geräten offline dieselbe offene Aufgabe erledigen, dann online. Nach dem Abgleich gibt es genau ein Ereignis und eine Folgeaufgabe, auf beiden Geräten gleich.
20. **Gefühlte Geschwindigkeit:** Anbau, Gruppe und Kalender auf dem Smartphone flüssig genug? (Bezug zu Vorschlag 1.)

**Teil C – neu in 0.4** (Ergebnisse und Messwerte: [RESULTS-0.4.md](RESULTS-0.4.md))

21. **Ablaufwerte** (Bestand → Pflanzen → Tomate): Die Pflanze zeigt „Pikieren nach 14 Tage“, „Auspflanzen nach 35 Tage“, „Erste Ernte nach 60 Tage“. „Pikieren nach“ auf 10 ändern. Bei einer neuen Tomaten-Vorkultur steht nach dem Erledigen der Keimkontrolle „Pikieren“ 10 Tage nach der Keimung.
22. **Feste Abläufe abschalten** (Kalender → Reiter „Regeln“): „Keimkontrolle nach der Aussaat“ abhaken. Eine neue Vorkultur legt dann gleich „Pikieren“ an statt der Keimkontrolle. Wieder einschalten. Das zweite Gerät zeigt nach dem Abgleich dieselbe Einstellung.
23. **Eigene Regel:** „Neue Regel“: Auspflanzen, alle Anbaugruppen, Aufgabe Gießen, regelmäßig, erstmals nach 0 Tagen, alle 3 Tage, bis Ernte. Eine Gruppe mit „Jungpflanzen setzen“ anlegen: Unter der Gruppe stehen die Gießtermine der nächsten 14 Tage. Heute „Gießen“ erledigen: Nur der heutige Termin ist erledigt, die späteren bleiben offen.
24. **Testlauf und Ausschalten:** Die Regel bearbeiten, im Testlauf die Gruppe wählen: Er zeigt dieselben Termine und speichert nichts. „Ausschalten“: Die offenen Gießtermine verschwinden; „Einschalten“ legt sie wieder an.
25. **Zwei Geräte:** Beide Geräte haben die Regel und sind online. Nach dem Abgleich erscheinen die Gießtermine auf beiden genau einmal.
26. **Von der Pflanze aus planen** (Bestand → Pflanzen → Tomate → „Anbau planen“): Die Seite „Planung“ (Garten → Reiter „Planung“) öffnet das Formular mit Tomate. 10 Pflanzen, Vorkultur, Termin heute, Charge mit 10 Korn wählen. Unter dem Formular steht „Saatgut: 22 Korn (Keimquote 70 % angenommen, Anwuchs 80 %, Reserve 20 %) · fehlen 12“. „Planen“.
27. **Bedarf und Einkaufsliste:** Unter „Bedarf und Bestand“ steht Tomate mit „fehlen 12“. „Auf die Einkaufsliste“: Bestand → Einkauf zeigt Tomate mit „ca. 12 Korn“. Mit einem Keimtest an der Charge (z. B. 9 von 10) sinkt der Bedarf beim nächsten Öffnen auf 17.
28. **Planaufgabe erledigen:** Kalender → „Heute“ zeigt „Vorkultur – Tomate · aus Planung“ mit dem Bedarf. „Erledigen“: Die Anzahl ist mit 22 vorbelegt; 8 eintragen und speichern. In der Planung steht der Eintrag auf „begonnen“ mit Link zur neuen Anbaugruppe; die Charge hat eine Entnahme von 8; die Keimkontrolle erscheint wie gewohnt.
29. **Nächstes Jahr:** „In Saison … übernehmen“ → „Ja, übernehmen“. Unter „Nächste Saison“ steht der Eintrag wieder als „geplant“ mit Termin ein Jahr später. Ein zweites Übernehmen meldet 0 Einträge. Einen Eintrag „Verwerfen“: Die Aufgabe ist übersprungen; „Wieder planen“ holt sie zurück.
30. **Zwei Geräte:** Einen Plan auf Gerät A anlegen, abgleichen; dieselbe Planaufgabe auf beiden Geräten offline mit verschiedener Anzahl erledigen, dann beide online abgleichen. Es gibt genau eine Anbaugruppe, ein Ereignis und eine Entnahme aus der Charge, auf beiden Geräten mit derselben Anzahl.
31. **Einzeln führen** (an einer Tomaten-Gruppe mit 4 Pflanzen, Karte „Einzelpflanzen“): „Anzahl Pflanzen“ ist mit 4 vorbelegt; „Einzeln führen“. Die Karte zeigt Nr. 1–4 und „4 leben · 0 verloren · 0 abgeschlossen“, die Gruppe weiter 4 Pflanzen.
32. **Verlust und Rücknahme:** „Ereignis erfassen“ → Verlust: Es erscheint die Auswahl der Pflanzen statt einer Anzahl; Nr. 2 wählen, „Erfassen“. Die Gruppe zeigt 3 Pflanzen, Nr. 2 „verloren seit …“. Den Verlust im Verlauf löschen: wieder 4 Pflanzen.
33. **Ereignis für einzelne Pflanzen:** Gießen, „Gilt für: einzelne Pflanzen“, Nr. 1 wählen. Im Verlauf steht „Gießen · für Nr. 1“; eine offene Gieß-Aufgabe der Gruppe bleibt offen. Dasselbe mit allen lebenden Pflanzen gewählt gilt für die ganze Gruppe und erledigt die Aufgabe.
34. **Pflanzenseite und Aufteilen:** Nr. 1 öffnen, „Bearbeiten“: Name „Ochsenherz“, eigene Fläche wählen, speichern; „Ereignis für diese Pflanze“ → Schnitt. Zurück an der Gruppe: „Aufteilen“ zeigt die Pflanzen zur Auswahl; Nr. 4 mit einem Beet abteilen. Die neue Gruppe hat 1 Pflanze (Nr. 4), die alte 3 (oder 2 nach Punkt 32). Die neue Gruppe löschen: Nr. 4 ist wieder in der alten Gruppe.
35. **Zwei Geräte:** Dieselbe Gruppe offline auf Gerät A mit 4, auf Gerät B mit 5 Pflanzen einzeln führen, dann online abgleichen: Auf beiden Geräten gibt es Nr. 1–5 genau einmal. Auf A Nr. 3 löschen, auf B gleichzeitig Nr. 2 als Verlust erfassen: Nach dem Abgleich zeigen beide Geräte dieselbe Anzahl.
36. **Etiketten von der Gruppe aus** (Gruppe aus Punkt 31 → „Etikett drucken“): Garten → „Etiketten“ öffnet sich mit der Gruppe und ihren Pflanzen; die Vorschau zeigt den Bogen 70 × 37 mm mit QR-Codes. Vorlage und Angaben wechseln: Die Vorschau folgt sofort; nach dem Neuladen ist die Wahl noch da.
37. **Druck:** „Drucken“ → im Druckdialog A4, Skalierung 100 %, keine Ränder, Kopf- und Fußzeilen aus. Auf dem Papier (oder als PDF) stehen nur die Etiketten; ein Etikett misst nachgemessen 70 × 37 mm bzw. 50 × 30 mm. Bitte Drucker und Browser notieren.
38. **QR mit der Handykamera:** Den gedruckten Code mit der Kamera-App scannen: Seedly öffnet die Seite der Gruppe bzw. Pflanze (installierte App oder Browser). Ein Code einer Charge führt zur Charge, eines Lagerorts zum Bestand an diesem Ort.
39. **Anderer Arbeitsbereich und fremdes Gerät:** Einen Code aus Arbeitsbereich A scannen, während B aktiv ist: Seedly wechselt zu A. Auf einem Gerät ohne diesen Arbeitsbereich erscheint „Auf diesem Gerät nicht vorhanden“.
40. **Lange Abschnitte im Kalender:** Gibt es in einem Abschnitt („Überfällig“, „Heute“, „Nächste 14 Tage“) mehr als 30 Aufgaben (z. B. mit der täglichen Regel aus Punkt 23 an mehreren Gruppen), zeigt der Kalender zuerst 30 und darunter „Alle n anzeigen“. Aufklappen und wieder zuklappen; der Kalender bleibt dabei flüssig.

## Freigabe

Offen. Nach dem Gerätetest am Ende von 0.4: Befunde beheben oder als Vorschlag aufnehmen, dann Freigabe von 0.2, 0.3 und 0.4 durch den Auftraggeber.
