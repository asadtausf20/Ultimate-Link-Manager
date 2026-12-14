import type { LinkMetadata, PlatformType } from '@/types/domain';
import { getSupabaseClient, isSupabaseConfigured } from '@/services/supabase/client';

export interface FetchedMetadataResult {
  title?: string;
  description?: string;
  siteName?: string;
  thumbnailUrl?: string;
  faviconUrl?: string;
  author?: string;
  publishedAt?: string;
  durationSeconds?: number;
  durationLabel?: string;
  embedHtml?: string;
  metadataPatch: Partial<LinkMetadata>;
  status: 'fetched' | 'fallback' | 'failed';
  error?: string;
}

const metadataCache = new Map<string, FetchedMetadataResult>();

/**
 * Fetches rich public metadata for a URL using:
 * 1. Supabase Edge Function `fetch-metadata` (SSRF-protected) when configured
 * 2. Legitimate public CORS-friendly endpoints (GitHub REST API, noembed/oEmbed, optional YouTube Data API)
 * 3. Graceful fallback preserving domain, favicon, and platform embeds
 */
export async function fetchRichMetadata(
  url: string,
  platform: PlatformType,
  existingMeta: LinkMetadata = {}
): Promise<FetchedMetadataResult> {
  if (metadataCache.has(url)) {
    return metadataCache.get(url)!;
  }

  let result: FetchedMetadataResult | null = null;

  // 1. Try Supabase Edge Function first if configured (handles OG, Twitter Cards, YouTube, X, IG server-side safely)
  if (isSupabaseConfigured) {
    const supabase = getSupabaseClient();
    if (supabase) {
      try {
        const { data, error } = await supabase.functions.invoke('fetch-metadata', {
          body: { url },
        });
        if (!error && data && typeof data === 'object' && !data.error) {
          result = {
            title: data.title || undefined,
            description: data.description || undefined,
            siteName: data.siteName || undefined,
            thumbnailUrl: data.thumbnailUrl || undefined,
            faviconUrl: data.faviconUrl || undefined,
            author: data.author || undefined,
            publishedAt: data.publishedAt || undefined,
            embedHtml: data.embedHtml || undefined,
            metadataPatch: {
              ...existingMeta,
              author: data.author ?? existingMeta.author,
              channelName: data.author ?? existingMeta.channelName,
              siteName: data.siteName ?? existingMeta.siteName,
              publishedAt: data.publishedAt ?? existingMeta.publishedAt,
              embedHtml: data.embedHtml ?? existingMeta.embedHtml,
              metadataStatus: 'fetched',
            },
            status: 'fetched',
          };
        }
      } catch {
        // Fall through to client-safe public APIs
      }
    }
  }

  // 2. Platform-specific zero-cost public client-side fallbacks
  if (!result && platform === 'github' && existingMeta.githubOwner && existingMeta.githubRepo) {
    try {
      const resp = await fetch(
        `https://api.github.com/repos/${encodeURIComponent(existingMeta.githubOwner)}/${encodeURIComponent(existingMeta.githubRepo)}`
      );
      if (resp.ok) {
        const repo = await resp.json();
        result = {
          title: `${repo.full_name}${repo.description ? ` — ${repo.description.slice(0, 60)}` : ''}`,
          description: repo.description || `GitHub repository (${repo.stargazers_count ?? 0} stars)`,
          author: repo.owner?.login,
          siteName: 'GitHub',
          thumbnailUrl: `https://opengraph.githubassets.com/1/${existingMeta.githubOwner}/${existingMeta.githubRepo}`,
          metadataPatch: {
            ...existingMeta,
            author: repo.owner?.login,
            siteName: 'GitHub',
            stars: repo.stargazers_count,
            language: repo.language,
            metadataStatus: 'fetched',
          },
          status: 'fetched',
        };
      }
    } catch {
      // Ignore network errors cleanly
    }
  }

  if (!result && platform === 'youtube') {
    const ytApiKey = import.meta.env.VITE_YOUTUBE_API_KEY as string | undefined;
    if (ytApiKey && existingMeta.youtubeVideoId) {
      try {
        const resp = await fetch(
          `https://www.googleapis.com/youtube/v3/videos?part=snippet,contentDetails&id=${encodeURIComponent(
            existingMeta.youtubeVideoId
          )}&key=${encodeURIComponent(ytApiKey)}`
        );
        if (resp.ok) {
          const json = await resp.json();
          const item = json.items?.[0];
          if (item) {
            const durationIso: string | undefined = item.contentDetails?.duration;
            const parsedDur = durationIso ? parseIsoDuration(durationIso) : null;
            result = {
              title: item.snippet?.title,
              description: item.snippet?.description?.slice(0, 500),
              author: item.snippet?.channelTitle,
              publishedAt: item.snippet?.publishedAt,
              siteName: 'YouTube',
              thumbnailUrl:
                item.snippet?.thumbnails?.high?.url ??
                `https://i.ytimg.com/vi/${existingMeta.youtubeVideoId}/hqdefault.jpg`,
              durationSeconds: parsedDur?.seconds,
              durationLabel: parsedDur?.label,
              metadataPatch: {
                ...existingMeta,
                channelName: item.snippet?.channelTitle,
                author: item.snippet?.channelTitle,
                publishedAt: item.snippet?.publishedAt,
                durationSeconds: parsedDur?.seconds,
                durationLabel: parsedDur?.label,
                metadataStatus: 'fetched',
              },
              status: 'fetched',
            };
          }
        }
      } catch {
        // Fallback below
      }
    }

    if (!result) {
      try {
        const resp = await fetch(
          `https://noembed.com/embed?url=${encodeURIComponent(url)}`
        );
        if (resp.ok) {
          const data = await resp.json();
          if (data && !data.error && data.title) {
            result = {
              title: data.title,
              author: data.author_name,
              siteName: 'YouTube',
              thumbnailUrl:
                data.thumbnail_url ??
                (existingMeta.youtubeVideoId
                  ? `https://i.ytimg.com/vi/${existingMeta.youtubeVideoId}/hqdefault.jpg`
                  : undefined),
              metadataPatch: {
                ...existingMeta,
                channelName: data.author_name,
                author: data.author_name,
                siteName: 'YouTube',
                metadataStatus: 'fetched',
              },
              status: 'fetched',
            };
          }
        }
      } catch {
        // Offline or blocked; use deterministic fallback
      }
    }
  }

  // 3. Fallback for all platforms (including Instagram / X when auth-gated or offline)
  if (!result) {
    result = {
      metadataPatch: {
        ...existingMeta,
        metadataStatus: 'fallback',
      },
      status: 'fallback',
      error:
        platform === 'instagram'
          ? 'Instagram restricts unauthenticated scraping; using link fallback / official embed.'
          : platform === 'x'
          ? 'X/Twitter preview metadata unavailable without Edge Function; using link card fallback.'
          : 'Live metadata unavailable offline or blocked by CORS; deploy Supabase fetch-metadata Edge Function for full Open Graph extraction.',
    };
  }

  metadataCache.set(url, result);
  return result;
}

function parseIsoDuration(iso: string): { seconds: number; label: string } | null {
  const m = iso.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
  if (!m) return null;
  const h = Number(m[1] ?? 0);
  const min = Number(m[2] ?? 0);
  const s = Number(m[3] ?? 0);
  const total = h * 3600 + min * 60 + s;
  const pad = (n: number) => String(n).padStart(2, '0');
  const label = h > 0 ? `${h}:${pad(min)}:${pad(s)}` : `${min}:${pad(s)}`;
  return { seconds: total, label };
}
