# Version 0.5 – Ergebnisse

Stand: 2026-12-17 (in Arbeit). Grundlage: [SEEDLY-0.5-PLAN.md](SEEDLY-0.5-PLAN.md). Ergebnis je Schritt: offen / bestanden / fehlgeschlagen. Einzelheiten zu jeder Umsetzung: [SEEDLY-DECISIONS.md](SEEDLY-DECISIONS.md).

**Freigabe 0.5: offen.** Sie folgt nach dem Gerätetest am Ende von 0.5. Offen sind außerdem der gemeinsame Gerätetest 0.2–0.4 ([RESULTS-0.3.md](RESULTS-0.3.md)) und der lokal zu langsame E2E-Test „zwei Geräte …“ (Abgleich, Desktop).

## Schritte

| Schritt | Inhalt                                                                             | Automatisiert                                                                                                          | Gerätetest |
| ------- | ---------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- | ---------- |
| 1       | Tagebuch mit Fotos, Zeitleiste mit den Ereignissen des Anbaus, Filter (Schema v12) | bestanden (Reihenfolge, Filter, gelöschte Bezüge, zwei Geräte mit Fotos, Migration v11→v12 mit Foto aus 0.4, E2E, axe) | Punkte 1–5 |
| 2       | Ernte mit Qualität, Verwendung und kg; Messwerte                                   | offen                                                                                                                  | offen      |
| 3       | Statistik                                                                          | offen                                                                                                                  | offen      |
| 4       | Saisonrückblick                                                                    | offen                                                                                                                  | offen      |
| 5       | Abschluss: Leistungsmessung, Doku, Version 0.5.0                                   | offen                                                                                                                  | offen      |

## Gerätetest 0.5

Auf dem Handy (installierte App) und einem zweiten Gerät, beide mit demselben Arbeitsbereich und Dropbox verbunden. Ergebnis je Punkt mit Gerät und Browser notieren.

1. **Eintrag mit Foto an einer Gruppe** (Garten → eine Anbaugruppe → Karte „Tagebuch“ → „Eintrag schreiben“): Das Tagebuch öffnet sich mit dem Formular, „Bezug“ ist die Gruppe. Offline einen Text schreiben, „Foto aufnehmen“ (Kamera öffnet sich), dazu ein Bild aus der Galerie, „Speichern“. Meldung „Eintrag mit 2 Foto(s) gespeichert.“; die Zeitleiste zeigt den Eintrag mit beiden Vorschaubildern und darunter die Ereignisse der Gruppe (z. B. Aussaat).
2. **Filter:** „Bezug“ auf „Alles“, dann auf ein Beet: Es erscheinen Einträge des Beets, der Gruppen darauf und deren Ereignisse. „Von“ und „Bis“ auf einen Tag ohne Einträge: „0 Einträge und Ereignisse“. „Filter zurücksetzen“.
3. **Eintrag ändern und löschen:** Den Eintrag „Öffnen“, „Bearbeiten“, Text ändern, speichern; ein weiteres Foto hinzufügen. App schließen und wieder öffnen: alles da. „Eintrag löschen“ → „Ja, löschen“: zurück im Tagebuch, der Eintrag und seine Fotos sind weg.
4. **Gelöschter Bezug:** Einen Eintrag an einem Beet schreiben, dann das Beet löschen (Garten → Flächen). Im Tagebuch steht der Eintrag weiter, als Bezug „Beet … (gelöscht)“.
5. **Zwei Geräte:** Auf Gerät A einen Eintrag mit Foto schreiben, abgleichen. Gerät B zeigt den Eintrag nach dem Abgleich, das Foto nach dem Laden („Wird beim nächsten Abgleich geladen“ verschwindet). Auf beiden Geräten offline demselben Eintrag je ein Foto hinzufügen, dann online abgleichen: Der Eintrag hat auf beiden Geräten beide Fotos.

## Freigabe

Offen.
