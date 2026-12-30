import { useEffect, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { BackLink, Message } from '../components/ui';
import { filesIn, linksFor, type Doc, type Group } from '../lib/documents';
import { pdfName } from '../lib/format';
import { useI18n, type TextKey } from '../lib/i18n';

const ZOOM = [100, 150, 200, 300];

export function Viewer({ client, doc, group }: { client: SupabaseClient; doc: Doc; group: Group }) {
  const { t } = useI18n();
  const files = filesIn(doc, group);
  const [index, setIndex] = useState(0);
  const [zoom, setZoom] = useState(0);
  const [links, setLinks] = useState<Record<string, string> | null>(null);
  const [pdf, setPdf] = useState<File | null>(null);
  const [problem, setProblem] = useState<TextKey | null>(null);
  const [attempt, setAttempt] = useState(0);
  // Changes only when the photos do, so coming back to the app downloads nothing again.
  const filesKey = files.map((f) => f.id).join();
  const current = files[Math.min(index, files.length - 1)];

  // The PDF is made ahead of time, because phones only open the share sheet
  // straight after a tap.
  useEffect(() => {
    let active = true;
    const local: string[] = [];
    setProblem(null);
    setLinks(null);
    setPdf(null);
    async function load() {
      const list = filesIn(doc, group);
      const addresses = await linksFor(client, list);
      if (!active) return;
      setLinks(addresses);
      const parts = await Promise.all(
        list.map(async (file) => {
          const response = await fetch(addresses[file.id]);
          if (!response.ok) throw new Error('Not loaded');
          return { bytes: await response.arrayBuffer(), mime: file.mime_type };
        }),
      );
      if (!active) return;
      // The private links expire, so switch to the downloaded copies.
      const copies = { ...addresses };
      list.forEach((file, i) => {
        if (file.mime_type === 'application/pdf') return;
        copies[file.id] = URL.createObjectURL(new Blob([parts[i].bytes], { type: file.mime_type }));
        local.push(copies[file.id]);
      });
      setLinks(copies);
      const { joinAsPdf } = await import('../lib/pdf');
      const name = pdfName(doc.shop, doc.purchased_on);
      const bytes = await joinAsPdf(parts, name.replace(/\.pdf$/, '')).catch(() => null);
      if (!active) return;
      if (!bytes) setProblem('errorLocked');
      else setPdf(new File([bytes as BlobPart], name, { type: 'application/pdf' }));
    }
    load().catch(() => active && setProblem('errorPhotos'));
    return () => {
      active = false;
      local.forEach((address) => URL.revokeObjectURL(address));
    };
  }, [client, doc.id, group, filesKey, attempt]);

  const canShare = pdf !== null && typeof navigator.canShare === 'function' && navigator.canShare({ files: [pdf] });

  function download() {
    if (!pdf) return;
    const address = URL.createObjectURL(pdf);
    const link = document.createElement('a');
    link.href = address;
    link.download = pdf.name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(address), 60_000);
  }

  function share() {
    // Closing the share sheet also ends up here. That is not a problem to report.
    if (pdf) navigator.share({ files: [pdf], title: pdf.name }).catch(() => undefined);
  }

  function go(step: number) {
    setIndex((old) => old + step);
    setZoom(0);
  }

  if (!current) return null;
  const number = String(Math.min(index, files.length - 1) + 1);
  return (
    <div className="screen viewer">
      <header>
        <BackLink href={`#/document/${doc.id}`} label={t('back')} />
        <h1 aria-live="polite">{t('pageOf', { number, count: String(files.length) })}</h1>
      </header>
      <div className="photo" key={current.id} tabIndex={0}>
        {links &&
          (current.mime_type === 'application/pdf' ? (
            <a className="pdf-page" href={links[current.id]} target="_blank" rel="noreferrer">
              {t('openPdf')}
            </a>
          ) : (
            <img src={links[current.id]} alt={t('page', { number })} style={{ width: `${ZOOM[zoom]}%` }} />
          ))}
      </div>
      <div className="controls">
        <div>
          <button type="button" className="round" aria-label={t('previous')} disabled={index === 0} onClick={() => go(-1)}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M15 5L8 12L15 19" />
            </svg>
          </button>
          <button type="button" className="round" aria-label={t('next')} disabled={index >= files.length - 1} onClick={() => go(1)}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M9 5L16 12L9 19" />
            </svg>
          </button>
        </div>
        {current.mime_type !== 'application/pdf' && (
          <div>
            <button type="button" className="round" aria-label={t('zoomOut')} disabled={zoom === 0} onClick={() => setZoom(zoom - 1)}>
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M5 12H19" />
              </svg>
            </button>
            <span className="zoom">{ZOOM[zoom]}%</span>
            <button type="button" className="round" aria-label={t('zoomIn')} disabled={zoom === ZOOM.length - 1} onClick={() => setZoom(zoom + 1)}>
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M5 12H19M12 5V19" />
              </svg>
            </button>
          </div>
        )}
      </div>
      <div className="actions">
        {problem ? (
          <>
            <Message>{t(problem)}</Message>
            {problem === 'errorPhotos' && (
              <button type="button" className="secondary" onClick={() => setAttempt(attempt + 1)}>
                {t('tryAgain')}
              </button>
            )}
          </>
        ) : (
          <>
            {canShare && (
              <button type="button" className="coral" onClick={share}>
                {t('sharePdf')}
              </button>
            )}
            <button type="button" className={canShare ? 'secondary' : 'coral'} disabled={!pdf} onClick={download}>
              {t(pdf ? 'downloadPdf' : 'preparing')}
            </button>
          </>
        )}
      </div>
    </div>
  );
}
