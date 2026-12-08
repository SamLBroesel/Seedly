import { DomainError } from '../data/repository';

// Fotos vor dem Speichern verkleinern (Entscheidung Auftraggeber 2026-12-07): Anzeige auf dem
// Handy reicht, Ziel etwa 1–2 MB, hart höchstens 5 MB (prüft das Repository).
// Neu kodieren als JPEG entfernt zugleich Metadaten wie den Aufnahmeort (Datenschutz).

/** Längste Kante in Pixeln: mehr als jede übliche Handy-Anzeige braucht. */
export const photoMaxEdge = 2048;
/** Zielgröße; wird sie überschritten, erst Qualität, dann Kantenlänge reduzieren. */
export const photoTargetBytes = 2 * 1024 * 1024;
const edges = [photoMaxEdge, 1600, 1280] as const;
const qualities = [0.85, 0.75, 0.65] as const;

export interface ResizedPhoto {
  data: ArrayBuffer;
  mimeType: 'image/jpeg';
  width: number;
  height: number;
}

/** Maße innerhalb der Kantenlänge, Seitenverhältnis erhalten, nie vergrößern. */
export function fitWithin(width: number, height: number, maxEdge: number) {
  const scale = Math.min(1, maxEdge / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

/** Dateiname mit Endung .jpg (Inhalt ist nach dem Verkleinern immer JPEG). */
export function jpegName(name: string): string {
  const base = name.trim().replace(/\.[^./\\]+$/, '') || 'foto';
  return `${base}.jpg`;
}

/**
 * Reihenfolge der Versuche: je Kantenlänge die Qualitätsstufen; der erste Versuch unter der
 * Zielgröße gewinnt, sonst der kleinste.
 */
export function attempts(): { edge: number; quality: number }[] {
  return edges.flatMap((edge) => qualities.map((quality) => ({ edge, quality })));
}

export async function resizePhoto(file: Blob): Promise<ResizedPhoto> {
  let bitmap: ImageBitmap;
  try {
    // Ausrichtung aus den Kameradaten übernehmen (hochkant bleibt hochkant).
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw new DomainError('attachment-format', `Bild nicht lesbar (${file.type || 'unbekannt'})`);
  }
  try {
    let best: ResizedPhoto | null = null;
    let lastEdge = 0;
    let canvas: HTMLCanvasElement | null = null;
    for (const { edge, quality } of attempts()) {
      const size = fitWithin(bitmap.width, bitmap.height, edge);
      if (!canvas || edge !== lastEdge) {
        // Kleineres Bild als die Kante: keine weiteren Kantenstufen nötig.
        if (canvas && size.width === canvas.width && size.height === canvas.height) continue;
        canvas = draw(bitmap, size.width, size.height);
        lastEdge = edge;
      }
      const blob = await toJpeg(canvas, quality);
      const result: ResizedPhoto = {
        data: await blob.arrayBuffer(),
        mimeType: 'image/jpeg',
        width: size.width,
        height: size.height,
      };
      if (!best || result.data.byteLength < best.data.byteLength) best = result;
      if (result.data.byteLength <= photoTargetBytes) return result;
    }
    if (!best) throw new DomainError('attachment-format', 'Bild konnte nicht kodiert werden');
    return best;
  } finally {
    bitmap.close();
  }
}

function draw(bitmap: ImageBitmap, width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) throw new DomainError('attachment-format', 'Zeichenfläche nicht verfügbar');
  // JPEG kennt keine Transparenz: transparente Bereiche weiß statt schwarz.
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, width, height);
  context.imageSmoothingQuality = 'high';
  context.drawImage(bitmap, 0, 0, width, height);
  return canvas;
}

function toJpeg(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) =>
        blob ? resolve(blob) : reject(new DomainError('attachment-format', 'JPEG fehlgeschlagen')),
      'image/jpeg',
      quality,
    );
  });
}
