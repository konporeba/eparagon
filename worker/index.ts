// The app itself is only files, and Cloudflare serves those without this code.
// This part stores the nightly backup. Every request needs a signature that only
// the backup job in Supabase can make.
import { isSigned } from '../supabase/functions/backup/signing';

export interface Store {
  list(options: { prefix: string; cursor?: string }): Promise<{ keys: { name: string }[]; list_complete: boolean; cursor?: string }>;
  getWithMetadata(key: string, type: 'stream'): Promise<{ value: ReadableStream | null; metadata: unknown }>;
  put(key: string, value: ReadableStream, options: { metadata: { hash: string } }): Promise<void>;
  delete(key: string): Promise<void>;
}

export interface Env {
  BACKUP: Store;
  BACKUP_PUBLIC_KEY: string;
}

const MOST_COPIES = 30;
const LARGEST = 25 * 1024 * 1024;
const ID = '[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}';
const NAMES = {
  files: new RegExp(`^files/${ID}/${ID}/${ID}\\.[a-z]{3,4}$`),
  data: /^data\/\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}\.json$/,
};

async function names(store: Store, kind: 'files' | 'data'): Promise<string[]> {
  const all: string[] = [];
  let cursor: string | undefined;
  for (;;) {
    const page = await store.list({ prefix: `${kind}/`, cursor });
    all.push(...page.keys.map((key) => key.name.slice(kind.length + 1)));
    if (page.list_complete) return all;
    cursor = page.cursor;
  }
}

const answer = (status: number) => new Response(null, { status });

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const { pathname } = new URL(request.url);
    if (!pathname.startsWith('/backup/')) return answer(404);
    if (!(await isSigned(env.BACKUP_PUBLIC_KEY, request.method, pathname, request.headers))) return answer(403);

    const key = pathname.slice('/backup/'.length);
    if (request.method === 'GET' && (key === 'files' || key === 'data')) return Response.json(await names(env.BACKUP, key));
    if (!NAMES.files.test(key) && !NAMES.data.test(key)) return answer(404);

    if (request.method === 'GET') {
      const { value, metadata } = await env.BACKUP.getWithMetadata(key, 'stream');
      if (!value) return answer(404);
      const { hash = '' } = (metadata ?? {}) as { hash?: string };
      return new Response(value, { headers: { 'x-backup-hash': hash, 'cache-control': 'no-store' } });
    }
    if (request.method === 'PUT') {
      if (!request.body || Number(request.headers.get('content-length') ?? 0) > LARGEST) return answer(413);
      await env.BACKUP.put(key, request.body, { metadata: { hash: request.headers.get('x-backup-hash') ?? '' } });
      if (NAMES.data.test(key)) {
        // The names are dates, so the oldest come first.
        const copies = (await names(env.BACKUP, 'data')).sort();
        for (const old of copies.slice(0, Math.max(0, copies.length - MOST_COPIES))) await env.BACKUP.delete(`data/${old}`);
      }
      return answer(204);
    }
    if (request.method === 'DELETE' && NAMES.files.test(key)) {
      await env.BACKUP.delete(key);
      return answer(204);
    }
    return answer(405);
  },
};
