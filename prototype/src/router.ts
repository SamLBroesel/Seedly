// Hash-Routing: GitHub Pages kennt keine Server-Rewrites; #-Adressen überstehen jeden Reload.
export type Route =
  { name: 'home' } | { name: 'diagnostics' } | { name: 'not-found'; path: string };

const paths = {
  home: '/',
  diagnostics: '/diagnose',
} as const;

export function parseHash(hash: string): Route {
  const path = hash.replace(/^#/, '').split('?')[0] || '/';
  const normalized = path.length > 1 ? path.replace(/\/+$/, '') : path;
  if (normalized === paths.home) return { name: 'home' };
  if (normalized === paths.diagnostics) return { name: 'diagnostics' };
  return { name: 'not-found', path: normalized };
}

export function hrefFor(name: keyof typeof paths): string {
  return `#${paths[name]}`;
}
