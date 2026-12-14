import { db, LOCAL_DEFAULT_USER_ID } from '@/database/dexieDb';
import type {
  CategoryRecord,
  CollectionLinkRecord,
  CollectionRecord,
  FolderRecord,
  ImportHistoryRecord,
  LinkRecord,
  LinkTagRecord,
  TagRecord,
  UlmBackupPayload,
} from '@/types/domain';
import { nowIso } from '@/utils/id';

export interface BackupValidationPreview {
  isValid: boolean;
  errors: string[];
  warnings: string[];
  payload?: UlmBackupPayload;
  counts: {
    links: number;
    folders: number;
    categories: number;
    tags: number;
    link_tags: number;
    collections: number;
    collection_links: number;
    import_history: number;
  };
  duplicateLinkIds: number;
  duplicateFolderIds: number;
  missingRelationships: string[];
}

export function getBackupFilename(): string {
  const datePart = new Date().toISOString().slice(0, 10);
  return `ULM_Backup_${datePart}.ulm.json`;
}

export async function exportUlmBackupPayload(userId: string): Promise<UlmBackupPayload> {
  const [
    links,
    folders,
    categories,
    tags,
    linkTags,
    collections,
    collectionLinks,
    importHistory,
  ] = await Promise.all([
    db.links.where('user_id').equals(userId).toArray(),
    db.folders.where('user_id').equals(userId).toArray(),
    db.categories.where('user_id').equals(userId).toArray(),
    db.tags.where('user_id').equals(userId).toArray(),
    db.link_tags.where('user_id').equals(userId).toArray(),
    db.collections.where('user_id').equals(userId).toArray(),
    db.collection_links.where('user_id').equals(userId).toArray(),
    db.import_history.where('user_id').equals(userId).toArray(),
  ]);

  return {
    app: 'Ultimate Link Manager',
    format: 'ULM',
    schema_version: 1,
    exported_at: nowIso(),
    data: {
      links,
      folders,
      categories,
      tags,
      link_tags: linkTags.map(({ link_id, tag_id, created_at }) => ({
        link_id,
        tag_id,
        created_at,
      })),
      collections,
      collection_links: collectionLinks.map(
        ({ collection_id, link_id, sort_order, created_at }) => ({
          collection_id,
          link_id,
          sort_order,
          created_at,
        })
      ),
      import_history: importHistory,
    },
  };
}

export async function validateAndPreviewBackup(
  jsonString: string,
  userId: string
): Promise<BackupValidationPreview> {
  const emptyCounts = {
    links: 0,
    folders: 0,
    categories: 0,
    tags: 0,
    link_tags: 0,
    collections: 0,
    collection_links: 0,
    import_history: 0,
  };

  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonString);
  } catch {
    return {
      isValid: false,
      errors: ['File is not valid JSON.'],
      warnings: [],
      counts: emptyCounts,
      duplicateLinkIds: 0,
      duplicateFolderIds: 0,
      missingRelationships: [],
    };
  }

  const obj = parsed as Partial<UlmBackupPayload>;
  const errors: string[] = [];
  const warnings: string[] = [];

  if (obj?.format !== 'ULM') {
    errors.push('Invalid backup format identifier (expected "ULM").');
  }
  if (obj?.schema_version !== 1) {
    errors.push(`Unsupported schema_version: ${String(obj?.schema_version)} (expected 1).`);
  }
  if (!obj?.data || typeof obj.data !== 'object') {
    errors.push('Missing "data" object in backup.');
  }

  if (errors.length > 0) {
    return {
      isValid: false,
      errors,
      warnings,
      counts: emptyCounts,
      duplicateLinkIds: 0,
      duplicateFolderIds: 0,
      missingRelationships: [],
    };
  }

  const data = obj.data!;
  const links = Array.isArray(data.links) ? data.links : [];
  const folders = Array.isArray(data.folders) ? data.folders : [];
  const categories = Array.isArray(data.categories) ? data.categories : [];
  const tags = Array.isArray(data.tags) ? data.tags : [];
  const linkTags = Array.isArray(data.link_tags) ? data.link_tags : [];
  const collections = Array.isArray(data.collections) ? data.collections : [];
  const collectionLinks = Array.isArray(data.collection_links) ? data.collection_links : [];
  const importHistory = Array.isArray(data.import_history) ? data.import_history : [];

  // Relationship integrity checks
  const folderIds = new Set(folders.map((f) => f.id));
  const categoryIds = new Set(categories.map((c) => c.id));
  const linkIds = new Set(links.map((l) => l.id));
  const tagIds = new Set(tags.map((t) => t.id));
  const collectionIds = new Set(collections.map((c) => c.id));

  const missingRelationships: string[] = [];
  for (const f of folders) {
    if (f.parent_id && !folderIds.has(f.parent_id)) {
      missingRelationships.push(`Folder "${f.name}" references missing parent_id ${f.parent_id}`);
    }
  }
  for (const l of links) {
    if (l.folder_id && !folderIds.has(l.folder_id)) {
      missingRelationships.push(`Link "${l.title}" references missing folder_id ${l.folder_id}`);
    }
    if (l.category_id && !categoryIds.has(l.category_id)) {
      missingRelationships.push(`Link "${l.title}" references missing category_id ${l.category_id}`);
    }
  }
  for (const lt of linkTags) {
    if (!linkIds.has(lt.link_id) || !tagIds.has(lt.tag_id)) {
      missingRelationships.push(`link_tag (${lt.link_id}, ${lt.tag_id}) has missing endpoint`);
    }
  }
  for (const cl of collectionLinks) {
    if (!collectionIds.has(cl.collection_id) || !linkIds.has(cl.link_id)) {
      missingRelationships.push(
        `collection_link (${cl.collection_id}, ${cl.link_id}) has missing endpoint`
      );
    }
  }

  if (missingRelationships.length > 0) {
    warnings.push(
      `${missingRelationships.length} relationship reference(s) point to missing records and will be safely sanitized on restore.`
    );
  }

  // Check duplicate IDs against existing library
  const existingLinkIds = new Set(
    (await db.links.where('user_id').equals(userId).toArray()).map((l) => l.id)
  );
  const existingFolderIds = new Set(
    (await db.folders.where('user_id').equals(userId).toArray()).map((f) => f.id)
  );

  const duplicateLinkIds = links.filter((l) => existingLinkIds.has(l.id)).length;
  const duplicateFolderIds = folders.filter((f) => existingFolderIds.has(f.id)).length;

  return {
    isValid: true,
    errors: [],
    warnings,
    payload: obj as UlmBackupPayload,
    counts: {
      links: links.length,
      folders: folders.length,
      categories: categories.length,
      tags: tags.length,
      link_tags: linkTags.length,
      collections: collections.length,
      collection_links: collectionLinks.length,
      import_history: importHistory.length,
    },
    duplicateLinkIds,
    duplicateFolderIds,
    missingRelationships,
  };
}

export async function restoreUlmBackup(
  payload: UlmBackupPayload,
  userId: string,
  mode: 'merge' | 'replace'
): Promise<void> {
  const data = payload.data;
  const folderIdSet = new Set(data.folders.map((f) => f.id));
  const categoryIdSet = new Set(data.categories.map((c) => c.id));
  const linkIdSet = new Set(data.links.map((l) => l.id));
  const tagIdSet = new Set(data.tags.map((t) => t.id));
  const collectionIdSet = new Set(data.collections.map((c) => c.id));
  const ts = nowIso();

  await db.transaction(
    'rw',
    [
      db.links,
      db.folders,
      db.categories,
      db.tags,
      db.link_tags,
      db.collections,
      db.collection_links,
      db.import_history,
      db.sync_queue,
    ],
    async () => {
      if (mode === 'replace') {
        await Promise.all([
          db.links.where('user_id').equals(userId).delete(),
          db.folders.where('user_id').equals(userId).delete(),
          db.categories.where('user_id').equals(userId).delete(),
          db.tags.where('user_id').equals(userId).delete(),
          db.link_tags.where('user_id').equals(userId).delete(),
          db.collections.where('user_id').equals(userId).delete(),
          db.collection_links.where('user_id').equals(userId).delete(),
          db.import_history.where('user_id').equals(userId).delete(),
        ]);
      }

      const cleanFolders: FolderRecord[] = data.folders.map((f) => ({
        ...f,
        user_id: userId,
        parent_id: f.parent_id && folderIdSet.has(f.parent_id) ? f.parent_id : null,
      }));
      const cleanCategories: CategoryRecord[] = data.categories.map((c) => ({
        ...c,
        user_id: userId,
      }));
      const cleanTags: TagRecord[] = data.tags.map((t) => ({
        ...t,
        user_id: userId,
      }));
      const cleanCollections: CollectionRecord[] = data.collections.map((c) => ({
        ...c,
        user_id: userId,
      }));
      const cleanImports: ImportHistoryRecord[] = data.import_history.map((h) => ({
        ...h,
        user_id: userId,
      }));
      const cleanLinks: LinkRecord[] = data.links.map((l, idx) => ({
        ...l,
        user_id: userId,
        sort_order: typeof l.sort_order === 'number' ? l.sort_order : idx * 100,
        folder_id:
          l.folder_id && (folderIdSet.has(l.folder_id) || mode === 'merge')
            ? l.folder_id
            : null,
        category_id:
          l.category_id && (categoryIdSet.has(l.category_id) || mode === 'merge')
            ? l.category_id
            : null,
      }));
      const cleanLinkTags: LinkTagRecord[] = data.link_tags
        .filter((lt) => linkIdSet.has(lt.link_id) && tagIdSet.has(lt.tag_id))
        .map((lt) => ({
          id: `${lt.link_id}::${lt.tag_id}`,
          link_id: lt.link_id,
          tag_id: lt.tag_id,
          user_id: userId,
          created_at: lt.created_at ?? ts,
        }));
      const cleanCollectionLinks: CollectionLinkRecord[] = data.collection_links
        .filter((cl) => collectionIdSet.has(cl.collection_id) && linkIdSet.has(cl.link_id))
        .map((cl) => ({
          id: `${cl.collection_id}::${cl.link_id}`,
          collection_id: cl.collection_id,
          link_id: cl.link_id,
          user_id: userId,
          sort_order: cl.sort_order ?? 0,
          created_at: cl.created_at ?? ts,
        }));

      await db.folders.bulkPut(cleanFolders);
      await db.categories.bulkPut(cleanCategories);
      await db.tags.bulkPut(cleanTags);
      await db.collections.bulkPut(cleanCollections);
      await db.import_history.bulkPut(cleanImports);
      await db.links.bulkPut(cleanLinks);
      await db.link_tags.bulkPut(cleanLinkTags);
      await db.collection_links.bulkPut(cleanCollectionLinks);

      if (userId !== LOCAL_DEFAULT_USER_ID) {
        const enqueue = (
          table:
            | 'folders'
            | 'categories'
            | 'tags'
            | 'collections'
            | 'import_history'
            | 'links'
            | 'link_tags'
            | 'collection_links',
          rows: Array<{ id: string }>
        ) =>
          rows.map((r) => ({
            id: `${table}::${r.id}`,
            table,
            record_id: r.id,
            operation: 'upsert' as const,
            payload: r as unknown as Record<string, unknown>,
            updated_at: ts,
            retries: 0,
          }));

        await db.sync_queue.bulkPut([
          ...enqueue('folders', cleanFolders),
          ...enqueue('categories', cleanCategories),
          ...enqueue('tags', cleanTags),
          ...enqueue('collections', cleanCollections),
          ...enqueue('import_history', cleanImports),
          ...enqueue('links', cleanLinks),
          ...enqueue('link_tags', cleanLinkTags),
          ...enqueue('collection_links', cleanCollectionLinks),
        ]);
      }
    }
  );
}

function escapeCsvCell(value: string | null | undefined): string {
  const s = value ?? '';
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function exportLinksToCsv(
  links: LinkRecord[],
  folderNameById: Map<string, string>,
  categoryNameById: Map<string, string>,
  tagNamesByLinkId: Map<string, string[]>
): string {
  const headers = [
    'id',
    'title',
    'original_url',
    'normalized_url',
    'domain',
    'platform',
    'media_type',
    'folder',
    'category',
    'tags',
    'is_favorite',
    'is_archived',
    'source_type',
    'source_file',
    'sender',
    'source_timestamp',
    'original_context',
    'personal_notes',
    'created_at',
  ];

  const rows = [headers.join(',')];
  for (const l of links) {
    const row = [
      l.id,
      l.title,
      l.original_url,
      l.normalized_url,
      l.domain,
      l.platform,
      l.media_type,
      l.folder_id ? folderNameById.get(l.folder_id) ?? '' : '',
      l.category_id ? categoryNameById.get(l.category_id) ?? '' : '',
      (tagNamesByLinkId.get(l.id) ?? []).join('; '),
      String(l.is_favorite),
      String(l.is_archived),
      l.source_type,
      l.source_file ?? '',
      l.sender ?? '',
      l.source_timestamp ?? '',
      l.original_context ?? '',
      l.personal_notes ?? '',
      l.created_at,
    ].map(escapeCsvCell);
    rows.push(row.join(','));
  }
  return rows.join('\r\n');
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function exportLinksToNetscapeHtml(
  links: LinkRecord[],
  folders: FolderRecord[]
): string {
  const activeLinks = links.filter((l) => !l.is_deleted);
  const childrenByParent = new Map<string | null, FolderRecord[]>();
  for (const f of folders) {
    const pid = f.parent_id ?? null;
    const arr = childrenByParent.get(pid) ?? [];
    arr.push(f);
    childrenByParent.set(pid, arr);
  }
  const linksByFolder = new Map<string | null, LinkRecord[]>();
  for (const l of activeLinks) {
    const fid = l.folder_id ?? null;
    const arr = linksByFolder.get(fid) ?? [];
    arr.push(l);
    linksByFolder.set(fid, arr);
  }

  const lines: string[] = [
    '<!DOCTYPE NETSCAPE-Bookmark-file-1>',
    '<!-- This is an automatically generated file by Ultimate Link Manager. -->',
    '<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">',
    '<TITLE>Ultimate Link Manager Bookmarks</TITLE>',
    '<H1>Ultimate Link Manager Bookmarks</H1>',
    '<DL><p>',
  ];

  const writeLinks = (list: LinkRecord[], indent: string) => {
    for (const l of list) {
      const addDate = Math.floor(Date.parse(l.created_at) / 1000) || 0;
      lines.push(
        `${indent}<DT><A HREF="${escapeHtml(l.original_url)}" ADD_DATE="${addDate}">${escapeHtml(
          l.title || l.original_url
        )}</A>`
      );
      if (l.personal_notes) {
        lines.push(`${indent}<DD>${escapeHtml(l.personal_notes)}`);
      }
    }
  };

  const writeFolder = (folder: FolderRecord, indent: string) => {
    lines.push(`${indent}<DT><H3>${escapeHtml(folder.name)}</H3>`);
    lines.push(`${indent}<DL><p>`);
    writeLinks(linksByFolder.get(folder.id) ?? [], `${indent}  `);
    for (const child of childrenByParent.get(folder.id) ?? []) {
      writeFolder(child, `${indent}  `);
    }
    lines.push(`${indent}</DL><p>`);
  };

  writeLinks(linksByFolder.get(null) ?? [], '  ');
  for (const rootFolder of childrenByParent.get(null) ?? []) {
    writeFolder(rootFolder, '  ');
  }

  lines.push('</DL><p>');
  return lines.join('\n');
}

export function triggerFileDownload(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
