import { useState, type FormEvent } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { DetailsFields, finishDetails, useDraft } from '../components/DetailsFields';
import { PagePicker } from '../components/PagePicker';
import { BackLink, Message, TornHeader } from '../components/ui';
import { createDocument } from '../lib/documents';
import { today } from '../lib/format';
import { useI18n, type TextKey } from '../lib/i18n';
import type { Page } from '../lib/photos';
import type { Member } from '../lib/supabase';

interface Props {
  client: SupabaseClient;
  me: Member;
  onSaved: (id: string) => void;
}

export function Add({ client, me, onSaved }: Props) {
  const { t } = useI18n();
  const [pages, setPages] = useState<Page[]>([]);
  const [draft, setDraft] = useDraft({ kind: 'receipt', visibility: 'shared', shop: '', purchased_on: today(), total: null });
  const [reading, setReading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<TextKey | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const details = finishDetails(draft);
    if (pages.length === 0) return setError('errorNoFile');
    if (!details) return setError('errorTotal');
    setError(null);
    setSaving(true);
    try {
      onSaved(await createDocument(client, me, details, pages));
    } catch {
      setError('errorSave');
      setSaving(false);
    }
  }

  return (
    <div className="screen">
      <TornHeader>
        <BackLink href="#/" label={t('back')} />
        <h1>{t('addTitle')}</h1>
      </TornHeader>
      <main>
        <PagePicker pages={pages} onChange={setPages} disabled={saving} onBusy={setReading} />
        <form onSubmit={submit}>
          <h2>{t('details')}</h2>
          <DetailsFields draft={draft} onChange={setDraft} canChangeVisibility />
          {error && <Message>{t(error)}</Message>}
          <button className="primary" disabled={saving || reading}>
            {t(saving ? 'saving' : 'save')}
          </button>
        </form>
      </main>
    </div>
  );
}
