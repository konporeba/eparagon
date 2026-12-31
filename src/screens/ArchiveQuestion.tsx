import { useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import gonek from '../assets/gonek-asleep.svg';
import { productList } from '../../supabase/functions/send-reminders/messages';
import { BackLink, Message } from '../components/ui';
import { daysUntil, kindTexts, lastDeadline, readyToArchive } from '../lib/deadlines';
import { keepActive, setArchived, type Doc } from '../lib/documents';
import { formatDay } from '../lib/format';
import { useI18n } from '../lib/i18n';

interface Props {
  client: SupabaseClient;
  doc: Doc;
  onDone: () => Promise<void>;
}

/** Asked once after the last deadline, and whenever someone archives by hand. */
export function ArchiveQuestion({ client, doc, onDone }: Props) {
  const { t, language } = useI18n();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const last = lastDeadline(doc);
  const isOpen = last !== null && daysUntil(last.ends_on) >= 0;
  const values = last && { what: t(kindTexts[last.kind]), day: formatDay(last.ends_on, language) };

  async function run(work: () => Promise<void>) {
    setBusy(true);
    setFailed(false);
    try {
      await work();
      await onDone();
    } catch {
      setFailed(true);
      setBusy(false);
    }
  }

  const names = productList(doc.products.map((p) => p.name), language);
  return (
    <div className="screen asleep">
      <BackLink href={`#/document/${doc.id}`} label={t('back')} />
      <main>
        <img src={gonek} alt="" width="238" height="300" />
        <h1>{t(doc.kind === 'invoice' ? 'archiveInvoice' : 'archiveReceipt')}</h1>
        <p>
          <strong>{[names, doc.shop].filter(Boolean).join(', ')}</strong>
        </p>
        <p>
          {values && `${t(isOpen ? 'archiveOpen' : 'archiveEnded', values)} `}
          {t('archiveHelp')}
        </p>
        {failed && <Message>{t('errorGeneric')}</Message>}
        <button type="button" className="primary" disabled={busy} onClick={() => void run(() => setArchived(client, doc.id, true))}>
          {t('archiveYes')}
        </button>
        <button
          type="button"
          className="secondary"
          disabled={busy}
          onClick={() => void run(async () => (readyToArchive(doc) ? keepActive(client, doc.id) : undefined))}
        >
          {t('archiveNo')}
        </button>
      </main>
    </div>
  );
}
