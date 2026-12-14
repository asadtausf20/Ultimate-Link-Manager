# Ultimate Link Manager (ULM) — Development Plan

## 1. Architecture Overview

ULM is built as an **offline-first, local-first Progressive Web Application (PWA)** with a reusable **Supabase (PostgreSQL + Auth + RLS + Edge Functions)** cloud sync backend.

### Core Architectural Layers
1. **Presentation Layer (`src/components/`, `src/pages/`)**
   - React 19 + TypeScript + Tailwind CSS + Lucide Icons.
   - Desktop-first 3-pane workspace (Left Sidebar with Folder Tree, Main Virtualized Workspace, Collapsible Right Inspector) + Mobile bottom navigation & drawer.
   - View modes: Grid View, List View, Media Feed View, Detailed Preview View.
2. **Local Database & Offline Layer (`src/database/`)**
   - **Dexie.js (IndexedDB)** serves as the immediate source of truth for the UI (`useLiveQuery`).
   - Stores `links`, `folders`, `categories`, `tags`, `link_tags`, `collections`, `collection_links`, `import_history`, `activity_log`, `sync_queue`, and `sync_conflicts`.
   - Zero-cost local mode works out of the box without any cloud account.
3. **Domain & Extraction Engine (`src/features/`)**
   - `link-extraction/`: Pure TypeScript pipeline independent of React (`identifyFormat` -> `extractContent` -> `detectUrls` -> `cleanPunctuation` -> `normalizeUrl` -> `validateUrl` -> `detectDuplicates` -> `extractContext` -> `enrichMetadata`).
   - Parsers for Single URL, Bulk Text, TXT, Markdown, CSV, HTML (`DOMParser`), DOCX (`jszip` XML + rels extraction), PDF (`pdfjs-dist` text + link annotations), and WhatsApp Chat Exports (multi-format dates, multiline messages, sender/timestamp preservation).
   - `media-preview/`: Platform detectors and embed/preview resolvers for YouTube (official embed + oEmbed + thumbnail), Instagram (oEmbed/embed + graceful auth fallback), X/Twitter (oEmbed/card + fallback), GitHub, and general Open Graph websites.
   - `folder-management/`: Self-referencing `parent_id` relational tree, cycle prevention, recursive item counts, drag-and-drop moves, and 3-option safe delete.
   - `synchronization/`: Outbox `sync_queue` + incremental timestamp pull + explicit conflict detection & resolution UI.
   - `backup/`: Versioned `ULM_Backup_YYYY-MM-DD.ulm.json` export/import (Merge & Replace), CSV export, and Netscape HTML bookmark export.
4. **Cloud Backend (`supabase/`)**
   - PostgreSQL schema with UUID primary keys, foreign keys, `parent_id` folder hierarchy, GIN full-text search index, and strict Row Level Security (`auth.uid() = user_id`).
   - Supabase Edge Function (`fetch-metadata`) with strict SSRF protection (blocks localhost, private CIDRs, cloud metadata endpoints, unsafe schemes, and validates redirects).

---

## 2. Stage-by-Stage Implementation Plan

- **Stage 1: Project Foundation** — Vite + React + TS + Tailwind CSS + PWA setup, `.env.example`, Supabase SQL migrations & RLS, Dexie database schema, Auth context, Application Shell, `DEVELOPMENT_PLAN.md` & `FEATURE_STATUS.md`.
- **Stage 2: Core Link Management** — Single URL add, Bulk text add, URL normalizer/validator, Link CRUD, Notes (separate from source context), Favorites, Archive, Trash/Restore, Search & Sort, Virtualized rendering.
- **Stage 3: Import Engine** — Parsers for TXT, MD, CSV, HTML, DOCX, PDF, WhatsApp chat exports; multi-file upload; duplicate detection; Import Review UI; Import History logging.
- **Stage 4: Folders & Organization** — Nested folder explorer tree, DnD move, Breadcrumbs, Safe 3-option folder deletion, Categories, Tags, Collections, Bulk operations + Undo.
- **Stage 5: Preview & Media Experience** — SSRF-safe Edge Function + client-safe metadata resolvers, YouTube embedded player, Instagram & X previews with graceful fallbacks, Media Feed View, Detailed Preview View with next/prev & inline organization.
- **Stage 6: Offline & Synchronization** — Offline mutation queue, incremental Supabase sync engine, conflict resolution modal, live sync status indicator.
- **Stage 7: Backup & Restore** — Versioned `.ulm.json` export, validation & preview restore wizard (Merge / Replace), CSV & HTML bookmark exports.
- **Stage 8: Testing & Finalization** — Unit & integration tests (extraction, WhatsApp, DOCX, PDF, folders, backup/restore, sync, 10,000-link performance benchmark), responsive verification, README & deployment docs.
