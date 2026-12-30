import { useEffect, useState, type FormEvent } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import gonek from '../assets/gonek-cheer.svg';
import { setWarranty, type Doc } from '../lib/documents';
import { parseWhole } from '../lib/draft';
import { useI18n, type TextKey } from '../lib/i18n';
import { problemTexts, readWarranty } from '../lib/reading';
import { Field, Message } from './ui';

interface Props {
  client: SupabaseClient;
  doc: Doc;
  onCancel: () => void;
  onSaved: () => Promise<void>;
}

/** Claude suggests how long the warranty lasts. A person confirms it before it counts. */
export function WarrantyCard({ client, doc, onCancel, onSaved }: Props) {
  const { t } = useI18n();
  const [reading, setReading] = useState(true);
  const [months, setMonths] = useState('');
  const [product, setProduct] = useState(doc.products.length === 1 ? doc.products[0].id : '');
  const [quote, setQuote] = useState<string | null>(null);
  const [unsure, setUnsure] = useState(false);
  const [note, setNote] = useState<TextKey | null>(null);
  const [error, setError] = useState<TextKey | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let current = true;
    void readWarranty(client, doc.id).then((result) => {
      if (!current) return;
      setReading(false);
      if ('problem' in result) return setNote(problemTexts[result.problem]);
      const { warranty } = result;
      setMonths(warranty.months === null ? '' : String(warranty.months));
      setProduct((chosen) => warranty.product ?? chosen);
      setQuote(warranty.quote);
      setUnsure(warranty.unsure);
      if (warranty.months === null) setNote('warrantyNotFound');
    });
    return () => {
      current = false;
    };
  }, [client, doc.id]);

  async function save(event: FormEvent) {
    event.preventDefault();
    const length = parseWhole(months, 600);
    if (!length) return setError('errorDays');
    setError(null);
    setSaving(true);
    try {
      await setWarranty(client, product, length);
      await onSaved();
    } catch {
      setError('errorSaveDetails');
      setSaving(false);
    }
  }

  if (reading)
    return (
      <div className="empty">
        <img className="reading" src={gonek} alt="" width="190" height="240" />
        <h2 aria-live="polite">{t('readingWarranty')}</h2>
        <p>{t('readingHelp')}</p>
        <button type="button" className="secondary" onClick={onCancel}>
          {t('cancel')}
        </button>
      </div>
    );

  return (
    <form onSubmit={(event) => void save(event)}>
      <h2>{t('warrantyTitle')}</h2>
      {note && <Message>{t(note)}</Message>}
      {quote && (
        <p>
          {t('warrantyQuote')} <q>{quote}</q>
        </p>
      )}
      <Field label={t('warrantyMonths')} onConfirm={unsure && (() => setUnsure(false))}>
        <input
          inputMode="numeric"
          required
          value={months}
          onChange={(e) => {
            setMonths(e.target.value);
            setUnsure(false);
          }}
        />
      </Field>
      {doc.products.length > 1 && (
        <Field label={t('warrantyProduct')}>
          <select required value={product} onChange={(e) => setProduct(e.target.value)}>
            <option value="" disabled>
              {t('choose')}
            </option>
            {doc.products.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </Field>
      )}
      <p className="hint">{t(doc.purchased_on || doc.delivered_on ? 'warrantyStarts' : 'warrantyNeedsDate')}</p>
      {error && <Message>{t(error)}</Message>}
      <button className="primary" disabled={saving}>
        {t(saving ? 'saving' : 'save')}
      </button>
      <button type="button" className="secondary" disabled={saving} onClick={onCancel}>
        {t('cancel')}
      </button>
    </form>
  );
}
