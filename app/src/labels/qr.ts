// QR-Erzeugung (E5): `qrcode-generator` (MIT, ohne Abhängigkeiten), nur auf der Etikettenseite
// nachgeladen. Die Bibliothek liefert nur die Modulmatrix; das SVG zeichnet die App selbst (kein
// HTML aus der Bibliothek im Dokument).

export type QrMatrix = boolean[][];

type QrFactory = typeof import('qrcode-generator');

let loading: Promise<QrFactory> | null = null;

/** Lädt den Kodierer einmal (eigener Baustein im Build, offline vorab gespeichert). */
export function loadQr(): Promise<QrFactory> {
  // CommonJS-Typen (export =), im Build ein ES-Modul mit Standardexport.
  loading ??= import('qrcode-generator').then(
    (module) => ((module as { default?: QrFactory }).default ?? module) as QrFactory,
  );
  return loading;
}

/** Modulmatrix für `text` (Byte-Modus, Fehlerkorrektur M, kleinste passende Version). */
export function qrMatrix(factory: QrFactory, text: string): QrMatrix {
  const code = factory(0, 'M');
  code.addData(text, 'Byte');
  code.make();
  const size = code.getModuleCount();
  const matrix: QrMatrix = [];
  for (let row = 0; row < size; row += 1) {
    const line: boolean[] = [];
    for (let col = 0; col < size; col += 1) line.push(code.isDark(row, col));
    matrix.push(line);
  }
  return matrix;
}

/** SVG-Pfad der dunklen Module (ein Pfad statt vieler Rechtecke), Koordinaten in Modulen. */
export function qrPath(matrix: QrMatrix): string {
  const parts: string[] = [];
  matrix.forEach((line, row) => {
    let start = -1;
    for (let col = 0; col <= line.length; col += 1) {
      const dark = col < line.length && line[col];
      if (dark && start < 0) start = col;
      if (!dark && start >= 0) {
        parts.push(`M${start} ${row}h${col - start}v1h${start - col}z`);
        start = -1;
      }
    }
  });
  return parts.join('');
}
