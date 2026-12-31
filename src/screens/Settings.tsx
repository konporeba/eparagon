import { useState, type FormEvent } from 'react';
import { BackLink, LanguageSwitch, Message, PasswordField, TornHeader } from '../components/ui';
import type { SupabaseClient } from '@supabase/supabase-js';
import { Reminders } from '../components/Reminders';
import { useBackup } from '../lib/backup';
import { formatDay, today } from '../lib/format';
import { useI18n } from '../lib/i18n';
import type { Member } from '../lib/supabase';

interface Props {
  client: SupabaseClient;
  me: Member;
  members: Member[];
  onSave: (changes: Partial<Pick<Member, 'display_name' | 'language'>>) => Promise<boolean>;
  onChangePassword: (current: string, next: string) => Promise<boolean>;
  onSignOut: () => void;
}

export function Settings({ client, me, members, onSave, onChangePassword, onSignOut }: Props) {
  const { t, language } = useI18n();
  const backup = useBackup(client);
  const [name, setName] = useState(me.display_name);
  const [result, setResult] = useState<'saved' | 'errorGeneric' | null>(null);

  async function save(changes: Parameters<Props['onSave']>[0]) {
    setResult(null);
    setResult((await onSave(changes)) ? 'saved' : 'errorGeneric');
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    void save({ display_name: name.trim() });
  }

  return (
    <div className="screen">
      <TornHeader>
        <BackLink href="#/" label={t('back')} />
        <h1>{t('settings')}</h1>
      </TornHeader>
      <main>
        <Reminders client={client} />
        <form onSubmit={submit}>
          <label>
            {t('yourName')}
            <input required maxLength={40} pattern=".*\S.*" value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <button className="primary" disabled={name.trim() === me.display_name}>
            {t('save')}
          </button>
        </form>
        <section>
          <h2>{t('language')}</h2>
          <LanguageSwitch onChange={(language) => void save({ language })} />
        </section>
        {result && <Message tone={result === 'saved' ? 'ok' : 'error'}>{t(result)}</Message>}
        <section>
          <h2>{t('household')}</h2>
          <ul className="people">
            {members.map((m) => (
              <li key={m.id}>
                <span>
                  <strong>{m.display_name}</strong>
                  {m.id === me.id && ` (${t('you')})`}
                </span>
                <small>{m.user_id ? m.email : t('waiting')}</small>
              </li>
            ))}
          </ul>
        </section>
        {backup && (
          <section>
            <h2>{t('backup')}</h2>
            <p>{backup.last ? t('backupLast', { day: formatDay(today(new Date(backup.last)), language) }) : t('backupNone')}</p>
            {backup.late && <Message>{t('backupLate')}</Message>}
            <p className="hint">{t('backupHelp')}</p>
          </section>
        )}
        <ChangePassword email={me.email} onChange={onChangePassword} />
        <button type="button" className="secondary" onClick={onSignOut}>
          {t('signOut')}
        </button>
      </main>
    </div>
  );
}

function ChangePassword({ email, onChange }: { email: string; onChange: Props['onChangePassword'] }) {
  const { t } = useI18n();
  const [current, setCurrent] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<'passwordChanged' | 'errorPassword' | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setResult(null);
    const changed = await onChange(current, password);
    setBusy(false);
    setResult(changed ? 'passwordChanged' : 'errorPassword');
    if (changed) {
      setCurrent('');
      setPassword('');
    }
  }

  return (
    <form onSubmit={submit}>
      <h2>{t('changePassword')}</h2>
      {/* Lets password managers know which account this is for. */}
      <input type="text" name="username" autoComplete="username" value={email} readOnly hidden />
      <PasswordField label={t('currentPassword')} value={current} onChange={setCurrent} autoComplete="current-password" />
      <PasswordField label={t('newPassword')} value={password} onChange={setPassword} autoComplete="new-password" minLength={10} />
      <p className="hint">{t('passwordRule')}</p>
      {result && <Message tone={result === 'passwordChanged' ? 'ok' : 'error'}>{t(result)}</Message>}
      <button className="secondary" disabled={busy}>
        {t('changePassword')}
      </button>
    </form>
  );
}
