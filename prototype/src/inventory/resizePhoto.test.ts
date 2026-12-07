import { describe, expect, it } from 'vitest';
import { attempts, fitWithin, jpegName, photoMaxEdge } from './resizePhoto';

describe('Foto verkleinern', () => {
  it('passt in die längste Kante und behält das Seitenverhältnis', () => {
    expect(fitWithin(4000, 3000, photoMaxEdge)).toEqual({ width: 2048, height: 1536 });
    expect(fitWithin(3000, 4000, photoMaxEdge)).toEqual({ width: 1536, height: 2048 });
    expect(fitWithin(800, 600, photoMaxEdge)).toEqual({ width: 800, height: 600 });
  });

  it('versucht erst die Qualität, dann kleinere Kanten', () => {
    const steps = attempts();
    expect(steps[0]).toEqual({ edge: 2048, quality: 0.85 });
    expect(steps.map((step) => step.edge)).toEqual(
      [...steps.map((s) => s.edge)].sort((a, b) => b - a),
    );
  });

  it('benennt in .jpg um', () => {
    expect(jpegName('IMG_0001.HEIC')).toBe('IMG_0001.jpg');
    expect(jpegName('beet.png')).toBe('beet.jpg');
    expect(jpegName('ohne')).toBe('ohne.jpg');
    expect(jpegName('  ')).toBe('foto.jpg');
  });
});
