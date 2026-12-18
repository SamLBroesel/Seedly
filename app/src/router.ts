// Hash-Routing: GitHub Pages kennt keine Server-Rewrites; #-Adressen überstehen jeden Reload.
export type Route =
  | { name: 'home' }
  | { name: 'settings' }
  | { name: 'workspaces' }
  | { name: 'diagnostics' }
  | { name: 'sync' }
  | { name: 'plants' }
  /** Pflanze der Bibliothek: `system:<key>` oder ID einer eigenen Pflanze. */
  | { name: 'plant'; ref: string }
  | { name: 'inventory' }
  | { name: 'locations' }
  | { name: 'shopping' }
  | { name: 'search' }
  | { name: 'garden' }
  | { name: 'areas' }
  | { name: 'planning' }
  /** Tagebuch (0.5 Schritt 1). */
  | { name: 'journal' }
  /** Tagebucheintrag (ID). */
  | { name: 'journalEntry'; id: string }
  /** Ernte erfassen (0.5 Schritt 2, Schnellaktion). */
  | { name: 'harvest' }
  /** Statistik einer Saison (0.5 Schritt 3). */
  | { name: 'statistics' }
  /** Saisonrückblick (0.5 Schritt 4), Parameter `saison`. */
  | { name: 'review' }
  | { name: 'calendar' }
  | { name: 'rules' }
  /** Etiketten drucken (0.4 Schritt 4). */
  | { name: 'labels' }
  /** QR-Adresse eines Etiketts: sucht die ID und leitet weiter. */
  | { name: 'qr'; id: string }
  /** Anbaugruppe (ID). */
  | { name: 'group'; id: string }
  /** Einzelpflanze einer Anbaugruppe (ID, 0.4 Schritt 3). */
  | { name: 'individual'; id: string }
  /** Charge des Bestands (ID). */
  | { name: 'lot'; id: string }
  | { name: 'not-found'; path: string };

export type PageName = Exclude<
  Route['name'],
  'not-found' | 'plant' | 'lot' | 'group' | 'individual' | 'qr' | 'journalEntry'
>;

const paths: Record<PageName, string> = {
  home: '/',
  settings: '/einstellungen',
  workspaces: '/arbeitsbereiche',
  diagnostics: '/diagnose',
  sync: '/abgleich',
  plants: '/pflanzen',
  inventory: '/bestand',
  locations: '/bestand/lagerorte',
  shopping: '/bestand/einkauf',
  search: '/suche',
  garden: '/garten',
  areas: '/garten/flaechen',
  planning: '/garten/planung',
  journal: '/garten/tagebuch',
  harvest: '/garten/ernte',
  statistics: '/garten/statistik',
  review: '/garten/rueckblick',
  calendar: '/kalender',
  rules: '/kalender/regeln',
  labels: '/etiketten',
};

const plantPrefix = '/pflanzen/';
const lotPrefix = '/bestand/charge/';
const groupPrefix = '/garten/anbau/';
const individualPrefix = '/garten/pflanze/';
const qrPrefix = '/q/';
const journalEntryPrefix = '/garten/tagebuch/';
const idPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function parseHash(hash: string): Route {
  const path = hash.replace(/^#/, '').split('?')[0] || '/';
  const normalized = path.length > 1 ? path.replace(/\/+$/, '') : path;
  if (normalized.startsWith(plantPrefix)) {
    const ref = safeDecode(normalized.slice(plantPrefix.length));
    if (ref && /^(system:[a-z0-9-]+|[0-9a-f-]{36})$/.test(ref)) return { name: 'plant', ref };
  }
  if (normalized.startsWith(lotPrefix)) {
    const id = normalized.slice(lotPrefix.length);
    if (idPattern.test(id)) return { name: 'lot', id };
  }
  if (normalized.startsWith(groupPrefix)) {
    const id = normalized.slice(groupPrefix.length);
    if (idPattern.test(id)) return { name: 'group', id };
  }
  if (normalized.startsWith(individualPrefix)) {
    const id = normalized.slice(individualPrefix.length);
    if (idPattern.test(id)) return { name: 'individual', id };
  }
  if (normalized.startsWith(journalEntryPrefix)) {
    const id = normalized.slice(journalEntryPrefix.length);
    if (idPattern.test(id)) return { name: 'journalEntry', id };
  }
  if (normalized.startsWith(qrPrefix)) {
    const id = normalized.slice(qrPrefix.length).toLowerCase();
    if (idPattern.test(id)) return { name: 'qr', id };
  }
  const match = (Object.keys(paths) as PageName[]).find((name) => paths[name] === normalized);
  return match ? { name: match } : { name: 'not-found', path: normalized };
}

export function hrefFor(name: PageName): string {
  return `#${paths[name]}`;
}

export function hrefForPlant(ref: string): string {
  return `#${plantPrefix}${encodeURIComponent(ref)}`;
}

export function hrefForLot(id: string): string {
  return `#${lotPrefix}${id}`;
}

export function hrefForGroup(id: string): string {
  return `#${groupPrefix}${id}`;
}

export function hrefForIndividual(id: string): string {
  return `#${individualPrefix}${id}`;
}

/** Anbau beginnen mit vorgewählter Charge oder Pflanze (Hash-Parameter, Route bleibt „garden“). */
export function hrefForSowing(preset: { lotId?: string; plantRef?: string }): string {
  const params = new URLSearchParams();
  if (preset.lotId) params.set('charge', preset.lotId);
  if (preset.plantRef) params.set('pflanze', preset.plantRef);
  return `#${paths.garden}?${params.toString()}`;
}

/** Planung mit vorgewählter Pflanze (0.4, E9) bzw. Saison (0.5, Rückblick). */
export function hrefForPlanning(plantRef?: string, season?: number): string {
  const params = new URLSearchParams();
  if (plantRef) params.set('pflanze', plantRef);
  if (season !== undefined) params.set('saison', String(season));
  const query = params.toString();
  return query ? `#${paths.planning}?${query}` : `#${paths.planning}`;
}

/** Saisonrückblick einer Saison (0.5 Schritt 4). */
export function hrefForReview(season: number): string {
  return `#${paths.review}?${new URLSearchParams({ saison: String(season) }).toString()}`;
}

/** Bestand, gefiltert auf einen Lagerort (Ziel eines Etiketts am Lagerort). */
export function hrefForInventoryAt(locationId: string): string {
  return `#${paths.inventory}?${new URLSearchParams({ ort: locationId }).toString()}`;
}

/** Etiketten mit vorgewählten Objekten. */
export function hrefForLabels(ids: readonly string[] = []): string {
  return ids.length > 0
    ? `#${paths.labels}?${new URLSearchParams({ ids: ids.join(',') }).toString()}`
    : `#${paths.labels}`;
}

/**
 * Tagebuch, gefiltert auf einen Bezug (`<art>:<id>`); `write` öffnet „Eintrag schreiben“ mit
 * diesem Bezug, `measure` dazu gleich eine Zeile für einen Messwert (0.5 Schritt 2).
 */
export function hrefForJournal(
  subject?: string | null,
  options: { write?: boolean; measure?: boolean } = {},
): string {
  const params = new URLSearchParams();
  if (subject) params.set('bezug', subject);
  if (options.write || options.measure) params.set('neu', '1');
  if (options.measure) params.set('messwert', '1');
  const query = params.toString();
  return query ? `#${paths.journal}?${query}` : `#${paths.journal}`;
}

/** Ernte erfassen, optional für eine Gruppe oder eine Einzelpflanze vorgewählt. */
export function hrefForHarvest(preset: { groupId?: string; plantId?: string } = {}): string {
  const params = new URLSearchParams();
  if (preset.groupId) params.set('gruppe', preset.groupId);
  if (preset.plantId) params.set('pflanze', preset.plantId);
  const query = params.toString();
  return query ? `#${paths.harvest}?${query}` : `#${paths.harvest}`;
}

export function hrefForJournalEntry(id: string): string {
  return `#${journalEntryPrefix}${id}`;
}

/** Parameter hinter „?“ in der Hash-Adresse. */
export function hashParams(hash: string = window.location.hash): URLSearchParams {
  return new URLSearchParams(hash.split('?')[1] ?? '');
}

function safeDecode(text: string): string | null {
  try {
    return decodeURIComponent(text);
  } catch {
    return null;
  }
}
