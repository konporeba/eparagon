import { useState, type FormEvent } from 'react';
import { LanguageSwitch, Message, TornHeader } from '../components/ui';
import { useI18n } from '../lib/i18n';
import type { Member } from '../lib/supabase';

interface Props {
  me: Member;
  members: Member[];
  onSave: (changes: Partial<Pick<Member, 'display_name' | 'language'>>) => Promise<boolean>;
  onBack: () => void;
  onSignOut: () => void;
}

export function Settings({ me, members, onSave, onBack, onSignOut }: Props) {
  const { t } = useI18n();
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
        <button type="button" className="quiet back" onClick={onBack}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M15 5L8 12L15 19" />
          </svg>
          {t('back')}
        </button>
        <h1>{t('settings')}</h1>
      </TornHeader>
      <main>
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
        <button type="button" className="secondary" onClick={onSignOut}>
          {t('signOut')}
        </button>
      </main>
    </div>
  );
}
