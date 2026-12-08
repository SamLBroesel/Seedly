# Phase 0 – Dokumentenprüfung und Implementierungsplan (Entwurf)

Status: **Umgesetzt; Phase 0 abgeschlossen und Produktentwicklung freigegeben (Auftraggeber, 2026-12-08).** Erstellt 2026-12-07. Mit **[E]** markierte Punkte waren Vorschläge; die Entscheidungen dazu stehen in SEEDLY-DECISIONS.md.

---

## 1. Dokumentenprüfung

### 1.1 Widersprüche

| # | Fundstelle | Widerspruch | Vorschlag |
|---|---|---|---|
| W1 | BRANDING §5 und `assets/branding/theme.css` | Primäraktion laut Dokument `#588157` (Garden Green), in `theme.css` ist `--primary` `#344E41` (Forest Green). Weiß auf `#588157` hat nur ca. 4,48:1 Kontrast und verfehlt WCAG AA (4,5:1) für normalen Text knapp. Forest Green liegt bei ca. 9,1:1. | **[E]** Forest Green als Buttonfläche (wie `theme.css`), Garden Green für aktive Zustände und große Elemente. Danach BRANDING §5 angleichen. |
| W2 | `web/manifest.webmanifest`, `web/head.html` vs. ARCHITECTURE („Pages-Unterpfad testen") | Absolute Pfade (`/icon-192.png`, `start_url: "/"`) funktionieren unter `https://<user>.github.io/Seedly/` nicht. | Manifest und Head-Links im Build relativ bzw. mit `base` erzeugen. Grafiken bleiben unverändert, die Kopie im Asset-Ordner wird nicht überschrieben. |
| W3 | PROTOTYPE „Minimalmodell" vs. P10 | Laut Minimalmodell gibt es nur Arbeitsbereich, Charge, Bestandsbewegung, Notiz und Anhang. P10 verlangt aber „doppelter Abschluss", und dafür fehlt eine Aufgabe. | **[E]** Minimales `Task` (Titel, Status, Abschluss mit Folgebuchung) ergänzen. |
| W4 | `.specify/memory/constitution.md` | Enthält eine .NET-10-Verfassung, obwohl ASP.NET verworfen ist. Die Node-Verfassung ist serverorientiert (Event Loop, Secrets über Umgebungsvariablen, strukturiertes Logging). | .NET-Teil für Seedly als nicht anwendbar kennzeichnen. Node-Teil sinngemäß auf Browser-TS übertragen (Prettier, ESLint, strict TS, Tests zuerst, `.editorconfig` mit Tabweite 2). |
| W5 | FEATURES F08 (Owner/Admin/Member/Viewer) vs. SECURITY | Admin und Member lassen sich technisch nicht trennen. Das ist bereits dokumentiert, P11 testet daher nur Bearbeiter und Betrachter. | Keine Änderung, nur zur Kenntnis. |
| W6 | BRANDING §1 („Saatgutverwaltung mit Gartenkalender") vs. VISION | Der Umfang im Branding-Dokument ist enger. Das Dokument schließt Funktionsableitungen aber selbst aus. | Keine Änderung. |

### 1.2 Fehlende Anforderungen und Festlegungen

| # | Lücke | Warum relevant für Phase 0 |
|---|---|---|
| L1 | **Gemeinsamer Origin auf `github.io`**: Alle Pages-Projekte desselben GitHub-Kontos laufen unter `https://<user>.github.io` und teilen sich IndexedDB, LocalStorage, Service-Worker-Bereiche und Tokens im Speicher. | Jedes andere Pages-Projekt dieses Kontos könnte Seedly-Daten lesen. Das ist ein Sicherheits- und Datenschutzrisiko (siehe R1). |
| L2 | Routing-Strategie für SPA auf Pages (kein Server-Rewrite) | P01 verlangt, dass Reload und Navigation funktionieren. |
| L3 | Identität: `deviceId` (Lebensdauer bei gelöschtem Browserspeicher), `actorId` (Google-`permissionId` oder E-Mail-Adresse, Letzteres ist personenbezogen in geteilten Dateien), ID-Format | Ist Teil des Operationsformats und später schwer zu ändern. |
| L4 | Bindung lokaler Daten an ein Konto: Was passiert, wenn auf einem Gerät das Google-Konto gewechselt wird? | Ohne Festlegung können Daten falsch zugeordnet werden oder verloren gehen. |
| L5 | Bereitstellung der OAuth-Client-ID: Sie ist öffentlich, aber ihr Ablageort (Repo-Variable vs. Datei) ist nicht festgelegt. | Wird für P05 benötigt. |
| L6 | Umfang von i18n und Barrierefreiheit im Prototyp | **Entschieden 2026-12-07:** eigenes Übersetzungsmodul DE/EN, Tastaturbedienung, sichtbarer Fokus, Light/Dark. |
| L7 | Schicksal des Prototyp-Codes | **Entschieden 2026-12-07:** Wegwerf-Prototyp. Übernommen werden Formate, Konfliktregeln, Testszenarien und Erkenntnisse. Sync-Tests mit Fake-Provider bleiben Pflicht. |
| L8 | Konkrete Grenzwerte: Paketgröße, maximale Anhangsgröße, Retry/Backoff-Parameter | Werden im Prototyp gemessen und danach festgelegt. |
| L9 | Verhalten mehrerer Tabs: Wer synchronisiert? | Teil von P15. Vorschlag: Web Locks API mit genau einem Sync-Leader. |
| L10 | Git-Grundlage: Das Repo hat noch keinen Commit, der lokale Branch heißt `master`, der Remote ist leer, und die Dokumente sind noch nicht versioniert. | Voraussetzung für P01 und für nachvollziehbare Build-Commits. |

### 1.3 Technische Risiken

| # | Risiko | Wirkung | Gegenmaßnahme / Prüfung |
|---|---|---|---|
| **R1** | Gemeinsamer `github.io`-Origin (L1) | Fremde Pages-Projekte desselben Kontos können lokale Daten lesen und Service Worker registrieren. | **Entschieden 2026-12-07:** Phase 0 läuft auf dem bestehenden Konto (`github.io`) mit reinen Testdaten. Danach zieht Seedly auf ein eigenes GitHub-Konto um. Folge: Der Origin ändert sich, lokale Browserdaten werden nicht übernommen (Weg über Export/Import, P14), und der neue Origin muss in OAuth eingetragen werden. **Revidiert 2026-12-08:** Seedly bleibt auf `samlbroesel.github.io`; alle Pages-Projekte des Kontos kontrolliert der Auftraggeber. Bei Wachstum zuerst eigene Domain, später eigener Host (DECISIONS). |
| **R2** | **`drive.file` + freigegebener Ordner (P06-Gate)**: Nach Community-Berichten gibt die Picker-Auswahl eines Ordners nur Zugriff auf den Ordner, nicht auf vorhandene oder später von anderen angelegte Dateien darin. Offizielle Dokumentation dazu wurde nicht gefunden. | Konto B sieht die Operationsdateien von A womöglich nicht, und geteilte Arbeitsbereiche wären mit `drive.file` dann nicht tragfähig. | **Eingetreten (2026-12-07):** Konto B erhält nach Picker-Auswahl weder Ordner-Metadaten (404) noch Dateien von A. **Entschieden:** zunächst nur Local/Personal Mode mit `drive.file`; Zusammenarbeit später, bevorzugt mit Dropbox (siehe SEEDLY-DECISIONS). |
| R3 | Token-Lebensdauer mit Google Identity Services (Token-Modell): Es gibt kein Refresh-Token, das Access-Token gilt ca. 1 h, und eine erneute Autorisierung braucht teils eine Nutzergeste (Popup). FedCM und Einschränkungen bei Drittanbieter-Cookies betreffen die stille Erneuerung. | Sync kann mitten in einer Sitzung abbrechen. | Sync bei abgelaufenem Token pausieren, Hinweis „Erneut verbinden" anzeigen, Outbox bleibt erhalten (P05/P15). |
| R4 | iOS/Safari: Script-Speicher wird nach 7 Tagen ohne Interaktion gelöscht (außer bei installierter Home-Screen-App). Es gibt keine Background Sync API. | Datenverlust ohne Cloud oder Backup. | `navigator.storage.persist()` anfragen, Installation empfehlen, auf Backup hinweisen. Ergebnisse in P16 dokumentieren. |
| R5 | Keine eigenen HTTP-Header auf Pages | CSP nur per `<meta>` möglich (ohne `frame-ancestors`, ohne Reporting), keine COOP/HSTS-Steuerung. | Restriktive Meta-CSP mit Ausnahmen für `accounts.google.com`, `apis.google.com` und `www.googleapis.com`. Die Grenze wird dokumentiert. |
| R6 | Google-Skripte (GIS, Picker/gapi) werden extern geladen. | Offline gibt es keine Anmeldung. Die CSP muss externe Skripte erlauben. | Skripte erst bei Bedarf laden. Lokale Funktionen hängen nie davon ab. |
| R7 | Drive als Austauschmedium: Dateinamen dürfen doppelt vorkommen, Listen sind nur eventuell konsistent, Rate Limits und teilweise Uploads sind möglich. | Doppelte oder fehlende Operationen. | Vorab vergebene Datei-IDs (`files.generateIds`) machen einen wiederholten Upload idempotent. Deduplizierung erfolgt immer über `operationId` im Inhalt, nicht über den Dateinamen. Pro Gerät gibt es eine fortlaufende Sequenznummer, damit Lücken erkennbar sind. |
| R8 | Unbegrenzt wachsendes Operationslog (keine Kompaktierung in Phase 0) | Speicherplatz und Ladezeit | In P13 messen. Kompaktierung bleibt eine offene Entscheidung. |
| R9 | Mehrere Tabs und Service-Worker-Update während eines Schema-Upgrades | Ein IndexedDB-`versionchange` wird blockiert, eine alte Version schreibt im neuen Schema. | Alte Tabs bei `versionchange` sauber schließen bzw. neu laden. Updates nur nach Nutzerbestätigung (P04/P15). |
| R10 | Private Repos: GitHub Pages erfordert dafür einen kostenpflichtigen Plan, und die Pages-Seite ist trotzdem öffentlich. | Kosten und Erwartung | Repo-Sichtbarkeit klären. Im Deployment sind nie private Daten. |

---

## 2. Vorgeschlagene Architekturentscheidungen für den Prototyp

| ID | Thema | Vorschlag | Status |
|---|---|---|---|
| A1 | Stack | Vite + React + TypeScript (strict). Für Phase 0 **ohne** Tailwind/shadcn, Konva, ECharts usw.: nur `react`, `react-dom`, `dexie`, `zod`, `vite-plugin-pwa` (Workbox), dev: `vitest`, `fake-indexeddb`, `@playwright/test`, `eslint`, `prettier`. Lizenzen werden vor der Installation geprüft. | [E] |
| A2 | Routing | Hash-Routing (`#/…`), damit Reload auf Pages nie 404 liefert. Alternative wäre ein `404.html`-Umleitungstrick. | [E] |
| A3 | Drive-Zugriff | Direkte `fetch`-Aufrufe an Drive REST v3, kein `gapi.client`. GIS-Token-Client für OAuth, Picker nur für die Ordnerauswahl. | [E] |
| A4 | Lokale DB | Dexie-Schema mit Tabellen `workspaces`, `lots`, `movements`, `notes`, `attachments`, `tasks`, `outbox`, `appliedOps`, `syncState`, `conflicts`, `meta`. Fachänderung und Outbox-Eintrag stehen in **einer** Dexie-Transaktion. | [E] |
| A5 | IDs und Zeit | UUIDv7 für Entitäten und Operationen. Hybrid Logical Clock (HLC) als kausale Ordnung, die Geräteuhr allein reicht nicht. `deviceId` wird pro Installation erzeugt (eine neue Installation ergibt ein neues Gerät). | [E] |
| A6 | Operationsformat | Felder gemäß SYNC plus `deviceSeq` (fortlaufend je Gerät) und `hlc`. `baseVersion` = HLC der zuletzt gesehenen Feldänderung. Format mit `schemaVersion` und Validierung über Zod. | [E] |
| A7 | Drive-Ablage | `Seedly/Workspaces/<wsId>/workspace.json`, `Operations/<deviceId>/<seq>-<opPackId>.json` (unveränderlich, mehrere Operationen je Paket), `Snapshots/`, `Attachments/<sha256>`, `Backups/`. Der Cursor ist pro Gerät die höchste lückenlos angewandte `seq`. | [E] |
| A8 | Konfliktregeln | Bestand nur über `StockMovement` (kommutativ, Menge abgeleitet). Felder: gleiches Feld mit konkurrierender `baseVersion` erzeugt einen `Conflict`-Eintrag, sonst wird zusammengeführt. Löschen erfolgt per Tombstone, Bearbeiten nach Löschen erzeugt einen Konflikt. Aufgabenabschluss ist über einen Ausführungsschlüssel (`taskId+completion`) idempotent, und ein zweiter Abschluss erzeugt einen Konflikt statt einer zweiten Buchung. Negativer Bestand wird angezeigt, aber nicht verhindert. | [E] |
| A9 | Mehrere Tabs | Web Locks API (`navigator.locks`), damit genau ein Tab synchronisiert. BroadcastChannel informiert die übrigen Tabs. | [E] |
| A10 | Sync-Engine | Reine TS-Bibliothek ohne Drive- und React-Abhängigkeit. Die Schnittstelle `SyncProvider` (list/read/write/generateIds/permissions) hat zwei Implementierungen, `FakeProvider` (mit einstellbaren Fehlern: 429, 5xx, Abbruch, Quota, Verzögerung, umgekehrte Listenreihenfolge) und `DriveProvider`. | [E] |
| A11 | Client-ID | Als GitHub-Actions-Repository-Variable `VITE_GOOGLE_CLIENT_ID`, die beim Build eingesetzt wird. Lokal über `.env.local` (in `.gitignore`). Ein Client-Secret gibt es nicht. | [E] |
| A12 | Deployment | GitHub Actions: lint, typecheck, test, build und dann `actions/deploy-pages`. Vite-`base` = `/<repo>/`. Build-Commit und Version werden in der App angezeigt, das wird für das Ergebnisprotokoll gebraucht. | [E] |

---

## 3. Implementierungsplan Phase 0

Jedes Inkrement wird mit Tests, kurzer Doku und Eintrag in `PROTOTYPE-RESULTS.md` abgeschlossen. **Echte Geräte- und Kontotests führt der Auftraggeber durch; Claude markiert sie nicht als bestanden.**

### Schritt 0 – Voraussetzungen (Auftraggeber)
- GitHub-Repo und Pages (Quelle „GitHub Actions"), Klärung von Origin bzw. Domain (R1) und Sichtbarkeit (R10).
- Google-Cloud-Projekt: Drive API und Picker API aktiv, OAuth-Zustimmungsbildschirm „Extern/Testing", zwei Testnutzer, Web-Client-ID mit autorisiertem JS-Origin (Pages-Origin und `http://localhost:5173`), API-Schlüssel für den Picker (auf Referrer und Picker API beschränkt).
- Zwei Geräte (PC und Smartphone; Plattformen nennen) und zwei Google-Konten ausschließlich mit Testdaten.

### Schritt 1 – Repository-Grundlage (P01)
- Initialen Commit mit vorhandenen Dokumenten und Assets anlegen, Branch `main`.
- Vite/React/TS-Gerüst, ESLint, Prettier, `.editorconfig` (2), Vitest, Playwright, `.gitignore` (inkl. `.env*`).
- GitHub-Actions-Workflow für CI und Pages-Deployment.
- Branding: `theme.css`-Tokens übernehmen, Favicons und PWA-Icons aus `assets/branding/web` kopieren, Manifest mit relativen Pfaden.
- **Akzeptanz:** Unterpfad, Reload auf einer Deep-Link-Route und Assets funktionieren auf der echten Pages-URL. Ein Playwright-Smoketest gegen den lokalen Preview mit `base` ist grün.

### Schritt 2 – PWA und Offline-Start (P02, P16 teilweise)
- `vite-plugin-pwa` mit Precache der App-Shell und Update-Hinweis statt automatischem Neuladen.
- `navigator.storage.persist()` und `estimate()` anzeigen. Statusanzeige für online/offline.
- **Akzeptanz:** Nach dem ersten Laden startet die App offline (Playwright, offline-Kontext). Installation auf PC und Smartphone protokolliert der Auftraggeber.

### Schritt 3 – Lokales Modell und atomare Outbox (P03)
- Fachkern: Charge, Bewegung (abgeleiteter Bestand, Einheitenkompatibilität), Notiz, Anhang-Metadaten, Task. Unit-Tests zuerst.
- Repository-Schicht über Dexie. Jede Änderung schreibt Fachdaten und Outbox in einer Transaktion.
- Minimale UI (DE/EN gemäß Entscheidung L6): Arbeitsbereich, Chargenliste, Bewegung buchen, Notiz, Task abschließen.
- **Akzeptanz:** Erstellen, Bearbeiten und Löschen offline. Daten überstehen einen Neustart. Ein Test mit erzwungenem Fehler in der Transaktion zeigt weder Fachdaten noch Outbox-Rest.
- **Umsetzung (2026-12-07):** `src/domain` (Zod-Schemas, abgeleiteter Bestand), `src/data` (UUIDv7, HLC, Dexie-Schema v1, Repository mit Outbox), Seite `#/bestand`. Abweichung: Anhang-Metadaten erst mit Schritt 8 (P12), weil ohne Anhangsspeicher nicht prüfbar.

### Schritt 4 – Schema-Migration und Update (P04)
- Version 2 des Schemas mit echter Datenumwandlung (z. B. Mengenfeld neu strukturiert). Vor der Migration wird automatisch ein lokaler Export-Snapshot angelegt.
- Test: Eine fehlschlagende Migration bricht ab, die Version-1-Daten bleiben vollständig erhalten.
- **Akzeptanz:** Eine deployte v1 mit Daten nimmt das Update auf v2 ohne Verlust an. Ein Fehlerpfad ist getestet (fake-indexeddb und Playwright).
- **Umsetzung (2026-12-07):** v2 = Bewegung mit Richtung (`in`/`out`) und positiver Menge statt vorzeichenbehafteter Menge (zugleich Lösung des Android-Minuszeichen-Problems aus P03). Sicherung in eigener Datenbank `seedly-prototype-backups` vor jeder Migration, Download als JSON. Fehlerpfade: ungültige Altdaten (Migration bricht ab), Sicherung fehlgeschlagen (keine Migration), Datenbank aus neuerer Version (nicht öffnen), anderer Tab aktualisiert (Hinweis „neu laden“).

### Schritt 5 – Sync-Engine mit Fake-Provider (P07–P10, P13, P15 automatisiert)
- Operationsformat, HLC, Paketierung, Upload mit vorab vergebener ID, Download nach Gerätecursor, idempotentes Anwenden über `appliedOps`.
- Konfliktmodell (A8) und eine einfache Konfliktliste in der UI.
- Snapshot schreiben und laden (Zustand und Sequenzvektor).
- Simulationstests mit 2–3 virtuellen Geräten und allen Reihenfolgen und Wiederholungen: 100/−20/+50 → 130; Abbruch nach dem Upload und vor dem Quittieren; doppelter Abschluss; Löschen vs. Bearbeiten; 429/5xx mit Backoff; Quota; ungültige Datei (Zod-Fehler, Quarantäne statt Absturz); zwei Tabs (Lock).
- **Akzeptanz:** Alle Szenarien laufen automatisiert und deterministisch (Seed-basierter Zufall).
- **Umsetzung (2026-12-07):** `src/sync` (Provider-Schnittstelle, FakeProvider, Format, Anwenden, Engine, Sperre), Schema v3 (rein additive Sync-Tabellen). 31 Szenario-Tests; Konfliktliste auf `#/bestand`. Abweichung von A7: kein eigenes `workspace.json` und kein `Snapshots/`-Ordner, sondern genau eine `snapshot.json` je Arbeitsbereich (bedingt überschrieben); Pakete heißen `<von>-<bis>.json` (Sequenzbereich statt Paket-ID), der Pfad wird vor dem Upload in der Outbox festgehalten.

### Schritt 6 – OAuth und Drive-Spike (P05, P06) — **Architektur-Gate, früh vorziehbar**
- GIS-Token-Client, Abbruch und Ablauf behandeln, erneute Autorisierung. Ein Build-Check stellt sicher, dass im Bundle kein `client_secret` und kein Token steht.
- Konto A legt Ordner und Dateien an. Konto B öffnet die Freigabe im Picker. Danach wird geprüft, ob B die von A **nach** der Auswahl erstellten Dateien listen und lesen kann. Die Varianten werden protokolliert.
- **Entschieden 2026-12-07:** Dieser Spike läuft als **Schritt 1b** direkt nach dem Deployment. Fällt er negativ aus, ändert sich das Sync-Design (A7), bevor Schritt 5 gebaut wird.
- **Akzeptanz:** Ein Protokoll je Variante liegt vor. Ist `drive.file` nicht ausreichend, wird **gestoppt und mit dem Auftraggeber abgestimmt**.

### Schritt 7 – DropboxProvider und echter Gerätesync (P07–P10, P13, P15 real)
- **Angepasst 2026-12-07 nach Dropbox-Spike:** Der Gerätesync wird zuerst mit **Dropbox** (App-Ordner, PKCE) nachgewiesen. Ablage wie A7 unter `/Seedly/…` im App-Ordner. Pakete per `add` unter deterministischem Pfad (409 + `content_hash` = bereits hochgeladen), Zustands-/Snapshot-Dateien per `update` mit Revision, neue Pakete über den Änderungscursor. Drive (`drive.file`) folgt später als zweiter Provider gegen dieselbe Provider-Testsuite.
- **Angepasst nach P06-Gate (2026-12-07):** nur Personal Cloud Mode – **ein Konto, mehrere Geräte** (PC, Tablet, Smartphone). P11 (Freigaben) entfällt.
- `DropboxProvider` (später `DriveProvider`) gegen dieselbe Provider-Testsuite wie der Fake-Provider (Vertragstests).
- Erkennung von gelöschtem Seedly-Ordner, entzogenem App-Zugriff (403/404) und abgelaufenem Token mit erklärender Meldung; lokale Daten und Outbox bleiben erhalten.
- **Akzeptanz:** Testprotokoll des Auftraggebers mit einem Konto auf zwei bis drei Geräten.
- **Umsetzung (2026-12-07):** `src/sync/dropboxProvider.ts`, `controller.ts`, `instance.ts`; Sync-Karte und Arbeitsbereichsliste auf `#/bestand`; Schema v4 (Feldversionen nachgetragen), Sequenz je Arbeitsbereich. Beitrittsregel „Erstes Gerät legt an“. Dropbox-Rücksprung führt zur Seite, auf der die Anmeldung gestartet wurde.

### Schritt 8 – Anhänge (P12)
- Foto über `<input type="file" accept="image/*" capture>` offline speichern (Blob in IndexedDB) und SHA-256 per WebCrypto bilden. Später Resumable Upload mit Wiederaufnahme und Hash-Prüfung beim Download.
- **Akzeptanz:** Ein abgebrochener Upload wird fortgesetzt, und der Hash stimmt auf Gerät B.
- **Umsetzung (2026-12-07):** Abschnitt „Fotos“ je Charge auf `#/bestand` (aufnehmen oder auswählen), Upload-Sitzungen mit gespeichertem Versatz, Hash-Prüfung beim Herunterladen, Fehler-Simulation „Foto-Upload nach 2 Teilen abbrechen“. Schema v5.

### Schritt 9 – Backup und Wiederherstellung (P14)
- Export als ZIP oder JSON mit Manifest (Version, Hashes), Daten und Anhängen. Import mit Validierung, Vorschau und atomarem Ersetzen. Ein Roundtrip-Test ist automatisiert.
- Prüfen, ob eine ZIP-Bibliothek nötig ist (Lizenz) oder ein eigenes Containerformat ausreicht. **[E]**
- **Umsetzung (2026-12-07):** Eigenes Containerformat `.seedly` (Entscheidung Auftraggeber), ganzes Gerät, Wiederherstellung als neues Gerät; `src/data/backupFile.ts`, Karte „Sicherung und Wiederherstellung“ auf `#/bestand`. Details in DECISIONS.

### Schritt 10 – Grenzen dokumentieren (P16) und Abschluss
- Matrix der Zielgeräte: geschlossene App, Tokenablauf, Speicher-Eviction, Hintergrundsync, Install-Verhalten.
- Ergebnisse in `PROTOTYPE-RESULTS.md`. ARCHITECTURE, SYNC, SECURITY und DECISIONS aktualisieren und eine Freigabevorlage an den Auftraggeber übergeben.
- **Umsetzung (2026-12-08):** Geräteprotokoll auf `#/diagnose` (Nachweis für P16), Matrix G1–G9 in PROTOTYPE-RESULTS, Freigabevorlage `docs/PHASE0-FREIGABEVORLAGE.md`, Stand nach Phase 0 in ARCHITECTURE, SYNC und SECURITY.

### Abhängigkeiten
```
0 ─► 1 ─► 1b (Drive-Spike, P06-Gate) ─► Entscheidung: Personal Mode, Freigaben später
          │
          └► 2 ─► 3 ─► 4
                   └► 5 ─► 7 ─► 8 ─► 9 ─► 10
          6 (OAuth) ◄── wird in 1b begonnen
```

---

## 4. Ausdrücklich nicht in Phase 0
Geteilte Arbeitsbereiche und Freigaben (P11, zurückgestellt nach P06-Gate), Pflanzenbibliothek, Garten/Planer, Kalender und Regeln, Wetter, KI, Barcode, Dashboard, Tailwind/shadcn-Designsystem, Statistiken. Die UI bleibt funktional und minimal: Branding-Farben und Icons, Light/Dark, Tastaturbedienung. Es gibt kein Produktdesign.
