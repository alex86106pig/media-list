// 共用工具：DOM 建立、格式化、Tier 計算

export function h(tag, props, ...children) {
  const el = document.createElement(tag);
  let deferredValue;
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style' && typeof v === 'object') { for (const [sk, sv] of Object.entries(v)) { if (sk.startsWith('--')) el.style.setProperty(sk, sv); else el.style[sk] = sv; } }
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'value') deferredValue = v;
    else if (k === 'checked' || k === 'selected' || k === 'disabled') el[k] = !!v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat(Infinity)) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : String(c));
  }
  if (deferredValue !== undefined) el.value = deferredValue;
  return el;
}

export function debounce(fn, ms) {
  let t;
  return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}

export const isNum = v => typeof v === 'number' && !Number.isNaN(v);

export function hours(item) {
  if (!isNum(item.episodes) || !isNum(item.minutes)) return null;
  return Math.round(item.episodes * item.minutes / 60 * 10) / 10;
}

// Tier 預設值（可在設定裡改）。最後一級不看門檻，低於其他級的都歸它
export const DEFAULT_TIERS = [
  { label: 'SSS', min: 9.5, desc: '神作', color: '#e5484d' },
  { label: 'S', min: 8.5, desc: '超好看', color: '#e2a336' },
  { label: 'A', min: 7.5, desc: '好看', color: '#8e4ec6' },
  { label: 'B', min: 6.5, desc: '還不錯', color: '#3e63dd' },
  { label: 'C', min: 5.5, desc: '微妙', color: '#30a46c' },
  { label: 'D', min: 4.5, desc: '不太行', color: '#7c7c85' },
  { label: 'E', min: 0, desc: '大便', color: '#8d6346' },
];
let tiers = DEFAULT_TIERS;
export function setTiers(t) {
  const list = Array.isArray(t) && t.length ? t : DEFAULT_TIERS;
  tiers = [...list].sort((a, b) => b.min - a.min);
}
export const getTiers = () => tiers;

export function tierOf(score) {
  if (!isNum(score)) return null;
  return tiers.find(t => score >= t.min) || tiers[tiers.length - 1];
}

// 標籤顏色（沿用 Notion 的色名）
export const COLOR_NAMES = { default: '預設', gray: '灰', brown: '棕', orange: '橘', yellow: '黃', green: '綠', blue: '藍', purple: '紫', pink: '粉紅', red: '紅' };
const AUTO = ['blue', 'green', 'orange', 'purple', 'pink', 'red', 'yellow', 'brown', 'gray'];
export function autoColor(text) {
  let n = 0;
  for (const ch of String(text)) n = (n * 31 + ch.codePointAt(0)) >>> 0;
  return AUTO[n % AUTO.length];
}

// 顏色夠亮就改用深色字（例如金色的 S），不然白字看不清楚
function isLight(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
  if (!m) return false;
  const n = parseInt(m[1], 16), lin = c => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  const L = 0.2126 * lin(n >> 16) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
  return L > 0.32;
}
export function tierBadge(score) {
  const t = tierOf(score);
  if (!t) return h('span', { class: 'tier none' }, '未評');
  return h('span', { class: 'tier' + (isLight(t.color) ? ' on-light' : ''), style: { background: t.color }, title: `${t.label} Tier${t.desc ? `（${t.desc}）` : ''}` }, t.label);
}

// 分數圓環：10 分 = 一整圈，顏色跟 Tier 走
const SVGNS = 'http://www.w3.org/2000/svg';
export function scoreRing(score, size = 28) {
  if (!isNum(score)) return null;
  const t = tierOf(score);
  const pct = Math.max(0, Math.min(10, score)) * 10;
  const svg = document.createElementNS(SVGNS, 'svg');
  svg.setAttribute('viewBox', '0 0 36 36'); svg.setAttribute('width', size); svg.setAttribute('height', size);
  const fx = fxLevel(score);
  svg.setAttribute('class', 'ring' + (fx ? ` fx fx-${fx}` : ''));
  if (t) svg.style.setProperty('--tc', t.color);
  const c = (cls, extra) => { const e = document.createElementNS(SVGNS, 'circle'); e.setAttribute('cx', 18); e.setAttribute('cy', 18); e.setAttribute('r', 15.9155); e.setAttribute('class', cls); for (const [k, v] of Object.entries(extra || {})) e.setAttribute(k, v); return e; };
  svg.append(c('ring-bg'), c('ring-fg', { 'stroke-dasharray': `${pct} 100`, stroke: t ? t.color : 'currentColor' }));
  if (fx && fx <= 2) svg.append(c('ring-shine', { 'stroke-dasharray': '7 93' }));   // 繞圈的光點
  const txt = document.createElementNS(SVGNS, 'text');
  txt.setAttribute('x', 18); txt.setAttribute('y', 18); txt.setAttribute('class', 'ring-t');
  txt.textContent = Number.isInteger(score) ? score : score.toFixed(1);
  svg.append(txt);
  return svg;
}
// 特效等級：前三個 Tier（預設 SSS／S／A）分別是 1／2／3，其餘沒有
export function fxLevel(score) {
  const t = tierOf(score);
  if (!t || tiers.length < 4) return 0;
  const i = tiers.indexOf(t);
  return i < 3 ? i + 1 : 0;
}

// 圓環 + Tier 標籤
export function scoreView(score, size) {
  if (!isNum(score)) return null;
  const fx = fxLevel(score);
  return h('span', { class: 'score-view' + (fx ? ` fx-${fx}` : ''), title: `${score} 分` }, scoreRing(score, size), tierBadge(score),
    fx === 1 ? [h('i', { class: 'spark s1' }, '✦'), h('i', { class: 'spark s2' }, '✦'), h('i', { class: 'spark s3' }, '✧')] : null);
}

export function todayISO() {
  const d = new Date();
  const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

// 「2024年4月」「2024-04-01」都轉成可排序的數字
export function premiereKey(s) {
  if (!s) return 0;
  const m = String(s).match(/(\d{4})\D*(\d{1,2})?/);
  if (!m) return 0;
  return Number(m[1]) * 100 + Number(m[2] || 0);
}

export function ymLabel(dateStr) {
  if (!dateStr) return '';
  const [y, m] = dateStr.split('-');
  return `${y}年${Number(m)}月`;
}

export function uid() {
  const a = new Uint8Array(16);
  crypto.getRandomValues(a);
  return [...a].map(b => b.toString(16).padStart(2, '0')).join('');
}

export function b64encodeBytes(bytes) {
  let s = '';
  const CH = 0x8000;
  for (let i = 0; i < bytes.length; i += CH) s += String.fromCharCode.apply(null, bytes.subarray(i, i + CH));
  return btoa(s);
}

export function b64decodeToBytes(b64) {
  const bin = atob(b64.replace(/\s/g, ''));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export const utf8ToB64 = s => b64encodeBytes(new TextEncoder().encode(s));
export const b64ToUtf8 = b => new TextDecoder().decode(b64decodeToBytes(b));

export function safeHttpUrl(u) {
  return typeof u === 'string' && /^https:\/\//i.test(u) ? u : null;
}
