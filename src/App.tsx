import { useEffect, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { useI18n } from './lib/i18n';
import { supabase } from './lib/supabase';
import { useAccount } from './lib/useAccount';
import { Home } from './screens/Home';
import { Notice } from './screens/Notice';
import { Settings } from './screens/Settings';
import { SignIn } from './screens/SignIn';

export function App() {
  const { t } = useI18n();
  if (!supabase) return <Notice title={t('setupTitle')} text={t('setupHelp')} />;
  return <ConnectedApp client={supabase} />;
}

function ConnectedApp({ client }: { client: SupabaseClient }) {
  const { t, setLanguage } = useI18n();
  const { account, reload, updateMe } = useAccount(client);
  const [view, setView] = useState<'home' | 'settings'>('home');
  const memberId = account.status === 'ready' ? account.me.id : null;

  // Use the language saved with the account, once per sign-in.
  useEffect(() => {
    setView('home');
    if (account.status === 'ready') setLanguage(account.me.language);
  }, [memberId]);

  const signOut = () => void client.auth.signOut();
  const signOutButton = (
    <button type="button" className="secondary" onClick={signOut}>
      {t('signOut')}
    </button>
  );
  const retryButton = (
    <button type="button" className="primary" onClick={() => void reload()}>
      {t('tryAgain')}
    </button>
  );

  switch (account.status) {
    case 'loading':
      return (
        <p className="loading" role="status">
          {t('loading')}
        </p>
      );
    case 'signedOut':
      return <SignIn client={client} />;
    case 'notInvited':
      return (
        <Notice title={t('notInvitedTitle')} text={t('notInvitedHelp', { email: account.email })}>
          {retryButton}
          {signOutButton}
        </Notice>
      );
    case 'error':
      return (
        <Notice title={t('errorGeneric')} text="">
          {retryButton}
          {signOutButton}
        </Notice>
      );
    case 'ready':
      return view === 'home' ? (
        <Home name={account.me.display_name} onSettings={() => setView('settings')} />
      ) : (
        <Settings
          me={account.me}
          members={account.members}
          onSave={updateMe}
          onBack={() => setView('home')}
          onSignOut={signOut}
        />
      );
  }
}
