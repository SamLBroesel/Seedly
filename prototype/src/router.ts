// Hash-Routing: GitHub Pages kennt keine Server-Rewrites; #-Adressen überstehen jeden Reload.
export type Route =
  | { name: 'home' }
  | { name: 'inventory' }
  | { name: 'diagnostics' }
  | { name: 'drive-test' }
  | { name: 'dropbox-test' }
  | { name: 'not-found'; path: string };

export type PageName = Exclude<Route['name'], 'not-found'>;

const paths: Record<PageName, string> = {
  home: '/',
  inventory: '/bestand',
  diagnostics: '/diagnose',
  'drive-test': '/drive-test',
  'dropbox-test': '/dropbox-test',
};

export function parseHash(hash: string): Route {
  const path = hash.replace(/^#/, '').split('?')[0] || '/';
  const normalized = path.length > 1 ? path.replace(/\/+$/, '') : path;
  const match = (Object.keys(paths) as PageName[]).find((name) => paths[name] === normalized);
  return match ? { name: match } : { name: 'not-found', path: normalized };
}

export function hrefFor(name: PageName): string {
  return `#${paths[name]}`;
}
