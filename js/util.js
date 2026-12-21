// 共用工具：DOM 建立、格式化、Tier 計算

export function h(tag, props, ...children) {
  const el = document.createElement(tag);
  let deferredValue;
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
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

export const TIERS = [
  { key: 'SSS', min: 9.5, label: 'SSS', desc: '神作', color: '#e5484d' },
  { key: 'S', min: 8.5, label: 'S', desc: '超好看', color: '#e2a336' },
  { key: 'A', min: 7.5, label: 'A', desc: '好看', color: '#8e4ec6' },
  { key: 'B', min: 6.5, label: 'B', desc: '還不錯', color: '#3e63dd' },
  { key: 'C', min: 5.5, label: 'C', desc: '微妙', color: '#30a46c' },
  { key: 'D', min: 4.5, label: 'D', desc: '不太行', color: '#7c7c85' },
  { key: 'E', min: -Infinity, label: 'E', desc: '大便', color: '#8d6346' },
];

export function tierOf(score) {
  if (!isNum(score)) return null;
  return TIERS.find(t => score >= t.min);
}

export function tierBadge(score) {
  const t = tierOf(score);
  if (!t) return h('span', { class: 'tier none' }, '未評');
  return h('span', { class: 'tier', style: { background: t.color }, title: `${t.label} Tier（${t.desc}）` }, t.label);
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
