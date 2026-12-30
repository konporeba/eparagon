import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

export type Language = 'pl' | 'en';

const en = {
  loading: 'Loading…',
  tagline: 'No receipt gets lost.',
  signInTitle: 'Sign in',
  signInHelp: 'Use the e-mail address and password you got for eParagon.',
  email: 'E-mail address',
  password: 'Password',
  showPassword: 'Show password',
  errorSignIn: 'The e-mail address or password is wrong. Check both and try again.',
  changePassword: 'Change password',
  currentPassword: 'Current password',
  newPassword: 'New password',
  passwordRule: 'At least 10 characters.',
  passwordChanged: 'Your password is changed',
  errorPassword: 'The password wasn’t changed. Check the current one, and make the new one longer or different.',
  errorTooMany: 'Too many attempts. Wait a few minutes, then try again.',
  errorGeneric: 'That didn’t work. Check your connection and try again.',
  notInvitedTitle: 'You’re not in a household yet',
  notInvitedHelp: 'You’re signed in as {email}, but this address hasn’t been added. Ask the person who runs eParagon to add it.',
  tryAgain: 'Try again',
  signOut: 'Sign out',
  greeting: 'Hi {name}!',
  emptyTitle: 'No receipts yet',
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
  add: 'Add',
  emptyHelp: 'Add your first receipt or invoice. It stays here until you need it.',
  addTitle: 'New receipt or invoice',
  takePhoto: 'Take a photo',
  chooseFiles: 'Choose files',
  longReceipt: 'Long receipt? Add it in several photos, with a little overlap.',
  pages: 'Photos and files',
  page: 'Page {number}',
  moveUp: 'Move page {number} up',
  remove: 'Remove page {number}',
  kind: 'Document',
  receipt: 'Receipt',
  invoice: 'Invoice',
  shop: 'Shop',
  date: 'Date of purchase',
  total: 'Total in zł',
  optional: 'optional',
  visibleTo: 'Who can see it',
  both: 'Everyone here',
  onlyMe: 'Only me',
  saving: 'Saving…',
  cancel: 'Cancel',
  errorNoFile: 'Add at least one photo or a PDF.',
  errorTotal: 'Enter the total as a number, for example 149,99.',
  errorFileType: 'This file can’t be opened. Use a photo or a PDF.',
  errorFileSize: 'This PDF is larger than 20 MB. Choose a smaller one.',
  errorSave: 'It wasn’t saved. Your photos are still here, so check your connection and try again.',
  errorLoad: 'Your receipts didn’t load. Check your connection and try again.',
  noShop: 'No shop name',
  noDate: 'No date',
  addedBy: 'added by {name}',
  private: 'Only you can see this',
  notFound: 'This document isn’t here',
  notFoundHelp: 'It may have been deleted or made private.',
  photosOfDocument: 'Receipt or invoice',
  photosOfProduct: 'Product',
  photosOfWarranty: 'Warranty card',
  open: 'Open: {what}, {count}',
  addTo: 'Add: {what}',
  nothingYet: 'Nothing added yet',
  details: 'Details',
  edit: 'Edit',
  delete: 'Delete',
  deleteAsk: 'Delete this document and all its photos? This can’t be undone.',
  deleteYes: 'Yes, delete it',
  pageOf: '{number} of {count}',
  previous: 'Previous page',
  next: 'Next page',
  zoomIn: 'Zoom in',
  zoomOut: 'Zoom out',
  openPdf: 'Open the PDF',
  sharePdf: 'Send as one PDF',
  downloadPdf: 'Download as one PDF',
  preparing: 'Preparing the PDF…',
  errorLocked: 'One of the PDFs is locked, so they can’t be joined. Open each page and send it separately.',
  errorPhotos: 'The photos didn’t load. Check your connection and try again.',
};

export type TextKey = keyof typeof en;

const pl: Record<TextKey, string> = {
  loading: 'Wczytywanie…',
  tagline: 'Żaden paragon nie zginie.',
  signInTitle: 'Zaloguj się',
  signInHelp: 'Podaj adres e-mail i hasło do eParagon.',
  email: 'Adres e-mail',
  password: 'Hasło',
  showPassword: 'Pokaż hasło',
  errorSignIn: 'Adres e-mail lub hasło są błędne. Sprawdź je i spróbuj ponownie.',
  changePassword: 'Zmień hasło',
  currentPassword: 'Obecne hasło',
  newPassword: 'Nowe hasło',
  passwordRule: 'Co najmniej 10 znaków.',
  passwordChanged: 'Hasło zostało zmienione',
  errorPassword: 'Hasło nie zostało zmienione. Sprawdź obecne hasło, a nowe wybierz dłuższe lub inne.',
  errorTooMany: 'Za dużo prób. Odczekaj kilka minut i spróbuj ponownie.',
  errorGeneric: 'Nie udało się. Sprawdź połączenie i spróbuj ponownie.',
  notInvitedTitle: 'Nie należysz jeszcze do żadnego domu',
  notInvitedHelp: 'Jesteś na koncie {email}, ale ten adres nie został dodany. Poproś osobę, która prowadzi eParagon, o dodanie go.',
  tryAgain: 'Spróbuj ponownie',
  signOut: 'Wyloguj się',
  greeting: 'Cześć, {name}!',
  emptyTitle: 'Nie ma jeszcze paragonów',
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
  add: 'Dodaj',
  emptyHelp: 'Dodaj pierwszy paragon lub fakturę. Zaczeka tu, aż będzie potrzebna.',
  addTitle: 'Nowy paragon lub faktura',
  takePhoto: 'Zrób zdjęcie',
  chooseFiles: 'Wybierz pliki',
  longReceipt: 'Długi paragon? Dodaj go w kilku zdjęciach, z małą zakładką.',
  pages: 'Zdjęcia i pliki',
  page: 'Strona {number}',
  moveUp: 'Przesuń stronę {number} wyżej',
  remove: 'Usuń stronę {number}',
  kind: 'Dokument',
  receipt: 'Paragon',
  invoice: 'Faktura',
  shop: 'Sklep',
  date: 'Data zakupu',
  total: 'Suma w zł',
  optional: 'opcjonalnie',
  visibleTo: 'Kto to widzi',
  both: 'Wszyscy domownicy',
  onlyMe: 'Tylko ja',
  saving: 'Zapisywanie…',
  cancel: 'Anuluj',
  errorNoFile: 'Dodaj co najmniej jedno zdjęcie lub plik PDF.',
  errorTotal: 'Wpisz sumę jako liczbę, na przykład 149,99.',
  errorFileType: 'Nie można otworzyć tego pliku. Użyj zdjęcia lub pliku PDF.',
  errorFileSize: 'Ten plik PDF ma ponad 20 MB. Wybierz mniejszy.',
  errorSave: 'Nie zapisano. Zdjęcia nadal tu są, więc sprawdź połączenie i spróbuj ponownie.',
  errorLoad: 'Nie udało się wczytać paragonów. Sprawdź połączenie i spróbuj ponownie.',
  noShop: 'Bez nazwy sklepu',
  noDate: 'Bez daty',
  addedBy: 'od: {name}',
  private: 'Widzisz to tylko Ty',
  notFound: 'Nie ma tego dokumentu',
  notFoundHelp: 'Mógł zostać usunięty albo ukryty przez właściciela.',
  photosOfDocument: 'Paragon lub faktura',
  photosOfProduct: 'Produkt',
  photosOfWarranty: 'Karta gwarancyjna',
  open: 'Otwórz: {what}, {count}',
  addTo: 'Dodaj: {what}',
  nothingYet: 'Jeszcze nic nie dodano',
  details: 'Szczegóły',
  edit: 'Edytuj',
  delete: 'Usuń',
  deleteAsk: 'Usunąć ten dokument i wszystkie jego zdjęcia? Tego nie można cofnąć.',
  deleteYes: 'Tak, usuń',
  pageOf: '{number} z {count}',
  previous: 'Poprzednia strona',
  next: 'Następna strona',
  zoomIn: 'Powiększ',
  zoomOut: 'Pomniejsz',
  openPdf: 'Otwórz PDF',
  sharePdf: 'Wyślij jako jeden PDF',
  downloadPdf: 'Pobierz jako jeden PDF',
  preparing: 'Przygotowuję PDF…',
  errorLocked: 'Jeden z plików PDF jest zablokowany i nie można ich połączyć. Otwórz każdą stronę i wyślij ją osobno.',
  errorPhotos: 'Nie udało się wczytać zdjęć. Sprawdź połączenie i spróbuj ponownie.',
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
