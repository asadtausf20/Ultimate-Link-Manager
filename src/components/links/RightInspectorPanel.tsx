import React, { useEffect, useState } from 'react';
import {
  Archive,
  Check,
  Copy,
  ExternalLink,
  Folder,
  Layers,
  MessageSquareText,
  RefreshCw,
  RotateCcw,
  Star,
  Tag,
  Trash2,
  User,
  X,
} from 'lucide-react';
import type {
  CategoryRecord,
  CollectionRecord,
  FolderRecord,
  LinkRecord,
  TagRecord,
} from '@/types/domain';
import {
  addLinksToCollection,
  attachTagToLinks,
  detachTagFromLink,
  getOrCreateTag,
  permanentlyDeleteLink,
  removeLinkFromCollection,
  updateLink,
} from '@/database/repository';
import { fetchRichMetadata } from '@/services/metadata/metadataService';
import { RichPreviewCard } from '@/components/media/RichPreviewCard';
import { formatDateTime } from '@/utils/date';
import { cn } from '@/utils/cn';

interface RightInspectorPanelProps {
  userId: string;
  link: LinkRecord | null;
  folders: FolderRecord[];
  categories: CategoryRecord[];
  allTags: TagRecord[];
  linkTags: TagRecord[];
  collections: CollectionRecord[];
  linkCollectionIds: Set<string>;
  onClose: () => void;
  onNotify: (msg: string) => void;
}

export const RightInspectorPanel: React.FC<RightInspectorPanelProps> = ({
  userId,
  link,
  folders,
  categories,
  allTags,
  linkTags,
  collections,
  linkCollectionIds,
  onClose,
  onNotify,
}) => {
  const [titleDraft, setTitleDraft] = useState('');
  const [notesDraft, setNotesDraft] = useState('');
  const [tagInput, setTagInput] = useState('');
  const [copiedType, setCopiedType] = useState<'url' | 'details' | null>(null);
  const [isRefreshingMeta, setIsRefreshingMeta] = useState(false);

  useEffect(() => {
    if (link) {
      setTitleDraft(link.title);
      setNotesDraft(link.personal_notes ?? '');
    }
  }, [link?.id, link?.title, link?.personal_notes]);

  if (!link) {
    return (
      <div className="flex h-full flex-col items-center justify-center p-6 text-center text-sm text-muted-foreground">
        <p>Select any link to inspect its preview, source context, notes, and metadata.</p>
      </div>
    );
  }

  const handleSaveTitle = async () => {
    const trimmed = titleDraft.trim();
    if (!trimmed || trimmed === link.title) return;
    await updateLink(link.id, { title: trimmed });
    onNotify('Title updated');
  };

  const handleSaveNotes = async () => {
    const next = notesDraft.trim() ? notesDraft : null;
    if (next === (link.personal_notes ?? null)) return;
    await updateLink(link.id, { personal_notes: next });
    onNotify('Notes saved');
  };

  const handleAddTag = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = tagInput.trim();
    if (!clean) return;
    const tag = await getOrCreateTag(userId, clean);
    await attachTagToLinks(userId, [link.id], tag.id);
    setTagInput('');
    onNotify(`Added tag #${tag.name}`);
  };

  const handleCopy = async (mode: 'url' | 'details') => {
    const text =
      mode === 'url'
        ? link.original_url
        : [
            link.title,
            link.original_url,
            link.personal_notes ? `Notes: ${link.personal_notes}` : '',
            link.original_context ? `Context: ${link.original_context}` : '',
          ]
            .filter(Boolean)
            .join('\n');

    await navigator.clipboard.writeText(text);
    setCopiedType(mode);
    setTimeout(() => setCopiedType(null), 1500);
  };

  const handleRefreshMetadata = async () => {
    setIsRefreshingMeta(true);
    try {
      const res = await fetchRichMetadata(
        link.original_url,
        link.platform,
        link.metadata
      );
      await updateLink(link.id, {
        title: res.title || link.title,
        description: res.description ?? link.description,
        thumbnail_url: res.thumbnailUrl ?? link.thumbnail_url,
        favicon_url: res.faviconUrl ?? link.favicon_url,
        metadata: {
          ...link.metadata,
          ...res.metadataPatch,
        },
      });
      onNotify(
        res.status === 'fetched'
          ? 'Metadata refreshed'
          : res.error || 'Used fallback preview'
      );
    } finally {
      setIsRefreshingMeta(false);
    }
  };

  return (
    <div className="flex h-full flex-col overflow-y-auto bg-card">
      {/* Header */}
      <div className="sticky top-0 z-10 flex items-center justify-between border-b bg-card/95 px-4 py-3 backdrop-blur-xs">
        <span className="truncate text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          Link Details
        </span>
        <button
          type="button"
          onClick={onClose}
          className="rounded-md p-1 text-muted-foreground hover:bg-muted"
          aria-label="Collapse inspector"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="space-y-4 p-4">
        {/* Rich Preview */}
        <RichPreviewCard link={link} allowInteractiveEmbed />

        {/* Quick Actions Bar */}
        <div className="flex flex-wrap items-center gap-1.5">
          <a
            href={link.original_url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-md bg-primary px-2.5 py-1.5 text-xs font-medium text-primary-foreground hover:opacity-90"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            Open
          </a>
          <button
            type="button"
            onClick={() => void handleCopy('url')}
            className="inline-flex items-center gap-1 rounded-md border px-2.5 py-1.5 text-xs font-medium hover:bg-muted"
          >
            {copiedType === 'url' ? (
              <Check className="h-3.5 w-3.5 text-emerald-500" />
            ) : (
              <Copy className="h-3.5 w-3.5" />
            )}
            Copy URL
          </button>
          <button
            type="button"
            onClick={() => void handleCopy('details')}
            className="inline-flex items-center gap-1 rounded-md border px-2 py-1.5 text-xs hover:bg-muted"
            title="Copy title, URL, and notes"
          >
            {copiedType === 'details' ? (
              <Check className="h-3.5 w-3.5 text-emerald-500" />
            ) : (
              <Copy className="h-3.5 w-3.5" />
            )}
            Details
          </button>
          <button
            type="button"
            onClick={() => void handleRefreshMetadata()}
            disabled={isRefreshingMeta}
            className="inline-flex items-center gap-1 rounded-md border px-2 py-1.5 text-xs hover:bg-muted disabled:opacity-50"
            title="Fetch fresh metadata"
          >
            <RefreshCw className={cn('h-3.5 w-3.5', isRefreshingMeta && 'animate-spin')} />
          </button>
          <button
            type="button"
            onClick={() => void updateLink(link.id, { is_favorite: !link.is_favorite })}
            className={cn(
              'rounded-md border p-1.5 hover:bg-muted',
              link.is_favorite && 'border-amber-500/40 bg-amber-500/10 text-amber-500'
            )}
            title={link.is_favorite ? 'Remove favorite' : 'Mark favorite'}
          >
            <Star className={cn('h-3.5 w-3.5', link.is_favorite && 'fill-current')} />
          </button>
          <button
            type="button"
            onClick={() => void updateLink(link.id, { is_archived: !link.is_archived })}
            className={cn(
              'rounded-md border p-1.5 hover:bg-muted',
              link.is_archived && 'border-primary/40 bg-primary/10 text-primary'
            )}
            title={link.is_archived ? 'Unarchive' : 'Archive'}
          >
            <Archive className="h-3.5 w-3.5" />
          </button>
          {link.is_deleted ? (
            <>
              <button
                type="button"
                onClick={() => void updateLink(link.id, { is_deleted: false })}
                className="inline-flex items-center gap-1 rounded-md border px-2 py-1.5 text-xs text-emerald-600 hover:bg-emerald-500/10"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Restore
              </button>
              <button
                type="button"
                onClick={() => void permanentlyDeleteLink(link.id)}
                className="inline-flex items-center gap-1 rounded-md border border-destructive/30 px-2 py-1.5 text-xs text-destructive hover:bg-destructive/10"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Delete Forever
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => void updateLink(link.id, { is_deleted: true })}
              className="rounded-md border p-1.5 text-destructive hover:bg-destructive/10"
              title="Move to Trash"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {/* Editable Title */}
        <div>
          <label className="mb-1 block text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
            Title
          </label>
          <input
            value={titleDraft}
            onChange={(e) => setTitleDraft(e.target.value)}
            onBlur={() => void handleSaveTitle()}
            onKeyDown={(e) => {
              if (e.key === 'Enter') (e.currentTarget as HTMLInputElement).blur();
            }}
            className="w-full rounded-md border bg-background px-2.5 py-1.5 text-sm font-medium outline-none focus:ring-1 focus:ring-primary"
          />
          <p className="mt-1 break-all text-[11px] text-muted-foreground">
            {link.original_url}
          </p>
        </div>

        {link.description && (
          <p className="rounded-md bg-muted/40 p-2.5 text-xs text-muted-foreground">
            {link.description}
          </p>
        )}

        {/* Personal Notes (distinct from original source context) */}
        <div>
          <div className="mb-1 flex items-center justify-between">
            <label className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
              Personal Notes
            </label>
            <span className="text-[10px] text-muted-foreground">Auto-saves on blur</span>
          </div>
          <textarea
            rows={4}
            placeholder="Why you saved this, timestamps, key takeaways, tasks…"
            value={notesDraft}
            onChange={(e) => setNotesDraft(e.target.value)}
            onBlur={() => void handleSaveNotes()}
            className="w-full rounded-md border bg-background p-2.5 text-xs outline-none focus:ring-1 focus:ring-primary"
          />
        </div>

        {/* Folder & Category */}
        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label className="mb-1 flex items-center gap-1 text-[11px] font-medium text-muted-foreground">
              <Folder className="h-3 w-3" /> Folder
            </label>
            <select
              value={link.folder_id ?? ''}
              onChange={(e) =>
                void updateLink(link.id, { folder_id: e.target.value || null })
              }
              className="w-full rounded-md border bg-background px-2 py-1.5 text-xs"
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
            <label className="mb-1 flex items-center gap-1 text-[11px] font-medium text-muted-foreground">
              <Layers className="h-3 w-3" /> Category
            </label>
            <select
              value={link.category_id ?? ''}
              onChange={(e) =>
                void updateLink(link.id, { category_id: e.target.value || null })
              }
              className="w-full rounded-md border bg-background px-2 py-1.5 text-xs"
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

        {/* Tags */}
        <div>
          <label className="mb-1.5 flex items-center gap-1 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
            <Tag className="h-3 w-3" /> Tags
          </label>
          <div className="flex flex-wrap gap-1.5">
            {linkTags.map((t) => (
              <span
                key={t.id}
                className="inline-flex items-center gap-1 rounded-full bg-secondary px-2.5 py-0.5 text-xs font-medium text-secondary-foreground"
              >
                #{t.name}
                <button
                  type="button"
                  onClick={() => void detachTagFromLink(userId, link.id, t.id)}
                  className="hover:text-destructive"
                  aria-label={`Remove tag ${t.name}`}
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            ))}
          </div>
          <form onSubmit={handleAddTag} className="mt-2 flex gap-1.5">
            <input
              list="ulm-tag-suggestions"
              placeholder="Add tag…"
              value={tagInput}
              onChange={(e) => setTagInput(e.target.value)}
              className="flex-1 rounded-md border bg-background px-2.5 py-1 text-xs outline-none focus:ring-1 focus:ring-primary"
            />
            <datalist id="ulm-tag-suggestions">
              {allTags.map((t) => (
                <option key={t.id} value={t.name} />
              ))}
            </datalist>
            <button
              type="submit"
              className="rounded-md border px-2.5 py-1 text-xs font-medium hover:bg-muted"
            >
              Add
            </button>
          </form>
        </div>

        {/* Collections */}
        {collections.length > 0 && (
          <div>
            <label className="mb-1.5 block text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
              Collections
            </label>
            <div className="flex flex-wrap gap-1.5">
              {collections.map((c) => {
                const active = linkCollectionIds.has(c.id);
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() =>
                      active
                        ? void removeLinkFromCollection(userId, c.id, link.id)
                        : void addLinksToCollection(userId, c.id, [link.id])
                    }
                    className={cn(
                      'rounded-md border px-2 py-1 text-xs transition',
                      active
                        ? 'border-primary bg-primary/10 font-medium text-primary'
                        : 'hover:bg-muted'
                    )}
                  >
                    {active ? '✓ ' : '+ '}
                    {c.name}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Original Source Information (Preserved separately from notes) */}
        {(link.original_context || link.sender || link.source_file) && (
          <div className="rounded-lg border bg-muted/30 p-3 text-xs">
            <div className="mb-1.5 flex items-center gap-1.5 font-semibold text-foreground">
              <MessageSquareText className="h-3.5 w-3.5 text-primary" />
              Original Source Context
            </div>
            {link.sender && (
              <div className="flex items-center gap-1 text-muted-foreground">
                <User className="h-3 w-3" />
                <span>Sender: {link.sender}</span>
              </div>
            )}
            {link.source_timestamp && (
              <div className="text-muted-foreground">
                Sent: {formatDateTime(link.source_timestamp)}
              </div>
            )}
            {link.source_file && (
              <div className="text-muted-foreground">
                File: {link.source_file}
              </div>
            )}
            {link.original_context && (
              <p className="mt-2 whitespace-pre-wrap rounded border bg-background p-2 text-[11px] text-foreground/85">
                {link.original_context}
              </p>
            )}
          </div>
        )}

        {/* Technical Metadata */}
        <div className="space-y-1 border-t pt-3 text-[11px] text-muted-foreground">
          <div>Domain: {link.domain}</div>
          <div>Source: {link.source_type}</div>
          <div>Added: {formatDateTime(link.created_at)}</div>
          {link.last_viewed_at && (
            <div>Last viewed: {formatDateTime(link.last_viewed_at)}</div>
          )}
          <div className="break-all">Normalized: {link.normalized_url}</div>
        </div>
      </div>
    </div>
  );
};
