import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  FileText,
  Folder,
  Globe,
  Link2,
  Loader2,
  MessageSquare,
  Play,
  Sparkles,
  Tag,
  Upload,
  XCircle,
} from 'lucide-react';
import type { CategoryRecord, FolderRecord, LinkRecord } from '@/types/domain';
import {
  createLink,
  createLinksBatch,
  getOrCreateTag,
  recordImportHistory,
} from '@/database/repository';
import {
  parseUploadedFile,
  parseWhatsAppText,
} from '@/features/link-extraction/documentParsers';
import {
  buildExtractionReport,
  extractFromRawText,
  type ExtractionReport,
  type ExtractionReviewItem,
} from '@/features/link-extraction/extractionEngine';
import { normalizeUrl } from '@/features/link-extraction/urlUtils';
import { fetchRichMetadata } from '@/services/metadata/metadataService';
import {
  PREVIEW_STACK_SIZE,
  runBoundedMetadataBatch,
  selectRollingPreviewWindow,
  type PrefetchCandidate,
} from '@/services/metadata/previewPrefetchStack';
import { PlatformBadge } from '@/components/common/PlatformBadge';
import { cn } from '@/utils/cn';

export type AddLinksTab = 'single' | 'bulk' | 'documents' | 'whatsapp';

interface AddLinksPageProps {
  userId: string;
  initialTab?: AddLinksTab;
  existingLinks: LinkRecord[];
  folders: FolderRecord[];
  categories: CategoryRecord[];
  onDone: () => void;
  onNotify: (msg: string) => void;
}

export const AddLinksPage: React.FC<AddLinksPageProps> = ({
  userId,
  initialTab = 'single',
  existingLinks,
  folders,
  categories,
  onDone,
  onNotify,
}) => {
  const [tab, setTab] = useState<AddLinksTab>(initialTab);

  // Single URL state
  const [singleUrl, setSingleUrl] = useState('');
  const [singleTitle, setSingleTitle] = useState('');
  const [singleNotes, setSingleNotes] = useState('');
  const [singleFolderId, setSingleFolderId] = useState('');
  const [singleCategoryId, setSingleCategoryId] = useState('');
  const [singleTags, setSingleTags] = useState('');
  const [singleMetaLoading, setSingleMetaLoading] = useState(false);
  const [singleFetchedThumb, setSingleFetchedThumb] = useState<string | null>(null);
  const [singleFetchedDesc, setSingleFetchedDesc] = useState<string | null>(null);
  const [singleSaving, setSingleSaving] = useState(false);

  // Bulk / Document / WhatsApp state
  const [bulkText, setBulkText] = useState('');
  const [whatsappPaste, setWhatsappPaste] = useState('');
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [isExtracting, setIsExtracting] = useState(false);
  const [isEnriching, setIsEnriching] = useState(false);
  const [report, setReport] = useState<ExtractionReport | null>(null);
  const [reviewAnchorIndex, setReviewAnchorIndex] = useState(0);
  const [autoPreviewActive, setAutoPreviewActive] = useState(false);
  const reviewAttemptedRef = useRef<Set<string>>(new Set());
  const [importFolderId, setImportFolderId] = useState('');
  const [importCategoryId, setImportCategoryId] = useState('');
  const [importTagsInput, setImportTagsInput] = useState('');
  const [isImporting, setIsImporting] = useState(false);
  const [isDraggingFiles, setIsDraggingFiles] = useState(false);

  // Reset review prefetch state whenever a fresh report is created
  const reportSessionKey = report
    ? `${report.totalDetected}:${report.sourceSummary.join('|')}`
    : '';

  useEffect(() => {
    reviewAttemptedRef.current.clear();
    setReviewAnchorIndex(0);
  }, [reportSessionKey]);

  // Automatically load 30 link thumbnails & metadata in Import Review (and maintain 30 ahead on scroll)
  useEffect(() => {
    if (!report || report.items.length === 0) return;

    const validItems = report.items.filter(
      (i) => i.status !== 'invalid' && Boolean(i.normalizedUrl)
    );
    if (validItems.length === 0) return;

    const candidates: Array<PrefetchCandidate & { item: ExtractionReviewItem }> =
      validItems.map((i) => ({
        id: i.tempId,
        url: i.normalizedUrl!,
        platform: i.platform,
        isVideoLike:
          i.platform === 'youtube' ||
          i.platform === 'instagram' ||
          i.mediaType === 'video' ||
          i.mediaType === 'reel' ||
          i.mediaType === 'short',
        thumbnailUrl: i.thumbnailUrl,
        metadata: i.metadata,
        item: i,
      }));

    const windowItems = selectRollingPreviewWindow(
      candidates,
      reviewAnchorIndex,
      PREVIEW_STACK_SIZE
    );
    const needsFetch = windowItems.some(
      (w) =>
        !reviewAttemptedRef.current.has(w.id) &&
        w.metadata?.metadataStatus !== 'fetched'
    );
    if (!needsFetch) return;

    const controller = new AbortController();
    setAutoPreviewActive(true);

    void runBoundedMetadataBatch(
      windowItems,
      reviewAttemptedRef.current,
      (candidate, meta) => {
        if (controller.signal.aborted) return;
        setReport((prev) => {
          if (!prev) return prev;
          const nextItems = prev.items.map((row) =>
            row.tempId === candidate.id
              ? {
                  ...row,
                  title: meta.title || row.title,
                  description: meta.description ?? row.description,
                  thumbnailUrl: meta.thumbnailUrl ?? row.thumbnailUrl,
                  faviconUrl: meta.faviconUrl ?? row.faviconUrl,
                  metadata: { ...row.metadata, ...meta.metadataPatch },
                }
              : row
          );
          const metadataSuccessCount = nextItems.filter(
            (i) => i.status !== 'invalid' && (i.thumbnailUrl || i.metadata.isEmbeddable)
          ).length;
          const noPreviewCount = nextItems.filter(
            (i) => i.status !== 'invalid' && !i.thumbnailUrl && !i.metadata.isEmbeddable
          ).length;
          return {
            ...prev,
            items: nextItems,
            metadataSuccessCount,
            noPreviewCount,
          };
        });
      },
      controller.signal
    ).finally(() => {
      if (!controller.signal.aborted) {
        setAutoPreviewActive(false);
      }
    });

    return () => {
      controller.abort();
    };
  }, [reportSessionKey, reviewAnchorIndex, report?.items.length]);

  const existingNormalizedSet = useMemo(
    () =>
      new Set(
        existingLinks
          .filter((l) => !l.is_deleted)
          .map((l) => l.normalized_url)
      ),
    [existingLinks]
  );

  const singleParsed = useMemo(() => {
    if (!singleUrl.trim()) return null;
    return normalizeUrl(singleUrl);
  }, [singleUrl]);

  const singleIsDuplicate = Boolean(
    singleParsed?.isValid &&
      singleParsed.normalizedUrl &&
      existingNormalizedSet.has(singleParsed.normalizedUrl)
  );

  const handleFetchSinglePreview = async () => {
    if (!singleParsed?.isValid || !singleParsed.normalizedUrl) return;
    setSingleMetaLoading(true);
    try {
      const meta = await fetchRichMetadata(
        singleParsed.normalizedUrl,
        singleParsed.platform,
        singleParsed.metadata
      );
      if (meta.title && !singleTitle) setSingleTitle(meta.title);
      if (meta.description) setSingleFetchedDesc(meta.description);
      if (meta.thumbnailUrl) setSingleFetchedThumb(meta.thumbnailUrl);
      onNotify(
        meta.status === 'fetched'
          ? 'Preview metadata retrieved'
          : meta.error || 'Using deterministic platform preview'
      );
    } finally {
      setSingleMetaLoading(false);
    }
  };

  const handleSaveSingle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!singleParsed?.isValid || !singleParsed.normalizedUrl) {
      onNotify(singleParsed?.error || 'Please enter a valid URL.');
      return;
    }
    setSingleSaving(true);
    try {
      const tagNames = singleTags
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);
      const tagIds: string[] = [];
      for (const name of tagNames) {
        const tag = await getOrCreateTag(userId, name);
        tagIds.push(tag.id);
      }

      await createLink({
        userId,
        originalUrl: singleParsed.cleaned,
        normalizedUrl: singleParsed.normalizedUrl,
        title: singleTitle.trim() || singleParsed.fallbackTitle,
        description: singleFetchedDesc,
        domain: singleParsed.domain,
        faviconUrl: singleParsed.faviconUrl,
        thumbnailUrl: singleFetchedThumb ?? singleParsed.thumbnailUrl,
        platform: singleParsed.platform,
        mediaType: singleParsed.mediaType,
        sourceType: 'single',
        personalNotes: singleNotes.trim() || null,
        folderId: singleFolderId || null,
        categoryId: singleCategoryId || null,
        metadata: singleParsed.metadata,
        tagIds,
      });

      setSingleUrl('');
      setSingleTitle('');
      setSingleNotes('');
      setSingleTags('');
      setSingleFetchedThumb(null);
      setSingleFetchedDesc(null);
      onNotify('Link saved to library');
      onDone();
    } finally {
      setSingleSaving(false);
    }
  };

  const handleExtractBulk = () => {
    if (!bulkText.trim()) return;
    setIsExtracting(true);
    try {
      const parsed = extractFromRawText(bulkText, 'bulk_text', 'Bulk Paste');
      const rep = buildExtractionReport([parsed], existingNormalizedSet);
      setReport(rep);
    } finally {
      setIsExtracting(false);
    }
  };

  const handleExtractFiles = async (files: File[], isWhatsappTab: boolean) => {
    if (files.length === 0) return;
    setIsExtracting(true);
    try {
      const results = [];
      for (const f of files) {
        if (isWhatsappTab && f.name.toLowerCase().endsWith('.txt')) {
          const text = await f.text();
          results.push(parseWhatsAppText(text, f.name));
        } else {
          results.push(await parseUploadedFile(f));
        }
      }
      const rep = buildExtractionReport(results, existingNormalizedSet);
      setReport(rep);
    } finally {
      setIsExtracting(false);
    }
  };

  const handleExtractWhatsappPaste = () => {
    if (!whatsappPaste.trim()) return;
    setIsExtracting(true);
    try {
      const parsed = parseWhatsAppText(whatsappPaste, 'WhatsApp Pasted Chat.txt');
      const rep = buildExtractionReport([parsed], existingNormalizedSet);
      setReport(rep);
    } finally {
      setIsExtracting(false);
    }
  };

  const toggleItemSelected = (tempId: string) => {
    if (!report) return;
    setReport({
      ...report,
      items: report.items.map((item) =>
        item.tempId === tempId && item.status !== 'invalid'
          ? { ...item, selected: !item.selected }
          : item
      ),
    });
  };

  const updateItemTitle = (tempId: string, nextTitle: string) => {
    if (!report) return;
    setReport({
      ...report,
      items: report.items.map((item) =>
        item.tempId === tempId ? { ...item, title: nextTitle } : item
      ),
    });
  };

  const setSelectionMode = (mode: 'all_valid' | 'only_new' | 'none') => {
    if (!report) return;
    setReport({
      ...report,
      items: report.items.map((item) => {
        if (item.status === 'invalid') return { ...item, selected: false };
        if (mode === 'none') return { ...item, selected: false };
        if (mode === 'only_new') return { ...item, selected: item.status === 'new' };
        return { ...item, selected: true };
      }),
    });
  };

  const handleEnrichSelectedMetadata = async () => {
    if (!report) return;
    setIsEnriching(true);
    try {
      const updatedItems: ExtractionReviewItem[] = [...report.items];
      const targets = updatedItems.filter((i) => i.selected && i.normalizedUrl);
      // Concurrency-limited batching (5 at a time) to keep UI responsive
      for (let i = 0; i < targets.length; i += 5) {
        const chunk = targets.slice(i, i + 5);
        await Promise.all(
          chunk.map(async (item) => {
            try {
              const meta = await fetchRichMetadata(
                item.normalizedUrl!,
                item.platform,
                item.metadata
              );
              item.title = meta.title || item.title;
              item.description = meta.description ?? item.description;
              item.thumbnailUrl = meta.thumbnailUrl ?? item.thumbnailUrl;
              item.faviconUrl = meta.faviconUrl ?? item.faviconUrl;
              item.metadata = { ...item.metadata, ...meta.metadataPatch };
            } catch {
              // Do not fail bulk import on single metadata error
            }
          })
        );
      }

      const metadataSuccessCount = updatedItems.filter(
        (i) => i.status !== 'invalid' && (i.thumbnailUrl || i.metadata.isEmbeddable)
      ).length;
      const noPreviewCount = updatedItems.filter(
        (i) => i.status !== 'invalid' && !i.thumbnailUrl && !i.metadata.isEmbeddable
      ).length;

      setReport({
        ...report,
        items: updatedItems,
        metadataSuccessCount,
        noPreviewCount,
      });
      onNotify('Enriched metadata for selected links');
    } finally {
      setIsEnriching(false);
    }
  };

  const handleConfirmImport = async () => {
    if (!report) return;
    const toImport = report.items.filter(
      (i) => i.selected && i.status !== 'invalid' && i.normalizedUrl
    );
    if (toImport.length === 0) {
      onNotify('Select at least one valid link to import.');
      return;
    }

    setIsImporting(true);
    try {
      const tagNames = importTagsInput
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);
      const tagIds: string[] = [];
      for (const name of tagNames) {
        const tag = await getOrCreateTag(userId, name);
        tagIds.push(tag.id);
      }

      const importType =
        selectedFiles.length > 1
          ? 'multi_file'
          : toImport[0]?.sourceType ?? 'bulk_text';

      const history = await recordImportHistory({
        user_id: userId,
        import_type: importType,
        source_filename:
          selectedFiles.length > 0
            ? selectedFiles.map((f) => f.name).join(', ')
            : report.sourceSummary[0] ?? 'Bulk paste',
        total_detected: report.totalDetected,
        new_count: toImport.length,
        duplicate_count: report.duplicateCount,
        invalid_count: report.invalidCount,
        status: report.invalidCount > 0 ? 'partial' : 'completed',
      });

      await createLinksBatch(
        toImport.map((item) => ({
          userId,
          originalUrl: item.originalUrl,
          normalizedUrl: item.normalizedUrl!,
          title: item.title,
          description: item.description,
          domain: item.domain,
          faviconUrl: item.faviconUrl,
          thumbnailUrl: item.thumbnailUrl,
          platform: item.platform,
          mediaType: item.mediaType,
          sourceType: item.sourceType,
          sourceFile: item.sourceFile,
          sender: item.sender,
          sourceTimestamp: item.sourceTimestamp,
          originalContext: item.originalContext,
          folderId: importFolderId || null,
          categoryId: importCategoryId || null,
          importSessionId: history.id,
          metadata: item.metadata,
          tagIds,
        }))
      );

      onNotify(`Imported ${toImport.length} link(s) successfully`);
      setReport(null);
      setBulkText('');
      setWhatsappPaste('');
      setSelectedFiles([]);
      onDone();
    } finally {
      setIsImporting(false);
    }
  };

  return (
    <div className="flex-1 overflow-y-auto p-4 lg:p-6">
      <div className="mx-auto max-w-5xl space-y-5">
        {/* Method Tabs */}
        <div className="flex flex-wrap gap-2 border-b pb-3">
          {[
            { id: 'single', label: 'Single URL', Icon: Link2 },
            { id: 'bulk', label: 'Bulk Text', Icon: FileText },
            { id: 'documents', label: 'Document Import', Icon: Upload },
            { id: 'whatsapp', label: 'WhatsApp Export', Icon: MessageSquare },
          ].map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                setTab(id as AddLinksTab);
                setReport(null);
              }}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium transition',
                tab === id
                  ? 'bg-primary text-primary-foreground'
                  : 'border bg-card hover:bg-muted'
              )}
            >
              <Icon className="h-3.5 w-3.5" />
              {label}
            </button>
          ))}
        </div>

        {/* TAB 1: SINGLE URL */}
        {tab === 'single' && (
          <form
            onSubmit={handleSaveSingle}
            className="space-y-4 rounded-xl border bg-card p-5"
          >
            <div>
              <label className="mb-1.5 block text-xs font-semibold">
                Paste URL
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  required
                  placeholder="https://www.youtube.com/watch?v=... or any link"
                  value={singleUrl}
                  onChange={(e) => {
                    setSingleUrl(e.target.value);
                    setSingleFetchedThumb(null);
                    setSingleFetchedDesc(null);
                  }}
                  className="flex-1 rounded-lg border bg-background px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-primary/30"
                />
                <button
                  type="button"
                  disabled={!singleParsed?.isValid || singleMetaLoading}
                  onClick={() => void handleFetchSinglePreview()}
                  className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium hover:bg-muted disabled:opacity-40"
                >
                  {singleMetaLoading ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="h-3.5 w-3.5" />
                  )}
                  Fetch Preview
                </button>
              </div>

              {singleParsed && (
                <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                  {singleParsed.isValid ? (
                    <>
                      <PlatformBadge platform={singleParsed.platform} />
                      <span className="text-muted-foreground">
                        Normalized: {singleParsed.normalizedUrl}
                      </span>
                      {singleIsDuplicate && (
                        <span className="inline-flex items-center gap-1 rounded bg-amber-500/15 px-2 py-0.5 font-medium text-amber-600 dark:text-amber-400">
                          <AlertCircle className="h-3 w-3" /> Already in library
                        </span>
                      )}
                    </>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-destructive">
                      <XCircle className="h-3.5 w-3.5" /> {singleParsed.error}
                    </span>
                  )}
                </div>
              )}
            </div>

            {(singleFetchedThumb || singleParsed?.thumbnailUrl) && (
              <div className="overflow-hidden rounded-lg border bg-muted/30 sm:flex">
                <img
                  src={singleFetchedThumb ?? singleParsed?.thumbnailUrl ?? ''}
                  alt="Preview"
                  className="h-36 w-full object-cover sm:w-56"
                />
                <div className="p-3 text-xs">
                  <div className="font-semibold">
                    {singleTitle || singleParsed?.fallbackTitle}
                  </div>
                  {singleFetchedDesc && (
                    <p className="mt-1 line-clamp-3 text-muted-foreground">
                      {singleFetchedDesc}
                    </p>
                  )}
                </div>
              </div>
            )}

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium">Title (optional)</label>
                <input
                  placeholder={singleParsed?.fallbackTitle || 'Auto-detected title'}
                  value={singleTitle}
                  onChange={(e) => setSingleTitle(e.target.value)}
                  className="w-full rounded-lg border bg-background px-3 py-2 text-xs outline-none focus:ring-1 focus:ring-primary"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">
                  Tags (comma-separated)
                </label>
                <input
                  placeholder="iot, drone, tutorial"
                  value={singleTags}
                  onChange={(e) => setSingleTags(e.target.value)}
                  className="w-full rounded-lg border bg-background px-3 py-2 text-xs outline-none focus:ring-1 focus:ring-primary"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Folder</label>
                <select
                  value={singleFolderId}
                  onChange={(e) => setSingleFolderId(e.target.value)}
                  className="w-full rounded-lg border bg-background px-3 py-2 text-xs"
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
                <label className="mb-1 block text-xs font-medium">Category</label>
                <select
                  value={singleCategoryId}
                  onChange={(e) => setSingleCategoryId(e.target.value)}
                  className="w-full rounded-lg border bg-background px-3 py-2 text-xs"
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

            <div>
              <label className="mb-1 block text-xs font-medium">Personal Notes</label>
              <textarea
                rows={3}
                placeholder="Why are you saving this link?"
                value={singleNotes}
                onChange={(e) => setSingleNotes(e.target.value)}
                className="w-full rounded-lg border bg-background p-2.5 text-xs outline-none focus:ring-1 focus:ring-primary"
              />
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={!singleParsed?.isValid || singleSaving}
                className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50"
              >
                {singleSaving ? 'Saving…' : 'Save Link'}
              </button>
            </div>
          </form>
        )}

        {/* TAB 2: BULK TEXT */}
        {tab === 'bulk' && !report && (
          <div className="space-y-3 rounded-xl border bg-card p-5">
            <h3 className="text-sm font-semibold">Bulk Text & Mixed Content Extractor</h3>
            <p className="text-xs text-muted-foreground">
              Paste URLs separated by spaces, commas, newlines, or mixed inside ordinary notes and messages. Surrounding text is preserved as context.
            </p>
मेरा नाम तोसिफ है।            <textarea
              rows={10}
              placeholder="Paste anything containing links here…"
              value={bulkText}
              onChange={(e) => setBulkText(e.target.value)}
              className="w-full rounded-lg border bg-background p-3 font-mono text-xs outline-none focus:ring-2 focus:ring-primary/30"
            />
            <div className="flex justify-end">
              <button
                type="button"
                disabled={!bulkText.trim() || isExtracting}
                onClick={handleExtractBulk}
                className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground disabled:opacity-50"
              >
                {isExtracting ? 'Extracting…' : 'Extract & Review Links'}
              </button>
            </div>
          </div>
        )}

        {/* TAB 3: DOCUMENT IMPORT */}
        {tab === 'documents' && !report && (
          <div className="space-y-4 rounded-xl border bg-card p-5">
            <div>
              <h3 className="text-sm font-semibold">Multi-File Document Import</h3>
              <p className="text-xs text-muted-foreground">
                Supports TXT, DOCX (including embedded Word hyperlinks), PDF (text + link annotations), HTML (including browser bookmarks), Markdown, and CSV.
              </p>
            </div>

            <label
              onDragOver={(e) => {
                e.preventDefault();
                setIsDraggingFiles(true);
              }}
              onDragLeave={() => setIsDraggingFiles(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDraggingFiles(false);
                const dropped = Array.from(e.dataTransfer.files);
                setSelectedFiles(dropped);
              }}
              className={cn(
                'flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed p-8 text-center transition',
                isDraggingFiles
                  ? 'border-primary bg-primary/5'
                  : 'border-border hover:border-primary/50'
              )}
            >
              <Upload className="mb-2 h-8 w-8 text-muted-foreground" />
              <span className="text-sm font-medium">
                Drop one or more documents here, or click to browse
              </span>
              <span className="mt-1 text-xs text-muted-foreground">
                .txt, .docx, .pdf, .html, .md, .csv
              </span>
              <input
                type="file"
                multiple
                accept=".txt,.docx,.pdf,.html,.htm,.md,.markdown,.csv"
                onChange={(e) => setSelectedFiles(Array.from(e.target.files ?? []))}
                className="hidden"
              />
            </label>

            {selectedFiles.length > 0 && (
              <div className="space-y-2">
                <div className="text-xs font-medium">
                  Selected files ({selectedFiles.length}):
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {selectedFiles.map((f) => (
                    <span
                      key={f.name}
                      className="rounded-md border bg-muted/50 px-2.5 py-1 text-xs"
                    >
                      {f.name} ({Math.max(1, Math.round(f.size / 1024))} KB)
                    </span>
                  ))}
                </div>
                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={isExtracting}
                    onClick={() => void handleExtractFiles(selectedFiles, false)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground disabled:opacity-50"
                  >
                    {isExtracting ? 'Parsing Documents…' : 'Extract Links from Files'}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 4: WHATSAPP CHAT EXPORT */}
        {tab === 'whatsapp' && !report && (
          <div className="space-y-4 rounded-xl border bg-card p-5">
            <div>
              <h3 className="text-sm font-semibold">WhatsApp Chat Export Importer</h3>
              <p className="text-xs text-muted-foreground">
                Supports Android and iOS WhatsApp `.txt` exports across 12h/24h and DD/MM or MM/DD date formats. Automatically preserves sender, timestamp, associated multiline message, and source filename while ignoring messages without URLs.
              </p>
            </div>

            <div className="grid gap-4 lg:grid-cols-2">
              <div className="space-y-2">
                <label className="block text-xs font-medium">
                  Upload WhatsApp `.txt` export file(s)
                </label>
                <input
                  type="file"
                  multiple
                  accept=".txt"
                  onChange={(e) => {
                    const files = Array.from(e.target.files ?? []);
                    setSelectedFiles(files);
                  }}
                  className="w-full rounded-lg border bg-background p-2 text-xs"
                />
                {selectedFiles.length > 0 && (
                  <button
                    type="button"
                    disabled={isExtracting}
                    onClick={() => void handleExtractFiles(selectedFiles, true)}
                    className="rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground"
                  >
                    {isExtracting ? 'Parsing Chat…' : `Parse ${selectedFiles.length} Chat File(s)`}
                  </button>
                )}
              </div>

              <div className="space-y-2">
                <label className="block text-xs font-medium">
                  Or paste WhatsApp exported text directly
                </label>
                <textarea
                  rows={6}
                  placeholder="[12/04/2025, 14:32:10] Alex: Check this drone tutorial https://youtu.be/dQw4w9WgXcQ"
                  value={whatsappPaste}
                  onChange={(e) => setWhatsappPaste(e.target.value)}
                  className="w-full rounded-lg border bg-background p-2.5 font-mono text-xs outline-none focus:ring-1 focus:ring-primary"
                />
                <button
                  type="button"
                  disabled={!whatsappPaste.trim() || isExtracting}
                  onClick={handleExtractWhatsappPaste}
                  className="rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground disabled:opacity-50"
                >
                  Parse Pasted Chat
                </button>
              </div>
            </div>
          </div>
        )}

        {/* UNIFIED IMPORT REVIEW STAGE */}
        {report && (
          <div className="space-y-4 rounded-xl border bg-card p-5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-3">
              <div>
                <h3 className="text-base font-semibold">Import Review</h3>
                <p className="text-xs text-muted-foreground">
                  Source: {report.sourceSummary.join(' · ')}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={isEnriching}
                  onClick={() => void handleEnrichSelectedMetadata()}
                  className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium hover:bg-muted disabled:opacity-50"
                >
                  {isEnriching ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="h-3.5 w-3.5" />
                  )}
                  Fetch Metadata
                </button>
                <button
                  type="button"
                  onClick={() => setReport(null)}
                  className="rounded-lg border px-3 py-1.5 text-xs font-medium hover:bg-muted"
                >
                  Cancel
                </button>
              </div>
            </div>

            {/* Summary Badges */}
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-6">
              <div className="rounded-lg border p-2.5 text-xs">
                <div className="text-muted-foreground">Total Detected</div>
                <div className="text-lg font-bold">{report.totalDetected}</div>
              </div>
              <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-2.5 text-xs">
                <div className="text-emerald-700 dark:text-emerald-400">New Links</div>
                <div className="text-lg font-bold text-emerald-600">{report.newCount}</div>
              </div>
              <div className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-2.5 text-xs">
                <div className="text-amber-700 dark:text-amber-400">Duplicates</div>
                <div className="text-lg font-bold text-amber-600">{report.duplicateCount}</div>
              </div>
              <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-2.5 text-xs">
                <div className="text-destructive">Invalid</div>
                <div className="text-lg font-bold text-destructive">{report.invalidCount}</div>
              </div>
              <div className="rounded-lg border p-2.5 text-xs">
                <div className="text-muted-foreground">With Preview</div>
                <div className="text-lg font-bold">{report.metadataSuccessCount}</div>
              </div>
              <div className="rounded-lg border p-2.5 text-xs">
                <div className="text-muted-foreground">No Preview</div>
                <div className="text-lg font-bold">{report.noPreviewCount}</div>
              </div>
            </div>

            {report.warnings.length > 0 && (
              <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-700 dark:text-amber-300">
                {report.warnings.map((w, idx) => (
                  <div key={idx}>{w}</div>
                ))}
              </div>
            )}

            {/* Assignment & Selection Controls */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-muted/40 p-3 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSelectionMode('all_valid')}
                  className="rounded border bg-background px-2.5 py-1 hover:bg-muted"
                >
                  Select All Valid
                </button>
                <button
                  type="button"
                  onClick={() => setSelectionMode('only_new')}
                  className="rounded border bg-background px-2.5 py-1 hover:bg-muted"
                >
                  Deselect Duplicates
                </button>
                <button
                  type="button"
                  onClick={() => setSelectionMode('none')}
                  className="rounded border bg-background px-2.5 py-1 hover:bg-muted"
                >
                  Deselect All
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex items-center gap-1">
                  <Folder className="h-3.5 w-3.5 text-muted-foreground" />
                  <select
                    value={importFolderId}
                    onChange={(e) => setImportFolderId(e.target.value)}
                    className="rounded border bg-background px-2 py-1 text-xs"
                  >
                    <option value="">Folder: Unfiled</option>
                    {folders.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.name}
                      </option>
                    ))}
                  </select>
                </div>

                <select
                  value={importCategoryId}
                  onChange={(e) => setImportCategoryId(e.target.value)}
                  className="rounded border bg-background px-2 py-1 text-xs"
                >
                  <option value="">Category: None</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>

                <div className="inline-flex items-center gap-1">
                  <Tag className="h-3.5 w-3.5 text-muted-foreground" />
                  <input
                    placeholder="Tags (comma-sep)"
                    value={importTagsInput}
                    onChange={(e) => setImportTagsInput(e.target.value)}
                    className="w-36 rounded border bg-background px-2 py-1 text-xs"
                  />
                </div>
              </div>
            </div>

            {/* Review Items List (Auto-loads 30 thumbnails & maintains 30 ahead on scroll) */}
            <div className="flex items-center justify-between text-[11px] text-muted-foreground">
              <span>
                {autoPreviewActive
                  ? 'Auto-loading thumbnails & metadata for 30 review links…'
                  : `Auto-loaded up to ${PREVIEW_STACK_SIZE} previews on review stack`}
              </span>
              <span>Scroll to preload more</span>
            </div>
            <div
              onScroll={(e) => {
                const el = e.currentTarget;
                const maxScroll = Math.max(1, el.scrollHeight - el.clientHeight);
                const ratio = Math.min(1, Math.max(0, el.scrollTop / maxScroll));
                const nextAnchor = Math.floor(
                  ratio * Math.max(0, report.items.length - 1)
                );
                setReviewAnchorIndex(nextAnchor);
              }}
              className="max-h-[420px] space-y-2 overflow-y-auto pr-1"
            >
              {report.items.map((item) => (
                <div
                  key={item.tempId}
                  className={cn(
                    'flex items-start gap-3 rounded-lg border p-3 text-xs',
                    item.status === 'invalid' && 'border-destructive/30 bg-destructive/5',
                    item.status === 'duplicate' && 'border-amber-500/30 bg-amber-500/5'
                  )}
                >
                  <input
                    type="checkbox"
                    disabled={item.status === 'invalid'}
                    checked={item.selected}
                    onChange={() => toggleItemSelected(item.tempId)}
                    className="mt-1"
                  />

                  {/* Review Thumbnail Preview */}
                  {item.status !== 'invalid' && (
                    <div className="relative h-16 w-24 shrink-0 overflow-hidden rounded-md border bg-muted/50 flex items-center justify-center">
                      {item.thumbnailUrl ? (
                        <>
                          <img
                            src={item.thumbnailUrl}
                            alt={item.title}
                            loading="lazy"
                            className="h-full w-full object-cover"
                          />
                          {(item.platform === 'youtube' ||
                            item.mediaType === 'video' ||
                            item.mediaType === 'reel') && (
                            <span className="absolute inset-0 flex items-center justify-center bg-black/20">
                              <Play className="h-4 w-4 fill-white text-white drop-shadow" />
                            </span>
                          )}
                        </>
                      ) : item.faviconUrl ? (
                        <img
                          src={item.faviconUrl}
                          alt=""
                          loading="lazy"
                          className="h-5 w-5 rounded"
                        />
                      ) : (
                        <Globe className="h-5 w-5 text-muted-foreground" />
                      )}
                    </div>
                  )}

                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      {item.status === 'new' && (
                        <span className="inline-flex items-center gap-1 rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">
                          <CheckCircle2 className="h-3 w-3" /> NEW
                        </span>
                      )}
                      {item.status === 'duplicate' && (
                        <span className="inline-flex items-center gap-1 rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-400">
                          DUPLICATE (
                          {item.duplicateReason === 'existing_library'
                            ? 'In library'
                            : 'In batch'}
                          )
                        </span>
                      )}
                      {item.status === 'invalid' && (
                        <span className="inline-flex items-center gap-1 rounded bg-destructive/15 px-1.5 py-0.5 text-[10px] font-semibold text-destructive">
                          INVALID: {item.error}
                        </span>
                      )}
                      <PlatformBadge platform={item.platform} />
                      {item.sender && (
                        <span className="text-[11px] font-medium text-primary">
                          From: {item.sender}
                        </span>
                      )}
                    </div>

                    {item.status !== 'invalid' && (
                      <input
                        value={item.title}
                        onChange={(e) => updateItemTitle(item.tempId, e.target.value)}
                        className="w-full rounded border bg-background px-2 py-1 text-xs font-medium"
                        aria-label="Edit extracted link title"
                      />
                    )}

                    <div className="break-all text-[11px] text-muted-foreground">
                      {item.originalUrl}
                    </div>

                    {item.originalContext && (
                      <div className="line-clamp-2 rounded bg-muted/50 p-1.5 text-[11px] text-muted-foreground">
                        {item.originalContext}
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>

            <div className="flex items-center justify-between border-t pt-3">
              <span className="text-xs text-muted-foreground">
                {report.items.filter((i) => i.selected).length} link(s) ready to import
              </span>
              <button
                type="button"
                disabled={
                  isImporting || report.items.filter((i) => i.selected).length === 0
                }
                onClick={() => void handleConfirmImport()}
                className="rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50"
              >
                {isImporting
                  ? 'Importing…'
                  : `Import ${report.items.filter((i) => i.selected).length} Selected Links`}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
