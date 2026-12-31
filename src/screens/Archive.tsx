import { BackLink, DocRow, TornHeader } from '../components/ui';
import type { Doc } from '../lib/documents';
import { formatDay } from '../lib/format';
import { useI18n } from '../lib/i18n';

export function Archive({ docs }: { docs: Doc[] }) {
  const { t, language } = useI18n();
  const archived = docs
    .filter((doc) => doc.archived_at)
    .sort((a, b) => (b.purchased_on ?? '').localeCompare(a.purchased_on ?? ''));
  return (
    <div className="screen">
      <TornHeader>
        <BackLink href="#/" label={t('back')} />
        <h1>{t('archive')}</h1>
      </TornHeader>
      <main>
        <p className="hint">{t(archived.length > 0 ? 'archiveListHelp' : 'archiveEmpty')}</p>
        <ul className="docs">
          {archived.map((doc) => (
            <DocRow key={doc.id} doc={doc} note={doc.purchased_on ? formatDay(doc.purchased_on, language) : t('noDate').toLowerCase()} />
          ))}
        </ul>
      </main>
    </div>
  );
}
