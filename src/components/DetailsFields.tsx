import { useState } from 'react';
import type { Details } from '../lib/documents';
import { parseAmount } from '../lib/format';
import { useI18n } from '../lib/i18n';
import { Choice } from './ui';

export interface DraftDetails extends Omit<Details, 'total'> {
  total: string;
}

/** Checks the typed details. Returns null if the total isn't a number. */
export function finishDetails(draft: DraftDetails): Details | null {
  const total = parseAmount(draft.total);
  if (total === undefined) return null;
  return { ...draft, total, shop: draft.shop?.trim() || null, purchased_on: draft.purchased_on || null };
}

export function useDraft(start: Details) {
  return useState<DraftDetails>(() => ({
    ...start,
    total: start.total === null ? '' : start.total.toFixed(2).replace('.', ','),
  }));
}

interface Props {
  draft: DraftDetails;
  onChange: (draft: DraftDetails) => void;
  canChangeVisibility: boolean;
}

export function DetailsFields({ draft, onChange, canChangeVisibility }: Props) {
  const { t } = useI18n();
  const set = (changes: Partial<DraftDetails>) => onChange({ ...draft, ...changes });
  const optional = <small> ({t('optional')})</small>;
  return (
    <>
      <Choice
        label={t('kind')}
        value={draft.kind}
        options={[
          { value: 'receipt', text: t('receipt') },
          { value: 'invoice', text: t('invoice') },
        ]}
        onChange={(kind) => set({ kind })}
      />
      <label>
        <span>
          {t('shop')}
          {optional}
        </span>
        <input maxLength={120} value={draft.shop ?? ''} onChange={(e) => set({ shop: e.target.value })} />
      </label>
      <div className="pair">
        <label>
          {t('date')}
          <input type="date" value={draft.purchased_on ?? ''} onChange={(e) => set({ purchased_on: e.target.value })} />
        </label>
        <label>
          <span>
            {t('total')}
            {optional}
          </span>
          <input inputMode="decimal" value={draft.total} onChange={(e) => set({ total: e.target.value })} />
        </label>
      </div>
      {canChangeVisibility && (
        <div className="field">
          <span>{t('visibleTo')}</span>
          <Choice
            label={t('visibleTo')}
            value={draft.visibility}
            options={[
              { value: 'shared', text: t('both') },
              { value: 'private', text: t('onlyMe') },
            ]}
            onChange={(visibility) => set({ visibility })}
          />
        </div>
      )}
    </>
  );
}
