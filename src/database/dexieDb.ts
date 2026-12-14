import Dexie, { type Table } from 'dexie';
import type {
  ActivityLogRecord,
  CategoryRecord,
  CollectionLinkRecord,
  CollectionRecord,
  FolderRecord,
  ImportHistoryRecord,
  LinkRecord,
  LinkTagRecord,
  SyncConflict,
  SyncMetaRecord,
  SyncQueueItem,
  TagRecord,
} from '@/types/domain';

export class UlmDatabase extends Dexie {
  links!: Table<LinkRecord, string>;
  folders!: Table<FolderRecord, string>;
  categories!: Table<CategoryRecord, string>;
  tags!: Table<TagRecord, string>;
  link_tags!: Table<LinkTagRecord, string>;
  collections!: Table<CollectionRecord, string>;
  collection_links!: Table<CollectionLinkRecord, string>;
  import_history!: Table<ImportHistoryRecord, string>;
  activity_log!: Table<ActivityLogRecord, string>;
  sync_queue!: Table<SyncQueueItem, string>;
  sync_conflicts!: Table<SyncConflict, string>;
  sync_meta!: Table<SyncMetaRecord, string>;

  constructor(name = 'ulm_database_v1') {
    super(name);
    this.version(1).stores({
      links:
        'id, user_id, normalized_url, folder_id, category_id, platform, media_type, source_type, import_session_id, is_favorite, is_archived, is_deleted, created_at, updated_at, last_viewed_at',
      folders: 'id, user_id, parent_id, sort_order, name, updated_at',
      categories: 'id, user_id, name, updated_at',
      tags: 'id, user_id, name, updated_at',
      link_tags: 'id, link_id, tag_id, user_id',
      collections: 'id, user_id, name, updated_at',
      collection_links: 'id, collection_id, link_id, user_id, sort_order',
      import_history: 'id, user_id, import_type, created_at',
      activity_log: 'id, user_id, link_id, created_at',
      sync_queue: 'id, table, record_id, updated_at',
      sync_conflicts: 'id, table, record_id, detected_at',
      sync_meta: 'key',
    });

    this.version(2)
      .stores({
        links:
          'id, user_id, normalized_url, folder_id, category_id, platform, media_type, source_type, import_session_id, is_favorite, is_archived, is_deleted, sort_order, created_at, updated_at, last_viewed_at',
      })
      .upgrade(async (tx) => {
        let seq = 0;
        await tx
          .table('links')
          .toCollection()
          .modify((link: { sort_order?: number; created_at?: string }) => {
            if (typeof link.sort_order !== 'number') {
              const parsed = link.created_at ? Date.parse(link.created_at) : NaN;
              link.sort_order = Number.isNaN(parsed) ? seq++ : parsed;
            }
          });
      });
  }
}

export const db = new UlmDatabase();

export const LOCAL_DEFAULT_USER_ID = 'local-user';
