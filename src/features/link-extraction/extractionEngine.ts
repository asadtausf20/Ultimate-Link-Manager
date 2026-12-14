import type { LinkMetadata, MediaType, PlatformType, SourceType } from '@/types/domain';
import type { ExtractedCandidate, ParsedDocumentResult } from './documentParsers';
import {
  parseCsvText,
  parseHtmlContent,
  parseMarkdownText,
  parsePlainText,
  parseWhatsAppText,
} from './documentParsers';
import { normalizeUrl } from './urlUtils';

export type ExtractedItemStatus = 'new' | 'duplicate' | 'invalid';

export interface ExtractionReviewItem {
  tempId: string;
  selected: boolean;
  status: ExtractedItemStatus;
  duplicateReason?: 'existing_library' | 'within_batch';
  originalUrl: string;
  normalizedUrl: string | null;
  title: string;
  description: string | null;
  domain: string;
  platform: PlatformType;
  mediaType: MediaType;
  thumbnailUrl: string | null;
  faviconUrl: string | null;
  metadata: LinkMetadata;
  sourceType: SourceType;
  sourceFile: string | null;
  sender: string | null;
  sourceTimestamp: string | null;
  originalContext: string;
  error?: string;
}

export interface ExtractionReport {
  items: ExtractionReviewItem[];
  totalDetected: number;
  newCount: number;
  duplicateCount: number;
  invalidCount: number;
  metadataSuccessCount: number;
  noPreviewCount: number;
  warnings: string[];
  sourceSummary: string[];
}

export function extractFromRawText(
  text: string,
  mode: 'single' | 'bulk_text' | 'whatsapp' | 'html' | 'markdown' | 'csv' | 'txt' = 'bulk_text',
  sourceLabel = 'Pasted text'
): ParsedDocumentResult {
  switch (mode) {
    case 'whatsapp':
      return parseWhatsAppText(text, sourceLabel);
    case 'html':
      return parseHtmlContent(text, sourceLabel);
    case 'markdown':
      return parseMarkdownText(text, sourceLabel);
    case 'csv':
      return parseCsvText(text, sourceLabel);
    case 'single':
    case 'bulk_text':
    case 'txt':
    default:
      return parsePlainText(text, sourceLabel, mode === 'single' ? 'single' : 'bulk_text');
  }
}

/**
 * Runs the unified 13-step extraction pipeline across one or more parsed document results.
 * Never silently discards invalid URLs or duplicates; exposes them transparently for review.
 */
export function buildExtractionReport(
  parsedResults: ParsedDocumentResult[],
  existingNormalizedUrls: Set<string>
): ExtractionReport {
  const items: ExtractionReviewItem[] = [];
  const batchSeen = new Set<string>();
  const warnings: string[] = [];
  const sourceSummary: string[] = [];

  let newCount = 0;
  let duplicateCount = 0;
  let invalidCount = 0;
  let metadataSuccessCount = 0;
  let noPreviewCount = 0;

  let counter = 0;

  for (const res of parsedResults) {
    sourceSummary.push(`${res.sourceFile} (${res.detectedFormat})`);
    warnings.push(...res.warnings.map((w) => `${res.sourceFile}: ${w}`));

    for (const candidate of res.candidates) {
      counter++;
      const reviewItem = evaluateCandidate(
        candidate,
        counter,
        existingNormalizedUrls,
        batchSeen
      );
      items.push(reviewItem);

      if (reviewItem.status === 'new') {
        newCount++;
        if (reviewItem.normalizedUrl) {
          batchSeen.add(reviewItem.normalizedUrl);
        }
      } else if (reviewItem.status === 'duplicate') {
        duplicateCount++;
      } else {
        invalidCount++;
      }

      if (reviewItem.status !== 'invalid') {
        if (reviewItem.thumbnailUrl || reviewItem.metadata.isEmbeddable) {
          metadataSuccessCount++;
        } else {
          noPreviewCount++;
        }
      }
    }
  }

  return {
    items,
    totalDetected: items.length,
    newCount,
    duplicateCount,
    invalidCount,
    metadataSuccessCount,
    noPreviewCount,
    warnings,
    sourceSummary,
  };
}

function evaluateCandidate(
  candidate: ExtractedCandidate,
  seq: number,
  existingNormalizedUrls: Set<string>,
  batchSeen: Set<string>
): ExtractionReviewItem {
  const parsed = normalizeUrl(candidate.rawUrl);
  const tempId = `ext-${seq}-${Math.random().toString(36).slice(2, 7)}`;

  if (!parsed.isValid || !parsed.normalizedUrl) {
    return {
      tempId,
      selected: false,
      status: 'invalid',
      originalUrl: candidate.rawUrl,
      normalizedUrl: null,
      title: candidate.anchorText || candidate.rawUrl,
      description: null,
      domain: parsed.domain || 'invalid',
      platform: 'website',
      mediaType: 'webpage',
      thumbnailUrl: null,
      faviconUrl: null,
      metadata: {},
      sourceType: candidate.sourceType,
      sourceFile: candidate.sourceFile === 'Pasted text' ? null : candidate.sourceFile,
      sender: candidate.sender ?? null,
      sourceTimestamp: candidate.sourceTimestamp ?? null,
      originalContext: candidate.context,
      error: parsed.error ?? 'Invalid URL',
    };
  }

  const isExistingDup = existingNormalizedUrls.has(parsed.normalizedUrl);
  const isBatchDup = batchSeen.has(parsed.normalizedUrl);
  const status: ExtractedItemStatus = isExistingDup || isBatchDup ? 'duplicate' : 'new';

  const bestTitle =
    candidate.anchorText && candidate.anchorText.length > 1
      ? candidate.anchorText
      : parsed.fallbackTitle;

  return {
    tempId,
    selected: status === 'new',
    status,
    duplicateReason: isExistingDup
      ? 'existing_library'
      : isBatchDup
      ? 'within_batch'
      : undefined,
    originalUrl: candidate.rawUrl,
    normalizedUrl: parsed.normalizedUrl,
    title: bestTitle,
    description: null,
    domain: parsed.domain,
    platform: parsed.platform,
    mediaType: parsed.mediaType,
    thumbnailUrl: parsed.thumbnailUrl,
    faviconUrl: parsed.faviconUrl,
    metadata: parsed.metadata,
    sourceType: candidate.sourceType,
    sourceFile: candidate.sourceFile === 'Pasted text' ? null : candidate.sourceFile,
    sender: candidate.sender ?? null,
    sourceTimestamp: candidate.sourceTimestamp ?? null,
    originalContext: candidate.context,
  };
}
