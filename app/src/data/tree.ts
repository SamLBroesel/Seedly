// Allgemeiner Baum für hierarchische Entitäten (Lagerorte 0.2, Gartenflächen 0.3). DOMAIN:
// Hierarchien dürfen keine Zyklen enthalten – auch nicht durch den Abgleich. Deshalb wird nicht
// nur beim Schreiben geprüft, sondern der Baum beim Lesen deterministisch repariert.

export interface TreeItem {
  id: string;
  name: string;
  parentId: string | null;
  deletedAt: number | null;
}

export interface TreeNode<T extends TreeItem> {
  item: T;
  /** Namen vom obersten Knoten bis zu diesem. */
  path: string[];
  depth: number;
  children: TreeNode<T>[];
  /** Im Abgleich entstandener Zyklus wurde hier aufgetrennt (Knoten steht oben). */
  cycleBroken: boolean;
}

export interface Tree<T extends TreeItem> {
  roots: TreeNode<T>[];
  byId: Map<string, TreeNode<T>>;
  /** In Baumreihenfolge (für Auswahllisten). */
  flat: TreeNode<T>[];
  /** Nachfahren eines Knotens einschließlich sich selbst (Verschieben darf nicht hinein). */
  subtree(id: string): Set<string>;
}

/**
 * Baum der aktiven Einträge. Fehlender oder gelöschter Elternknoten: nächster aktiver Vorfahre,
 * sonst oben. Zyklen (zwei Geräte verschieben gleichzeitig A unter B und B unter A) werden an
 * dem Knoten mit der kleinsten ID aufgetrennt, damit alle Geräte denselben Baum zeigen.
 */
export function buildTree<T extends TreeItem>(items: readonly T[], locale: string): Tree<T> {
  const all = new Map(items.map((item) => [item.id, item]));
  const active = new Map(items.filter((item) => item.deletedAt === null).map((i) => [i.id, i]));
  const parentOf = new Map<string, string | null>();
  for (const item of active.values()) {
    let parent = item.parentId;
    const seen = new Set<string>([item.id]);
    while (parent !== null && !active.has(parent) && !seen.has(parent)) {
      seen.add(parent);
      parent = all.get(parent)?.parentId ?? null;
    }
    parentOf.set(item.id, parent !== null && active.has(parent) ? parent : null);
  }
  const broken = new Set<string>();
  for (const id of [...active.keys()].sort()) {
    const seen: string[] = [];
    let current: string | null = id;
    while (current !== null && !seen.includes(current)) {
      seen.push(current);
      current = parentOf.get(current) ?? null;
    }
    if (current !== null) {
      const cycle = seen.slice(seen.indexOf(current));
      const cut = [...cycle].sort()[0] as string;
      parentOf.set(cut, null);
      broken.add(cut);
    }
  }
  const collator = new Intl.Collator(locale, { sensitivity: 'base', numeric: true });
  const childrenOf = new Map<string | null, T[]>();
  for (const item of active.values()) {
    const parent = parentOf.get(item.id) ?? null;
    const list = childrenOf.get(parent);
    if (list) list.push(item);
    else childrenOf.set(parent, [item]);
  }
  const sorted = (list: T[] | undefined) =>
    [...(list ?? [])].sort((a, b) => collator.compare(a.name, b.name) || a.id.localeCompare(b.id));
  const byId = new Map<string, TreeNode<T>>();
  const build = (item: T, path: string[], depth: number): TreeNode<T> => {
    const node: TreeNode<T> = {
      item,
      path: [...path, item.name],
      depth,
      children: [],
      cycleBroken: broken.has(item.id),
    };
    byId.set(item.id, node);
    node.children = sorted(childrenOf.get(item.id)).map((child) =>
      build(child, node.path, depth + 1),
    );
    return node;
  };
  const roots = sorted(childrenOf.get(null)).map((item) => build(item, [], 0));
  const flat: TreeNode<T>[] = [];
  const walk = (node: TreeNode<T>) => {
    flat.push(node);
    node.children.forEach(walk);
  };
  roots.forEach(walk);
  return {
    roots,
    byId,
    flat,
    subtree(id) {
      const result = new Set<string>();
      const collect = (current: TreeNode<T>) => {
        result.add(current.item.id);
        current.children.forEach(collect);
      };
      const node = byId.get(id);
      if (node) collect(node);
      return result;
    },
  };
}

/**
 * Wirksamer Knoten eines Verweises: der eigene, oder bei gelöschtem Knoten der nächste aktive
 * übergeordnete; null = ohne Zuordnung.
 */
export function effectiveNode<T extends TreeItem>(
  id: string | null,
  all: ReadonlyMap<string, T>,
  tree: Tree<T>,
): TreeNode<T> | null {
  let current = id;
  const seen = new Set<string>();
  while (current !== null && !seen.has(current)) {
    seen.add(current);
    const node = tree.byId.get(current);
    if (node) return node;
    current = all.get(current)?.parentId ?? null;
  }
  return null;
}
