import type { FolderRecord, LinkRecord } from '@/types/domain';

export interface FolderTreeNode {
  folder: FolderRecord;
  children: FolderTreeNode[];
  directCount: number;
  recursiveCount: number;
  depth: number;
}

/**
 * Checks if `candidateChildId` is equal to `ancestorId` or is a descendant of `ancestorId`.
 * Used to prevent circular folder moves.
 */
export function isDescendantOrSelf(
  folders: FolderRecord[],
  ancestorId: string,
  candidateChildId: string | null
): boolean {
  if (!candidateChildId) return false;
  if (ancestorId === candidateChildId) return true;

  const byId = new Map(folders.map((f) => [f.id, f]));
  let current: FolderRecord | undefined = byId.get(candidateChildId);
  const visited = new Set<string>();

  while (current && current.parent_id) {
    if (visited.has(current.id)) break; // guard against corrupted cycles
    visited.add(current.id);
    if (current.parent_id === ancestorId) return true;
    current = byId.get(current.parent_id);
  }
  return false;
}

/**
 * Collects a folder's ID and all descendant folder IDs.
 */
export function getDescendantFolderIds(
  folders: FolderRecord[],
  rootFolderId: string
): string[] {
  const childrenByParent = new Map<string, FolderRecord[]>();
  for (const f of folders) {
    if (f.parent_id) {
      const list = childrenByParent.get(f.parent_id) ?? [];
      list.push(f);
      childrenByParent.set(f.parent_id, list);
    }
  }

  const result: string[] = [];
  const queue: string[] = [rootFolderId];
  const visited = new Set<string>();

  while (queue.length > 0) {
    const id = queue.shift()!;
    if (visited.has(id)) continue;
    visited.add(id);
    result.push(id);
    const kids = childrenByParent.get(id) ?? [];
    for (const k of kids) {
      queue.push(k.id);
    }
  }
  return result;
}

/**
 * Returns breadcrumb path from root ancestor down to target folder.
 */
export function getFolderBreadcrumbs(
  folders: FolderRecord[],
  folderId: string | null
): FolderRecord[] {
  if (!folderId) return [];
  const byId = new Map(folders.map((f) => [f.id, f]));
  const chain: FolderRecord[] = [];
  const visited = new Set<string>();

  let current = byId.get(folderId);
  while (current) {
    if (visited.has(current.id)) break;
    visited.add(current.id);
    chain.unshift(current);
    current = current.parent_id ? byId.get(current.parent_id) : undefined;
  }
  return chain;
}

/**
 * Builds a sorted folder tree with both direct and recursive active link counts.
 */
export function buildFolderTree(
  folders: FolderRecord[],
  links: LinkRecord[]
): FolderTreeNode[] {
  const directCounts = new Map<string, number>();
  for (const link of links) {
    if (link.is_deleted || link.is_archived || !link.folder_id) continue;
    directCounts.set(link.folder_id, (directCounts.get(link.folder_id) ?? 0) + 1);
  }

  const childrenByParent = new Map<string | null, FolderRecord[]>();
  const folderIds = new Set(folders.map((f) => f.id));

  for (const f of folders) {
    // If parent_id points to a missing folder, treat as root to keep orphan folders visible
    const pid = f.parent_id && folderIds.has(f.parent_id) ? f.parent_id : null;
    const list = childrenByParent.get(pid) ?? [];
    list.push(f);
    childrenByParent.set(pid, list);
  }

  const sortFolders = (arr: FolderRecord[]) =>
    arr.slice().sort((a, b) => {
      if (a.sort_order !== b.sort_order) return a.sort_order - b.sort_order;
      return a.name.localeCompare(b.name);
    });

  const buildNode = (folder: FolderRecord, depth: number, visited: Set<string>): FolderTreeNode => {
    const nextVisited = new Set(visited);
    nextVisited.add(folder.id);

    const rawKids = sortFolders(childrenByParent.get(folder.id) ?? []).filter(
      (k) => !nextVisited.has(k.id)
    );
    const children = rawKids.map((k) => buildNode(k, depth + 1, nextVisited));
    const directCount = directCounts.get(folder.id) ?? 0;
    const recursiveCount =
      directCount + children.reduce((sum, c) => sum + c.recursiveCount, 0);

    return {
      folder,
      children,
      directCount,
      recursiveCount,
      depth,
    };
  };

  return sortFolders(childrenByParent.get(null) ?? []).map((f) =>
    buildNode(f, 0, new Set())
  );
}
