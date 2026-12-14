import type { LinkMetadata, MediaType, PlatformType } from '@/types/domain';

const TRACKING_PARAMS = new Set([
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_term',
  'utm_content',
  'utm_id',
  'fbclid',
  'gclid',
  'dclid',
  'msclkid',
  'mc_cid',
  'mc_eid',
  'igsh',
  'igshid',
  '_hsenc',
  '_hsmi',
  'ref_src',
  'ref_url',
  'si',
  'feature',
]);

// Matches http(s)://... or www.... tokens in arbitrary text
const URL_REGEX = /(?:https?:\/\/|www\.)[^\s<>"'`{}\\|^[\]]+/gi;

export interface ParsedUrlResult {
  raw: string;
  cleaned: string;
  isValid: boolean;
  normalizedUrl: string | null;
  domain: string;
  platform: PlatformType;
  mediaType: MediaType;
  metadata: LinkMetadata;
  fallbackTitle: string;
  thumbnailUrl: string | null;
  faviconUrl: string | null;
  error?: string;
}

/**
 * Strips leading/trailing punctuation from a candidate URL token while
 * preserving balanced parentheses (common in Wikipedia and docs URLs).
 */
export function cleanUrlToken(raw: string): string {
  let token = raw.trim();

  // Strip leading wrappers
  token = token.replace(/^[("'<\[\u201c\u2018]+/, '');

  // Strip trailing sentence punctuation, preserving balanced ')'
  while (token.length > 0) {
    const last = token[token.length - 1];
    if ('.,;:!?">\'\u201d\u2019]'.includes(last)) {
      token = token.slice(0, -1);
      continue;
    }
    if (last === ')') {
      const openCount = (token.match(/\(/g) ?? []).length;
      const closeCount = (token.match(/\)/g) ?? []).length;
      if (closeCount > openCount) {
        token = token.slice(0, -1);
        continue;
      }
    }
    break;
  }

  return token;
}

/**
 * Extracts raw URL candidates from plain text, preserving order and position.
 */
export function detectUrlTokensInText(text: string): Array<{
  raw: string;
  cleaned: string;
  index: number;
}> {
  if (!text) return [];
  const results: Array<{ raw: string; cleaned: string; index: number }> = [];
  const regex = new RegExp(URL_REGEX.source, 'gi');
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    const raw = match[0];
    const cleaned = cleanUrlToken(raw);
    if (cleaned.length > 0) {
      results.push({ raw, cleaned, index: match.index });
    }
  }
  return results;
}

function isPrivateOrBlockedHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host === '[::1]'
  ) {
    return true;
  }
  // Check IPv4 private / loopback / link-local ranges
  const ipv4Match = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const [, a, b] = ipv4Match.map(Number);
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
  }
  return false;
}

export function extractYouTubeInfo(url: URL): {
  videoId?: string;
  playlistId?: string;
  isShort?: boolean;
} {
  const host = url.hostname.toLowerCase().replace(/^www\./, '').replace(/^m\./, '');
  const parts = url.pathname.split('/').filter(Boolean);
  const playlistId = url.searchParams.get('list') ?? undefined;

  if (host === 'youtu.be' && parts[0]) {
    return { videoId: parts[0], playlistId, isShort: false };
  }
  if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    if (url.pathname === '/watch') {
      return { videoId: url.searchParams.get('v') ?? undefined, playlistId, isShort: false };
    }
    if (parts[0] === 'shorts' && parts[1]) {
      return { videoId: parts[1], playlistId, isShort: true };
    }
    if (parts[0] === 'embed' && parts[1]) {
      return { videoId: parts[1], playlistId, isShort: false };
    }
    if (parts[0] === 'live' && parts[1]) {
      return { videoId: parts[1], playlistId, isShort: false };
    }
    if (parts[0] === 'playlist' && playlistId) {
      return { playlistId, isShort: false };
    }
  }
  return {};
}

export function extractInstagramInfo(url: URL): {
  shortcode?: string;
  kind?: 'reel' | 'post' | 'tv' | 'profile';
} {
  const parts = url.pathname.split('/').filter(Boolean);
  if ((parts[0] === 'reel' || parts[0] === 'reels') && parts[1]) {
    return { shortcode: parts[1], kind: 'reel' };
  }
  if (parts[0] === 'p' && parts[1]) {
    return { shortcode: parts[1], kind: 'post' };
  }
  if (parts[0] === 'tv' && parts[1]) {
    return { shortcode: parts[1], kind: 'tv' };
  }
  if (parts[0] && !['explore', 'accounts', 'stories', 'direct'].includes(parts[0])) {
    return { kind: 'profile' };
  }
  return {};
}

export function extractXInfo(url: URL): {
  username?: string;
  postId?: string;
} {
  const parts = url.pathname.split('/').filter(Boolean);
  // /{username}/status/{id}
  if (parts.length >= 3 && (parts[1] === 'status' || parts[1] === 'statuses')) {
    return { username: parts[0], postId: parts[2] };
  }
  if (parts[0] === 'i' && parts[1] === 'status' && parts[2]) {
    return { postId: parts[2] };
  }
  if (parts[0] && !['home', 'explore', 'search', 'i', 'settings'].includes(parts[0])) {
    return { username: parts[0] };
  }
  return {};
}

export function extractGitHubInfo(url: URL): {
  owner?: string;
  repo?: string;
} {
  const parts = url.pathname.split('/').filter(Boolean);
  const reserved = new Set([
    'explore',
    'topics',
    'trending',
    'collections',
    'settings',
    'notifications',
    'marketplace',
    'features',
    'pricing',
    'login',
    'signup',
    'search',
  ]);
  if (parts.length >= 2 && !reserved.has(parts[0].toLowerCase())) {
    return { owner: parts[0], repo: parts[1] };
  }
  return {};
}

export function detectPlatformAndMedia(url: URL): {
  platform: PlatformType;
  mediaType: MediaType;
  metadata: LinkMetadata;
  thumbnailUrl: string | null;
  fallbackTitle: string;
} {
  const host = url.hostname.toLowerCase().replace(/^www\./, '').replace(/^m\./, '');
  const metadata: LinkMetadata = {};

  if (
    host === 'youtube.com' ||
    host === 'youtu.be' ||
    host === 'youtube-nocookie.com' ||
    host === 'music.youtube.com'
  ) {
    const yt = extractYouTubeInfo(url);
    metadata.youtubeVideoId = yt.videoId;
    metadata.youtubePlaylistId = yt.playlistId;
    metadata.youtubeIsShort = yt.isShort;
    metadata.isEmbeddable = Boolean(yt.videoId || yt.playlistId);
    if (yt.videoId) {
      metadata.embedUrl = `https://www.youtube-nocookie.com/embed/${yt.videoId}`;
    } else if (yt.playlistId) {
      metadata.embedUrl = `https://www.youtube-nocookie.com/embed/videoseries?list=${encodeURIComponent(
        yt.playlistId
      )}`;
    }
    const thumb = yt.videoId
      ? `https://i.ytimg.com/vi/${yt.videoId}/hqdefault.jpg`
      : null;
    const title = yt.isShort
      ? `YouTube Short (${yt.videoId ?? 'video'})`
      : yt.videoId
      ? `YouTube Video (${yt.videoId})`
      : yt.playlistId
      ? `YouTube Playlist (${yt.playlistId})`
      : 'YouTube';
    return {
      platform: 'youtube',
      mediaType: yt.isShort ? 'short' : 'video',
      metadata,
      thumbnailUrl: thumb,
      fallbackTitle: title,
    };
  }

  if (host === 'instagram.com' || host === 'instagr.am') {
    const ig = extractInstagramInfo(url);
    metadata.instagramShortcode = ig.shortcode;
    metadata.instagramKind = ig.kind;
    metadata.isEmbeddable = Boolean(ig.shortcode);
    if (ig.shortcode) {
      metadata.embedUrl = `https://www.instagram.com/${
        ig.kind === 'reel' ? 'reel' : 'p'
      }/${ig.shortcode}/embed/`;
    }
    return {
      platform: 'instagram',
      mediaType: ig.kind === 'reel' ? 'reel' : ig.kind === 'post' || ig.kind === 'tv' ? 'post' : 'webpage',
      metadata,
      thumbnailUrl: null,
      fallbackTitle: ig.shortcode
        ? `Instagram ${ig.kind === 'reel' ? 'Reel' : 'Post'} (${ig.shortcode})`
        : 'Instagram',
    };
  }

  if (host === 'x.com' || host === 'twitter.com' || host === 'mobile.twitter.com') {
    const xInfo = extractXInfo(url);
    metadata.xPostId = xInfo.postId;
    metadata.xUsername = xInfo.username;
    metadata.isEmbeddable = Boolean(xInfo.postId);
    return {
      platform: 'x',
      mediaType: xInfo.postId ? 'post' : 'webpage',
      metadata,
      thumbnailUrl: null,
      fallbackTitle: xInfo.username
        ? xInfo.postId
          ? `Post by @${xInfo.username} on X`
          : `@${xInfo.username} on X`
        : 'X (Twitter)',
    };
  }

  if (host === 'github.com' || host === 'gist.github.com') {
    const gh = extractGitHubInfo(url);
    metadata.githubOwner = gh.owner;
    metadata.githubRepo = gh.repo;
    const thumb =
      gh.owner && gh.repo
        ? `https://opengraph.githubassets.com/1/${gh.owner}/${gh.repo}`
        : null;
    return {
      platform: 'github',
      mediaType: gh.repo ? 'repository' : 'webpage',
      metadata,
      thumbnailUrl: thumb,
      fallbackTitle: gh.owner && gh.repo ? `${gh.owner}/${gh.repo}` : `GitHub — ${url.pathname}`,
    };
  }

  if (host === 'reddit.com' || host.endsWith('.reddit.com') || host === 'redd.it') {
    return {
      platform: 'reddit',
      mediaType: 'post',
      metadata,
      thumbnailUrl: null,
      fallbackTitle: `Reddit — ${url.pathname.split('/').filter(Boolean).slice(0, 3).join('/') || 'Home'}`,
    };
  }

  if (host === 'linkedin.com' || host.endsWith('.linkedin.com')) {
    return {
      platform: 'linkedin',
      mediaType: 'post',
      metadata,
      thumbnailUrl: null,
      fallbackTitle: 'LinkedIn',
    };
  }

  if (host === 'medium.com' || host.endsWith('.medium.com')) {
    return {
      platform: 'medium',
      mediaType: 'article',
      metadata,
      thumbnailUrl: null,
      fallbackTitle: 'Medium Article',
    };
  }

  if (host === 'arxiv.org') {
    return {
      platform: 'arxiv',
      mediaType: 'paper',
      metadata,
      thumbnailUrl: null,
      fallbackTitle: `arXiv ${url.pathname.split('/').filter(Boolean).pop() ?? 'Paper'}`,
    };
  }

  if (
    host.startsWith('docs.') ||
    host.includes('readthedocs') ||
    host === 'developer.mozilla.org' ||
    url.pathname.startsWith('/docs')
  ) {
    return {
      platform: 'docs',
      mediaType: 'document',
      metadata,
      thumbnailUrl: null,
      fallbackTitle: `${host} Documentation`,
    };
  }

  const lastSegment = url.pathname.split('/').filter(Boolean).pop();
  const readableSlug = lastSegment
    ? decodeURIComponent(lastSegment)
        .replace(/[-_]+/g, ' ')
        .replace(/\.[a-z0-9]{1,5}$/i, '')
        .trim()
    : '';

  return {
    platform: 'website',
    mediaType: url.pathname.toLowerCase().endsWith('.pdf') ? 'document' : 'webpage',
    metadata,
    thumbnailUrl: null,
    fallbackTitle: readableSlug ? `${readableSlug} — ${host}` : host,
  };
}

/**
 * Normalizes a URL for reliable duplicate detection while preserving meaningful query parameters.
 */
export function normalizeUrl(rawInput: string): ParsedUrlResult {
  const cleaned = cleanUrlToken(rawInput);

  if (!cleaned) {
    return {
      raw: rawInput,
      cleaned,
      isValid: false,
      normalizedUrl: null,
      domain: '',
      platform: 'website',
      mediaType: 'webpage',
      metadata: {},
      fallbackTitle: '',
      thumbnailUrl: null,
      faviconUrl: null,
      error: 'Empty URL',
    };
  }

  const withScheme = /^https?:\/\//i.test(cleaned)
    ? cleaned
    : /^www\./i.test(cleaned)
    ? `https://${cleaned}`
    : /^[a-z0-9.-]+\.[a-z]{2,}(?:\/.*)?$/i.test(cleaned)
    ? `https://${cleaned}`
    : cleaned;

  let parsed: URL;
  try {
    parsed = new URL(withScheme);
  } catch {
    return {
      raw: rawInput,
      cleaned,
      isValid: false,
      normalizedUrl: null,
      domain: '',
      platform: 'website',
      mediaType: 'webpage',
      metadata: {},
      fallbackTitle: cleaned,
      thumbnailUrl: null,
      faviconUrl: null,
      error: 'Malformed URL syntax',
    };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return {
      raw: rawInput,
      cleaned,
      isValid: false,
      normalizedUrl: null,
      domain: '',
      platform: 'website',
      mediaType: 'webpage',
      metadata: {},
      fallbackTitle: cleaned,
      thumbnailUrl: null,
      faviconUrl: null,
      error: `Unsupported protocol: ${parsed.protocol}`,
    };
  }

  if (!parsed.hostname || !parsed.hostname.includes('.')) {
    // Allow localhost only if explicitly rejected later for SSRF; for bookmarks require valid TLD or reject localhost
    if (isPrivateOrBlockedHost(parsed.hostname)) {
      return {
        raw: rawInput,
        cleaned,
        isValid: false,
        normalizedUrl: null,
        domain: parsed.hostname,
        platform: 'website',
        mediaType: 'webpage',
        metadata: {},
        fallbackTitle: cleaned,
        thumbnailUrl: null,
        faviconUrl: null,
        error: 'Private/local network URLs are not allowed',
      };
    }
    return {
      raw: rawInput,
      cleaned,
      isValid: false,
      normalizedUrl: null,
      domain: parsed.hostname,
      platform: 'website',
      mediaType: 'webpage',
      metadata: {},
      fallbackTitle: cleaned,
      thumbnailUrl: null,
      faviconUrl: null,
      error: 'Invalid domain name',
    };
  }

  if (isPrivateOrBlockedHost(parsed.hostname)) {
    return {
      raw: rawInput,
      cleaned,
      isValid: false,
      normalizedUrl: null,
      domain: parsed.hostname,
      platform: 'website',
      mediaType: 'webpage',
      metadata: {},
      fallbackTitle: cleaned,
      thumbnailUrl: null,
      faviconUrl: null,
      error: 'Private/local network URLs are blocked for security',
    };
  }

  const normalized = new URL(parsed.toString());
  normalized.protocol = normalized.protocol.toLowerCase();
  normalized.hostname = normalized.hostname.toLowerCase();

  // Strip default ports
  if (
    (normalized.protocol === 'http:' && normalized.port === '80') ||
    (normalized.protocol === 'https:' && normalized.port === '443')
  ) {
    normalized.port = '';
  }

  // Strip hash only if empty
  if (normalized.hash === '#') {
    normalized.hash = '';
  }

  // Remove tracking parameters
  for (const key of Array.from(normalized.searchParams.keys())) {
    if (TRACKING_PARAMS.has(key.toLowerCase()) || key.toLowerCase().startsWith('utm_')) {
      normalized.searchParams.delete(key);
    }
  }

  // Canonicalize YouTube shortlinks/mobile links for accurate duplicate detection
  const bareHost = normalized.hostname.replace(/^www\./, '').replace(/^m\./, '');
  if (bareHost === 'youtu.be' || bareHost === 'youtube.com') {
    const yt = extractYouTubeInfo(normalized);
    if (yt.videoId && !yt.isShort) {
      const rebuilt = new URL('https://www.youtube.com/watch');
      rebuilt.searchParams.set('v', yt.videoId);
      if (yt.playlistId) rebuilt.searchParams.set('list', yt.playlistId);
      const t = normalized.searchParams.get('t') ?? normalized.searchParams.get('start');
      if (t) rebuilt.searchParams.set('t', t);
      normalized.href = rebuilt.toString();
    } else if (bareHost === 'youtube.com') {
      normalized.hostname = 'www.youtube.com';
    }
  }

  // Canonicalize x.com / twitter.com equivalence
  if (bareHost === 'twitter.com' || bareHost === 'x.com') {
    normalized.hostname = 'x.com';
  }

  // Remove trailing slash on non-root pathnames
  if (normalized.pathname.length > 1 && normalized.pathname.endsWith('/')) {
    normalized.pathname = normalized.pathname.replace(/\/+$/, '');
  }

  // Sort query params deterministically
  const sortedParams = Array.from(normalized.searchParams.entries()).sort(([a], [b]) =>
    a.localeCompare(b)
  );
  normalized.search = '';
  for (const [k, v] of sortedParams) {
    normalized.searchParams.append(k, v);
  }

  const domain = normalized.hostname.replace(/^www\./, '');
  const { platform, mediaType, metadata, thumbnailUrl, fallbackTitle } =
    detectPlatformAndMedia(normalized);
  const faviconUrl = `https://www.google.com/s2/favicons?domain=${encodeURIComponent(
    normalized.hostname
  )}&sz=64`;

  return {
    raw: rawInput,
    cleaned,
    isValid: true,
    normalizedUrl: normalized.toString(),
    domain,
    platform,
    mediaType,
    metadata,
    fallbackTitle,
    thumbnailUrl,
    faviconUrl,
  };
}
