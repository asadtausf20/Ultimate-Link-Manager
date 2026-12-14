import { useEffect, useMemo, useRef, useState } from 'react';
import type { LinkMetadata, LinkRecord, PlatformType } from '@/types/domain';
import { updateLink } from '@/database/repository';
import { fetchRichMetadata, type FetchedMetadataResult } from './metadataService';

export const PREVIEW_STACK_SIZE = 30;
const PREFETCH_CONCURRENCY = 3;

/**
 * Bounded rolling stack of up to `PREVIEW_STACK_SIZE` (30) decoded Image previews
 * so scrolling through video/media cards shows thumbnails instantaneously without
 * unbounded memory growth.
 */
class RollingThumbnailStack {
  private readonly maxSize: number;
  private readonly stack = new Map<string, HTMLImageElement | null>();

  constructor(maxSize = PREVIEW_STACK_SIZE) {
    this.maxSize = maxSize;
  }

  warm(urls: Array<string | null | undefined>): number {
    let newlyWarmed = 0;
    for (const rawUrl of urls) {
      if (!rawUrl) continue;
      if (this.stack.has(rawUrl)) {
        // Refresh recency position on stack
        const existing = this.stack.get(rawUrl) ?? null;
        this.stack.delete(rawUrl);
        this.stack.set(rawUrl, existing);
        continue;
      }

      if (this.stack.size >= this.maxSize) {
        const oldestKey = this.stack.keys().next().value;
        if (oldestKey) this.stack.delete(oldestKey);
      }

      let img: HTMLImageElement | null = null;
      if (typeof Image !== 'undefined') {
        img = new Image();
        img.decoding = 'async';
        img.src = rawUrl;
      }
      this.stack.set(rawUrl, img);
      newlyWarmed++;
    }
    return newlyWarmed;
  }

  size(): number {
    return this.stack.size;
  }

  has(url: string): boolean {
    return this.stack.has(url);
  }

  keys(): string[] {
    return Array.from(this.stack.keys());
  }

  clear(): void {
    this.stack.clear();
  }
}

export const thumbnailStack = new RollingThumbnailStack(PREVIEW_STACK_SIZE);

export interface PrefetchCandidate {
  id: string;
  url: string;
  platform: PlatformType;
  isVideoLike: boolean;
  thumbnailUrl: string | null;
  metadata: LinkMetadata;
}

/**
 * Computes the rolling 30-item window starting at `anchorIndex`,
 * prioritizing video/reel/short items first for metadata fetching.
 */
export function selectRollingPreviewWindow<T extends PrefetchCandidate>(
  items: T[],
  anchorIndex: number,
  stackSize = PREVIEW_STACK_SIZE
): T[] {
  if (items.length === 0) return [];
  const safeStart = Math.max(0, Math.min(anchorIndex, items.length - 1));
  const slice = items.slice(safeStart, safeStart + stackSize);
  // Warm already-known thumbnails immediately
  thumbnailStack.warm(slice.map((item) => item.thumbnailUrl));
  return slice;
}

export async function runBoundedMetadataBatch<T extends PrefetchCandidate>(
  windowItems: T[],
  attemptedIds: Set<string>,
  onResolved: (item: T, result: FetchedMetadataResult) => Promise<void> | void,
  signal?: AbortSignal
): Promise<number> {
  // Prioritize video/reel/short items inside the 30-item window
  const pending = windowItems
    .filter(
      (item) =>
        !attemptedIds.has(item.id) &&
        item.metadata?.metadataStatus !== 'fetched'
    )
    .sort((a, b) => Number(b.isVideoLike) - Number(a.isVideoLike));

  if (pending.length === 0) return 0;

  let cursor = 0;
  let processed = 0;

  const worker = async () => {
    while (cursor < pending.length) {
      if (signal?.aborted) return;
      const idx = cursor++;
      const item = pending[idx];
      if (!item || attemptedIds.has(item.id)) continue;

      attemptedIds.add(item.id);
      try {
        const res = await fetchRichMetadata(item.url, item.platform, item.metadata);
        if (signal?.aborted) return;
        if (res.thumbnailUrl) {
          thumbnailStack.warm([res.thumbnailUrl]);
        }
        await onResolved(item, res);
        processed++;
      } catch {
        // Keep scrolling smooth if a single metadata request fails
      }
    }
  };

  const workers = Array.from(
    { length: Math.min(PREFETCH_CONCURRENCY, pending.length) },
    () => worker()
  );
  await Promise.all(workers);
  return processed;
}

/**
 * Hook for library views (Visual Board, Grid, List, Media Feed, Detailed Preview):
 * Always maintains a 30-link rolling preview & metadata stack as the user scrolls.
 */
export function useViewportMetadataPrefetch(
  links: LinkRecord[],
  anchorIndex: number
): {
  windowCount: number;
  stackLoadedCount: number;
  isPrefetching: boolean;
} {
  const attemptedRef = useRef<Set<string>>(new Set());
  const [isPrefetching, setIsPrefetching] = useState(false);
  const [stackTick, setStackTick] = useState(0);

  const windowLinks = useMemo(() => {
    const candidates: Array<PrefetchCandidate & { record: LinkRecord }> = links.map(
      (l) => ({
        id: l.id,
        url: l.original_url,
        platform: l.platform,
        isVideoLike:
          l.platform === 'youtube' ||
          l.platform === 'instagram' ||
          l.media_type === 'video' ||
          l.media_type === 'reel' ||
          l.media_type === 'short',
        thumbnailUrl: l.thumbnail_url,
        metadata: l.metadata,
        record: l,
      })
    );
    return selectRollingPreviewWindow(candidates, anchorIndex, PREVIEW_STACK_SIZE);
  }, [links, anchorIndex]);

  useEffect(() => {
    if (windowLinks.length === 0) return;

    const controller = new AbortController();
    const needsFetch = windowLinks.some(
      (w) =>
        !attemptedRef.current.has(w.id) &&
        w.metadata?.metadataStatus !== 'fetched'
    );

    if (!needsFetch) {
      setStackTick((t) => t + 1);
      return;
    }

    setIsPrefetching(true);
    void runBoundedMetadataBatch(
      windowLinks,
      attemptedRef.current,
      async (item, res) => {
        const rec = item.record;
        const hasNewMeta =
          Boolean(res.title && res.title !== rec.title) ||
          Boolean(res.description && !rec.description) ||
          Boolean(res.thumbnailUrl && !rec.thumbnail_url) ||
          res.status === 'fetched';

        if (hasNewMeta) {
          await updateLink(rec.id, {
            title: res.title || rec.title,
            description: res.description ?? rec.description,
            thumbnail_url: res.thumbnailUrl ?? rec.thumbnail_url,
            favicon_url: res.faviconUrl ?? rec.favicon_url,
            metadata: {
              ...rec.metadata,
              ...res.metadataPatch,
            },
          });
        }
        setStackTick((t) => t + 1);
      },
      controller.signal
    ).finally(() => {
      if (!controller.signal.aborted) {
        setIsPrefetching(false);
      }
    });

    return () => {
      controller.abort();
    };
  }, [windowLinks]);

  const stackLoadedCount = useMemo(() => {
    void stackTick;
    return windowLinks.filter(
      (w) =>
        Boolean(w.thumbnailUrl) ||
        w.metadata?.metadataStatus === 'fetched' ||
        w.metadata?.isEmbeddable
    ).length;
  }, [windowLinks, stackTick]);

  return {
    windowCount: windowLinks.length,
    stackLoadedCount,
    isPrefetching,
  };
}
