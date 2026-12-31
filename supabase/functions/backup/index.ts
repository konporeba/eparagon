// Copies everything to the app's Cloudflare Worker every night, or restores it.
// Only the database can wake it, with the same secret token as the reminders.
import { withSupabase } from 'npm:@supabase/server@1.10.0';
import { makeCopy, restoreCopy, type Around } from './copy.ts';
import { makeSigningKeys, type SigningKeys } from './signing.ts';

declare const EdgeRuntime: { waitUntil: (work: Promise<unknown>) => void };

export default {
  fetch: withSupabase({ auth: 'none' }, async (request, ctx) => {
    const admin = ctx.supabaseAdmin;
    const database = async (name: string, values: object = {}) => {
      const { data, error } = await admin.rpc(name, values);
      if (error) throw new Error(`${name}: ${error.code}`);
      return data;
    };

    let start: Partial<SigningKeys> & { target: string | null };
    try {
      const token = request.headers.get('x-job-token') ?? '';
      start = await database('backup_start', { token });
      if (!start.public) {
        const made = await makeSigningKeys();
        start = await database('backup_start', { token, new_public: made.public, new_private: made.private });
      }
    } catch (failure) {
      const text = failure instanceof Error ? failure.message : 'unknown';
      console.error('Backup stopped', text);
      return Response.json({ problem: 'stopped' }, { status: text.endsWith('42501') ? 403 : 500 });
    }
    if (!start.target) return Response.json({ problem: 'no target yet' }, { status: 409 });

    const bucket = admin.storage.from('documents');
    const around: Around = {
      database,
      target: start.target,
      keys: { public: start.public!, private: start.private! },
      download: async (path) => {
        const { data, error } = await bucket.download(path);
        if (error) throw new Error('download');
        return new Uint8Array(await data.arrayBuffer());
      },
      upload: async (path, data, mime) => {
        const { error } = await bucket.upload(path, data, { contentType: mime, upsert: true });
        if (error) throw new Error('upload');
      },
    };

    const wish = await request.json().catch(() => ({}));
    const work = async () => {
      if (wish?.restore) {
        const result = await restoreCopy(around, typeof wish.copy === 'string' ? wish.copy : undefined).catch(
          (failure) => ({ problem: failure instanceof Error ? failure.message : 'unknown' }),
        );
        console.log('Restore', JSON.stringify(result));
        await database('backup_restored', { result });
        return;
      }
      const problem = await makeCopy(around).catch((failure) => (failure instanceof Error ? failure.message : 'unknown'));
      console.log('Backup', problem ?? 'complete');
      await database('backup_done', { problem });
    };
    // Answer now and work on, because the database doesn't wait for long.
    EdgeRuntime.waitUntil(work().catch((failure) => console.error('Backup failed', failure instanceof Error ? failure.message : 'unknown')));
    return Response.json({ started: true }, { status: 202 });
  }),
};
