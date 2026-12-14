import React, { useMemo } from 'react';
import {
  Clock,
  Eye,
  FileText,
  Folder,
  FolderPlus,
  HardDrive,
  History,
  Inbox,
  Layers,
  Link2,
  MessageSquare,
  Plus,
  Star,
  Upload,
} from 'lucide-react';
import type {
  CategoryRecord,
  FolderRecord,
  ImportHistoryRecord,
  LinkRecord,
} from '@/types/domain';
import { PlatformBadge, SyncStatusBadge } from '@/components/common/PlatformBadge';
import { useSync } from '@/features/synchronization/SyncContext';
import { formatRelativeDate } from '@/utils/date';

interface DashboardPageProps {
  links: LinkRecord[];
  folders: FolderRecord[];
  categories: CategoryRecord[];
  importHistory: ImportHistoryRecord[];
  onNavigateAdd: (tab: 'single' | 'bulk' | 'documents' | 'whatsapp') => void;
  onCreateFolderQuick: () => void;
  onSelectLink: (link: LinkRecord) => void;
  onOpenScope: (
    scope: 'all' | 'sort_inbox' | 'favorites' | 'recent_added' | 'recent_viewed' | 'imports'
  ) => void;
}

export const DashboardPage: React.FC<DashboardPageProps> = ({
  links,
  folders,
  categories,
  importHistory,
  onNavigateAdd,
  onCreateFolderQuick,
  onSelectLink,
  onOpenScope,
}) => {
  const sync = useSync();

  const stats = useMemo(() => {
    const active = links.filter((l) => !l.is_deleted && !l.is_archived);
    const unfiledCount = active.filter((l) => l.folder_id === null).length;
    const favCount = active.filter((l) => l.is_favorite).length;

    const platformMap = new Map<string, number>();
    for (const l of active) {
      platformMap.set(l.platform, (platformMap.get(l.platform) ?? 0) + 1);
    }
    const platformDist = Array.from(platformMap.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6);

    const recentAdded = active
      .slice()
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .slice(0, 6);

    const recentViewed = active
      .filter((l) => Boolean(l.last_viewed_at))
      .sort((a, b) => (b.last_viewed_at ?? '').localeCompare(a.last_viewed_at ?? ''))
      .slice(0, 6);

    return {
      totalActive: active.length,
      unfiledCount,
      favCount,
      platformDist,
      recentAdded,
      recentViewed,
    };
  }, [links]);

  return (
    <div className="flex-1 overflow-y-auto p-4 lg:p-6">
      <div className="mx-auto max-w-6xl space-y-6">
        {/* Quick Actions */}
        <section className="rounded-xl border bg-card p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold">Quick Actions</h2>
              <p className="text-xs text-muted-foreground">
                Collect links from any source or organize your library
              </p>
            </div>
            <SyncStatusBadge
              status={sync.status}
              pendingCount={sync.pendingCount}
              conflictCount={sync.conflictCount}
              onClick={() => void sync.triggerSync()}
            />
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => onNavigateAdd('single')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-2 text-xs font-medium text-primary-foreground hover:opacity-90"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Link
            </button>
            <button
              type="button"
              onClick={() => onNavigateAdd('bulk')}
              className="inline-flex items-center gap-1.5 rounded-lg border bg-background px-3 py-2 text-xs font-medium hover:bg-muted"
            >
              <FileText className="h-3.5 w-3.5" />
              Bulk Paste
            </button>
            <button
              type="button"
              onClick={() => onNavigateAdd('documents')}
              className="inline-flex items-center gap-1.5 rounded-lg border bg-background px-3 py-2 text-xs font-medium hover:bg-muted"
            >
              <Upload className="h-3.5 w-3.5" />
              Import Document
            </button>
            <button
              type="button"
              onClick={() => onNavigateAdd('whatsapp')}
              className="inline-flex items-center gap-1.5 rounded-lg border bg-background px-3 py-2 text-xs font-medium hover:bg-muted"
            >
              <MessageSquare className="h-3.5 w-3.5 text-emerald-600" />
              Import WhatsApp Export
            </button>
            <button
              type="button"
              onClick={onCreateFolderQuick}
              className="inline-flex items-center gap-1.5 rounded-lg border bg-background px-3 py-2 text-xs font-medium hover:bg-muted"
            >
              <FolderPlus className="h-3.5 w-3.5 text-amber-500" />
              Create Folder
            </button>
            <button
              type="button"
              onClick={() => onOpenScope('sort_inbox')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-primary/40 bg-primary/5 px-3 py-2 text-xs font-medium text-primary hover:bg-primary/10"
            >
              <Inbox className="h-3.5 w-3.5" />
              Sort Inbox ({stats.unfiledCount})
            </button>
          </div>
        </section>

        {/* Summary Metrics */}
        <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <button
            type="button"
            onClick={() => onOpenScope('all')}
            className="flex items-center justify-between rounded-xl border bg-card p-4 text-left transition hover:border-primary/40"
          >
            <div>
              <div className="text-xs text-muted-foreground">Total Saved Links</div>
              <div className="mt-1 text-2xl font-bold">{stats.totalActive}</div>
            </div>
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <Link2 className="h-5 w-5" />
            </div>
          </button>

          <div className="flex items-center justify-between rounded-xl border bg-card p-4">
            <div>
              <div className="text-xs text-muted-foreground">Total Folders</div>
              <div className="mt-1 text-2xl font-bold">{folders.length}</div>
            </div>
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-amber-500/10 text-amber-500">
              <Folder className="h-5 w-5" />
            </div>
          </div>

          <div className="flex items-center justify-between rounded-xl border bg-card p-4">
            <div>
              <div className="text-xs text-muted-foreground">Categories</div>
              <div className="mt-1 text-2xl font-bold">{categories.length}</div>
            </div>
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-indigo-500/10 text-indigo-500">
              <Layers className="h-5 w-5" />
            </div>
          </div>

          <button
            type="button"
            onClick={() => onOpenScope('favorites')}
            className="flex items-center justify-between rounded-xl border bg-card p-4 text-left transition hover:border-primary/40"
          >
            <div>
              <div className="text-xs text-muted-foreground">Favorites</div>
              <div className="mt-1 text-2xl font-bold">{stats.favCount}</div>
            </div>
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-amber-500/10 text-amber-500">
              <Star className="h-5 w-5" />
            </div>
          </button>
        </section>

        {/* Platform Distribution & Sync Status */}
        <section className="grid gap-4 lg:grid-cols-2">
          <div className="rounded-xl border bg-card p-4">
            <h3 className="mb-3 text-sm font-semibold">Platform Distribution</h3>
            {stats.platformDist.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                Save your first links to see platform breakdown.
              </p>
            ) : (
              <div className="space-y-2.5">
                {stats.platformDist.map(([platform, count]) => {
                  const pct = Math.round((count / Math.max(1, stats.totalActive)) * 100);
                  return (
                    <div key={platform} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <PlatformBadge platform={platform as LinkRecord['platform']} />
                        <span className="font-medium">
                          {count} ({pct}%)
                        </span>
                      </div>
                      <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                        <div
                          className="h-full rounded-full bg-primary"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="rounded-xl border bg-card p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold">Storage & Sync Health</h3>
              <HardDrive className="h-4 w-4 text-muted-foreground" />
            </div>
            <div className="space-y-1.5 text-xs text-muted-foreground">
              <div className="flex justify-between">
                <span>Local Engine:</span>
                <span className="font-medium text-foreground">IndexedDB (Dexie.js)</span>
              </div>
              <div className="flex justify-between">
                <span>Pending Cloud Changes:</span>
                <span className="font-medium text-foreground">{sync.pendingCount}</span>
              </div>
              <div className="flex justify-between">
                <span>Unresolved Sync Conflicts:</span>
                <span className="font-medium text-foreground">{sync.conflictCount}</span>
              </div>
              <div className="flex justify-between">
                <span>Last Cloud Sync:</span>
                <span className="font-medium text-foreground">
                  {sync.lastSyncedAt ? formatRelativeDate(sync.lastSyncedAt) : 'Not synced yet'}
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* Recently Added, Recently Viewed, Recent Imports */}
        <section className="grid gap-4 lg:grid-cols-3">
          <div className="rounded-xl border bg-card p-4">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="flex items-center gap-1.5 text-sm font-semibold">
                <Clock className="h-4 w-4 text-primary" />
                Recently Added
              </h3>
              <button
                type="button"
                onClick={() => onOpenScope('recent_added')}
                className="text-xs text-primary hover:underline"
              >
                View all
              </button>
            </div>
            <div className="space-y-2">
              {stats.recentAdded.length === 0 ? (
                <p className="text-xs text-muted-foreground">No links added yet.</p>
              ) : (
                stats.recentAdded.map((l) => (
                  <button
                    key={l.id}
                    type="button"
                    onClick={() => onSelectLink(l)}
                    className="flex w-full items-center justify-between gap-2 rounded-lg p-1.5 text-left text-xs hover:bg-muted"
                  >
                    <div className="min-w-0">
                      <div className="truncate font-medium">{l.title}</div>
                      <div className="truncate text-[11px] text-muted-foreground">
                        {l.domain}
                      </div>
                    </div>
                    <span className="shrink-0 text-[10px] text-muted-foreground">
                      {formatRelativeDate(l.created_at)}
                    </span>
                  </button>
                ))
              )}
            </div>
          </div>

          <div className="rounded-xl border bg-card p-4">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="flex items-center gap-1.5 text-sm font-semibold">
                <Eye className="h-4 w-4 text-primary" />
                Recently Viewed
              </h3>
              <button
                type="button"
                onClick={() => onOpenScope('recent_viewed')}
                className="text-xs text-primary hover:underline"
              >
                View all
              </button>
            </div>
            <div className="space-y-2">
              {stats.recentViewed.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  Open any link to track viewing history.
                </p>
              ) : (
                stats.recentViewed.map((l) => (
                  <button
                    key={l.id}
                    type="button"
                    onClick={() => onSelectLink(l)}
                    className="flex w-full items-center justify-between gap-2 rounded-lg p-1.5 text-left text-xs hover:bg-muted"
                  >
                    <div className="min-w-0">
                      <div className="truncate font-medium">{l.title}</div>
                      <div className="truncate text-[11px] text-muted-foreground">
                        {l.domain}
                      </div>
                    </div>
                    <span className="shrink-0 text-[10px] text-muted-foreground">
                      {formatRelativeDate(l.last_viewed_at)}
                    </span>
                  </button>
                ))
              )}
            </div>
          </div>

          <div className="rounded-xl border bg-card p-4">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="flex items-center gap-1.5 text-sm font-semibold">
                <History className="h-4 w-4 text-primary" />
                Recent Imports
              </h3>
              <button
                type="button"
                onClick={() => onOpenScope('imports')}
                className="text-xs text-primary hover:underline"
              >
                History
              </button>
            </div>
            <div className="space-y-2">
              {importHistory.length === 0 ? (
                <p className="text-xs text-muted-foreground">No import sessions yet.</p>
              ) : (
                importHistory.slice(0, 6).map((h) => (
                  <div
                    key={h.id}
                    className="flex items-center justify-between rounded-lg border p-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="truncate font-medium">
                        {h.source_filename || h.import_type}
                      </div>
                      <div className="text-[11px] text-muted-foreground">
                        +{h.new_count} new · {h.duplicate_count} dup · {h.invalid_count} invalid
                      </div>
                    </div>
                    <span className="shrink-0 text-[10px] text-muted-foreground">
                      {formatRelativeDate(h.created_at)}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};
