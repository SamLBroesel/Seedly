# Seedly – Branding & UI Design Guidelines

Status: abgestimmte Markenbasis; technische UI-Details sind Empfehlungen, sofern nicht anders angegeben.

## 1. Zweck und Geltungsbereich

Seedly ist eine Anwendung zur Saatgutverwaltung mit Gartenkalender, der anstehende Gartenarbeiten und saisonale Zeiträume darstellt. Zielgruppe sind Hobbygärtner. Zunächst private Nutzung, spätere Veröffentlichung möglich. Die Architektur, Frameworks, Datenmodelle und fachlichen Funktionen werden durch dieses Dokument nicht festgelegt.

## 2. Verbindliche Markenidentität

- Markenname: **Seedly**; im Fließtext immer Seedly. Für das Logo den freigegebenen Grafikbestand verwenden, nicht den Schriftzug neu setzen.
- Stil: Natural Modern – natürlich, freundlich, modern, professionell, nicht rustikal oder verspielt.
- Bildmarke: wachsendes Saatkorn mit zwei Blättern, sichtbarem braunem Saatkorn und goldenen Sonnenstrahlen.
- Seit Issue #2: nur ein heller Modus mit grünen Akzenten und Hügel-Hintergrund (siehe SEEDLY-DESIGN.md); Dark Mode entfällt in der App.
- Individuelle farbige Flat-Design-Icons: klare Silhouetten, wenige Farben, keine Verläufe oder ausgeprägten Schatten.
- Marken- und Domainverfügbarkeit sind noch nicht geprüft.

## 3. Claims

Alle sechs englischen Claims gehören zur Marke. Sie dürfen kontextabhängig oder wechselnd verwendet werden; nicht übersetzen und nicht mehrere gleichzeitig im selben Logo zeigen.

| Claim | Empfohlener Einsatz |
|---|---|
| From seed to season. | Hauptclaim, Website, Logo |
| Make every seed count. | Saatgutverwaltung |
| Your garden starts here. | Onboarding, Startbildschirm |
| Organize. Sow. Grow. | Dashboard, Marketing |
| Every seed has a season. | Gartenkalender |
| Your garden. Your season. | Persönlicher Gartenbereich |

Splashscreens können pro App-Start einen Claim auswählen. Claims sind optional, insbesondere in kompakten Navigationsbereichen.

## 4. Markenfarben (verbindlich)

| Token | HEX | Verwendung |
|---|---|---|
| Forest Green | `#344E41` | Marke, dunkles Grün |
| Garden Green | `#588157` | Aktionen, aktive Elemente |
| Sage Green | `#A3B18A` | Sekundärakzente |
| Seed Brown | `#BC916C` | Saatgut, natürliche Details |
| Harvest Gold | `#DDA85A` | Ernte, Sonnenstrahlen, saisonale Akzente |
| Warm Ivory | `#F7F5EF` | Helle Hintergrundflächen |

Grün gezielt einsetzen; neutrale Flächen dominieren. Markenfarben nicht mit Statusfarben gleichsetzen.

## 5. UI-Farbrollen

> Die Dark-Spalte gilt in der App nicht mehr (SEEDLY-DESIGN.md); Karten sind dort mittelgrün.

| Rolle | Light | Dark |
|---|---|---|
| Hintergrund | `#F7F5EF` | `#151E19` |
| Karten | `#FFFFFF` | `#202D25` |
| Navigation | `#EDF0E7` | `#1B2820` |
| Primäraktion (Fläche) | `#344E41` | `#A3B18A` |
| Aktive Elemente / große Akzente | `#588157` | `#A3B18A` |
| Text auf Primäraktion | `#FFFFFF` | `#151E19` |
| Haupttext | `#24382B` | `#E8EDE5` |
| Sekundärtext | `#647268` | `#AAB8AC` |
| Rahmen | `#DFE5D9` | `#35473A` |
| Hover | `#E8EEDF` | `#2D4032` |

Diese Werte sind die bisher abgestimmte Designbasis. Kontraste vor Veröffentlichung prüfen (WCAG AA: 4,5:1 für normalen Text, 3:1 für großen Text und relevante UI-Grenzen). Weiß auf Garden Green erreicht nur ca. 4,48:1 und ist für normalen Text zu kontrastarm; daher ist Forest Green (ca. 9,1:1) die Buttonfläche, wie in `theme.css` (Entscheidung 2026-12-07). Fokus, Fehler, Warnung, Erfolg und deaktivierte Zustände sind noch nicht abschließend definiert.

## 6. Typografie

- Ursprüngliches Designkonzept: Manrope Bold für Logo und Überschriften, Inter für UI und Fließtext.
- Das gelieferte Branding-Kit verwendet für den vektorisierten Logo-Schriftzug Inter Bold als Ersatz, da Manrope bei der Erstellung nicht verfügbar war. Das vorhandene Logo ist maßgeblich; keine automatische Neuerstellung.
- Empfehlung: Inter für die gesamte UI, Manrope optional für größere Überschriften. Finale Entscheidung zur Überschriftenschrift steht noch aus.
- Schriftdateien bei Bedarf aus offiziellen Quellen beziehen und Lizenzbedingungen beachten. System-Fallback: sans-serif.

## 7. Layout und Komponenten

Empfohlene Ausgangswerte:

| Eigenschaft | Wert |
|---|---|
| Abstände | 4 / 8 / 12 / 16 / 24 / 32 px |
| Kartenradius | 12–16 px |
| Buttonradius | 8–10 px |
| Schatten | minimal |
| Animationen | 150–250 ms, dezent |
| Illustrationen | flächig, botanisch |

Klare Hierarchie, ausreichend Weißraum, gut lesbare Tabellen und Kalender. Responsive Darstellung, sichtbare Tastaturfokusmarkierungen und reduzierte Bewegung bei `prefers-reduced-motion` vorsehen. Keine dekorativen Elemente auf Kosten der Informationsdichte.

## 8. Gartenkalender und Tätigkeitsfarben

Die Farbe einer Tätigkeit bleibt über Jahresübersicht, Monatskalender, Aufgabenliste und Pflanzendetails konsistent. Immer zusätzlich Symbol oder Text verwenden. Die Farben sind semantische Akzente, nicht automatisch geeignete Textfarben.

| Tätigkeit | HEX | Asset-Basisname |
|---|---|---|
| Vorziehen | `#D4AC52` | `pre-grow` |
| Direktsaat | `#AD8965` | `direct-sow` |
| Pikieren | `#9C86B5` | `prick-out` |
| Auspflanzen | `#6A9E65` | `plant-out` |
| Gießen | `#649DBD` | `water` |
| Düngen | `#A18AB7` | `fertilize` |
| Pflegen | `#639D96` | `prune` |
| Ernten | `#DDA85A` | `harvest` |
| Saatgut gewinnen | `#A67C52` | `seed-collect` |
| Überwintern | `#819CB9` | `winter` |

Kalenderbeispiele aus der Branding-Phase sind keine verbindlichen gärtnerischen Daten. Aussaat- und Erntezeiten müssen fachlich separat definiert werden. Pflanzenkategoriefarben sind noch offen.

## 9. Grafikbestand

Das separate Archiv `Seedly-Branding-Kit.zip` ist die Quelle der freigegebenen Assets. Vor Integration tatsächliche Dateinamen und Ordner prüfen. SVG bevorzugen, PNG als Fallback. Transparente Logos passend zum Hintergrund wählen. Keine Verzerrung, keine eigenmächtige Umfärbung.

- `logos/`: Hauptlogo für helle/dunkle Hintergründe, Bildmarke, monochrome Varianten, Claim-Varianten unter `claims/`.
- `app/`: App-Icons für Light und Dark Mode.
- `splash/`: sechs Claims je Modus.
- `icons/`: Funktionsicons für Dashboard, Saatgut, Kalender, Pflanzen, Lager, Aufgaben, Ernte, Statistik, Favoriten, Suche, Einstellungen, Profil, Beete und Gartenarbeiten.
- `web/`: Browser-Favicons, Apple-Touch-Icon, PWA-Icons, Manifest und HTML-Beispiel.
- `theme.css`: vorhandene CSS-Farbvariablen; mit diesem Dokument abgleichen.

Die Grafiken sind nachgezeichnete Vektoren auf Basis des freigegebenen visuellen Entwurfs. Funktionsumfang und Navigation werden durch die vorhandenen Icons nicht vorgeschrieben.

### Favicon und PWA

Favicon: vereinfachter Keimling ohne Sonnenstrahlen und Blattadern auf waldgrünem Hintergrund, damit das Symbol in hellen und dunklen Tabs bei 16 px erkennbar bleibt. Kein Schriftzug oder Claim.

| Datei | Größe |
|---|---|
| `favicon.svg` | skalierbar |
| `favicon.ico` | 16 / 32 / 48 px |
| `favicon-16x16.png` | 16 × 16 |
| `favicon-32x32.png` | 32 × 32 |
| `favicon-48x48.png` | 48 × 48 |
| `apple-touch-icon.png` | 180 × 180 |
| `icon-192.png` | 192 × 192 |
| `icon-512.png` | 512 × 512 |
| `icon-maskable.png` | 512 × 512 |

Beispiel (Pfade an Hosting und Basis-URL anpassen):

```html
<link rel="icon" href="/favicon.ico" sizes="any">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="manifest" href="/manifest.webmanifest">
```

Manifest nur bei entsprechender PWA-Integration einbinden. Maskable-Icon auf sichere Motivfläche prüfen.

## 10. Arbeitsanweisungen für Claude Code

- Dieses Dokument bei allen UI- und Branding-Aufgaben berücksichtigen.
- Vor Änderungen vorhandene Assets, Theme-Definitionen und Komponenten untersuchen und wiederverwenden.
- Farben zentral als semantische Design-Tokens definieren; keine verstreuten HEX-Werte in Komponenten.
- Beide Anzeigemodi mit denselben Komponenten unterstützen. Als Empfehlung Systemeinstellung als Standard und manuelle Auswahl anbieten.
- Vorhandene SVGs für Logos und Funktionsicons verwenden, statt generische Ersatzsymbole einzuführen. Für nicht vorhandene Icons den etablierten Stil fortführen.
- Englische Claims exakt beibehalten; die UI-Sprache ist davon unabhängig und noch nicht verbindlich festgelegt.
- Keine zusätzlichen fachlichen Funktionen, Frameworks oder Datenmodelle allein aus diesem Branding-Dokument ableiten.
- Bei Widersprüchen zwischen Dokument und Asset-Bestand den Konflikt melden; keine stillschweigende Neugestaltung.
- Bei UI-Änderungen Light/Dark Mode, kleine und große Bildschirmgrößen, Kontrast, Tastaturbedienung und Favicon-Darstellung prüfen.
- Neue Designentscheidungen als Vorschläge kennzeichnen und nach Freigabe in diesem Dokument ergänzen.

## 11. Noch offene Entscheidungen

- Marken-/Domainprüfung vor öffentlicher Veröffentlichung.
- Finale Überschriftenschrift und gegebenenfalls Logo-Typografie.
- Statusfarben, Fokuszustände, Kontrastprüfung und Pflanzenkategoriefarben.
- Konkrete Navigation, responsive Breakpoints, UI-Sprache und fachlicher Funktionsumfang.
- Technische Architektur und Framework-Auswahl.

