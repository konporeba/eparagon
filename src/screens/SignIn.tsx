import { useState, type FormEvent } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import gonek from '../assets/gonek-cheer.svg';
import { LanguageSwitch, Logo, Message, PasswordField, TornHeader } from '../components/ui';
import { useI18n, type TextKey } from '../lib/i18n';

export function SignIn({ client }: { client: SupabaseClient }) {
  const { t } = useI18n();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<TextKey | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setProblem(null);
    try {
      const { error } = await client.auth.signInWithPassword({ email: email.trim().toLowerCase(), password });
      if (error) {
        const wrong = error.status === 400 || error.status === 422;
        setProblem(error.status === 429 ? 'errorTooMany' : wrong ? 'errorSignIn' : 'errorGeneric');
      }
    } catch {
      setProblem('errorGeneric');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="screen">
      <TornHeader>
        <Logo />
        <img className="gonek" src={gonek} alt="" width="150" height="189" />
        <p className="tagline">{t('tagline')}</p>
      </TornHeader>
      <main>
        <form onSubmit={submit}>
          <h1>{t('signInTitle')}</h1>
          <p>{t('signInHelp')}</p>
          <label>
            {t('email')}
            <input
              type="email"
              name="email"
              autoComplete="username"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>
          <PasswordField label={t('password')} value={password} onChange={setPassword} autoComplete="current-password" />
          {problem && <Message>{t(problem)}</Message>}
          <button className="primary" disabled={busy}>
            {t('signInTitle')}
          </button>
        </form>
        <LanguageSwitch />
      </main>
    </div>
  );
}
