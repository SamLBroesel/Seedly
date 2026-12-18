# Synchronisierung (Entwurf, Phase 0 validiert)

Lokale DB ist Arbeitskopie. Cloud dient Austausch und Sicherung, nicht als transaktionale Datenbank. Keine komplette SQLite-/JSON-Datei bei jeder Änderung überschreiben.

## Struktur

Seedly/Workspaces/<workspaceId>/workspace.json, Operations/, Snapshots/, Attachments/, Backups/. Normale Drive-Ordner für Freigaben; appDataFolder nicht für gemeinsame Daten. Profil privat getrennt. Ordner-ID statt Name als Identität; Drive erlaubt doppelte Namen.

## Protokoll

Operation mit operationId, workspaceId, deviceId, actorId, entityType, entityId, action, schemaVersion, timestamp, baseVersion bzw. kausalen Metadaten, payload. Lokale Änderung und Outbox atomar speichern. Unveränderliche Operationspakete hochladen, unbekannte Operationen herunterladen, validieren und idempotent anwenden. Wiederholungen nach Netzfehler dürfen keine Doppelbuchungen erzeugen. Geräteuhren nicht als alleinige Konfliktordnung nutzen. Pagination, Rate Limits, Backoff, abgelaufene Tokens, fehlende Berechtigungen und teilweise Uploads behandeln. Sync bei Start, Rückkehr online, manueller Aktion und aktiver Nutzung; kein garantierter Hintergrundsync.

## Konflikte

Bestandsbewegungen additiv (100-20+50=130); negativer Bestand bei konkurrierender Entnahme sichtbar klären, keine Buchung verlieren. Tagebuch/Fotos zusammenführen. Verschiedene Felder zusammenführen, gleiches Feld bei konkurrierender Änderung Konflikt anzeigen. Aufgabenabschluss und Folgebuchung deduplizieren. Gartenplan-Geometrie und Löschen-vs-Bearbeiten explizit klären. Persönliche Einstellungen ggf. letzte Änderung nach definierter Ordnung. Berechtigungen durch Drive bestimmt. Löschmarkierungen verhindern Wiederauferstehung.

## Snapshots und Anhänge

Snapshots enthalten Schema und nachvollziehbaren Operationsstand; neues Gerät lädt Snapshot und fehlende Operationen. Keine automatische Löschung alter Logs bis sichere Kompaktierung und Wiederanbindung lange offline befindlicher Geräte nachgewiesen. Anhänge separat mit Hash/Größe/Typ; fehlende Uploads sichtbar, Wiederaufnahme und Integritätsprüfung. Backup unabhängig von Sync; vollständiger Export mit Manifest, Daten, Anhängen und Version. Import validieren, Vorschau, Konfliktstrategie, atomare Wiederherstellung soweit möglich.

## Offene Punkte

Geprüft 2026-12-07 (P06): `drive.file` erlaubt keinen Zugriff eines zweiten Kontos auf Dateien in einem freigegebenen Ordner. Drive dient daher zunächst nur dem Personal Cloud Mode (ein Konto, mehrere Geräte); Shared Workspace Mode wird später mit einem anderen Provider (bevorzugt Dropbox) oder Verfahren umgesetzt, kein voller `drive`-Scope. Die Ordnerstruktur oben gilt für den Personal Mode. Entscheidung 2026-12-07: Der Sync-Nachweis in Phase 0 erfolgt zuerst mit Dropbox (App-Ordner); dort sind Konflikterkennung beim Anlegen, bedingtes Überschreiben per Revision und ein Änderungscursor verfügbar (siehe PROTOTYPE-RESULTS.md). Paketgröße, Cursor, Kausalmodell, Snapshot-Koordination, Konflikt-UI und Speichergrenzen im Prototyp bestimmen. Kein Anspruch auf Echtzeit oder starke globale Konsistenz.

## Stand nach Phase 0 (2026-12-08, im Prototyp umgesetzt und getestet)

- Ablage (Dropbox App-Ordner, Wurzel `/Seedly`): `Workspaces/<ws>/Operations/<deviceId>/<von10>-<bis10>.json` (unveränderliche Pakete, Anlegen ohne Überschreiben, 409 = schon da), `Workspaces/<ws>/snapshot.json` (bedingt per Revision überschrieben), `Workspaces/<ws>/Attachments/<sha256>` (inhaltsadressiert). Kein `workspace.json`, kein `Snapshots/`-Ordner (Abweichung von der Struktur oben).
- Operation: UUIDv7, `batchId`, `deviceId`, lückenlose `deviceSeq` je Gerät und Arbeitsbereich, HLC, Feld-Basisversionen (`base`), `schemaVersion` mit Anheben alter Nutzlasten. Cursor je fremdem Gerät; Anwenden idempotent (`appliedOps`), in Transaktionen zu 25 Operationen; fehlende Voraussetzungen werden zurückgestellt, ungültige Dateien in Quarantäne (erneute Prüfung nach App-Update).
- Konfliktregeln (freigegeben): spätere HLC gewinnt je Feld; sichtbare Felder erzeugen Konflikteintrag; Löschen gewinnt gegen Bearbeiten; doppelter Aufgabenabschluss ergibt genau eine Entnahme.
- Beitritt: erstes Gerät legt an, weitere treten bei (Snapshot + Folgeoperationen); keine automatische Zusammenführung lokaler Arbeitsbereiche.
- Anhänge: Metadaten als Operation, Inhalt per Upload-Sitzung in 256-KiB-Teilen mit gespeichertem Versatz; SHA-256 und Größe beim Herunterladen geprüft.
- Wiederholung bei 429/5xx/Netz mit Backoff und Jitter; Sperre über Web Locks; Abgleich nur im sichtbaren Fenster.
- Sicherung: Datei `.seedly` (eigenes Containerformat), Wiederherstellung als neues Gerät (neue `deviceId`, Cursor für das alte Gerät, nicht übertragene Operationen neu gesendet).
- Offen: Kompaktierung alter Pakete, Sperre für gleichzeitige Erstanlage, Shared Mode, zweiter Provider (Google Drive) über dieselbe Schnittstelle.

## Stand 0.4 (2026-12-09, Produkt)

Nutzlast-Schema 5 (3 mit Schritt 1, 4 mit Schritt 2, 5 mit Schritt 3: Einzelpflanzen, Ereignisse mit `plantIds`); ab 0.5 Schritt 1 Nutzlast-Schema 6 (Tagebucheinträge, Fotos mit `entryId`), ab 0.5 Schritt 2 Nutzlast-Schema 7 (Ernte mit `quality`, `use` und Einheit `kilogram`; Messwerte `measurements` im Eintrag), ab 0.5 Schritt 3 Nutzlast-Schema 8 (Charge mit `manufacturerGermination`, ein Konfliktfeld wie die übrigen Angaben). **Tagebuch:** Text, Datum, Bezug und Messwerte eines Eintrags werden feldweise zusammengeführt, gleichzeitige Änderung desselben Felds ist ein Konflikt; der Bezug (Art und ID) ist ein Feld, damit nie ein unpassendes Paar entsteht, ebenso die Liste der Messwerte. **Ernte:** Qualität und Verwendung sind eigene Konfliktfelder am Ereignis; Mengen bleiben unveränderlich (löschen und neu erfassen). Fotos an einem Eintrag sind eigene Anhänge: Fotos von zwei Geräten bleiben beide erhalten. **Einzelpflanzen** haben aus Gruppe und Nummer abgeleitete IDs; gleichzeitiges „einzeln führen“ auf zwei Geräten ergibt dieselben Pflanzen. Ihr Status (verloren, abgeschlossen) wird aus Ereignissen berechnet, nicht gespeichert. **Unveränderliche Entitäten mit derselben ID** (abgeleitete IDs, z. B. die Buchung eines Anbau-Ereignisses): Weichen die Fassungen zweier Geräte ab, gewinnt auf allen Geräten die später angelegte, bei Gleichstand die nach Inhalt größere; gleiche Fassungen bleiben unberührt. **Regel für neue Felder an bestehenden, änderbaren Entitäten:** optional ohne Standardwert (`.nullable().optional()`), fehlend = nicht angegeben. Kein `.default()`: Der Abgleich leitet für Änderungen ein Teilschema ab (`partial()`), und Zod setzt Standardwerte auch dort ein – eine Teiländerung würde sonst Felder des anderen Geräts überschreiben. Ausnahme: unveränderliche Entitäten (z. B. Bewegungen) und die mitgelieferte Startbibliothek. Automatisch erzeugte Aufgaben (feste Abläufe, Regeln) haben abgeleitete IDs; zwei Geräte erzeugen dieselbe Aufgabe, der Abgleich führt sie zusammen.

## Stand nach 0.2 (2026-12-08, Produkt)

- Neue Arten laufen ohne Änderung am Verfahren über die Registrierung. Bewegungen sind unveränderlich und additiv: gleichzeitige Entnahmen bleiben beide erhalten (negativer Bestand sichtbar), Storno ist eine Gegenbuchung. Zyklen im Lagerortbaum durch gleichzeitiges Verschieben werden deterministisch an der kleinsten ID aufgelöst; Chargen gelöschter Lagerorte erscheinen beim nächsten aktiven Vorfahren.
- **Fotos** (aus Phase 0, P12): Inhalte unter `Workspaces/<ws>/Attachments/<sha256>` nach jedem erfolgreichen Abgleich der Metadaten; Upload in Teilen zu 256 KiB über Upload-Sitzungen mit Fortsetzen, Download nur fehlender Inhalte mit Prüfung von SHA-256 und Größe (Abweichung → Quarantäne). Übertragungszustand je [Arbeitsbereich, SHA-256].
- Leistung: erster Upload von 5 931 Operationen 1,7 s, Beitritt über Snapshot unter 1 s, ohne Snapshot 3,8 s (ohne Netzlaufzeit, RESULTS-0.2.md). Eigene Operationen werden per `getAll` gelesen (vorher Cursor, 74 s).
- Offen: Kompaktierung (noch nicht nötig), Aufräumen hochgeladener Outbox-Einträge, Shared Mode, zweiter Provider.

## Stand nach 0.1 (2026-12-08, Produkt)

- Ablage im Dropbox-App-Ordner unter Wurzel `/Seedly-App` (D3, getrennt vom Prototyp): `Workspaces/<ws>/Operations/<deviceId>/<von10>-<bis10>.json` und `Workspaces/<ws>/snapshot.json`; Format und Regeln aus Phase 0 unverändert, Anhänge erst ab 0.2.
- **Verknüpfung je Arbeitsbereich** (Entscheidung Auftraggeber): Zeile in `syncState` mit Konto, Cursorn und letztem Abgleich; alle verknüpften Arbeitsbereiche des verbundenen Kontos werden abgeglichen, Verknüpfungen eines anderen Kontos nicht. Beim ersten Verbinden gilt „erstes Gerät legt an“; später angelegte Arbeitsbereiche bleiben lokal, bis sie in Dropbox abgelegt werden. „Verknüpfung lösen“ lässt lokal und in Dropbox alles stehen.
- Anwenden, Snapshot und Beitritt allgemein über die Entitäts-Registrierung; unbekannte Arten und neuere Nutzlast-Schemas kommen in Quarantäne. Eigene Pakete, die lokal fehlen, werden wieder geladen (Prototyp-Fehler behoben). Snapshot höchstens alle 10 min.
- Sicherung `.seedly` Format 2 (1 = Prototyp, abgelehnt): Wiederherstellen als neues Gerät; Operationen des gesicherten Geräts bis zum Sicherungsstand gelten als angewandt, nicht übertragene werden als Operationen des neuen Geräts neu nummeriert und erneut gesendet (gleiche Entitäts-IDs und HLC, keine Doppelbuchung).
- Offen wie nach Phase 0: Kompaktierung, Sperre für gleichzeitige Erstanlage, Shared Mode, zweiter Provider.
