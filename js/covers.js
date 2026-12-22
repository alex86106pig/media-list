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

// 從封面取主色、記下圖片網址，給所在卡片當背景（看板、封面牆、回憶錄；模式在 app.js 的 applyCardBg）
const tints = new Map();
function coverTint(img) {
  const c = document.createElement('canvas'); c.width = c.height = 24;
  const x = c.getContext('2d', { willReadFrequently: true });
  x.drawImage(img, 0, 0, 24, 24);
  const d = x.getImageData(0, 0, 24, 24).data;   // 跨網域圖會丟錯，外面接住
  let r = 0, g = 0, b = 0, w = 0;
  for (let i = 0; i < d.length; i += 4) {
    const R = d[i], G = d[i + 1], B = d[i + 2];
    const mx = Math.max(R, G, B), mn = Math.min(R, G, B);
    const sat = mx ? (mx - mn) / mx : 0, lum = (mx + mn) / 510;
    const wt = 0.03 + sat * sat * (1 - Math.abs(lum - 0.5) * 1.4);   // 偏好鮮豔、不要太暗太亮的顏色
    if (wt <= 0) continue;
    r += R * wt; g += G * wt; b += B * wt; w += wt;
  }
  return w ? `${Math.round(r / w)}, ${Math.round(g / w)}, ${Math.round(b / w)}` : null;
}
function applyTint(el, img, key) {
  const card = el.closest('.cbg');
  if (!card || el.classList.contains('avatar')) return;   // 卡片裡的頭像不算
  card.style.setProperty('--cover-url', `url("${img.src}")`); card.classList.add('has-cover');
  let t = tints.get(key);
  if (t === undefined) { try { t = coverTint(img); } catch { t = null; } tints.set(key, t); }
  if (t) { card.style.setProperty('--tint', t); card.classList.add('tinted'); }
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
  const show = url => { img.src = url; img.onload = () => { el.classList.add('loaded'); applyTint(el, img, cover); }; };
  if (/^blob:/.test(cover)) show(cover);   // 新增視窗裡還沒上傳的圖
  else if (!/^https?:/i.test(cover)) loadRepoCover(cover).then(show).catch(() => el.classList.add('broken'));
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
