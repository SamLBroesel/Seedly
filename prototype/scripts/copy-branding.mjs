// Kopiert freigegebene Branding-Assets aus ../assets/branding in den Prototyp.
// Die Originale bleiben die einzige Quelle; Kopien sind gitignored.
import { cpSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const prototypeRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const brandingRoot = join(prototypeRoot, '..', 'assets', 'branding');

const copies = [
  ['web/favicon.ico', 'public/branding/favicon.ico'],
  ['web/favicon.svg', 'public/branding/favicon.svg'],
  ['web/apple-touch-icon.png', 'public/branding/apple-touch-icon.png'],
  ['web/icon-192.png', 'public/branding/icon-192.png'],
  ['web/icon-512.png', 'public/branding/icon-512.png'],
  ['web/icon-maskable.png', 'public/branding/icon-maskable.png'],
  ['logos/primary-light.svg', 'public/branding/logo-light.svg'],
  ['logos/primary-dark.svg', 'public/branding/logo-dark.svg'],
  ['theme.css', 'src/branding/theme.css'],
];

for (const [source, target] of copies) {
  const targetPath = join(prototypeRoot, target);
  mkdirSync(dirname(targetPath), { recursive: true });
  cpSync(join(brandingRoot, source), targetPath);
}
console.log(`Branding: ${copies.length} Dateien kopiert.`);
