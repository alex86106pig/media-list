// 只為了讓網站可以「安裝到主畫面」；不做離線快取，所有請求照常走網路，不會看到舊資料
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', () => {});
