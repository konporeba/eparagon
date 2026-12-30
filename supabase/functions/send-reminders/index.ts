// Sends the reminders that are waiting in the database. The database wakes it
// with a secret token. Without the right token, the database gives it nothing.
import { withSupabase } from 'npm:@supabase/server@1.10.0';
import { notification, type Language, type Message } from './messages.ts';
import { makeServerKeys, push, type DeviceKeys, type ServerKeys } from './webpush.ts';

// Push services want a way to reach the sender if something goes wrong.
const CONTACT = 'https://github.com/konporeba/eparagon';

interface Waiting {
  id: string;
  message: Message;
  language: Language;
  devices: { id: string; endpoint: string; keys: DeviceKeys }[];
}

export default {
  fetch: withSupabase({ auth: 'none' }, async (request, ctx) => {
    const token = request.headers.get('x-job-token') ?? '';
    const database = async (name: string, values: object = {}) => {
      const { data, error } = await ctx.supabase.rpc(name, { token, ...values });
      if (error) throw new Error(`${name}: ${error.code}`);
      return data;
    };

    try {
      let keys = (await database('job_keys')) as ServerKeys | { public: null };
      if (!keys.public) {
        const made = await makeServerKeys();
        keys = (await database('job_keys', { new_public: made.public, new_private: made.private })) as ServerKeys;
      }

      const waiting = (await database('job_take')) as Waiting[];
      for (const item of waiting) {
        const text = JSON.stringify(notification(item.message, item.language));
        const gone: string[] = [];
        const results = await Promise.all(
          item.devices.map(async (device) => {
            try {
              const { result, status } = await push(device, text, keys as ServerKeys, CONTACT);
              if (result === 'gone') gone.push(device.id);
              if (result !== 'sent') console.warn('Not delivered', new URL(device.endpoint).host, status);
              return result;
            } catch {
              return 'retry';
            }
          }),
        );
        const result = results.includes('sent') ? 'sent' : results.includes('retry') ? 'queued' : 'failed';
        await database('job_done', { message_id: item.id, result, gone });
      }
      return Response.json({ handled: waiting.length });
    } catch (failure) {
      const text = failure instanceof Error ? failure.message : 'unknown';
      console.error('Sending stopped', text);
      return Response.json({ problem: 'stopped' }, { status: text.endsWith('42501') ? 403 : 500 });
    }
  }),
};
