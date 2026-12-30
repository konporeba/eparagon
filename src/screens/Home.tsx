import alarm from '../assets/gonek-alarm.svg';
import gonek from '../assets/gonek-cheer.svg';
import { daysLeft, productList } from '../../supabase/functions/send-reminders/messages';
import { DaysLeft, KindIcon, Logo, Message, NavBar, TornHeader } from '../components/ui';
import { kindTexts, upcoming } from '../lib/deadlines';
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
  const active = docs?.filter((doc) => !doc.archived_at);
  const next = upcoming(active ?? [], 60);
  const urgent = next[0] && next[0].days <= 7 ? next[0] : null;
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
        {urgent ? (
          <div className="urgent">
            <div>
              <h1>{daysLeft(urgent.kind, urgent.days, language)}</h1>
              <p>{productList(urgent.products, language)}</p>
              <a className="primary" href={`#/document/${urgent.doc.id}`}>
                {t('seeReceipt')}
              </a>
            </div>
            <img src={alarm} alt="" width="136" height="160" />
          </div>
        ) : (
          <h1>{t('greeting', { name: me.display_name })}</h1>
        )}
      </TornHeader>
      {active && active.length > 0 ? (
        <main>
          {next.length > 0 && (
            <section>
              <h2>{t('nextDeadlines')}</h2>
              <ul className="docs">
                {next.slice(0, 3).map((item) => (
                  <li key={`${item.doc.id}-${item.kind}-${item.ends_on}`}>
                    <a href={`#/document/${item.doc.id}`}>
                      <span className="grow">
                        <strong>{productList(item.products, language)}</strong>
                        <small>
                          {t(kindTexts[item.kind])}, {t('until', { day: formatDay(item.ends_on, language) })}
                        </small>
                      </span>
                      <DaysLeft days={item.days} />
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          )}
          <h2>{t('allReceipts')}</h2>
          <ul className="docs">
            {active.map((doc) => (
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
      <NavBar current="home" />
    </div>
  );
}
