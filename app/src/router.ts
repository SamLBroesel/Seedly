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
  | { name: 'not-found'; path: string };

export type PageName = Exclude<Route['name'], 'not-found' | 'plant'>;

const paths: Record<PageName, string> = {
  home: '/',
  settings: '/einstellungen',
  workspaces: '/arbeitsbereiche',
  diagnostics: '/diagnose',
  sync: '/abgleich',
  plants: '/pflanzen',
};

const plantPrefix = '/pflanzen/';

export function parseHash(hash: string): Route {
  const path = hash.replace(/^#/, '').split('?')[0] || '/';
  const normalized = path.length > 1 ? path.replace(/\/+$/, '') : path;
  if (normalized.startsWith(plantPrefix)) {
    const ref = safeDecode(normalized.slice(plantPrefix.length));
    if (ref && /^(system:[a-z0-9-]+|[0-9a-f-]{36})$/.test(ref)) return { name: 'plant', ref };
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

function safeDecode(text: string): string | null {
  try {
    return decodeURIComponent(text);
  } catch {
    return null;
  }
}
