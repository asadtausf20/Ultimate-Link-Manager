import { describe, expect, it } from 'vitest';
import JSZip from 'jszip';
import {
  parseCsvText,
  parseDocxBuffer,
  parseHtmlContent,
  parseMarkdownText,
  parsePdfBuffer,
  parsePlainText,
} from '@/features/link-extraction/documentParsers';
import { isWhatsAppExport } from '@/features/link-extraction/whatsappParser';

describe('WhatsApp & Document Parsers', () => {
  it('parses iOS and Android WhatsApp chat exports with multiline messages & multiple URLs', () => {
    const chat = [
      '12/04/2025, 09:15 - Messages and calls are end-to-end encrypted.',
      '[12/04/2025, 14:32:10] Alice: Check out this ESP32 drone repo',
      'https://github.com/espressif/esp-idf and video https://youtu.be/abc12345',
      '[12/04/2025, 14:35:00] Bob: Sounds cool, no link here!',
      '13/04/2025, 8:05 pm - Charlie: Another resource https://arxiv.org/abs/2305.00001',
    ].join('\n');

    expect(isWhatsAppExport(chat, 'WhatsApp Chat with Team.txt')).toBe(true);
    const result = parsePlainText(chat, 'WhatsApp Chat with Team.txt', 'txt');

    expect(result.detectedFormat).toBe('whatsapp');
    expect(result.candidates).toHaveLength(3);
    expect(result.candidates[0]).toMatchObject({
      rawUrl: 'https://github.com/espressif/esp-idf',
      sender: 'Alice',
      sourceFile: 'WhatsApp Chat with Team.txt',
      sourceType: 'whatsapp',
    });
    expect(result.candidates[0].context).toContain('ESP32 drone repo');
    expect(result.candidates[1].rawUrl).toBe('https://youtu.be/abc12345');
    expect(result.candidates[2].sender).toBe('Charlie');
    expect(result.candidates[2].sourceTimestamp).toBeTruthy();
  });

  it('extracts embedded hyperlinks and plain URLs from HTML', () => {
    const html = `
      <html><body>
        <p>Read <a href="https://react.dev/reference/react">React Docs</a> for hooks.</p>
        <div>Also visit https://vitejs.dev/guide/</div>
      </body></html>
    `;
    const res = parseHtmlContent(html, 'bookmarks.html');
    expect(res.candidates).toHaveLength(2);
    expect(res.candidates[0].rawUrl).toBe('https://react.dev/reference/react');
    expect(res.candidates[0].anchorText).toBe('React Docs');
    expect(res.candidates[1].rawUrl).toBe('https://vitejs.dev/guide/');
  });

  it('extracts markdown links and CSV rows with context', () => {
    const md = 'See [Dexie Docs](https://dexie.org/docs/Tutorial) and https://supabase.com/docs';
    const mdRes = parseMarkdownText(md, 'notes.md');
    expect(mdRes.candidates.map((c) => c.rawUrl)).toEqual([
      'https://dexie.org/docs/Tutorial',
      'https://supabase.com/docs',
    ]);

    const csv = 'Title,URL,Topic\n"Drone Guide",https://ardupilot.org/copter/,Drones';
    const csvRes = parseCsvText(csv, 'links.csv');
    expect(csvRes.candidates).toHaveLength(1);
    expect(csvRes.candidates[0].context).toContain('Drone Guide');
  });

  it('extracts embedded hyperlinks and paragraph text from a real DOCX archive', async () => {
    const zip = new JSZip();
    zip.file(
      'word/_rels/document.xml.rels',
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
       <Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
         <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="https://www.typescriptlang.org/docs/" TargetMode="External"/>
       </Relationships>`
    );
    zip.file(
      'word/document.xml',
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
       <w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
         <w:body>
           <w:p>
             <w:r><w:t>Read the </w:t></w:r>
             <w:hyperlink r:id="rId1"><w:r><w:t>TypeScript Handbook</w:t></w:r></w:hyperlink>
             <w:r><w:t> and also https://vitest.dev/guide/</w:t></w:r>
           </w:p>
         </w:body>
       </w:document>`
    );

    const buf = await zip.generateAsync({ type: 'arraybuffer' });
    const res = await parseDocxBuffer(buf, 'study-notes.docx');

    expect(res.candidates).toHaveLength(2);
    expect(res.candidates[0]).toMatchObject({
      rawUrl: 'https://www.typescriptlang.org/docs/',
      anchorText: 'TypeScript Handbook',
      sourceFile: 'study-notes.docx',
      sourceType: 'docx',
    });
    expect(res.candidates[0].context).toContain('TypeScript Handbook');
    expect(res.candidates[1].rawUrl).toBe('https://vitest.dev/guide/');
  });

  it('parses a real PDF binary with embedded URI annotation and text URL', async () => {
    const pdfBytes = buildMinimalPdfWithLink(
      'Check https://example.org/pdf-text',
      'https://example.org/pdf-annot'
    );
    const res = await parsePdfBuffer(pdfBytes.buffer as ArrayBuffer, 'research.pdf');
    expect(res.warnings).toEqual([]);
    const urls = res.candidates.map((c) => c.rawUrl);
    expect(urls).toContain('https://example.org/pdf-annot');
    expect(urls).toContain('https://example.org/pdf-text');
  });
});

/**
 * Generates a valid minimal single-page PDF containing both visible text and a clickable /URI Link annotation.
 */
function buildMinimalPdfWithLink(textLine: string, annotUrl: string): Uint8Array {
  const objects: string[] = [];
  objects.push('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
  objects.push('2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n');
  objects.push(
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> /Annots [6 0 R] >>\nendobj\n'
  );
  const streamContent = `BT /F1 12 Tf 72 720 Td (${textLine}) Tj ET`;
  objects.push(
    `4 0 obj\n<< /Length ${streamContent.length} >>\nstream\n${streamContent}\nendstream\nendobj\n`
  );
  objects.push(
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n'
  );
  objects.push(
    `6 0 obj\n<< /Type /Annot /Subtype /Link /Rect [72 700 300 720] /Border [0 0 0] /A << /S /URI /URI (${annotUrl}) >> >>\nendobj\n`
  );

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(pdf.length);
    pdf += obj;
  }
  const xrefOffset = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
  return new TextEncoder().encode(pdf);
}
