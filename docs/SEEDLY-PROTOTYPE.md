# Phase 0 – technischer Machbarkeitsnachweis
## Auftrag
Kleine Test-PWA statt Produktimplementierung. Minimalmodell: Arbeitsbereich, Charge, Bestandsbewegung, Notiz, Anhang. Zwei Geräte und zwei unabhängige Google-Konten; reale GitHub-Pages-URL. Testdaten statt privater Gartendaten. Auftraggeber stellt Repository/Pages und OAuth-Konfiguration bereit. Keine Secrets committen.

| ID | Versuch | Akzeptanzkriterium |
|---|---|---|
| P01 | Statischer Build und Deployment | Pages-Unterpfad, Reload, Navigation und Assets funktionieren; kein Backend |
| P02 | Installation PC und Smartphone | Installation bzw. dokumentierte Browseralternative; nach erstem Laden offline starten |
| P03 | IndexedDB | Offline erstellen, bearbeiten, löschen; Neustart erhält Daten; Transaktion mit Outbox atomar |
| P04 | Update/Migration | Neue App-Version übernimmt alte Daten; fehlgeschlagene Migration verliert nichts |
| P05 | OAuth | Anmeldung, Abbruch, abgelaufenes Token, erneute Autorisierung; keine Secrets im Bundle |
| P06 | Drive Scope | Ordner anlegen, Dateien lesen/schreiben; zweites Konto wählt freigegebenen Ordner; fremd erstellte Operationsdateien zugänglich; Scope dokumentiert |
| P07 | Gerätesync | A erstellt Daten, B lädt sie; B ändert, A erhält Änderung; gleiche Daten nach Sync |
| P08 | Offline parallel | Ausgang 100, A -20, B +50; nach beliebiger Reihenfolge beide 130 |
| P09 | Wiederholung | Upload-/Download-Abbruch und erneuter Versuch; jede Operation genau einmal fachlich wirksam |
| P10 | Konflikte | Gleiches Feld, Löschung vs. Bearbeitung, konkurrierende Entnahmen, doppelter Abschluss: sichtbar, kein stiller Verlust |
| P11 | Freigaben | Zweites Konto als Bearbeiter und Betrachter; Schreibversuch als Viewer scheitert; Entzug erkannt, lokale Daten verbleiben erklärt |
| P12 | Anhänge | Foto offline aufnehmen, später übertragen; Hash stimmt, Abbruch wiederholbar |
| P13 | Snapshot | Neues Gerät lädt Snapshot plus Folgeoperationen; identischer Zustand, keine fehlende Historie |
| P14 | Backup | Export, lokale DB löschen im Test, Import; Daten und Anhänge vollständig wiederhergestellt |
| P15 | Fehler | Quota, 429/5xx, Offline, ungültige Daten, mehrere Tabs; verständliche Meldung, Outbox bleibt erhalten |
| P16 | Grenzen | Geschlossene App, Tokenablauf, Browser-Speicherverhalten und Hintergrundsync auf Zielgeräten dokumentieren |

## Durchführung
Automatisierte Unit-/Integrationstests für Sync mit Fake-Provider; echte Drive-Tests manuell mit zwei Konten. Browser/OS, Build-Commit, OAuth-Scope, Schritte, Soll/Ist, Ergebnis, Nachweis und Fehler je Test dokumentieren. Keine Zugangsdaten in Screenshots. Geräte und Konten sind externe Voraussetzungen, Claude darf Erfolg nicht simulieren.
## Freigabekriterien
P01–P15 bestanden oder ausdrücklich akzeptierte Abweichung; P16 dokumentiert. Besonders P06 ist Architektur-Gate: falls drive.file nicht genügt, alternative Freigabestrategie/Scope mit Nutzer abstimmen; keine stillschweigende Vollzugriffsanforderung. Wenn Zusammenarbeit nicht tragfähig, zunächst Local/Personal Mode und alternative Provider diskutieren. Architektur, Datenformat und Risiken aktualisieren. Auftraggeber gibt Produktentwicklung ausdrücklich frei.
## Ergebnisdatei
PROTOTYPE-RESULTS.md mit Tabelle ID, Datum, Umgebung, Ergebnis (offen/bestanden/fehlgeschlagen), Nachweis, Restproblem, Entscheidung. Derzeit alle Tests offen.
