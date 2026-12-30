import { useState, type FormEvent } from 'react';
import type { AuthError, SupabaseClient } from '@supabase/supabase-js';
import gonek from '../assets/gonek-cheer.svg';
import { LanguageSwitch, Logo, Message, TornHeader } from '../components/ui';
import { useI18n, type TextKey } from '../lib/i18n';

function reason(error: AuthError, step: 'email' | 'code'): TextKey {
  if (error.status === 429) return 'errorTooMany';
  if (step === 'code' && error.status && error.status < 500) return 'errorCode';
  if (error.code === 'otp_disabled' || error.code === 'signup_disabled' || error.code === 'user_not_found')
    return 'errorNotInvited';
  return 'errorGeneric';
}

export function SignIn({ client }: { client: SupabaseClient }) {
  const { t } = useI18n();
  const [step, setStep] = useState<'email' | 'code'>('email');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<TextKey | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const address = email.trim().toLowerCase();
    try {
      const result =
        step === 'email'
          ? // Only people who already have an account get a code.
            await client.auth.signInWithOtp({ email: address, options: { shouldCreateUser: false } })
          : await client.auth.verifyOtp({ email: address, token: code.replace(/\s/g, ''), type: 'email' });
      if (result.error) setError(reason(result.error, step));
      else if (step === 'email') setStep('code');
    } catch {
      setError('errorGeneric');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="screen">
      <TornHeader>
        <Logo />
        <img className="gonek" src={gonek} alt="" width="190" height="240" />
        <p className="tagline">{t('tagline')}</p>
      </TornHeader>
      <main>
        <form onSubmit={submit}>
          <h1>{t(step === 'email' ? 'signInTitle' : 'codeTitle')}</h1>
          <p>{step === 'email' ? t('signInHelp') : t('codeHelp', { email: email.trim() })}</p>
          {step === 'email' ? (
            <label key="email">
              {t('email')}
              <input
                type="email"
                name="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </label>
          ) : (
            <label key="code">
              {t('code')}
              <input
                name="code"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9 ]{6,12}"
                required
                autoFocus
                className="code"
                value={code}
                onChange={(e) => setCode(e.target.value)}
              />
            </label>
          )}
          {error && <Message>{t(error)}</Message>}
          <button className="primary" disabled={busy}>
            {t(step === 'email' ? 'sendCode' : 'confirmCode')}
          </button>
          {step === 'code' && (
            <button
              type="button"
              className="secondary"
              onClick={() => {
                setStep('email');
                setCode('');
                setError(null);
              }}
            >
              {t('otherEmail')}
            </button>
          )}
        </form>
        <LanguageSwitch />
      </main>
    </div>
  );
}
