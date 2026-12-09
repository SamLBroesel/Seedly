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
  | { name: 'calendar' }
  | { name: 'rules' }
  /** Anbaugruppe (ID). */
  | { name: 'group'; id: string }
  /** Charge des Bestands (ID). */
  | { name: 'lot'; id: string }
  | { name: 'not-found'; path: string };

export type PageName = Exclude<Route['name'], 'not-found' | 'plant' | 'lot' | 'group'>;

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
  calendar: '/kalender',
  rules: '/kalender/regeln',
};

const plantPrefix = '/pflanzen/';
const lotPrefix = '/bestand/charge/';
const groupPrefix = '/garten/anbau/';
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

/** Anbau beginnen mit vorgewählter Charge oder Pflanze (Hash-Parameter, Route bleibt „garden“). */
export function hrefForSowing(preset: { lotId?: string; plantRef?: string }): string {
  const params = new URLSearchParams();
  if (preset.lotId) params.set('charge', preset.lotId);
  if (preset.plantRef) params.set('pflanze', preset.plantRef);
  return `#${paths.garden}?${params.toString()}`;
}

/** Planung mit vorgewählter Pflanze (0.4, E9). */
export function hrefForPlanning(plantRef?: string): string {
  return plantRef
    ? `#${paths.planning}?${new URLSearchParams({ pflanze: plantRef }).toString()}`
    : `#${paths.planning}`;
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
