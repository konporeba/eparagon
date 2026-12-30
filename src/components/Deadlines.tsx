import { useState, type FormEvent } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { DeadlineKind } from '../../supabase/functions/send-reminders/messages';
import { daysUntil, kindTexts } from '../lib/deadlines';
import { setDeadline, type Product } from '../lib/documents';
import { formatDay } from '../lib/format';
import { useI18n } from '../lib/i18n';
import { DaysLeft, Message } from './ui';

interface Props {
  client: SupabaseClient;
  product: Product;
  onChanged: () => Promise<void>;
}

/** A product's deadlines. Tap one to change its date. */
export function Deadlines({ client, product, onChanged }: Props) {
  const { t, language } = useI18n();
  const [editing, setEditing] = useState<DeadlineKind | null>(null);
  const [day, setDay] = useState('');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function save(kind: DeadlineKind, value: string | null) {
    setBusy(true);
    setFailed(false);
    try {
      await setDeadline(client, product.id, kind, value);
      await onChanged();
      setEditing(null);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  const deadlines = [...product.deadlines].sort((a, b) => a.ends_on.localeCompare(b.ends_on));
  if (deadlines.length === 0) return null;
  return (
    <ul className="dates">
      {deadlines.map(({ kind, ends_on, is_calculated }) => (
        <li key={kind}>
          <button
            type="button"
            aria-expanded={editing === kind}
            onClick={() => {
              setEditing(editing === kind ? null : kind);
              setDay(ends_on);
              setFailed(false);
            }}
          >
            <span className="grow">
              {t(kindTexts[kind])}
              <small>
                {t('until', { day: formatDay(ends_on, language) })}
                {!is_calculated && `, ${t('byHand')}`}
              </small>
            </span>
            <DaysLeft days={daysUntil(ends_on)} />
          </button>
          {editing === kind && (
            <form
              onSubmit={(event: FormEvent) => {
                event.preventDefault();
                void save(kind, day);
              }}
            >
              <label>
                {t('newDate')}
                <input type="date" required value={day} onChange={(e) => setDay(e.target.value)} />
              </label>
              {failed && <Message>{t('errorGeneric')}</Message>}
              <button className="primary" disabled={busy || day === ends_on}>
                {t('save')}
              </button>
              {!is_calculated && (
                <button type="button" className="secondary" disabled={busy} onClick={() => void save(kind, null)}>
                  {t('useCalculated')}
                </button>
              )}
            </form>
          )}
        </li>
      ))}
    </ul>
  );
}
