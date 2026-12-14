import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Archive,
  ChevronRight,
  Clock,
  Eye,
  FolderKanban,
  FolderTree,
  History,
  Home,
  Inbox,
  Layers,
  LayoutDashboard,
  LayoutGrid,
  Link2,
  List,
  Menu,
  Moon,
  PanelRightClose,
  PanelRightOpen,
  PlaySquare,
  Plus,
  Search,
  Settings,
  SlidersHorizontal,
  Sparkles,
  Star,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import { db } from '@/database/dexieDb';
import { createFolder } from '@/database/repository';
import { useAuth } from '@/features/authentication/AuthContext';
import { useTheme } from '@/app/ThemeContext';
import { useSync } from '@/features/synchronization/SyncContext';
import {
  buildFolderTree,
  getFolderBreadcrumbs,
} from '@/features/folder-management/folderUtils';
import {
  buildQueryLookupMaps,
  DEFAULT_FILTER_STATE,
  filterAndSortLinks,
} from '@/features/link-management/linkQuery';
import type {
  CategoryRecord,
  CollectionLinkRecord,
  CollectionRecord,
  FolderRecord,
  ImportHistoryRecord,
  LinkFilterState,
  LinkRecord,
  LinkTagRecord,
  MediaType,
  PlatformType,
  SortOption,
  SourceType,
  TagRecord,
  ViewMode,
} from '@/types/domain';
import { FolderTreeSidebar } from '@/components/folders/FolderTreeSidebar';
import { LinkCollectionViews } from '@/components/links/LinkCollectionViews';
import { RightInspectorPanel } from '@/components/links/RightInspectorPanel';
import { SyncStatusBadge } from '@/components/common/PlatformBadge';
import { DashboardPage } from '@/pages/DashboardPage';
import { AddLinksPage, type AddLinksTab } from '@/pages/AddLinksPage';
import {
  CategoriesPage,
  CollectionsPage,
  ImportHistoryPage,
} from '@/pages/LibraryManagerPages';
import { SettingsPage } from '@/pages/SettingsPage';
import { cn } from '@/utils/cn';

type ActiveSection =
  | 'dashboard'
  | 'links'
  | 'add'
  | 'collections'
  | 'categories'
  | 'imports'
  | 'settings';

export const AppShell: React.FC = () => {
  const { activeUserId } = useAuth();
  const { resolvedTheme, toggleTheme } = useTheme();
  const sync = useSync();

  const [section, setSection] = useState<ActiveSection>('dashboard');
  const [addTab, setAddTab] = useState<AddLinksTab>('single');
  const [viewMode, setViewMode] = useState<ViewMode>('board');
  const [filter, setFilter] = useState<LinkFilterState>(DEFAULT_FILTER_STATE);
  const [includeSubfolders, setIncludeSubfolders] = useState(true);
  const [showFiltersBar, setShowFiltersBar] = useState(false);

  const [selectedLinkId, setSelectedLinkId] = useState<string | null>(null);
  const [rightPanelOpen, setRightPanelOpen] = useState(true);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const notify = (msg: string) => {
    setToast(msg);
  };

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3200);
    return () => clearTimeout(t);
  }, [toast]);

  // Keyboard shortcut: '/' focuses search
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (
        e.key === '/' &&
        !(document.activeElement instanceof HTMLInputElement) &&
        !(document.activeElement instanceof HTMLTextAreaElement)
      ) {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Reactive Dexie queries
  const links = useLiveQuery(
    () => db.links.where('user_id').equals(activeUserId).toArray(),
    [activeUserId],
    [] as LinkRecord[]
  );
  const folders = useLiveQuery(
    () => db.folders.where('user_id').equals(activeUserId).toArray(),
    [activeUserId],
    [] as FolderRecord[]
  );
  const categories = useLiveQuery(
    () => db.categories.where('user_id').equals(activeUserId).toArray(),
    [activeUserId],
    [] as CategoryRecord[]
  );
  const tags = useLiveQuery(
    () => db.tags.where('user_id').equals(activeUserId).toArray(),
    [activeUserId],
    [] as TagRecord[]
  );
  const linkTags = useLiveQuery(
    () => db.link_tags.where('user_id').equals(activeUserId).toArray(),
    [activeUserId],
    [] as LinkTagRecord[]
  );
  const collections = useLiveQuery(
    () => db.collections.where('user_id').equals(activeUserId).toArray(),
    [activeUserId],
    [] as CollectionRecord[]
  );
  const collectionLinks = useLiveQuery(
    () => db.collection_links.where('user_id').equals(activeUserId).toArray(),
    [activeUserId],
    [] as CollectionLinkRecord[]
  );
  const importHistory = useLiveQuery(
    () =>
      db.import_history
        .where('user_id')
        .equals(activeUserId)
        .reverse()
        .sortBy('created_at'),
    [activeUserId],
    [] as ImportHistoryRecord[]
  );

  const lookupMaps = useMemo(
    () =>
      buildQueryLookupMaps(
        folders,
        categories,
        tags,
        linkTags,
        collectionLinks
      ),
    [folders, categories, tags, linkTags, collectionLinks]
  );

  const folderTree = useMemo(
    () => buildFolderTree(folders, links),
    [folders, links]
  );

  const filteredLinks = useMemo(
    () => filterAndSortLinks(links, filter, lookupMaps, includeSubfolders),
    [links, filter, lookupMaps, includeSubfolders]
  );

  const selectedLink = useMemo(
    () => links.find((l) => l.id === selectedLinkId) ?? null,
    [links, selectedLinkId]
  );

  const selectedLinkCollectionIds = useMemo(() => {
    const set = new Set<string>();
    if (!selectedLinkId) return set;
    for (const cl of collectionLinks) {
      if (cl.link_id === selectedLinkId) set.add(cl.collection_id);
    }
    return set;
  }, [collectionLinks, selectedLinkId]);

  const folderBreadcrumbs = useMemo(() => {
    if (filter.folderId === 'all' || filter.folderId === 'unfiled') return [];
    return getFolderBreadcrumbs(folders, filter.folderId);
  }, [folders, filter.folderId]);

  const openScope = (
    scope: LinkFilterState['scope'],
    extra: Partial<LinkFilterState> = {}
  ) => {
    setFilter({
      ...DEFAULT_FILTER_STATE,
      sort:
        scope === 'sort_inbox' || scope === 'folder' || viewMode === 'board'
          ? 'custom'
          : DEFAULT_FILTER_STATE.sort,
      scope,
      ...extra,
    });
    setSection('links');
    setMobileNavOpen(false);
  };

  const pageTitle = useMemo(() => {
    if (section === 'dashboard') return 'Dashboard';
    if (section === 'add') return 'Add Links';
    if (section === 'collections') return 'Collections';
    if (section === 'categories') return 'Categories';
    if (section === 'imports') return 'Import History';
    if (section === 'settings') return 'Settings & Backup';
    switch (filter.scope) {
      case 'sort_inbox':
        return 'Sort Inbox (Unfiled)';
      case 'favorites':
        return 'Favorites';
      case 'recent_added':
        return 'Recently Added';
      case 'recent_viewed':
        return 'Recently Viewed';
      case 'archived':
        return 'Archived';
      case 'trash':
        return 'Trash';
      case 'folder':
        return (
          folderBreadcrumbs[folderBreadcrumbs.length - 1]?.name ??
          (filter.folderId === 'unfiled' ? 'Unfiled Links' : 'Folder')
        );
      case 'collection':
        return (
          collections.find((c) => c.id === filter.collectionId)?.name ??
          'Collection'
        );
      case 'category':
        return (
          categories.find((c) => c.id === filter.categoryId)?.name ?? 'Category'
        );
      default:
        return 'All Links';
    }
  }, [section, filter, folderBreadcrumbs, collections, categories]);

  const handleQuickCreateFolder = async () => {
    const name = window.prompt('Enter new folder name:');
    if (!name?.trim()) return;
    const f = await createFolder(activeUserId, name.trim(), null);
    notify(`Created folder "${f.name}"`);
    openScope('folder', { folderId: f.id });
  };

  const sidebarNavItems: Array<{
    id: string;
    label: string;
    Icon: React.ComponentType<{ className?: string }>;
    active: boolean;
    onClick: () => void;
    badge?: number;
  }> = [
    {
      id: 'dashboard',
      label: 'Dashboard',
      Icon: Home,
      active: section === 'dashboard',
      onClick: () => {
        setSection('dashboard');
        setMobileNavOpen(false);
      },
    },
    {
      id: 'all',
      label: 'All Links',
      Icon: Link2,
      active: section === 'links' && filter.scope === 'all',
      onClick: () => openScope('all'),
      badge: links.filter((l) => !l.is_deleted && !l.is_archived).length,
    },
    {
      id: 'sort_inbox',
      label: 'Sort Inbox',
      Icon: Inbox,
      active: section === 'links' && filter.scope === 'sort_inbox',
      onClick: () => openScope('sort_inbox', { sort: 'custom' }),
      badge: links.filter(
        (l) => !l.is_deleted && !l.is_archived && l.folder_id === null
      ).length,
    },
    {
      id: 'add',
      label: 'Add Links',
      Icon: Plus,
      active: section === 'add',
      onClick: () => {
        setSection('add');
        setMobileNavOpen(false);
      },
    },
    {
      id: 'collections',
      label: 'Collections',
      Icon: FolderKanban,
      active: section === 'collections',
      onClick: () => {
        setSection('collections');
        setMobileNavOpen(false);
      },
    },
    {
      id: 'categories',
      label: 'Categories',
      Icon: Layers,
      active: section === 'categories',
      onClick: () => {
        setSection('categories');
        setMobileNavOpen(false);
      },
    },
    {
      id: 'favorites',
      label: 'Favorites',
      Icon: Star,
      active: section === 'links' && filter.scope === 'favorites',
      onClick: () => openScope('favorites'),
    },
    {
      id: 'recent_added',
      label: 'Recently Added',
      Icon: Clock,
      active: section === 'links' && filter.scope === 'recent_added',
      onClick: () => openScope('recent_added'),
    },
    {
      id: 'recent_viewed',
      label: 'Recently Viewed',
      Icon: Eye,
      active: section === 'links' && filter.scope === 'recent_viewed',
      onClick: () => openScope('recent_viewed', { sort: 'recently_viewed' }),
    },
    {
      id: 'archived',
      label: 'Archived',
      Icon: Archive,
      active: section === 'links' && filter.scope === 'archived',
      onClick: () => openScope('archived'),
    },
    {
      id: 'trash',
      label: 'Trash',
      Icon: Trash2,
      active: section === 'links' && filter.scope === 'trash',
      onClick: () => openScope('trash'),
    },
    {
      id: 'imports',
      label: 'Import History',
      Icon: History,
      active: section === 'imports',
      onClick: () => {
        setSection('imports');
        setMobileNavOpen(false);
      },
    },
    {
      id: 'settings',
      label: 'Settings',
      Icon: Settings,
      active: section === 'settings',
      onClick: () => {
        setSection('settings');
        setMobileNavOpen(false);
      },
    },
  ];

  const renderSidebarContent = () => (
    <div className="flex h-full flex-col bg-card">
      <div className="flex items-center justify-between border-b px-4 py-3">
        <div className="flex items-center gap-2">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary text-primary-foreground">
            <Link2 className="h-4 w-4" />
          </div>
          <div>
            <div className="text-sm font-bold leading-none">ULM</div>
            <div className="text-[10px] text-muted-foreground">Link Manager</div>
          </div>
        </div>
        <button
          type="button"
          onClick={toggleTheme}
          className="rounded-md p-1.5 text-muted-foreground hover:bg-muted"
          aria-label="Toggle theme"
        >
          {resolvedTheme === 'dark' ? (
            <Sun className="h-4 w-4" />
          ) : (
            <Moon className="h-4 w-4" />
          )}
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-2.5 py-3 space-y-4">
        <nav className="space-y-0.5">
          {sidebarNavItems.slice(0, 5).map(({ id, label, Icon, active, onClick, badge }) => (
            <button
              key={id}
              type="button"
              onClick={onClick}
              className={cn(
                'flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs font-medium transition',
                active
                  ? 'bg-primary/10 text-primary'
                  : 'text-foreground/80 hover:bg-muted'
              )}
            >
              <span className="flex items-center gap-2">
                <Icon className="h-4 w-4 shrink-0" />
                {label}
              </span>
              {badge !== undefined && badge > 0 && (
                <span className="text-[10px] text-muted-foreground">{badge}</span>
              )}
            </button>
          ))}
        </nav>

        {/* Nested Folder Explorer */}
        <FolderTreeSidebar
          userId={activeUserId}
          tree={folderTree}
          allFolders={folders}
          selectedFolderId={
            section === 'links' && filter.scope === 'folder' && filter.folderId !== 'all'
              ? filter.folderId
              : null
          }
          onSelectFolder={(fid) => {
            if (!fid) openScope('all');
            else openScope('folder', { folderId: fid });
          }}
          onNotify={notify}
        />

        <nav className="space-y-0.5 border-t pt-3">
          {sidebarNavItems.slice(5).map(({ id, label, Icon, active, onClick }) => (
            <button
              key={id}
              type="button"
              onClick={onClick}
              className={cn(
                'flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium transition',
                active
                  ? 'bg-primary/10 text-primary'
                  : 'text-foreground/80 hover:bg-muted'
              )}
            >
              <Icon className="h-4 w-4 shrink-0" />
              {label}
            </button>
          ))}
        </nav>
      </div>
    </div>
  );

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-background text-foreground">
      {/* Desktop Left Sidebar */}
      <aside className="hidden w-64 shrink-0 border-r md:block">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Navigation Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 flex md:hidden">
          <div
            className="fixed inset-0 bg-black/50"
            onClick={() => setMobileNavOpen(false)}
          />
          <div className="relative z-10 w-72 max-w-[85vw] border-r bg-card">
            {renderSidebarContent()}
          </div>
        </div>
      )}

      {/* Main Workspace */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden pb-14 md:pb-0">
        {/* Top Bar */}
        <header className="border-b bg-card/80 px-4 py-2.5 backdrop-blur-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <button
                type="button"
                onClick={() => setMobileNavOpen(true)}
                className="rounded-md p-1.5 hover:bg-muted md:hidden"
                aria-label="Open menu"
              >
                <Menu className="h-5 w-5" />
              </button>

              <div className="min-w-0">
                <h1 className="truncate text-base font-bold leading-tight">
                  {pageTitle}
                </h1>
                {/* Breadcrumb Navigation */}
                <div className="flex flex-wrap items-center gap-1 text-[11px] text-muted-foreground">
                  <button
                    type="button"
                    onClick={() => setSection('dashboard')}
                    className="hover:text-foreground hover:underline"
                  >
                    Home
                  </button>
                  {section === 'links' && filter.scope === 'folder' && folderBreadcrumbs.length > 0 && (
                    <>
                      {folderBreadcrumbs.map((crumb) => (
                        <React.Fragment key={crumb.id}>
                          <ChevronRight className="h-3 w-3" />
                          <button
                            type="button"
                            onClick={() => openScope('folder', { folderId: crumb.id })}
                            className="hover:text-foreground hover:underline"
                          >
                            {crumb.name}
                          </button>
                        </React.Fragment>
                      ))}
                    </>
                  )}
                  {section === 'links' && (
                    <span className="ml-1">· {filteredLinks.length} item(s)</span>
                  )}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <div className="hidden sm:block">
                <SyncStatusBadge
                  status={sync.status}
                  pendingCount={sync.pendingCount}
                  conflictCount={sync.conflictCount}
                  onClick={() =>
                    sync.conflictCount > 0
                      ? setSection('settings')
                      : void sync.triggerSync()
                  }
                />
              </div>

              <button
                type="button"
                onClick={() => setSection('add')}
                className="inline-flex items-center gap-1 rounded-lg bg-primary px-2.5 py-1.5 text-xs font-semibold text-primary-foreground hover:opacity-90"
              >
                <Plus className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Add</span>
              </button>

              {section === 'links' && (
                <button
                  type="button"
                  onClick={() => setRightPanelOpen((o) => !o)}
                  className="rounded-lg border p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                  title={rightPanelOpen ? 'Hide inspector' : 'Show inspector'}
                  aria-label="Toggle right inspector panel"
                >
                  {rightPanelOpen ? (
                    <PanelRightClose className="h-4 w-4" />
                  ) : (
                    <PanelRightOpen className="h-4 w-4" />
                  )}
                </button>
              )}
            </div>
          </div>

          {/* Search, Sort, Filter, and View Selector (shown in Links view or quick search anywhere) */}
          {section === 'links' && (
            <div className="mt-2.5 space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative min-w-[200px] flex-1">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                  <input
                    ref={searchInputRef}
                    placeholder="Search URL, title, notes, context, sender, #tag… (Press /)"
                    value={filter.search}
                    onChange={(e) =>
                      setFilter((prev) => ({ ...prev, search: e.target.value }))
                    }
                    className="w-full rounded-lg border bg-background py-1.5 pl-8 pr-7 text-xs outline-none focus:ring-1 focus:ring-primary"
                  />
                  {filter.search && (
                    <button
                      type="button"
                      onClick={() => setFilter((prev) => ({ ...prev, search: '' }))}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                <select
                  aria-label="Sort links"
                  value={filter.sort}
                  onChange={(e) =>
                    setFilter((prev) => ({
                      ...prev,
                      sort: e.target.value as SortOption,
                    }))
                  }
                  className="rounded-lg border bg-background px-2.5 py-1.5 text-xs"
                >
                  <option value="custom">Custom order</option>
                  <option value="newest">Newest first</option>
                  <option value="oldest">Oldest first</option>
                  <option value="title_asc">Title A–Z</option>
                  <option value="title_desc">Title Z–A</option>
                  <option value="recently_viewed">Recently viewed</option>
                  <option value="platform">Platform</option>
                  <option value="domain">Domain</option>
                </select>

                <button
                  type="button"
                  onClick={() => setShowFiltersBar((s) => !s)}
                  className={cn(
                    'inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium',
                    showFiltersBar ? 'border-primary bg-primary/10 text-primary' : 'hover:bg-muted'
                  )}
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                  Filters
                </button>

                {/* View Mode Selector */}
                <div className="inline-flex rounded-lg border bg-background p-0.5">
                  {(
                    [
                      { id: 'board', label: 'Board', Icon: LayoutDashboard },
                      { id: 'grid', label: 'Grid', Icon: LayoutGrid },
                      { id: 'list', label: 'List', Icon: List },
                      { id: 'feed', label: 'Media Feed', Icon: PlaySquare },
                      { id: 'detail', label: 'Detailed', Icon: Sparkles },
                    ] as const
                  ).map(({ id, label, Icon }) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setViewMode(id)}
                      title={label}
                      className={cn(
                        'inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium transition',
                        viewMode === id
                          ? 'bg-primary text-primary-foreground'
                          : 'text-muted-foreground hover:text-foreground'
                      )}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      <span className="hidden lg:inline">{label}</span>
                    </button>
                  ))}
                </div>
              </div>

              {showFiltersBar && (
                <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-muted/30 p-2.5 text-xs">
                  <select
                    value={filter.platform}
                    onChange={(e) =>
                      setFilter((p) => ({
                        ...p,
                        platform: e.target.value as PlatformType | 'all',
                      }))
                    }
                    className="rounded border bg-background px-2 py-1"
                  >
                    <option value="all">All Platforms</option>
                    <option value="youtube">YouTube</option>
                    <option value="instagram">Instagram</option>
                    <option value="x">X / Twitter</option>
                    <option value="github">GitHub</option>
                    <option value="reddit">Reddit</option>
                    <option value="arxiv">arXiv</option>
                    <option value="docs">Docs</option>
                    <option value="website">Website</option>
                  </select>

                  <select
                    value={filter.mediaType}
                    onChange={(e) =>
                      setFilter((p) => ({
                        ...p,
                        mediaType: e.target.value as MediaType | 'all',
                      }))
                    }
                    className="rounded border bg-background px-2 py-1"
                  >
                    <option value="all">All Media Types</option>
                    <option value="video">Video</option>
                    <option value="short">Short</option>
                    <option value="reel">Reel</option>
                    <option value="post">Post</option>
                    <option value="repository">Repository</option>
                    <option value="article">Article</option>
                    <option value="paper">Paper</option>
                    <option value="webpage">Webpage</option>
                  </select>

                  <select
                    value={filter.sourceType}
                    onChange={(e) =>
                      setFilter((p) => ({
                        ...p,
                        sourceType: e.target.value as SourceType | 'all',
                      }))
                    }
                    className="rounded border bg-background px-2 py-1"
                  >
                    <option value="all">All Sources</option>
                    <option value="single">Single URL</option>
                    <option value="bulk_text">Bulk Text</option>
                    <option value="whatsapp">WhatsApp</option>
                    <option value="docx">DOCX</option>
                    <option value="pdf">PDF</option>
                    <option value="html">HTML</option>
                    <option value="markdown">Markdown</option>
                    <option value="csv">CSV</option>
                  </select>

                  <select
                    value={filter.categoryId}
                    onChange={(e) =>
                      setFilter((p) => ({ ...p, categoryId: e.target.value }))
                    }
                    className="rounded border bg-background px-2 py-1"
                  >
                    <option value="all">All Categories</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>

                  <select
                    value={filter.tagId}
                    onChange={(e) =>
                      setFilter((p) => ({ ...p, tagId: e.target.value }))
                    }
                    className="rounded border bg-background px-2 py-1"
                  >
                    <option value="all">All Tags</option>
                    {tags.map((t) => (
                      <option key={t.id} value={t.id}>
                        #{t.name}
                      </option>
                    ))}
                  </select>

                  {filter.scope === 'folder' && (
                    <label className="inline-flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={includeSubfolders}
                        onChange={(e) => setIncludeSubfolders(e.target.checked)}
                      />
                      Include subfolders
                    </label>
                  )}

                  <button
                    type="button"
                    onClick={() =>
                      setFilter((p) => ({
                        ...DEFAULT_FILTER_STATE,
                        scope: p.scope,
                        folderId: p.folderId,
                        collectionId: p.collectionId,
                      }))
                    }
                    className="ml-auto text-primary hover:underline"
                  >
                    Reset filters
                  </button>
                </div>
              )}
            </div>
          )}
        </header>

        {/* Body */}
        <div className="flex min-h-0 flex-1 overflow-hidden">
          {section === 'dashboard' && (
            <DashboardPage
              links={links}
              folders={folders}
              categories={categories}
              importHistory={importHistory}
              onNavigateAdd={(tab) => {
                setAddTab(tab);
                setSection('add');
              }}
              onCreateFolderQuick={() => void handleQuickCreateFolder()}
              onSelectLink={(link) => {
                setSelectedLinkId(link.id);
                setRightPanelOpen(true);
                openScope('all');
              }}
              onOpenScope={(s) => {
                if (s === 'imports') setSection('imports');
                else if (s === 'recent_viewed') openScope('recent_viewed', { sort: 'recently_viewed' });
                else openScope(s);
              }}
            />
          )}

          {section === 'add' && (
            <AddLinksPage
              userId={activeUserId}
              initialTab={addTab}
              existingLinks={links}
              folders={folders}
              categories={categories}
              onDone={() => openScope('all')}
              onNotify={notify}
            />
          )}

          {section === 'collections' && (
            <CollectionsPage
              userId={activeUserId}
              collections={collections}
              collectionLinks={collectionLinks}
              onOpenCollection={(cid) => openScope('collection', { collectionId: cid })}
              onNotify={notify}
            />
          )}

          {section === 'categories' && (
            <CategoriesPage
              userId={activeUserId}
              categories={categories}
              links={links}
              onOpenCategory={(cid) => openScope('category', { categoryId: cid })}
              onNotify={notify}
            />
          )}

          {section === 'imports' && (
            <ImportHistoryPage
              history={importHistory}
              onFilterBySession={(sid) => openScope('all', { importSessionId: sid })}
            />
          )}

          {section === 'settings' && (
            <SettingsPage
              links={links}
              folders={folders}
              categories={categories}
              tags={tags}
              linkTags={linkTags}
              onNotify={notify}
            />
          )}

          {section === 'links' && (
            <>
              <LinkCollectionViews
                userId={activeUserId}
                links={filteredLinks}
                viewMode={viewMode}
                selectedLinkId={selectedLinkId}
                onSelectLink={(link) => {
                  setSelectedLinkId(link.id);
                  setRightPanelOpen(true);
                }}
                folders={folders}
                categories={categories}
                tagsByLinkId={lookupMaps.tagsByLinkId}
                folderNameById={lookupMaps.folderNameById}
                isTrashScope={filter.scope === 'trash'}
                isSortInbox={filter.scope === 'sort_inbox'}
                onSwitchToCustomSort={() =>
                  setFilter((prev) =>
                    prev.sort === 'custom' ? prev : { ...prev, sort: 'custom' }
                  )
                }
                onCreateFolderQuick={() => void handleQuickCreateFolder()}
                onNotify={notify}
              />

              {rightPanelOpen && (
                <aside className="fixed inset-y-0 right-0 z-40 w-80 max-w-[92vw] border-l bg-card shadow-xl lg:static lg:z-auto lg:w-96 lg:shadow-none">
                  <RightInspectorPanel
                    userId={activeUserId}
                    link={selectedLink}
                    folders={folders}
                    categories={categories}
                    allTags={tags}
                    linkTags={
                      selectedLink ? lookupMaps.tagsByLinkId.get(selectedLink.id) ?? [] : []
                    }
                    collections={collections}
                    linkCollectionIds={selectedLinkCollectionIds}
                    onClose={() => setRightPanelOpen(false)}
                    onNotify={notify}
                  />
                </aside>
              )}
            </>
          )}
        </div>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav className="fixed inset-x-0 bottom-0 z-30 flex items-center justify-around border-t bg-card py-1.5 md:hidden">
        {[
          { label: 'Home', Icon: Home, active: section === 'dashboard', onClick: () => setSection('dashboard') },
          { label: 'Links', Icon: Link2, active: section === 'links', onClick: () => openScope('all') },
          { label: 'Add', Icon: Plus, active: section === 'add', onClick: () => setSection('add') },
          { label: 'Folders', Icon: FolderTree, active: mobileNavOpen, onClick: () => setMobileNavOpen(true) },
          { label: 'Settings', Icon: Settings, active: section === 'settings', onClick: () => setSection('settings') },
        ].map(({ label, Icon, active, onClick }) => (
          <button
            key={label}
            type="button"
            onClick={onClick}
            className={cn(
              'flex flex-col items-center gap-0.5 px-3 py-1 text-[10px] font-medium',
              active ? 'text-primary' : 'text-muted-foreground'
            )}
          >
            <Icon className="h-4 w-4" />
            <span>{label}</span>
          </button>
        ))}
      </nav>

      {/* Toast Notification */}
      {toast && (
        <div className="fixed bottom-16 right-4 z-50 rounded-lg border bg-card px-3.5 py-2 text-xs font-medium shadow-lg md:bottom-4">
          {toast}
        </div>
      )}
    </div>
  );
};
