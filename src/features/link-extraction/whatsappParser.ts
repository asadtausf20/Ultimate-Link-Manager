export interface WhatsAppMessage {
  sender: string;
  rawTimestamp: string;
  isoTimestamp: string | null;
  message: string;
}

/**
 * Supports multiple WhatsApp export formats:
 * - iOS: [12/04/2025, 14:32:10] Alice: Check https://...
 * - iOS 12h: [4/12/25, 2:32:10 PM] Alice: Check https://...
 * - Android 24h: 12/04/2025, 14:32 - Alice: Check https://...
 * - Android 12h: 4/12/25, 2:32 pm - Alice: Check https://...
 * - ISO-style: 2025-04-12, 14:32 - Alice: Check https://...
 */
const WHATSAPP_LINE_PATTERNS: RegExp[] = [
  // [date, time] Sender: message
  /^\[(\d{1,4}[./-]\d{1,2}[./-]\d{2,4},\s*\d{1,2}:\d{2}(?::\d{2})?(?:\s*[ap]\.?m\.?)?)\]\s+([^:]{1,80}):\s*(.*)$/i,
  // date, time - Sender: message
  /^(\d{1,4}[./-]\d{1,2}[./-]\d{2,4},\s*\d{1,2}:\d{2}(?::\d{2})?(?:\s*[ap]\.?m\.?)?)\s*[-–]\s*([^:]{1,80}):\s*(.*)$/i,
];

const WHATSAPP_SYSTEM_LINE_PATTERNS: RegExp[] = [
  /^\[(\d{1,4}[./-]\d{1,2}[./-]\d{2,4},\s*\d{1,2}:\d{2}(?::\d{2})?(?:\s*[ap]\.?m\.?)?)\]\s+(?!.*?:)/i,
  /^(\d{1,4}[./-]\d{1,2}[./-]\d{2,4},\s*\d{1,2}:\d{2}(?::\d{2})?(?:\s*[ap]\.?m\.?)?)\s*[-–]\s*(?!.*?:)/i,
];

export function isWhatsAppExport(content: string, filename?: string): boolean {
  const sampleLines = content.split(/\r?\n/).slice(0, 25);
  let headerMatches = 0;
  for (const line of sampleLines) {
    const cleanLine = line.replace(/^\uFEFF/, '').replace(/[\u200e\u200f]/g, '');
    if (WHATSAPP_LINE_PATTERNS.some((p) => p.test(cleanLine))) {
      headerMatches++;
    }
  }
  if (headerMatches >= 2) return true;
  if (
    headerMatches >= 1 &&
    filename &&
    /whatsapp|chat/i.test(filename)
  ) {
    return true;
  }
  return false;
}

export function parseWhatsAppTimestamp(raw: string): string | null {
  const cleaned = raw.replace(/\./g, '').trim();
  const match = cleaned.match(
    /^(\d{1,4})[/-](\d{1,2})[/-](\d{2,4}),\s*(\d{1,2}):(\d{2})(?::(\d{2}))?(?:\s*([ap]m))?$/i
  );
  if (!match) {
    const fallback = new Date(raw);
    return Number.isNaN(fallback.getTime()) ? null : fallback.toISOString();
  }

  let [, p1, p2, p3, hhStr, mmStr, ssStr, ampm] = match;
  let year: number;
  let month: number;
  let day: number;

  if (p1.length === 4) {
    // YYYY-MM-DD
    year = Number(p1);
    month = Number(p2);
    day = Number(p3);
  } else {
    const n1 = Number(p1);
    const n2 = Number(p2);
    const rawYear = Number(p3);
    year = rawYear < 100 ? 2000 + rawYear : rawYear;
    // Heuristic: if first number > 12, it's DD/MM; otherwise assume DD/MM when >12 else MM/DD if second > 12
    if (n1 > 12) {
      day = n1;
      month = n2;
    } else if (n2 > 12) {
      month = n1;
      day = n2;
    } else {
      // Default DD/MM (most common WhatsApp export locale)
      day = n1;
      month = n2;
    }
  }

  let hours = Number(hhStr);
  const minutes = Number(mmStr);
  const seconds = ssStr ? Number(ssStr) : 0;

  if (ampm) {
    const lower = ampm.toLowerCase();
    if (lower === 'pm' && hours < 12) hours += 12;
    if (lower === 'am' && hours === 12) hours = 0;
  }

  const dt = new Date(year, month - 1, day, hours, minutes, seconds);
  if (Number.isNaN(dt.getTime())) return null;
  return dt.toISOString();
}

export function parseWhatsAppChat(content: string): WhatsAppMessage[] {
  const lines = content.split(/\r?\n/);
  const messages: WhatsAppMessage[] = [];
  let current: WhatsAppMessage | null = null;

  for (const rawLine of lines) {
    const line = rawLine.replace(/^\uFEFF/, '').replace(/[\u200e\u200f]/g, '');

    let matched = false;
    for (const pattern of WHATSAPP_LINE_PATTERNS) {
      const m = line.match(pattern);
      if (m) {
        if (current) {
          messages.push(current);
        }
        const rawTs = m[1].trim();
        const sender = m[2].trim();
        const body = m[3];
        current = {
          sender,
          rawTimestamp: rawTs,
          isoTimestamp: parseWhatsAppTimestamp(rawTs),
          message: body,
        };
        matched = true;
        break;
      }
    }

    if (matched) continue;

    // Check if it's a system line (no sender colon), flush previous message and skip
    if (WHATSAPP_SYSTEM_LINE_PATTERNS.some((p) => p.test(line))) {
      if (current) {
        messages.push(current);
        current = null;
      }
      continue;
    }

    // Continuation of multiline message
    if (current) {
      current.message = current.message ? `${current.message}\n${line}` : line;
    }
  }

  if (current) {
    messages.push(current);
  }

  return messages;
}
