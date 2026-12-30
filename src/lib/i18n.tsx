import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

export type Language = 'pl' | 'en';

const en = {
  loading: 'Loading…',
  tagline: 'No receipt gets lost.',
  signInTitle: 'Sign in',
  signInHelp: 'Enter your e-mail address and we’ll send you a sign-in code.',
  email: 'E-mail address',
  sendCode: 'Send code',
  codeTitle: 'Enter your code',
  codeHelp: 'We sent a code to {email}. It may take a minute to arrive.',
  code: 'Code from the e-mail',
  confirmCode: 'Sign in',
  otherEmail: 'Use a different e-mail',
  errorNotInvited: 'This e-mail address isn’t on the list. Check the spelling, or use the address you were invited with.',
  errorTooMany: 'Too many attempts. Wait a few minutes, then try again.',
  errorCode: 'That code is wrong or has expired. Check it, or ask for a new one.',
  errorGeneric: 'That didn’t work. Check your connection and try again.',
  notInvitedTitle: 'You’re not in a household yet',
  notInvitedHelp: 'You’re signed in as {email}, but this address hasn’t been added. Ask the person who runs eParagon to add it.',
  tryAgain: 'Try again',
  signOut: 'Sign out',
  greeting: 'Hi {name}!',
  emptyTitle: 'No receipts yet',
  emptyHelp: 'Your receipts and invoices will appear here. Adding photos comes in the next version.',
  settings: 'Settings',
  back: 'Back',
  yourName: 'Your name',
  save: 'Save',
  saved: 'Saved',
  language: 'Language',
  household: 'Who shares this app',
  you: 'you',
  waiting: 'hasn’t signed in yet',
  setupTitle: 'eParagon isn’t connected yet',
  setupHelp: 'Add the Supabase address and publishable key to the .env.local file, then restart. The README has the steps.',
};

export type TextKey = keyof typeof en;

const pl: Record<TextKey, string> = {
  loading: 'Wczytywanie…',
  tagline: 'Żaden paragon nie zginie.',
  signInTitle: 'Zaloguj się',
  signInHelp: 'Podaj adres e-mail, a wyślemy Ci kod do logowania.',
  email: 'Adres e-mail',
  sendCode: 'Wyślij kod',
  codeTitle: 'Wpisz kod',
  codeHelp: 'Wysłaliśmy kod na adres {email}. Może dotrzeć dopiero po minucie.',
  code: 'Kod z e-maila',
  confirmCode: 'Zaloguj się',
  otherEmail: 'Użyj innego adresu',
  errorNotInvited: 'Tego adresu nie ma na liście. Sprawdź pisownię albo użyj adresu z zaproszenia.',
  errorTooMany: 'Za dużo prób. Odczekaj kilka minut i spróbuj ponownie.',
  errorCode: 'Kod jest błędny lub wygasł. Sprawdź go albo poproś o nowy.',
  errorGeneric: 'Nie udało się. Sprawdź połączenie i spróbuj ponownie.',
  notInvitedTitle: 'Nie należysz jeszcze do żadnego domu',
  notInvitedHelp: 'Jesteś na koncie {email}, ale ten adres nie został dodany. Poproś osobę, która prowadzi eParagon, o dodanie go.',
  tryAgain: 'Spróbuj ponownie',
  signOut: 'Wyloguj się',
  greeting: 'Cześć, {name}!',
  emptyTitle: 'Nie ma jeszcze paragonów',
  emptyHelp: 'Tu pojawią się Twoje paragony i faktury. Dodawanie zdjęć będzie w następnej wersji.',
  settings: 'Ustawienia',
  back: 'Wróć',
  yourName: 'Twoje imię',
  save: 'Zapisz',
  saved: 'Zapisano',
  language: 'Język',
  household: 'Kto korzysta z aplikacji',
  you: 'Ty',
  waiting: 'jeszcze bez logowania',
  setupTitle: 'eParagon nie jest jeszcze połączony',
  setupHelp: 'Dodaj adres Supabase i klucz publiczny (publishable) do pliku .env.local i uruchom aplikację ponownie. Kroki są w pliku README.',
};

export const texts: Record<Language, Record<TextKey, string>> = { en, pl };

const STORAGE_KEY = 'eparagon.language';

function firstLanguage(): Language {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored === 'pl' || stored === 'en') return stored;
  } catch {
    // Storage can be blocked. The browser language is a fine fallback.
  }
  return navigator.language.toLowerCase().startsWith('pl') ? 'pl' : 'en';
}

type Translate = (key: TextKey, values?: Record<string, string>) => string;
interface I18n {
  language: Language;
  setLanguage: (language: Language) => void;
  t: Translate;
}

const Context = createContext<I18n | null>(null);

export function I18nProvider({ children }: { children: ReactNode }) {
  const [language, setLanguage] = useState<Language>(firstLanguage);

  useEffect(() => {
    document.documentElement.lang = language;
    try {
      localStorage.setItem(STORAGE_KEY, language);
    } catch {
      // Not being able to remember the choice is not worth an error.
    }
  }, [language]);

  const value = useMemo<I18n>(
    () => ({
      language,
      setLanguage,
      t: (key, values = {}) => texts[language][key].replace(/\{(\w+)\}/g, (whole, name: string) => values[name] ?? whole),
    }),
    [language],
  );
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useI18n(): I18n {
  const value = useContext(Context);
  if (!value) throw new Error('useI18n needs an I18nProvider');
  return value;
}
