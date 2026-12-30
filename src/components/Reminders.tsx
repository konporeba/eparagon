import { useEffect, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { useI18n, type TextKey } from '../lib/i18n';
import { reminderState, sendTest, turnOff, turnOn, type ReminderState } from '../lib/notifications';
import { Message } from './ui';

export function Reminders({ client }: { client: SupabaseClient }) {
  const { t } = useI18n();
  const [state, setState] = useState<ReminderState | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ text: TextKey; tone: 'ok' | 'error' } | null>(null);

  useEffect(() => {
    const check = () => void reminderState().then(setState, () => setState('unsupported'));
    check();
    // Someone may have just changed the phone's settings.
    document.addEventListener('visibilitychange', check);
    return () => document.removeEventListener('visibilitychange', check);
  }, []);

  async function run(work: () => Promise<void>) {
    setBusy(true);
    setNote(null);
    try {
      await work();
    } catch {
      setNote({ text: 'errorGeneric', tone: 'error' });
      setState(await reminderState().catch(() => 'unsupported' as const));
    } finally {
      setBusy(false);
    }
  }

  const test = () =>
    run(async () => {
      const answer = await sendTest(client);
      if (answer === 'ok') setNote({ text: 'testSent', tone: 'ok' });
      else if (answer === 'limit') setNote({ text: 'testLimit', tone: 'error' });
      else throw new Error('This phone is not registered');
    });

  return (
    <section>
      <h2>{t('reminders')}</h2>
      {state === 'install' && <p>{t('installFirst')}</p>}
      {state === 'blocked' && <Message>{t('remindersBlocked')}</Message>}
      {state === 'unsupported' && <p>{t('remindersUnsupported')}</p>}
      {(state === 'on' || state === 'off') && <p className="hint">{t('remindersHelp')}</p>}
      {state === 'off' && (
        <button type="button" className="primary" disabled={busy} onClick={() => void run(async () => setState(await turnOn(client)))}>
          {t('turnOn')}
        </button>
      )}
      {state === 'on' && (
        <>
          <Message tone="ok">{t('remindersOn')}</Message>
          <div className="pair">
            <button type="button" className="secondary" disabled={busy} onClick={() => void test()}>
              {t('sendTest')}
            </button>
            <button
              type="button"
              className="secondary"
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  await turnOff(client);
                  setState('off');
                })
              }
            >
              {t('turnOff')}
            </button>
          </div>
        </>
      )}
      {note && <Message tone={note.tone}>{t(note.text)}</Message>}
    </section>
  );
}
