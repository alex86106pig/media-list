// 封面載入：私人 repo 的圖要帶 token 讀，讀到後存進瀏覽器 Cache Storage，之後秒開
import { h, safeHttpUrl } from './util.js';

const CACHE_NAME = 'ml-covers-v1';
const memo = new Map();      // path -> Promise<objectURL>
let store = null;
let queue = [];
let active = 0;
const MAX = 6;

export function initCovers(s) { store = s; }

function runQueue() {
  while (active < MAX && queue.length) {
    const job = queue.shift();
    active++;
    job().finally(() => { active--; runQueue(); });
  }
}

function loadRepoCover(path) {
  if (memo.has(path)) return memo.get(path);
  const p = new Promise((resolve, reject) => {
    queue.push(async () => {
      try {
        const key = `https://cover.local/${store.repo}/${path}`;
        let blob;
        const cache = 'caches' in window ? await caches.open(CACHE_NAME) : null;
        const hit = cache && await cache.match(key);
        if (hit) blob = await hit.blob();
        else {
          blob = await store.getFileBlob(path);
          if (cache) await cache.put(key, new Response(blob, { headers: { 'Content-Type': blob.type || 'image/webp' } }));
        }
        resolve(URL.createObjectURL(blob));
      } catch (e) { memo.delete(path); reject(e); }
    });
    runQueue();
  });
  memo.set(path, p);
  return p;
}

const io = 'IntersectionObserver' in window ? new IntersectionObserver(entries => {
  for (const e of entries) {
    if (!e.isIntersecting) continue;
    io.unobserve(e.target);
    fill(e.target);
  }
}, { rootMargin: '300px' }) : null;

function fill(el) {
  const cover = el.dataset.cover;
  const img = el.querySelector('img');
  const show = url => { img.src = url; img.onload = () => el.classList.add('loaded'); };
  if (!/^https?:/i.test(cover)) loadRepoCover(cover).then(show).catch(() => el.classList.add('broken'));
  else {
    const u = safeHttpUrl(cover);
    if (u) { img.referrerPolicy = 'no-referrer'; img.onerror = () => el.classList.add('broken'); show(u); }
  }
}

// 圖片元素：src 可以是 repo 內路徑（covers/…、avatars/…）或 https 網址；沒有圖就顯示文字
export function imgEl(src, cls, placeholder) {
  const el = h('div', { class: `cover ${cls}` }, h('span', { class: 'cover-ph' }, placeholder), h('img', { alt: '', loading: 'lazy', decoding: 'async' }));
  if (src) {
    el.dataset.cover = src;
    if (io) io.observe(el); else fill(el);
  }
  return el;
}

export function coverEl(item, cls = '') {
  return imgEl(item.cover, cls, (item.title || '?').trim().slice(0, 1));
}
