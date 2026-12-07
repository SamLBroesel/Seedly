# Integrationen
Provider-Schnittstellen mit Fähigkeiten, Konfiguration, Fehlern, Offline-Verhalten und Tests. Sync-Provider: zuerst Dropbox (Entscheidung 2026-12-07), Google Drive als zweiter Provider; Box derzeit ungeeignet (kein PKCE).
- Dropbox: PKCE mit Refresh-Token, App-Ordner, Konflikterkennung, Revision, Änderungscursor; siehe PROTOTYPE-RESULTS.
- Drive: OAuth, Ordner, Dateien, Sync für ein Konto mit `drive.file`; Freigaben an andere Konten damit nicht möglich (P06).
- Barcode: Kamera/manuelle Eingabe; Barcode identifiziert Produkt, enthält nicht automatisch Pflanzendaten. Eigener Produktkatalog als Vorschlag; externe Datenquellen/Lizenzen prüfen.
- KI: Foto Vorder-/Rückseite, strukturierte Vorschläge mit Herkunft, Nutzer bestätigt. Gartenassistent optional mit begrenztem Zugriff, Änderungen nur nach Bestätigung. Eigene Schlüssel und lokale Modelle; CORS, Auth, Kosten, Datenschutz, Browserkompatibilität prüfen. Offline Fotos vormerken, später verarbeiten.
- Wetter: je Gartenstandort, Vorhersage und Historie, Zeitstempel, Quelle, Cache; Anbieter und Nutzungsrechte offen. Warnungen nur bei verfügbarer Ausführung.
- Kalender: ICS Export/Abonnement soweit technisch möglich, bidirektional als Ziel. Externe IDs, Zeitzonen, Wiederholungen, Löschungen, Konflikte und Schleifen behandeln. Kein öffentlicher Feed mit privaten Daten; Anbieter einzeln prüfen.
- Sensoren: manuelle Messwerte zuerst, später Adapter; keine permanente Erfassung ohne geeignete externe Infrastruktur zusichern.
- Community: versionierte öffentliche GitHub-Bibliothek, Beiträge per Pull Request als erster Vorschlag; Quellen, Lizenzen, Moderation. Vollständige Nutzercommunity benötigt ggf. Zusatzdienst.
- Push/E-Mail: optionale externe Dienste später; In-App zuerst. Keine garantierten Warnungen bei geschlossener PWA.
