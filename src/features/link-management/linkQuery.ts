import type {
  CategoryRecord,
  CollectionLinkRecord,
  FolderRecord,
  LinkFilterState,
  LinkRecord,
  LinkTagRecord,
  TagRecord,
} from '@/types/domain';
import { getDescendantFolderIds } from '@/features/folder-management/folderUtils';

export const DEFAULT_FILTER_STATE: LinkFilterState = {
  search: '',
  platform: 'all',
  mediaType: 'all',
  folderId: 'all',
  categoryId: 'all',
  tagId: 'all',
  collectionId: 'all',
  sourceType: 'all',
  importSessionId: 'all',
  dateFrom: '',
  dateTo: '',
  scope: 'all',
  sort: 'newest',
};

export interface QueryLookupMaps {
  folders: FolderRecord[];
  folderNameById: Map<string, string>;
  categoryNameById: Map<string, string>;
  tagsByLinkId: Map<string, TagRecord[]>;
  tagIdsByLinkId: Map<string, Set<string>>;
  linkIdsByCollectionId: Map<string, Set<string>>;
}

export function buildQueryLookupMaps(
  folders: FolderRecord[],
  categories: CategoryRecord[],
  tags: TagRecord[],
  linkTags: LinkTagRecord[],
  collectionLinks: CollectionLinkRecord[]
): QueryLookupMaps {
  const folderNameById = new Map(folders.map((f) => [f.id, f.name]));
  const categoryNameById = new Map(categories.map((c) => [c.id, c.name]));
  const tagById = new Map(tags.map((t) => [t.id, t]));

  const tagsByLinkId = new Map<string, TagRecord[]>();
  const tagIdsByLinkId = new Map<string, Set<string>>();

  for (const lt of linkTags) {
    const tag = tagById.get(lt.tag_id);
    if (!tag) continue;
    const list = tagsByLinkId.get(lt.link_id) ?? [];
    list.push(tag);
    tagsByLinkId.set(lt.link_id, list);

    const set = tagIdsByLinkId.get(lt.link_id) ?? new Set<string>();
    set.add(tag.id);
    tagIdsByLinkId.set(lt.link_id, set);
  }

  const linkIdsByCollectionId = new Map<string, Set<string>>();
  for (const cl of collectionLinks) {
    const set = linkIdsByCollectionId.get(cl.collection_id) ?? new Set<string>();
    set.add(cl.link_id);
    linkIdsByCollectionId.set(cl.collection_id, set);
  }

  return {
    folders,
    folderNameById,
    categoryNameById,
    tagsByLinkId,
    tagIdsByLinkId,
    linkIdsByCollectionId,
  };
}

export function filterAndSortLinks(
  links: LinkRecord[],
  filter: LinkFilterState,
  maps: QueryLookupMaps,
  includeSubfolders = false
): LinkRecord[] {
  const q = filter.search.trim().toLowerCase();

  let folderScopeSet: Set<string> | null = null;
  if (filter.folderId !== 'all' && filter.folderId !== 'unfiled') {
    if (includeSubfolders) {
      folderScopeSet = new Set(getDescendantFolderIds(maps.folders, filter.folderId));
    } else {
      folderScopeSet = new Set([filter.folderId]);
    }
  }

  const collectionMemberSet =
    filter.collectionId !== 'all'
      ? maps.linkIdsByCollectionId.get(filter.collectionId) ?? new Set<string>()
      : null;

  const fromMs = filter.dateFrom ? Date.parse(filter.dateFrom) : null;
  const toMs = filter.dateTo ? Date.parse(`${filter.dateTo}T23:59:59.999Z`) : null;

  const filtered = links.filter((l) => {
    // Scope filtering
    if (filter.scope === 'trash') {
      if (!l.is_deleted) return false;
    } else {
      if (l.is_deleted) return false;
      if (filter.scope === 'archived') {
        if (!l.is_archived) return false;
      } else if (filter.scope === 'sort_inbox') {
        if (l.is_archived || l.folder_id !== null) return false;
      } else if (
        filter.scope !== 'folder' &&
        filter.scope !== 'collection' &&
        filter.scope !== 'category'
      ) {
        if (l.is_archived) return false;
      }
    }

    if (filter.scope === 'favorites' && !l.is_favorite) return false;
    if (filter.scope === 'recent_viewed' && !l.last_viewed_at) return false;

    // Facets
    if (filter.platform !== 'all' && l.platform !== filter.platform) return false;
    if (filter.mediaType !== 'all' && l.media_type !== filter.mediaType) return false;
    if (filter.sourceType !== 'all' && l.source_type !== filter.sourceType) return false;
    if (filter.importSessionId !== 'all' && l.import_session_id !== filter.importSessionId) {
      return false;
    }
    if (filter.categoryId !== 'all' && l.category_id !== filter.categoryId) return false;

    if (filter.folderId === 'unfiled' && l.folder_id !== null) return false;
    if (folderScopeSet && (!l.folder_id || !folderScopeSet.has(l.folder_id))) return false;

    if (collectionMemberSet && !collectionMemberSet.has(l.id)) return false;

    if (filter.tagId !== 'all') {
      const linkTagIds = maps.tagIdsByLinkId.get(l.id);
      if (!linkTagIds || !linkTagIds.has(filter.tagId)) return false;
    }

    if (fromMs || toMs) {
      const createdMs = Date.parse(l.created_at);
      if (fromMs && createdMs < fromMs) return false;
      if (toMs && createdMs > toMs) return false;
    }

    if (q) {
      const linkTags = maps.tagsByLinkId.get(l.id) ?? [];
      const folderName = l.folder_id ? maps.folderNameById.get(l.folder_id) ?? '' : '';
      const categoryName = l.category_id ? maps.categoryNameById.get(l.category_id) ?? '' : '';

      const hit =
        l.title.toLowerCase().includes(q) ||
        l.original_url.toLowerCase().includes(q) ||
        l.normalized_url.toLowerCase().includes(q) ||
        l.domain.toLowerCase().includes(q) ||
        (l.description?.toLowerCase().includes(q) ?? false) ||
        (l.personal_notes?.toLowerCase().includes(q) ?? false) ||
        (l.original_context?.toLowerCase().includes(q) ?? false) ||
        (l.sender?.toLowerCase().includes(q) ?? false) ||
        folderName.toLowerCase().includes(q) ||
        categoryName.toLowerCase().includes(q) ||
        linkTags.some((t) => t.name.toLowerCase().includes(q));

      if (!hit) return false;
    }

    return true;
  });

  // Sort
  const effectiveSort =
    filter.scope === 'recent_viewed' && filter.sort === 'newest'
      ? 'recently_viewed'
      : filter.sort;

  filtered.sort((a, b) => {
    switch (effectiveSort) {
      case 'custom':
        return (
          (a.sort_order ?? 0) - (b.sort_order ?? 0) ||
          b.created_at.localeCompare(a.created_at)
        );
      case 'oldest':
        return a.created_at.localeCompare(b.created_at);
      case 'title_asc':
        return a.title.localeCompare(b.title);
      case 'title_desc':
        return b.title.localeCompare(a.title);
      case 'recently_viewed':
        return (b.last_viewed_at ?? '').localeCompare(a.last_viewed_at ?? '');
      case 'platform':
        return a.platform.localeCompare(b.platform) || b.created_at.localeCompare(a.created_at);
      case 'domain':
        return a.domain.localeCompare(b.domain) || b.created_at.localeCompare(a.created_at);
      case 'newest':
      default:
        return b.created_at.localeCompare(a.created_at);
    }
  });

  return filtered;
}
