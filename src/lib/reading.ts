import type { SupabaseClient } from '@supabase/supabase-js';
import type { ReadProblem, Reading } from '../../supabase/functions/read-document/reading';
import type { TextKey } from './i18n';

export type { DocumentField, ProductField, Reading } from '../../supabase/functions/read-document/reading';

export const problemTexts: Record<ReadProblem, TextKey> = {
  unreadable: 'readUnreadable',
  limit: 'readLimit',
  setup: 'readSetup',
  credit: 'readCredit',
  busy: 'readFailed',
  failed: 'readFailed',
  not_found: 'readFailed',
};

type Result = { reading: Reading } | { problem: ReadProblem };

async function request(client: SupabaseClient, id: string): Promise<Result> {
  const { data, error } = await client.functions.invoke('read-document', { body: { document: id } });
  if (!error && data?.reading) return { reading: data.reading as Reading };
  // When the server explains the problem, its answer is in error.context.
  if (error?.context instanceof Response) {
    const body = await error.context.json().catch(() => null);
    if (body?.problem in problemTexts) return { problem: body.problem as ReadProblem };
  }
  return { problem: 'failed' };
}

// Each reading costs money, so a document that is being read is never sent twice.
const running = new Map<string, Promise<Result>>();

export function readDocument(client: SupabaseClient, id: string): Promise<Result> {
  let result = running.get(id);
  if (!result) {
    result = request(client, id)
      .catch((): Result => ({ problem: 'failed' }))
      .finally(() => running.delete(id));
    running.set(id, result);
  }
  return result;
}
