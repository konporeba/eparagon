import type { SupabaseClient } from '@supabase/supabase-js';
import { fromBase64Url, toBase64Url } from '../../supabase/functions/send-reminders/webpush';

export type ReminderState = 'on' | 'off' | 'blocked' | 'install' | 'unsupported';

const supported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

/** iPads say they are Macs, so touch gives them away. */
const isApplePhone = () =>
  /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

async function subscription(): Promise<PushSubscription | null> {
  if (!supported()) return null;
  const registration = await navigator.serviceWorker.getRegistration();
  return (await registration?.pushManager.getSubscription()) ?? null;
}

export async function reminderState(): Promise<ReminderState> {
  // Apple offers notifications only to apps on the home screen.
  if (!supported()) return isApplePhone() ? 'install' : 'unsupported';
  if (Notification.permission === 'denied') return 'blocked';
  return Notification.permission === 'granted' && (await subscription()) ? 'on' : 'off';
}

async function save(client: SupabaseClient, sub: PushSubscription): Promise<void> {
  const { endpoint, keys } = sub.toJSON();
  const { error } = await client.rpc('register_device', { device_endpoint: endpoint, device_keys: keys });
  if (error) throw error;
}

/** Must be called straight from a tap, or the phone won't ask for permission. */
export async function turnOn(client: SupabaseClient): Promise<ReminderState> {
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') return permission === 'denied' ? 'blocked' : 'off';

  const { data: key, error } = await client.rpc('push_public_key');
  if (error || !key) throw error ?? new Error('No key');
  const registration = await navigator.serviceWorker.ready;
  let sub = await registration.pushManager.getSubscription();
  const oldKey = sub?.options.applicationServerKey;
  if (sub && oldKey && toBase64Url(oldKey) !== key) {
    await sub.unsubscribe();
    sub = null;
  }
  sub ??= await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: fromBase64Url(key as string) });
  await save(client, sub);
  return 'on';
}

export async function turnOff(client: SupabaseClient): Promise<void> {
  const sub = await subscription();
  if (!sub) return;
  await sub.unsubscribe();
  const { error } = await client.from('devices').delete().eq('endpoint', sub.endpoint);
  if (error) throw error;
}

/** Tells the server again which phone this is, in case it lost track. */
export async function keepThisPhone(client: SupabaseClient): Promise<void> {
  try {
    const sub = await subscription();
    if (sub && Notification.permission === 'granted') await save(client, sub);
  } catch {
    // Not worth interrupting anyone. It is tried again next time.
  }
}

/** Never fails and never takes long, so signing out always works. */
export async function forgetThisPhone(client: SupabaseClient): Promise<void> {
  const patience = new Promise<void>((done) => setTimeout(done, 3000));
  await Promise.race([turnOff(client).catch(() => undefined), patience]);
}

export async function sendTest(client: SupabaseClient): Promise<'ok' | 'limit' | 'no_device'> {
  const { data, error } = await client.rpc('send_test_reminder');
  if (error) throw error;
  return data as 'ok' | 'limit' | 'no_device';
}
