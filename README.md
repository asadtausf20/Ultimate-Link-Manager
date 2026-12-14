# Ultimate Link Manager (ULM)

**Ultimate Link Manager (ULM)** is a local-first, offline-capable Progressive Web Application (PWA) for collecting, extracting, organizing, previewing, annotating, and syncing links from any source across Windows desktop and Android mobile devices.

---

## Key Capabilities

1. **Universal Link Input & Unified Extraction Pipeline**
   - **Single URL**: Live structure validation, URL normalization, duplicate detection, metadata fetch, and preview.
   - **Bulk Text**: Paste messy text, space/comma/newline-separated URLs, or copied chat blocks without manual cleanup.
   - **Multi-File Document Import**: Extracts both plain-text URLs and embedded hyperlinks with surrounding context from `.txt`, `.docx` (XML + `.rels`), `.pdf` (text + PDF `/URI` link annotations), `.html` (including browser bookmark exports), `.md`, and `.csv`.
   - **WhatsApp Chat Export**: Parses Android and iOS `.txt` chat logs across multiple date/time formats, preserving `sender`, `timestamp`, multiline `associatedMessage`, and `sourceFile` while ignoring messages without links.
   - **Import Review**: Displays detected counts (Total, New, Duplicates, Invalid, With Preview, No Preview), inline title editing, duplicate deselection, batch metadata enrichment, folder/category/tag assignment, and Import History tracking.

2. **Rich Link Previews & In-App Media Browsing**
   - **YouTube**: Thumbnail, channel attribution, duration (with optional free YouTube Data API key), and official embedded playback (`youtube-nocookie.com`) for standard videos, Shorts, and playlists.
   - **Instagram & X (Twitter)**: Platform identity, official embed/card support where permitted, and graceful fallbacks with external open links when login walls apply.
   - **GitHub & General Websites**: GitHub repository API metadata + Open Graph / Twitter Card extraction via SSRF-protected Edge Function.
   - **4 View Modes**: Virtualized **Grid**, **List**, **Media Feed** (social-style scrollable stream with inline organization), and **Detailed Preview** (theater mode with `←`/`→` keyboard navigation).

3. **Deeply Nested File-Explorer Folders & Taxonomies**
   - Relational self-referencing `folders` (`parent_id`), unlimited practical nesting depth, breadcrumbs, recursive item counts, drag-and-drop folder/link moves, circular move prevention, and **3-option safe folder deletion** (move to parent, move to another folder, or move links to Trash).
   - Independent **Categories**, **Tags**, and **Collections**.
   - **Bulk Operations** with **Undo** support.
   - **Personal Knowledge**: Editable `personal_notes` stored strictly separate from preserved `original_context`.

4. **Offline-First Architecture & Cloud Sync**
   - **Dexie.js (IndexedDB)** serves as the immediate local source of truth. Works 100% offline and in **Zero-Cost Local-Only Mode** with no cloud credentials required.
   - **Supabase Sync Engine**: Outbox `sync_queue`, incremental timestamp pull, live sync status (`local-only`, `synced`, `pending`, `syncing`, `offline`, `error`), and explicit conflict resolution (`Keep Local`, `Keep Cloud`, `Merge Notes`).

5. **Full Data Ownership (Backup & Restore)**
   - Versioned `ULM_Backup_YYYY-MM-DD.ulm.json` (`schema_version: 1`) preserving UUIDs, nested folders, notes, metadata, timestamps, and source context.
   - Restore wizard with JSON validation, record counts, duplicate & relationship checks, and **Merge** or **Replace** modes.
   - **CSV** and standard **Netscape HTML Bookmarks** export.

---

## Technology Stack & Libraries

| Layer | Technology | Purpose |
|---|---|---|
| Frontend | React 19, TypeScript, Vite | Component UI and strict typing |
| Styling & Icons | Tailwind CSS, Lucide React | Light/dark responsive UI |
| Virtualization & State | `@tanstack/react-virtual`, `@tanstack/react-query` | Smooth rendering for 10,000+ links |
| Local DB & Offline | Dexie.js (`dexie`, `dexie-react-hooks`) | IndexedDB persistence and reactive queries |
| PWA | `vite-plugin-pwa` (Workbox) | Installable desktop/Android app & offline shell |
| Document Parsing | `jszip`, `pdfjs-dist`, native `DOMParser` | Client-side DOCX, PDF, and HTML extraction |
| Cloud Backend | Supabase (PostgreSQL, Auth, RLS, Edge Functions) | Optional multi-device sync & SSRF-safe OG fetcher |
| Testing | Vitest, Testing Library, `fake-indexeddb`, jsdom | Unit, integration, and 10k-link benchmarks |

---

## Local Development Setup

### Prerequisites
- Node.js 20+ and npm 10+

### Steps
1. Install dependencies:
   ```bash
   npm install
   ```
2. Copy `.env.example` to `.env` (optional — ULM runs in Local-Only Mode even without `.env`):
   ```bash
   cp .env.example .env
   ```
3. Start the development server:
   ```bash
   npm run dev
   ```
4. Run typecheck, tests, and production build:
   ```bash
   npm run lint
   npm test
   npm run build
   ```

---

## Supabase Cloud Sync Setup (Free Tier)

1. Create a free project at [https://supabase.com](https://supabase.com).
2. Open the **SQL Editor** in your Supabase dashboard and execute [`supabase/migrations/001_initial_schema.sql`](supabase/migrations/001_initial_schema.sql).
   - This creates all 10 relational tables, indexes, GIN full-text search vector, triggers, and strict Row Level Security (`auth.uid() = user_id`) policies.
3. In **Project Settings -> API**, copy your **Project URL** and **anon public key** into `.env`:
   ```env
   VITE_SUPABASE_URL=https://your-project-id.supabase.co
   VITE_SUPABASE_ANON_KEY=your-public-anon-key
   ```
   > **Security:** Never place the `service_role` key in frontend `.env` files.
4. *(Optional)* Deploy the SSRF-protected metadata Edge Function so general websites return full Open Graph titles, descriptions, and thumbnails:
   ```bash
   supabase functions deploy fetch-metadata
   ```

---

## Free Deployment Instructions

Because ULM is a static PWA + optional Supabase backend, it can be hosted for **$0/month**:

- **Cloudflare Pages** (Recommended — unlimited free bandwidth for static assets):
  - Build command: `npm run build`
  - Output directory: `dist`
  - Add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in Environment Variables.
- **Vercel / Netlify** (Free Hobby/Starter tiers):
  - Same build command `npm run build` and output directory `dist`.

### Installing as an App (PWA)
- **Windows (Chrome / Edge)**: Open the deployed URL -> click the **Install app** icon in the address bar.
- **Android (Chrome)**: Open the deployed URL -> tap menu -> **Install app / Add to Home screen**.

---

## Known Platform & Free-Tier Limitations

1. **Instagram & X (Twitter) Previews**: Neither platform permits unauthenticated server scraping of private/login-walled posts. ULM uses official embed URLs where supported and provides a clean fallback preview + "Open in Instagram / X" button.
2. **YouTube Playback**: Standard videos, Shorts, and playlists play via `youtube-nocookie.com` embeds unless the video owner disabled external embedding. Video duration requires either a free `VITE_YOUTUBE_API_KEY` (YouTube Data API v3) or future backend enrichment.
3. **CORS on General Websites**: Browsers block direct cross-origin HTML fetches. Deploying the included `supabase/functions/fetch-metadata` Edge Function unlocks full Open Graph metadata extraction with SSRF protection (blocking localhost, private IPs, and cloud metadata endpoints).
4. **Supabase Free Tier Limits**:
   - 500 MB PostgreSQL storage, 5 GB monthly egress, 50,000 MAU, 500,000 Edge Function invocations/month.
   - Free projects auto-pause after 7 days of inactivity (unpause takes ~1–2 minutes; local IndexedDB continues working seamlessly in the meantime).
5. **Browser IndexedDB Quota**: Browsers typically grant up to 60%+ of free disk space to an origin, though clearing browser site data will wipe local storage—always use the built-in `.ulm.json` backup export periodically.

---

## Future Roadmap

- **Native Android App (Expo / React Native)**: Share-sheet intent receiver ("Share to ULM" directly from YouTube/Instagram/X) talking to the same Supabase schema.
- **Windows Desktop App (Tauri)**: Global hotkey quick-capture and local filesystem backup auto-sync.
- **Optional Local AI Tagging**: Opt-in WebGPU / local Ollama auto-categorization (disabled by default to preserve zero-cost and privacy constraints).
