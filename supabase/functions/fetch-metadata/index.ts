// Supabase Edge Function: SSRF-Protected Metadata Extractor
// Deploy with: supabase functions deploy fetch-metadata

import { serve } from 'https://deno.land/std@0.208.0/http/server.ts';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Content-Type': 'application/json',
};

const MAX_BYTES = 2 * 1024 * 1024; // 2MB cap
const MAX_REDIRECTS = 5;

function isBlockedHostname(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === '0.0.0.0' ||
    host === '::' ||
    host === '::1'
  ) {
    return true;
  }

  // Block IPv6 private/link-local (fc00::/7, fe80::/10)
  if (host.includes(':')) {
    if (/^(fc|fd|fe[89ab])/i.test(host) || host.startsWith('::ffff:')) {
      return true;
    }
  }

  // Block IPv4 loopback, private, CGNAT, link-local / cloud metadata (169.254.169.254)
  const ipv4 = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4) {
    const [, a, b] = ipv4.map(Number);
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
  }

  return false;
}

function validateExternalUrl(raw: string): URL {
  const parsed = new URL(raw);
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only HTTP and HTTPS protocols are allowed.');
  }
  if (isBlockedHostname(parsed.hostname)) {
    throw new Error('Target host is blocked by SSRF policy.');
  }
  return parsed;
}

async function safeFetchWithRedirects(startUrl: string): Promise<{ response: Response; finalUrl: string }> {
  let currentUrl = validateExternalUrl(startUrl).toString();

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);

    try {
      const resp = await fetch(currentUrl, {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'User-Agent': 'UltimateLinkManagerBot/1.0 (+https://github.com/ulm)',
          Accept: 'text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8',
        },
      });

      if (resp.status >= 300 && resp.status < 400) {
        const location = resp.headers.get('location');
        if (!location) throw new Error('Redirect without location header');
        const nextUrl = new URL(location, currentUrl).toString();
        currentUrl = validateExternalUrl(nextUrl).toString();
        continue;
      }

      return { response: resp, finalUrl: currentUrl };
    } finally {
      clearTimeout(timer);
    }
  }

  throw new Error('Too many redirects');
}

function decodeHtmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

function extractMeta(html: string, baseUrl: string) {
  const getMetaContent = (attr: string, name: string): string | undefined => {
    const re = new RegExp(
      `<meta[^>]+${attr}=["']${name}["'][^>]+content=["']([^"']+)["']|<meta[^>]+content=["']([^"']+)["'][^>]+${attr}=["']${name}["']`,
      'i'
    );
    const m = html.match(re);
    const val = m?.[1] || m?.[2];
    return val ? decodeHtmlEntities(val.trim()) : undefined;
  };

  const titleMatch = html.match(/<title[^>]*>([^<]+)<\/title>/i);
  const title =
    getMetaContent('property', 'og:title') ||
    getMetaContent('name', 'twitter:title') ||
    (titleMatch ? decodeHtmlEntities(titleMatch[1].trim()) : undefined);

  const description =
    getMetaContent('property', 'og:description') ||
    getMetaContent('name', 'twitter:description') ||
    getMetaContent('name', 'description');

  const rawImage =
    getMetaContent('property', 'og:image') ||
    getMetaContent('name', 'twitter:image');

  let thumbnailUrl: string | undefined;
  if (rawImage) {
    try {
      thumbnailUrl = new URL(rawImage, baseUrl).toString();
    } catch {
      thumbnailUrl = undefined;
    }
  }

  const iconMatch = html.match(
    /<link[^>]+rel=["'][^"']*icon[^"']*["'][^>]+href=["']([^"']+)["']/i
  );
  let faviconUrl: string | undefined;
  if (iconMatch?.[1]) {
    try {
      faviconUrl = new URL(iconMatch[1], baseUrl).toString();
    } catch {
      faviconUrl = undefined;
    }
  }

  return {
    title,
    description,
    thumbnailUrl,
    faviconUrl,
    siteName: getMetaContent('property', 'og:site_name'),
    author:
      getMetaContent('name', 'author') ||
      getMetaContent('property', 'article:author'),
    publishedAt: getMetaContent('property', 'article:published_time'),
  };
}

serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: CORS_HEADERS });
  }

  try {
    const body = await req.json();
    const targetUrl = typeof body?.url === 'string' ? body.url : '';
    const validated = validateExternalUrl(targetUrl);

    const { response, finalUrl } = await safeFetchWithRedirects(validated.toString());
    if (!response.ok) {
      return new Response(
        JSON.stringify({ error: `Remote server returned ${response.status}` }),
        { status: 200, headers: CORS_HEADERS }
      );
    }

    const contentType = (response.headers.get('content-type') || '').toLowerCase();
    if (!contentType.includes('text/html') && !contentType.includes('application/xhtml+xml')) {
      return new Response(
        JSON.stringify({ error: `Non-HTML content-type: ${contentType}` }),
        { status: 200, headers: CORS_HEADERS }
      );
    }

    const reader = response.body?.getReader();
    if (!reader) {
      return new Response(JSON.stringify({ error: 'Empty body' }), {
        status: 200,
        headers: CORS_HEADERS,
      });
    }

    const chunks: Uint8Array[] = [];
    let total = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_BYTES) break;
      chunks.push(value);
    }

    const combined = new Uint8Array(total);
    let offset = 0;
    for (const c of chunks) {
      combined.set(c, offset);
      offset += c.byteLength;
    }

    const html = new TextDecoder('utf-8', { fatal: false }).decode(combined);
    const meta = extractMeta(html, finalUrl);

    return new Response(JSON.stringify(meta), {
      status: 200,
      headers: CORS_HEADERS,
    });
  } catch (err) {
    return new Response(
      JSON.stringify({
        error: err instanceof Error ? err.message : 'Metadata extraction error',
      }),
      { status: 400, headers: CORS_HEADERS }
    );
  }
});
