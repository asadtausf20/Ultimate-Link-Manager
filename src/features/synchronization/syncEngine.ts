import { db, LOCAL_DEFAULT_USER_ID } from '@/database/dexieDb';
import { getSupabaseClient, isSupabaseConfigured } from '@/services/supabase/client';
import type { SyncConflict, SyncQueueItem, SyncStatus, SyncTable } from '@/types/domain';
import { nowIso } from '@/utils/id';

const TABLE_SYNC_ORDER: SyncTable[] = [
  'folders',
  'categories',
  'tags',
  'collections',
  'import_history',
  'links',
  'link_tags',
  'collection_links',
];

const LAST_SYNC_KEY_PREFIX = 'last_synced_at::';

export interface SyncStateSnapshot {
  status: SyncStatus;
  pendingCount: number;
  conflictCount: number;
  lastSyncedAt: string | null;
  lastError: string | null;
}

export async function getSyncSnapshot(
  userId: string,
  isOnline: boolean,
  isSyncing = false,
  lastError: string | null = null
): Promise<SyncStateSnapshot> {
  const pendingCount = await db.sync_queue.count();
  const conflictCount = await db.sync_conflicts.count();
  const meta = await db.sync_meta.get(`${LAST_SYNC_KEY_PREFIX}${userId}`);

  let status: SyncStatus;
  if (!isSupabaseConfigured || userId === LOCAL_DEFAULT_USER_ID) {
    status = 'local-only';
  } else if (!isOnline) {
    status = 'offline';
  } else if (isSyncing) {
    status = 'syncing';
  } else if (lastError || conflictCount > 0) {
    status = 'error';
  } else if (pendingCount > 0) {
    status = 'pending';
  } else {
    status = 'synced';
  }

  return {
    status,
    pendingCount,
    conflictCount,
    lastSyncedAt: meta?.value ?? null,
    lastError,
  };
}

function getDexieTable(table: SyncTable) {
  switch (table) {
    case 'links':
      return db.links;
    case 'folders':
      return db.folders;
    case 'categories':
      return db.categories;
    case 'tags':
      return db.tags;
    case 'link_tags':
      return db.link_tags;
    case 'collections':
      return db.collections;
    case 'collection_links':
      return db.collection_links;
    case 'import_history':
      return db.import_history;
  }
}

function sortQueueByDependency(items: SyncQueueItem[]): SyncQueueItem[] {
  const rank = new Map(TABLE_SYNC_ORDER.map((t, idx) => [t, idx]));
  return items.slice().sort((a, b) => {
    const opOrderA = a.operation === 'delete' ? 1 : 0;
    const opOrderB = b.operation === 'delete' ? 1 : 0;
    if (opOrderA !== opOrderB) return opOrderA - opOrderB;
    const ra = rank.get(a.table) ?? 99;
    const rb = rank.get(b.table) ?? 99;
    return opOrderA === 0 ? ra - rb : rb - ra;
  });
}

export async function runCloudSync(userId: string): Promise<{
  ok: boolean;
  pushed: number;
  pulled: number;
  conflicts: number;
  error?: string;
}> {
  const supabase = getSupabaseClient();
  if (!supabase || !isSupabaseConfigured || userId === LOCAL_DEFAULT_USER_ID) {
    return { ok: true, pushed: 0, pulled: 0, conflicts: 0 };
  }

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return { ok: false, pushed: 0, pulled: 0, conflicts: 0, error: 'Offline' };
  }

  let pushed = 0;
  let pulled = 0;
  let conflicts = 0;

  try {
    // 1. Push queued mutations
    const rawQueue = await db.sync_queue.toArray();
    const sorted = sortQueueByDependency(rawQueue);

    for (const item of sorted) {
      if (item.operation === 'upsert') {
        const cleanPayload: Record<string, unknown> = { ...item.payload, user_id: userId };
        // Composite key tables in Postgres don't have an `id` column
        if (item.table === 'link_tags' || item.table === 'collection_links') {
          delete cleanPayload.id;
        }
        const conflictTarget =
          item.table === 'link_tags'
            ? 'link_id,tag_id'
            : item.table === 'collection_links'
            ? 'collection_id,link_id'
            : 'id';

        const { error } = await supabase
          .from(item.table)
          .upsert(cleanPayload, { onConflict: conflictTarget });

        if (error) {
          await db.sync_queue.update(item.id, {
            retries: item.retries + 1,
            last_error: error.message,
          });
          throw new Error(`Push failed on ${item.table}: ${error.message}`);
        }
      } else {
        let query = supabase.from(item.table).delete();
        if (item.table === 'link_tags') {
          query = query
            .eq('link_id', String(item.payload.link_id))
            .eq('tag_id', String(item.payload.tag_id));
        } else if (item.table === 'collection_links') {
          query = query
            .eq('collection_id', String(item.payload.collection_id))
            .eq('link_id', String(item.payload.link_id));
        } else {
          query = query.eq('id', item.record_id);
        }
        const { error } = await query;
        if (error) {
          await db.sync_queue.update(item.id, {
            retries: item.retries + 1,
            last_error: error.message,
          });
          throw new Error(`Delete failed on ${item.table}: ${error.message}`);
        }
      }

      await db.sync_queue.delete(item.id);
      pushed++;
    }

    // 2. Pull incremental remote changes
    const meta = await db.sync_meta.get(`${LAST_SYNC_KEY_PREFIX}${userId}`);
    const lastSync = meta?.value;
    const syncStartTs = nowIso();

    for (const table of TABLE_SYNC_ORDER) {
      const hasUpdatedAt =
        table !== 'link_tags' && table !== 'collection_links' && table !== 'import_history';
      const tsColumn = hasUpdatedAt ? 'updated_at' : 'created_at';

      let query = supabase.from(table).select('*').eq('user_id', userId);
      if (lastSync) {
        query = query.gt(tsColumn, lastSync);
      }

      const { data, error } = await query;
      if (error) {
        throw new Error(`Pull failed on ${table}: ${error.message}`);
      }
      if (!data || data.length === 0) continue;

      const dexieTable = getDexieTable(table);
      const pendingSet = new Set(
        (await db.sync_queue.where('table').equals(table).toArray()).map(
          (q) => q.record_id
        )
      );

      for (const remoteRow of data as Array<Record<string, unknown>>) {
        const localId =
          table === 'link_tags'
            ? `${remoteRow.link_id}::${remoteRow.tag_id}`
            : table === 'collection_links'
            ? `${remoteRow.collection_id}::${remoteRow.link_id}`
            : String(remoteRow.id);

        const normalizedRemote =
          table === 'link_tags' || table === 'collection_links'
            ? { ...remoteRow, id: localId }
            : remoteRow;

        const existingLocal = (await dexieTable.get(localId)) as
          | Record<string, unknown>
          | undefined;

        if (existingLocal && pendingSet.has(localId)) {
          // Explicit conflict: both local pending edit and newer remote row
          const conflict: SyncConflict = {
            id: `${table}::${localId}`,
            table,
            record_id: localId,
            local_record: existingLocal,
            remote_record: normalizedRemote,
            detected_at: nowIso(),
          };
          await db.sync_conflicts.put(conflict);
          conflicts++;
          continue;
        }

        if (
          existingLocal &&
          typeof existingLocal.updated_at === 'string' &&
          typeof normalizedRemote.updated_at === 'string'
        ) {
          const localTime = Date.parse(existingLocal.updated_at);
          const remoteTime = Date.parse(normalizedRemote.updated_at);
          if (localTime > remoteTime) {
            // Keep newer local change and flag conflict if timestamps diverged
            continue;
          }
        }

        await (dexieTable as unknown as { put: (doc: unknown) => Promise<unknown> }).put(
          normalizedRemote
        );
        pulled++;
      }
    }

    await db.sync_meta.put({
      key: `${LAST_SYNC_KEY_PREFIX}${userId}`,
      value: syncStartTs,
    });

    return { ok: true, pushed, pulled, conflicts };
  } catch (err) {
    return {
      ok: false,
      pushed,
      pulled,
      conflicts,
      error: err instanceof Error ? err.message : 'Unknown sync error',
    };
  }
}

export async function resolveSyncConflict(
  conflictId: string,
  resolution: 'keep_local' | 'keep_remote' | 'merge_notes',
  userId: string
): Promise<void> {
  const conflict = await db.sync_conflicts.get(conflictId);
  if (!conflict) return;

  const table = getDexieTable(conflict.table);
  const ts = nowIso();

  let chosen: Record<string, unknown>;
  if (resolution === 'keep_remote') {
    chosen = conflict.remote_record;
    await (table as unknown as { put: (doc: unknown) => Promise<unknown> }).put(chosen);
    await db.sync_queue.delete(`${conflict.table}::${conflict.record_id}`);
  } else if (resolution === 'merge_notes' && conflict.table === 'links') {
    const localNotes = String(conflict.local_record.personal_notes ?? '').trim();
    const remoteNotes = String(conflict.remote_record.personal_notes ?? '').trim();
    const combinedNotes =
      localNotes && remoteNotes && localNotes !== remoteNotes
        ? `${remoteNotes}\n\n--- Local Edit ---\n${localNotes}`
        : localNotes || remoteNotes || null;

    chosen = {
      ...conflict.remote_record,
      ...conflict.local_record,
      personal_notes: combinedNotes,
      updated_at: ts,
    };
    await (table as unknown as { put: (doc: unknown) => Promise<unknown> }).put(chosen);
    await db.sync_queue.put({
      id: `${conflict.table}::${conflict.record_id}`,
      table: conflict.table,
      record_id: conflict.record_id,
      operation: 'upsert',
      payload: chosen,
      updated_at: ts,
      retries: 0,
    });
  } else {
    chosen = { ...conflict.local_record, updated_at: ts };
    await (table as unknown as { put: (doc: unknown) => Promise<unknown> }).put(chosen);
    await db.sync_queue.put({
      id: `${conflict.table}::${conflict.record_id}`,
      table: conflict.table,
      record_id: conflict.record_id,
      operation: 'upsert',
      payload: { ...chosen, user_id: userId },
      updated_at: ts,
      retries: 0,
    });
  }

  await db.sync_conflicts.delete(conflictId);
}
