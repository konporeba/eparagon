import type { ReactNode } from 'react';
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

const NAMES: Record<Language, string> = { pl: 'Polski', en: 'English' };

export function LanguageSwitch({ onChange }: { onChange?: (language: Language) => void }) {
  const { language, setLanguage, t } = useI18n();
  return (
    <div className="switch" role="group" aria-label={t('language')}>
      {(['pl', 'en'] as const).map((code) => (
        <button
          key={code}
          type="button"
          lang={code}
          aria-pressed={language === code}
          onClick={() => {
            setLanguage(code);
            onChange?.(code);
          }}
        >
          {NAMES[code]}
        </button>
      ))}
    </div>
  );
}

export function Message({ children, tone = 'error' }: { children: ReactNode; tone?: 'error' | 'ok' }) {
  return (
    <p className={`message ${tone}`} role={tone === 'error' ? 'alert' : 'status'}>
      {children}
    </p>
  );
}
