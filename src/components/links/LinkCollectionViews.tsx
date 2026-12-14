import React, { useEffect, useRef, useState } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import {
  Archive,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Folder,
  FolderInput,
  FolderPlus,
  Globe,
  GripVertical,
  RotateCcw,
  Square,
  Star,
  Tag,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import type {
  CategoryRecord,
  FolderRecord,
  LinkRecord,
  TagRecord,
  ViewMode,
} from '@/types/domain';
import {
  attachTagToLinks,
  bulkUpdateLinks,
  getOrCreateTag,
  markLinkViewed,
  permanentlyDeleteLink,
  reorderLinks,
  restoreLinkSnapshots,
  updateLink,
} from '@/database/repository';
import { PlatformBadge } from '@/components/common/PlatformBadge';
import { RichPreviewCard } from '@/components/media/RichPreviewCard';
import { useViewportMetadataPrefetch } from '@/services/metadata/previewPrefetchStack';
import { formatRelativeDate } from '@/utils/date';
import { cn } from '@/utils/cn';

interface LinkCollectionViewsProps {
  userId: string;
  links: LinkRecord[];
  viewMode: ViewMode;
  selectedLinkId: string | null;
  onSelectLink: (link: LinkRecord) => void;
  folders: FolderRecord[];
  categories: CategoryRecord[];
  tagsByLinkId: Map<string, TagRecord[]>;
  folderNameById: Map<string, string>;
  isTrashScope?: boolean;
  isSortInbox?: boolean;
  onSwitchToCustomSort?: () => void;
  onCreateFolderQuick?: () => void;
  onNotify: (msg: string) => void;
}

export const LinkCollectionViews: React.FC<LinkCollectionViewsProps> = ({
  userId,
  links,
  viewMode,
  selectedLinkId,
  onSelectLink,
  folders,
  categories,
  tagsByLinkId,
  folderNameById,
  isTrashScope = false,
  isSortInbox = false,
  onSwitchToCustomSort,
  onCreateFolderQuick,
  onNotify,
}) => {
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [undoSnapshots, setUndoSnapshots] = useState<LinkRecord[] | null>(null);
  const [bulkTagDraft, setBulkTagDraft] = useState('');
  const [showBulkTagInput, setShowBulkTagInput] = useState(false);
  const [detailIndex, setDetailIndex] = useState(0);
  const [dragReorderOverId, setDragReorderOverId] = useState<string | null>(null);
  const [dragFolderOverId, setDragFolderOverId] = useState<string | null>(null);
  const [boardRenderLimit, setBoardRenderLimit] = useState(120);
  const [boardScrollIndex, setBoardScrollIndex] = useState(0);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const boardScrollRef = useRef<HTMLDivElement | null>(null);
  const [containerWidth, setContainerWidth] = useState(960);

  // Measure container width for responsive virtualized grid columns
  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const updateWidth = () => setContainerWidth(el.clientWidth || 960);
    updateWidth();
    const ro = new ResizeObserver(updateWidth);
    ro.observe(el);
    return () => ro.disconnect();
  }, [viewMode]);

  // Sync detail index with selectedLinkId
  useEffect(() => {
    if (!selectedLinkId) return;
    const idx = links.findIndex((l) => l.id === selectedLinkId);
    if (idx >= 0) setDetailIndex(idx);
  }, [selectedLinkId, links]);

  // Keyboard navigation in detail view
  useEffect(() => {
    if (viewMode !== 'detail' || links.length === 0) return;
    const onKey = (e: KeyboardEvent) => {
      if (
        document.activeElement instanceof HTMLInputElement ||
        document.activeElement instanceof HTMLTextAreaElement ||
        document.activeElement instanceof HTMLSelectElement
      ) {
        return;
      }
      if (e.key === 'ArrowRight' || e.key === 'j') {
        const next = Math.min(links.length - 1, detailIndex + 1);
        setDetailIndex(next);
        onSelectLink(links[next]);
        void markLinkViewed(links[next].id);
      } else if (e.key === 'ArrowLeft' || e.key === 'k') {
        const prev = Math.max(0, detailIndex - 1);
        setDetailIndex(prev);
        onSelectLink(links[prev]);
        void markLinkViewed(links[prev].id);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [viewMode, links, detailIndex, onSelectLink]);

  const columns =
    containerWidth >= 1200 ? 4 : containerWidth >= 840 ? 3 : containerWidth >= 520 ? 2 : 1;
  const rowCount =
    viewMode === 'grid' ? Math.ceil(links.length / columns) : links.length;

  const virtualizer = useVirtualizer({
    count: viewMode === 'detail' || viewMode === 'board' ? 0 : rowCount,
    getScrollElement: () => scrollContainerRef.current,
    estimateSize: () => {
      if (viewMode === 'list') return 72;
      if (viewMode === 'feed') return 470;
      return 310;
    },
    overscan: 4,
  });

  // Compute current scroll anchor index so we always maintain a rolling 30-preview stack
  const virtualItems = virtualizer.getVirtualItems();
  const virtualFirstIndex =
    virtualItems.length > 0
      ? viewMode === 'grid'
        ? virtualItems[0].index * columns
        : virtualItems[0].index
      : 0;

  const scrollAnchorIndex =
    viewMode === 'detail'
      ? detailIndex
      : viewMode === 'board'
      ? boardScrollIndex
      : virtualFirstIndex;

  const prefetchStats = useViewportMetadataPrefetch(links, scrollAnchorIndex);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectAllVisible = () => {
    setSelectedIds(new Set(links.map((l) => l.id)));
  };

  const clearSelection = () => {
    setSelectedIds(new Set());
  };

  const runBulkPatch = async (
    patch: Parameters<typeof bulkUpdateLinks>[1],
    label: string
  ) => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;
    const snapshots = await bulkUpdateLinks(ids, patch);
    setUndoSnapshots(snapshots);
    setSelectedIds(new Set());
    onNotify(`${label} (${ids.length} link(s))`);
  };

  const handleBulkTagSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = bulkTagDraft.trim();
    if (!clean || selectedIds.size === 0) return;
    const tag = await getOrCreateTag(userId, clean);
    await attachTagToLinks(userId, Array.from(selectedIds), tag.id);
    onNotify(`Tagged ${selectedIds.size} link(s) with #${tag.name}`);
    setBulkTagDraft('');
    setShowBulkTagInput(false);
  };

  const handleUndo = async () => {
    if (!undoSnapshots) return;
    await restoreLinkSnapshots(undoSnapshots);
    onNotify(`Restored ${undoSnapshots.length} link(s)`);
    setUndoSnapshots(null);
  };

  const handleOpenLink = (link: LinkRecord) => {
    onSelectLink(link);
    void markLinkViewed(link.id);
  };

  const handleMoveSingleToFolder = async (
    link: LinkRecord,
    targetFolderId: string | null
  ) => {
    const snapshots = await bulkUpdateLinks([link.id], { folder_id: targetFolderId });
    setUndoSnapshots(snapshots);
    const targetName = targetFolderId
      ? folderNameById.get(targetFolderId) ?? 'Folder'
      : 'Unfiled';
    onNotify(
      isSortInbox && targetFolderId
        ? `Sorted "${link.title.slice(0, 28)}" → ${targetName}`
        : `Moved to ${targetName}`
    );
  };

  const handleReorderPair = async (sourceId: string, targetId: string) => {
    if (sourceId === targetId) return;
    const ids = links.map((l) => l.id);
    const fromIdx = ids.indexOf(sourceId);
    const toIdx = ids.indexOf(targetId);
    if (fromIdx < 0 || toIdx < 0) return;

    const nextIds = ids.slice();
    const [moved] = nextIds.splice(fromIdx, 1);
    nextIds.splice(toIdx, 0, moved);
    onSwitchToCustomSort?.();
    await reorderLinks(nextIds);
    onNotify('Updated board order');
  };

  const handleShiftOrder = async (index: number, delta: -1 | 1) => {
    const nextIdx = index + delta;
    if (nextIdx < 0 || nextIdx >= links.length) return;
    const nextIds = links.map((l) => l.id);
    const [moved] = nextIds.splice(index, 1);
    nextIds.splice(nextIdx, 0, moved);
    onSwitchToCustomSort?.();
    await reorderLinks(nextIds);
  };

  if (links.length === 0) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center p-12 text-center">
        {isSortInbox ? (
          <>
            <CheckCircle2 className="mb-3 h-10 w-10 text-emerald-500/75" />
            <h3 className="text-sm font-semibold">Sort Inbox is empty!</h3>
            <p className="mt-1 max-w-sm text-xs text-muted-foreground">
              Every active link has already been sorted into a folder. Add or import new links to sort them here.
            </p>
          </>
        ) : (
          <>
            <Globe className="mb-3 h-10 w-10 text-muted-foreground/50" />
            <h3 className="text-sm font-semibold">No links match your current view</h3>
            <p className="mt-1 max-w-sm text-xs text-muted-foreground">
              Add links via URL, bulk paste, WhatsApp chat export, or document import, or clear active filters.
            </p>
          </>
        )}
      </div>
    );
  }

  return (
    <div className="relative flex flex-1 flex-col overflow-hidden">
      {/* Bulk Selection & Undo Bar */}
      {(selectedIds.size > 0 || undoSnapshots) && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-primary/5 px-4 py-2 text-xs">
          {selectedIds.size > 0 ? (
            <>
              <div className="flex items-center gap-2">
                <span className="font-semibold text-primary">
                  {selectedIds.size} selected
                </span>
                <button
                  type="button"
                  onClick={selectAllVisible}
                  className="text-muted-foreground hover:text-foreground hover:underline"
                >
                  Select all ({links.length})
                </button>
                <button
                  type="button"
                  onClick={clearSelection}
                  className="text-muted-foreground hover:text-foreground hover:underline"
                >
                  Clear
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <div className="inline-flex items-center gap-1 rounded border bg-background px-1.5 py-1">
                  <FolderInput className="h-3.5 w-3.5 text-muted-foreground" />
                  <select
                    aria-label="Bulk move to folder"
                    defaultValue=""
                    onChange={(e) => {
                      if (e.target.value === '__none__') return;
                      void runBulkPatch(
                        { folder_id: e.target.value || null },
                        'Moved links'
                      );
                    }}
                    className="bg-transparent text-xs outline-none"
                  >
                    <option value="__none__">Move to folder…</option>
                    <option value="">Unfiled</option>
                    {folders.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.name}
                      </option>
                    ))}
                  </select>
                </div>

                <select
                  aria-label="Bulk assign category"
                  defaultValue="__none__"
                  onChange={(e) => {
                    if (e.target.value === '__none__') return;
                    void runBulkPatch(
                      { category_id: e.target.value || null },
                      'Updated category'
                    );
                  }}
                  className="rounded border bg-background px-2 py-1 text-xs"
                >
                  <option value="__none__">Assign category…</option>
                  <option value="">No category</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>

                {showBulkTagInput ? (
                  <form onSubmit={handleBulkTagSubmit} className="inline-flex gap-1">
                    <input
                      autoFocus
                      placeholder="Tag name…"
                      value={bulkTagDraft}
                      onChange={(e) => setBulkTagDraft(e.target.value)}
                      className="w-28 rounded border bg-background px-2 py-1 text-xs"
                    />
                    <button
                      type="submit"
                      className="rounded bg-primary px-2 py-1 text-xs text-primary-foreground"
                    >
                      Apply
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowBulkTagInput(false)}
                      className="rounded border px-1.5 py-1"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </form>
                ) : (
                  <button
                    type="button"
                    onClick={() => setShowBulkTagInput(true)}
                    className="inline-flex items-center gap-1 rounded border bg-background px-2 py-1 hover:bg-muted"
                  >
                    <Tag className="h-3.5 w-3.5" />
                    Tag
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => void runBulkPatch({ is_favorite: true }, 'Favorited')}
                  className="inline-flex items-center gap-1 rounded border bg-background px-2 py-1 hover:bg-muted"
                >
                  <Star className="h-3.5 w-3.5" />
                  Favorite
                </button>
                <button
                  type="button"
                  onClick={() => void runBulkPatch({ is_archived: true }, 'Archived')}
                  className="inline-flex items-center gap-1 rounded border bg-background px-2 py-1 hover:bg-muted"
                >
                  <Archive className="h-3.5 w-3.5" />
                  Archive
                </button>
                {isTrashScope ? (
                  <button
                    type="button"
                    onClick={() =>
                      void runBulkPatch({ is_deleted: false }, 'Restored from Trash')
                    }
                    className="inline-flex items-center gap-1 rounded border bg-background px-2 py-1 text-emerald-600 hover:bg-emerald-500/10"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Restore
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() =>
                      void runBulkPatch({ is_deleted: true }, 'Moved to Trash')
                    }
                    className="inline-flex items-center gap-1 rounded border border-destructive/30 bg-background px-2 py-1 text-destructive hover:bg-destructive/10"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Delete
                  </button>
                )}
              </div>
            </>
          ) : (
            <div className="flex w-full items-center justify-between">
              <span className="text-muted-foreground">
                Bulk action completed on {undoSnapshots?.length} link(s).
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleUndo()}
                  className="inline-flex items-center gap-1 rounded bg-primary px-2.5 py-1 font-medium text-primary-foreground"
                >
                  <Undo2 className="h-3.5 w-3.5" />
                  Undo
                </button>
                <button
                  type="button"
                  onClick={() => setUndoSnapshots(null)}
                  className="text-muted-foreground hover:text-foreground"
                >
                  Dismiss
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Sort Inbox Quick Folder Drop Bar */}
      {isSortInbox && (
        <div className="border-b bg-muted/30 px-4 py-2.5">
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <span className="mr-1 font-semibold text-foreground">
              Drag card to folder or use card dropdown to sort:
            </span>
            {folders.map((folder) => {
              const isOver = dragFolderOverId === folder.id;
              return (
                <div
                  key={folder.id}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragFolderOverId(folder.id);
                  }}
                  onDragLeave={() => {
                    if (dragFolderOverId === folder.id) setDragFolderOverId(null);
                  }}
                  onDrop={async (e) => {
                    e.preventDefault();
                    setDragFolderOverId(null);
                    const rawIds = e.dataTransfer.getData('application/x-ulm-link-ids');
                    const reorderId = e.dataTransfer.getData('application/x-ulm-reorder-id');
                    const idsToMove = rawIds
                      ? (JSON.parse(rawIds) as string[])
                      : reorderId
                      ? [reorderId]
                      : [];
                    if (idsToMove.length > 0) {
                      const snapshots = await bulkUpdateLinks(idsToMove, {
                        folder_id: folder.id,
                      });
                      setUndoSnapshots(snapshots);
                      setSelectedIds(new Set());
                      onNotify(`Sorted ${idsToMove.length} link(s) → ${folder.name}`);
                    }
                  }}
                  className={cn(
                    'inline-flex items-center gap-1 rounded-full border bg-background px-2.5 py-1 text-xs font-medium transition',
                    isOver
                      ? 'border-primary bg-primary/15 text-primary ring-2 ring-primary/40 scale-105'
                      : 'hover:border-primary/40'
                  )}
                >
                  <Folder className="h-3 w-3 text-amber-500" />
                  <span>{folder.name}</span>
                </div>
              );
            })}
            {onCreateFolderQuick && (
              <button
                type="button"
                onClick={onCreateFolderQuick}
                className="inline-flex items-center gap-1 rounded-full border border-dashed px-2.5 py-1 text-xs font-medium text-primary hover:bg-primary/5"
              >
                <FolderPlus className="h-3 w-3" />
                New Folder
              </button>
            )}
          </div>
        </div>
      )}

      {/* Visual Board View (Masonry + Platform-Native Cards + Reordering) */}
      {viewMode === 'board' ? (
        <div
          ref={boardScrollRef}
          onScroll={(e) => {
            const el = e.currentTarget;
            const maxScroll = Math.max(1, el.scrollHeight - el.clientHeight);
            const ratio = Math.min(1, Math.max(0, el.scrollTop / maxScroll));
            const approxIdx = Math.floor(
              ratio * Math.max(0, Math.min(links.length, boardRenderLimit) - 1)
            );
            setBoardScrollIndex(approxIdx);
            if (
              el.scrollTop + el.clientHeight >= el.scrollHeight - 400 &&
              boardRenderLimit < links.length
            ) {
              setBoardRenderLimit((n) => n + 60);
            }
          }}
          className="flex-1 overflow-y-auto p-4"
        >
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
            <span>
              Showing {Math.min(links.length, boardRenderLimit)} of {links.length} link(s)
            </span>
            <span>
              {prefetchStats.isPrefetching
                ? `Fetching scroll metadata (${prefetchStats.stackLoadedCount}/${prefetchStats.windowCount} on stack)…`
                : `Preview stack ready: ${prefetchStats.stackLoadedCount}/${prefetchStats.windowCount} ahead`}
            </span>
          </div>
          <div className="columns-1 gap-4 sm:columns-2 lg:columns-3 xl:columns-4">
            {links.slice(0, boardRenderLimit).map((link, index) => {
              const isSelected = selectedLinkId === link.id;
              const isChecked = selectedIds.has(link.id);
              const isDropTarget = dragReorderOverId === link.id;
              const linkTags = tagsByLinkId.get(link.id) ?? [];

              return (
                <div
                  key={link.id}
                  draggable
                  onDragStart={(e) => {
                    const idsToMove = isChecked
                      ? Array.from(selectedIds)
                      : [link.id];
                    e.dataTransfer.setData(
                      'application/x-ulm-link-ids',
                      JSON.stringify(idsToMove)
                    );
                    e.dataTransfer.setData('application/x-ulm-reorder-id', link.id);
                    e.dataTransfer.effectAllowed = 'move';
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    if (dragReorderOverId !== link.id) {
                      setDragReorderOverId(link.id);
                    }
                  }}
                  onDragLeave={() => {
                    if (dragReorderOverId === link.id) setDragReorderOverId(null);
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragReorderOverId(null);
                    const sourceId = e.dataTransfer.getData('application/x-ulm-reorder-id');
                    if (sourceId && sourceId !== link.id) {
                      void handleReorderPair(sourceId, link.id);
                    }
                  }}
                  onClick={() => handleOpenLink(link)}
                  className={cn(
                    'group relative mb-4 break-inside-avoid cursor-pointer overflow-hidden rounded-xl border bg-card shadow-xs transition hover:border-primary/40 hover:shadow-md',
                    isSelected && 'ring-2 ring-primary',
                    isDropTarget && 'ring-2 ring-emerald-500 border-emerald-500'
                  )}
                >
                  {/* Top Order & Selection Overlay */}
                  <div className="flex items-center justify-between border-b bg-muted/20 px-2.5 py-1.5 text-[11px] text-muted-foreground">
                    <div
                      className="flex items-center gap-1"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <GripVertical
                        className="h-3.5 w-3.5 cursor-grab text-muted-foreground/70"
                        aria-label="Drag to reorder or move to folder"
                      />
                      <span className="font-mono text-[10px]">#{index + 1}</span>
                      <button
                        type="button"
                        disabled={index === 0}
                        onClick={() => void handleShiftOrder(index, -1)}
                        className="rounded p-0.5 hover:bg-muted hover:text-foreground disabled:opacity-30"
                        title="Move earlier"
                        aria-label="Move link earlier"
                      >
                        <ArrowLeft className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        disabled={index >= links.length - 1}
                        onClick={() => void handleShiftOrder(index, 1)}
                        className="rounded p-0.5 hover:bg-muted hover:text-foreground disabled:opacity-30"
                        title="Move later"
                        aria-label="Move link later"
                      >
                        <ArrowRight className="h-3 w-3" />
                      </button>
                    </div>

                    <div
                      className="flex items-center gap-1"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() =>
                          void updateLink(link.id, { is_favorite: !link.is_favorite })
                        }
                        className={cn(
                          'rounded p-0.5 hover:bg-muted',
                          link.is_favorite ? 'text-amber-500' : 'text-muted-foreground'
                        )}
                        aria-label="Toggle favorite"
                      >
                        <Star
                          className={cn('h-3.5 w-3.5', link.is_favorite && 'fill-current')}
                        />
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleSelect(link.id)}
                        className={cn(
                          'rounded p-0.5 hover:bg-muted',
                          isChecked ? 'text-primary' : 'text-muted-foreground'
                        )}
                        aria-label="Select link"
                      >
                        {isChecked ? (
                          <CheckSquare className="h-3.5 w-3.5" />
                        ) : (
                          <Square className="h-3.5 w-3.5" />
                        )}
                      </button>
                    </div>
                  </div>

                  {/* Platform-Native Visual Media (9:16 IG Reel, 16:9 YouTube, etc.) */}
                  <RichPreviewCard
                    link={link}
                    aspect="native"
                    allowInteractiveEmbed
                    className="rounded-none border-0 border-b"
                  />

                  {/* Card Details & Direct Sort-to-Folder Control */}
                  <div className="space-y-2 p-3">
                    <div>
                      <h4 className="line-clamp-2 text-xs font-semibold leading-snug">
                        {link.title}
                      </h4>
                      <div className="mt-1 flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
                        <span className="truncate">{link.domain}</span>
                        <span className="shrink-0">
                          {formatRelativeDate(link.created_at)}
                        </span>
                      </div>
                    </div>

                    {linkTags.length > 0 && (
                      <div className="flex flex-wrap gap-1">
                        {linkTags.slice(0, 3).map((t) => (
                          <span
                            key={t.id}
                            className="rounded bg-secondary px-1.5 py-0.5 text-[10px] text-secondary-foreground"
                          >
                            #{t.name}
                          </span>
                        ))}
                      </div>
                    )}

                    {/* Individual Entity Folder Sorter */}
                    <div
                      className="flex items-center justify-between gap-1.5 border-t pt-2"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <select
                        aria-label={`Move ${link.title} to folder`}
                        value={link.folder_id ?? ''}
                        onChange={(e) =>
                          void handleMoveSingleToFolder(link, e.target.value || null)
                        }
                        className={cn(
                          'min-w-0 flex-1 rounded-md border px-2 py-1 text-[11px] outline-none focus:ring-1 focus:ring-primary',
                          isSortInbox
                            ? 'border-primary/40 bg-primary/5 font-medium text-primary'
                            : 'bg-background'
                        )}
                      >
                        <option value="">
                          {isSortInbox ? 'Sort to folder…' : 'Unfiled'}
                        </option>
                        {folders.map((f) => (
                          <option key={f.id} value={f.id}>
                            {f.name}
                          </option>
                        ))}
                      </select>

                      <a
                        href={link.original_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="rounded-md border p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                        title="Open original link"
                        aria-label="Open external URL"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {links.length > boardRenderLimit && (
            <div className="mt-4 flex justify-center">
              <button
                type="button"
                onClick={() => setBoardRenderLimit((n) => n + 80)}
                className="rounded-lg border bg-card px-4 py-2 text-xs font-medium hover:bg-muted"
              >
                Load more ({links.length - boardRenderLimit} remaining)
              </button>
            </div>
          )}
        </div>
      ) : viewMode === 'detail' ? (
        /* Detailed Preview / Theater Mode */
        <DetailedPreviewView
          links={links}
          index={Math.min(detailIndex, links.length - 1)}
          folders={folders}
          categories={categories}
          tagsByLinkId={tagsByLinkId}
          onChangeIndex={(nextIdx) => {
            setDetailIndex(nextIdx);
            onSelectLink(links[nextIdx]);
            void markLinkViewed(links[nextIdx].id);
          }}
        />
      ) : (
        /* Virtualized Scroll Container for Grid, List, and Media Feed */
        <div ref={scrollContainerRef} className="flex-1 overflow-y-auto p-4">
          <div
            style={{
              height: `${virtualizer.getTotalSize()}px`,
              width: '100%',
              position: 'relative',
            }}
          >
            {virtualizer.getVirtualItems().map((virtualRow) => {
              if (viewMode === 'grid') {
                const startIdx = virtualRow.index * columns;
                const rowLinks = links.slice(startIdx, startIdx + columns);
                return (
                  <div
                    key={virtualRow.key}
                    data-index={virtualRow.index}
                    ref={virtualizer.measureElement}
                    style={{
                      position: 'absolute',
                      top: 0,
                      left: 0,
                      width: '100%',
                      transform: `translateY(${virtualRow.start}px)`,
                      gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
                    }}
                    className="grid gap-3 pb-3"
                  >
                    {rowLinks.map((link) => {
                      const isSelected = selectedLinkId === link.id;
                      const isChecked = selectedIds.has(link.id);
                      const linkTags = tagsByLinkId.get(link.id) ?? [];
                      return (
                        <div
                          key={link.id}
                          draggable
                          onDragStart={(e) => {
                            const idsToMove = isChecked
                              ? Array.from(selectedIds)
                              : [link.id];
                            e.dataTransfer.setData(
                              'application/x-ulm-link-ids',
                              JSON.stringify(idsToMove)
                            );
                          }}
                          onClick={() => handleOpenLink(link)}
                          className={cn(
                            'group flex cursor-pointer flex-col overflow-hidden rounded-xl border bg-card transition hover:border-primary/40 hover:shadow-sm',
                            isSelected && 'ring-2 ring-primary'
                          )}
                        >
                          <div className="relative">
                            <RichPreviewCard
                              link={link}
                              aspect="compact"
                              allowInteractiveEmbed={false}
                              className="rounded-none border-0 border-b"
                            />
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                toggleSelect(link.id);
                              }}
                              className={cn(
                                'absolute right-2 top-2 rounded bg-background/85 p-1 shadow-xs transition',
                                isChecked
                                  ? 'text-primary opacity-100'
                                  : 'opacity-0 group-hover:opacity-100'
                              )}
                              aria-label="Select link"
                            >
                              {isChecked ? (
                                <CheckSquare className="h-4 w-4" />
                              ) : (
                                <Square className="h-4 w-4" />
                              )}
                            </button>
                          </div>

                          <div className="flex flex-1 flex-col justify-between p-3">
                            <div>
                              <h4 className="line-clamp-2 text-sm font-medium leading-snug">
                                {link.title}
                              </h4>
                              <div className="mt-1 flex items-center gap-1.5 text-[11px] text-muted-foreground">
                                <span className="truncate">{link.domain}</span>
                                <span>·</span>
                                <span className="shrink-0">
                                  {formatRelativeDate(link.created_at)}
                                </span>
                              </div>
                            </div>

                            <div className="mt-2.5 flex items-center justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-1">
                                {link.folder_id && folderNameById.get(link.folder_id) && (
                                  <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">
                                    {folderNameById.get(link.folder_id)}
                                  </span>
                                )}
                                {linkTags.slice(0, 2).map((t) => (
                                  <span
                                    key={t.id}
                                    className="rounded bg-secondary px-1.5 py-0.5 text-[10px] text-secondary-foreground"
                                  >
                                    #{t.name}
                                  </span>
                                ))}
                              </div>

                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    void updateLink(link.id, {
                                      is_favorite: !link.is_favorite,
                                    });
                                  }}
                                  className={cn(
                                    'rounded p-1 hover:bg-muted',
                                    link.is_favorite
                                      ? 'text-amber-500'
                                      : 'text-muted-foreground'
                                  )}
                                  aria-label="Toggle favorite"
                                >
                                  <Star
                                    className={cn(
                                      'h-3.5 w-3.5',
                                      link.is_favorite && 'fill-current'
                                    )}
                                  />
                                </button>
                                <a
                                  href={link.original_url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  onClick={(e) => e.stopPropagation()}
                                  className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                                  aria-label="Open external URL"
                                >
                                  <ExternalLink className="h-3.5 w-3.5" />
                                </a>
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                );
              }

              const link = links[virtualRow.index];
              if (!link) return null;
              const isSelected = selectedLinkId === link.id;
              const isChecked = selectedIds.has(link.id);
              const linkTags = tagsByLinkId.get(link.id) ?? [];

              if (viewMode === 'list') {
                return (
                  <div
                    key={virtualRow.key}
                    data-index={virtualRow.index}
                    ref={virtualizer.measureElement}
                    style={{
                      position: 'absolute',
                      top: 0,
                      left: 0,
                      width: '100%',
                      transform: `translateY(${virtualRow.start}px)`,
                    }}
                    className="pb-1.5"
                  >
                    <div
                      draggable
                      onDragStart={(e) => {
                        const idsToMove = isChecked
                          ? Array.from(selectedIds)
                          : [link.id];
                        e.dataTransfer.setData(
                          'application/x-ulm-link-ids',
                          JSON.stringify(idsToMove)
                        );
                      }}
                      onClick={() => handleOpenLink(link)}
                      className={cn(
                        'flex cursor-pointer items-center gap-3 rounded-lg border bg-card px-3 py-2.5 transition hover:border-primary/40',
                        isSelected && 'ring-2 ring-primary'
                      )}
                    >
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleSelect(link.id);
                        }}
                        className="text-muted-foreground hover:text-primary"
                        aria-label="Select link"
                      >
                        {isChecked ? (
                          <CheckSquare className="h-4 w-4 text-primary" />
                        ) : (
                          <Square className="h-4 w-4" />
                        )}
                      </button>

                      {link.favicon_url ? (
                        <img
                          src={link.favicon_url}
                          alt=""
                          loading="lazy"
                          className="h-4 w-4 shrink-0 rounded"
                        />
                      ) : (
                        <Globe className="h-4 w-4 shrink-0 text-muted-foreground" />
                      )}

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="truncate text-sm font-medium">
                            {link.title}
                          </span>
                          <PlatformBadge platform={link.platform} compact />
                        </div>
                        <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
                          <span className="truncate">{link.domain}</span>
                          {link.folder_id && folderNameById.get(link.folder_id) && (
                            <>
                              <span>·</span>
                              <span className="truncate">
                                {folderNameById.get(link.folder_id)}
                              </span>
                            </>
                          )}
                          {linkTags.slice(0, 3).map((t) => (
                            <span key={t.id} className="text-primary/80">
                              #{t.name}
                            </span>
                          ))}
                        </div>
                      </div>

                      <span className="hidden text-xs text-muted-foreground sm:inline">
                        {formatRelativeDate(link.created_at)}
                      </span>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void updateLink(link.id, { is_favorite: !link.is_favorite });
                          }}
                          className={cn(
                            'rounded p-1.5 hover:bg-muted',
                            link.is_favorite ? 'text-amber-500' : 'text-muted-foreground'
                          )}
                          aria-label="Favorite"
                        >
                          <Star
                            className={cn('h-4 w-4', link.is_favorite && 'fill-current')}
                          />
                        </button>
                        <a
                          href={link.original_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          className="rounded p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                          aria-label="Open link"
                        >
                          <ExternalLink className="h-4 w-4" />
                        </a>
                      </div>
                    </div>
                  </div>
                );
              }

              // Media Feed View (Social-media style scrollable stream)
              return (
                <div
                  key={virtualRow.key}
                  data-index={virtualRow.index}
                  ref={virtualizer.measureElement}
                  style={{
                    position: 'absolute',
                    top: 0,
                    left: 0,
                    width: '100%',
                    transform: `translateY(${virtualRow.start}px)`,
                  }}
                  className="mx-auto max-w-2xl pb-5"
                >
                  <div
                    onClick={() => handleOpenLink(link)}
                    className={cn(
                      'overflow-hidden rounded-xl border bg-card shadow-xs transition',
                      isSelected && 'ring-2 ring-primary'
                    )}
                  >
                    <div className="flex items-center justify-between border-b px-4 py-2.5">
                      <div className="flex min-w-0 items-center gap-2">
                        <PlatformBadge platform={link.platform} />
                        <span className="truncate text-xs font-medium text-muted-foreground">
                          {link.metadata?.channelName ||
                            link.metadata?.author ||
                            link.sender ||
                            link.domain}
                        </span>
                      </div>
                      <span className="text-[11px] text-muted-foreground">
                        {formatRelativeDate(link.created_at)}
                      </span>
                    </div>

                    <div className="p-3">
                      <RichPreviewCard link={link} allowInteractiveEmbed aspect="video" />
                    </div>

                    <div className="space-y-2 px-4 pb-3">
                      <h4 className="text-sm font-semibold">{link.title}</h4>
                      {(link.description || link.original_context) && (
                        <p className="line-clamp-2 text-xs text-muted-foreground">
                          {link.description || link.original_context}
                        </p>
                      )}

                      {/* Inline organize bar inside Media Feed */}
                      <div
                        className="flex flex-wrap items-center justify-between gap-2 border-t pt-2.5 text-xs"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              void updateLink(link.id, { is_favorite: !link.is_favorite })
                            }
                            className={cn(
                              'inline-flex items-center gap-1 rounded-md border px-2 py-1 hover:bg-muted',
                              link.is_favorite &&
                                'border-amber-500/40 bg-amber-500/10 text-amber-500'
                            )}
                          >
                            <Star
                              className={cn(
                                'h-3.5 w-3.5',
                                link.is_favorite && 'fill-current'
                              )}
                            />
                            Fav
                          </button>

                          <select
                            aria-label="Move folder"
                            value={link.folder_id ?? ''}
                            onChange={(e) =>
                              void updateLink(link.id, {
                                folder_id: e.target.value || null,
                              })
                            }
                            className="rounded-md border bg-background px-2 py-1 text-xs"
                          >
                            <option value="">Unfiled</option>
                            {folders.map((f) => (
                              <option key={f.id} value={f.id}>
                                {f.name}
                              </option>
                            ))}
                          </select>

                          <button
                            type="button"
                            onClick={() =>
                              void updateLink(link.id, { is_archived: !link.is_archived })
                            }
                            className="rounded-md border p-1.5 text-muted-foreground hover:bg-muted"
                            title="Archive"
                          >
                            <Archive className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              isTrashScope
                                ? void permanentlyDeleteLink(link.id)
                                : void updateLink(link.id, { is_deleted: true })
                            }
                            className="rounded-md border p-1.5 text-destructive hover:bg-destructive/10"
                            title="Delete"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>

                        <a
                          href={link.original_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
                        >
                          Open source <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};

const DetailedPreviewView: React.FC<{
  links: LinkRecord[];
  index: number;
  folders: FolderRecord[];
  categories: CategoryRecord[];
  tagsByLinkId: Map<string, TagRecord[]>;
  onChangeIndex: (next: number) => void;
}> = ({ links, index, folders, categories, tagsByLinkId, onChangeIndex }) => {
  const link = links[index];
  const [notes, setNotes] = useState(link?.personal_notes ?? '');

  useEffect(() => {
    setNotes(link?.personal_notes ?? '');
  }, [link?.id, link?.personal_notes]);

  if (!link) return null;
  const linkTags = tagsByLinkId.get(link.id) ?? [];

  return (
    <div className="flex flex-1 flex-col overflow-y-auto p-4 lg:p-6">
      <div className="mx-auto w-full max-w-4xl space-y-4">
        <div className="flex items-center justify-between">
          <button
            type="button"
            disabled={index <= 0}
            onClick={() => onChangeIndex(index - 1)}
            className="inline-flex items-center gap-1.5 rounded-lg border bg-card px-3 py-1.5 text-xs font-medium hover:bg-muted disabled:opacity-40"
          >
            <ChevronLeft className="h-4 w-4" />
            Previous
          </button>
          <span className="text-xs font-medium text-muted-foreground">
            Item {index + 1} of {links.length} (Use ← / → keys)
          </span>
          <button
            type="button"
            disabled={index >= links.length - 1}
            onClick={() => onChangeIndex(index + 1)}
            className="inline-flex items-center gap-1.5 rounded-lg border bg-card px-3 py-1.5 text-xs font-medium hover:bg-muted disabled:opacity-40"
          >
            Next
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>

        <RichPreviewCard link={link} allowInteractiveEmbed aspect="video" />

        <div className="rounded-xl border bg-card p-4 space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold">{link.title}</h2>
              <p className="text-xs text-muted-foreground">{link.domain}</p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  void updateLink(link.id, { is_favorite: !link.is_favorite })
                }
                className={cn(
                  'inline-flex items-center gap-1 rounded-md border px-2.5 py-1.5 text-xs',
                  link.is_favorite &&
                    'border-amber-500/40 bg-amber-500/10 text-amber-500'
                )}
              >
                <Star className={cn('h-3.5 w-3.5', link.is_favorite && 'fill-current')} />
                Favorite
              </button>
              <a
                href={link.original_url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground"
              >
                Open Original <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-[11px] font-medium text-muted-foreground">
                Folder
              </label>
              <select
                value={link.folder_id ?? ''}
                onChange={(e) =>
                  void updateLink(link.id, { folder_id: e.target.value || null })
                }
                className="w-full rounded-md border bg-background px-2.5 py-1.5 text-xs"
              >
                <option value="">Unfiled</option>
                {folders.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-medium text-muted-foreground">
                Category
              </label>
              <select
                value={link.category_id ?? ''}
                onChange={(e) =>
                  void updateLink(link.id, { category_id: e.target.value || null })
                }
                className="w-full rounded-md border bg-background px-2.5 py-1.5 text-xs"
              >
                <option value="">None</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {linkTags.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {linkTags.map((t) => (
                <span
                  key={t.id}
                  className="rounded-full bg-secondary px-2.5 py-0.5 text-xs text-secondary-foreground"
                >
                  #{t.name}
                </span>
              ))}
            </div>
          )}

          <div>
            <label className="mb-1 block text-[11px] font-medium text-muted-foreground">
              Personal Notes
            </label>
            <textarea
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              onBlur={() =>
                void updateLink(link.id, {
                  personal_notes: notes.trim() ? notes : null,
                })
              }
              placeholder="Add personal notes while browsing…"
              className="w-full rounded-md border bg-background p-2.5 text-xs outline-none focus:ring-1 focus:ring-primary"
            />
          </div>
        </div>
      </div>
    </div>
  );
};
