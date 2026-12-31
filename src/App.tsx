import { useEffect } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Group } from './lib/documents';
import { useI18n } from './lib/i18n';
import { supabase, type Member } from './lib/supabase';
import { forgetThisPhone, keepThisPhone } from './lib/notifications';
import { useBackup } from './lib/backup';
import { useAccount } from './lib/useAccount';
import { useDocuments } from './lib/useDocuments';
import { replaceRoute, useRoute } from './lib/useRoute';
import { Add } from './screens/Add';
import { Archive } from './screens/Archive';
import { ArchiveQuestion } from './screens/ArchiveQuestion';
import { Check } from './screens/Check';
import { DocumentView } from './screens/DocumentView';
import { Home } from './screens/Home';
import { Notice } from './screens/Notice';
import { Search } from './screens/Search';
import { Settings } from './screens/Settings';
import { SignIn } from './screens/SignIn';
import { Viewer } from './screens/Viewer';

export function App() {
  const { t } = useI18n();
  if (!supabase) return <Notice title={t('setupTitle')} text={t('setupHelp')} />;
  return <ConnectedApp client={supabase} />;
}

function ConnectedApp({ client }: { client: SupabaseClient }) {
  const { t, setLanguage } = useI18n();
  const { account, reload, updateMe } = useAccount(client);
  const memberId = account.status === 'ready' ? account.me.id : null;

  // Use the language saved with the account, once per sign-in.
  useEffect(() => {
    if (account.status === 'ready') setLanguage(account.me.language);
  }, [memberId]);

  // The next person to use this phone must not get your reminders.
  const signOut = () => void forgetThisPhone(client).finally(() => client.auth.signOut());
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
      return (
        <SignedIn
          key={account.me.id}
          client={client}
          me={account.me}
          members={account.members}
          onSaveMe={updateMe}
          onSignOut={signOut}
        />
      );
  }
}

interface SignedInProps {
  client: SupabaseClient;
  me: Member;
  members: Member[];
  onSaveMe: (changes: Partial<Pick<Member, 'display_name' | 'language'>>) => Promise<boolean>;
  onSignOut: () => void;
}

function SignedIn({ client, me, members, onSaveMe, onSignOut }: SignedInProps) {
  const { t } = useI18n();
  const [screen, id, part] = useRoute();
  const { docs, reload } = useDocuments(client);
  const backup = useBackup(client);

  useEffect(() => {
    void keepThisPhone(client);
    // A tapped reminder asks the open app to show its receipt.
    const onMessage = (event: MessageEvent) => {
      const path = event.data?.open;
      if (typeof path === 'string' && path.startsWith('#/')) window.location.hash = path;
    };
    navigator.serviceWorker?.addEventListener('message', onMessage);
    return () => navigator.serviceWorker?.removeEventListener('message', onMessage);
  }, [client]);

  // Every screen starts at the top, like a page of its own.
  useEffect(() => {
    // The braces matter: newer browsers return a promise here, which React rejects.
    void window.scrollTo(0, 0);
  }, [screen, id, part]);

  // An old notification can ask about something that is already in the archive.
  const isAnswered = screen === 'document' && part === 'archive' && docs?.some((d) => d.id === id && d.archived_at);
  useEffect(() => {
    if (isAnswered) replaceRoute(`document/${id}`);
  }, [isAnswered, id]);

  const changePassword = async (current: string, next: string) => {
    const { error } = await client.auth.updateUser({ password: next, current_password: current });
    return !error;
  };

  if (screen === 'settings')
    return <Settings client={client} me={me} members={members} onSave={onSaveMe} onChangePassword={changePassword} onSignOut={onSignOut} />;

  if (screen === 'add')
    return (
      <Add
        client={client}
        me={me}
        onSaved={async (newId) => {
          await reload();
          replaceRoute(`document/${newId}/check`);
        }}
      />
    );

  if (screen === 'search' && docs) return <Search docs={docs} />;

  if (screen === 'archive' && docs) return <Archive docs={docs} />;

  if (screen === 'document' && docs) {
    const doc = docs.find((d) => d.id === id);
    const isGroup = part === 'main' || part === 'product' || part === 'warranty_card';
    if (doc && part === 'check')
      return (
        <Check
          key={doc.id}
          client={client}
          me={me}
          members={members}
          doc={doc}
          onDone={async (id) => {
            await reload();
            replaceRoute(`document/${id}`);
          }}
        />
      );
    if (doc && part === 'archive' && !doc.archived_at)
      return (
        <ArchiveQuestion
          key={doc.id}
          client={client}
          doc={doc}
          onDone={async () => {
            replaceRoute('');
            await reload();
          }}
        />
      );
    if (doc && isGroup) return <Viewer client={client} doc={doc} group={part as Group} />;
    if (doc)
      return (
        <DocumentView
          key={doc.id}
          client={client}
          me={me}
          members={members}
          doc={doc}
          onChanged={reload}
          onDeleted={async () => {
            replaceRoute('');
            await reload();
          }}
        />
      );
    return (
      <Notice title={t('notFound')} text={t('notFoundHelp')}>
        <a className="primary" href="#/">
          {t('back')}
        </a>
      </Notice>
    );
  }

  return <Home me={me} members={members} docs={docs} backupLate={backup?.late ?? false} onRetry={() => void reload()} />;
}
