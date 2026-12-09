# Seedly – Designkonzept „Hell mit grünen Akzenten“

Status: umgesetzt (Issue #2, Auftraggeberwunsch 2026-12-09). Ersetzt den bisherigen Hell/Dunkel-Wechsel. Die Markenfarben aus SEEDLY-BRANDING.md §4 bleiben unverändert.

## Grundsätze

- **Ein Design, kein Dunkelmodus.** Basis ist der helle Modus; dunklere Grüntöne setzen Akzente. Die Einstellung „Darstellung“ (System/Hell/Dunkel), `app/src/theme.ts`, das Attribut `data-theme` und das weiße/dunkle Logo-Paar sind entfallen. Nur noch `logo-light.svg` wird verwendet. Ein früher gespeicherter Wert `seedly.app.theme` bleibt unbeachtet im Browser liegen.
- **Gesamthintergrund bleibt Warm Ivory** (`--background` `#F7F5EF`).
- **Textboxen (`.card`, `.notice`) sind mittelgrün statt weiß** und leicht transparent, damit die Hügel durchscheinen.
- **Hügel-Hintergrund:** Die beiden Hügel vom unteren Rand des Splashscreens `assets/branding/splash/light-01` (Pfade identisch übernommen: Sage `#A3B18A` hinten, Garden `#588157` vorn) liegen als `assets/branding/background/hills.svg` vor. Die App zeigt sie als `<img class="app-background">` mit `position: fixed` am unteren Rand (Höhe `min(47vw, 45vh)`); sie scrollen nicht mit, nur der Inhalt scrollt (`#root` liegt darüber, `z-index: 1`). Das Bild ist dekorativ (`alt=""`, `aria-hidden`, `pointer-events: none`). `scripts/copy-branding.mjs` kopiert es nach `public/branding/hills.svg`.

## Farben (Tokens in `app/src/styles.css`)

| Token | Wert | Verwendung |
|---|---|---|
| `--background` | `#F7F5EF` | Seitengrund (aus `theme.css`) |
| `--navigation` | `#EDF0E7` | Kopfzeile, Navigation, Fußzeile (aus `theme.css`) |
| `--text` | `#24382B` | Text auf hellem Grund (aus `theme.css`) |
| `--primary` | `#344E41` | Aktiver Reiter/Navigationspunkt, Hauptaktion (aus `theme.css`) |
| `--panel` | `rgb(62 98 64 / 92%)` (`#3E6240`) | **neu:** Fläche der Textboxen |
| `--on-panel` | `#FFFFFF` | Text in Boxen |
| `--panel-muted` | `#EAF0E4` | Sekundärtext in Boxen |
| `--panel-border` | `rgb(255 255 255 / 35%)` | Rahmen und Trenner in Boxen |
| `--inset` | `rgb(20 38 26 / 35%)` | Vertiefte Flächen in Boxen (Protokoll, Bestätigung, Vorschau, Fotoplatzhalter) |
| `--field` / `--field-text` / `--field-border` | `#FFFFFF` / `#24382B` / `#647268` | Eingabefelder, Auswahl, Schaltflächen: bleiben hell, damit sie auf grün wie auf beige lesbar sind |

Hinweis zur neuen Farbe: `#3E6240` ist keine freigegebene Markenfarbe, sondern ein dunklerer Ton von Garden Green, weil Weiß auf `#588157` nur 4,48:1 erreicht (unter WCAG AA). Weiß auf der Box (ungünstigster Fall: über Warm Ivory, 92 % Deckkraft) erreicht ca. 5,7:1, `--panel-muted` ca. 5:1. Bei Änderung der Boxenfarbe oder Deckkraft Kontrast neu prüfen (E2E `accessibility.spec.ts`).

## Umsetzung in Boxen

`.card` und `.notice` überschreiben lokal `--text`, `--muted`, `--border` und `--hover`; alle vorhandenen Regeln, die diese Tokens nutzen, passen sich damit automatisch an. Neue Komponenten in Boxen deshalb **nicht** mit festen Farben, sondern mit den Tokens gestalten. Felder und Schaltflächen nutzen `--field*`. Hauptaktionen in Boxen erhalten einen weißen Rand (`--on-panel`), da `--primary` auf Grün wenig Kontrast zur Fläche hat.

## Offen / zur Beachtung

- Text, der direkt auf dem Seitengrund steht (außerhalb von Boxen), kann bei sehr kurzem Inhalt über den Hügeln liegen; dort ist der Kontrast geringer. Bei Bedarf auch diese Bereiche in Boxen setzen oder die Hügelhöhe verringern.
- Kontrastprüfung und visuelle Abnahme auf dem Gerät stehen aus (Gerätetest am Ende, siehe SEEDLY-DECISIONS.md).
