import { describe, expect, it } from 'vitest';
import {
  cleanUrlToken,
  detectUrlTokensInText,
  normalizeUrl,
} from '@/features/link-extraction/urlUtils';
import {
  buildExtractionReport,
  extractFromRawText,
} from '@/features/link-extraction/extractionEngine';

describe('URL Cleaning, Detection & Normalization', () => {
  it('cleans surrounding punctuation while preserving balanced parentheses', () => {
    expect(cleanUrlToken('(https://example.com/docs).')).toBe(
      'https://example.com/docs'
    );
    expect(
      cleanUrlToken('https://en.wikipedia.org/wiki/Drone_(disambiguation),')
    ).toBe('https://en.wikipedia.org/wiki/Drone_(disambiguation)');
    expect(cleanUrlToken('"https://github.com/openai/whisper"!')).toBe(
      'https://github.com/openai/whisper'
    );
  });

  it('extracts multiple URLs from messy mixed text', () => {
    const raw = `
      Hey check https://youtu.be/abc123XYZ?si=tracking99, and also
      www.github.com/vercel/next.js; plus this paper: (https://arxiv.org/abs/2401.00001).
      Notes without links are ignored.
    `;
    const tokens = detectUrlTokensInText(raw);
    expect(tokens.map((t) => t.cleaned)).toEqual([
      'https://youtu.be/abc123XYZ?si=tracking99',
      'www.github.com/vercel/next.js',
      'https://arxiv.org/abs/2401.00001',
    ]);
  });

  it('normalizes equivalent YouTube & X URLs while preserving meaningful query params', () => {
    const ytShort = normalizeUrl('https://youtu.be/dQw4w9WgXcQ?si=sharetoken&t=42');
    const ytFull = normalizeUrl(
      'https://m.youtube.com/watch?v=dQw4w9WgXcQ&t=42&utm_source=twitter'
    );

    expect(ytShort.isValid).toBe(true);
    expect(ytFull.isValid).toBe(true);
    expect(ytShort.normalizedUrl).toBe('https://www.youtube.com/watch?t=42&v=dQw4w9WgXcQ');
    expect(ytFull.normalizedUrl).toBe(ytShort.normalizedUrl);
    expect(ytShort.platform).toBe('youtube');
    expect(ytShort.metadata.youtubeVideoId).toBe('dQw4w9WgXcQ');

    const xOld = normalizeUrl('https://twitter.com/nasa/status/123456?s=20');
    const xNew = normalizeUrl('https://x.com/nasa/status/123456?s=20');
    expect(xOld.normalizedUrl).toBe(xNew.normalizedUrl);
    expect(xNew.platform).toBe('x');
    expect(xNew.metadata.xUsername).toBe('nasa');
    expect(xNew.metadata.xPostId).toBe('123456');
  });

  it('blocks private IP, localhost, and unsafe protocol URLs (SSRF guard)', () => {
    expect(normalizeUrl('http://localhost:3000/admin').isValid).toBe(false);
    expect(normalizeUrl('http://127.0.0.1/secret').isValid).toBe(false);
    expect(normalizeUrl('http://169.254.169.254/latest/meta-data').isValid).toBe(false);
    expect(normalizeUrl('http://192.168.1.10/router').isValid).toBe(false);
    expect(normalizeUrl('javascript:alert(1)').isValid).toBe(false);
  });

  it('detects existing library duplicates, within-batch duplicates, and invalid URLs without dropping them', () => {
    const existing = new Set(['https://github.com/facebook/react']);
    const parsed = extractFromRawText(
      `
      https://github.com/facebook/react?utm_source=newsletter
      https://www.instagram.com/reel/C8abc123XYZ/?igsh=foo
      https://www.instagram.com/reel/C8abc123XYZ/
      http://127.0.0.1:8080/internal
      `,
      'bulk_text'
    );

    const report = buildExtractionReport([parsed], existing);
    expect(report.totalDetected).toBe(4);
    expect(report.newCount).toBe(1);
    expect(report.duplicateCount).toBe(2);
    expect(report.invalidCount).toBe(1);
    expect(report.items.find((i) => i.status === 'invalid')?.error).toBeTruthy();
  });
});
