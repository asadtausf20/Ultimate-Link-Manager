import React from 'react';
import {
  BookOpen,
  Code2,
  FileText,
  Globe,
  Instagram,
  MessageSquare,
  RefreshCw,
  Share2,
  WifiOff,
  Youtube,
  CheckCircle2,
  AlertTriangle,
  Clock,
  HardDrive,
} from 'lucide-react';
import type { PlatformType, SyncStatus } from '@/types/domain';
import { cn } from '@/utils/cn';

const PLATFORM_CONFIG: Record<
  PlatformType,
  { label: string; badgeClass: string; Icon: React.ComponentType<{ className?: string }> }
> = {
  youtube: {
    label: 'YouTube',
    badgeClass: 'bg-red-500/10 text-red-600 dark:text-red-400 border-red-500/20',
    Icon: Youtube,
  },
  instagram: {
    label: 'Instagram',
    badgeClass: 'bg-pink-500/10 text-pink-600 dark:text-pink-400 border-pink-500/20',
    Icon: Instagram,
  },
  x: {
    label: 'X / Twitter',
    badgeClass: 'bg-slate-500/10 text-slate-700 dark:text-slate-300 border-slate-500/20',
    Icon: Share2,
  },
  github: {
    label: 'GitHub',
    badgeClass: 'bg-zinc-500/10 text-zinc-700 dark:text-zinc-300 border-zinc-500/20',
    Icon: Code2,
  },
  reddit: {
    label: 'Reddit',
    badgeClass: 'bg-orange-500/10 text-orange-600 dark:text-orange-400 border-orange-500/20',
    Icon: MessageSquare,
  },
  linkedin: {
    label: 'LinkedIn',
    badgeClass: 'bg-blue-600/10 text-blue-600 dark:text-blue-400 border-blue-600/20',
    Icon: Globe,
  },
  medium: {
    label: 'Medium',
    badgeClass: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/20',
    Icon: BookOpen,
  },
  arxiv: {
    label: 'arXiv',
    badgeClass: 'bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/20',
    Icon: FileText,
  },
  docs: {
    label: 'Docs',
    badgeClass: 'bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border-indigo-500/20',
    Icon: BookOpen,
  },
  website: {
    label: 'Web',
    badgeClass: 'bg-sky-500/10 text-sky-600 dark:text-sky-400 border-sky-500/20',
    Icon: Globe,
  },
};

export const PlatformBadge: React.FC<{
  platform: PlatformType;
  compact?: boolean;
  className?: string;
}> = ({ platform, compact = false, className }) => {
  const cfg = PLATFORM_CONFIG[platform] ?? PLATFORM_CONFIG.website;
  const { Icon } = cfg;
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px] font-medium',
        cfg.badgeClass,
        className
      )}
    >
      <Icon className="h-3 w-3 shrink-0" />
      {!compact && <span>{cfg.label}</span>}
    </span>
  );
};

export const SyncStatusBadge: React.FC<{
  status: SyncStatus;
  pendingCount: number;
  conflictCount: number;
  onClick?: () => void;
}> = ({ status, pendingCount, conflictCount, onClick }) => {
  const config: Record<
    SyncStatus,
    { label: string; cls: string; Icon: React.ComponentType<{ className?: string }> }
  > = {
    'local-only': {
      label: 'Local Mode',
      cls: 'bg-secondary text-secondary-foreground border-border',
      Icon: HardDrive,
    },
    synced: {
      label: 'Synced',
      cls: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/20',
      Icon: CheckCircle2,
    },
    pending: {
      label: `Pending (${pendingCount})`,
      cls: 'bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/20',
      Icon: Clock,
    },
    syncing: {
      label: 'Syncing…',
      cls: 'bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/20',
      Icon: RefreshCw,
    },
    offline: {
      label: pendingCount > 0 ? `Offline (${pendingCount})` : 'Offline',
      cls: 'bg-slate-500/10 text-slate-600 dark:text-slate-400 border-slate-500/20',
      Icon: WifiOff,
    },
    error: {
      label: conflictCount > 0 ? `Conflicts (${conflictCount})` : 'Sync Error',
      cls: 'bg-destructive/10 text-destructive border-destructive/20',
      Icon: AlertTriangle,
    },
  };

  const { label, cls, Icon } = config[status];
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition hover:opacity-85',
        cls
      )}
      title="Sync status"
    >
      <Icon className={cn('h-3.5 w-3.5', status === 'syncing' && 'animate-spin')} />
      <span>{label}</span>
    </button>
  );
};
