import gonek from '../assets/gonek-cheer.svg';
import { KindIcon, Logo, Message, TornHeader } from '../components/ui';
import type { Doc } from '../lib/documents';
import { formatDay, formatMoney } from '../lib/format';
import { useI18n } from '../lib/i18n';
import type { Member } from '../lib/supabase';

interface Props {
  me: Member;
  members: Member[];
  /** undefined while loading, null when loading failed */
  docs: Doc[] | null | undefined;
  onRetry: () => void;
}

export function Home({ me, members, docs, onRetry }: Props) {
  const { t, language } = useI18n();
  const note = (doc: Doc) => {
    if (doc.status === 'draft') return t('notChecked').toLowerCase();
    if (doc.visibility === 'private') return t('onlyMe').toLowerCase();
    const owner = members.find((m) => m.id === doc.owner_id);
    return owner && owner.id !== me.id ? t('addedBy', { name: owner.display_name }) : null;
  };
  return (
    <div className="screen">
      <TornHeader>
        <div className="bar">
          <Logo />
          <a className="quiet" href="#/settings">
            {t('settings')}
          </a>
        </div>
        <h1>{t('greeting', { name: me.display_name })}</h1>
      </TornHeader>
      {docs && docs.length > 0 ? (
        <main>
          <ul className="docs">
            {docs.map((doc) => (
              <li key={doc.id}>
                <a href={`#/document/${doc.id}`}>
                  <KindIcon kind={doc.kind} />
                  <span className="grow">
                    <strong>{doc.shop ?? t('noShop')}</strong>
                    <small>
                      {[t(doc.kind), doc.purchased_on ? formatDay(doc.purchased_on, language) : t('noDate').toLowerCase(), note(doc)]
                        .filter(Boolean)
                        .join(', ')}
                    </small>
                  </span>
                  {doc.total !== null && <span className="money">{formatMoney(doc.total, doc.currency)}</span>}
                </a>
              </li>
            ))}
          </ul>
        </main>
      ) : (
        <main className="empty">
          {docs === undefined && <p role="status">{t('loading')}</p>}
          {docs === null && (
            <div className="stack">
              <Message>{t('errorLoad')}</Message>
              <button type="button" className="primary" onClick={onRetry}>
                {t('tryAgain')}
              </button>
            </div>
          )}
          {docs && (
            <>
              <img src={gonek} alt="" width="222" height="280" />
              <h2>{t('emptyTitle')}</h2>
              <p>{t('emptyHelp')}</p>
            </>
          )}
        </main>
      )}
      <div className="dock">
        <a className="primary" href="#/add">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M4 8H8L10 5H14L16 8H20V19H4Z" />
            <circle cx="12" cy="13" r="3.5" />
          </svg>
          {t('add')}
        </a>
      </div>
    </div>
  );
}
