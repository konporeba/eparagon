import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import gonek from '../assets/gonek-cheer.svg';
import { BackLink, Choice, Message, TornHeader } from '../components/ui';
import { deleteDocument, filesIn, listDocuments, saveDetails, type Doc } from '../lib/documents';
import { applyReading, draftFrom, finishDraft, newProduct, sumOf, type Draft, type ProductDraft } from '../lib/draft';
import { findDuplicate } from '../lib/duplicates';
import { formatMoney, parseAmount } from '../lib/format';
import { useI18n, type TextKey } from '../lib/i18n';
import { problemTexts, readDocument, type DocumentField, type ProductField } from '../lib/reading';
import type { Member } from '../lib/supabase';
import { Duplicate } from './Duplicate';

interface Props {
  client: SupabaseClient;
  me: Member;
  members: Member[];
  doc: Doc;
  /** Gets the document to show next: this one, or the saved one it duplicates. */
  onDone: (id: string) => Promise<void>;
}

/** Reads a new document with Claude, then lets a person check and save the result. */
export function Check({ client, me, members, doc, onDone }: Props) {
  const { t } = useI18n();
  const [draft, setDraft] = useState<Draft>(() => draftFrom(doc, me.id));
  const [reading, setReading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<TextKey | null>(null);
  const [readError, setReadError] = useState<TextKey | null>(null);
  const waiting = useRef(false);

  const read = useCallback(async () => {
    waiting.current = true;
    setReading(true);
    setReadError(null);
    const result = await readDocument(client, doc.id);
    // Someone may have left the screen or chosen to type meanwhile.
    if (!waiting.current) return;
    waiting.current = false;
    setReading(false);
    if ('reading' in result) setDraft((old) => applyReading(old, result.reading));
    else setReadError(problemTexts[result.problem]);
  }, [client, doc.id]);

  const isNew = doc.status === 'draft';
  useEffect(() => {
    if (isNew) void read();
    return () => {
      waiting.current = false;
    };
  }, [isNew, read]);

  const [twin, setTwin] = useState<Doc | null>(null);

  async function save(skipDuplicates: boolean) {
    const finished = finishDraft(draft);
    if ('error' in finished) return setError(finished.error);
    setError(null);
    setSaving(true);
    try {
      if (isNew && !skipDuplicates) {
        // Ask the server again, because the same receipt may have just been saved on another phone.
        const all = await listDocuments(client).catch(() => []);
        const found = findDuplicate({ ...finished.details, id: doc.id }, all);
        if (found) {
          setTwin(found);
          setSaving(false);
          return;
        }
      }
      await saveDetails(client, doc.id, finished.details, finished.products);
      await onDone(doc.id);
    } catch {
      setTwin(null);
      setError('errorSaveDetails');
      setSaving(false);
    }
  }

  async function removeCopy(saved: Doc) {
    setSaving(true);
    try {
      await deleteDocument(client, doc.id);
      await onDone(saved.id);
    } catch {
      setTwin(null);
      setError('errorGeneric');
      setSaving(false);
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    void save(false);
  }

  if (twin)
    return (
      <Duplicate
        draft={draft}
        saved={twin}
        members={members}
        busy={saving}
        canDelete={doc.owner_id === me.id}
        onBack={() => setTwin(null)}
        onSame={() => void removeCopy(twin)}
        onDifferent={() => void save(true)}
      />
    );

  const header = (
    <TornHeader>
      <BackLink href={`#/document/${doc.id}`} label={t('back')} />
      <h1>{t('checkTitle')}</h1>
    </TornHeader>
  );

  if (reading)
    return (
      <div className="screen">
        {header}
        <main className="empty">
          <img className="reading" src={gonek} alt="" width="190" height="240" />
          <h2 aria-live="polite">{t('reading')}</h2>
          <p>{t('readingHelp')}</p>
          <button
            type="button"
            className="secondary"
            onClick={() => {
              waiting.current = false;
              setReading(false);
            }}
          >
            {t('typeMyself')}
          </button>
        </main>
      </div>
    );

  return (
    <div className="screen">
      {header}
      <main>
        {readError && <Message>{t(readError)}</Message>}
        <form onSubmit={submit}>
          <Fields draft={draft} onChange={setDraft} members={members} isOwner={doc.owner_id === me.id} />
          {error && <Message>{t(error)}</Message>}
          <button className="primary" disabled={saving}>
            {t(saving ? 'saving' : 'save')}
          </button>
          {filesIn(doc, 'main').length > 0 && (
            <button type="button" className="secondary" disabled={saving} onClick={() => void read()}>
              {t('readAgain')}
            </button>
          )}
        </form>
      </main>
    </div>
  );
}

interface FieldsProps {
  draft: Draft;
  onChange: (update: (old: Draft) => Draft) => void;
  members: Member[];
  isOwner: boolean;
}

function Fields({ draft, onChange, members, isOwner }: FieldsProps) {
  const { t } = useI18n();
  const set = (changes: Partial<Draft>) => onChange((old) => ({ ...old, ...changes }));
  /** Changing a doubtful field settles the doubt. */
  const fix = (field: DocumentField, value: string) =>
    onChange((old) => ({ ...old, [field]: value, unsure: old.unsure.filter((f) => f !== field) }));
  const settle = (field: DocumentField) => onChange((old) => ({ ...old, unsure: old.unsure.filter((f) => f !== field) }));
  const unsure = (field: DocumentField) => draft.unsure.includes(field);

  const setProduct = (key: string, changes: Partial<ProductDraft>, field?: ProductField) =>
    onChange((old) => ({
      ...old,
      products: old.products.map((p) =>
        p.key === key ? { ...p, ...changes, unsure: p.unsure.filter((f) => f !== field) } : p,
      ),
    }));

  const sum = sumOf(draft.products);
  const total = parseAmount(draft.total);
  const differs = sum !== null && typeof total === 'number' && Math.abs(sum - total) > 0.011;
  const currency = draft.currency === 'PLN' ? 'zł' : draft.currency;
  const people = members.map((m) => ({ value: m.id, text: m.display_name }));

  return (
    <>
      <Choice
        label={t('kind')}
        value={draft.kind}
        options={[
          { value: 'receipt', text: t('receipt') },
          { value: 'invoice', text: t('invoice') },
        ]}
        onChange={(kind) => set({ kind })}
      />
      <Field label={t('shop')} onConfirm={unsure('shop') && (() => settle('shop'))}>
        <input maxLength={120} value={draft.shop ?? ''} onChange={(e) => fix('shop', e.target.value)} />
      </Field>
      <Field label={t('date')} onConfirm={unsure('purchased_on') && (() => settle('purchased_on'))}>
        <input type="date" value={draft.purchased_on ?? ''} onChange={(e) => fix('purchased_on', e.target.value)} />
      </Field>
      {draft.kind === 'invoice' && (
        <>
          <Field label={t('invoiceNumber')} onConfirm={unsure('invoice_number') && (() => settle('invoice_number'))}>
            <input maxLength={60} value={draft.invoice_number ?? ''} onChange={(e) => fix('invoice_number', e.target.value)} />
          </Field>
          <Field label={t('sellerNip')} onConfirm={unsure('seller_nip') && (() => settle('seller_nip'))}>
            <input inputMode="numeric" value={draft.seller_nip ?? ''} onChange={(e) => fix('seller_nip', e.target.value)} />
          </Field>
          <Field label={t('buyerNip')} onConfirm={unsure('buyer_nip') && (() => settle('buyer_nip'))}>
            <input inputMode="numeric" value={draft.buyer_nip ?? ''} onChange={(e) => fix('buyer_nip', e.target.value)} />
          </Field>
          {draft.buyer_nip && (
            <div>
              <label className="check">
                <input
                  type="checkbox"
                  checked={draft.is_company_purchase}
                  onChange={(e) => set({ is_company_purchase: e.target.checked })}
                />
                {t('company')}
              </label>
              <p className="hint">{t('companyHelp')}</p>
            </div>
          )}
        </>
      )}

      <h2>{t('products')}</h2>
      {draft.products.map((product, index) => {
        const number = String(index + 1);
        const doubt = (field: ProductField) => product.unsure.includes(field);
        return (
          <fieldset key={product.key} className="product">
            <legend>{t('product', { number })}</legend>
            <Field label={t('productName')} onConfirm={doubt('name') && (() => setProduct(product.key, {}, 'name'))}>
              <input maxLength={200} value={product.name} onChange={(e) => setProduct(product.key, { name: e.target.value }, 'name')} />
            </Field>
            <div className="amounts">
              <Field label={t('quantity')} onConfirm={doubt('quantity') && (() => setProduct(product.key, {}, 'quantity'))}>
                <input
                  inputMode="decimal"
                  value={product.quantity}
                  onChange={(e) => setProduct(product.key, { quantity: e.target.value }, 'quantity')}
                />
              </Field>
              <Field label={t('price', { currency })} onConfirm={doubt('price') && (() => setProduct(product.key, {}, 'price'))}>
                <input
                  inputMode="decimal"
                  value={product.price}
                  onChange={(e) => setProduct(product.key, { price: e.target.value }, 'price')}
                />
              </Field>
              <button
                type="button"
                className="round"
                aria-label={t('removeProduct', { number })}
                onClick={() => onChange((old) => ({ ...old, products: old.products.filter((p) => p.key !== product.key) }))}
              >
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M6 6L18 18M18 6L6 18" />
                </svg>
              </button>
            </div>
            <label className="check">
              <input
                type="checkbox"
                checked={product.is_tracked}
                onChange={(e) => setProduct(product.key, { is_tracked: e.target.checked })}
              />
              {t('track')}
            </label>
            {product.is_tracked && (
              <Field label={t('warrantyMonths')}>
                <input
                  inputMode="numeric"
                  value={product.warranty}
                  onChange={(e) => setProduct(product.key, { warranty: e.target.value })}
                />
              </Field>
            )}
          </fieldset>
        );
      })}
      <button
        type="button"
        className="secondary"
        onClick={() => onChange((old) => ({ ...old, products: [...old.products, newProduct()] }))}
      >
        {t('addProduct')}
      </button>

      <Field label={t('totalIn', { currency })} onConfirm={unsure('total') && !differs && (() => settle('total'))}>
        <input inputMode="decimal" className="total" value={draft.total} onChange={(e) => fix('total', e.target.value)} />
      </Field>
      {differs && (
        <Message>
          {t('sumDiffers', { sum: formatMoney(sum, draft.currency), total: formatMoney(total, draft.currency) })}
        </Message>
      )}

      <Pick label={t('bought')}>
        <Choice
          label={t('bought')}
          value={draft.channel ?? ''}
          options={[
            { value: 'shop', text: t('inShop') },
            { value: 'online', text: t('online') },
          ]}
          onChange={(channel) => set({ channel: channel as Draft['channel'] })}
        />
      </Pick>
      {draft.channel === 'shop' && (
        <div>
          <Field label={t('returnDays')}>
            <input inputMode="numeric" value={draft.return_days} onChange={(e) => set({ return_days: e.target.value })} />
          </Field>
          <p className="hint">{t('returnDaysHelp')}</p>
        </div>
      )}
      {draft.channel === 'online' && (
        <Field label={t('delivered')}>
          <input
            type="date"
            value={draft.delivered_on ?? ''}
            onChange={(e) => set({ delivered_on: e.target.value })}
          />
        </Field>
      )}
      <Pick label={t('buyer')}>
        <Choice label={t('buyer')} value={draft.buyer_id ?? ''} options={people} onChange={(buyer_id) => set({ buyer_id })} />
      </Pick>
      <Pick label={t('paidBy')}>
        <Choice
          label={t('paidBy')}
          value={draft.payer}
          options={[...people, { value: 'split', text: t('split') }]}
          onChange={(payer) => set({ payer })}
        />
      </Pick>
      {isOwner && (
        <Pick label={t('visibleTo')}>
          <Choice
            label={t('visibleTo')}
            value={draft.visibility}
            options={[
              { value: 'shared', text: t('both') },
              { value: 'private', text: t('onlyMe') },
            ]}
            onChange={(visibility) => set({ visibility })}
          />
        </Pick>
      )}
    </>
  );
}

interface FieldProps {
  label: string;
  /** Set when the value is in doubt. Called when someone says it's right. */
  onConfirm?: (() => void) | false;
  children: ReactNode;
}

function Field({ label, onConfirm, children }: FieldProps) {
  const { t } = useI18n();
  return (
    <div className={onConfirm ? 'unsure' : undefined}>
      <label>
        {label}
        {children}
      </label>
      {onConfirm && (
        <p>
          <span>{t('notSure')}</span>
          <button type="button" className="quiet" aria-label={`${t('itsCorrect')}: ${label}`} onClick={onConfirm}>
            {t('itsCorrect')}
          </button>
        </p>
      )}
    </div>
  );
}

function Pick({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="field">
      <span aria-hidden="true">{label}</span>
      {children}
    </div>
  );
}
