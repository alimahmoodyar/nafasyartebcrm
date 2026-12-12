/* Online-only business operations. Cache ONLY the public offline document. */
const CACHE = 'hamnafas-public-offline-v1';
const OFFLINE = '/offline.html';
self.addEventListener('install', event => {
 event.waitUntil((async () => {
  const response = await fetch(OFFLINE, {cache: 'reload', credentials: 'same-origin'});
  // A hosting sign-in redirect is not an offline document.
  if (!response.ok || response.redirected || !(await response.clone().text()).includes('hamnafas-public-offline')) throw new Error('Offline page unavailable');
  await (await caches.open(CACHE)).put(OFFLINE, response);
  await self.skipWaiting();
 })());
});
self.addEventListener('activate', event => {
 event.waitUntil((async () => {
  for (const key of await caches.keys()) if (key.startsWith('hamnafas-public-offline-') && key !== CACHE) await caches.delete(key);
  await self.clients.claim();
 })());
});
self.addEventListener('fetch', event => {
 const url = new URL(event.request.url);
 // Never intercept APIs, auth, MCP, file downloads or mutations.
 if (event.request.method !== 'GET' || event.request.mode !== 'navigate' || url.origin !== self.location.origin || url.pathname !== '/') return;
 event.respondWith(fetch(event.request).catch(async () =>
  (await (await caches.open(CACHE)).match(OFFLINE)) || new Response('اتصال اینترنت برقرار نیست. دوباره تلاش کنید.', {status:503,headers:{'Content-Type':'text/plain; charset=utf-8'}})
 ));
});

const INBOX_TAG = 'hamnafas-inbox';
async function updateInboxBadge(count) {
 try { await self.navigator.setAppBadge?.(count); } catch { /* The platform controls icon badges. */ }
 if (count === 0) {
  for (const notification of await self.registration.getNotifications({tag: INBOX_TAG})) notification.close();
 }
}
self.addEventListener('push', event => {
 event.waitUntil((async () => {
  const expected = event.data?.json()?.accountId;
  if (typeof expected !== 'string') return;
  const response = await fetch('/api/inbox?channel=direct&view=badge', {cache:'no-store', credentials:'same-origin'});
  const current = response.ok ? await response.json() : null;
  if (current?.accountId !== expected || !Number.isSafeInteger(current.count) || current.count < 0) return;
  const wakeOpenWindows = (async () => {
   const windows = await self.clients.matchAll({type:'window',includeUncontrolled:true});
   for (const window of windows) window.postMessage({type:'hamnafas-inbox-push',accountId:expected});
  })().catch(() => {});
  await updateInboxBadge(current.count);
  const notification = current.count ? self.registration.showNotification('هم‌نفس', {
   body:'پیام جدید در هم‌نفس', tag:INBOX_TAG, icon:'/brand/hamnafas-192.png',
   silent:false, renotify:true
  }) : undefined;
  await Promise.all([wakeOpenWindows,notification]);
 })().catch(() => {}));
});
self.addEventListener('notificationclick', event => {
 if (event.notification.tag !== INBOX_TAG) return;
 event.notification.close();
 event.waitUntil(self.clients.openWindow('/?messenger=1'));
});
