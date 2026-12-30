import { useState, type FormEvent } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { PagePicker } from '../components/PagePicker';
import { BackLink, Choice, Message, TornHeader } from '../components/ui';
import { createDocument, type Visibility } from '../lib/documents';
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
  const [visibility, setVisibility] = useState<Visibility>('shared');
  const [reading, setReading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<TextKey | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (pages.length === 0) return setError('errorNoFile');
    setError(null);
    setSaving(true);
    try {
      onSaved(await createDocument(client, me, { kind: 'receipt', visibility }, pages));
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
          <div className="field">
            <span aria-hidden="true">{t('visibleTo')}</span>
            <Choice
              label={t('visibleTo')}
              value={visibility}
              options={[
                { value: 'shared', text: t('both') },
                { value: 'private', text: t('onlyMe') },
              ]}
              onChange={setVisibility}
            />
          </div>
          {error && <Message>{t(error)}</Message>}
          <button className="primary" disabled={saving || reading}>
            {t(saving ? 'saving' : 'saveAndRead')}
          </button>
          <p className="hint">{t('savedFirst')}</p>
        </form>
      </main>
    </div>
  );
}
