# Entscheidungen und offene Punkte
## Bestätigt
Seedly, Growing Seed, Natural Modern, Light/Dark, Flat Icons, alle sechs Claims; Branding-Datei separat. Alle fachlichen Auswahlentscheidungen sind in FEATURES.md erfasst. GitHub Pages als verfügbare Betriebsumgebung, optional benutzereigenes Google Drive; Nutzer hat keine Tech-Stack-Präferenz und dem Weiterarbeiten auf Basis des Local-first-Vorschlags zugestimmt.
## Baseline unter Validierung
React/TypeScript/Vite, IndexedDB/Dexie, PWA, Drive-Provider, operationsbasierte Sync Engine, Snapshots, drei Betriebsarten, austauschbare Provider. Keine verpflichtende Serverdatenbank. Frühere Blazor/ASP.NET/PostgreSQL-Architektur nicht mehr maßgeblich. Konkrete Bibliotheken, Datenmodell, UI-Entwürfe, Regelstatus und Roadmap sind Vorschläge, keine einzeln bestätigten Festlegungen.
## Offene Entscheidungen
OAuth-Scope/Picker/Freigaben, öffentliche OAuth-Verifizierung, Sync-Kausalmodell und Kompaktierung, Rollenmodell unter Drive-Rechten, Speicherpersistenz und Quoten, Verschlüsselung, Anbieter für KI/Wetter/Kalender/Sensoren, Community-Veröffentlichung, Lizenzmodell und Namensrechte, öffentliche Bereitstellung, Bibliothekslizenzen, Hintergrunddienste. Phase 0 noch nicht implementiert oder getestet. Kein verlässlicher Push/E-Mail bei geschlossener App ohne Zusatzdienst. Branding-Archiv separat; Pfade prüfen.
## Entscheidungen Phase 0
- 2026-12-07 – Hosting/Origin: Phase 0 läuft auf dem bestehenden GitHub-Konto unter `<user>.github.io` und nur mit Testdaten. Grund: Alle Pages-Projekte eines Kontos teilen sich einen Origin (IndexedDB, Service Worker, Tokens). Nach Phase 0 zieht Seedly auf ein eigenes GitHub-Konto um. Lokale Daten werden dabei nicht automatisch übernommen (Export/Import); der OAuth-Origin wird angepasst. Details in SEEDLY-PHASE0-PLAN.md (R1).
- 2026-12-07 – Reihenfolge: Der Drive-Test (OAuth, `drive.file`, freigegebener Ordner mit zweitem Konto; P05/P06) kommt direkt nach dem ersten Deployment und vor der Sync-Engine. Grund: Nach Community-Berichten gibt eine Ordnerauswahl im Picker mit `drive.file` keinen Zugriff auf die Dateien darin. Ist der Test negativ, wird gestoppt und abgestimmt.
- 2026-12-07 – Codebasis: Phase 0 ist ein Wegwerf-Prototyp. In 0.1 übernommen werden Erkenntnisse, Operations- und Dateiformat, Konfliktregeln und Testszenarien, kein Code als Pflicht. Die in SEEDLY-PROTOTYPE.md geforderten automatisierten Sync-Tests mit Fake-Provider und die Testprotokolle bleiben trotzdem verbindlich.
- 2026-12-07 – Vorschläge übernommen: Buttonfläche Forest Green `#344E41` wie `theme.css` (Kontrast; BRANDING §5 angeglichen), minimale Aufgabe (`Task`) im Prototyp-Modell für P10, Hash-Routing, Architekturvorschläge A1–A12 aus SEEDLY-PHASE0-PLAN.md als Arbeitsgrundlage für Phase 0.
- 2026-12-07 – Repository `SamLBroesel/Seedly` ist öffentlich; Pages-URL `https://samlbroesel.github.io/Seedly/`. Testgeräte: PC, Tablet, Smartphone, jeweils Chrome.
- 2026-12-07 – UI-Umfang Prototyp: einfaches eigenes Übersetzungsmodul DE/EN (ohne i18next), semantisches HTML, Tastaturbedienung, sichtbarer Fokus, Light/Dark über `theme.css`.

## Änderungsprotokoll
2026-12-07: Konsolidierung der Gesprächsentscheidungen; serverlose Architektur ersetzt früheren Serverentwurf. Roadmap angepasst; zusätzliche Sicherheits- und Testanforderungen als Entwurf ergänzt. Keine Implementierung erfolgt.
