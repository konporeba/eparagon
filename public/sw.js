// Shows reminders, and opens the right receipt when one is tapped.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('push', (event) => {
  let message = {};
  try {
    message = event.data.json();
  } catch {
    // iPhones require a notification for every push, so show a plain one.
  }
  event.waitUntil(
    self.registration.showNotification(message.title || 'eParagon', {
      body: message.body || '',
      tag: message.tag,
      icon: 'icon-192.png',
      data: { path: message.path || '#/' },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const address = new URL(event.notification.data.path, self.registration.scope).href;
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      if (windows.length > 0) {
        const open = await windows[0].focus().catch(() => windows[0]);
        open.postMessage({ open: event.notification.data.path });
      } else {
        await self.clients.openWindow(address);
      }
    })(),
  );
});
