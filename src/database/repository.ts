import { db, LOCAL_DEFAULT_USER_ID } from './dexieDb';
import type {
  CategoryRecord,
  CollectionLinkRecord,
  CollectionRecord,
  FolderRecord,
  ImportHistoryRecord,
  LinkMetadata,
  LinkRecord,
  LinkTagRecord,
  MediaType,
  PlatformType,
  SourceType,
  SyncTable,
  TagRecord,
} from '@/types/domain';
import { generateUuid, nowIso } from '@/utils/id';
import {
  getDescendantFolderIds,
  isDescendantOrSelf,
} from '@/features/folder-management/folderUtils';

async function enqueueSync(
  table: SyncTable,
  recordId: string,
  operation: 'upsert' | 'delete',
  payload: Record<string, unknown>,
  userId: string
): Promise<void> {
  // Do not enqueue sync for purely local guest mode
  if (userId === LOCAL_DEFAULT_USER_ID) return;
  const ts = nowIso();
  const queueId = `${table}::${recordId}`;
  await db.sync_queue.put({
    id: queueId,
    table,
    record_id: recordId,
    operation,
    payload,
    updated_at: ts,
    retries: 0,
  });
}

async function logActivity(
  userId: string,
  linkId: string | null,
  action: string,
  details: Record<string, unknown> = {}
): Promise<void> {
  await db.activity_log.put({
    id: generateUuid(),
    user_id: userId,
    link_id: linkId,
    action,
    details,
    created_at: nowIso(),
  });
}

export interface CreateLinkInput {
  userId: string;
  originalUrl: string;
  normalizedUrl: string;
  title: string;
  description?: string | null;
  domain: string;
  faviconUrl?: string | null;
  thumbnailUrl?: string | null;
  platform: PlatformType;
  mediaType: MediaType;
  sourceType: SourceType;
  sourceFile?: string | null;
  sender?: string | null;
  sourceTimestamp?: string | null;
  originalContext?: string | null;
  personalNotes?: string | null;
  folderId?: string | null;
  categoryId?: string | null;
  importSessionId?: string | null;
  metadata?: LinkMetadata;
  tagIds?: string[];
}

export async function createLink(input: CreateLinkInput): Promise<LinkRecord> {
  const ts = nowIso();
  const record: LinkRecord = {
    id: generateUuid(),
    user_id: input.userId,
    original_url: input.originalUrl,
    normalized_url: input.normalizedUrl,
    title: input.title.trim() || input.domain || input.originalUrl,
    description: input.description ?? null,
    domain: input.domain,
    favicon_url: input.faviconUrl ?? null,
    thumbnail_url: input.thumbnailUrl ?? null,
    platform: input.platform,
    media_type: input.mediaType,
    source_type: input.sourceType,
    source_file: input.sourceFile ?? null,
    sender: input.sender ?? null,
    source_timestamp: input.sourceTimestamp ?? null,
    original_context: input.originalContext ?? null,
    personal_notes: input.personalNotes ?? null,
    folder_id: input.folderId ?? null,
    category_id: input.categoryId ?? null,
    import_session_id: input.importSessionId ?? null,
    is_favorite: false,
    is_archived: false,
    is_deleted: false,
    sort_order: -Date.now(),
    metadata: input.metadata ?? {},
    created_at: ts,
    updated_at: ts,
    last_viewed_at: null,
  };

  await db.transaction('rw', [db.links, db.link_tags, db.sync_queue, db.activity_log], async () => {
    await db.links.put(record);
    await enqueueSync('links', record.id, 'upsert', record as unknown as Record<string, unknown>, input.userId);

    if (input.tagIds && input.tagIds.length > 0) {
      for (const tagId of input.tagIds) {
        const lt: LinkTagRecord = {
          id: `${record.id}::${tagId}`,
          link_id: record.id,
          tag_id: tagId,
          user_id: input.userId,
          created_at: ts,
        };
        await db.link_tags.put(lt);
        await enqueueSync('link_tags', lt.id, 'upsert', lt as unknown as Record<string, unknown>, input.userId);
      }
    }

    await logActivity(input.userId, record.id, 'create_link', { url: record.normalized_url });
  });

  return record;
}

export async function createLinksBatch(inputs: CreateLinkInput[]): Promise<LinkRecord[]> {
  if (inputs.length === 0) return [];
  const records: LinkRecord[] = [];
  const tagRows: LinkTagRecord[] = [];
  const tsBase = Date.now();

  for (let i = 0; i < inputs.length; i++) {
    const input = inputs[i];
    const ts = new Date(tsBase + i).toISOString();
    const record: LinkRecord = {
      id: generateUuid(),
      user_id: input.userId,
      original_url: input.originalUrl,
      normalized_url: input.normalizedUrl,
      title: input.title.trim() || input.domain || input.originalUrl,
      description: input.description ?? null,
      domain: input.domain,
      favicon_url: input.faviconUrl ?? null,
      thumbnail_url: input.thumbnailUrl ?? null,
      platform: input.platform,
      media_type: input.mediaType,
      source_type: input.sourceType,
      source_file: input.sourceFile ?? null,
      sender: input.sender ?? null,
      source_timestamp: input.sourceTimestamp ?? null,
      original_context: input.originalContext ?? null,
      personal_notes: input.personalNotes ?? null,
      folder_id: input.folderId ?? null,
      category_id: input.categoryId ?? null,
      import_session_id: input.importSessionId ?? null,
      is_favorite: false,
      is_archived: false,
      is_deleted: false,
      sort_order: -(tsBase + i),
      metadata: input.metadata ?? {},
      created_at: ts,
      updated_at: ts,
      last_viewed_at: null,
    };
    records.push(record);

    if (input.tagIds) {
      for (const tagId of input.tagIds) {
        tagRows.push({
          id: `${record.id}::${tagId}`,
          link_id: record.id,
          tag_id: tagId,
          user_id: input.userId,
          created_at: ts,
        });
      }
    }
  }

  await db.transaction('rw', [db.links, db.link_tags, db.sync_queue], async () => {
    await db.links.bulkPut(records);
    if (tagRows.length > 0) {
      await db.link_tags.bulkPut(tagRows);
    }
    const queueItems = [
      ...records
        .filter((r) => r.user_id !== LOCAL_DEFAULT_USER_ID)
        .map((r) => ({
          id: `links::${r.id}`,
          table: 'links' as const,
          record_id: r.id,
          operation: 'upsert' as const,
          payload: r as unknown as Record<string, unknown>,
          updated_at: r.updated_at,
          retries: 0,
        })),
      ...tagRows
        .filter((lt) => lt.user_id !== LOCAL_DEFAULT_USER_ID)
        .map((lt) => ({
          id: `link_tags::${lt.id}`,
          table: 'link_tags' as const,
          record_id: lt.id,
          operation: 'upsert' as const,
          payload: lt as unknown as Record<string, unknown>,
          updated_at: lt.created_at,
          retries: 0,
        })),
    ];
    if (queueItems.length > 0) {
      await db.sync_queue.bulkPut(queueItems);
    }
  });

  return records;
}

export async function updateLink(
  id: string,
  patch: Partial<
    Pick<
      LinkRecord,
      | 'title'
      | 'description'
      | 'personal_notes'
      | 'folder_id'
      | 'category_id'
      | 'is_favorite'
      | 'is_archived'
      | 'is_deleted'
      | 'sort_order'
      | 'thumbnail_url'
      | 'favicon_url'
      | 'metadata'
      | 'last_viewed_at'
    >
  >
): Promise<LinkRecord | null> {
  const existing = await db.links.get(id);
  if (!existing) return null;

  const updated: LinkRecord = {
    ...existing,
    ...patch,
    updated_at: nowIso(),
  };

  await db.transaction('rw', [db.links, db.sync_queue], async () => {
    await db.links.put(updated);
    await enqueueSync(
      'links',
      updated.id,
      'upsert',
      updated as unknown as Record<string, unknown>,
      updated.user_id
    );
  });
  return updated;
}

export async function markLinkViewed(id: string): Promise<void> {
  const existing = await db.links.get(id);
  if (!existing) return;
  const ts = nowIso();
  const updated: LinkRecord = {
    ...existing,
    last_viewed_at: ts,
    updated_at: ts,
  };
  await db.links.put(updated);
  await enqueueSync(
    'links',
    updated.id,
    'upsert',
    updated as unknown as Record<string, unknown>,
    updated.user_id
  );
}

export async function permanentlyDeleteLink(id: string): Promise<void> {
  const existing = await db.links.get(id);
  if (!existing) return;

  await db.transaction(
    'rw',
    [db.links, db.link_tags, db.collection_links, db.sync_queue],
    async () => {
      const lts = await db.link_tags.where('link_id').equals(id).toArray();
      const cls = await db.collection_links.where('link_id').equals(id).toArray();

      await db.link_tags.where('link_id').equals(id).delete();
      await db.collection_links.where('link_id').equals(id).delete();
      await db.links.delete(id);

      for (const lt of lts) {
        await enqueueSync('link_tags', lt.id, 'delete', lt as unknown as Record<string, unknown>, existing.user_id);
      }
      for (const cl of cls) {
        await enqueueSync(
          'collection_links',
          cl.id,
          'delete',
          cl as unknown as Record<string, unknown>,
          existing.user_id
        );
      }
      await enqueueSync('links', id, 'delete', { id }, existing.user_id);
    }
  );
}

export async function bulkUpdateLinks(
  ids: string[],
  patch: Partial<
    Pick<
      LinkRecord,
      'folder_id' | 'category_id' | 'is_favorite' | 'is_archived' | 'is_deleted'
    >
  >
): Promise<LinkRecord[]> {
  if (ids.length === 0) return [];
  const previousSnapshots: LinkRecord[] = [];
  const ts = nowIso();

  await db.transaction('rw', [db.links, db.sync_queue], async () => {
    const existingList = (await db.links.bulkGet(ids)).filter(
      (x): x is LinkRecord => Boolean(x)
    );
    const updatedList: LinkRecord[] = [];

    for (const item of existingList) {
      previousSnapshots.push(item);
      updatedList.push({
        ...item,
        ...patch,
        updated_at: ts,
      });
    }

    await db.links.bulkPut(updatedList);
    const queueItems = updatedList
      .filter((r) => r.user_id !== LOCAL_DEFAULT_USER_ID)
      .map((r) => ({
        id: `links::${r.id}`,
        table: 'links' as const,
        record_id: r.id,
        operation: 'upsert' as const,
        payload: r as unknown as Record<string, unknown>,
        updated_at: ts,
        retries: 0,
      }));
    if (queueItems.length > 0) {
      await db.sync_queue.bulkPut(queueItems);
    }
  });

  return previousSnapshots;
}

export async function restoreLinkSnapshots(snapshots: LinkRecord[]): Promise<void> {
  if (snapshots.length === 0) return;
  const ts = nowIso();
  const restored = snapshots.map((s) => ({ ...s, updated_at: ts }));
  await db.transaction('rw', [db.links, db.sync_queue], async () => {
    await db.links.bulkPut(restored);
    for (const r of restored) {
      await enqueueSync(
        'links',
        r.id,
        'upsert',
        r as unknown as Record<string, unknown>,
        r.user_id
      );
    }
  });
}

/**
 * Persists a custom visual board order for an ordered list of link IDs.
 */
export async function reorderLinks(orderedLinkIds: string[]): Promise<void> {
  if (orderedLinkIds.length === 0) return;
  const ts = nowIso();
  await db.transaction('rw', [db.links, db.sync_queue], async () => {
    const existingList = await db.links.bulkGet(orderedLinkIds);
    const updates: LinkRecord[] = [];
    for (let i = 0; i < orderedLinkIds.length; i++) {
      const item = existingList[i];
      if (!item) continue;
      const nextOrder = i * 100;
      if (item.sort_order === nextOrder) continue;
      updates.push({
        ...item,
        sort_order: nextOrder,
        updated_at: ts,
      });
    }
    if (updates.length > 0) {
      await db.links.bulkPut(updates);
      const queueItems = updates
        .filter((r) => r.user_id !== LOCAL_DEFAULT_USER_ID)
        .map((r) => ({
          id: `links::${r.id}`,
          table: 'links' as const,
          record_id: r.id,
          operation: 'upsert' as const,
          payload: r as unknown as Record<string, unknown>,
          updated_at: ts,
          retries: 0,
        }));
      if (queueItems.length > 0) {
        await db.sync_queue.bulkPut(queueItems);
      }
    }
  });
}

// ---------------- FOLDERS ----------------

export async function createFolder(
  userId: string,
  name: string,
  parentId: string | null = null,
  description: string | null = null
): Promise<FolderRecord> {
  const ts = nowIso();
  const siblings = await db.folders
    .where('user_id')
    .equals(userId)
    .filter((f) => f.parent_id === parentId)
    .toArray();

  const folder: FolderRecord = {
    id: generateUuid(),
    user_id: userId,
    name: name.trim(),
    parent_id: parentId,
    description,
    sort_order: siblings.length,
    created_at: ts,
    updated_at: ts,
  };

  await db.transaction('rw', [db.folders, db.sync_queue], async () => {
    await db.folders.put(folder);
    await enqueueSync('folders', folder.id, 'upsert', folder as unknown as Record<string, unknown>, userId);
  });

  return folder;
}

export async function renameFolder(folderId: string, name: string): Promise<FolderRecord | null> {
  const existing = await db.folders.get(folderId);
  if (!existing) return null;
  const updated: FolderRecord = {
    ...existing,
    name: name.trim(),
    updated_at: nowIso(),
  };
  await db.transaction('rw', [db.folders, db.sync_queue], async () => {
    await db.folders.put(updated);
    await enqueueSync('folders', updated.id, 'upsert', updated as unknown as Record<string, unknown>, updated.user_id);
  });
  return updated;
}

export async function moveFolder(
  folderId: string,
  newParentId: string | null
): Promise<{ ok: boolean; error?: string }> {
  const allFolders = await db.folders.toArray();
  const target = allFolders.find((f) => f.id === folderId);
  if (!target) return { ok: false, error: 'Folder not found' };

  if (isDescendantOrSelf(allFolders, folderId, newParentId)) {
    return { ok: false, error: 'Cannot move a folder into itself or one of its subfolders.' };
  }

  const updated: FolderRecord = {
    ...target,
    parent_id: newParentId,
    updated_at: nowIso(),
  };

  await db.transaction('rw', [db.folders, db.sync_queue], async () => {
    await db.folders.put(updated);
    await enqueueSync('folders', updated.id, 'upsert', updated as unknown as Record<string, unknown>, updated.user_id);
  });
  return { ok: true };
}

export type FolderDeleteStrategy = 'delete_all' | 'move_to_parent' | 'move_to_folder';

export async function deleteFolderWithStrategy(
  folderId: string,
  strategy: FolderDeleteStrategy,
  targetFolderId: string | null = null
): Promise<void> {
  const allFolders = await db.folders.toArray();
  const folder = allFolders.find((f) => f.id === folderId);
  if (!folder) return;

  const ts = nowIso();

  await db.transaction('rw', [db.folders, db.links, db.sync_queue], async () => {
    if (strategy === 'delete_all') {
      const idsToDelete = getDescendantFolderIds(allFolders, folderId);
      const idSet = new Set(idsToDelete);
      const affectedLinks = await db.links
        .filter((l) => Boolean(l.folder_id && idSet.has(l.folder_id)))
        .toArray();

      for (const link of affectedLinks) {
        const updated: LinkRecord = {
          ...link,
          folder_id: null,
          is_deleted: true,
          updated_at: ts,
        };
        await db.links.put(updated);
        await enqueueSync('links', updated.id, 'upsert', updated as unknown as Record<string, unknown>, updated.user_id);
      }

      for (const fid of idsToDelete) {
        await db.folders.delete(fid);
        await enqueueSync('folders', fid, 'delete', { id: fid }, folder.user_id);
      }
      return;
    }

    const destinationId =
      strategy === 'move_to_parent' ? folder.parent_id : targetFolderId;

    // Prevent moving into the folder being deleted or its descendants
    const descendants = new Set(getDescendantFolderIds(allFolders, folderId));
    const safeDestinationId =
      destinationId && descendants.has(destinationId) ? folder.parent_id : destinationId;

    // Re-parent direct child folders
    const directChildren = allFolders.filter((f) => f.parent_id === folderId);
    for (const child of directChildren) {
      const updatedChild: FolderRecord = {
        ...child,
        parent_id: safeDestinationId,
        updated_at: ts,
      };
      await db.folders.put(updatedChild);
      await enqueueSync(
        'folders',
        updatedChild.id,
        'upsert',
        updatedChild as unknown as Record<string, unknown>,
        updatedChild.user_id
      );
    }

    // Move direct links
    const directLinks = await db.links.where('folder_id').equals(folderId).toArray();
    for (const link of directLinks) {
      const updatedLink: LinkRecord = {
        ...link,
        folder_id: safeDestinationId,
        updated_at: ts,
      };
      await db.links.put(updatedLink);
      await enqueueSync(
        'links',
        updatedLink.id,
        'upsert',
        updatedLink as unknown as Record<string, unknown>,
        updatedLink.user_id
      );
    }

    await db.folders.delete(folderId);
    await enqueueSync('folders', folderId, 'delete', { id: folderId }, folder.user_id);
  });
}

// ---------------- CATEGORIES ----------------

export async function createCategory(
  userId: string,
  name: string,
  description: string | null = null,
  color: string | null = '#3b82f6'
): Promise<CategoryRecord> {
  const ts = nowIso();
  const cat: CategoryRecord = {
    id: generateUuid(),
    user_id: userId,
    name: name.trim(),
    description,
    icon: null,
    color,
    created_at: ts,
    updated_at: ts,
  };
  await db.transaction('rw', [db.categories, db.sync_queue], async () => {
    await db.categories.put(cat);
    await enqueueSync('categories', cat.id, 'upsert', cat as unknown as Record<string, unknown>, userId);
  });
  return cat;
}

export async function deleteCategory(categoryId: string): Promise<void> {
  const cat = await db.categories.get(categoryId);
  if (!cat) return;
  const ts = nowIso();
  await db.transaction('rw', [db.categories, db.links, db.sync_queue], async () => {
    const affected = await db.links.where('category_id').equals(categoryId).toArray();
    for (const l of affected) {
      const updated = { ...l, category_id: null, updated_at: ts };
      await db.links.put(updated);
      await enqueueSync('links', updated.id, 'upsert', updated as unknown as Record<string, unknown>, updated.user_id);
    }
    await db.categories.delete(categoryId);
    await enqueueSync('categories', categoryId, 'delete', { id: categoryId }, cat.user_id);
  });
}

// ---------------- TAGS ----------------

export async function getOrCreateTag(userId: string, name: string): Promise<TagRecord> {
  const clean = name.trim();
  const existing = await db.tags
    .where('user_id')
    .equals(userId)
    .filter((t) => t.name.toLowerCase() === clean.toLowerCase())
    .first();
  if (existing) return existing;

  const ts = nowIso();
  const tag: TagRecord = {
    id: generateUuid(),
    user_id: userId,
    name: clean,
    color: null,
    created_at: ts,
    updated_at: ts,
  };
  await db.transaction('rw', [db.tags, db.sync_queue], async () => {
    await db.tags.put(tag);
    await enqueueSync('tags', tag.id, 'upsert', tag as unknown as Record<string, unknown>, userId);
  });
  return tag;
}

export async function attachTagToLinks(
  userId: string,
  linkIds: string[],
  tagId: string
): Promise<void> {
  const ts = nowIso();
  await db.transaction('rw', [db.link_tags, db.sync_queue], async () => {
    for (const linkId of linkIds) {
      const row: LinkTagRecord = {
        id: `${linkId}::${tagId}`,
        link_id: linkId,
        tag_id: tagId,
        user_id: userId,
        created_at: ts,
      };
      await db.link_tags.put(row);
      await enqueueSync('link_tags', row.id, 'upsert', row as unknown as Record<string, unknown>, userId);
    }
  });
}

export async function detachTagFromLink(
  userId: string,
  linkId: string,
  tagId: string
): Promise<void> {
  const id = `${linkId}::${tagId}`;
  await db.transaction('rw', [db.link_tags, db.sync_queue], async () => {
    await db.link_tags.delete(id);
    await enqueueSync('link_tags', id, 'delete', { link_id: linkId, tag_id: tagId }, userId);
  });
}

// ---------------- COLLECTIONS ----------------

export async function createCollection(
  userId: string,
  name: string,
  description: string | null = null
): Promise<CollectionRecord> {
  const ts = nowIso();
  const col: CollectionRecord = {
    id: generateUuid(),
    user_id: userId,
    name: name.trim(),
    description,
    created_at: ts,
    updated_at: ts,
  };
  await db.transaction('rw', [db.collections, db.sync_queue], async () => {
    await db.collections.put(col);
    await enqueueSync('collections', col.id, 'upsert', col as unknown as Record<string, unknown>, userId);
  });
  return col;
}

export async function addLinksToCollection(
  userId: string,
  collectionId: string,
  linkIds: string[]
): Promise<void> {
  const ts = nowIso();
  const existingCount = await db.collection_links
    .where('collection_id')
    .equals(collectionId)
    .count();

  await db.transaction('rw', [db.collection_links, db.sync_queue], async () => {
    let order = existingCount;
    for (const linkId of linkIds) {
      const row: CollectionLinkRecord = {
        id: `${collectionId}::${linkId}`,
        collection_id: collectionId,
        link_id: linkId,
        user_id: userId,
        sort_order: order++,
        created_at: ts,
      };
      await db.collection_links.put(row);
      await enqueueSync(
        'collection_links',
        row.id,
        'upsert',
        row as unknown as Record<string, unknown>,
        userId
      );
    }
  });
}

export async function removeLinkFromCollection(
  userId: string,
  collectionId: string,
  linkId: string
): Promise<void> {
  const id = `${collectionId}::${linkId}`;
  await db.transaction('rw', [db.collection_links, db.sync_queue], async () => {
    await db.collection_links.delete(id);
    await enqueueSync(
      'collection_links',
      id,
      'delete',
      { collection_id: collectionId, link_id: linkId },
      userId
    );
  });
}

export async function deleteCollection(collectionId: string): Promise<void> {
  const col = await db.collections.get(collectionId);
  if (!col) return;
  await db.transaction('rw', [db.collections, db.collection_links, db.sync_queue], async () => {
    const rows = await db.collection_links.where('collection_id').equals(collectionId).toArray();
    await db.collection_links.where('collection_id').equals(collectionId).delete();
    await db.collections.delete(collectionId);
    for (const r of rows) {
      await enqueueSync(
        'collection_links',
        r.id,
        'delete',
        r as unknown as Record<string, unknown>,
        col.user_id
      );
    }
    await enqueueSync('collections', collectionId, 'delete', { id: collectionId }, col.user_id);
  });
}

// ---------------- IMPORT HISTORY ----------------

export async function recordImportHistory(
  entry: Omit<ImportHistoryRecord, 'id' | 'created_at'>
): Promise<ImportHistoryRecord> {
  const row: ImportHistoryRecord = {
    ...entry,
    id: generateUuid(),
    created_at: nowIso(),
  };
  await db.transaction('rw', [db.import_history, db.sync_queue], async () => {
    await db.import_history.put(row);
    await enqueueSync(
      'import_history',
      row.id,
      'upsert',
      row as unknown as Record<string, unknown>,
      row.user_id
    );
  });
  return row;
}
