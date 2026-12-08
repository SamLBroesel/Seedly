// Kopiert freigegebene Branding-Assets aus ../assets/branding in die App.
// Die Originale bleiben die einzige Quelle; Kopien sind gitignored.
import { cpSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const appRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const brandingRoot = join(appRoot, '..', 'assets', 'branding');

const copies = [
  ['web/favicon.ico', 'public/branding/favicon.ico'],
  ['web/favicon.svg', 'public/branding/favicon.svg'],
  ['web/apple-touch-icon.png', 'public/branding/apple-touch-icon.png'],
  ['web/icon-192.png', 'public/branding/icon-192.png'],
  ['web/icon-512.png', 'public/branding/icon-512.png'],
  ['web/icon-maskable.png', 'public/branding/icon-maskable.png'],
  ['logos/primary-light.svg', 'public/branding/logo-light.svg'],
  ['logos/primary-dark.svg', 'public/branding/logo-dark.svg'],
  ['icons/dashboard.svg', 'public/branding/icons/dashboard.svg'],
  ['icons/settings.svg', 'public/branding/icons/settings.svg'],
  ['icons/plant.svg', 'public/branding/icons/plant.svg'],
  ['icons/storage.svg', 'public/branding/icons/storage.svg'],
  ['icons/search.svg', 'public/branding/icons/search.svg'],
  ['icons/bed.svg', 'public/branding/icons/bed.svg'],
  ['icons/calendar.svg', 'public/branding/icons/calendar.svg'],
  ['icons/pre-grow.svg', 'public/branding/icons/pre-grow.svg'],
  ['icons/direct-sow.svg', 'public/branding/icons/direct-sow.svg'],
  ['icons/prick-out.svg', 'public/branding/icons/prick-out.svg'],
  ['icons/plant-out.svg', 'public/branding/icons/plant-out.svg'],
  ['icons/water.svg', 'public/branding/icons/water.svg'],
  ['icons/fertilize.svg', 'public/branding/icons/fertilize.svg'],
  ['icons/prune.svg', 'public/branding/icons/prune.svg'],
  ['icons/harvest.svg', 'public/branding/icons/harvest.svg'],
  ['icons/seed-collect.svg', 'public/branding/icons/seed-collect.svg'],
  ['theme.css', 'src/branding/theme.css'],
];

for (const [source, target] of copies) {
  const targetPath = join(appRoot, target);
  mkdirSync(dirname(targetPath), { recursive: true });
  cpSync(join(brandingRoot, source), targetPath);
}
console.log(`Branding: ${copies.length} Dateien kopiert.`);
