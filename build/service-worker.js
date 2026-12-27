const cacheName = 'media-editor-__VERSION__';
const files = __FILES__;
// Copies saved under the old name, image-editor, are removed too.
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(cacheName).then((c) => c.addAll(files)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => /^(media|image)-editor-/.test(k) && k !== cacheName).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
/** Files another app shared, held only until the page asks for them a moment later. */
let shared = [];
async function take(request) {
  shared = (await request.formData()).getAll('files').filter((f) => typeof f !== 'string');
  return Response.redirect(new URL('./?shared', self.location), 303);
}
self.addEventListener('message', (e) => { if (e.data === 'shared') { e.ports[0].postMessage(shared); shared = []; } });
self.addEventListener('fetch', (e) => {
  if (e.request.method === 'POST' && new URL(e.request.url).pathname.endsWith('/share')) { e.respondWith(take(e.request)); return; }
  if (e.request.method === 'GET') e.respondWith(caches.match(e.request, { ignoreSearch: true, ignoreVary: true }).then((hit) => hit || fetch(e.request)));
});
