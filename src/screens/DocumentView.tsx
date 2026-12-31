import { useEffect, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { Deadlines } from '../components/Deadlines';
import { PagePicker } from '../components/PagePicker';
import { BackLink, Message, TornHeader } from '../components/ui';
import { WarrantyCard } from '../components/WarrantyCard';
import {
  addPages,
  deleteDocument,
  filesIn,
  linksFor,
  setArchived,
  type Doc,
  type Group,
} from '../lib/documents';
import { formatDay, formatMoney } from '../lib/format';
import { useI18n, type TextKey } from '../lib/i18n';
import type { Page } from '../lib/photos';
import type { Member } from '../lib/supabase';

const GROUPS: { group: Group; title: TextKey }[] = [
  { group: 'main', title: 'photosOfDocument' },
  { group: 'product', title: 'photosOfProduct' },
  { group: 'warranty_card', title: 'photosOfWarranty' },
];

interface Props {
  client: SupabaseClient;
  me: Member;
  members: Member[];
  doc: Doc;
  onChanged: () => Promise<void>;
  onDeleted: () => void;
}

export function DocumentView({ client, me, members, doc, onChanged, onDeleted }: Props) {
  const { t, language } = useI18n();
  const [mode, setMode] = useState<'view' | 'delete' | 'read_card' | Group>('view');
  const [links, setLinks] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<TextKey | null>(null);
  const isOwner = doc.owner_id === me.id;
  const owner = members.find((m) => m.id === doc.owner_id);

  useEffect(() => {
    let current = true;
    // Small previews are a bonus. Without them the tiles still work.
    linksFor(client, doc.files.filter((f) => f.mime_type !== 'application/pdf'))
      .then((result) => current && setLinks(result))
      .catch(() => undefined);
    return () => {
      current = false;
    };
  }, [client, doc]);

  async function run(work: () => Promise<void>, problem: TextKey, after: () => void | Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await work();
      setMode('view');
      await after();
    } catch {
      setError(problem);
    } finally {
      setBusy(false);
    }
  }

  const payer = members.find((m) => m.id === doc.paid_by_id);
  const paid = doc.is_split ? t('splitFact') : payer && t('paidFact', { name: payer.display_name });
  const needsDelivery =
    doc.channel === 'online' && !doc.delivered_on && !doc.is_company_purchase && doc.products.some((p) => p.is_tracked);
  const count = (group: Group) => String(filesIn(doc, group).length);
  return (
    <div className="screen">
      <TornHeader>
        <BackLink href="#/" label={t('back')} />
        <h1>{doc.shop ?? t('noShop')}</h1>
        <div className="facts">
          <p>
            {t(doc.kind)}, {doc.purchased_on ? formatDay(doc.purchased_on, language) : t('noDate').toLowerCase()}
            <br />
            {doc.archived_at && `${t('inArchive')}. `}
            {doc.visibility === 'private' ? t('private') : owner && !isOwner && t('addedBy', { name: owner.display_name })}
          </p>
          {doc.total !== null && <strong>{formatMoney(doc.total, doc.currency)}</strong>}
        </div>
      </TornHeader>
      <main>
        {mode === 'view' && (
          <>
            {doc.status === 'draft' && (
              <a className="primary" href={`#/document/${doc.id}/check`}>
                {t('checkNow')}
              </a>
            )}
            {doc.products.length > 0 && (
              <section>
                <h2>{t('products')}</h2>
                {doc.products.map((p) => (
                  <div key={p.id} className="bought">
                    <p className="line">
                      <span>
                        {p.name}
                        {p.quantity !== 1 && <small> × {p.quantity.toLocaleString('pl-PL')}</small>}
                      </span>
                      <i aria-hidden="true" />
                      {p.price !== null && <strong>{formatMoney(p.price, doc.currency)}</strong>}
                    </p>
                    <Deadlines client={client} product={p} onChanged={onChanged} />
                  </div>
                ))}
                {needsDelivery && (
                  <p className="hint">
                    <a href={`#/document/${doc.id}/check`}>{t('needDelivery')}</a>
                  </p>
                )}
                {paid && <p className="hint">{paid}</p>}
                {doc.products.some((p) => p.deadlines.length > 0) && <p className="hint">{t('legalNote')}</p>}
              </section>
            )}
            {GROUPS.map(({ group, title }) => {
              const files = filesIn(doc, group);
              return (
                <section key={group}>
                  <div className="bar">
                    <h2>{t(title)}</h2>
                    <button type="button" className="quiet" aria-label={t('addTo', { what: t(title) })} onClick={() => setMode(group)}>
                      {t('add')}
                    </button>
                  </div>
                  {files.length === 0 ? (
                    <p className="hint">{t('nothingYet')}</p>
                  ) : (
                    <a
                      className="strip"
                      href={`#/document/${doc.id}/${group}`}
                      aria-label={t('open', { what: t(title), count: count(group) })}
                    >
                      {files.map((file) =>
                        links[file.id] ? (
                          <img key={file.id} className="thumb" src={links[file.id]} alt="" />
                        ) : (
                          <span key={file.id} className="thumb pdf">
                            {file.mime_type === 'application/pdf' ? 'PDF' : file.page}
                          </span>
                        ),
                      )}
                    </a>
                  )}
                  {group === 'warranty_card' && files.length > 0 && doc.products.length > 0 && (
                    <button type="button" className="secondary" onClick={() => setMode('read_card')}>
                      {t('readWarranty')}
                    </button>
                  )}
                </section>
              );
            })}
            {doc.archived_at ? (
              <button
                type="button"
                className="secondary"
                disabled={busy}
                onClick={() => void run(() => setArchived(client, doc.id, false), 'errorGeneric', onChanged)}
              >
                {t('unarchive')}
              </button>
            ) : (
              doc.status === 'confirmed' && (
                <a className="secondary" href={`#/document/${doc.id}/archive`}>
                  {t('archiveYes')}
                </a>
              )
            )}
            <div className="pair last">
              <a className="secondary" href={`#/document/${doc.id}/check`}>
                {t('edit')}
              </a>
              {isOwner && (
                <button type="button" className="secondary" onClick={() => setMode('delete')}>
                  {t('delete')}
                </button>
              )}
            </div>
          </>
        )}
        {(mode === 'main' || mode === 'product' || mode === 'warranty_card') && (
          <MorePages
            busy={busy}
            onCancel={() => setMode('view')}
            onSave={(pages) =>
              run(() => addPages(client, doc, mode, pages), 'errorSave', () => {
                // The photos are safe now, so Claude can read them.
                if (mode === 'warranty_card' && doc.products.length > 0) setMode('read_card');
                return onChanged();
              })
            }
          />
        )}
        {mode === 'read_card' && (
          <WarrantyCard
            client={client}
            doc={doc}
            onCancel={() => setMode('view')}
            onSaved={async () => {
              await onChanged();
              setMode('view');
            }}
          />
        )}
        {mode === 'delete' && (
          <div className="stack" role="alertdialog" aria-label={t('delete')}>
            <p>{t('deleteAsk')}</p>
            <button
              type="button"
              className="primary danger"
              disabled={busy}
              onClick={() => void run(() => deleteDocument(client, doc.id), 'errorGeneric', onDeleted)}
            >
              {t('deleteYes')}
            </button>
            <button type="button" className="secondary" disabled={busy} onClick={() => setMode('view')} autoFocus>
              {t('cancel')}
            </button>
          </div>
        )}
        {error && <Message>{t(error)}</Message>}
      </main>
    </div>
  );
}

interface MoreProps {
  busy: boolean;
  onCancel: () => void;
  onSave: (pages: Page[]) => Promise<void>;
}

function MorePages({ busy, onCancel, onSave }: MoreProps) {
  const { t } = useI18n();
  const [pages, setPages] = useState<Page[]>([]);
  const [reading, setReading] = useState(false);
  return (
    <div className="stack">
      <PagePicker pages={pages} onChange={setPages} disabled={busy} onBusy={setReading} />
      <button type="button" className="primary" disabled={busy || reading || pages.length === 0} onClick={() => void onSave(pages)}>
        {t(busy ? 'saving' : 'save')}
      </button>
      <button type="button" className="secondary" disabled={busy} onClick={onCancel}>
        {t('cancel')}
      </button>
    </div>
  );
}
