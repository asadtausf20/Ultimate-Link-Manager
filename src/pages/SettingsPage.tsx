import React, { useState } from 'react';
import {
  AlertTriangle,
  Cloud,
  Download,
  FileSpreadsheet,
  Globe,
  HardDrive,
  LogOut,
  Moon,
  RefreshCw,
  ShieldCheck,
  Sun,
  Upload,
} from 'lucide-react';
import type {
  CategoryRecord,
  FolderRecord,
  LinkRecord,
  LinkTagRecord,
  TagRecord,
} from '@/types/domain';
import { useAuth } from '@/features/authentication/AuthContext';
import { useTheme } from '@/app/ThemeContext';
import { useSync } from '@/features/synchronization/SyncContext';
import {
  exportLinksToCsv,
  exportLinksToNetscapeHtml,
  exportUlmBackupPayload,
  getBackupFilename,
  restoreUlmBackup,
  triggerFileDownload,
  validateAndPreviewBackup,
  type BackupValidationPreview,
} from '@/features/backup/backupService';
import { SyncStatusBadge } from '@/components/common/PlatformBadge';
import { cn } from '@/utils/cn';

interface SettingsPageProps {
  links: LinkRecord[];
  folders: FolderRecord[];
  categories: CategoryRecord[];
  tags: TagRecord[];
  linkTags: LinkTagRecord[];
  onNotify: (msg: string) => void;
}

export const SettingsPage: React.FC<SettingsPageProps> = ({
  links,
  folders,
  categories,
  tags,
  linkTags,
  onNotify,
}) => {
  const auth = useAuth();
  const { theme, setTheme } = useTheme();
  const sync = useSync();

  // Auth form state
  const [authMode, setAuthMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authInfo, setAuthInfo] = useState<string | null>(null);
  const [authBusy, setAuthBusy] = useState(false);

  // Backup / Restore state
  const [restorePreview, setRestorePreview] = useState<BackupValidationPreview | null>(
    null
  );
  const [restoreMode, setRestoreMode] = useState<'merge' | 'replace'>('merge');
  const [restoreBusy, setRestoreBusy] = useState(false);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthInfo(null);
    setAuthBusy(true);
    try {
      if (authMode === 'signin') {
        const res = await auth.signInWithEmail(email, password);
        if (res.error) setAuthError(res.error);
        else onNotify('Signed in to cloud sync');
      } else {
        const res = await auth.signUpWithEmail(email, password, displayName);
        if (res.error) setAuthError(res.error);
        else if (res.needsConfirmation) {
          setAuthInfo('Check your email to confirm your account before signing in.');
        } else {
          onNotify('Account created and signed in');
        }
      }
    } finally {
      setAuthBusy(false);
    }
  };

  const handleExportUlmJson = async () => {
    const payload = await exportUlmBackupPayload(auth.activeUserId);
    triggerFileDownload(
      getBackupFilename(),
      JSON.stringify(payload, null, 2),
      'application/json'
    );
    onNotify('Exported ULM JSON backup');
  };

  const handleExportCsv = () => {
    const folderMap = new Map(folders.map((f) => [f.id, f.name]));
    const catMap = new Map(categories.map((c) => [c.id, c.name]));
    const tagById = new Map(tags.map((t) => [t.id, t.name]));
    const tagNamesByLinkId = new Map<string, string[]>();
    for (const lt of linkTags) {
      const name = tagById.get(lt.tag_id);
      if (!name) continue;
      const arr = tagNamesByLinkId.get(lt.link_id) ?? [];
      arr.push(name);
      tagNamesByLinkId.set(lt.link_id, arr);
    }

    const csv = exportLinksToCsv(
      links.filter((l) => !l.is_deleted),
      folderMap,
      catMap,
      tagNamesByLinkId
    );
    triggerFileDownload(
      `ULM_Export_${new Date().toISOString().slice(0, 10)}.csv`,
      csv,
      'text/csv;charset=utf-8'
    );
    onNotify('Exported CSV library');
  };

  const handleExportHtmlBookmarks = () => {
    const html = exportLinksToNetscapeHtml(links, folders);
    triggerFileDownload(
      `ULM_Bookmarks_${new Date().toISOString().slice(0, 10)}.html`,
      html,
      'text/html;charset=utf-8'
    );
    onNotify('Exported HTML bookmarks');
  };

  const handleBackupFileSelected = async (file: File | undefined) => {
    if (!file) return;
    const text = await file.text();
    const preview = await validateAndPreviewBackup(text, auth.activeUserId);
    setRestorePreview(preview);
  };

  const handleConfirmRestore = async () => {
    if (!restorePreview?.isValid || !restorePreview.payload) return;
    if (
      restoreMode === 'replace' &&
      !window.confirm(
        'Replace mode will overwrite your current local library with the backup contents. Continue?'
      )
    ) {
      return;
    }

    setRestoreBusy(true);
    try {
      await restoreUlmBackup(restorePreview.payload, auth.activeUserId, restoreMode);
      setRestorePreview(null);
      onNotify(`Backup restored (${restoreMode} mode)`);
    } finally {
      setRestoreBusy(false);
    }
  };

  return (
    <div className="flex-1 overflow-y-auto p-4 lg:p-6">
      <div className="mx-auto max-w-4xl space-y-6">
        {/* Theme */}
        <section className="rounded-xl border bg-card p-5 space-y-3">
          <h2 className="text-sm font-semibold">Appearance</h2>
          <div className="flex flex-wrap gap-2">
            {(
              [
                { id: 'light', label: 'Light', Icon: Sun },
                { id: 'dark', label: 'Dark', Icon: Moon },
                { id: 'system', label: 'System', Icon: HardDrive },
              ] as const
            ).map(({ id, label, Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setTheme(id)}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium',
                  theme === id
                    ? 'border-primary bg-primary/10 text-primary'
                    : 'hover:bg-muted'
                )}
              >
                <Icon className="h-3.5 w-3.5" />
                {label}
              </button>
            ))}
          </div>
        </section>

        {/* Cloud Sync & Supabase Authentication */}
        <section className="rounded-xl border bg-card p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Cloud className="h-4 w-4 text-primary" />
              <h2 className="text-sm font-semibold">Cloud Account & Synchronization</h2>
            </div>
            <SyncStatusBadge
              status={sync.status}
              pendingCount={sync.pendingCount}
              conflictCount={sync.conflictCount}
              onClick={() => void sync.triggerSync()}
            />
          </div>

          {!auth.isConfigured ? (
            <div className="rounded-lg border bg-muted/40 p-3 text-xs text-muted-foreground space-y-1">
              <p className="font-medium text-foreground">
                Running in Zero-Cost Local-Only Mode
              </p>
              <p>
                All links, folders, notes, and backups work locally in IndexedDB without any cloud credentials. To enable multi-device cloud sync, configure{' '}
                <code className="rounded bg-muted px-1">VITE_SUPABASE_URL</code> and{' '}
                <code className="rounded bg-muted px-1">VITE_SUPABASE_ANON_KEY</code> in{' '}
                <code className="rounded bg-muted px-1">.env</code>.
              </p>
            </div>
          ) : auth.isCloudAuthenticated ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-muted/30 p-3 text-xs">
              <div>
                <div className="font-medium text-foreground">
                  Signed in as {auth.user?.email}
                </div>
                <div className="text-muted-foreground">
                  Pending changes: {sync.pendingCount} · Last synced:{' '}
                  {sync.lastSyncedAt ?? 'Not yet'}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void sync.triggerSync()}
                  className="inline-flex items-center gap-1.5 rounded-lg border bg-background px-3 py-1.5 font-medium hover:bg-muted"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Sync Now
                </button>
                <button
                  type="button"
                  onClick={() => void auth.signOut()}
                  className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-destructive hover:bg-destructive/10"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Sign Out
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleAuthSubmit} className="space-y-3 rounded-lg border p-4">
              <div className="flex gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => setAuthMode('signin')}
                  className={cn(
                    'rounded-md px-3 py-1 font-medium',
                    authMode === 'signin' ? 'bg-primary text-primary-foreground' : 'bg-muted'
                  )}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => setAuthMode('signup')}
                  className={cn(
                    'rounded-md px-3 py-1 font-medium',
                    authMode === 'signup' ? 'bg-primary text-primary-foreground' : 'bg-muted'
                  )}
                >
                  Create Account
                </button>
              </div>

              {authMode === 'signup' && (
                <input
                  placeholder="Display name"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="w-full rounded-lg border bg-background px-3 py-2 text-xs"
                />
              )}
              <input
                type="email"
                required
                placeholder="Email address"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-lg border bg-background px-3 py-2 text-xs"
              />
              <input
                type="password"
                required
                minLength={6}
                placeholder="Password (min 6 chars)"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-lg border bg-background px-3 py-2 text-xs"
              />
              {authError && <p className="text-xs text-destructive">{authError}</p>}
              {authInfo && <p className="text-xs text-emerald-600">{authInfo}</p>}
              <button
                type="submit"
                disabled={authBusy}
                className="rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground"
              >
                {authBusy
                  ? 'Working…'
                  : authMode === 'signin'
                  ? 'Sign In'
                  : 'Sign Up'}
              </button>
            </form>
          )}

          {/* Conflict Resolution UI */}
          {sync.conflicts.length > 0 && (
            <div className="space-y-2 rounded-lg border border-destructive/40 bg-destructive/5 p-3">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-destructive">
                <AlertTriangle className="h-4 w-4" />
                {sync.conflicts.length} Sync Conflict(s) Need Your Decision
              </div>
              {sync.conflicts.map((c) => (
                <div
                  key={c.id}
                  className="rounded-md border bg-card p-3 text-xs space-y-2"
                >
                  <div className="font-medium">
                    Table: {c.table} · Record: {c.record_id}
                  </div>
                  <div className="grid gap-2 sm:grid-cols-2">
                    <div className="rounded bg-muted/50 p-2">
                      <div className="font-semibold">Local Version</div>
                      <div className="truncate">
                        {String(c.local_record.title ?? c.local_record.name ?? c.record_id)}
                      </div>
                    </div>
                    <div className="rounded bg-muted/50 p-2">
                      <div className="font-semibold">Cloud Version</div>
                      <div className="truncate">
                        {String(c.remote_record.title ?? c.remote_record.name ?? c.record_id)}
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => void sync.resolveConflict(c.id, 'keep_local')}
                      className="rounded border px-2.5 py-1 hover:bg-muted"
                    >
                      Keep Local
                    </button>
                    <button
                      type="button"
                      onClick={() => void sync.resolveConflict(c.id, 'keep_remote')}
                      className="rounded border px-2.5 py-1 hover:bg-muted"
                    >
                      Keep Cloud
                    </button>
                    {c.table === 'links' && (
                      <button
                        type="button"
                        onClick={() => void sync.resolveConflict(c.id, 'merge_notes')}
                        className="rounded bg-primary px-2.5 py-1 text-primary-foreground"
                      >
                        Merge Notes
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Backup & Restore (Data Ownership) */}
        <section className="rounded-xl border bg-card p-5 space-y-4">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-emerald-600" />
            <div>
              <h2 className="text-sm font-semibold">Portable Backup & Restore</h2>
              <p className="text-xs text-muted-foreground">
                Full data ownership independent of Supabase. Preserves UUIDs, nested folders, notes, metadata, timestamps, and original context.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void handleExportUlmJson()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3.5 py-2 text-xs font-semibold text-primary-foreground"
            >
              <Download className="h-3.5 w-3.5" />
              Export ULM Backup (.ulm.json)
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium hover:bg-muted"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" />
              Export CSV
            </button>
            <button
              type="button"
              onClick={handleExportHtmlBookmarks}
              className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium hover:bg-muted"
            >
              <Globe className="h-3.5 w-3.5" />
              Export HTML Bookmarks
            </button>
          </div>

          <div className="border-t pt-4 space-y-3">
            <label className="block text-xs font-semibold">
              Restore from `.ulm.json` Backup
            </label>
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border bg-background px-3 py-2 text-xs font-medium hover:bg-muted">
              <Upload className="h-3.5 w-3.5" />
              Select Backup File…
              <input
                type="file"
                accept=".json,.ulm.json"
                onChange={(e) => void handleBackupFileSelected(e.target.files?.[0])}
                className="hidden"
              />
            </label>

            {restorePreview && (
              <div className="rounded-lg border bg-muted/30 p-4 text-xs space-y-3">
                {!restorePreview.isValid ? (
                  <div className="text-destructive space-y-1">
                    <div className="font-semibold">Backup validation failed:</div>
                    {restorePreview.errors.map((err, i) => (
                      <div key={i}>• {err}</div>
                    ))}
                  </div>
                ) : (
                  <>
                    <div className="font-semibold text-emerald-600">
                      Valid ULM Schema v1 Backup
                    </div>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                      <div>Links: {restorePreview.counts.links}</div>
                      <div>Folders: {restorePreview.counts.folders}</div>
                      <div>Categories: {restorePreview.counts.categories}</div>
                      <div>Tags: {restorePreview.counts.tags}</div>
                      <div>Collections: {restorePreview.counts.collections}</div>
                      <div>Imports: {restorePreview.counts.import_history}</div>
                      <div>Dup Link IDs: {restorePreview.duplicateLinkIds}</div>
                      <div>Dup Folder IDs: {restorePreview.duplicateFolderIds}</div>
                    </div>

                    {restorePreview.warnings.length > 0 && (
                      <div className="rounded bg-amber-500/10 p-2 text-amber-700 dark:text-amber-300">
                        {restorePreview.warnings.map((w, i) => (
                          <div key={i}>{w}</div>
                        ))}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-4">
                      <label className="inline-flex items-center gap-1.5">
                        <input
                          type="radio"
                          name="restore-mode"
                          checked={restoreMode === 'merge'}
                          onChange={() => setRestoreMode('merge')}
                        />
                        <span>Merge with existing library</span>
                      </label>
                      <label className="inline-flex items-center gap-1.5 text-destructive">
                        <input
                          type="radio"
                          name="restore-mode"
                          checked={restoreMode === 'replace'}
                          onChange={() => setRestoreMode('replace')}
                        />
                        <span>Replace entire library</span>
                      </label>
                    </div>

                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={restoreBusy}
                        onClick={() => void handleConfirmRestore()}
                        className="rounded-lg bg-primary px-3.5 py-1.5 font-semibold text-primary-foreground"
                      >
                        {restoreBusy ? 'Restoring…' : 'Confirm Restore'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setRestorePreview(null)}
                        className="rounded-lg border px-3 py-1.5 hover:bg-muted"
                      >
                        Cancel
                      </button>
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
        </section>

        {/* Free-Tier & Privacy Notes */}
        <section className="rounded-xl border bg-card p-5 text-xs text-muted-foreground space-y-1.5">
          <h2 className="text-sm font-semibold text-foreground">
            Zero-Cost Architecture & Free-Tier Limits
          </h2>
          <p>
            • Local IndexedDB storage is unlimited within browser quota and works 100% offline at zero cost.
          </p>
          <p>
            • Supabase Free Tier includes 500 MB PostgreSQL database, 5 GB egress/month, 50,000 monthly active auth users, and 500,000 Edge Function invocations/month. Inactive free projects pause after 7 days without requests.
          </p>
          <p>
            • Private WhatsApp chat context is parsed locally in your browser and never sent to external AI services.
          </p>
        </section>
      </div>
    </div>
  );
};
