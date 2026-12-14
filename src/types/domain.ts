export type PlatformType =
  | 'youtube'
  | 'instagram'
  | 'x'
  | 'github'
  | 'reddit'
  | 'linkedin'
  | 'medium'
  | 'arxiv'
  | 'docs'
  | 'website';

export type MediaType =
  | 'video'
  | 'reel'
  | 'short'
  | 'post'
  | 'article'
  | 'repository'
  | 'paper'
  | 'document'
  | 'webpage';

export type SourceType =
  | 'single'
  | 'bulk_text'
  | 'txt'
  | 'docx'
  | 'pdf'
  | 'html'
  | 'markdown'
  | 'csv'
  | 'whatsapp'
  | 'backup_restore';

export type ViewMode = 'board' | 'grid' | 'list' | 'feed' | 'detail';

export type SortOption =
  | 'custom'
  | 'newest'
  | 'oldest'
  | 'title_asc'
  | 'title_desc'
  | 'recently_viewed'
  | 'platform'
  | 'domain';

export type SyncStatus =
  | 'local-only'
  | 'synced'
  | 'pending'
  | 'syncing'
  | 'offline'
  | 'error';

export interface LinkMetadata {
  author?: string;
  channelName?: string;
  publishedAt?: string;
  durationSeconds?: number;
  durationLabel?: string;
  siteName?: string;
  youtubeVideoId?: string;
  youtubePlaylistId?: string;
  youtubeIsShort?: boolean;
  instagramShortcode?: string;
  instagramKind?: 'reel' | 'post' | 'tv' | 'profile';
  xPostId?: string;
  xUsername?: string;
  githubOwner?: string;
  githubRepo?: string;
  embedHtml?: string;
  embedUrl?: string;
  isEmbeddable?: boolean;
  metadataStatus?: 'pending' | 'fetched' | 'fallback' | 'failed';
  metadataError?: string;
  [key: string]: unknown;
}

export interface LinkRecord {
  id: string;
  user_id: string;
  original_url: string;
  normalized_url: string;
  title: string;
  description: string | null;
  domain: string;
  favicon_url: string | null;
  thumbnail_url: string | null;
  platform: PlatformType;
  media_type: MediaType;
  source_type: SourceType;
  source_file: string | null;
  sender: string | null;
  source_timestamp: string | null;
  original_context: string | null;
  personal_notes: string | null;
  folder_id: string | null;
  category_id: string | null;
  import_session_id: string | null;
  is_favorite: boolean;
  is_archived: boolean;
  is_deleted: boolean;
  sort_order: number;
  metadata: LinkMetadata;
  created_at: string;
  updated_at: string;
  last_viewed_at: string | null;
}

export interface FolderRecord {
  id: string;
  user_id: string;
  name: string;
  parent_id: string | null;
  description: string | null;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export interface CategoryRecord {
  id: string;
  user_id: string;
  name: string;
  description: string | null;
  icon: string | null;
  color: string | null;
  created_at: string;
  updated_at: string;
}

export interface TagRecord {
  id: string;
  user_id: string;
  name: string;
  color: string | null;
  created_at: string;
  updated_at: string;
}

export interface LinkTagRecord {
  id: string; // composite `${link_id}::${tag_id}` for Dexie
  link_id: string;
  tag_id: string;
  user_id: string;
  created_at: string;
}

export interface CollectionRecord {
  id: string;
  user_id: string;
  name: string;
  description: string | null;
  created_at: string;
  updated_at: string;
}

export interface CollectionLinkRecord {
  id: string; // composite `${collection_id}::${link_id}` for Dexie
  collection_id: string;
  link_id: string;
  user_id: string;
  sort_order: number;
  created_at: string;
}

export interface ImportHistoryRecord {
  id: string;
  user_id: string;
  import_type: SourceType | 'multi_file';
  source_filename: string | null;
  total_detected: number;
  new_count: number;
  duplicate_count: number;
  invalid_count: number;
  status: 'completed' | 'partial' | 'failed';
  created_at: string;
}

export interface ActivityLogRecord {
  id: string;
  user_id: string;
  link_id: string | null;
  action: string;
  details: Record<string, unknown>;
  created_at: string;
}

export type SyncTable =
  | 'links'
  | 'folders'
  | 'categories'
  | 'tags'
  | 'link_tags'
  | 'collections'
  | 'collection_links'
  | 'import_history';

export interface SyncQueueItem {
  id: string;
  table: SyncTable;
  record_id: string;
  operation: 'upsert' | 'delete';
  payload: Record<string, unknown>;
  updated_at: string;
  retries: number;
  last_error?: string;
}

export interface SyncConflict {
  id: string;
  table: SyncTable;
  record_id: string;
  local_record: Record<string, unknown>;
  remote_record: Record<string, unknown>;
  detected_at: string;
}

export interface SyncMetaRecord {
  key: string;
  value: string;
}

export interface LinkFilterState {
  search: string;
  platform: PlatformType | 'all';
  mediaType: MediaType | 'all';
  folderId: string | 'all' | 'unfiled';
  categoryId: string | 'all';
  tagId: string | 'all';
  collectionId: string | 'all';
  sourceType: SourceType | 'all';
  importSessionId: string | 'all';
  dateFrom: string;
  dateTo: string;
  scope:
    | 'all'
    | 'sort_inbox'
    | 'favorites'
    | 'recent_added'
    | 'recent_viewed'
    | 'archived'
    | 'trash'
    | 'folder'
    | 'collection'
    | 'category';
  sort: SortOption;
}

export interface UlmBackupPayload {
  app: 'Ultimate Link Manager';
  format: 'ULM';
  schema_version: 1;
  exported_at: string;
  data: {
    links: LinkRecord[];
    folders: FolderRecord[];
    categories: CategoryRecord[];
    tags: TagRecord[];
    link_tags: Array<{ link_id: string; tag_id: string; created_at?: string }>;
    collections: CollectionRecord[];
    collection_links: Array<{
      collection_id: string;
      link_id: string;
      sort_order: number;
      created_at?: string;
    }>;
    import_history: ImportHistoryRecord[];
  };
}
