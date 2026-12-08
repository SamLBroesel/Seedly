# Version 0.2 – Ergebnisse

Stand: 2026-12-08. Grundlage: [SEEDLY-0.2-PLAN.md](SEEDLY-0.2-PLAN.md). Ergebnis je Schritt: offen / bestanden / fehlgeschlagen. Gerätetests führt der Auftraggeber durch (Android-Smartphone und -Tablet mit Chrome, PC mit Windows/Chrome, GitHub Pages unter `samlbroesel.github.io/Seedly/`). Keine Zugangsdaten in Nachweisen. Einzelheiten zu jeder Umsetzung: [SEEDLY-DECISIONS.md](SEEDLY-DECISIONS.md).

**Freigabe 0.2: offen** (nach Gerätetest B, siehe unten).

## Schritte

| Schritt | Inhalt                                                                                                                   | Automatisiert                                                                                                    | Gerätetest                             |
| ------- | ------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------- | -------------------------------------- |
| 1       | Pflanzenbibliothek: Startliste (88 Einträge), Überschreibung je Feld, eigene Arten/Sorten, Kategorien, Suche (Schema v2) | bestanden (Vererbung, Überschreiben, Zurücksetzen, Bibliotheks-Update, Konflikte über zwei Geräte; E2E offline)  | in Gerätetest B                        |
| 2       | Bestand: Lagerorte als Baum, Chargen, unveränderliche Bewegungen mit Storno, Keimtests (Schema v3)                       | bestanden (Invarianten, gleichzeitige Entnahmen, Umlagern vs. Löschen, Zyklen, Migration, E2E)                   | Gerätetest A entfällt; in Gerätetest B |
| 3a      | Haltbarkeit, Mindestbestand je Charge oder Pflanze, Einkaufsliste, Übersicht „Bestand im Blick“ (Schema v4)              | bestanden                                                                                                        | in Gerätetest B                        |
| 3b      | Globale Suche über Pflanzen, Chargen und Lagerorte                                                                       | bestanden (Umlaute, Synonyme, mehrere Wörter)                                                                    | in Gerätetest B                        |
| 3c      | Fotos an Chargen: Verkleinerung, wiederaufnehmbarer Upload, geprüfter Download; Sicherung Formatversion 3 (Schema v5)    | bestanden (Abbruch und Fortsetzen, verfälschter Inhalt, zweiter Arbeitsbereich, Sicherung mit Fotos im Rundlauf) | in Gerätetest B                        |
| 4       | Abschluss: Leistungsmessung, Ergebnisse, Doku nachgeführt, Version 0.2.0                                                 | bestanden (alle Prüfungen, Messung unten)                                                                        | **Gerätetest B offen**                 |

## Automatisierte Nachweise (Stand Abschluss)

- Vitest: 32 Dateien, 266 Tests bestanden, 1 übersprungen (Leistungsmessung, läuft nur auf Anforderung).
- Playwright (Desktop und Pixel 7, lokal Chrome, in CI Chromium): 71 bestanden, 3 übersprungen (einer nur für schmale Bildschirme, zwei Leistungsmessungen auf Anforderung). Enthält axe auf allen Seiten in Hell und Dunkel, Offline-Erfassung, Fotos offline, zwei Geräte über simulierte Dropbox-API, Sicherung mit Fotos im Rundlauf, Migration bis Schema v5.
- Typprüfung, ESLint, Prettier, Build mit Bundle-Prüfung (keine Geheimnisse).

## Leistung (Schritt 4)

Datenbestand wie im Plan: 1 Arbeitsbereich, 30 Lagerorte (zwei Ebenen), **500 Chargen**, **5 000 Bewegungen**, 100 Keimtests, 60 Mindestbestände, 40 Einkaufseinträge, **200 Fotos zu je 400 KB** (zusammen 80 MB; realistische Größe nach der Verkleinerung). Zusammen 5 931 Operationen. Messung am 2026-12-08 auf dem Entwicklungsrechner (Windows 11, Chrome). Wiederholbar:

```
SEEDLY_PERF=1 SEEDLY_PERF_OUT=<Ordner> npx vitest run src/perf     # Logik, Sicherung, Abgleich (Node)
SEEDLY_PERF_OUT=<Ordner> npx playwright test performance           # Browser (nach npm run build)
```

**Im Browser** (echtes IndexedDB; „mobil“ = Pixel-7-Ansicht mit vierfach gedrosselter CPU als Näherung an ein Mittelklasse-Telefon; Zeiten einschließlich Aufwand von Playwright):

| Messung                                           | Desktop | mobil (CPU ÷4) |
| ------------------------------------------------- | ------- | -------------- |
| Sicherung (88 MB) einlesen und vollständig prüfen | 2,3 s   | 6,9 s          |
| Wiederherstellen (alle Daten ersetzen)            | 2,4 s   | 8,6 s          |
| Start bis Übersicht mit „Bestand im Blick“        | 1,2 s   | 3,9 s          |
| Bestandsliste mit 500 Chargen                     | 0,2 s   | 2,1 s          |
| Bestandsliste filtern                             | 0,1 s   | 1,0 s          |
| Seite einer Charge                                | 0,2 s   | 1,0 s          |
| Charge mit Fotos bis zum ersten Vorschaubild      | 0,5 s   | 3,0 s          |
| Globale Suche                                     | 0,2 s   | 1,2 s          |
| Sicherung exportieren (mit allen Fotos)           | 1,4 s   | 3,3 s          |

**Logik und Abgleich** (Node mit fake-indexeddb, das deutlich langsamer als ein Browser-IndexedDB ist; Datenbankzeiten sind Obergrenzen, Abgleich gegen simulierte Ablage ohne Netzlaufzeit):

| Messung                                                         | Zeit          |
| --------------------------------------------------------------- | ------------- |
| Bestand laden (alle Tabellen des Arbeitsbereichs)               | 83 ms         |
| Bestand berechnen (500 Chargen, Baum, Mindestbestände)          | 13 ms         |
| Globale Suche                                                   | 7 ms          |
| Sicherung exportieren / einlesen und prüfen                     | 0,4 s / 0,6 s |
| Lokale Sicherung vor einer Migration (13 194 Zeilen, mit Fotos) | 0,8 s         |
| Erster Upload aller 5 931 Operationen (60 Pakete)               | 1,7 s         |
| Snapshot schreiben                                              | 0,3 s         |
| Beitritt über Snapshot + Nachholen                              | 0,2 s         |
| Beitritt ohne Snapshot (alle Operationen anwenden)              | 3,8 s         |
| Abgleich ohne neue Daten                                        | 0,4 s         |
| 200 Fotos hochladen / herunterladen und prüfen                  | 7,0 s / 0,8 s |

Netzlaufzeiten zu Dropbox kommen auf dem Gerät hinzu: Je Paket und je Foto mindestens ein Aufruf (Fotos in Teilen zu 256 KiB); 200 Fotos sind bei mobiler Verbindung eine Sache von Minuten. Das läuft im Hintergrund des geöffneten Fensters und setzt nach Abbruch fort.

**Befund und Korrektur:** Der erste Upload dauerte in der Messung zunächst 74 s statt 1,7 s. Ursache: Die eigenen Operationen wurden mit Dexie-`filter()` gelesen, das Eintrag für Eintrag über einen Cursor läuft; die Outbox behält hochgeladene Einträge. Jetzt per `getAll` und Filter in JavaScript; die Prüfung „schon hochgeladen“ bricht beim ersten Treffer ab. Wirkung im Browser geringer als in fake-indexeddb, aber mit wachsender Outbox spürbar.

**Bewertung:** Mit dem Datenbestand des Plans bleibt alles benutzbar, Desktop durchweg unter 2,5 s. Auf einem langsamen Telefon sind die Bestandsliste (2 s) und das Filtern (1 s je Eingabe) spürbar; Ursache ist das vollständige Zeichnen aller 500 Zeilen und die Neuberechnung des ganzen Bestands auf jeder Bestandsseite. Kompaktierung (Risiko V4) ist noch nicht nötig: Der Beitritt über Snapshot dauert unter 1 s, ohne Snapshot 4 s.

Bundle: Hauptdatei 680 KB (197 KB gzip), CSS 10 KB; alles wird für den Offline-Betrieb vorab geladen. Belegter Speicher laut `navigator.storage.estimate()` nach dem Wiederherstellen: 18 MB (Chrome rundet und rechnet Blobs gesondert; die Zahl ist nur ein Anhaltspunkt).

## Abweichungen vom Plan und Vorschläge

Entschieden durch den Auftraggeber: B1–B4 wie vorgeschlagen (Startbibliothek, Fotos an Chargen, Mengenarten, Navigation mit vier Hauptpunkten); Gerätetest A entfällt, geprüft wird in Gerätetest B.

So umgesetzt (Vorschläge B5–B9 und Details aus der Umsetzung, Widerspruch jederzeit möglich; Details in DECISIONS):

- Felder der Bibliothek wie B5; Überschreibung je Feld mit Zurücksetzen (B6); Suche ohne Groß-/Kleinschreibung und Akzente über Namen, Synonyme, botanische Namen (B7).
- Mindestbestand je Charge oder je Pflanze; „gekauft und erfassen“ legt eine Charge (1 Tüte) an (B8). Haltbarkeit aus Packungsangabe oder Erntejahr + Haltbarkeit der Art (B9).
- Negativer Bestand wird angezeigt, Buchungen auf gleichzeitig gelöschte Chargen bleiben erhalten; ein Zyklus im Lagerortbaum durch gleichzeitiges Verschieben wird an der kleinsten ID aufgelöst.
- Fotos: Löschen entfernt nur die Metadaten (Inhalt bleibt lokal und in Dropbox, Entscheidung Phase 0); Übertragungszustand je Arbeitsbereich.

Vorschläge für später (keine Voraussetzung für die Freigabe, **[E]** = braucht Entscheidung):

1. Bestandsliste schrittweise zeichnen (z. B. erste 100, „mehr anzeigen“) und das Filtern entkoppeln, falls Gerätetest B die Liste als träge zeigt.
2. Seiten nachladen (Code-Splitting), sobald die Hauptdatei weiter wächst; derzeit kein Engpass.
3. Sicherung streamen statt ganz im Speicher (bei sehr vielen Fotos); lokale Sicherung vor Migration ohne Fotoinhalte oder mit Hinweis auf den Platzbedarf **[E]**.
4. Aufräumen alter Outbox-Einträge und lokaler Sicherungen.

## Grenzen auf Zielgeräten (Fortschreibung aus RESULTS-0.1)

Unverändert gegenüber 0.1 bis auf:

| #   | Grenze            | Erwartung in 0.2                                                                                                                                    | Prüfung                                      | Beobachtet |
| --- | ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------- | ---------- |
| G5  | Speicher-Eviction | Fotos vergrößern den lokalen Bestand deutlich; Rückweg weiterhin Dropbox (Fotos inklusive) oder `.seedly`-Sicherung mit Fotos.                      | Einstellungen → Speicher nach Fotos notieren | offen      |
| G8  | Kamera            | „Foto aufnehmen“ öffnet die Kamera über das Dateifeld; öffnet sie sich nicht, erscheint nach 2 s ein Hinweis auf „Bild auswählen“ (Befund Phase 0). | Gerätetest B, Punkt 7                        | offen      |

## Gerätetest B (Meilenstein)

Ablauf auf zwei Geräten mit Dropbox (z. B. Smartphone und PC), danach Wiederherstellen einer Sicherung auf einem weiteren Gerät oder in einem anderen Chrome-Profil. Bitte je Punkt „ok“ oder den Befund melden; bei Fehlern Einstellungen → Diagnose → „Bericht kopieren“ (enthält keine Zugangsdaten).

1. **Update:** Installierte App öffnen, Update annehmen. Diagnose zeigt `0.2.0`. Arbeitsbereiche und Dropbox-Verknüpfung aus 0.1 sind noch da; unter Einstellungen → Lokale Sicherungen steht ein Eintrag „vor Aktualisierung v1 → v5“.
2. **Pflanzen:** Suche „Paradeiser“ findet Tomate. Ein Feld überschreiben, danach zurücksetzen. Eigene Sorte unter einer Art anlegen.
3. **Bestand:** Lagerorte mit Unterort anlegen. Eine Charge mit Anfangsbestand anlegen, eine Entnahme buchen, die Entnahme stornieren, die Charge umlagern, einen Keimtest erfassen.
4. **Offline:** Flugmodus, eine Charge anlegen und buchen, App neu laden (Daten bleiben), Netz an. Auf dem zweiten Gerät erscheint alles nach dem Abgleich.
5. **Gleichzeitig:** Beide Geräte offline, auf beiden von derselben Charge entnehmen, beide online. Beide Entnahmen sind auf beiden Geräten sichtbar; gegebenenfalls negativer Bestand mit Hinweis.
6. **Einkauf:** Mindestbestand setzen und unterschreiten. Die Übersicht zeigt „Nachkaufen“. Auf die Einkaufsliste setzen, „Gekauft und erfassen“: Es entsteht eine neue Charge.
7. **Fotos (Smartphone):** An einer Charge „Foto aufnehmen“ (Kamera) und „Bild auswählen“. Status „Wird gesendet (… %)“ → „In der Cloud gesichert“. Das zweite Gerät zeigt das Foto nach dem Abgleich. Während eines Uploads den Flugmodus einschalten, danach wieder aus: Der Upload setzt fort.
8. **Suche:** Mit der Lupe in der Kopfzeile nach einer Charge, einem Lagerort und einer Pflanze suchen.
9. **Sicherung:** Sicherung exportieren (Größe notieren). Auf einem anderen Gerät oder in einem anderen Chrome-Profil wiederherstellen; die Vorschau nennt die Zahl der Fotos. Danach ist alles da, Fotos inklusive. Ein Abgleich läuft ohne Fehler und ohne doppelte Buchungen.
10. **Darstellung:** Kurz Dunkel und Englisch ansehen, mobil die Navigation unten (vier Punkte).
11. **Gefühlte Geschwindigkeit:** Bestandsliste und Filtern auf dem Smartphone flüssig genug? (Bezug zu Vorschlag 1.)

## Freigabe

Offen. Auf Wunsch des Auftraggebers (2026-12-08) wird Gerätetest B zusammen mit dem Gerätetest am Ende von 0.3 durchgeführt ([SEEDLY-0.3-PLAN.md](SEEDLY-0.3-PLAN.md)); danach Befunde beheben oder als Vorschlag aufnehmen und Freigabe beider Versionen. Die gemeinsame Checkliste (Punkte 1–11 = Gerätetest B, angepasst an die Navigation aus 0.3) steht in [RESULTS-0.3.md](RESULTS-0.3.md).
