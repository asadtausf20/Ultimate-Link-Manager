import React, { useState } from 'react';
import {
  FolderKanban,
  History,
  Layers,
  Plus,
  Trash2,
  ArrowRight,
} from 'lucide-react';
import type {
  CategoryRecord,
  CollectionLinkRecord,
  CollectionRecord,
  ImportHistoryRecord,
  LinkRecord,
} from '@/types/domain';
import {
  createCategory,
  createCollection,
  deleteCategory,
  deleteCollection,
} from '@/database/repository';
import { formatDateTime } from '@/utils/date';

export const CollectionsPage: React.FC<{
  userId: string;
  collections: CollectionRecord[];
  collectionLinks: CollectionLinkRecord[];
  onOpenCollection: (collectionId: string) => void;
  onNotify: (msg: string) => void;
}> = ({ userId, collections, collectionLinks, onOpenCollection, onNotify }) => {
  const [name, setName] = useState('');
  const [desc, setDesc] = useState('');

  const counts = new Map<string, number>();
  for (const cl of collectionLinks) {
    counts.set(cl.collection_id, (counts.get(cl.collection_id) ?? 0) + 1);
  }

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    await createCollection(userId, name, desc.trim() || null);
    setName('');
    setDesc('');
    onNotify('Collection created');
  };

  return (
    <div className="flex-1 overflow-y-auto p-4 lg:p-6">
      <div className="mx-auto max-w-4xl space-y-5">
        <form
          onSubmit={handleCreate}
          className="flex flex-wrap gap-2 rounded-xl border bg-card p-4"
        >
          <input
            required
            placeholder="New collection name (e.g. Weekend Watchlist)…"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="flex-1 min-w-[200px] rounded-lg border bg-background px-3 py-2 text-xs outline-none focus:ring-1 focus:ring-primary"
          />
          <input
            placeholder="Optional description…"
            value={desc}
            onChange={(e) => setDesc(e.target.value)}
            className="flex-1 min-w-[200px] rounded-lg border bg-background px-3 py-2 text-xs outline-none focus:ring-1 focus:ring-primary"
          />
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground"
          >
            <Plus className="h-3.5 w-3.5" />
            Create Collection
          </button>
        </form>

        {collections.length === 0 ? (
          <div className="rounded-xl border bg-card p-8 text-center text-xs text-muted-foreground">
            Collections let you group links across different folders (for example, a reading sprint or project playlist).
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {collections.map((c) => (
              <div
                key={c.id}
                className="flex flex-col justify-between rounded-xl border bg-card p-4"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <FolderKanban className="h-4 w-4 text-primary" />
                      <h3 className="text-sm font-semibold">{c.name}</h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => void deleteCollection(c.id)}
                      className="rounded p-1 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                      aria-label={`Delete collection ${c.name}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  {c.description && (
                    <p className="mt-1 text-xs text-muted-foreground">{c.description}</p>
                  )}
                </div>

                <div className="mt-4 flex items-center justify-between border-t pt-3 text-xs">
                  <span className="text-muted-foreground">
                    {counts.get(c.id) ?? 0} link(s)
                  </span>
                  <button
                    type="button"
                    onClick={() => onOpenCollection(c.id)}
                    className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
                  >
                    Browse <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export const CategoriesPage: React.FC<{
  userId: string;
  categories: CategoryRecord[];
  links: LinkRecord[];
  onOpenCategory: (categoryId: string) => void;
  onNotify: (msg: string) => void;
}> = ({ userId, categories, links, onOpenCategory, onNotify }) => {
  const [name, setName] = useState('');
  const [desc, setDesc] = useState('');

  const counts = new Map<string, number>();
  for (const l of links) {
    if (!l.is_deleted && l.category_id) {
      counts.set(l.category_id, (counts.get(l.category_id) ?? 0) + 1);
    }
  }

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    await createCategory(userId, name, desc.trim() || null);
    setName('');
    setDesc('');
    onNotify('Category created');
  };

  return (
    <div className="flex-1 overflow-y-auto p-4 lg:p-6">
      <div className="mx-auto max-w-4xl space-y-5">
        <form
          onSubmit={handleCreate}
          className="flex flex-wrap gap-2 rounded-xl border bg-card p-4"
        >
          <input
            required
            placeholder="New category (e.g. Technology, Research, Design)…"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="flex-1 min-w-[200px] rounded-lg border bg-background px-3 py-2 text-xs outline-none focus:ring-1 focus:ring-primary"
          />
          <input
            placeholder="Optional description…"
            value={desc}
            onChange={(e) => setDesc(e.target.value)}
            className="flex-1 min-w-[200px] rounded-lg border bg-background px-3 py-2 text-xs outline-none focus:ring-1 focus:ring-primary"
          />
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground"
          >
            <Plus className="h-3.5 w-3.5" />
            Create Category
          </button>
        </form>

        {categories.length === 0 ? (
          <div className="rounded-xl border bg-card p-8 text-center text-xs text-muted-foreground">
            Categories represent broad content types independent of your folder tree.
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {categories.map((cat) => (
              <div
                key={cat.id}
                className="flex flex-col justify-between rounded-xl border bg-card p-4"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Layers className="h-4 w-4 text-indigo-500" />
                      <h3 className="text-sm font-semibold">{cat.name}</h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => void deleteCategory(cat.id)}
                      className="rounded p-1 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                      aria-label={`Delete category ${cat.name}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  {cat.description && (
                    <p className="mt-1 text-xs text-muted-foreground">
                      {cat.description}
                    </p>
                  )}
                </div>

                <div className="mt-4 flex items-center justify-between border-t pt-3 text-xs">
                  <span className="text-muted-foreground">
                    {counts.get(cat.id) ?? 0} link(s)
                  </span>
                  <button
                    type="button"
                    onClick={() => onOpenCategory(cat.id)}
                    className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
                  >
                    Filter <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export const ImportHistoryPage: React.FC<{
  history: ImportHistoryRecord[];
  onFilterBySession: (sessionId: string) => void;
}> = ({ history, onFilterBySession }) => {
  return (
    <div className="flex-1 overflow-y-auto p-4 lg:p-6">
      <div className="mx-auto max-w-4xl space-y-4">
        {history.length === 0 ? (
          <div className="rounded-xl border bg-card p-10 text-center text-xs text-muted-foreground">
            <History className="mx-auto mb-2 h-8 w-8 opacity-40" />
            No bulk or document imports recorded yet.
          </div>
        ) : (
          <div className="overflow-hidden rounded-xl border bg-card">
            <table className="w-full text-left text-xs">
              <thead className="border-b bg-muted/40 text-muted-foreground">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Source</th>
                  <th className="px-4 py-2.5 font-medium">Type</th>
                  <th className="px-4 py-2.5 font-medium">Detected</th>
                  <th className="px-4 py-2.5 font-medium">Imported</th>
                  <th className="px-4 py-2.5 font-medium">Duplicates</th>
                  <th className="px-4 py-2.5 font-medium">Invalid</th>
                  <th className="px-4 py-2.5 font-medium">Date</th>
                  <th className="px-4 py-2.5 font-medium"></th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {history.map((h) => (
                  <tr key={h.id} className="hover:bg-muted/30">
                    <td className="px-4 py-2.5 font-medium">
                      {h.source_filename || 'Pasted text'}
                    </td>
                    <td className="px-4 py-2.5 uppercase text-muted-foreground">
                      {h.import_type}
                    </td>
                    <td className="px-4 py-2.5">{h.total_detected}</td>
                    <td className="px-4 py-2.5 font-semibold text-emerald-600">
                      {h.new_count}
                    </td>
                    <td className="px-4 py-2.5 text-amber-600">{h.duplicate_count}</td>
                    <td className="px-4 py-2.5 text-destructive">{h.invalid_count}</td>
                    <td className="px-4 py-2.5 text-muted-foreground">
                      {formatDateTime(h.created_at)}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => onFilterBySession(h.id)}
                        className="font-medium text-primary hover:underline"
                      >
                        View Links
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
