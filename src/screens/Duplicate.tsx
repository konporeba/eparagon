import { useEffect, useRef } from 'react';
import gonek from '../assets/gonek-puzzled.svg';
import { TornHeader } from '../components/ui';
import type { Doc } from '../lib/documents';
import type { Draft } from '../lib/draft';
import { formatDay, formatMoney, parseAmount } from '../lib/format';
import { useI18n } from '../lib/i18n';
import type { Member } from '../lib/supabase';

interface Props {
  draft: Draft;
  saved: Doc;
  members: Member[];
  busy: boolean;
  canDelete: boolean;
  onBack: () => void;
  onSame: () => void;
  onDifferent: () => void;
}

export function Duplicate({ draft, saved, members, busy, canDelete, onBack, onSame, onDifferent }: Props) {
  const { t, language } = useI18n();
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    void window.scrollTo(0, 0);
    heading.current?.focus();
  }, []);

  const mixed = draft.kind !== saved.kind;
  const owner = members.find((m) => m.id === saved.owner_id);
  const slip = (doc: Pick<Doc, 'kind' | 'shop' | 'purchased_on'>, total: number | null | undefined) => (
    <dd>
      <strong>{doc.shop || t('noShop')}</strong>
      <br />
      {t(doc.kind)}
      <br />
      {doc.purchased_on && formatDay(doc.purchased_on, language)}
      <br />
      {typeof total === 'number' && formatMoney(total, saved.currency)}
    </dd>
  );

  const keepBoth = (
    <button type="button" className={mixed ? 'primary' : 'secondary'} disabled={busy} onClick={onDifferent}>
      {t('differentKeep')}
    </button>
  );

  return (
    <div className="screen">
      <TornHeader>
        <button type="button" className="back" disabled={busy} onClick={onBack}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M15 5L8 12L15 19" />
          </svg>
          {t('back')}
        </button>
        <h1>{t('duplicateTitle')}</h1>
        <img className="gonek" src={gonek} alt="" width="149" height="200" />
      </TornHeader>
      <main>
        <div className="stack">
          <h2 ref={heading} tabIndex={-1}>
            {t('duplicateAsk')}
          </h2>
          <p>{mixed ? t('duplicateMixed', { kind: t(saved.kind).toLowerCase() }) : t('duplicateHelp')}</p>
        </div>
        <dl className="slips">
          <div>
            <dt>{t('thisOne')}</dt>
            {slip(draft, parseAmount(draft.total))}
          </div>
          <div>
            <dt>{t('savedOne')}</dt>
            {slip(saved, saved.total)}
            {owner && <dd className="by">{t('addedBy', { name: owner.display_name })}</dd>}
          </div>
        </dl>
        <div className="stack">
          {/* A receipt and its invoice are both worth keeping, so then that comes first. */}
          {mixed && keepBoth}
          {canDelete && (
            <button type="button" className={mixed ? 'secondary' : 'primary'} disabled={busy} onClick={onSame}>
              {t('sameDelete')}
            </button>
          )}
          {!mixed && keepBoth}
        </div>
      </main>
    </div>
  );
}
