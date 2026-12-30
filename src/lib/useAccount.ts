import { useCallback, useEffect, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { MEMBER_FIELDS, type Member } from './supabase';

export type Account =
  | { status: 'loading' }
  | { status: 'signedOut' }
  | { status: 'notInvited'; email: string }
  | { status: 'error' }
  | { status: 'ready'; me: Member; members: Member[] };

async function loadAccount(client: SupabaseClient, email: string): Promise<Account> {
  const claimed = await client.rpc('claim_membership');
  if (claimed.error) return { status: 'error' };
  const mine = (claimed.data as Member[])[0];
  if (!mine) return { status: 'notInvited', email };

  const { data, error } = await client.from('members').select(MEMBER_FIELDS).order('created_at').order('display_name');
  if (error) return { status: 'error' };
  const members = data as Member[];
  const me = members.find((m) => m.id === mine.id);
  return me ? { status: 'ready', me, members } : { status: 'error' };
}

export function useAccount(client: SupabaseClient) {
  const [account, setAccount] = useState<Account>({ status: 'loading' });
  const [user, setUser] = useState<{ id: string; email: string } | null | undefined>(undefined);

  useEffect(() => {
    const { data } = client.auth.onAuthStateChange((_event, session) => {
      const next = session ? { id: session.user.id, email: session.user.email ?? '' } : null;
      // Tokens refresh in the background. Only a different person needs a reload.
      setUser((old) => (old && next && old.id === next.id ? old : next));
    });
    return () => data.subscription.unsubscribe();
  }, [client]);

  const load = useCallback(async () => {
    if (!user) return;
    setAccount({ status: 'loading' });
    setAccount(await loadAccount(client, user.email));
  }, [client, user]);

  useEffect(() => {
    if (user === undefined) return;
    if (user === null) {
      setAccount({ status: 'signedOut' });
      return;
    }
    let current = true;
    setAccount({ status: 'loading' });
    void loadAccount(client, user.email).then((result) => {
      if (current) setAccount(result);
    });
    return () => {
      current = false;
    };
  }, [client, user]);

  const updateMe = useCallback(
    async (changes: Partial<Pick<Member, 'display_name' | 'language'>>): Promise<boolean> => {
      if (account.status !== 'ready') return false;
      const id = account.me.id;
      const { data, error } = await client.from('members').update(changes).eq('id', id).select(MEMBER_FIELDS).single();
      if (error) return false;
      const me = data as Member;
      setAccount((old) =>
        old.status === 'ready' ? { status: 'ready', me, members: old.members.map((m) => (m.id === id ? me : m)) } : old,
      );
      return true;
    },
    [account, client],
  );

  return { account, reload: load, updateMe };
}
