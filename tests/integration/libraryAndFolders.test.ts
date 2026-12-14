import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { db } from '@/database/dexieDb';
import {
  addLinksToCollection,
  attachTagToLinks,
  bulkUpdateLinks,
  createCategory,
  createCollection,
  createFolder,
  createLink,
  createLinksBatch,
  deleteFolderWithStrategy,
  getOrCreateTag,
  moveFolder,
  reorderLinks,
  restoreLinkSnapshots,
  updateLink,
} from '@/database/repository';
import {
  buildFolderTree,
  getFolderBreadcrumbs,
} from '@/features/folder-management/folderUtils';
import {
  buildQueryLookupMaps,
  DEFAULT_FILTER_STATE,
  filterAndSortLinks,
} from '@/features/link-management/linkQuery';
import {
  exportLinksToCsv,
  exportLinksToNetscapeHtml,
  exportUlmBackupPayload,
  restoreUlmBackup,
  validateAndPreviewBackup,
} from '@/features/backup/backupService';
import { resolveSyncConflict } from '@/features/synchronization/syncEngine';

const TEST_USER = '11111111-1111-4111-8111-111111111111';

describe('Folders, Links, Tags, Notes & Bulk Operations', () => {
  it('supports deeply nested folders, breadcrumbs, circular move guard, and all 3 delete strategies', async () => {
    const iot = await createFolder(TEST_USER, 'IoT', null);
    const drones = await createFolder(TEST_USER, 'Drones', iot.id);
    const droneProg = await createFolder(TEST_USER, 'Drone Programming', drones.id);
    const sensors = await createFolder(TEST_USER, 'Sensors', iot.id);

    await createLink({
      userId: TEST_USER,
      originalUrl: 'https://ardupilot.org',
      normalizedUrl: 'https://ardupilot.org/',
      title: 'ArduPilot',
      domain: 'ardupilot.org',
      platform: 'website',
      mediaType: 'webpage',
      sourceType: 'single',
      folderId: droneProg.id,
    });

    await createLink({
      userId: TEST_USER,
      originalUrl: 'https://youtu.be/drone1',
      normalizedUrl: 'https://www.youtube.com/watch?v=drone1',
      title: 'Drone PID',
      domain: 'youtube.com',
      platform: 'youtube',
      mediaType: 'video',
      sourceType: 'single',
      folderId: drones.id,
    });

    const allFolders = await db.folders.toArray();
    const allLinks = await db.links.toArray();

    // Breadcrumbs
    const crumbs = getFolderBreadcrumbs(allFolders, droneProg.id);
    expect(crumbs.map((c) => c.name)).toEqual(['IoT', 'Drones', 'Drone Programming']);

    // Recursive counts
    const tree = buildFolderTree(allFolders, allLinks);
    expect(tree).toHaveLength(1);
    expect(tree[0].recursiveCount).toBe(2);

    // Prevent circular move (moving IoT into Drone Programming)
    const circularRes = await moveFolder(iot.id, droneProg.id);
    expect(circularRes.ok).toBe(false);

    // Strategy 1: move_to_parent (delete `drones`, moves `droneProg` & link up to `iot`)
    await deleteFolderWithStrategy(drones.id, 'move_to_parent');
    const updatedProg = await db.folders.get(droneProg.id);
    expect(updatedProg?.parent_id).toBe(iot.id);

    // Strategy 2: move_to_folder (delete `droneProg`, move its link to `sensors`)
    await deleteFolderWithStrategy(droneProg.id, 'move_to_folder', sensors.id);
    const linksInSensors = await db.links.where('folder_id').equals(sensors.id).toArray();
    expect(linksInSensors).toHaveLength(1);
    expect(linksInSensors[0].title).toBe('ArduPilot');

    // Strategy 3: delete_all (delete `iot`, moves remaining links inside `iot` and `sensors` to Trash)
    await deleteFolderWithStrategy(iot.id, 'delete_all');
    const trashedLinks = await db.links.filter((l) => l.is_deleted).toArray();
    expect(trashedLinks).toHaveLength(2);
  });

  it('preserves original_context separately from personal_notes, supports tags/collections & bulk undo', async () => {
    const cat = await createCategory(TEST_USER, 'Technology');
    const col = await createCollection(TEST_USER, 'Weekend Reading');
    const tag1 = await getOrCreateTag(TEST_USER, 'Drone');
    const tag2 = await getOrCreateTag(TEST_USER, 'Tutorial');

    const link = await createLink({
      userId: TEST_USER,
      originalUrl: 'https://github.com/PX4/PX4-Autopilot',
      normalizedUrl: 'https://github.com/PX4/PX4-Autopilot',
      title: 'PX4 Autopilot',
      domain: 'github.com',
      platform: 'github',
      mediaType: 'repository',
      sourceType: 'whatsapp',
      sender: 'Alex',
      originalContext: 'Alex sent this firmware link in Drone Group',
      categoryId: cat.id,
      tagIds: [tag1.id],
    });

    await attachTagToLinks(TEST_USER, [link.id], tag2.id);
    await addLinksToCollection(TEST_USER, col.id, [link.id]);

    // Edit notes without altering original_context
    const updated = await updateLink(link.id, {
      personal_notes: 'Study EKF2 estimator module',
    });
    expect(updated?.personal_notes).toBe('Study EKF2 estimator module');
    expect(updated?.original_context).toBe('Alex sent this firmware link in Drone Group');
    expect(updated?.sender).toBe('Alex');

    // Bulk archive + undo
    const snapshots = await bulkUpdateLinks([link.id], { is_archived: true });
    expect((await db.links.get(link.id))?.is_archived).toBe(true);
    await restoreLinkSnapshots(snapshots);
    expect((await db.links.get(link.id))?.is_archived).toBe(false);
  });

  it('exports & restores ULM JSON backups (Merge and Replace), CSV, and Netscape HTML', async () => {
    const folder = await createFolder(TEST_USER, 'Research', null);
    const link = await createLink({
      userId: TEST_USER,
      originalUrl: 'https://arxiv.org/abs/2402.00001',
      normalizedUrl: 'https://arxiv.org/abs/2402.00001',
      title: 'Attention Paper',
      domain: 'arxiv.org',
      platform: 'arxiv',
      mediaType: 'paper',
      sourceType: 'pdf',
      personalNotes: 'Read section 3',
      originalContext: 'Page 2 reference',
      folderId: folder.id,
    });

    const backup = await exportUlmBackupPayload(TEST_USER);
    expect(backup.format).toBe('ULM');
    expect(backup.schema_version).toBe(1);
    expect(backup.data.links).toHaveLength(1);
    expect(backup.data.folders).toHaveLength(1);

    const jsonStr = JSON.stringify(backup);
    const preview = await validateAndPreviewBackup(jsonStr, TEST_USER);
    expect(preview.isValid).toBe(true);
    expect(preview.duplicateLinkIds).toBe(1);

    // Wipe DB and restore via Replace
    await db.links.clear();
    await db.folders.clear();
    await restoreUlmBackup(backup, TEST_USER, 'replace');

    const restoredLink = await db.links.get(link.id);
    expect(restoredLink?.title).toBe('Attention Paper');
    expect(restoredLink?.personal_notes).toBe('Read section 3');
    expect(restoredLink?.original_context).toBe('Page 2 reference');
    expect(restoredLink?.folder_id).toBe(folder.id);

    // CSV & HTML export
    const csv = exportLinksToCsv(
      [restoredLink!],
      new Map([[folder.id, folder.name]]),
      new Map(),
      new Map()
    );
    expect(csv).toContain('Attention Paper');
    expect(csv).toContain('Research');

    const html = exportLinksToNetscapeHtml([restoredLink!], [folder]);
    expect(html).toContain('<!DOCTYPE NETSCAPE-Bookmark-file-1>');
    expect(html).toContain('<H3>Research</H3>');
    expect(html).toContain('https://arxiv.org/abs/2402.00001');
  });

  it('queues offline mutations and resolves sync conflicts without silent data loss', async () => {
    const link = await createLink({
      userId: TEST_USER,
      originalUrl: 'https://example.com/offline',
      normalizedUrl: 'https://example.com/offline',
      title: 'Offline Link',
      domain: 'example.com',
      platform: 'website',
      mediaType: 'webpage',
      sourceType: 'single',
      personalNotes: 'Local note edit',
    });

    const queued = await db.sync_queue.toArray();
    expect(queued.some((q) => q.record_id === link.id && q.operation === 'upsert')).toBe(
      true
    );

    const conflictId = `links::${link.id}`;
    await db.sync_conflicts.put({
      id: conflictId,
      table: 'links',
      record_id: link.id,
      local_record: { ...link, personal_notes: 'Local note edit' },
      remote_record: { ...link, personal_notes: 'Cloud note edit' },
      detected_at: new Date().toISOString(),
    });

    await resolveSyncConflict(conflictId, 'merge_notes', TEST_USER);
    const merged = await db.links.get(link.id);
    expect(merged?.personal_notes).toContain('Cloud note edit');
    expect(merged?.personal_notes).toContain('Local note edit');
    expect(await db.sync_conflicts.count()).toBe(0);
  });

  it('enforces Row Level Security policies on all user tables in PostgreSQL migration', () => {
    const sqlPath = path.resolve(
      process.cwd(),
      'supabase/migrations/001_initial_schema.sql'
    );
    const sql = fs.readFileSync(sqlPath, 'utf-8');
    const tables = [
      'profiles',
      'folders',
      'categories',
      'tags',
      'import_history',
      'links',
      'link_tags',
      'collections',
      'collection_links',
      'activity_log',
    ];
    for (const table of tables) {
      expect(sql).toContain(`alter table public.${table} enable row level security`);
      expect(sql).toContain(`on public.${table}`);
    }
    expect(sql).toContain('auth.uid() = user_id');
  });

  it('handles 10,000 generated link records with fast batch insertion and indexed filtering', async () => {
    const inputs = Array.from({ length: 10_000 }, (_, i) => ({
      userId: TEST_USER,
      originalUrl: `https://example.com/resource/${i}`,
      normalizedUrl: `https://example.com/resource/${i}`,
      title: i === 7777 ? 'ESP32 Drone Telemetry Special' : `Saved Resource #${i}`,
      domain: i % 3 === 0 ? 'youtube.com' : 'example.com',
      platform: (i % 3 === 0 ? 'youtube' : 'website') as 'youtube' | 'website',
      mediaType: (i % 3 === 0 ? 'video' : 'webpage') as 'video' | 'webpage',
      sourceType: 'bulk_text' as const,
      personalNotes: i % 100 === 0 ? 'Important robotics benchmark' : null,
    }));

    const t0 = performance.now();
    await createLinksBatch(inputs);
    const insertMs = performance.now() - t0;

    const allLinks = await db.links.where('user_id').equals(TEST_USER).toArray();
    expect(allLinks).toHaveLength(10_000);

    const maps = buildQueryLookupMaps([], [], [], [], []);
    const t1 = performance.now();
    const matches = filterAndSortLinks(
      allLinks,
      { ...DEFAULT_FILTER_STATE, search: 'ESP32 Drone Telemetry' },
      maps
    );
    const searchMs = performance.now() - t1;

    expect(matches).toHaveLength(1);
    expect(matches[0].title).toBe('ESP32 Drone Telemetry Special');
    // Sanity bounds for responsive 10k operation
    expect(insertMs).toBeLessThan(15_000);
    expect(searchMs).toBeLessThan(2_000);
  }, 30_000);

  it('supports Sort Inbox triage (removes link on folder move) and custom visual board reordering', async () => {
    const targetFolder = await createFolder(TEST_USER, 'Robotics', null);
    const l1 = await createLink({
      userId: TEST_USER,
      originalUrl: 'https://www.instagram.com/reel/REEL111/',
      normalizedUrl: 'https://www.instagram.com/reel/REEL111',
      title: 'Insta Reel 1',
      domain: 'instagram.com',
      platform: 'instagram',
      mediaType: 'reel',
      sourceType: 'single',
    });
    const l2 = await createLink({
      userId: TEST_USER,
      originalUrl: 'https://www.youtube.com/watch?v=YT22222',
      normalizedUrl: 'https://www.youtube.com/watch?v=YT22222',
      title: 'YouTube Video 2',
      domain: 'youtube.com',
      platform: 'youtube',
      mediaType: 'video',
      sourceType: 'single',
    });

    const maps = buildQueryLookupMaps([targetFolder], [], [], [], []);

    // Both start in Sort Inbox
    let inbox = filterAndSortLinks(
      await db.links.toArray(),
      { ...DEFAULT_FILTER_STATE, scope: 'sort_inbox', sort: 'custom' },
      maps
    );
    expect(inbox).toHaveLength(2);

    // Custom reorder: put l1 first, then l2
    await reorderLinks([l1.id, l2.id]);
    inbox = filterAndSortLinks(
      await db.links.toArray(),
      { ...DEFAULT_FILTER_STATE, scope: 'sort_inbox', sort: 'custom' },
      maps
    );
    expect(inbox.map((l) => l.id)).toEqual([l1.id, l2.id]);

    // Move l1 into Robotics folder -> immediately removed from Sort Inbox, appears in Robotics folder
    await bulkUpdateLinks([l1.id], { folder_id: targetFolder.id });
    const allAfterMove = await db.links.toArray();
    const inboxAfterMove = filterAndSortLinks(
      allAfterMove,
      { ...DEFAULT_FILTER_STATE, scope: 'sort_inbox', sort: 'custom' },
      maps
    );
    expect(inboxAfterMove.map((l) => l.id)).toEqual([l2.id]);

    const folderAfterMove = filterAndSortLinks(
      allAfterMove,
      { ...DEFAULT_FILTER_STATE, scope: 'folder', folderId: targetFolder.id, sort: 'custom' },
      maps
    );
    expect(folderAfterMove.map((l) => l.id)).toEqual([l1.id]);
  });
});
