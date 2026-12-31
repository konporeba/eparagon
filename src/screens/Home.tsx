import alarm from '../assets/gonek-alarm.svg';
import gonek from '../assets/gonek-cheer.svg';
import { daysLeft, productList } from '../../supabase/functions/send-reminders/messages';
import { DaysLeft, DocRow, Logo, Message, NavBar, TornHeader } from '../components/ui';
import { kindTexts, readyToArchive, upcoming } from '../lib/deadlines';
import type { Doc } from '../lib/documents';
import { formatDay } from '../lib/format';
import { useI18n } from '../lib/i18n';
import type { Member } from '../lib/supabase';

interface Props {
  me: Member;
  members: Member[];
  /** undefined while loading, null when loading failed */
  docs: Doc[] | null | undefined;
  /** The nightly copy hasn't worked for days. */
  backupLate: boolean;
  onRetry: () => void;
}

export function Home({ me, members, docs, backupLate, onRetry }: Props) {
  const { t, language } = useI18n();
  const active = docs?.filter((doc) => !doc.archived_at);
  const next = upcoming(active ?? [], 60);
  const urgent = next[0] && next[0].days <= 7 ? next[0] : null;
  const finished = (active ?? []).filter((doc) => readyToArchive(doc));
  const archived = (docs ?? []).filter((doc) => doc.archived_at).length;
  const archiveLink = archived > 0 && (
    <a className="secondary" href="#/archive">
      {t('archiveCount', { count: String(archived) })}
    </a>
  );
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
          {backupLate && <Message>{t('backupLate')}</Message>}
          {(next.length > 0 || finished.length > 0) && (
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
                {finished.slice(0, 3).map((doc) => (
                  <li key={doc.id}>
                    <a href={`#/document/${doc.id}/archive`}>
                      <span className="grow">
                        <strong>{productList(doc.products.map((p) => p.name), language)}</strong>
                        <small>{t('allPassed')}</small>
                      </span>
                      <span className="money soon">{t('archiveAsk')}</span>
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          )}
          <h2>{t('allReceipts')}</h2>
          <ul className="docs">
            {active.map((doc) => (
              <DocRow
                key={doc.id}
                doc={doc}
                note={[doc.purchased_on ? formatDay(doc.purchased_on, language) : t('noDate').toLowerCase(), note(doc)]
                  .filter(Boolean)
                  .join(', ')}
              />
            ))}
          </ul>
          {archiveLink}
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
              <h2>{t(archived > 0 ? 'emptyActive' : 'emptyTitle')}</h2>
              <p>{t('emptyHelp')}</p>
              {archiveLink}
            </>
          )}
        </main>
      )}
      <NavBar current="home" />
    </div>
  );
}
