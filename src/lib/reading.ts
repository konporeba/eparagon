import type { SupabaseClient } from '@supabase/supabase-js';
import type { ReadProblem, Reading, Warranty } from '../../supabase/functions/read-document/reading';
import type { TextKey } from './i18n';

export type { DocumentField, ProductField, Reading, Warranty } from '../../supabase/functions/read-document/reading';

export const problemTexts: Record<ReadProblem, TextKey> = {
  unreadable: 'readUnreadable',
  limit: 'readLimit',
  setup: 'readSetup',
  credit: 'readCredit',
  busy: 'readFailed',
  failed: 'readFailed',
  not_found: 'readFailed',
};

type Answer = { reading?: Reading; warranty?: Warranty };
type Result<T> = T | { problem: ReadProblem };

async function request(client: SupabaseClient, body: object): Promise<Result<Answer>> {
  const { data, error } = await client.functions.invoke('read-document', { body });
  if (!error && data) return data as Answer;
  // When the server explains the problem, its answer is in error.context.
  if (error?.context instanceof Response) {
    const answer = await error.context.json().catch(() => null);
    if (answer?.problem in problemTexts) return { problem: answer.problem as ReadProblem };
  }
  return { problem: 'failed' };
}

// Each reading costs money, so photos that are being read are never sent twice.
const running = new Map<string, Promise<Result<Answer>>>();

function once(client: SupabaseClient, body: object): Promise<Result<Answer>> {
  const key = JSON.stringify(body);
  let result = running.get(key);
  if (!result) {
    result = request(client, body)
      .catch((): Result<Answer> => ({ problem: 'failed' }))
      .finally(() => running.delete(key));
    running.set(key, result);
  }
  return result;
}

export async function readDocument(client: SupabaseClient, id: string): Promise<Result<{ reading: Reading }>> {
  const answer = await once(client, { document: id });
  if ('problem' in answer) return answer;
  return answer.reading ? { reading: answer.reading } : { problem: 'failed' };
}

/** Reads how long the warranty lasts from the warranty card's photos. */
export async function readWarranty(client: SupabaseClient, id: string): Promise<Result<{ warranty: Warranty }>> {
  const answer = await once(client, { document: id, part: 'warranty_card' });
  if ('problem' in answer) return answer;
  return answer.warranty ? { warranty: answer.warranty } : { problem: 'failed' };
}
