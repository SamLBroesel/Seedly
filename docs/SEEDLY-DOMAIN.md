# Fachliches Datenmodell (Entwurf)
Keine physische Datenbankspezifikation. IDs clientseitig eindeutig, Zeitpunkte mit Zeitzone bzw. UTC; lokale Gartendaten und Datumswerte separat behandeln. Workspace-Bezug für private Daten.

| Entität | Beziehungen / Inhalt |
|---|---|
| Workspace, Membership, Profile | Arbeitsbereich, Mitglieder, Rollen, persönliche Einstellungen |
| PlantSpecies, PlantVariety | Art 1:n Sorte, optionale Taxonomie Familie/Gattung, Kategorien |
| PlantOverride, LibraryRelease | Feldüberschreibungen, Quellen, Versionen, System-/Community-Daten |
| Product, PlantMaterialLot | Produkt/Barcode, Charge je Art/Sorte, Materialtyp, Menge/Einheit/Genauigkeit, Herkunft, Haltbarkeit |
| StockMovement | Charge, Menge, Grund, Ereignisbezug, Korrekturbezug |
| StorageLocation | Baumstruktur, Eltern-ID, optional QR |
| GerminationTest | Charge, Anzahl getestet/gekeimt, Datum, Bedingungen |
| Garden, GardenArea | Hierarchie, Typ, Maße, Volumen, Geometrie, Licht, Boden, Schutz, Standort, Klima |
| CultivationPlan | Zielmenge, Zeitraum, Materialbedarf, geplante Fläche |
| CultivationGroup, IndividualPlant | Art/Sorte, Herkunft, Anzahl, Fläche, Zyklus, Gruppenabstammung |
| CultivationEvent | Aussaat, Keimung, Pikieren, Pflanzung, Pflege, Verlust, Ernte, Vermehrung, Abschluss |
| Harvest | Menge, Einheit, Qualität, Verwendung, Datum, Herkunft |
| JournalEntry, Measurement, Attachment | Notizen, Messwerte mit Einheit, Fotos, Ereignisbezug |
| Task, CalendarEntry, AutomationRule | Termine, Regeln, Status, Zuordnung, Herkunft, Ausführung |
| ShoppingItem, LabelTemplate, SavedView | Einkauf, Etiketten, persönliche Ansichten |
| SyncOperation, Conflict, Snapshot | Änderungsprotokoll, Konflikte, Sicherungsstand |

## Invarianten
- Systemdaten unverändert; eigene Überschreibungen bleiben bei Updates bestehen. Historische Referenzen dürfen nicht durch Bibliothekslöschung verloren gehen.
- Bestandsbewegungen sind nachvollziehbar; Korrektur durch Gegenbuchung bzw. verknüpfte Korrektur. Keine Doppelbuchung bei erneutem Aufgabenabschluss.
- Mengen nur bei kompatiblen Einheiten addieren; Umrechnung Gewicht/Stück nur mit dokumentiertem Faktor. Unbekannt bleibt unbekannt.
- Keimquote = gekeimt / getestet bzw. ausgesät; Stichprobengröße speichern, Herstellerangaben getrennt halten.
- Gruppenaufteilung erhält Herkunft und Mengen; Verluste und Verschenken explizit dokumentieren. Mehrjährige Pflanzen über mehrere Saisons.
- Ereignisse bilden flexible Lebenszyklen; keine Pflicht zu allen Phasen. Ernte und Saatgutgewinnung verknüpfen.
- Flächen- und Lagerhierarchien dürfen keine Zyklen enthalten. Löschen mit Referenzen muss bewusst behandelt werden.
- Historische Ereignisse und Auditdaten nicht stillschweigend überschreiben. Offline-Konflikte können Invarianten verletzen und benötigen sichtbare Klärung.
