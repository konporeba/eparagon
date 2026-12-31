import { useEffect, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';

export interface BackupStatus {
  /** When the last complete copy was made. */
  last: string | null;
  /** True when that was more than three days ago. */
  late: boolean;
}

/** null while loading, or when it can't be read. It must never get in the way of the app. */
export function useBackup(client: SupabaseClient): BackupStatus | null {
  const [status, setStatus] = useState<BackupStatus | null>(null);
  useEffect(() => {
    let current = true;
    void client.rpc('backup_status').then(({ data }) => {
      if (current && data) setStatus(data as BackupStatus);
    });
    return () => {
      current = false;
    };
  }, [client]);
  return status;
}
