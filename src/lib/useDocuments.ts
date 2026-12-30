import { useCallback, useEffect, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { listDocuments, type Doc } from './documents';

/** undefined while loading, null when loading failed */
export function useDocuments(client: SupabaseClient) {
  const [docs, setDocs] = useState<Doc[] | null | undefined>(undefined);

  const reload = useCallback(async () => {
    try {
      setDocs(await listDocuments(client));
    } catch {
      // Keep showing what is already there if a refresh fails.
      setDocs((old) => old ?? null);
    }
  }, [client]);

  useEffect(() => {
    void reload();
    // Something may have been added on another phone while the app was in the background.
    const onReturn = () => {
      if (document.visibilityState === 'visible') void reload();
    };
    document.addEventListener('visibilitychange', onReturn);
    return () => document.removeEventListener('visibilitychange', onReturn);
  }, [reload]);

  return { docs, reload };
}
