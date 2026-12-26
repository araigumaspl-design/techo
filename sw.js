'use strict';
// アプリ本体を端末に控える。次の2行は tools/release.py が書く
const VERSION = 'e1fb74e670db';
const FILES = ['./', 'app.css', 'icon.png', 'index.html', 'js/app.js', 'js/demo.js', 'js/model.js', 'js/pdf.js', 'js/store.js', 'js/sync.js', 'js/view.js', 'manifest.webmanifest'];

const PREFIX = 'shuan-app-', CACHE = PREFIX + VERSION;

// 1つでも取れなければ入れ替えない。前の版がそのまま動く
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))));
});
self.addEventListener('message', e => { if (e.data === 'go') self.skipWaiting(); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(l => Promise.all(l.filter(k => k.startsWith(PREFIX) && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  const key = e.request.mode === 'navigate' ? 'index.html' : e.request;
  e.respondWith(caches.open(CACHE).then(c => c.match(key, { ignoreSearch: true })).then(hit => hit || fetch(e.request)));
});
