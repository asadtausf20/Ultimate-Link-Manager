import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  PREVIEW_STACK_SIZE,
  runBoundedMetadataBatch,
  selectRollingPreviewWindow,
  thumbnailStack,
  type PrefetchCandidate,
} from '@/services/metadata/previewPrefetchStack';
import * as metadataService from '@/services/metadata/metadataService';

function makeCandidate(i: number, isVideoLike = false): PrefetchCandidate {
  return {
    id: `item-${i}`,
    url: `https://example.com/item/${i}`,
    platform: isVideoLike ? 'youtube' : 'website',
    isVideoLike,
    thumbnailUrl: `https://i.ytimg.com/vi/vid${i}/hqdefault.jpg`,
    metadata: {},
  };
}

describe('Rolling 30-Preview & Metadata Prefetch Stack', () => {
  beforeEach(() => {
    thumbnailStack.clear();
    vi.restoreAllMocks();
  });

  it('always maintains a 30-link rolling preview window and bounded 30-thumbnail stack on scroll', () => {
    const items = Array.from({ length: 100 }, (_, i) => makeCandidate(i, i % 2 === 0));

    // Initial load at index 0 -> 30 items [0..29]
    const win0 = selectRollingPreviewWindow(items, 0);
    expect(win0).toHaveLength(PREVIEW_STACK_SIZE);
    expect(win0[0].id).toBe('item-0');
    expect(win0[29].id).toBe('item-29');
    expect(thumbnailStack.size()).toBe(30);

    // Scroll to index 25 -> 30 items [25..54], stack stays bounded at 30
    const win25 = selectRollingPreviewWindow(items, 25);
    expect(win25).toHaveLength(30);
    expect(win25[0].id).toBe('item-25');
    expect(win25[29].id).toBe('item-54');
    expect(thumbnailStack.size()).toBe(30);
    expect(thumbnailStack.has('https://i.ytimg.com/vi/vid54/hqdefault.jpg')).toBe(true);
    expect(thumbnailStack.has('https://i.ytimg.com/vi/vid0/hqdefault.jpg')).toBe(false);
  });

  it('prioritizes video items inside the 30-link window and deduplicates attempted fetches', async () => {
    const items: PrefetchCandidate[] = [
      makeCandidate(0, false),
      makeCandidate(1, true),
      makeCandidate(2, false),
      makeCandidate(3, true),
    ];

    const callOrder: string[] = [];
    vi.spyOn(metadataService, 'fetchRichMetadata').mockImplementation(async (url) => {
      callOrder.push(url);
      return {
        title: `Fetched ${url}`,
        thumbnailUrl: 'https://i.ytimg.com/vi/demo/hqdefault.jpg',
        metadataPatch: { metadataStatus: 'fetched' },
        status: 'fetched',
      };
    });

    const attempted = new Set<string>();
    const resolvedTitles: string[] = [];

    const count1 = await runBoundedMetadataBatch(items, attempted, (item, res) => {
      if (res.title) resolvedTitles.push(res.title);
      item.metadata.metadataStatus = 'fetched';
    });

    expect(count1).toBe(4);
    expect(resolvedTitles).toHaveLength(4);
    // Videos (item/1 and item/3) should be started ahead of non-video items
    expect(callOrder.slice(0, 2).every((u) => u.endsWith('/1') || u.endsWith('/3'))).toBe(
      true
    );

    // Second run over the same window should not re-fetch already attempted items
    const count2 = await runBoundedMetadataBatch(items, attempted, () => {});
    expect(count2).toBe(0);
  });
});
