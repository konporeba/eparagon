// Makes the copy, checks it, and brings documents back from it. What it talks to
// is passed in, so the tests can run all of it.
import { sha256, signed, type SigningKeys } from './signing.ts';

export interface Around {
  /** Calls a database function. */
  database: (name: string, values?: object) => Promise<unknown>;
  download: (path: string) => Promise<Uint8Array<ArrayBuffer>>;
  upload: (path: string, data: Uint8Array<ArrayBuffer>, mime: string) => Promise<void>;
  target: string;
  keys: SigningKeys;
  request?: typeof fetch;
  now?: () => number;
}

const AT_ONCE = 3;
/** The server stops a job after 150 seconds. The rest is copied an hour later. */
const MOST_TIME = 90_000;
const MOST_BYTES = 60_000_000;

/** Every photo and copy in the Worker's storage, read and written with signed requests. */
function storage({ target, keys, request = fetch }: Around) {
  async function call(method: string, path: string, body?: Uint8Array<ArrayBuffer>) {
    const headers = await signed(keys, method, path, body && (await sha256(body)));
    const response = await request(target + path, { method, headers, body, signal: AbortSignal.timeout(60_000) });
    if (!response.ok) {
      await response.body?.cancel();
      throw new Error(`storage ${response.status}`);
    }
    return response;
  }
  return {
    list: async (kind: 'files' | 'data') => (await (await call('GET', `/backup/${kind}`)).json()) as string[],
    put: async (path: string, body: Uint8Array<ArrayBuffer>) => void (await call('PUT', `/backup/${path}`, body)),
    remove: async (path: string) => void (await call('DELETE', `/backup/${path}`)),
    /** Reads something back and makes sure it is still exactly what was stored. */
    get: async (path: string) => {
      const response = await call('GET', `/backup/${path}`);
      const data = new Uint8Array(await response.arrayBuffer());
      if ((await sha256(data)) !== response.headers.get('x-backup-hash')) throw new Error('damaged');
      return data;
    },
  };
}

async function inGroups<T>(items: T[], work: (item: T) => Promise<void>, goOn: () => boolean): Promise<boolean> {
  for (let at = 0; at < items.length; at += AT_ONCE) {
    if (!goOn()) return false;
    await Promise.all(items.slice(at, at + AT_ONCE).map(work));
  }
  return true;
}

/** Returns null when the copy is complete, or a word for what went wrong. */
export async function makeCopy(around: Around): Promise<string | null> {
  const now = around.now ?? Date.now;
  const started = now();
  const store = storage(around);
  const stored = await store.list('files');
  const plan = (await around.database('backup_plan', { stored })) as { missing: string[]; remove: string[] };

  let bytes = 0;
  let failed = 0;
  // Photos first, so the details never point to a photo the copy doesn't have.
  const finished = await inGroups(
    plan.missing,
    async (path) => {
      try {
        const data = await around.download(path);
        await store.put(`files/${path}`, data);
        bytes += data.length;
      } catch (problem) {
        failed += 1;
        console.error('Not copied', problem instanceof Error ? problem.message : 'unknown');
      }
    },
    () => bytes < MOST_BYTES && now() - started < MOST_TIME,
  );

  const details = new TextEncoder().encode(JSON.stringify(await around.database('backup_data')));
  const name = `${new Date(now()).toISOString().slice(0, 19).replace(/:/g, '-')}.json`;
  await store.put(`data/${name}`, details);

  // A copy nobody can read is worthless, so read the details and one older photo back.
  await store.get(`data/${name}`);
  if (stored.length > 0) await store.get(`files/${stored[Math.floor(Math.random() * stored.length)]}`);

  for (const path of plan.remove) await store.remove(`files/${path}`);
  return failed > 0 ? 'photos' : finished ? null : 'unfinished';
}

/** Brings back missing documents and photos from the newest copy, or from a named one. */
export async function restoreCopy(around: Around, name?: string) {
  const store = storage(around);
  const copy = name ?? (await store.list('data')).sort().at(-1);
  if (!copy) throw new Error('no copy');
  const details = JSON.parse(new TextDecoder().decode(await store.get(`data/${copy}`)));
  const result = (await around.database('backup_restore', { copy: details })) as {
    documents: number;
    files: { path: string; mime: string }[];
  };
  let photos = 0;
  await inGroups(
    result.files,
    async ({ path, mime }) => {
      try {
        await around.upload(path, await store.get(`files/${path}`), mime);
        photos += 1;
      } catch (problem) {
        console.error('Not restored', problem instanceof Error ? problem.message : 'unknown');
      }
    },
    () => true,
  );
  return { copy, documents: result.documents, photos, photos_missing: result.files.length - photos };
}
