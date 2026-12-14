# Ultimate Link Manager (ULM) — Changelog & Feature Audit Log

This file maintains a complete, detailed log of every feature **Added**, **Changed**, and **Removed/Replaced**, along with database schema updates, affected files, and test verification across all releases of **Ultimate Link Manager (ULM)**.

---

## [1.2.0] — 2026-12-13

### Summary
Added a rolling **30-link preview & metadata prefetch stack** during scrolling across all library views, and **automatic 30-link thumbnail & metadata loading** inside the Import Review screen.

### Added
- **Rolling 30-Preview & Metadata Stack Engine** ([src/services/metadata/previewPrefetchStack.ts](file:///c:/Users/Asad%20Tausif/Documents/Antigravity%20Projects/Ultimate%20Link%20Manager/src/services/metadata/previewPrefetchStack.ts)):
  - `PREVIEW_STACK_SIZE = 30` constant and `RollingThumbnailStack` (`thumbnailStack`) that keeps up to 30 decoded `HTMLImageElement` thumbnail previews warm in a rolling LRU stack as the user scrolls, evicting stale entries beyond 30 to bound memory usage.
  - `selectRollingPreviewWindow(items, anchorIndex, 30)` slices the active 30-item lookahead window starting at the current scroll position.
  - `runBoundedMetadataBatch(...)` prioritizes video/reel/short items (`youtube`, `instagram`, `video`, `reel`, `short`) first within the 30-item window, fetches metadata with bounded concurrency (`PREFETCH_CONCURRENCY = 3`), deduplicates already-attempted IDs, and caches results.
  - `useViewportMetadataPrefetch(links, anchorIndex)` React hook automatically persists newly resolved metadata (`title`, `description`, `thumbnail_url`, `favicon_url`, `metadata`) into Dexie (`updateLink`).
- **Scroll-Triggered Metadata Fetching in Library Views** ([src/components/links/LinkCollectionViews.tsx](file:///c:/Users/Asad%20Tausif/Documents/Antigravity%20Projects/Ultimate%20Link%20Manager/src/components/links/LinkCollectionViews.tsx)):
  - Visual Board (`board`) tracks scroll ratio (`boardScrollIndex`), Grid/List/Media Feed track `@tanstack/react-virtual` visible `virtualItems[0].index`, and Detailed Preview (`detail`) tracks `detailIndex`—all feeding `useViewportMetadataPrefetch` so 30 upcoming previews stay loaded ahead on the stack.
  - Displays live stack status in the Visual Board header (`Fetching scroll metadata (X/30)…` / `Preview stack ready: X/30 ahead`).
- **Automatic 30-Thumbnail Loading in Import Review** ([src/pages/AddLinksPage.tsx](file:///c:/Users/Asad%20Tausif/Documents/Antigravity%20Projects/Ultimate%20Link%20Manager/src/pages/AddLinksPage.tsx)):
  - Automatically starts loading thumbnails and metadata for the first 30 valid links as soon as Import Review opens, and advances the 30-item rolling stack as the user scrolls the review list.
  - Renders a thumbnail preview box (`w-24 h-16`) with a video play overlay or favicon fallback directly inside every Import Review row.
- **Unit & UI Tests**:
  - Added [tests/unit/previewPrefetchStack.test.ts](file:///c:/Users/Asad%20Tausif/Documents/Antigravity%20Projects/Ultimate%20Link%20Manager/tests/unit/previewPrefetchStack.test.ts) testing the rolling 30-item window, bounded 30-thumbnail stack eviction, video-first prioritization, and duplicate fetch prevention.
  - Extended [tests/integration/appUi.test.tsx](file:///c:/Users/Asad%20Tausif/Documents/Antigravity%20Projects/Ultimate%20Link%20Manager/tests/integration/appUi.test.tsx) to verify automatic 30-preview stack activation in Import Review.

### Changed
- **Import Review UX**: Previously required manually clicking "Fetch Metadata" to see enriched titles/thumbnails in review; now the first 30 items (and rolling 30 ahead on scroll) load automatically while retaining the "Fetch Metadata" button for enriching all remaining selected items on demand.

### Removed / Replaced
- No features removed.

---

## [1.1.0] — 2026-12-13

### Summary
Introduced **Sort Inbox** (unfiled triage workflow where moving a link to a folder removes it from Sort Inbox), **Visual Board** view with platform-native video/thumbnail aspect ratios, and **Custom Ordering** (`sort_order`) with drag-and-drop and button reordering.

### Added
- **Sort Inbox Scope (`sort_inbox`)**:
  - Added `Sort Inbox` navigation item with live unfiled link counter in [src/components/layout/AppShell.tsx](file:///c:/Users/Asad%20Tausif/Documents/Antigravity%20Projects/Ultimate%20Link%20Manager/src/components/layout/AppShell.tsx) and quick-action button in [src/pages/DashboardPage.tsx](file:///c:/Users/Asad%20Tausif/Documents/Antigravity%20Projects/Ultimate%20Link%20Manager/src/pages/DashboardPage.tsx).
  - Updated `filterAndSortLinks` in [src/features/link-management/linkQuery.ts](file:///c:/Users/Asad%20Tausif/Documents/Antigravity%20Projects/Ultimate%20Link%20Manager/src/features/link-management/linkQuery.ts) so `sort_inbox` displays only active links with `folder_id === null`. Moving a link to any folder immediately removes it from Sort Inbox and places it inside that folder.
  - Added a **Quick Folder Drop Bar** at the top of Sort Inbox in [src/components/links/LinkCollectionViews.tsx](file:///c:/Users/Asad%20Tausif/Documents/Antigravity%20Projects/Ultimate%20Link%20Manager/src/components/links/LinkCollectionViews.tsx) supporting drag-and-drop sorting onto folder chips plus inline `+ New Folder`.
- **Visual Board View (`viewMode = 'board'`)**:
  - Multi-column responsive masonry board where each link acts as an independent card with a per-card **Move to Folder** selector, selection checkbox, favorite toggle, external open button, drag handle, and **Move earlier / Move later** (`←` / `→`) controls.
- **Platform-Native Video & Post Styling** ([src/components/media/RichPreviewCard.tsx](file:///c:/Users/Asad%20Tausif/Documents/Antigravity%20Projects/Ultimate%20Link%20Manager/src/components/media/RichPreviewCard.tsx)):
  - Added `aspect="native"` mode:
    - Instagram Reels & YouTube Shorts -> vertical `9:16` frame (`aspect-[9/16]`)
    - Instagram Posts -> portrait `4:5` frame (`aspect-[4/5]`)
    - YouTube Videos & Playlists -> `16:9` widescreen player (`aspect-video`)
    - X / Twitter -> quote-style post card
    - Websites / GitHub -> `16:10` card (`aspect-[16/10]`)
  - Added inline close button on active YouTube/Instagram embeds and branded fallback poster for auth-gated Instagram posts.
- **Custom Order Persistence (`sort_order` & `'custom'` sort)**:
  - Added `sort_order: number` to `LinkRecord` ([src/types/domain.ts](file:///c:/Users/Asad%20Tausif/Documents/Antigravity%20Projects/Ultimate%20Link%20Manager/src/types/domain.ts)).
  - Added `reorderLinks(orderedLinkIds)` in [src/database/repository.ts](file:///c:/Users/Asad%20Tausif/Documents/Antigravity%20Projects/Ultimate%20Link%20Manager/src/database/repository.ts) and `'custom'` sort option in [src/features/link-management/linkQuery.ts](file:///c:/Users/Asad%20Tausif/Documents/Antigravity%20Projects/Ultimate%20Link%20Manager/src/features/link-management/linkQuery.ts).
- **Tests**:
  - Added Sort Inbox triage and `reorderLinks` integration test in [tests/integration/libraryAndFolders.test.ts](file:///c:/Users/Asad%20Tausif/Documents/Antigravity%20Projects/Ultimate%20Link%20Manager/tests/integration/libraryAndFolders.test.ts).
  - Added Sort Inbox UI workflow test in [tests/integration/appUi.test.tsx](file:///c:/Users/Asad%20Tausif/Documents/Antigravity%20Projects/Ultimate%20Link%20Manager/tests/integration/appUi.test.tsx).

### Database & Schema Changes
- **Dexie IndexedDB v2** ([src/database/dexieDb.ts](file:///c:/Users/Asad%20Tausif/Documents/Antigravity%20Projects/Ultimate%20Link%20Manager/src/database/dexieDb.ts)): Added `sort_order` index on `links` with automatic upgrade script backfilling `sort_order` on existing v1 local records.
- **PostgreSQL Migration** ([supabase/migrations/002_add_link_sort_order.sql](file:///c:/Users/Asad%20Tausif/Documents/Antigravity%20Projects/Ultimate%20Link%20Manager/supabase/migrations/002_add_link_sort_order.sql) & [001_initial_schema.sql](file:///c:/Users/Asad%20Tausif/Documents/Antigravity%20Projects/Ultimate%20Link%20Manager/supabase/migrations/001_initial_schema.sql)): Added `sort_order bigint not null default 0` to `public.links`.

### Changed / Replaced
- **Default View Mode**: Changed default `viewMode` from `'grid'` to `'board'` (**Visual Board**) in [AppShell.tsx](file:///c:/Users/Asad%20Tausif/Documents/Antigravity%20Projects/Ultimate%20Link%20Manager/src/components/layout/AppShell.tsx). Grid View remains available in the view switcher (`Board`, `Grid`, `List`, `Media Feed`, `Detailed`).
- **Default Sort inside `sort_inbox` and `folder`**: Opening `sort_inbox` or a `folder` defaults to `'custom'` sort so manual ordering takes effect immediately.

### Removed
- No user features removed.

---

## [1.0.0] — 2026-12-13

### Summary
Initial complete production release of **Ultimate Link Manager (ULM)**.

### Added
- **Project Foundation & PWA**: React 19, TypeScript, Vite, Tailwind CSS, Light/Dark/System themes, Workbox Service Worker & installable manifest ([vite.config.ts](file:///c:/Users/Asad%20Tausif/Documents/Antigravity%20Projects/Ultimate%20Link%20Manager/vite.config.ts)).
- **Database & Security**:
  - 10 PostgreSQL tables (`profiles`, `folders`, `categories`, `tags`, `link_tags`, `collections`, `collection_links`, `import_history`, `links`, `activity_log`) with GIN full-text search and `auth.uid() = user_id` RLS policies ([001_initial_schema.sql](file:///c:/Users/Asad%20Tausif/Documents/Antigravity%20Projects/Ultimate%20Link%20Manager/supabase/migrations/001_initial_schema.sql)).
  - Local-first IndexedDB (`UlmDatabase` via Dexie.js) with full offline functionality in zero-cost Local-Only Mode ([dexieDb.ts](file:///c:/Users/Asad%20Tausif/Documents/Antigravity%20Projects/Ultimate%20Link%20Manager/src/database/dexieDb.ts), [repository.ts](file:///c:/Users/Asad%20Tausif/Documents/Antigravity%20Projects/Ultimate%20Link%20Manager/src/database/repository.ts)).
- **Universal Extraction Engine & Parsers**:
  - Single URL, Bulk Text, TXT, Markdown, CSV, HTML, DOCX (`jszip`), PDF (`pdfjs-dist`), and multi-format WhatsApp `.txt` chat parser ([urlUtils.ts](file:///c:/Users/Asad%20Tausif/Documents/Antigravity%20Projects/Ultimate%20Link%20Manager/src/features/link-extraction/urlUtils.ts), [whatsappParser.ts](file:///c:/Users/Asad%20Tausif/Documents/Antigravity%20Projects/Ultimate%20Link%20Manager/src/features/link-extraction/whatsappParser.ts), [documentParsers.ts](file:///c:/Users/Asad%20Tausif/Documents/Antigravity%20Projects/Ultimate%20Link%20Manager/src/features/link-extraction/documentParsers.ts), [extractionEngine.ts](file:///c:/Users/Asad%20Tausif/Documents/Antigravity%20Projects/Ultimate%20Link%20Manager/src/features/link-extraction/extractionEngine.ts)).
- **Organization & Browsing**:
  - Self-referencing `parent_id` nested folder tree, breadcrumbs, drag-and-drop moves, circular-move guard, and 3-option safe folder deletion ([folderUtils.ts](file:///c:/Users/Asad%20Tausif/Documents/Antigravity%20Projects/Ultimate%20Link%20Manager/src/features/folder-management/folderUtils.ts), [FolderTreeSidebar.tsx](file:///c:/Users/Asad%20Tausif/Documents/Antigravity%20Projects/Ultimate%20Link%20Manager/src/components/folders/FolderTreeSidebar.tsx), [FolderDeleteModal.tsx](file:///c:/Users/Asad%20Tausif/Documents/Antigravity%20Projects/Ultimate%20Link%20Manager/src/components/folders/FolderDeleteModal.tsx)).
  - Categories, Tags, Collections, Bulk operations with Undo, Virtualized Grid/List/Media Feed/Detailed views, and collapsible Right Inspector Panel separating `personal_notes` from `original_context`.
- **Metadata & SSRF Protection**:
  - SSRF-protected Supabase Edge Function ([supabase/functions/fetch-metadata/index.ts](file:///c:/Users/Asad%20Tausif/Documents/Antigravity%20Projects/Ultimate%20Link%20Manager/supabase/functions/fetch-metadata/index.ts)) and client metadata resolver ([metadataService.ts](file:///c:/Users/Asad%20Tausif/Documents/Antigravity%20Projects/Ultimate%20Link%20Manager/src/services/metadata/metadataService.ts)).
- **Sync & Backups**:
  - Outbox `sync_queue`, incremental sync, and explicit conflict resolution (`keep_local`, `keep_remote`, `merge_notes`) ([syncEngine.ts](file:///c:/Users/Asad%20Tausif/Documents/Antigravity%20Projects/Ultimate%20Link%20Manager/src/features/synchronization/syncEngine.ts)).
  - Versioned `ULM_Backup_YYYY-MM-DD.ulm.json` (`schema_version: 1`) export/validate/restore (Merge & Replace), CSV export, and Netscape HTML bookmark export ([backupService.ts](file:///c:/Users/Asad%20Tausif/Documents/Antigravity%20Projects/Ultimate%20Link%20Manager/src/features/backup/backupService.ts)).
- **Documentation**: [README.md](file:///c:/Users/Asad%20Tausif/Documents/Antigravity%20Projects/Ultimate%20Link%20Manager/README.md), [DOCUMENTATION.md](file:///c:/Users/Asad%20Tausif/Documents/Antigravity%20Projects/Ultimate%20Link%20Manager/DOCUMENTATION.md), [DEVELOPMENT_PLAN.md](file:///c:/Users/Asad%20Tausif/Documents/Antigravity%20Projects/Ultimate%20Link%20Manager/DEVELOPMENT_PLAN.md), [FEATURE_STATUS.md](file:///c:/Users/Asad%20Tausif/Documents/Antigravity%20Projects/Ultimate%20Link%20Manager/FEATURE_STATUS.md).
