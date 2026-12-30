import gonek from '../assets/gonek-cheer.svg';
import { Logo, TornHeader } from '../components/ui';
import { useI18n } from '../lib/i18n';

export function Home({ name, onSettings }: { name: string; onSettings: () => void }) {
  const { t } = useI18n();
  return (
    <div className="screen">
      <TornHeader>
        <div className="bar">
          <Logo />
          <button type="button" className="quiet" onClick={onSettings}>
            {t('settings')}
          </button>
        </div>
        <h1>{t('greeting', { name })}</h1>
      </TornHeader>
      <main className="empty">
        <img src={gonek} alt="" width="222" height="280" />
        <h2>{t('emptyTitle')}</h2>
        <p>{t('emptyHelp')}</p>
      </main>
    </div>
  );
}
