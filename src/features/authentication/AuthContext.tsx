import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { getSupabaseClient, isSupabaseConfigured } from '@/services/supabase/client';
import { db, LOCAL_DEFAULT_USER_ID } from '@/database/dexieDb';

interface AuthContextValue {
  user: User | null;
  session: Session | null;
  activeUserId: string;
  isConfigured: boolean;
  isLoading: boolean;
  isCloudAuthenticated: boolean;
  signInWithEmail: (email: string, password: string) => Promise<{ error: string | null }>;
  signUpWithEmail: (
    email: string,
    password: string,
    displayName?: string
  ) => Promise<{ error: string | null; needsConfirmation?: boolean }>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [session, setSession] = useState<Session | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(isSupabaseConfigured);

  useEffect(() => {
    const supabase = getSupabaseClient();
    if (!supabase) {
      setIsLoading(false);
      return;
    }

    let mounted = true;
    supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return;
      setSession(data.session ?? null);
      setIsLoading(false);
    });

    const { data: subscription } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      if (nextSession?.user) {
        // Migrate local-user records to authenticated user_id on first sign-in
        void adoptLocalRecordsForUser(nextSession.user.id);
      }
    });

    return () => {
      mounted = false;
      subscription.subscription.unsubscribe();
    };
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user: session?.user ?? null,
      session,
      activeUserId: session?.user?.id ?? LOCAL_DEFAULT_USER_ID,
      isConfigured: isSupabaseConfigured,
      isLoading,
      isCloudAuthenticated: Boolean(session?.user),
      async signInWithEmail(email, password) {
        const supabase = getSupabaseClient();
        if (!supabase) return { error: 'Supabase is not configured.' };
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        return { error: error ? error.message : null };
      },
      async signUpWithEmail(email, password, displayName) {
        const supabase = getSupabaseClient();
        if (!supabase) return { error: 'Supabase is not configured.' };
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: displayName ? { data: { full_name: displayName } } : undefined,
        });
        return {
          error: error ? error.message : null,
          needsConfirmation: Boolean(!error && data.user && !data.session),
        };
      },
      async signOut() {
        const supabase = getSupabaseClient();
        if (!supabase) return;
        await supabase.auth.signOut();
      },
    }),
    [session, isLoading]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}

async function adoptLocalRecordsForUser(cloudUserId: string): Promise<void> {
  await db.transaction(
    'rw',
    [
      db.links,
      db.folders,
      db.categories,
      db.tags,
      db.link_tags,
      db.collections,
      db.collection_links,
      db.import_history,
    ],
    async () => {
      const tables = [
        db.links,
        db.folders,
        db.categories,
        db.tags,
        db.link_tags,
        db.collections,
        db.collection_links,
        db.import_history,
      ] as const;

      for (const table of tables) {
        const localRows = await table.where('user_id').equals(LOCAL_DEFAULT_USER_ID).toArray();
        if (localRows.length > 0) {
          for (const row of localRows) {
            await table.update(row.id, { user_id: cloudUserId } as Record<string, unknown>);
          }
        }
      }
    }
  );
}
