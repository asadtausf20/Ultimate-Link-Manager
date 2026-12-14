import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '@/database/dexieDb';
import { useAuth } from '@/features/authentication/AuthContext';
import {
  getSyncSnapshot,
  resolveSyncConflict,
  runCloudSync,
  type SyncStateSnapshot,
} from './syncEngine';
import type { SyncConflict } from '@/types/domain';

interface SyncContextValue extends SyncStateSnapshot {
  isOnline: boolean;
  conflicts: SyncConflict[];
  triggerSync: () => Promise<void>;
  resolveConflict: (
    conflictId: string,
    resolution: 'keep_local' | 'keep_remote' | 'merge_notes'
  ) => Promise<void>;
}

const SyncContext = createContext<SyncContextValue | null>(null);

export const SyncProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { activeUserId, isCloudAuthenticated } = useAuth();
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [isSyncing, setIsSyncing] = useState(false);
  const [lastError, setLastError] = useState<string | null>(null);
  const [snapshot, setSnapshot] = useState<SyncStateSnapshot>({
    status: 'local-only',
    pendingCount: 0,
    conflictCount: 0,
    lastSyncedAt: null,
    lastError: null,
  });

  const pendingCountLive = useLiveQuery(() => db.sync_queue.count(), [], 0);
  const conflicts = useLiveQuery(() => db.sync_conflicts.toArray(), [], [] as SyncConflict[]);

  const refreshSnapshot = useCallback(async () => {
    const snap = await getSyncSnapshot(activeUserId, isOnline, isSyncing, lastError);
    setSnapshot(snap);
  }, [activeUserId, isOnline, isSyncing, lastError]);

  useEffect(() => {
    void refreshSnapshot();
  }, [refreshSnapshot, pendingCountLive, conflicts.length]);

  const triggerSync = useCallback(async () => {
    if (!isCloudAuthenticated || !isOnline || isSyncing) return;
    setIsSyncing(true);
    setLastError(null);
    const res = await runCloudSync(activeUserId);
    setIsSyncing(false);
    if (!res.ok && res.error) {
      setLastError(res.error);
    }
    await refreshSnapshot();
  }, [activeUserId, isCloudAuthenticated, isOnline, isSyncing, refreshSnapshot]);

  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
    };
    const handleOffline = () => {
      setIsOnline(false);
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  // Auto-sync when coming back online or when queue gets new items while online
  useEffect(() => {
    if (isCloudAuthenticated && isOnline && pendingCountLive > 0 && !isSyncing) {
      const t = setTimeout(() => {
        void triggerSync();
      }, 1500);
      return () => clearTimeout(t);
    }
  }, [isCloudAuthenticated, isOnline, pendingCountLive, isSyncing, triggerSync]);

  // Initial sync on sign-in
  useEffect(() => {
    if (isCloudAuthenticated && isOnline) {
      void triggerSync();
    }
  }, [isCloudAuthenticated, activeUserId]);

  const handleResolveConflict = useCallback(
    async (
      conflictId: string,
      resolution: 'keep_local' | 'keep_remote' | 'merge_notes'
    ) => {
      await resolveSyncConflict(conflictId, resolution, activeUserId);
      await refreshSnapshot();
    },
    [activeUserId, refreshSnapshot]
  );

  return (
    <SyncContext.Provider
      value={{
        ...snapshot,
        isOnline,
        conflicts,
        triggerSync,
        resolveConflict: handleResolveConflict,
      }}
    >
      {children}
    </SyncContext.Provider>
  );
};

export function useSync(): SyncContextValue {
  const ctx = useContext(SyncContext);
  if (!ctx) throw new Error('useSync must be used within SyncProvider');
  return ctx;
}
