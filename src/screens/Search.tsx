import { useMemo, useState } from 'react';
import { KindIcon, NavBar, TornHeader } from '../components/ui';
import type { Doc } from '../lib/documents';
import { formatDay, formatMoney } from '../lib/format';
import { useI18n, type TextKey } from '../lib/i18n';
import { search, type Query } from '../lib/search';

// Kept while the app is open, so going back from a receipt shows the same results.
let last: Query = { text: '', price: null, date: null };

export function Search({ docs }: { docs: Doc[] }) {
  const { t, language } = useI18n();
  const [query, setQuery] = useState(last);
  const hits = useMemo(() => search(docs, query), [docs, query]);

  function change(changes: Partial<Query>) {
    last = { ...query, ...changes };
    setQuery(last);
  }

  return (
    <div className="screen">
      <TornHeader>
        <h1>{t('searchTitle')}</h1>
        <div className="search">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <circle cx="11" cy="11" r="6.5" />
            <path d="M16 16L21 21" />
          </svg>
          <input
            type="search"
            enterKeyHint="search"
            autoCapitalize="none"
            autoCorrect="off"
            aria-label={t('searchLabel')}
            placeholder={t('searchLabel')}
            value={query.text}
            onChange={(e) => change({ text: e.target.value })}
          />
        </div>
      </TornHeader>
      <main>
        <Chips
          label={t('filterPrice')}
          value={query.price}
          options={[
            ['low', 'priceLow'],
            ['middle', 'priceMiddle'],
            ['high', 'priceHigh'],
          ]}
          onChange={(price) => change({ price })}
        />
        <Chips
          label={t('filterDate')}
          value={query.date}
          options={[
            ['month', 'thisMonth'],
            ['year', 'thisYear'],
            ['earlier', 'earlier'],
          ]}
          onChange={(date) => change({ date })}
        />
        <section>
          <h2 aria-live="polite">{hits.length > 0 ? t('found', { count: String(hits.length) }) : t('foundNone')}</h2>
          {hits.length === 0 && <p className="hint">{t('foundNoneHelp')}</p>}
          <ul className="docs">
            {hits.slice(0, 200).map(({ doc, product }) => {
              const amount = product ? product.price : doc.total;
              const day = doc.purchased_on ? formatDay(doc.purchased_on, language) : t('noDate').toLowerCase();
              const shop = doc.shop ?? t('noShop');
              return (
                <li key={product?.id ?? doc.id}>
                  <a href={`#/document/${doc.id}`}>
                    <KindIcon kind={doc.kind} />
                    <span className="grow">
                      <strong>{product?.name ?? shop}</strong>
                      <small>
                        {product ? shop : t(doc.kind)}, {day}
                        {doc.archived_at && `, ${t('inArchive').toLowerCase()}`}
                      </small>
                    </span>
                    {amount !== null && <span className="money">{formatMoney(amount, doc.currency)}</span>}
                  </a>
                </li>
              );
            })}
          </ul>
        </section>
      </main>
      <NavBar current="search" />
    </div>
  );
}

interface ChipsProps<T extends string> {
  label: string;
  value: T | null;
  options: [T, TextKey][];
  onChange: (value: T | null) => void;
}

/** One choice or none: tapping the chosen one turns it off. */
function Chips<T extends string>({ label, value, options, onChange }: ChipsProps<T>) {
  const { t } = useI18n();
  return (
    <div className="field">
      <span aria-hidden="true">{label}</span>
      <div className="chips" role="group" aria-label={label}>
        {options.map(([option, text]) => (
          <button
            key={option}
            type="button"
            aria-pressed={value === option}
            onClick={() => onChange(value === option ? null : option)}
          >
            {t(text)}
          </button>
        ))}
      </div>
    </div>
  );
}
