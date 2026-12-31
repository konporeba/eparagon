import { useState, type ReactNode } from 'react';
import type { Doc } from '../lib/documents';
import { formatMoney } from '../lib/format';
import { useI18n, type Language } from '../lib/i18n';

export function Logo() {
  return (
    <span className="logo" role="img" aria-label="eParagon">
      <svg viewBox="21 21 167 158" aria-hidden="true">
        <path
          d="M38 100H162A62 62 0 0 0 38 100A62 62 0 0 0 100 162H172"
          fill="none"
          stroke="currentColor"
          strokeWidth="34"
        />
        <path d="M171 145L187 153.5L171 162L187 170.5L171 179Z" fill="currentColor" />
      </svg>
      <span aria-hidden="true">Paragon</span>
    </span>
  );
}

/** The coral top of a screen, with the torn receipt edge. */
export function TornHeader({ children }: { children: ReactNode }) {
  return <header className="torn">{children}</header>;
}

interface ChoiceProps<T extends string> {
  label: string;
  value: T;
  options: { value: T; text: string; lang?: string }[];
  onChange: (value: T) => void;
}

/** Two or three options side by side, one of them chosen. */
export function Choice<T extends string>({ label, value, options, onChange }: ChoiceProps<T>) {
  return (
    <div className="switch" role="group" aria-label={label}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          lang={option.lang}
          aria-pressed={option.value === value}
          onClick={() => onChange(option.value)}
        >
          {option.text}
        </button>
      ))}
    </div>
  );
}

export function LanguageSwitch({ onChange }: { onChange?: (language: Language) => void }) {
  const { language, setLanguage, t } = useI18n();
  return (
    <Choice
      label={t('language')}
      value={language}
      options={[
        { value: 'pl', text: 'Polski', lang: 'pl' },
        { value: 'en', text: 'English', lang: 'en' },
      ]}
      onChange={(next) => {
        setLanguage(next);
        onChange?.(next);
      }}
    />
  );
}

export function BackLink({ href, label }: { href: string; label: string }) {
  return (
    <a className="back" href={href}>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M15 5L8 12L15 19" />
      </svg>
      {label}
    </a>
  );
}

export function Message({ children, tone = 'error' }: { children: ReactNode; tone?: 'error' | 'ok' }) {
  return (
    <p className={`message ${tone}`} role={tone === 'error' ? 'alert' : 'status'}>
      {children}
    </p>
  );
}

export function KindIcon({ kind }: { kind: 'receipt' | 'invoice' }) {
  return (
    <span className="tile">
      <svg viewBox="0 0 24 24" aria-hidden="true">
        {kind === 'receipt' ? (
          <path d="M6 3H18V20L15 17.5L12 20L9 17.5L6 20ZM9 8H15M9 12H13" />
        ) : (
          <path d="M6 3H14L18 7V21H6ZM14 3V7H18M9 12H15M9 16H15" />
        )}
      </svg>
    </span>
  );
}

interface PasswordProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  autoComplete: 'current-password' | 'new-password';
  minLength?: number;
}

export function PasswordField({ label, value, onChange, autoComplete, minLength }: PasswordProps) {
  const { t } = useI18n();
  const [shown, setShown] = useState(false);
  return (
    <>
      <label>
        {label}
        <input
          type={shown ? 'text' : 'password'}
          name={autoComplete}
          autoComplete={autoComplete}
          autoCapitalize="none"
          required
          minLength={minLength}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
      </label>
      <label className="check">
        <input type="checkbox" checked={shown} onChange={(e) => setShown(e.target.checked)} />
        {t('showPassword')}
      </label>
    </>
  );
}

export function NavBar({ current }: { current: 'home' | 'search' }) {
  const { t } = useI18n();
  return (
    <nav className="dock" aria-label={t('menu')}>
      <a href="#/" aria-current={current === 'home' ? 'page' : undefined}>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M6 3H18V20L15 17.5L12 20L9 17.5L6 20ZM9 8H15M9 12H13" />
        </svg>
        {t('receipts')}
      </a>
      <a className="primary" href="#/add">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M4 8H8L10 5H14L16 8H20V19H4Z" />
          <circle cx="12" cy="13" r="3.5" />
        </svg>
        {t('add')}
      </a>
      <a href="#/search" aria-current={current === 'search' ? 'page' : undefined}>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="11" cy="11" r="6.5" />
          <path d="M16 16L21 21" />
        </svg>
        {t('search')}
      </a>
    </nav>
  );
}

/** "3 days", in red when it's a week or less. */
export function DaysLeft({ days }: { days: number }) {
  const { t } = useI18n();
  const text =
    days < 0 ? t('passed') : days === 0 ? t('todayShort') : days === 1 ? t('dayShort') : t('daysShort', { count: String(days) });
  return <span className={days >= 0 && days <= 7 ? 'money soon' : 'money'}>{text}</span>;
}

interface FieldProps {
  label: string;
  /** Set when the value is in doubt. Called when someone says it's right. */
  onConfirm?: (() => void) | false;
  children: ReactNode;
}

/** A labelled input, with a mark when Claude wasn't sure about it. */
export function Field({ label, onConfirm, children }: FieldProps) {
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

/** One document in a list: its shop, a short note and the total. */
export function DocRow({ doc, note }: { doc: Doc; note: string }) {
  const { t } = useI18n();
  return (
    <li>
      <a href={`#/document/${doc.id}`}>
        <KindIcon kind={doc.kind} />
        <span className="grow">
          <strong>{doc.shop ?? t('noShop')}</strong>
          <small>
            {t(doc.kind)}, {note}
          </small>
        </span>
        {doc.total !== null && <span className="money">{formatMoney(doc.total, doc.currency)}</span>}
      </a>
    </li>
  );
}
