import JSZip from 'jszip';
import type { SourceType } from '@/types/domain';
import { detectUrlTokensInText } from './urlUtils';
import { isWhatsAppExport, parseWhatsAppChat } from './whatsappParser';

export interface ExtractedCandidate {
  rawUrl: string;
  anchorText?: string;
  context: string;
  sender?: string;
  sourceTimestamp?: string | null;
  sourceFile: string;
  sourceType: SourceType;
}

export interface ParsedDocumentResult {
  sourceFile: string;
  detectedFormat: SourceType;
  candidates: ExtractedCandidate[];
  warnings: string[];
}

function snippetAround(text: string, index: number, length: number, radius = 140): string {
  const start = Math.max(0, index - radius);
  const end = Math.min(text.length, index + length + radius);
  let slice = text.slice(start, end).replace(/\s+/g, ' ').trim();
  if (start > 0) slice = `…${slice}`;
  if (end < text.length) slice = `${slice}…`;
  return slice;
}

export function parsePlainText(
  text: string,
  sourceFile: string,
  sourceType: SourceType = 'txt'
): ParsedDocumentResult {
  if (!text.trim()) {
    return {
      sourceFile,
      detectedFormat: sourceType,
      candidates: [],
      warnings: ['Document is empty.'],
    };
  }

  if (sourceType === 'txt' && isWhatsAppExport(text, sourceFile)) {
    return parseWhatsAppText(text, sourceFile);
  }

  const lines = text.split(/\r?\n/);
  const candidates: ExtractedCandidate[] = [];

  for (const line of lines) {
    const tokens = detectUrlTokensInText(line);
    for (const token of tokens) {
      candidates.push({
        rawUrl: token.cleaned,
        context: line.trim().slice(0, 400),
        sourceFile,
        sourceType,
      });
    }
  }

  return {
    sourceFile,
    detectedFormat: sourceType,
    candidates,
    warnings: candidates.length === 0 ? ['No URLs found in text.'] : [],
  };
}

export function parseWhatsAppText(
  text: string,
  sourceFile: string
): ParsedDocumentResult {
  const messages = parseWhatsAppChat(text);
  const candidates: ExtractedCandidate[] = [];

  for (const msg of messages) {
    const tokens = detectUrlTokensInText(msg.message);
    if (tokens.length === 0) continue; // Ignore messages without links

    for (const token of tokens) {
      candidates.push({
        rawUrl: token.cleaned,
        context: msg.message.trim(),
        sender: msg.sender,
        sourceTimestamp: msg.isoTimestamp,
        sourceFile,
        sourceType: 'whatsapp',
      });
    }
  }

  return {
    sourceFile,
    detectedFormat: 'whatsapp',
    candidates,
    warnings:
      candidates.length === 0
        ? ['No URLs found in WhatsApp export messages.']
        : [],
  };
}

export function parseMarkdownText(
  markdown: string,
  sourceFile: string
): ParsedDocumentResult {
  if (!markdown.trim()) {
    return {
      sourceFile,
      detectedFormat: 'markdown',
      candidates: [],
      warnings: ['Markdown document is empty.'],
    };
  }

  const candidates: ExtractedCandidate[] = [];
  const seenOffsets = new Set<string>();

  // 1. Extract [label](url) markdown links
  const mdLinkRegex = /\[([^\]]+)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;
  let match: RegExpExecArray | null;
  while ((match = mdLinkRegex.exec(markdown)) !== null) {
    const anchorText = match[1].trim();
    const rawUrl = match[2].trim();
    if (/^https?:\/\//i.test(rawUrl) || /^www\./i.test(rawUrl)) {
      const ctx = snippetAround(markdown, match.index, match[0].length);
      candidates.push({
        rawUrl,
        anchorText,
        context: ctx,
        sourceFile,
        sourceType: 'markdown',
      });
      seenOffsets.add(`${rawUrl}@${match.index}`);
    }
  }

  // 2. Extract reference definitions: [id]: https://...
  const refRegex = /^\s*\[([^\]]+)\]:\s*(\S+)/gm;
  while ((match = refRegex.exec(markdown)) !== null) {
    const rawUrl = match[2].trim();
    if (/^https?:\/\//i.test(rawUrl) || /^www\./i.test(rawUrl)) {
      candidates.push({
        rawUrl,
        anchorText: match[1].trim(),
        context: match[0].trim(),
        sourceFile,
        sourceType: 'markdown',
      });
    }
  }

  // 3. Extract remaining plain URLs line by line
  const lines = markdown.split(/\r?\n/);
  for (const line of lines) {
    const tokens = detectUrlTokensInText(line);
    for (const token of tokens) {
      const alreadyCaptured = candidates.some((c) => c.rawUrl === token.cleaned);
      if (!alreadyCaptured) {
        candidates.push({
          rawUrl: token.cleaned,
          context: line.trim().slice(0, 400),
          sourceFile,
          sourceType: 'markdown',
        });
      }
    }
  }

  return {
    sourceFile,
    detectedFormat: 'markdown',
    candidates,
    warnings: candidates.length === 0 ? ['No URLs found in Markdown file.'] : [],
  };
}

export function parseCsvText(csv: string, sourceFile: string): ParsedDocumentResult {
  if (!csv.trim()) {
    return {
      sourceFile,
      detectedFormat: 'csv',
      candidates: [],
      warnings: ['CSV file is empty.'],
    };
  }

  const candidates: ExtractedCandidate[] = [];
  const lines = csv.split(/\r?\n/).filter((l) => l.trim().length > 0);
  const headers = splitCsvRow(lines[0] ?? '');

  for (let r = 0; r < lines.length; r++) {
    const row = lines[r];
    const cells = splitCsvRow(row);
    const tokens = detectUrlTokensInText(row);
    for (const token of tokens) {
      const rowSummary = cells
        .map((cell, idx) => (headers[idx] && r > 0 ? `${headers[idx]}: ${cell}` : cell))
        .filter(Boolean)
        .join(' | ');
      candidates.push({
        rawUrl: token.cleaned,
        context: rowSummary.slice(0, 400),
        sourceFile,
        sourceType: 'csv',
      });
    }
  }

  return {
    sourceFile,
    detectedFormat: 'csv',
    candidates,
    warnings: candidates.length === 0 ? ['No URLs found in CSV file.'] : [],
  };
}

function splitCsvRow(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

export function parseHtmlContent(html: string, sourceFile: string): ParsedDocumentResult {
  if (!html.trim()) {
    return {
      sourceFile,
      detectedFormat: 'html',
      candidates: [],
      warnings: ['HTML document is empty.'],
    };
  }

  const candidates: ExtractedCandidate[] = [];
  const parser = new DOMParser();
  const doc = parser.parseFromString(html, 'text/html');

  // 1. Embedded <a href> hyperlinks (supports browser bookmark exports too!)
  const anchors = Array.from(doc.querySelectorAll('a[href]'));
  const seenHref = new Set<string>();
  for (const a of anchors) {
    const href = a.getAttribute('href')?.trim() ?? '';
    if (!href || href.startsWith('#') || href.startsWith('javascript:') || href.startsWith('mailto:')) {
      continue;
    }
    const anchorText = a.textContent?.replace(/\s+/g, ' ').trim() ?? '';
    const parentText =
      a.parentElement?.textContent?.replace(/\s+/g, ' ').trim().slice(0, 300) ?? anchorText;
    seenHref.add(href);
    candidates.push({
      rawUrl: href,
      anchorText: anchorText || undefined,
      context: parentText || anchorText,
      sourceFile,
      sourceType: 'html',
    });
  }

  // 2. Plain text URLs inside body
  const bodyText = doc.body?.textContent ?? html;
  const plainTokens = detectUrlTokensInText(bodyText);
  for (const token of plainTokens) {
    if (!seenHref.has(token.cleaned)) {
      candidates.push({
        rawUrl: token.cleaned,
        context: snippetAround(bodyText, token.index, token.raw.length),
        sourceFile,
        sourceType: 'html',
      });
    }
  }

  return {
    sourceFile,
    detectedFormat: 'html',
    candidates,
    warnings: candidates.length === 0 ? ['No URLs found in HTML document.'] : [],
  };
}

/**
 * Parses a DOCX archive directly via JSZip + XML DOMParser to extract both
 * embedded Word hyperlinks (word/_rels/document.xml.rels) and plain-text URLs.
 */
export async function parseDocxBuffer(
  buffer: ArrayBuffer,
  sourceFile: string
): Promise<ParsedDocumentResult> {
  const warnings: string[] = [];
  const candidates: ExtractedCandidate[] = [];

  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(buffer);
  } catch {
    return {
      sourceFile,
      detectedFormat: 'docx',
      candidates: [],
      warnings: ['Invalid or corrupted DOCX file.'],
    };
  }

  const docXmlFile = zip.file('word/document.xml');
  if (!docXmlFile) {
    return {
      sourceFile,
      detectedFormat: 'docx',
      candidates: [],
      warnings: ['DOCX archive is missing word/document.xml.'],
    };
  }

  // Build rId -> Target URL map from relationships
  const relMap = new Map<string, string>();
  const relsFile = zip.file('word/_rels/document.xml.rels');
  if (relsFile) {
    const relsXml = await relsFile.async('text');
    const relsDoc = new DOMParser().parseFromString(relsXml, 'application/xml');
    const relNodes = Array.from(relsDoc.getElementsByTagName('Relationship'));
    for (const rel of relNodes) {
      const id = rel.getAttribute('Id');
      const target = rel.getAttribute('Target');
      const targetMode = rel.getAttribute('TargetMode');
      if (id && target && (targetMode === 'External' || /^https?:\/\//i.test(target))) {
        relMap.set(id, target);
      }
    }
  }

  const docXml = await docXmlFile.async('text');
  const xmlDoc = new DOMParser().parseFromString(docXml, 'application/xml');
  const paragraphs = Array.from(xmlDoc.getElementsByTagName('w:p'));
  // Fallback for namespaces if getElementsByTagNameNS is needed
  const pList =
    paragraphs.length > 0
      ? paragraphs
      : Array.from(xmlDoc.getElementsByTagNameNS('*', 'p'));

  const seenUrls = new Set<string>();

  for (const p of pList) {
    const textNodes = Array.from(p.getElementsByTagName('w:t'));
    const fallbackTextNodes =
      textNodes.length > 0 ? textNodes : Array.from(p.getElementsByTagNameNS('*', 't'));
    const paragraphText = fallbackTextNodes.map((n) => n.textContent ?? '').join('').trim();

    // Check embedded <w:hyperlink r:id="..."> inside paragraph
    const hyperlinks = Array.from(p.getElementsByTagName('w:hyperlink'));
    const fallbackHyperlinks =
      hyperlinks.length > 0
        ? hyperlinks
        : Array.from(p.getElementsByTagNameNS('*', 'hyperlink'));

    for (const hl of fallbackHyperlinks) {
      const rId =
        hl.getAttribute('r:id') ??
        hl.getAttributeNS(
          'http://schemas.openxmlformats.org/officeDocument/2006/relationships',
          'id'
        );
      if (rId && relMap.has(rId)) {
        const targetUrl = relMap.get(rId)!;
        const anchorNodes = Array.from(hl.getElementsByTagName('w:t'));
        const anchorText = anchorNodes.map((n) => n.textContent ?? '').join('').trim();
        seenUrls.add(targetUrl);
        candidates.push({
          rawUrl: targetUrl,
          anchorText: anchorText || undefined,
          context: paragraphText.slice(0, 400) || anchorText,
          sourceFile,
          sourceType: 'docx',
        });
      }
    }

    // Also scan paragraph text for plain URLs
    if (paragraphText) {
      const tokens = detectUrlTokensInText(paragraphText);
      for (const token of tokens) {
        if (!seenUrls.has(token.cleaned)) {
          candidates.push({
            rawUrl: token.cleaned,
            context: paragraphText.slice(0, 400),
            sourceFile,
            sourceType: 'docx',
          });
        }
      }
    }
  }

  // Include any remaining external relationship hyperlinks not placed in paragraphs
  for (const [, targetUrl] of relMap.entries()) {
    if (!seenUrls.has(targetUrl)) {
      candidates.push({
        rawUrl: targetUrl,
        context: `Embedded hyperlink in ${sourceFile}`,
        sourceFile,
        sourceType: 'docx',
      });
    }
  }

  if (candidates.length === 0) {
    warnings.push('No URLs or hyperlinks found in DOCX document.');
  }

  return {
    sourceFile,
    detectedFormat: 'docx',
    candidates,
    warnings,
  };
}

/**
 * Parses a PDF binary buffer via pdfjs-dist, extracting both text URLs and
 * PDF Link annotations (embedded clickable hyperlinks).
 */
export async function parsePdfBuffer(
  buffer: ArrayBuffer,
  sourceFile: string
): Promise<ParsedDocumentResult> {
  const warnings: string[] = [];
  const candidates: ExtractedCandidate[] = [];

  try {
    const pdfjsLib = await import('pdfjs-dist');
    if (
      typeof window !== 'undefined' &&
      pdfjsLib.GlobalWorkerOptions &&
      !pdfjsLib.GlobalWorkerOptions.workerSrc
    ) {
      pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
        'pdfjs-dist/build/pdf.worker.min.mjs',
        import.meta.url
      ).toString();
    }

    const loadingTask = pdfjsLib.getDocument({
      data: new Uint8Array(buffer),
      useWorkerFetch: false,
      isEvalSupported: false,
    });
    const pdfDoc = await loadingTask.promise;

    for (let pageNum = 1; pageNum <= pdfDoc.numPages; pageNum++) {
      const page = await pdfDoc.getPage(pageNum);
      const textContent = await page.getTextContent();
      const pageText = textContent.items
        .map((item) => ('str' in item ? item.str : ''))
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim();

      const seenOnPage = new Set<string>();

      // 1. Embedded PDF link annotations
      const annotations = await page.getAnnotations();
      for (const annot of annotations) {
        const url =
          (annot as { url?: string; unsafeUrl?: string }).url ??
          (annot as { unsafeUrl?: string }).unsafeUrl;
        if (url && /^https?:\/\//i.test(url)) {
          seenOnPage.add(url);
          candidates.push({
            rawUrl: url,
            context: `Page ${pageNum}: ${pageText.slice(0, 260)}`,
            sourceFile,
            sourceType: 'pdf',
          });
        }
      }

      // 2. Plain text URLs on page
      const tokens = detectUrlTokensInText(pageText);
      for (const token of tokens) {
        if (!seenOnPage.has(token.cleaned)) {
          candidates.push({
            rawUrl: token.cleaned,
            context: `Page ${pageNum}: ${snippetAround(pageText, token.index, token.raw.length)}`,
            sourceFile,
            sourceType: 'pdf',
          });
        }
      }
    }
  } catch (err) {
    return {
      sourceFile,
      detectedFormat: 'pdf',
      candidates: [],
      warnings: [
        `Failed to parse PDF (${err instanceof Error ? err.message : 'Unknown error'}).`,
      ],
    };
  }

  if (candidates.length === 0) {
    warnings.push('No URLs or link annotations found in PDF.');
  }

  return {
    sourceFile,
    detectedFormat: 'pdf',
    candidates,
    warnings,
  };
}

export async function parseUploadedFile(file: File): Promise<ParsedDocumentResult> {
  const lower = file.name.toLowerCase();

  if (lower.endsWith('.docx')) {
    const buf = await file.arrayBuffer();
    return parseDocxBuffer(buf, file.name);
  }
  if (lower.endsWith('.pdf')) {
    const buf = await file.arrayBuffer();
    return parsePdfBuffer(buf, file.name);
  }

  const text = await file.text();
  if (lower.endsWith('.html') || lower.endsWith('.htm')) {
    return parseHtmlContent(text, file.name);
  }
  if (lower.endsWith('.md') || lower.endsWith('.markdown')) {
    return parseMarkdownText(text, file.name);
  }
  if (lower.endsWith('.csv')) {
    return parseCsvText(text, file.name);
  }
  if (lower.endsWith('.txt') || lower.endsWith('.log')) {
    return parsePlainText(text, file.name, 'txt');
  }

  return {
    sourceFile: file.name,
    detectedFormat: 'txt',
    candidates: [],
    warnings: [`Unsupported file format: ${file.name}`],
  };
}
