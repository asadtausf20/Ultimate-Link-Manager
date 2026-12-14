import React, { useState } from 'react';
import {
  ExternalLink,
  Play,
  ShieldAlert,
  Globe,
  Clock,
  User,
  Instagram,
  Clapperboard,
  X as XIcon,
} from 'lucide-react';
import type { LinkRecord } from '@/types/domain';
import { PlatformBadge } from '@/components/common/PlatformBadge';
import { cn } from '@/utils/cn';

interface RichPreviewCardProps {
  link: LinkRecord;
  allowInteractiveEmbed?: boolean;
  aspect?: 'native' | 'video' | 'compact' | 'tall';
  className?: string;
}

function resolveNativeAspectClass(link: LinkRecord): string {
  if (link.platform === 'instagram') {
    const isReel =
      link.media_type === 'reel' || link.metadata?.instagramKind === 'reel';
    return isReel ? 'aspect-[9/16]' : 'aspect-[4/5]';
  }
  if (link.platform === 'youtube') {
    return link.metadata?.youtubeIsShort || link.media_type === 'short'
      ? 'aspect-[9/16]'
      : 'aspect-video';
  }
  if (link.platform === 'x') {
    return 'min-h-[156px]';
  }
  return 'aspect-[16/10]';
}

export const RichPreviewCard: React.FC<RichPreviewCardProps> = ({
  link,
  allowInteractiveEmbed = true,
  aspect = 'video',
  className,
}) => {
  const [embedActive, setEmbedActive] = useState(false);
  const [imgError, setImgError] = useState(false);

  const ytEmbedUrl =
    link.platform === 'youtube' ? link.metadata?.embedUrl : undefined;
  const igEmbedUrl =
    link.platform === 'instagram' ? link.metadata?.embedUrl : undefined;
  const canEmbedYouTube = Boolean(allowInteractiveEmbed && ytEmbedUrl);
  const canEmbedInstagram = Boolean(allowInteractiveEmbed && igEmbedUrl);

  const frameCls =
    aspect === 'native'
      ? resolveNativeAspectClass(link)
      : aspect === 'compact'
      ? 'h-36'
      : aspect === 'tall'
      ? 'h-80'
      : 'aspect-video';

  if (embedActive && canEmbedYouTube && ytEmbedUrl) {
    return (
      <div
        className={cn(
          'relative w-full overflow-hidden rounded-lg border bg-black',
          frameCls,
          className
        )}
      >
        <iframe
          src={`${ytEmbedUrl}${ytEmbedUrl.includes('?') ? '&' : '?'}autoplay=1`}
          title={link.title}
          className="h-full w-full border-0"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
          allowFullScreen
          loading="lazy"
        />
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setEmbedActive(false);
          }}
          className="absolute right-2 top-2 rounded-full bg-black/75 p-1 text-white hover:bg-black"
          title="Close player"
          aria-label="Close video player"
        >
          <XIcon className="h-3.5 w-3.5" />
        </button>
      </div>
    );
  }

  if (embedActive && canEmbedInstagram && igEmbedUrl) {
    return (
      <div
        className={cn(
          'flex flex-col overflow-hidden rounded-lg border bg-card',
          className
        )}
      >
        <div
          className={cn(
            'relative w-full bg-muted',
            aspect === 'native' ? 'h-[420px]' : 'h-96'
          )}
        >
          <iframe
            src={igEmbedUrl}
            title={link.title}
            className="h-full w-full border-0"
            loading="lazy"
          />
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setEmbedActive(false);
            }}
            className="absolute right-2 top-2 rounded-full bg-black/75 p-1 text-white hover:bg-black"
            title="Close embed"
            aria-label="Close Instagram embed"
          >
            <XIcon className="h-3.5 w-3.5" />
          </button>
        </div>
        <div className="flex items-center justify-between gap-2 border-t bg-muted/40 px-3 py-1.5 text-[11px] text-muted-foreground">
          <span className="truncate">If login is required by Instagram:</span>
          <a
            href={link.original_url}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            className="inline-flex shrink-0 items-center gap-1 font-medium text-primary hover:underline"
          >
            Open <ExternalLink className="h-3 w-3" />
          </a>
        </div>
      </div>
    );
  }

  const isInstagramPoster =
    link.platform === 'instagram' && (!link.thumbnail_url || imgError);
  const isXCard = link.platform === 'x' && (!link.thumbnail_url || imgError);

  return (
    <div
      className={cn(
        'group relative overflow-hidden rounded-lg border bg-muted/40',
        frameCls,
        className
      )}
    >
      {link.thumbnail_url && !imgError ? (
        <img
          src={link.thumbnail_url}
          alt={link.title}
          loading="lazy"
          onError={() => setImgError(true)}
          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
        />
      ) : isInstagramPoster ? (
        <div className="flex h-full w-full flex-col items-center justify-center gap-2.5 bg-slate-900 p-4 text-center text-slate-100">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-pink-400/30 bg-pink-500/15 text-pink-400">
            {link.media_type === 'reel' || link.metadata?.instagramKind === 'reel' ? (
              <Clapperboard className="h-6 w-6" />
            ) : (
              <Instagram className="h-6 w-6" />
            )}
          </div>
          <div className="space-y-1">
            <div className="text-xs font-semibold">
              {link.media_type === 'reel' || link.metadata?.instagramKind === 'reel'
                ? 'Instagram Reel'
                : 'Instagram Post'}
            </div>
            {(link.metadata?.author || link.sender) && (
              <div className="text-[11px] text-slate-300">
                {link.metadata?.author || `Shared by ${link.sender}`}
              </div>
            )}
            <p className="line-clamp-3 max-w-[220px] text-[11px] text-slate-400">
              {link.description || link.original_context || link.title}
            </p>
          </div>
          <span className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-0.5 text-[10px] text-slate-300">
            <ShieldAlert className="h-3 w-3 text-pink-400" />
            Thumbnail hidden by Instagram auth
          </span>
        </div>
      ) : isXCard ? (
        <div className="flex h-full w-full flex-col justify-between bg-card p-4 text-left">
          <div className="flex items-center gap-2 pt-5">
            <div className="flex h-7 w-7 items-center justify-center rounded-full bg-slate-900 text-xs font-bold text-white dark:bg-slate-100 dark:text-slate-900">
              X
            </div>
            <div className="text-xs">
              <div className="font-semibold">
                {link.metadata?.xUsername ? `@${link.metadata.xUsername}` : 'X Post'}
              </div>
              <div className="text-[10px] text-muted-foreground">{link.domain}</div>
            </div>
          </div>
          <p className="mt-2 line-clamp-4 text-xs text-foreground/90">
            {link.description || link.original_context || link.title}
          </p>
        </div>
      ) : (
        <div className="flex h-full w-full flex-col items-center justify-center gap-2 p-4 text-center">
          <div className="flex items-center gap-2">
            {link.favicon_url ? (
              <img
                src={link.favicon_url}
                alt=""
                className="h-6 w-6 rounded"
                loading="lazy"
                onError={(e) => {
                  (e.currentTarget as HTMLImageElement).style.display = 'none';
                }}
              />
            ) : (
              <Globe className="h-6 w-6 text-muted-foreground" />
            )}
            <PlatformBadge platform={link.platform} />
          </div>
          <p className="line-clamp-2 max-w-xs text-xs font-medium text-foreground/85">
            {link.title || link.domain}
          </p>
        </div>
      )}

      {/* Top badges */}
      <div className="pointer-events-none absolute left-2 top-2 flex items-center gap-1.5">
        <PlatformBadge platform={link.platform} />
        {(link.metadata?.youtubeIsShort || link.media_type === 'short') && (
          <span className="rounded bg-black/80 px-1.5 py-0.5 text-[10px] font-semibold text-white">
            SHORT
          </span>
        )}
        {link.platform === 'instagram' &&
          (link.media_type === 'reel' || link.metadata?.instagramKind === 'reel') && (
            <span className="rounded bg-pink-600/90 px-1.5 py-0.5 text-[10px] font-semibold text-white">
              REEL
            </span>
          )}
      </div>

      {/* Duration badge if available */}
      {link.metadata?.durationLabel && (
        <span className="pointer-events-none absolute bottom-2 right-2 inline-flex items-center gap-1 rounded bg-black/80 px-1.5 py-0.5 text-[11px] font-medium text-white">
          <Clock className="h-3 w-3" />
          {link.metadata.durationLabel}
        </span>
      )}

      {/* Channel / Author pill */}
      {(link.metadata?.channelName || link.metadata?.author) &&
        !link.metadata?.durationLabel && (
          <span className="pointer-events-none absolute bottom-2 left-2 inline-flex max-w-[75%] items-center gap-1 truncate rounded bg-black/70 px-1.5 py-0.5 text-[11px] text-white">
            <User className="h-3 w-3 shrink-0" />
            <span className="truncate">
              {link.metadata.channelName || link.metadata.author}
            </span>
          </span>
        )}

      {/* Play / Embed Trigger */}
      {(canEmbedYouTube || canEmbedInstagram) && (
        <div
          className={cn(
            'absolute inset-0 flex items-center justify-center transition',
            isInstagramPoster
              ? 'items-end pb-3 bg-transparent'
              : 'bg-black/15 opacity-95 group-hover:bg-black/30'
          )}
        >
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setEmbedActive(true);
            }}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold shadow-lg transition hover:scale-105',
              link.platform === 'youtube'
                ? 'bg-red-600 text-white'
                : 'bg-pink-600 text-white'
            )}
          >
            <Play className="h-3.5 w-3.5 fill-current" />
            {canEmbedYouTube ? 'Play Video' : 'Load Reel / Post'}
          </button>
        </div>
      )}
    </div>
  );
};
