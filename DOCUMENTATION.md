# Ultimate Link Manager (ULM) — Complete Learning & Technical Documentation

Welcome! This guide is written so that **even if you are completely new to web development, databases, or software architecture**, you can understand every single part of how **Ultimate Link Manager (ULM)** works, why it was built this way, and what each file in the project does.

---

## Table of Contents

1. [What Is Ultimate Link Manager?](#1-what-is-ultimate-link-manager)
2. [Core Technologies Explained Simply](#2-core-technologies-explained-simply)
3. [How the Whole System Connects (Architecture)](#3-how-the-whole-system-connects-architecture)
4. [Understanding the Data Model & Database Tables](#4-understanding-the-data-model--database-tables)
5. [End-to-End Walkthroughs (How Features Actually Work)](#5-end-to-end-walkthroughs-how-features-actually-work)
6. [Complete File-by-File Codebase Guide](#6-complete-file-by-file-codebase-guide)
7. [Security & Privacy Explained](#7-security--privacy-explained)
8. [How Automated Testing Works](#8-how-automated-testing-works)
9. [Running, Connecting Supabase, and Deploying for Free](#9-running-connecting-supabase-and-deploying-for-free)
10. [Glossary of Terms](#10-glossary-of-terms)

---

## 1. What Is Ultimate Link Manager?

Normally, useful links get scattered everywhere:
- YouTube tutorials in browser bookmarks
- Reels and posts saved on Instagram or X (Twitter)
- GitHub links pasted in WhatsApp chats
- Research links buried inside PDFs or Word (`.docx`) files

**ULM** combines four tools into one app:
1. **A Universal Link Collector**: Paste single URLs, messy paragraphs of text, `.pdf`/`.docx`/`.html`/`.md`/`.csv` files, or WhatsApp chat exports. ULM automatically pulls out every link and remembers *who* sent it and *what message* surrounded it.
2. **A File-Explorer Organizer**: Organize links inside deeply nested folders (`IoT -> Drones -> Drone Programming`), plus Categories, Tags, and Collections.
3. **A Rich Media Browser**: Watch YouTube videos inside the app, view thumbnails and website metadata, and browse your saved items in Grid, List, Media Feed, or Detailed Theater views.
4. **An Offline-First Personal Knowledge Base**: Attach personal notes to any link, keep working without internet, optionally sync to the cloud across Windows and Android, and export portable backups anytime so you always own your data.

---

## 2. Core Technologies Explained Simply

Think of a web application like a restaurant:
- **Frontend (React + TypeScript + Tailwind CSS)** = The dining room, menu, and waiters that you see and interact with.
- **Local Database (IndexedDB + Dexie.js)** = A notepad right at your table—instant access, works even if the kitchen's phone line (internet) is down.
- **Cloud Backend (Supabase: PostgreSQL + Auth + Edge Functions)** = The central cloud vault that keeps your phone and desktop in sync and securely fetches webpage titles/thumbnails.

Here is what every tool in [package.json](file:///c:/Users/Asad%20Tausif/Documents/Antigravity%20Projects/Ultimate%20Link%20Manager/package.json) does:

| Tool | Plain-English Meaning | Why ULM Uses It |
|---|---|---|
| **React** (`react`, `react-dom`) | A UI library that builds screens out of reusable building blocks ("components"). | Keeps the sidebar, link cards, inspector panel, and modals modular and reactive. |
| **TypeScript** (`typescript`) | JavaScript with strict data shapes ("types"). | Prevents bugs like saving a folder ID where a number was expected. |
| **Vite** (`vite`) | A super-fast bundler and dev server. | Converts TypeScript/React into fast browser code in seconds. |
| **Tailwind CSS** (`tailwindcss`) | Utility CSS classes (like `p-4`, `rounded-lg`, `dark:bg-card`). | Styles both light and dark modes consistently without giant CSS files. |
| **Lucide React** (`lucide-react`) | Clean open-source icons (folders, stars, YouTube, trash, etc.). | Provides crisp icons across desktop and mobile. |
| **Dexie.js** (`dexie`, `dexie-react-hooks`) | A friendly wrapper around **IndexedDB** (the database built into every modern browser). | Stores up to 10,000+ links locally so the UI loads instantly and works offline. |
| **TanStack Virtual** (`@tanstack/react-virtual`) | "Virtualization" engine for lists and grids. | Instead of drawing 10,000 HTML cards at once (which would freeze the browser), it only draws the ~12 cards currently visible on your screen. |
| **TanStack Query** (`@tanstack/react-query`) | Async state manager. | Manages caching and server query lifecycles cleanly. |
| **JSZip** (`jszip`) | Reads `.zip` archives in JavaScript. | Microsoft Word `.docx` files are actually `.zip` archives containing XML files! `jszip` lets ULM open `.docx` files directly in the browser to extract clickable hyperlinks and paragraph text. |
| **PDF.js** (`pdfjs-dist`) | Mozilla's PDF engine. | Extracts both visible text URLs and hidden clickable PDF link annotations (`/URI`) in the browser. |
| **Supabase JS** (`@supabase/supabase-js`) | Official client for Supabase cloud services. | Handles user login/signup, PostgreSQL database sync, and calling Edge Functions. |
| **Vite Plugin PWA** (`vite-plugin-pwa`) | Generates a Web Manifest and Service Worker (`sw.js`). | Allows you to "Install" ULM as a standalone app on Windows and Android and load it offline. |
| **Vitest & Testing Library** | Automated testing framework + `fake-indexeddb`. | Runs unit, integration, UI, and 10,000-record performance tests automatically. |

---

## 3. How the Whole System Connects (Architecture)

ULM uses a **Local-First Architecture**. That means **the UI never waits on slow internet requests to show your links or save your notes**. It always reads/writes directly to your local IndexedDB database (`Dexie.js`), and a background Sync Engine synchronizes changes with Supabase whenever you are signed in and online.

```mermaid
flowchart TD
    User["User (Windows Desktop or Android PWA)"] --> UI["React UI (AppShell, Views, Inspector)"]
    UI -->|Reads live data via useLiveQuery| Dexie["Local IndexedDB (Dexie.js)"]
    UI -->|Writes links, folders, notes| Repo["Repository Layer (repository.ts)"]
    Repo -->|1. Saves immediately| Dexie
    Repo -->|2. Adds change ticket| Queue["Local sync_queue Table"]
    Queue -->|3. Pushes when online & signed in| Sync["Sync Engine (syncEngine.ts)"]
    Sync <-->|HTTPS + Row Level Security| Supa["Supabase PostgreSQL Cloud"]
    UI -->|Rich metadata request| Meta["Metadata Service (metadataService.ts)"]
    Meta -->|SSRF-safe fetch| Edge["Supabase Edge Function (fetch-metadata)"]
    Meta -->|Free public fallback| PublicAPI["GitHub API / YouTube oEmbed"]
```

### What happens if you don't set up Supabase?
ULM automatically runs in **Local-Only Mode** (`local-user`). Everything—adding links, importing WhatsApp chats/PDFs/DOCX, nested folders, notes, search, media viewing, and `.ulm.json` backups—works 100% locally at zero cost.

---

## 4. Understanding the Data Model & Database Tables

All data shapes are defined in TypeScript inside [src/types/domain.ts](file:///c:/Users/Asad%20Tausif/Documents/Antigravity Projects/Ultimate%20Link%20Manager/src/types/domain.ts), mirrored locally in [src/database/dexieDb.ts](file:///c:/Users/Asad%20Tausif/Documents/Antigravity Projects/Ultimate%20Link%20Manager/src/database/dexieDb.ts), and mirrored in PostgreSQL inside [supabase/migrations/001_initial_schema.sql](file:///c:/Users/Asad%20Tausif/Documents/Antigravity%20Projects/Ultimate%20Link%20Manager/supabase/migrations/001_initial_schema.sql).

### The 10 Core Tables

1. **`profiles`**: Stores your display name and avatar linked to your Supabase Auth account.
2. **`links`**: The main table. Each row is one saved link with:
   - `id`: A **UUID** (Universally Unique Identifier, e.g. `550e8400-e29b-41d4-a716-446655440000`) generated locally so offline devices never collide.
   - `original_url` vs. `normalized_url`:
     - `original_url` keeps the *exact* link you pasted.
     - `normalized_url` strips tracking junk (`?utm_source=...`, `?si=...`) and unifies equivalents (`youtu.be/abc` -> `https://www.youtube.com/watch?v=abc`) so ULM catches duplicates accurately.
   - `title`, `description`, `domain`, `favicon_url`, `thumbnail_url`
   - `platform` (`youtube`, `instagram`, `x`, `github`, `reddit`, `linkedin`, `medium`, `arxiv`, `docs`, `website`) & `media_type` (`video`, `reel`, `short`, `post`, `article`, `repository`, `paper`, `document`, `webpage`)
   - **Source Provenance** (kept read-only): `source_type`, `source_file`, `sender`, `source_timestamp`, `original_context`
   - **Personal Knowledge** (editable): `personal_notes` — stored separately so editing your notes never overwrites the original WhatsApp message!
   - **Organization & Flags**: `folder_id`, `category_id`, `import_session_id`, `is_favorite`, `is_archived`, `is_deleted` (soft delete to Trash)
   - `metadata` (`JSONB` in Postgres): Flexible object for platform IDs (`youtubeVideoId`, `instagramShortcode`, `xPostId`, `embedUrl`, `durationLabel`, etc.)
   - `created_at`, `updated_at`, `last_viewed_at`
   - `search_vector` (PostgreSQL only): Automatically updated full-text search index (`GIN`) across title, domain, description, notes, and context.
3. **`folders`**: A **self-referencing** relational table! Each folder has a `parent_id` pointing to another folder's `id` (or `null` if it's at the top root level). That is how `IoT -> Drones -> Drone Programming` works at unlimited depth without fragile JSON arrays.
4. **`categories`**: Broad classifications (e.g., *Technology*, *Research*, *Design*).
5. **`tags`** & **`link_tags`**: Tags like `#drone` or `#tutorial`. Because one link can have many tags and one tag can belong to many links, `link_tags` connects `link_id` and `tag_id` (a "many-to-many junction table").
6. **`collections`** & **`collection_links`**: Playlists/groups of links that can come from *different* folders (e.g., *Weekend Watchlist*).
7. **`import_history`**: Logs every bulk/file/WhatsApp import session (`total_detected`, `new_count`, `duplicate_count`, `invalid_count`, `source_filename`).
8. **`activity_log`**: Records creation/audit actions.

### Extra Local-Only Tables (in Dexie.js)
- **`sync_queue`**: An "outbox" list of offline edits waiting to be sent to Supabase.
- **`sync_conflicts`**: Stores any conflict where *both* your local device offline and the cloud database edited the same record differently, so you can choose what to keep.
- **`sync_meta`**: Stores the `last_synced_at` timestamp per user so ULM only downloads *new* changes instead of your whole library every time.

---

## 5. End-to-End Walkthroughs (How Features Actually Work)

### Walkthrough A: Importing a WhatsApp Chat `.txt` File
1. You open **Add Links -> WhatsApp Export** ([AddLinksPage.tsx](file:///c:/Users/Asad%20Tausif/Documents/Antigravity%20Projects/Ultimate%20Link%20Manager/src/pages/AddLinksPage.tsx)) and drop `WhatsApp Chat.txt`.
2. [whatsappParser.ts](file:///c:/Users/Asad%20Tausif/Documents/Antigravity%20Projects/Ultimate%20Link%20Manager/src/features/link-extraction/whatsappParser.ts) reads every line:
   - Recognizes iOS (`[12/04/2025, 14:32:10] Alice: ...`) and Android (`12/04/2025, 14:32 - Alice: ...`) headers, 12h/24h clocks, and multiline messages.
   - Skips system notices ("Messages are end-to-end encrypted") and chat messages with no URLs.
   - Keeps `sender`, `isoTimestamp`, `associatedMessage`, and `sourceFile`.
3. [extractionEngine.ts](file:///c:/Users/Asad%20Tausif/Documents/Antigravity%20Projects/Ultimate%20Link%20Manager/src/features/link-extraction/extractionEngine.ts) runs every candidate through [urlUtils.ts](file:///c:/Users/Asad%20Tausif/Documents/Antigravity%20Projects/Ultimate%20Link%20Manager/src/features/link-extraction/urlUtils.ts):
   - Strips trailing commas/periods/quotes (`cleanUrlToken`) while preserving Wikipedia parentheses like `(disambiguation)`.
   - Normalizes the URL (`normalizeUrl`), detects the platform (YouTube, Instagram, X, GitHub, etc.), and checks if the `normalized_url` already exists in your library or earlier in the same file.
   - Flags malformed or private/localhost URLs as `invalid` (never silently dropping them).
4. The **Import Review** screen lets you inspect counts (Total, New, Duplicates, Invalid), edit titles inline, fetch preview metadata, pick a Folder/Category/Tags, and click **Import**.
5. [repository.ts](file:///c:/Users/Asad%20Tausif/Documents/Antigravity%20Projects/Ultimate%20Link%20Manager/src/database/repository.ts) (`createLinksBatch`) writes all links + an `import_history` row into IndexedDB in one atomic transaction and queues them for cloud sync.

### Walkthrough B: Deleting a Nested Folder Safely
If you delete a folder like `Drones` in [FolderTreeSidebar.tsx](file:///c:/Users/Asad%20Tausif/Documents/Antigravity%20Projects/Ultimate%20Link%20Manager/src/components/folders/FolderTreeSidebar.tsx), ULM never silently deletes your links. Instead, [FolderDeleteModal.tsx](file:///c:/Users/Asad%20Tausif/Documents/Antigravity%20Projects/Ultimate%20Link%20Manager/src/components/folders/FolderDeleteModal.tsx) calls `deleteFolderWithStrategy` in [repository.ts](file:///c:/Users/Asad%20Tausif/Documents/Antigravity%20Projects/Ultimate%20Link%20Manager/src/database/repository.ts) with 3 options:
1. **`move_to_parent`**: Moves links and child folders up one level to the deleted folder's parent.
2. **`move_to_folder`**: Moves links and child folders to any other folder you pick (safely blocking moving into itself/descendants).
3. **`delete_all`**: Removes the folder and its subfolders, and moves all contained links to **Trash** (`is_deleted: true`) so you can still recover them later.

### Walkthrough C: Offline Edits & Sync Conflict Resolution
1. Suppose your phone is in Airplane Mode (`offline`). You edit the personal notes on a link.
2. `updateLink` saves the new notes in IndexedDB immediately and puts an `upsert` ticket in `sync_queue`.
3. Later, your phone regains internet (`online` event in [SyncContext.tsx](file:///c:/Users/Asad%20Tausif/Documents/Antigravity%20Projects/Ultimate%20Link%20Manager/src/features/synchronization/SyncContext.tsx)).
4. `runCloudSync` pushes queued items to Supabase and pulls remote updates. If the cloud copy of that same link was *also* modified on your desktop while your phone was offline, `runCloudSync` refuses to silently overwrite either version—it records a `SyncConflict` in `db.sync_conflicts` and lets you click **Keep Local**, **Keep Cloud**, or **Merge Notes** inside [SettingsPage.tsx](file:///c:/Users/Asad%20Tausif/Documents/Antigravity%20Projects/Ultimate%20Link%20Manager/src/pages/SettingsPage.tsx).

---

## 6. Complete File-by-File Codebase Guide

### Root & Configuration Files
- [index.html](file:///c:/Users/Asad%20Tausif/Documents/Antigravity%20Projects/Ultimate%20Link%20Manager/index.html) — Main HTML shell loaded by the browser, with PWA icons and mobile viewport settings.
- [package.json](file:///c:/Users/Asad%20Tausif/Documents/Antigravity%20Projects/Ultimate%20Link%20Manager/package.json) — Project dependencies and scripts (`dev`, `build`, `preview`, `test`, `lint`).
- [vite.config.ts](file:///c:/Users/Asad%20Tausif/Documents/Antigravity%20Projects/Ultimate%20Link%20Manager/vite.config.ts) — Configures React, `@/` path alias, Vitest (`jsdom` environment), and `VitePWA` (service worker + offline precache + YouTube thumbnail caching).
- [tailwind.config.js](file:///c:/Users/Asad%20Tausif/Documents/Antigravity%20Projects/Ultimate%20Link%20Manager/tailwind.config.js) & [postcss.config.js](file:///c:/Users/Asad%20Tausif/Documents/Antigravity%20Projects/Ultimate%20Link%20Manager/postcss.config.js) — Configures Tailwind CSS dark mode (`class`) and theme color variables.
- [tsconfig.json](file:///c:/Users/Asad%20Tausif/Documents/Antigravity%20Projects/Ultimate%20Link%20Manager/tsconfig.json), [tsconfig.app.json](file:///c:/Users/Asad%20Tausif/Documents/Antigravity%20Projects/Ultimate%20Link%20Manager/tsconfig.app.json), [tsconfig.node.json](file:///c:/Users/Asad%20Tausif/Documents/Antigravity%20Projects/Ultimate%20Link%20Manager/tsconfig.node.json) — Strict TypeScript compiler rules.
- [.env.example](file:///c:/Users/Asad%20Tausif/Documents/Antigravity%20Projects/Ultimate%20Link%20Manager/.env.example) — Template for optional `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, and `VITE_YOUTUBE_API_KEY`.
- [public/icons/icon-192.svg](file:///c:/Users/Asad%20Tausif/Documents/Antigravity Projects/Ultimate%20Link%20Manager/public/icons/icon-192.svg) & [public/icons/icon-512.svg](file:///c:/Users/Asad%20Tausif/Documents/Antigravity%20Projects/Ultimate%20Link%20Manager/public/icons/icon-512.svg) — App icons used when installing ULM as a PWA.

### Application Entry, Styles & Utilities (`src/`)
- [src/main.tsx](file:///c:/Users/Asad%20Tausif/Documents/Antigravity%20Projects/Ultimate%20Link%20Manager/src/main.tsx) — Mounts React into `#root` and loads global styles.
- [src/App.tsx](file:///c:/Users/Asad%20Tausif/Documents/Antigravity%20Projects/Ultimate%20Link%20Manager/src/App.tsx) — Wraps the app in `QueryClientProvider`, `ThemeProvider`, `AuthProvider`, `SyncProvider`, and renders `AppShell`.
- [src/styles/index.css](file:///c:/Users/Asad%20Tausif/Documents/Antigravity%20Projects/Ultimate%20Link%20Manager/src/styles/index.css) — Defines light/dark CSS color tokens (`--background`, `--foreground`, `--primary`, `--card`, etc.) and thin scrollbars.
- [src/app/ThemeContext.tsx](file:///c:/Users/Asad%20Tausif/Documents/Antigravity%20Projects/Ultimate%20Link%20Manager/src/app/ThemeContext.tsx) — Manages `light`, `dark`, and `system` theme preference safely in `localStorage`.
- [src/types/domain.ts](file:///c:/Users/Asad%20Tausif/Documents/Antigravity%20Projects/Ultimate%20Link%20Manager/src/types/domain.ts) — Central TypeScript interfaces for every record type (`LinkRecord`, `FolderRecord`, `UlmBackupPayload`, etc.).
- [src/utils/cn.ts](file:///c:/Users/Asad%20Tausif/Documents/Antigravity%20Projects/Ultimate%20Link%20Manager/src/utils/cn.ts), [src/utils/date.ts](file:///c:/Users/Asad%20Tausif/Documents/Antigravity%20Projects/Ultimate%20Link%20Manager/src/utils/date.ts), [src/utils/id.ts](file:///c:/Users/Asad%20Tausif/Documents/Antigravity%20Projects/Ultimate%20Link%20Manager/src/utils/id.ts) — Tailwind class merging (`cn`), relative/formatted dates, and RFC-4122 UUID generation (`generateUuid`).

### Database & Services (`src/database/`, `src/services/`)
- [src/database/dexieDb.ts](file:///c:/Users/Asad%20Tausif/Documents/Antigravity%20Projects/Ultimate%20Link%20Manager/src/database/dexieDb.ts) — Initializes IndexedDB (`UlmDatabase`) with indexed tables.
- [src/database/repository.ts](file:///c:/Users/Asad%20Tausif/Documents/Antigravity%20Projects/Ultimate%20Link%20Manager/src/database/repository.ts) — All create/update/delete/bulk/undo/folder-move operations, wrapping writes in Dexie transactions and enqueueing sync items.
- [src/services/supabase/client.ts](file:///c:/Users/Asad%20Tausif/Documents/Antigravity%20Projects/Ultimate%20Link%20Manager/src/services/supabase/client.ts) — Safely creates the Supabase client only when valid `.env` credentials exist (`isSupabaseConfigured`).
- [src/services/metadata/metadataService.ts](file:///c:/Users/Asad%20Tausif/Documents/Antigravity%20Projects/Ultimate%20Link%20Manager/src/services/metadata/metadataService.ts) — Fetches title, description, thumbnail, author, and duration via: (1) Supabase `fetch-metadata` Edge Function, (2) GitHub REST API / YouTube Data API v3 (optional) / `noembed.com`, or (3) clean fallback metadata.

### Feature Engines (`src/features/`)
- [src/features/authentication/AuthContext.tsx](file:///c:/Users/Asad%20Tausif/Documents/Antigravity%20Projects/Ultimate%20Link%20Manager/src/features/authentication/AuthContext.tsx) — Email/password Sign In, Sign Up, Sign Out, and automatic migration of local guest records (`local-user`) when signing into a cloud account.
- [src/features/link-extraction/urlUtils.ts](file:///c:/Users/Asad%20Tausif/Documents/Antigravity%20Projects/Ultimate%20Link%20Manager/src/features/link-extraction/urlUtils.ts) — URL detection regex, punctuation cleaner, normalizer, platform ID extractors (YouTube, Instagram, X, GitHub), and private-host blocker.
- [src/features/link-extraction/whatsappParser.ts](file:///c:/Users/Asad%20Tausif/Documents/Antigravity%20Projects/Ultimate%20Link%20Manager/src/features/link-extraction/whatsappParser.ts) — Parses multi-format WhatsApp `.txt` exports.
- [src/features/link-extraction/documentParsers.ts](file:///c:/Users/Asad%20Tausif/Documents/Antigravity%20Projects/Ultimate%20Link%20Manager/src/features/link-extraction/documentParsers.ts) — Parses TXT, Markdown, CSV, HTML, DOCX (`JSZip`), and PDF (`pdfjs-dist`).
- [src/features/link-extraction/extractionEngine.ts](file:///c:/Users/Asad%20Tausif/Documents/Antigravity%20Projects/Ultimate%20Link%20Manager/src/features/link-extraction/extractionEngine.ts) — Unified pipeline producing `ExtractionReport` with duplicate and invalid candidate tracking.
- [src/features/folder-management/folderUtils.ts](file:///c:/Users/Asad%20Tausif/Documents/Antigravity%20Projects/Ultimate%20Link%20Manager/src/features/folder-management/folderUtils.ts) — Builds the recursive tree (`buildFolderTree`), computes breadcrumbs (`getFolderBreadcrumbs`), and guards against circular folder moves (`isDescendantOrSelf`).
- [src/features/link-management/linkQuery.ts](file:///c:/Users/Asad%20Tausif/Documents/Antigravity%20Projects/Ultimate%20Link%20Manager/src/features/link-management/linkQuery.ts) — Fast in-memory filtering across scopes, platforms, media types, folders (with subfolder inclusion), categories, tags, collections, dates, and search queries + 7 sort modes.
- [src/features/synchronization/syncEngine.ts](file:///c:/Users/Asad%20Tausif/Documents/Antigravity%20Projects/Ultimate%20Link%20Manager/src/features/synchronization/syncEngine.ts) & [SyncContext.tsx](file:///c:/Users/Asad%20Tausif/Documents/Antigravity%20Projects/Ultimate%20Link%20Manager/src/features/synchronization/SyncContext.tsx) — Dependency-ordered queue push, incremental pull, online/offline listeners, and conflict resolution.
- [src/features/backup/backupService.ts](file:///c:/Users/Asad%20Tausif/Documents/Antigravity%20Projects/Ultimate%20Link%20Manager/src/features/backup/backupService.ts) — Exports/validates/restores `ULM_Backup_YYYY-MM-DD.ulm.json` (`schema_version: 1`), plus CSV and Netscape HTML bookmark exports.

### UI Components & Pages (`src/components/`, `src/pages/`)
- [src/components/layout/AppShell.tsx](file:///c:/Users/Asad%20Tausif/Documents/Antigravity%20Projects/Ultimate%20Link%20Manager/src/components/layout/AppShell.tsx) — Master layout: sidebar navigation, breadcrumbs, search bar (`/` shortcut), filter bar, view switcher, mobile bottom bar, and toast notifications.
- [src/components/common/PlatformBadge.tsx](file:///c:/Users/Asad%20Tausif/Documents/Antigravity%20Projects/Ultimate%20Link%20Manager/src/components/common/PlatformBadge.tsx) — Platform icon badges and live `SyncStatusBadge`.
- [src/components/media/RichPreviewCard.tsx](file:///c:/Users/Asad%20Tausif/Documents/Antigravity%20Projects/Ultimate%20Link%20Manager/src/components/media/RichPreviewCard.tsx) — Renders thumbnails, YouTube `youtube-nocookie.com` embedded player, Instagram embed + login-wall fallback, and website/GitHub cards.
- [src/components/folders/FolderTreeSidebar.tsx](file:///c:/Users/Asad%20Tausif/Documents/Antigravity%20Projects/Ultimate%20Link%20Manager/src/components/folders/FolderTreeSidebar.tsx) & [FolderDeleteModal.tsx](file:///c:/Users/Asad%20Tausif/Documents/Antigravity%20Projects/Ultimate%20Link%20Manager/src/components/folders/FolderDeleteModal.tsx) — Recursive explorer tree with drag-and-drop, inline create/rename, and 3-option safe delete dialog.
- [src/components/links/LinkCollectionViews.tsx](file:///c:/Users/Asad%20Tausif/Documents/Antigravity%20Projects/Ultimate%20Link%20Manager/src/components/links/LinkCollectionViews.tsx) — Virtualized **Grid**, **List**, **Media Feed**, and **Detailed Preview** (`←`/`→` keyboard navigation) + multi-select Bulk Action Bar & Undo.
- [src/components/links/RightInspectorPanel.tsx](file:///c:/Users/Asad%20Tausif/Documents/Antigravity%20Projects/Ultimate%20Link%20Manager/src/components/links/RightInspectorPanel.tsx) — Collapsible detail drawer for previewing, editing title/notes, managing folder/category/tags/collections, viewing preserved source context, copying URL/details, and refreshing metadata.
- [src/pages/DashboardPage.tsx](file:///c:/Users/Asad%20Tausif/Documents/Antigravity%20Projects/Ultimate%20Link%20Manager/src/pages/DashboardPage.tsx) — Quick actions, counts, platform distribution bars, sync health, recently added/viewed, and recent imports.
- [src/pages/AddLinksPage.tsx](file:///c:/Users/Asad%20Tausif/Documents/Antigravity%20Projects/Ultimate%20Link%20Manager/src/pages/AddLinksPage.tsx) — Unified 4-tab link ingestion + Import Review stage.
- [src/pages/LibraryManagerPages.tsx](file:///c:/Users/Asad%20Tausif/Documents/Antigravity%20Projects/Ultimate%20Link%20Manager/src/pages/LibraryManagerPages.tsx) — `CollectionsPage`, `CategoriesPage`, and `ImportHistoryPage`.
- [src/pages/SettingsPage.tsx](file:///c:/Users/Asad%20Tausif/Documents/Antigravity%20Projects/Ultimate%20Link%20Manager/src/pages/SettingsPage.tsx) — Theme switcher, Supabase login/signup, conflict resolution UI, Backup/Restore wizard, CSV/HTML exports, and free-tier limits.

### Cloud Backend (`supabase/`)
- [supabase/migrations/001_initial_schema.sql](file:///c:/Users/Asad%20Tausif/Documents/Antigravity%20Projects/Ultimate%20Link%20Manager/supabase/migrations/001_initial_schema.sql) — Full PostgreSQL schema, indexes, triggers, and RLS policies.
- [supabase/functions/fetch-metadata/index.ts](file:///c:/Users/Asad%20Tausif/Documents/Antigravity%20Projects/Ultimate%20Link%20Manager/supabase/functions/fetch-metadata/index.ts) — Deno Edge Function that fetches external HTML safely to extract Open Graph and Twitter Card metadata.

---

## 7. Security & Privacy Explained

1. **Row Level Security (RLS)**:
   Every Supabase table runs `alter table ... enable row level security` with policies enforcing `auth.uid() = user_id`. Even if someone knows your Supabase URL and public `anon` key, PostgreSQL itself refuses to return or modify another user's rows.
2. **Never Expose Secret Keys**:
   Only the public `VITE_SUPABASE_ANON_KEY` goes in the frontend `.env`. The privileged `service_role` key is never used in frontend code.
3. **SSRF Protection (Server-Side Request Forgery Guard)**:
   If a server blindly fetches any URL a user submits, an attacker could submit `http://127.0.0.1:5432` or `http://169.254.169.254/latest/meta-data` to probe internal cloud servers. Both `urlUtils.ts` and the Edge Function `fetch-metadata/index.ts` block:
   - Non-`http`/`https` schemes (`javascript:`, `file:`, `ftp:`)
   - `localhost`, `.local`, `.internal`, `0.0.0.0`, `::1`
   - Private IPv4 ranges (`10.x`, `127.x`, `169.254.x`, `172.16–31.x`, `192.168.x`, `100.64–127.x`) and IPv6 private/link-local addresses (`fc00::/7`, `fe80::/10`)
   - Unsafe HTTP redirects (validates every redirect target up to 5 hops) and enforces a 2 MB download cap and 8-second timeout.
4. **WhatsApp Privacy**:
   WhatsApp exports are parsed 100% locally in your browser (`whatsappParser.ts`) and are never sent to third-party AI APIs.

---

## 8. How Automated Testing Works

Automated tests live in `tests/` and run with `npm test` (Vitest + `fake-indexeddb` + Testing Library):
- [tests/setup.ts](file:///c:/Users/Asad%20Tausif/Documents/Antigravity%20Projects/Ultimate%20Link%20Manager/tests/setup.ts) — Resets IndexedDB before every test and shims browser APIs (`matchMedia`, `ResizeObserver`) for Node/jsdom.
- [tests/unit/urlAndExtraction.test.ts](file:///c:/Users/Asad%20Tausif/Documents/Antigravity%20Projects/Ultimate%20Link%20Manager/tests/unit/urlAndExtraction.test.ts) — Verifies URL extraction from messy text, punctuation cleanup, normalization, SSRF blocking, and duplicate/invalid reporting.
- [tests/unit/documentAndWhatsappParsers.test.ts](file:///c:/Users/Asad%20Tausif/Documents/Antigravity%20Projects/Ultimate%20Link%20Manager/tests/unit/documentAndWhatsappParsers.test.ts) — Verifies WhatsApp iOS/Android exports, HTML, Markdown, CSV, real generated `.docx` ZIP archives, and real generated PDF binaries with clickable `/URI` annotations.
- [tests/integration/libraryAndFolders.test.ts](file:///c:/Users/Asad%20Tausif/Documents/Antigravity%20Projects/Ultimate%20Link%20Manager/tests/integration/libraryAndFolders.test.ts) — Verifies nested folders, circular move prevention, all 3 folder deletion options, notes vs. original context, bulk undo, ULM JSON/CSV/HTML backup & restore, offline sync conflict resolution, SQL RLS policies, and a **10,000-link batch insert & search benchmark**.
- [tests/integration/appUi.test.tsx](file:///c:/Users/Asad%20Tausif/Documents/Antigravity%20Projects/Ultimate%20Link%20Manager/tests/integration/appUi.test.tsx) — Renders the real `<App />`, adds a single URL and bulk text URLs through the UI, and asserts database persistence.

---

## 9. Running, Connecting Supabase, and Deploying for Free

### Running Locally on Windows
```powershell
npm install
npm run dev
```
Open the local URL printed by Vite (typically `http://localhost:5173`).

### Checking Code Quality & Tests
```powershell
npm run lint    # TypeScript typecheck
npm test        # Run all 18 unit & integration tests
npm run build   # Build production bundle + PWA service worker into dist/
```

### Connecting Free Cloud Sync (Optional)
1. Sign up at [https://supabase.com](https://supabase.com) and create a free project.
2. Go to **SQL Editor**, paste the contents of [001_initial_schema.sql](file:///c:/Users/Asad%20Tausif/Documents/Antigravity%20Projects/Ultimate%20Link%20Manager/supabase/migrations/001_initial_schema.sql), and click **Run**.
3. Copy `.env.example` to `.env` and fill in `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` from **Project Settings -> API**.
4. *(Optional)* Deploy [fetch-metadata](file:///c:/Users/Asad%20Tausif/Documents/Antigravity%20Projects/Ultimate%20Link%20Manager/supabase/functions/fetch-metadata/index.ts) via `supabase functions deploy fetch-metadata` for server-side Open Graph website previews.

### Deploying for Free (Desktop + Android Install)
Deploy the `dist/` folder built by `npm run build` to **Cloudflare Pages**, **Vercel**, or **Netlify** for $0/month. Once live over HTTPS:
- **Windows (Edge/Chrome)**: Click the **Install** icon in the address bar.
- **Android (Chrome)**: Tap the menu (`⋮`) -> **Install app / Add to Home screen**.

---

## 10. Glossary of Terms

- **API (Application Programming Interface)**: A structured way two programs talk to each other (e.g., ULM asking GitHub's API for a repository's description).
- **CORS (Cross-Origin Resource Sharing)**: A browser security rule that stops websites from reading raw HTML directly from other websites—which is why ULM uses a Supabase Edge Function to fetch website previews safely.
- **DOM (Document Object Model)**: The tree of HTML elements (`<div>`, `<a>`, `<button>`) inside your browser tab.
- **Edge Function**: A small server script running in the cloud on demand (here, `fetch-metadata`) without needing to rent or manage a 24/7 server.
- **IndexedDB**: A real NoSQL/indexed database built right inside Chrome, Edge, Firefox, and Safari.
- **JSONB**: PostgreSQL's fast binary JSON column format for flexible metadata.
- **Normalization**: Turning slightly different versions of the same link (`youtu.be/xyz?si=1` and `youtube.com/watch?v=xyz`) into one standard form to catch duplicates.
- **PWA (Progressive Web App)**: A website with a manifest and service worker so it installs like a native Windows/Android app and works offline.
- **RLS (Row Level Security)**: A PostgreSQL feature that enforces per-user permissions inside the database itself.
- **SSRF (Server-Side Request Forgery)**: An attack where a server is tricked into fetching internal private URLs (`localhost`, `169.254.169.254`, etc.).
- **UUID (Universally Unique Identifier)**: A 128-bit random ID (like `9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d`) that lets offline devices generate unique IDs without asking a central server first.
- **Virtualization**: A UI technique that only renders the rows currently visible on screen, keeping 10,000-item lists smooth and fast.
