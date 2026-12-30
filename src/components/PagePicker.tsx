import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { useI18n, type TextKey } from '../lib/i18n';
import { FileError, preparePage, type Page } from '../lib/photos';
import { Message } from './ui';

interface Props {
  pages: Page[];
  onChange: (update: (old: Page[]) => Page[]) => void;
  disabled: boolean;
  onBusy: (busy: boolean) => void;
}

/** Collects one or more photos or PDFs, and lets you put them in order. */
export function PagePicker({ pages, onChange, disabled, onBusy }: Props) {
  const { t } = useI18n();
  const [error, setError] = useState<TextKey | null>(null);
  const [reading, setReading] = useState(false);
  const camera = useRef<HTMLInputElement>(null);
  const files = useRef<HTMLInputElement>(null);

  // Free the previews when leaving the screen.
  const latest = useRef(pages);
  latest.current = pages;
  useEffect(() => () => latest.current.forEach((p) => URL.revokeObjectURL(p.preview)), []);

  async function pick(event: ChangeEvent<HTMLInputElement>) {
    const chosen = [...(event.target.files ?? [])];
    event.target.value = '';
    if (chosen.length === 0) return;
    setError(null);
    setReading(true);
    onBusy(true);
    for (const file of chosen) {
      try {
        const page = await preparePage(file);
        onChange((old) => [...old, page]);
      } catch (problem) {
        setError(problem instanceof FileError ? problem.problem : 'errorFileType');
      }
    }
    setReading(false);
    onBusy(false);
  }

  const swapWithPrevious = (index: number) =>
    onChange((old) => old.map((p, i) => (i === index - 1 ? old[index] : i === index ? old[index - 1] : p)));

  const remove = (page: Page) => {
    URL.revokeObjectURL(page.preview);
    onChange((old) => old.filter((p) => p.id !== page.id));
  };

  const off = disabled || reading;
  return (
    <section>
      <h2>{t('pages')}</h2>
      {pages.length > 0 && (
        <ol className="picked">
          {pages.map((page, index) => {
            const number = String(index + 1);
            return (
              <li key={page.id}>
                {page.mime === 'application/pdf' ? (
                  <span className="thumb pdf">PDF</span>
                ) : (
                  <img className="thumb" src={page.preview} alt="" />
                )}
                <span className="grow">{t('page', { number })}</span>
                {index > 0 && (
                  <button type="button" className="round" disabled={off} aria-label={t('moveUp', { number })} onClick={() => swapWithPrevious(index)}>
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      <path d="M12 19V5M6 11L12 5L18 11" />
                    </svg>
                  </button>
                )}
                <button type="button" className="round" disabled={off} aria-label={t('remove', { number })} onClick={() => remove(page)}>
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M6 6L18 18M18 6L6 18" />
                  </svg>
                </button>
              </li>
            );
          })}
        </ol>
      )}
      <input ref={camera} type="file" accept="image/*" capture="environment" hidden onChange={pick} data-testid="camera" />
      <input ref={files} type="file" accept="image/*,application/pdf" multiple hidden onChange={pick} data-testid="files" />
      <div className="pair">
        <button type="button" className="secondary" disabled={off} onClick={() => camera.current?.click()}>
          {t('takePhoto')}
        </button>
        <button type="button" className="secondary" disabled={off} onClick={() => files.current?.click()}>
          {t('chooseFiles')}
        </button>
      </div>
      <p className="hint">{reading ? t('loading') : t('longReceipt')}</p>
      {error && <Message>{t(error)}</Message>}
    </section>
  );
}
