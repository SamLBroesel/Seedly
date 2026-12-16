// Etiketten (0.4 Schritt 4, E4/E5): feste Vorlagen in Millimetern, auswählbare Angaben, QR-Code
// mit dem Link `…/#/q/<ID>`. Der QR-Code enthält nur die zufällige ID des Objekts, keine
// Gartendaten (SECURITY); wer den Arbeitsbereich nicht auf dem Gerät hat, sieht „nicht gefunden“.

/** Arten, für die es Etiketten und QR-Adressen gibt. */
export const labelKinds = ['group', 'plant', 'lot', 'location'] as const;
export type LabelKind = (typeof labelKinds)[number];

export interface LabelTemplate {
  id: TemplateId;
  /** Größe eines Etiketts in mm. */
  width: number;
  height: number;
  /** Anordnung auf einem A4-Bogen (210 × 297 mm), Ränder ergeben sich zentriert. */
  columns: number;
  rows: number;
  /** Kantenlänge des QR-Codes in mm. */
  qr: number;
  /** Schriftgröße der ersten Zeile in pt (weitere Zeilen kleiner). */
  font: number;
}

export const templateIds = ['stake', 'pot', 'sheet-3x8'] as const;
export type TemplateId = (typeof templateIds)[number];

/** A4-Bogen in mm. */
export const sheet = { width: 210, height: 297 } as const;

export const labelTemplates: Record<TemplateId, LabelTemplate> = {
  // Steckschild: schmal und lang, zum Ausschneiden (2 × 13 je Bogen).
  stake: { id: 'stake', width: 100, height: 20, columns: 2, rows: 13, qr: 16, font: 10 },
  // Topfetikett (4 × 9 je Bogen).
  pot: { id: 'pot', width: 50, height: 30, columns: 4, rows: 9, qr: 22, font: 8 },
  // Handelsüblicher Etikettenbogen 3 × 8 mit 70 × 37 mm (randlos).
  'sheet-3x8': {
    id: 'sheet-3x8',
    width: 70,
    height: 37,
    columns: 3,
    rows: 8,
    qr: 27,
    font: 10,
  },
};

/** Ränder eines Bogens, damit die Etiketten mittig liegen. */
export function sheetMargins(template: LabelTemplate): { top: number; left: number } {
  return {
    top: (sheet.height - template.rows * template.height) / 2,
    left: (sheet.width - template.columns * template.width) / 2,
  };
}

export function perSheet(template: LabelTemplate): number {
  return template.columns * template.rows;
}

/** Teilt die Etiketten auf Bögen auf. */
export function paginate<T>(items: readonly T[], template: LabelTemplate): T[][] {
  const size = perSheet(template);
  const pages: T[][] = [];
  for (let index = 0; index < items.length; index += size) {
    pages.push(items.slice(index, index + size));
  }
  return pages;
}

/** Auswählbare Angaben (E4). */
export const labelFields = ['name', 'variety', 'date', 'place', 'lot', 'qr'] as const;
export type LabelField = (typeof labelFields)[number];

/** Inhalt eines Etiketts; leere Angaben entfallen. */
export interface LabelData {
  kind: LabelKind;
  id: string;
  name: string;
  variety: string | null;
  /** Aussaat- bzw. Beginndatum (Anbau), Erntejahr (Charge); schon formatiert. */
  date: string | null;
  /** Fläche (Anbau) bzw. Lagerort (Charge, übergeordneter Ort). */
  place: string | null;
  /** Charge, aus der gesät wurde. */
  lot: string | null;
}

/**
 * Inhalt des QR-Codes: Adresse der App mit `#/q/<ID>`. `appUrl` ist die Adresse der App ohne
 * Hash (z. B. `https://…github.io/Seedly/`); Suchparameter und Hash werden abgeschnitten.
 */
export function qrLink(appUrl: string, id: string): string {
  const base = appUrl.split('#')[0]?.split('?')[0] ?? appUrl;
  return `${base}#/q/${id}`;
}
