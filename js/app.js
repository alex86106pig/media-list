import { h, debounce, isNum, hours, DEFAULT_TIERS, setTiers, getTiers, tierOf, tierBadge, scoreRing, scoreView, todayISO, premiereKey, ymLabel, uid, safeHttpUrl, COLOR_NAMES, autoColor } from './util.js';
import { Store } from './store.js';
import { initCovers, coverEl as coverBase, imgEl } from './covers.js';
import * as lookup from './lookup.js';

const params = new URLSearchParams(location.search);
// 兩個頁面共用同一套程式：影視（預設）、遊戲（網址加 ?games）。資料檔、欄位、選項各自獨立
const GAME = params.has('games');
const T = GAME
  ? { unit: '款', thing: '遊戲', title: '遊戲名稱', end: '最近一次遊玩', done: '最近', hours: '遊玩時數' }
  : { unit: '部', thing: '作品', title: '片名', end: '看完日期', done: '看完', hours: '總時數' };

// ---------------- 預設選項（影視沿用 Notion） ----------------
const DEFAULT_OPTIONS = GAME ? {
  status: ['想玩', '遊玩中', '玩過', '已破關', '全成就'],
  platform: ['PC', '手機', '家機'],
  tags: ['動作', '角色扮演', '冒險', '射擊', '策略', '模擬', '解謎', '平台跳躍', '類魂', 'Roguelike', '沙盒', '生存', '恐怖', '劇情', '獨立', '多人', '合作', '運動', '競速', '音樂', '卡牌', '休閒'],
} : {
  status: ['超想看', '想看', '考慮看', '想推坑', '觀看中', '棄坑中', '已看完'],
  origin: ['日本', '歐美', '韓國', '台灣', '中國', '印度'],
  category: ['動畫', '劇', '實境秀', '動畫電影', '電影'],
  popularity: ['霸權', '有名', '普通', '冷門'],
  tags: ['熱血', '奇幻', '運動', '劇情', '日常', '戀愛', '搞笑', '洋蔥', '治癒', '致鬱', '溫腥', '戰鬥', '音樂', '異世界', '經費', '懸疑', '勵志', '實境', '英雄', '恐怖', '血腥'],
};
const LIST_NAMES = GAME ? { status: '狀態', platform: '平台', tags: '類型' } : { status: '狀態', category: '類別', origin: '產地', popularity: '熱度', tags: '標籤' };
const SELECT_KEYS = Object.keys(LIST_NAMES).filter(k => k !== 'tags');   // 單選欄位
const GAME_COLORS = { status: { 想玩: 'blue', 遊玩中: 'yellow', 玩過: 'purple', 已破關: 'green', 全成就: 'orange' }, platform: { PC: 'blue', 手機: 'green', 家機: 'red' } };
const DONE = GAME ? ['已破關', '全成就'] : ['已看完'];
const DOING = GAME ? '遊玩中' : '觀看中';
const WISH = GAME ? '想玩' : '想看';
const PLAYED = '玩過', FULL = '全成就';
const MOVIE_CATS = ['電影', '動畫電影'];
const PERSON_KEYS = GAME ? ['xu'] : ['xu', 'zhu'];   // 遊戲頁只有一個人的評分
const DEFAULT_PERSON = { xu: '許', zhu: '朱' };

// 表格欄位；label 可以是函式（人名會變）
const COLUMNS = GAME ? [
  { key: 'cover', label: '封面', w: 52, sort: null },
  { key: 'title', label: '名稱', w: 220 },
  { key: 'status', label: '狀態', w: 100 },
  { key: 'platform', label: '平台', w: 100 },
  { key: 'tags', label: '類型', w: 170 },
  { key: 'xuScore', label: '評分', w: 100, num: true },
  { key: 'xuTier', label: 'Tier', w: 66 },
  { key: 'hours', label: '遊玩時數', w: 86, num: true },
  { key: 'ach', label: '成就', w: 130, num: true },
  { key: 'xuNote', label: '簡評', w: 260 },
  { key: 'startDate', label: '第一次遊玩', w: 110 },
  { key: 'endDate', label: '最近一次遊玩', w: 120 },
  { key: 'released', label: '發售日', w: 100 },
  { key: 'developer', label: '開發商', w: 140 },
  { key: 'notes', label: '備註', w: 200 },
] : [
  { key: 'cover', label: '封面', w: 52, sort: null },
  { key: 'title', label: '名稱', w: 220 },
  { key: 'status', label: '狀態', w: 100 },
  { key: 'season', label: '季度', w: 90 },
  { key: 'category', label: '類別', w: 90 },
  { key: 'origin', label: '產地', w: 70 },
  { key: 'popularity', label: '熱度', w: 70 },
  { key: 'tags', label: '標籤', w: 170 },
  { key: 'premiere', label: '首播日', w: 96 },
  { key: 'episodes', label: '集數', w: 60, num: true },
  { key: 'minutes', label: '單集分鐘', w: 76, num: true },
  { key: 'hours', label: '總時數', w: 70, num: true },
  { key: 'xuScore', label: () => pname('xu') + '評分', w: 76, num: true },
  { key: 'xuTier', label: () => pname('xu') + ' Tier', w: 66 },
  { key: 'xuNote', label: () => pname('xu') + '的簡評', w: 240 },
  { key: 'zhuScore', label: () => pname('zhu') + '評分', w: 76, num: true },
  { key: 'zhuTier', label: () => pname('zhu') + ' Tier', w: 66 },
  { key: 'zhuNote', label: () => pname('zhu') + '的簡評', w: 240 },
  { key: 'imdbScore', label: 'IMDb', w: 84, num: true },
  { key: 'startDate', label: '觀看日期', w: 100 },
  { key: 'endDate', label: '看完日期', w: 100 },
  { key: 'notes', label: '備註', w: 200 },
];
const DEFAULT_HIDDEN = GAME ? ['notes', 'xuTier', 'developer'] : ['minutes', 'notes', 'xuTier', 'zhuTier'];

// 卡片型檢視（看板、封面牆、回憶錄）可選的欄位
const CARD_FIELDS = GAME ? [
  { key: 'status', label: '狀態' }, { key: 'platform', label: '平台' }, { key: 'hours', label: '遊玩時數' }, { key: 'ach', label: '成就' },
  { key: 'released', label: '發售日' }, { key: 'developer', label: '開發商' }, { key: 'startDate', label: '第一次遊玩' }, { key: 'endDate', label: '最近一次遊玩' },
  { key: 'tags', label: '類型' }, { key: 'xuScore', label: '評分' }, { key: 'xuNote', label: '簡評' }, { key: 'notes', label: '備註' },
] : [
  { key: 'status', label: '狀態' }, { key: 'category', label: '類別' }, { key: 'origin', label: '產地' },
  { key: 'popularity', label: '熱度' }, { key: 'season', label: '季度' }, { key: 'premiere', label: '首播日' },
  { key: 'episodes', label: '集數' }, { key: 'hours', label: '總時數' }, { key: 'startDate', label: '觀看日期' },
  { key: 'endDate', label: '看完日期' }, { key: 'tags', label: '標籤' },
  { key: 'xuScore', label: () => pname('xu') + '評分' }, { key: 'zhuScore', label: () => pname('zhu') + '評分' },
  { key: 'xuNote', label: () => pname('xu') + '的簡評' }, { key: 'zhuNote', label: () => pname('zhu') + '的簡評' },
  { key: 'notes', label: '備註' },
];
const DEFAULT_CARD_FIELDS = GAME ? {
  board: ['platform', 'hours', 'ach', 'xuScore'],
  gallery: ['status', 'platform', 'hours', 'xuScore'],
  timeline: ['platform', 'hours', 'ach', 'xuScore', 'xuNote'],
  tier: ['title'],
} : {
  board: ['category', 'origin', 'season', 'xuScore', 'zhuScore'],
  gallery: ['status', 'category', 'season', 'xuScore', 'zhuScore'],
  timeline: ['category', 'xuScore', 'zhuScore', 'xuNote', 'zhuNote'],
  tier: ['title'],
};
const labelOf = f => typeof f.label === 'function' ? f.label() : f.label;

// 影視頁：封面牆改叫首頁放第一個，看板改叫想看清單，表格移到最後；遊戲頁維持原樣
const VIEWS = GAME ? [
  { key: 'table', label: '表格' },
  { key: 'board', label: '看板' },
  { key: 'gallery', label: '封面牆' },
  { key: 'tier', label: 'Tier List' },
  { key: 'timeline', label: '回憶錄' },
] : [
  { key: 'gallery', label: '首頁' },
  { key: 'board', label: '想看清單' },
  { key: 'tier', label: 'Tier List' },
  { key: 'timeline', label: '回憶錄' },
  { key: 'table', label: '表格' },
];

// ---------------- 狀態 ----------------
// 檢視、篩選等設定兩個頁面分開記；token、外觀等共用
const lsKey = k => 'ml.' + (GAME && /^(view|filter|tierPerson|tierScope|boardGroup|boardClosed|peek|view\.(?!site$).+)$/.test(k) ? 'game.' : '') + k;
const LS = {
  get: (k, d) => { try { const v = JSON.parse(localStorage.getItem(lsKey(k))); return v ?? d; } catch { return d; } },
  set: (k, v) => localStorage.setItem(lsKey(k), JSON.stringify(v)),
};
// 篩選：這幾項都可複選，存成陣列（舊版存在本機的單選字串在這裡轉換）
const MULTI_FILTERS = GAME ? ['status', 'platform', 'tag'] : ['status', 'category', 'origin', 'popularity', 'tag'];
const emptyFilter = () => ({ q: '', ...Object.fromEntries(MULTI_FILTERS.map(k => [k, []])), tagAll: false, todo: false });
function loadFilter() {
  const f = { ...emptyFilter(), ...LS.get('filter', {}) };
  for (const k of MULTI_FILTERS) if (!Array.isArray(f[k])) f[k] = f[k] ? [f[k]] : [];
  return f;
}
// 影視頁改版後第一次進來先落在首頁（之後切換分頁照樣記住）
if (!GAME && !LS.get('homeViewMigrated', false)) { LS.set('view', 'gallery'); LS.set('homeViewMigrated', true); }
// Tier List 預設兩人平均（一次性遷移，之後記住裝置上次選擇）
if (!GAME && !LS.get('tierAvgMigrated')) { LS.set('tierPerson', 'avg'); LS.set('tierAvgMigrated', 1); }
const ui = {
  view: LS.get('view', GAME ? 'table' : 'gallery'),
  filter: loadFilter(),
  tierPerson: LS.get('tierPerson', 'avg'),
  tierScope: LS.get('tierScope', 'all'),
  boardGroup: LS.get('boardGroup', 'status'),
  editingId: null,
  draft: null,       // 新增視窗裡還沒存的作品（id 同 editingId）
};
let cfg = LS.get('cfg', { token: '', repo: 'alex86106pig/media-list-data' });
const APP_VERSION = document.querySelector('meta[name="version"]')?.content || '?';
const LOCAL_MODE = params.has('local');
// 沒有 token = 訪客唯讀；?readonly 可強制用唯讀畫面看（測試用）
const READONLY = params.has('readonly') || (!LOCAL_MODE && !cfg.token);

// ---- 檢視設定（排序、顯示欄位）：這台裝置的自訂 > 共用預設（存在資料檔，所有人含唯讀訪客）> 內建 ----
const VIEW_NAMES = GAME ? { table: '表格', board: '看板', gallery: '封面牆', timeline: '回憶錄' } : { table: '表格', board: '想看清單', gallery: '首頁', timeline: '回憶錄' };
const BUILTIN_VIEW = {
  table: { sort: [{ key: 'updatedAt', dir: -1 }], hidden: DEFAULT_HIDDEN, colW: {} },
  board: { sort: [{ key: 'updatedAt', dir: -1 }], fields: DEFAULT_CARD_FIELDS.board },
  gallery: { sort: [{ key: 'updatedAt', dir: -1 }], fields: DEFAULT_CARD_FIELDS.gallery, cardW: 160, layout: 'v' },
  timeline: { fields: DEFAULT_CARD_FIELDS.timeline },
  // 網頁外觀：theme 主題、accent 重點色（空白 = 用主題自己的）
  site: { theme: 'navy', accent: '' },
  // 卡片背景：看板、封面牆、回憶錄共用。sat 鮮豔度%、bri 明度%、tr 透明度%、blur 模糊 px
  card: { bg: {
    mode: 'tint',
    tint: { sat: 100, bri: 100, tr: 45 },
    cover: { sat: 110, bri: 42, tr: 25, blur: 2 },
    tier: { sat: 100, bri: 85, tr: 55 },
  } },
};
const normSort = v => (Array.isArray(v) ? v : v && v.key ? [v] : []).filter(x => x && x.key).map(x => ({ key: x.key, dir: x.dir < 0 ? -1 : 1 }));
(function migrateViewPrefs() {   // 舊版存在本機的排序／欄位 → 新格式（只做一次）
  if (GAME || LS.get('viewMigrated', false)) return;
  const o = {};
  const add = (v, k, val) => { if (val != null) o[v] = { ...(o[v] || {}), [k]: val }; };
  add('table', 'sort', LS.get('sort.table', LS.get('sort', null)) && normSort(LS.get('sort.table', LS.get('sort', null))));
  add('gallery', 'sort', LS.get('sort.gallery', null) && normSort(LS.get('sort.gallery', null)));
  add('table', 'hidden', LS.get('hidden2', null));
  for (const v of ['board', 'gallery', 'timeline']) add(v, 'fields', LS.get('fields.' + v, null));
  for (const [v, c] of Object.entries(o)) LS.set('view.' + v, c);
  LS.set('viewMigrated', true);
})();
const localView = v => LS.get('view.' + v, {});
// 名稱、頭像、Tier、網頁外觀放在影視的資料檔，兩頁共用；遊戲頁只讀不寫（base）
let base = null;
const common = () => ((GAME ? base : store) || { settings: {} }).settings;
const vdef = (st, v) => (st.viewDefaults && st.viewDefaults[v]) || {};
const sharedView = v => v === 'site' ? vdef(common(), v) : v === 'card' ? { ...vdef(common(), v), ...vdef(store ? store.settings : {}, v) } : vdef(store ? store.settings : {}, v);
function viewOpt(v, k) {
  const l = localView(v); if (l[k] !== undefined) return l[k];
  const sh = sharedView(v); if (sh[k] !== undefined) return sh[k];
  return BUILTIN_VIEW[v][k];
}
function setViewLocal(v, k, val) { const l = localView(v); if (val === undefined) delete l[k]; else l[k] = val; LS.set('view.' + v, l); }
const isCustom = (v, k) => [].concat(k).some(x => localView(v)[x] !== undefined);
const DISPLAY_KEYS = { table: ['hidden', 'colW'], gallery: ['fields', 'cardW', 'layout'], board: ['fields'], timeline: ['fields'] };
function saveShared(v, keys) {
  keys = [].concat(keys);
  const all = { ...(store.settings.viewDefaults || {}) };
  all[v] = { ...(all[v] || {}) };
  for (const k of keys) all[v][k] = viewOpt(v, k);
  store.setSettings({ viewDefaults: all });
  for (const k of keys) setViewLocal(v, k, undefined);
  toast('已存成所有人的預設');
}
const sortView = () => (BUILTIN_VIEW[ui.view] && BUILTIN_VIEW[ui.view].sort ? ui.view : 'table');
const curSort = (v = sortView()) => { const s = normSort(viewOpt(v, 'sort')); return s.length ? s : BUILTIN_VIEW[v].sort; };
const setSort = (arr, v = sortView()) => { setViewLocal(v, 'sort', normSort(arr)); renderMain(); };
const hiddenCols = () => viewOpt('table', 'hidden');
let store;

const $ = s => document.querySelector(s);
const put = (el, ...kids) => el.replaceChildren(...kids.flat(Infinity).filter(k => k != null && k !== false));
const opts = k => (store.settings.options && store.settings.options[k]) || DEFAULT_OPTIONS[k];
const cardFields = view => viewOpt(view, 'fields');

// 人
const person = key => {
  const s = (common().people && common().people[key]) || {};
  return { key, name: s.name || DEFAULT_PERSON[key], avatar: s.avatar || '' };
};
const people = () => PERSON_KEYS.map(person);
const pname = key => person(key).name;
const avatar = (p, size = 'sm') => imgEl(p.avatar, 'avatar ' + size, p.name.slice(0, 1));

// 防偷看：自己還沒評分的作品，先遮住對方的評分與簡評（只是畫面遮罩，不是加密）
const me = () => { if (READONLY) return null; const m = LS.get('me', null); return PERSON_KEYS.includes(m) ? m : null; };
const blindOn = () => !!me() && !LS.get('blindOff', false);
const peekSet = new Set(LS.get('peek2', []));   // 偷看紀錄以「身分:作品」分開存，換身分不沿用
function isHidden(it, key) {
  if (ui.draft && it.id === ui.draft.id) return false;   // 正在新增的作品是自己填的，不用遮
  if (!blindOn() || key === me()) return false;
  if (isNum(it[me() + 'Score'])) return false;
  return !peekSet.has(me() + ':' + it.id);
}
// 待評分：我還沒評，且已看完或對方已經評了
const isTodo = it => { const m = me(); if (!m || isNum(it[m + 'Score'])) return false; return canRate(it.status) || PERSON_KEYS.some(k => k !== m && isNum(it[k + 'Score'])); };
function peek(id) { peekSet.add(me() + ':' + id); LS.set('peek2', [...peekSet]); }
const ownerOf = k => PERSON_KEYS.find(p => k.startsWith(p));
const orderedPeople = () => { const m = me(); return m ? [person(m), ...people().filter(p => p.key !== m)] : people(); };
const lockTag = (p, text = '已評') => h('span', { class: 'locked', title: `你還沒評分，先隱藏${p.name}的評分與簡評` }, avatar(p, 'xs'), '🔒 ' + text);

// 時數：影視 = 集數 × 單集分鐘；遊戲 = 遊玩時數
// 有對應 Steam 資料時用 Steam 的（steam.json，由資料 repo 的 GitHub Actions 更新），除非這款選了手動（steamOff）
const steamOf = it => (GAME && it.steam && !it.steamOff && steam.games && steam.games[it.steam]) || {};
// 沒有自己的封面時，直接用 Steam 的
const coverEl = (it, cls) => coverBase(!it.cover && GAME && steam.games?.[it.steam]?.cover ? { ...it, cover: steam.games[it.steam].cover } : it, cls);
const hoursOf = it => { if (!GAME) return hours(it); const m = steamOf(it).min; return isNum(m) ? Math.round(m / 6) / 10 : isNum(it.playHours) ? it.playHours : null; };
// 影視是觀看／看完日期；遊戲是第一次／最近一次遊玩，有 Steam 的就用 Steam 的
const startOf = it => steamOf(it).first || it.startDate;
const endOf = it => steamOf(it).last || it.endDate;
const achOf = it => steamOf(it).ach || [it.achDone || 0, it.achTotal];
const achPct = it => { const [d, n] = achOf(it); return isNum(n) && n > 0 ? Math.min(100, Math.floor(d / n * 100)) : null; };
const achText = it => achPct(it) == null ? '' : `${achOf(it)[0]}/${achOf(it)[1]}（${achPct(it)}%）`;
const achView = it => achPct(it) == null ? null : h('span', { class: 'ach' + (achPct(it) === 100 ? ' full' : ''), title: `成就 ${achText(it)}` }, '🏆 ', achText(it), h('i', { style: { '--p': achPct(it) + '%' } }));

// 選項改名後，程式裡寫死的原名（例如「已看完」會自動填日期、自動查詢帶入的類別）要對到新名字
const aliasMap = list => (store && store.settings.optionAlias && store.settings.optionAlias[list]) || {};
const aliasOf = (list, v) => aliasMap(list)[v] ?? v;
const origOf = (list, v) => Object.keys(aliasMap(list)).find(k => aliasMap(list)[k] === v) ?? v;
const isDone = s => DONE.some(d => aliasOf('status', d) === s);
// 可以評分了：看完／破關的，遊戲還包含「玩過」
const canRate = s => isDone(s) || (GAME && !!s && s === aliasOf('status', PLAYED));
const isMovieCat = c => MOVIE_CATS.some(m => aliasOf('category', m) === c);

// 顏色
const colorOf = (list, v) => (store.settings.optionColors && store.settings.optionColors[list] && store.settings.optionColors[list][v]) || (GAME && GAME_COLORS[list] && GAME_COLORS[list][v]) || autoColor(v);
const optPill = (list, v) => v ? h('span', { class: 'pill c-' + colorOf(list, v) }, v) : null;

// ---------------- 外觀：主題與重點色 ----------------
const THEMES = [['auto', '跟隨系統'], ['light', '淺色'], ['dark', '深色'], ['black', '純黑'], ['navy', '午夜藍'], ['paper', '暖色紙張']];
const ACCENTS = [['#3e63dd', '藍'], ['#12a594', '青'], ['#30a46c', '綠'], ['#ffc53d', '黃'], ['#f76b15', '橘'], ['#e5484d', '紅'], ['#d6409f', '粉紅'], ['#8e4ec6', '紫']];
const sysDark = matchMedia('(prefers-color-scheme: dark)');
const hexRgb = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
const luma = rgb => { const [r, g, b] = rgb.map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const contrast = (a, b) => { const x = luma(a), y = luma(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
// 重點色也用在文字上：和底色太接近時，往白或黑調到看得清楚
function readableAccent(hex, bgs, dark) {
  const to = dark ? 255 : 0;
  let c = hexRgb(hex);
  for (let i = 0; i < 20 && bgs.some(b => contrast(c, b) < 4.5); i++) c = c.map(v => Math.round(v + (to - v) * 0.08));
  return c;
}
function applyTheme() {
  const root = document.documentElement;
  const want = viewOpt('site', 'theme'), pick = THEMES.some(([k]) => k === want) ? want : 'auto';
  const theme = pick === 'auto' ? (sysDark.matches ? 'dark' : 'light') : pick;
  const dark = theme !== 'light' && theme !== 'paper';
  root.dataset.theme = theme;
  root.dataset.tone = dark ? 'dark' : 'light';
  root.style.removeProperty('--accent'); root.style.removeProperty('--accent-text');
  const css = getComputedStyle(root), panel = css.getPropertyValue('--panel').trim();
  const accent = viewOpt('site', 'accent');
  if (/^#[0-9a-f]{6}$/i.test(accent || '')) {
    const c = readableAccent(accent, [hexRgb(panel), hexRgb(css.getPropertyValue('--panel2').trim())], dark);
    root.style.setProperty('--accent', `rgb(${c.join(', ')})`);
    root.style.setProperty('--accent-text', contrast(c, [11, 11, 16]) > contrast(c, [255, 255, 255]) ? '#0b0b10' : '#fff');
  }
  $('meta[name="theme-color"]')?.setAttribute('content', panel);   // 手機狀態列顏色
  LS.set('themeNow', { theme: pick });   // 給 index.html 開頁時先套用
}
sysDark.addEventListener('change', () => { if (store) applyTheme(); });
function themeSettings() {
  const box = h('div', { class: 'appearance' });
  const draw = () => {
    applyTheme();
    const cur = viewOpt('site', 'theme'), acc = viewOpt('site', 'accent') || '';
    const set = (k, v) => { setViewLocal('site', k, v); draw(); };
    const pv = t => h('i', { dataset: { theme: t } }, h('b', {}, 'Aa'), h('u'));
    put(box,
      h('div', { class: 'theme-grid' }, THEMES.map(([k, l]) => h('button', { type: 'button', class: 'theme-card' + (k === cur ? ' on' : ''), 'aria-pressed': String(k === cur), onclick: () => set('theme', k) },
        h('span', { class: 'theme-pv' }, k === 'auto' ? [pv('light'), pv('dark')] : pv(k)), l))),
      h('span', { class: 'flabel' }, '重點色（按鈕、選取中的項目、連結）'),
      h('div', { class: 'accents' },
        h('button', { type: 'button', class: 'btn sm ' + (acc ? 'ghost' : 'primary'), onclick: () => set('accent', '') }, '主題預設'),
        ACCENTS.map(([c, l]) => h('button', { type: 'button', class: 'accent-dot' + (acc === c ? ' on' : ''), style: { '--dot': c }, title: l, 'aria-label': l, onclick: () => set('accent', c) })),
        h('label', { class: 'row muted small' }, '自選', h('input', { type: 'color', value: acc || '#3e63dd', oninput: e => { setViewLocal('site', 'accent', e.target.value); applyTheme(); }, onchange: draw }))),
      h('p', { class: 'muted' }, '點了馬上套用，不用按「儲存設定」。重點色和底色太接近時會自動調深或調淺。'),
      h('div', {}, sharedFooter('site', ['theme', 'accent'], draw, '主題與重點色')));
  };
  draw();
  return box;
}

// ---------------- Steam 同步（遊戲頁） ----------------
// 網頁不能直接讀 Steam：寫入 steam-request.json 觸發資料 repo 的 Actions，完成後讀 steam.json
let steam = (GAME && LS.get('steamData', null)) || {};
let steamJob = null, steamBusy = false, steamAgain = false, steamReadAt = 0;
const STEAM_ERR = {
  'no-key': '還沒設定 Steam 金鑰，只更新了名稱、封面等資料；時數和成就要到資料 repo 的 Secrets 加上 STEAM_API_KEY 和 STEAM_ID',
  'bad-key': 'Steam 金鑰無效，請檢查 Secrets 的 STEAM_API_KEY',
  'bad-id': '找不到這個 Steam 帳號，請檢查 Secrets 的 STEAM_ID',
  private: 'Steam 的「遊戲詳細資料」沒有公開，讀不到時數和成就',
  network: 'Steam 暫時連不上，稍後會再試',
};
// Steam 標籤 → 清單裡的類型
const STEAM_TAGS = { 動作角色扮演: '角色扮演', 平台: '平台跳躍', 精確平台: '平台跳躍', '2D 平台': '平台跳躍', '3D 平台': '平台跳躍', '類 Rogue': 'Roguelike', '輕度 Rogue': 'Roguelike', 第一人稱射擊: '射擊', 第三人稱射擊: '射擊', 劇情豐富: '劇情', 故事架構豐富: '劇情', 線上合作: '合作', 單機合作: '合作', 卡牌遊戲: '卡牌', 節奏: '音樂', 生存恐怖: '恐怖', 心理恐怖: '恐怖', 即時策略: '策略', 回合制策略: '策略', 動作冒險: '冒險' };
const agoText = iso => { const m = Math.round((Date.now() - new Date(iso)) / 60000); return m < 1 ? '剛剛' : m < 60 ? `${m} 分鐘前` : m < 1440 ? `${Math.floor(m / 60)} 小時前` : `${Math.floor(m / 1440)} 天前`; };
async function loadSteam() {
  steamReadAt = Date.now();
  const d = await store.readJSON('steam.json');
  if (!d) return;
  const changed = JSON.stringify(d) !== JSON.stringify(steam);
  steam = d; LS.set('steamData', d);
  fillFromSteam();
  autoAddSteam();
  drawSteamBtn();
  if (!changed) return;
  renderMain(); updateCount();
  if (ui.editingId && !ui.draft && !$('#drawer').contains(document.activeElement)) refreshDrawer();
}
// 從 Steam 新增的遊戲：第一次拿到資料時補上空白欄位，之後你改過的都不會動
function fillFromSteam() {
  if (READONLY) return;
  const out = [];
  for (const it of store.items.filter(x => x.steam && x.steamFill && steam.games?.[x.steam]?.name)) {
    const s = steam.games[it.steam], next = { ...it };
    if (it.steamFill === it.title || !it.title) next.title = s.name;
    if (s.nameEn) next.nameEn = s.nameEn;
    for (const k of ['developer', 'released']) if (!it[k] && s[k]) next[k] = s[k];
    if (!(it.tags || []).length) next.tags = [...new Set((s.tags || []).map(t => aliasOf('tags', STEAM_TAGS[t] || t)))].filter(t => opts('tags').includes(t)).slice(0, 5);
    const full = aliasOf('status', FULL);
    if ((!it.status || it.status === aliasOf('status', PLAYED)) && s.ach && s.ach[0] === s.ach[1] && opts('status').includes(full)) next.status = full;
    delete next.steamFill;
    out.push(next);
  }
  store.upsertMany(out, out.length === 1 ? out[0].title : `補上 ${out.length} 款遊戲的 Steam 資料`);
}
// 第一次匯入之後：遊戲庫裡新達到時數的遊戲自動加進來。匯入時沒勾的、從清單刪掉的（steamSkip）不會再加
const steamMinHours = () => { const v = store.settings.steamMinHours; return isNum(v) ? v : 2; };
const steamEnough = () => (steam.library || []).filter(x => x[2] >= steamMinHours() * 60);
// 匯入過一次就把批次匯入收到設定最下面
const steamImported = () => store.settings.steamAuto !== undefined;
const steamItem = ([appid, name], status) => {
  const pf = aliasOf('platform', 'PC');
  // id 用 Steam 編號，兩台裝置同時加入也不會重複；已經有這個 id（那筆後來改連到別款遊戲）就換新的，不能蓋掉它
  const id = 'steam-' + appid;
  return { id: getItem(id) ? uid() : id, title: name, steam: appid, steamFill: name, createdAt: new Date().toISOString(), tags: [], ...(opts('platform').includes(pf) && { platform: pf }), ...(status && { status }) };
};
function autoAddSteam() {
  if (READONLY || !store.settings.steamAuto) return;
  const no = new Set([...store.items.map(x => x.steam), ...(store.settings.steamSkip || [])]);
  const st = aliasOf('status', PLAYED);
  const add = steamEnough().filter(([a]) => !no.has(a)).map(x => steamItem(x, opts('status').includes(st) ? st : ''));
  if (!add.length) return;
  store.upsertMany(add, `自動加入 ${add.length} 款 Steam 遊戲`);
  render();
  toast(`自動加入 ${add.length} 款新玩超過 ${steamMinHours()} 小時的遊戲`, 5000);
  requestSteam();
}
async function requestSteam() {
  if (READONLY) return;
  if (LOCAL_MODE) return toast('本機測試模式不會更新 Steam');
  if (steamBusy) { steamAgain = true; return steamJob; }
  return (steamJob = runSteam());
}
async function runSteam() {
  steamBusy = true; drawSteamBtn();
  let msg = '';
  try {
    // 先把清單存上去，Actions 才看得到剛新增的遊戲
    if (store.saving) await store.saving;
    if (store.pendingCount) await store.save();
    if (store.pendingCount) throw new Error('清單還沒存成功');
    const id = uid().slice(0, 12);
    await store.writeJSON('steam-request.json', { id, at: new Date().toISOString() }, '要求更新 Steam');
    const end = Date.now() + 5 * 60000;
    for (;;) {
      await new Promise(r => setTimeout(r, 6000));
      const d = await store.readJSON('steam.json').catch(() => null);
      if (d && d.req === id) break;
      if (Date.now() > end) throw new Error('等太久了，可以到資料 repo 的 Actions 頁看執行狀況');
    }
    await loadSteam();
    msg = steam.error ? STEAM_ERR[steam.error] || steam.error : 'Steam 資料已更新';
  } catch (e) { msg = 'Steam 更新失敗：' + e.message; }
  steamBusy = false; drawSteamBtn();
  toast(msg, 5000);
  if (steamAgain) { steamAgain = false; await requestSteam(); }
}
const steamInfo = () => steam.syncedAt ? `Steam ${agoText(steam.syncedAt)}更新` : 'Steam 還沒更新過';
function steamBtn() {
  if (!GAME) return null;
  const title = (steam.syncedAt ? '上次更新：' + new Date(steam.syncedAt).toLocaleString('zh-TW') : '') + (steam.error ? `\n${STEAM_ERR[steam.error] || steam.error}` : '');
  if (READONLY) return steam.syncedAt ? h('span', { id: 'steamBtn', class: 'muted small', title: '時數與成就每 6 小時自動更新' }, steamInfo()) : null;
  return h('button', { id: 'steamBtn', type: 'button', class: 'btn ghost sm', title: title + '\n每 6 小時自動更新，點一下立即更新（約 1 分鐘）', disabled: steamBusy, onclick: requestSteam }, steamBusy ? '↻ Steam 更新中…' : ['↻ ', steamInfo(), steam.error ? ' ⚠' : '']);
}

function drawSteamBtn() { const old = $('#steamBtn'), b = steamBtn(); if (old && b) old.replaceWith(b); else renderFilters(); }

// ---------------- 啟動 ----------------
// ---------------- 返回鍵 ----------------
// 抽屜、視窗每開一層就多一筆瀏覽紀錄，手機按返回時先關最上層，都關了才離開
const layerCount = () => (ui.editingId ? 1 : 0) + ($('#modalHost').childElementCount ? 1 : 0);
const backDepth = () => (history.state && history.state.mlDepth) || 0;
let backBusy = false, backTimer = 0;
// 延後到這一輪動作做完再對齊，「關一個視窗馬上開下一個」就不會來回跳
function syncBack() { clearTimeout(backTimer); backTimer = setTimeout(alignBack, 0); }
function alignBack() {
  if (backBusy) return;
  const want = layerCount(), have = backDepth();
  if (want < have) { backBusy = true; history.go(want - have); return; }
  for (let i = have + 1; i <= want; i++) history.pushState({ mlDepth: i }, '');
}
window.addEventListener('popstate', () => {
  if (backBusy) { backBusy = false; syncBack(); return; }   // 自己退的，不是使用者按返回
  while (layerCount() > backDepth()) { if ($('#modalHost').childElementCount) closeModal(); else if (closeDrawer() === false) break; }
  syncBack();
});

// 電腦的 Esc：和返回一樣一次關一層（篩選選單 → 視窗 → 抽屜），都關了就不動作
function escBack() {
  if (document.querySelector('.fdd-panel:not([hidden])')) return renderFilters();
  if ($('#modalHost').childElementCount) return closeModal();
  if (ui.editingId) closeDrawer();
}
// 點過播放器後，鍵盤會被 YouTube／Spotify 的內嵌頁拿走，Esc 傳不到這裡；除非是用 Tab 鍵移進去的，否則把鍵盤拿回來
let tabAt = -1e9;
document.addEventListener('keydown', e => { if (e.key === 'Tab') tabAt = performance.now(); }, true);
window.addEventListener('blur', () => setTimeout(() => {
  const f = document.activeElement;
  if (f?.tagName === 'IFRAME' && player.holder?.contains(f) && performance.now() - tabAt > 500) { f.blur(); window.focus(); }
}, 0));
// 拿回鍵盤後，補回 YouTube 常用的按鍵：空白鍵播放／暫停、左右鍵前後 5 秒
function playerKeys(e) {
  if (!ui.editingId || !player.yt?.getPlayerState || document.activeElement !== document.body || $('#modalHost').childElementCount || e.ctrlKey || e.altKey || e.metaKey) return;
  if (e.key === ' ') { if (!e.repeat) player.yt.getPlayerState() === 1 ? player.yt.pauseVideo() : player.yt.playVideo(); }
  else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') player.yt.seekTo(Math.max(0, player.yt.getCurrentTime() + (e.key === 'ArrowLeft' ? -5 : 5)), true);
  else return;
  e.preventDefault();
}

// ---------------- 下拉重新整理（觸控）----------------
// 畫面是固定版面、只有裡面的清單會捲，瀏覽器內建的下拉重整不會觸發，所以自己做
async function pullRefresh() {
  if (store.saving) await store.saving;
  if (store.pendingCount) await store.save();
  if (store.pendingCount) return toast('還有修改沒存上去，先不重新整理');
  // 網頁有新版就整頁重新載入
  const html = await fetch('./?t=' + Date.now(), { cache: 'no-store' }).then(r => r.ok ? r.text() : '').catch(() => '');
  const v = (html.match(/<meta name="version" content="([^"]+)"/) || [])[1];
  if (v && v !== APP_VERSION) { location.reload(); return; }
  const changed = await store.refreshIfChanged();
  setSync(READONLY ? 'readonly' : LOCAL_MODE ? 'local' : 'ok');
  toast(changed ? '已載入最新資料' : '已經是最新');
}
function initPullRefresh() {
  const NEED = 64, MAX = 96;
  const ind = h('div', { class: 'ptr', 'aria-hidden': 'true' }, h('span', {}, '↻'));
  document.body.append(ind);
  let start = null, pull = 0, active = false, busy = false;
  const show = (px, ready) => { ind.style.transform = `translate(-50%, ${px - 48}px)`; ind.firstChild.style.transform = `rotate(${px * 3}deg)`; ind.classList.toggle('ready', ready); };
  const hide = () => { ind.classList.remove('drag', 'busy', 'ready'); ind.style.transform = ''; };
  const atTop = el => { if (window.scrollY > 0 || document.documentElement.scrollTop > 0) return false; for (; el && el !== document.body; el = el.parentElement) if (el.scrollTop > 0) return false; return true; };
  document.addEventListener('touchstart', e => {
    start = null; active = false; pull = 0;
    if (busy || !store || e.touches.length !== 1 || layerCount()) return;
    const t = e.target;
    if (!(t instanceof Element) || !t.closest('#main, .topbar, #filters') || t.closest('input, select, textarea, .fdd-panel') || !atTop(t)) return;
    start = { x: e.touches[0].clientX, y: e.touches[0].clientY };
  }, { passive: true });
  document.addEventListener('touchmove', e => {
    if (!start) return;
    const dx = e.touches[0].clientX - start.x, dy = e.touches[0].clientY - start.y;
    if (!active) {
      if (Math.abs(dx) < 4 && Math.abs(dy) < 4) return;
      if (e.touches.length !== 1 || dy <= Math.abs(dx)) { start = null; return; }   // 往上捲或左右滑：交還給瀏覽器
      active = true; ind.classList.add('drag');
    }
    if (e.cancelable) e.preventDefault();
    pull = Math.max(0, Math.min(MAX, dy * 0.5));
    show(pull, pull >= NEED);
  }, { passive: false });
  const end = async e => {
    if (!active) { start = null; return; }
    start = null; active = false;
    if (e.type === 'touchcancel' || pull < NEED) return hide();
    busy = true; ind.classList.remove('drag'); ind.classList.add('busy'); show(NEED, true);
    try { await pullRefresh(); } catch (err) { toast('重新整理失敗：' + err.message); }
    busy = false; hide();
  };
  document.addEventListener('touchend', end);
  document.addEventListener('touchcancel', end);
}

async function boot() {
  initPullRefresh();
  syncBack();   // 整頁重新載入後，把留下的紀錄對齊回來
  // 讓手機可以「安裝到主畫面」；sw.js 不快取任何東西
  if ('serviceWorker' in navigator && window.isSecureContext) navigator.serviceWorker.register('sw.js').catch(() => {});
  buildChrome();
  document.body.classList.toggle('readonly', READONLY); document.body.classList.toggle('games', GAME);
  const conn = { token: READONLY ? '' : cfg.token, repo: LOCAL_MODE ? 'local-test' : cfg.repo, mode: LOCAL_MODE ? 'local' : READONLY ? 'public' : 'github' };
  if (GAME) { base = new Store(conn); base.loadCache(); }
  store = new Store(GAME ? { ...conn, path: 'games.json', cacheKey: 'ml.cache.games.v1', optional: true } : conn);
  initCovers(store);
  store.onStatus = setSync;
  store.onRemoteChange = () => { render(); if (ui.editingId && !ui.draft) refreshDrawer(); };
  if (store.loadCache()) render();
  else renderEmpty('載入中…');
  try {
    setSync('loading');
    if (base) await base.load();   // 名稱、頭像、Tier；連不到資料 repo 也會在這裡先發現
    await store.load();
    setSync(READONLY ? 'readonly' : LOCAL_MODE ? 'local' : 'ok');
    render();
    if (GAME) loadSteam().catch(e => console.info('Steam 資料讀取失敗：', e.message));
    if (!READONLY && store.pendingCount) { toast(`上次有 ${store.pendingCount} 筆修改沒存成功，正在補存…`); store.save(); }
    if (!READONLY && !GAME && LS.get('me', undefined) === undefined) openWhoAmI(true);
  } catch (e) {
    setSync('error', e);
    if (READONLY) toast('讀取失敗：資料 repo 可能還沒公開');
    else if (e.status === 401) openSetup('expired');
    else if (e.status === 404) { toast('讀取失敗（404）：請檢查 token 權限與 repo 名稱'); openSetup(); }
    else toast('讀取失敗，顯示上次的快取資料');
  }
  window.addEventListener('focus', debounce(() => store.refreshIfChanged().then(c => c && toast('已載入對方的更新')).catch(() => {}), 500));
  if (GAME) window.addEventListener('focus', () => { if (!steamBusy && Date.now() - steamReadAt > 5 * 60000) store.refreshIfChanged().catch(() => {}).then(loadSteam).catch(() => {}); });
  window.addEventListener('beforeunload', e => { if (draftDirty()) { e.preventDefault(); e.returnValue = ''; } });
  window.addEventListener('beforeunload', e => { if (store.changed.size || store.settingsChanged) { store.save(); e.preventDefault(); e.returnValue = ''; } });
}

function buildChrome() {
  $('#brand').title = READONLY ? '' : '名稱可在設定修改';
  if (!$('#appVer')) $('#brand').append(h('small', { id: 'appVer', class: 'ver', title: '網頁版本' }, 'v' + APP_VERSION));
  if (!$('#sections')) $('.brand').after(h('nav', { id: 'sections', class: 'views sections', 'aria-label': '切換頁面' }, [[false, '🎬 影視'], [true, '🎮 遊戲']].map(([g, label]) => {
    const q = new URLSearchParams(location.search); q.delete('games');
    const rest = [...q].map(([k, v]) => v ? `${k}=${encodeURIComponent(v)}` : k);
    if (g) rest.unshift('games');
    const href = location.pathname + (rest.length ? '?' + rest.join('&') : '');
    return h('a', { class: 'tab' + (g === GAME ? ' active' : ''), href, 'aria-current': g === GAME ? 'page' : null, onclick: async e => {
      if (e.ctrlKey || e.metaKey || e.shiftKey) return;
      e.preventDefault();
      if (g === GAME) return;
      if (store && !READONLY && store.pendingCount) { toast('先存好修改再切換…'); await store.saving; await store.save(); }
      location.href = href;
    } }, label);
  })));
  const tabs = $('#viewTabs');
  tabs.replaceChildren(...VIEWS.map(v => h('button', {
    class: 'tab' + (ui.view === v.key ? ' active' : ''), dataset: { view: v.key },
    onclick: () => { ui.view = v.key; LS.set('view', v.key); buildChrome(); render(); },
  }, v.label)));
  $('#btnSettings').onclick = () => READONLY ? openSetup() : openSettings();
  $('#btnMe').onclick = () => store ? openWhoAmI(false) : openSetup();
  if (READONLY) { $('#btnSettings').textContent = '🔑 編輯'; $('#btnSettings').title = '輸入 token 開始編輯'; $('#btnSettings').classList.remove('icon'); $('#btnSettings').classList.add('ghost', 'sm'); }
  if ($('#btnAdd')) $('#btnAdd').onclick = openAdd;   // 剛發布時可能還是舊的 index.html
  $('#backdrop').onclick = closeDrawer;
  document.onkeydown = e => {
    if (e.key === 'Escape' && !e.isComposing && e.keyCode !== 229) escBack();   // 選字中的 Esc 是取消選字
    else playerKeys(e);
    if (e.key === '/' && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) { e.preventDefault(); $('#fSearch')?.focus(); }
  };
}

let tokenWarned = false;
function setSync(state, err) {
  const el = $('#syncStatus');
  if (state === 'error' && err && (err.status === 401 || err.status === 403) && !READONLY) {
    const expired = err.status === 401;
    el.textContent = expired ? '⚠ token 失效' : '⚠ 沒有寫入權限'; el.className = 'sync err';
    el.title = (expired ? 'GitHub token 已過期或失效' : 'token 沒有寫入資料 repo 的權限') + '；修改都還留在這台裝置，點一下更新 token';
    el.onclick = () => openSetup(expired ? 'expired' : 'forbidden');
    if (!tokenWarned) { tokenWarned = true; openSetup(expired ? 'expired' : 'forbidden'); }
    return;
  }
  const map = { loading: ['同步中…', ''], ok: ['✓ 已同步', 'ok'], dirty: ['● 未儲存', 'dirty'], saving: ['儲存中…', 'dirty'], error: ['⚠ 儲存失敗', 'err'], local: ['本機測試模式', 'dirty'], readonly: ['👀 唯讀', ''] };
  const [t, c] = map[state] || ['', ''];
  el.textContent = t; el.className = 'sync ' + c;
  el.title = err ? `${err.message}${err.detail ? '：' + err.detail : ''}（點一下重試）` : '同步狀態';
  el.onclick = state === 'error' ? () => store.save() : null;
}

function toast(msg, ms = 2600) {
  const t = $('#toast');
  t.textContent = msg; t.classList.add('show');
  clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), ms);
}

// ---------------- 篩選 / 排序 ----------------
function filtered() {
  const f = ui.filter;
  const q = f.q.trim().toLowerCase();
  return store.items.filter(it => {
    if (MULTI_FILTERS.some(k => k !== 'tag' && f[k].length && !f[k].includes(it[k]))) return false;
    if (f.tag.length && !f.tag[f.tagAll ? 'every' : 'some'](t => (it.tags || []).includes(t))) return false;
    if (f.todo && me() && !isTodo(it)) return false;
    if (q) {
      const notes = PERSON_KEYS.filter(k => !isHidden(it, k)).flatMap(k => [it[k + 'Note'], it[k + 'Review']]);
      const hay = [it.title, it.nameEn, it.developer, ...notes, it.notes, it.season, ...(it.tags || [])].join(' ').toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

function sortVal(it, key) {
  if (/^(xu|zhu)(Score|Tier|Note)$/.test(key) && isHidden(it, ownerOf(key))) return null;   // 遮住的不參與排序，免得從順序猜到
  switch (key) {
    case 'hours': return hoursOf(it) ?? null;
    case 'ach': return achPct(it);
    case 'startDate': return startOf(it) || null;
    case 'endDate': return endOf(it) || null;
    case 'premiere': return premiereKey(it.premiere) || null;
    case 'status': return opts('status').indexOf(it.status);
    case 'xuTier': return isNum(it.xuScore) ? it.xuScore : null;
    case 'zhuTier': return isNum(it.zhuScore) ? it.zhuScore : null;
    case 'tags': return (it.tags || []).join(',') || null;
    default: { const v = it[key]; return v == null || v === '' ? null : v; }
  }
}

// 多重排序：第一條件相同才比第二條件，依此類推；空值永遠排最後
function sorted(list, sort = curSort()) {
  const rules = normSort(sort);
  const cmp1 = (a, b, { key, dir }) => {
    const va = sortVal(a, key), vb = sortVal(b, key);
    if (va == null && vb == null) return 0;
    if (va == null) return 1;
    if (vb == null) return -1;
    if (typeof va === 'number' && typeof vb === 'number') return (va - vb) * dir;
    return String(va).localeCompare(String(vb), 'zh-Hant') * dir;
  };
  return [...list].sort((a, b) => { for (const r of rules) { const c = cmp1(a, b, r); if (c) return c; } return 0; });
}

// 可排序的欄位
const SORT_FIELDS = () => [
  { key: 'updatedAt', label: '最近更新' }, { key: 'createdAt', label: '新增時間' },
  ...COLUMNS.filter(c => c.sort !== null && !/Tier$/.test(c.key)),
];
const sortLabel = k => { const f = SORT_FIELDS().find(x => x.key === k); return f ? labelOf(f) : k; };

// 工具列的排序按鈕：顯示目前第一條件，多條件時加「＋N」
function sortBtn(view) {
  const s = curSort(view);
  return h('button', { class: 'btn ghost sm', onclick: () => openSortEditor(view), title: s.map(r => sortLabel(r.key) + (r.dir > 0 ? ' ▲' : ' ▼')).join(' → ') },
    '⇅ ', sortLabel(s[0].key), s[0].dir > 0 ? ' ▲' : ' ▼', s.length > 1 ? ` ＋${s.length - 1}` : '', isCustom(view, 'sort') ? ' •' : '');
}

// 共用預設的說明與按鈕（排序、欄位設定視窗共用）
function sharedFooter(view, k, rerender, what) {
  const keys = [].concat(k);
  const custom = isCustom(view, keys);
  return [
    h('p', { class: 'muted' }, what ? `「存成所有人的預設」會一起存：${what}。` : '', custom
      ? '目前是這台裝置自己的設定，只有你看得到。'
      : (keys.some(x => sharedView(view)[x] !== undefined) ? '目前用的是共用預設。' : '目前用的是內建預設。'),
      READONLY ? '' : GAME && view === 'site' ? '外觀兩頁共用；要存成所有人的預設，請到影視頁的設定。' : '按「存成所有人的預設」後，所有人（包含用網址打開的唯讀訪客）都會用這個設定；各自之後再改只影響自己的裝置。'),
    h('div', { class: 'row end' },
      custom ? h('button', { class: 'btn ghost sm', onclick: () => { keys.forEach(x => setViewLocal(view, x, undefined)); renderMain(); rerender(); } }, '恢復共用預設') : null,
      READONLY || (GAME && view === 'site') ? null : h('button', { class: 'btn primary sm', onclick: () => { saveShared(view, keys); renderMain(); rerender(); } }, '存成所有人的預設')),
  ];
}

function openSortEditor(view) {
  const body = h('div', {});
  const draw = () => {
    const rules = curSort(view);
    const fields = SORT_FIELDS();
    const upd = next => { setSort(next, view); draw(); };
    put(body,
      h('div', { class: 'sort-rules' }, rules.map((r, i) => h('div', { class: 'sort-rule' },
        h('span', { class: 'muted sort-n' }, i === 0 ? '先依' : '再依'),
        h('select', { value: r.key, onchange: e => upd(rules.map((x, j) => j === i ? { ...x, key: e.target.value } : x)) },
          fields.filter(f => f.key === r.key || !rules.some(x => x.key === f.key)).map(f => h('option', { value: f.key }, labelOf(f)))),
        h('select', { value: String(r.dir), onchange: e => upd(rules.map((x, j) => j === i ? { ...x, dir: Number(e.target.value) } : x)) },
          h('option', { value: '-1' }, '由大到小／新到舊 ▼'), h('option', { value: '1' }, '由小到大／舊到新 ▲')),
        i > 0 ? h('button', { class: 'btn ghost sm', title: '往上', onclick: () => { const n = [...rules]; [n[i - 1], n[i]] = [n[i], n[i - 1]]; upd(n); } }, '↑') : h('span', { class: 'sort-sp' }),
        rules.length > 1 ? h('button', { class: 'btn ghost sm', title: '刪除', onclick: () => upd(rules.filter((_, j) => j !== i)) }, '✕') : h('span', { class: 'sort-sp' })))),
      rules.length < 5 ? h('button', { class: 'btn ghost sm', onclick: () => { const f = fields.find(f => !rules.some(x => x.key === f.key)); if (f) upd([...rules, { key: f.key, dir: f.num ? -1 : 1 }]); } }, '＋ 新增排序條件') : null,
      h('p', { class: 'muted' }, '第一個條件相同時，才比下一個條件。空白的值永遠排在最後。', view === 'table' ? '點表頭：設成第一條件（再點一次反向）。' : ''),
      sharedFooter(view, 'sort', draw));
  };
  draw();
  openModal(`${VIEW_NAMES[view]}：排序`, body);
}

function renderFilters() {
  const f = ui.filter;
  const save = () => { LS.set('filter', f); render(); };
  // 狀態、類別、產地、熱度、標籤都可複選：按鈕＋下拉勾選清單，顏色用該選項的顏色
  const multi = (key, name, listKey) => {
    const list = opts(listKey);
    if (f[key].some(v => !list.includes(v))) { f[key] = f[key].filter(v => list.includes(v)); LS.set('filter', f); }   // 選項被改名或刪掉了
    const pill = v => h('span', { class: 'pill c-' + colorOf(listKey, v) }, v);
    const apply = () => { LS.set('filter', f); renderMain(); updateCount(); drawBtn(); };
    const btn = h('button', { type: 'button', class: 'fsel fdd-btn', onclick: e => {
      e.stopPropagation();
      const open = panel.hidden;
      document.querySelectorAll('.fdd-panel').forEach(p => { p.hidden = true; });
      if (!open) return renderFilters();
      panel.hidden = false;
      // 靠近畫面右邊時往左移，才不會超出去
      panel.style.left = '0px';
      const over = panel.getBoundingClientRect().right - (document.documentElement.clientWidth - 8);
      if (over > 0) panel.style.left = -over + 'px';
    } });
    const drawBtn = () => {
      const v = f[key];
      btn.classList.toggle('on', v.length > 0);
      put(btn, v.length ? [v.slice(0, 3).map(pill), v.length > 3 ? h('span', { class: 'muted' }, '+' + (v.length - 3)) : null] : '全部' + name, ' ▾');
    };
    const panel = h('div', { class: 'fdd-panel', hidden: true, onclick: e => e.stopPropagation() },
      key === 'tag' ? h('label', { class: 'fdd-opt fdd-all' }, h('input', { type: 'checkbox', checked: !!f.tagAll, onchange: e => { f.tagAll = e.target.checked; apply(); } }), '要同時符合勾選的' + LIST_NAMES.tags) : null,
      h('div', { class: 'fdd-list' + (list.length > 10 ? ' two' : '') }, list.map(v => h('label', { class: 'fdd-opt' },
        h('input', { type: 'checkbox', checked: f[key].includes(v), onchange: e => { f[key] = e.target.checked ? [...f[key], v] : f[key].filter(x => x !== v); apply(); } }), pill(v)))),
      h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn ghost sm', onclick: () => { f[key] = []; save(); } }, '清除' + name),
        READONLY ? null : h('button', { type: 'button', class: 'btn ghost sm', onclick: () => openOptions(listKey) }, `✎ 編輯${name}`)));
    drawBtn();
    return h('div', { class: 'fdd' }, btn, panel);
  };
  if (!renderFilters.bound) { renderFilters.bound = true; document.addEventListener('click', () => { if (document.querySelector('.fdd-panel:not([hidden])')) renderFilters(); }); }
  const search = h('input', {
    id: 'fSearch', type: 'search', placeholder: '搜尋名稱、簡評、標籤', value: f.q,
    oninput: debounce(e => { f.q = e.target.value; LS.set('filter', f); renderMain(); updateCount(); }, 150),
  });
  const any = f.q || MULTI_FILTERS.some(k => f[k].length) || f.todo;
  const m = me();
  const todoN = m ? store.items.filter(isTodo).length : 0;
  const todo = m ? h('button', {
    class: 'chip todo' + (f.todo ? ' on' : ''), title: GAME ? '玩過但還沒評分' : '已看完或對方已評、但我還沒評分',
    onclick: () => { f.todo = !f.todo; save(); },
  }, `✍ ${pname(m)}待評分 ${todoN}`) : null;
  // 手機上：搜尋 + 「篩選」按鈕常駐，其餘收進 .fmore，點按鈕才展開
  const nActive = MULTI_FILTERS.reduce((n, k) => n + f[k].length, 0) + (f.todo ? 1 : 0);
  const fbox = $('#filters');
  fbox.classList.toggle('open', !!ui.filtersOpen);
  put(fbox,
    search,
    h('button', { class: 'btn ghost sm fbtn' + (nActive ? ' on' : ''), onclick: () => { ui.filtersOpen = !ui.filtersOpen; fbox.classList.toggle('open', ui.filtersOpen); } },
      '篩選', nActive ? ` (${nActive})` : '', ' ▾'),
    h('div', { class: 'fmore' },
      todo,
      MULTI_FILTERS.map(k => { const list = k === 'tag' ? 'tags' : k; return multi(k, LIST_NAMES[list], list); }),
      any ? h('button', { class: 'btn ghost sm', onclick: () => { ui.filter = emptyFilter(); LS.set('filter', ui.filter); render(); } }, '清除篩選') : null,
      steamBtn()),
    h('span', { class: 'count', id: 'fCount' }, `${filtered().length} / ${store.items.length} ${T.unit}`),
  );
}
function updateCount() { const c = $('#fCount'); if (c) c.textContent = `${filtered().length} / ${store.items.length} ${T.unit}`; }

// ---------------- 主畫面 ----------------
function render() {
  if (!store) return;
  setTiers(common().tiers);
  applyTheme();
  const title = common().siteTitle || 'Our Media List';
  $('#brandText').textContent = title;
  const bs = $('#brandStats');
  if (bs) bs.textContent = GAME ? '' : `已看完 ${store.items.filter(i => isDone(i.status)).length} 部 ・ 觀看中 ${store.items.filter(i => i.status === aliasOf('status', DOING)).length} 部`; document.title = GAME ? `遊戲｜${title}` : title;
  const m = me();
  if (READONLY || GAME) $('#btnMe').hidden = true;
  else put($('#btnMe'), m ? [avatar(person(m), 'xs'), person(m).name, blindOn() ? ' 🔒' : ''] : '我是誰？');
  renderNotice();
  renderFilters();
  renderMain();
}

// 網頁上方的提醒條：token 快到期／已過期；還沒填到期日時提示一次
function renderNotice() {
  let el = $('#notice');
  if (!el) { el = h('div', { id: 'notice' }); $('#filters').before(el); }
  const msg = (() => {
    if (READONLY || LOCAL_MODE || !cfg.token) return null;
    if (LS.get('noticeSnooze', '') === todayISO()) return null;
    if (cfg.expires) {
      const days = Math.round((new Date(cfg.expires + 'T00:00:00') - new Date(todayISO() + 'T00:00:00')) / 86400000);
      if (days < 0) return ['err', `🔑 GitHub token 已在 ${cfg.expires} 過期，現在不能存檔。`];
      if (days <= 14) return ['warn', `🔑 GitHub token ${days === 0 ? '今天' : `再 ${days} 天`}到期（${cfg.expires}），到期後就不能存檔，記得先換新的。`];
      return null;
    }
    if (!LS.get('expiryHintDone', false)) return ['info', '🔑 可以在「更新 token」裡填上 GitHub token 的到期日，到期前 14 天會提醒你。'];
    return null;
  })();
  if (!msg) { el.replaceChildren(); el.className = ''; return; }
  const [kind, text] = msg;
  el.className = 'notice ' + kind;
  put(el, h('span', {}, text),
    h('button', { class: 'btn sm primary', onclick: () => openSetup() }, '更新 token'),
    h('button', { class: 'btn sm ghost', onclick: () => { if (kind === 'info') LS.set('expiryHintDone', true); else LS.set('noticeSnooze', todayISO()); renderNotice(); } }, kind === 'info' ? '知道了' : '今天先不提醒'));
}
function boardSeen(board) {
  const b = board.getBoundingClientRect(), out = [];
  for (const c of board.querySelectorAll('.bcard')) {
    const r = c.getBoundingClientRect();
    if (r.top >= b.top && r.top < b.bottom) out.push({ id: c.dataset.id, group: c.closest('.brow').dataset.group, y: r.top - b.top });
  }
  return out;
}
let _prevView = null;
function renderMain() {
  const main = $('#main');
  if (_prevView && _prevView !== ui.view) { const toTop = () => { window.scrollTo(0, 0); main.scrollTop = 0; }; toTop(); requestAnimationFrame(toTop); }   // 切分頁回到頂部
  _prevView = ui.view;
  main.className = 'view-' + ui.view;
  applyCardBg();
  const fn = { table: renderTable, board: renderBoard, gallery: renderGallery, tier: renderTier, timeline: renderTimeline }[ui.view] || renderTable;
  // 看板重畫後（改狀態、在抽屜編輯）停在原本的捲動位置
  const old = main.querySelector('.board');
  const pos = old && ui.view === 'board' ? { by: old.dataset.by, top: old.scrollTop, left: new Map([...old.children].map(r => [r.dataset.group, r.querySelector('.bcards').scrollLeft])), seen: boardSeen(old) } : null;
  const empty = GAME && !READONLY && !store.items.length;
  main.replaceChildren(empty ? h('div', { class: 'empty' }, h('p', {}, '還沒有遊戲。'), h('div', { class: 'row' }, h('button', { class: 'btn primary', onclick: openSteamImport }, '從 Steam 批次匯入'), h('button', { class: 'btn ghost', onclick: openAdd }, '＋ 新增一款'))) : fn());
  const now = pos && main.querySelector('.board');
  if (now && now.dataset.by === pos.by) {
    for (const r of now.children) r.querySelector('.bcards').scrollLeft = pos.left.get(r.dataset.group) || 0;
    now.scrollTop = pos.top;
    // 畫面外的卡片高度是估的，用原本看得到的卡片對齊回去
    const fix = () => {
      const all = new Map([...now.querySelectorAll('.bcard')].map(c => [c.dataset.id, c]));
      const a = pos.seen.find(x => all.get(x.id)?.closest('.brow').dataset.group === x.group);
      if (a) now.scrollTop += all.get(a.id).getBoundingClientRect().top - now.getBoundingClientRect().top - a.y;
    };
    if (pos.top > 0) { fix(); requestAnimationFrame(fix); }
  }
}
function renderEmpty(msg) { $('#main').replaceChildren(h('div', { class: 'empty' }, msg)); }

const fieldsBtn = view => h('button', { class: 'btn ghost sm fields-btn', onclick: () => openFieldPicker(view) }, '⚙ 顯示設定', isCustom(view, DISPLAY_KEYS[view]) ? ' •' : '');

// 日期顯示用斜線：2026/12/23
const slashDate = d => String(d || '').replaceAll('-', '/');

// IMDb 分數徽章（封面右上角）；分數由資料 repo 每日用 IMDb 官方資料集更新
const imdbBadge = it => (!GAME && isNum(it.imdbScore))
  ? h('span', { class: 'imdb-badge', title: `IMDb ${Number(it.imdbScore).toFixed(1)}${isNum(it.imdbVotes) ? `（${Number(it.imdbVotes).toLocaleString()} 票）` : ''}` },
      h('b', {}, 'IMDb'), Number(it.imdbScore).toFixed(1))
  : null;

// 兩人評分徽章（封面左上角）；防偷看時只顯示鎖，不露分數
function scoreBadges(it) {
  if (GAME) return null;
  const rows = people().map(p => {
    const sc = it[p.key + 'Score'];
    if (!isNum(sc)) return null;
    if (isHidden(it, p.key)) return h('span', { class: 'score-badge locked-badge', title: `你還沒評分，先隱藏${p.name}的評分` }, avatar(p, 'xs'), '🔒');
    return h('span', { class: 'score-badge', title: `${p.name} ${sc}` }, avatar(p, 'xs'), scoreView(sc, 28));
  }).filter(Boolean);
  return rows.length ? h('div', { class: 'score-badges' }, rows) : null;
}
// 標題字級依長度縮放：短標題大字、長標題自動縮小不超出卡片
const titleCls = t => 'gtitle' + ((t || '').length > 16 ? ' t-xl' : (t || '').length > 11 ? ' t-lg' : (t || '').length > 7 ? ' t-md' : '');

// 卡片內容：依該檢視設定的欄位組出來
function cardBody(it, keys) {
  const meta = []; const scores = []; const notes = []; let tags = null;
  for (const k of keys) {
    switch (k) {
      case 'status': case 'category': case 'origin': case 'popularity': case 'platform': { const p = optPill(k, it[k]); if (p) meta.push(p); break; }
      case 'ach': { const a = achView(it); if (a) meta.push(a); break; }
      case 'season': case 'premiere': case 'developer': case 'released': if (it[k]) meta.push(h('span', { class: 'meta-t' }, it[k])); break;
      case 'episodes': if (isNum(it.episodes)) meta.push(h('span', { class: 'meta-t' }, it.episodes + ' 集')); break;
      case 'hours': { const v = hoursOf(it); if (v != null) meta.push(h('span', { class: 'meta-t' }, v + ' 小時')); break; }
      case 'startDate': if (startOf(it)) meta.push(h('span', { class: 'meta-t' }, (GAME ? '第一次 ' : '開始 ') + slashDate(startOf(it)))); break;
      case 'endDate': if (endOf(it)) meta.push(h('span', { class: 'meta-t' }, slashDate(endOf(it)))); break;
      case 'tags': if (it.tags && it.tags.length) tags = h('div', { class: 'tags' }, it.tags.map(t => optPill('tags', t))); break;
      case 'xuScore': case 'zhuScore': {
        if (!isNum(it[k])) break;
        const p = person(ownerOf(k));
        if (isHidden(it, p.key)) { scores.push(lockTag(p)); break; }
        scores.push(h('span', { class: 'score' }, avatar(p, 'xs'), scoreView(it[k], 26)));
        break;
      }
      case 'xuNote': case 'zhuNote': {
        const p = person(ownerOf(k));
        const rv = it[p.key + 'Review'];
        if (!it[k] && !rv) break;
        notes.push(isHidden(it, p.key)
          ? h('div', { class: 'quote' }, avatar(p, 'xs'), h('span', { class: 'locked' }, '🔒 簡評先隱藏'))
          : quoteEl(avatar(p, 'xs'), it[k] || '', rv ? reviewMark() : null));
        break;
      }
      case 'notes': if (it.notes) notes.push(quoteEl(h('span', {}, '📝'), it.notes)); break;
    }
  }
  return [meta.length ? h('div', { class: 'meta' }, meta) : null, tags, scores.length ? h('div', { class: 'bscores' }, scores) : null, ...notes];
}

// ----- 表格（虛擬捲動：只畫看得到的列） -----
const ROW_H = 52;
const mq = window.matchMedia('(max-width: 760px)');
const isMobile = () => mq.matches;
mq.addEventListener('change', () => { if (store) renderMain(); });


// 手機版表格：一列一張卡片（封面、名稱、狀態、兩人分數），一樣虛擬捲動
const MROW_H = 84;
function renderMobileList() {
  const rows = sorted(filtered());
  const body = h('div', { class: 'tbody', style: { height: rows.length * MROW_H + 'px' } });
  const wrap = h('div', { class: 'table-wrap mlist' }, body);
  let lastRange = '';
  const draw = () => {
    const start = Math.max(0, Math.floor(wrap.scrollTop / MROW_H) - 6);
    const end = Math.min(rows.length, Math.ceil((wrap.scrollTop + wrap.clientHeight) / MROW_H) + 6);
    const key = start + ':' + end;
    if (key === lastRange) return;
    lastRange = key;
    body.replaceChildren(...rows.slice(start, end).map((it, i) => mobileRow(it, (start + i) * MROW_H)));
  };
  wrap.addEventListener('scroll', () => requestAnimationFrame(draw), { passive: true });
  new ResizeObserver(() => { lastRange = ''; draw(); }).observe(wrap);
  return h('div', { class: 'table-view' }, h('div', { class: 'view-toolbar' }, sortBtn('table'), fieldsBtn('table')), wrap,
    rows.length ? null : h('div', { class: 'empty' }, '沒有符合的' + T.thing));
}
function mobileRow(it, top) {
  const scores = people().map(p => {
    const sc = it[p.key + 'Score'];
    if (!isNum(sc)) return h('span', { class: 'score muted' }, avatar(p, 'xs'), '—');
    if (isHidden(it, p.key)) return lockTag(p);
    return h('span', { class: 'score' }, avatar(p, 'xs'), scoreView(sc, 26));
  });
  return h('div', { class: 'mrow', style: { top: top + 'px', height: MROW_H + 'px' }, onclick: () => openDrawer(it.id) },
    coverEl(it, 'mini'),
    h('div', { class: 'mrow-main' },
      h('div', { class: 'btitle' }, it.title || '（未命名）'),
      h('div', { class: 'meta' }, optPill('status', it.status), optPill(GAME ? 'platform' : 'category', GAME ? it.platform : it.category), it.season ? h('span', { class: 'meta-t' }, it.season) : null, GAME && hoursOf(it) != null ? h('span', { class: 'meta-t' }, hoursOf(it) + ' 小時') : null),
      h('div', { class: 'bscores' }, scores)));
}

function renderTable() {
  if (isMobile()) return renderMobileList();
  const sort = curSort('table');
  const hidden = hiddenCols();
  const colW = { ...(viewOpt('table', 'colW') || {}) };
  const cols = COLUMNS.filter(c => !hidden.includes(c.key));
  const rows = sorted(filtered());
  const wOf = c => colW[c.key] || c.w;
  const tpl = 'var(--tpl)';
  const applyW = () => {
    wrap.style.setProperty('--tpl', cols.map(c => wOf(c) + 'px').join(' '));
    wrap.style.setProperty('--tw', cols.reduce((a, c) => a + wOf(c), 0) + 'px');
  };
  // 拖曳表頭右緣調整欄寬；雙擊恢復預設寬度
  const resizer = c => {
    if (c.key === 'cover') return null;
    const el = h('span', { class: 'col-rs', title: '拖曳調整欄寬（雙擊恢復）' });
    el.addEventListener('click', e => e.stopPropagation());
    el.addEventListener('dblclick', e => { e.stopPropagation(); delete colW[c.key]; applyW(); setViewLocal('table', 'colW', { ...colW }); });
    el.addEventListener('pointerdown', e => {
      e.preventDefault(); e.stopPropagation();
      const x0 = e.clientX, w0 = wOf(c);
      el.setPointerCapture(e.pointerId); el.classList.add('on');
      const move = ev => { colW[c.key] = Math.max(44, Math.min(800, Math.round(w0 + ev.clientX - x0))); applyW(); };
      const up = () => {
        el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.classList.remove('on');
        setViewLocal('table', 'colW', { ...colW });
        const fb = document.querySelector('.view-table .fields-btn'); if (fb) fb.replaceWith(fieldsBtn('table'));
      };
      el.addEventListener('pointermove', move); el.addEventListener('pointerup', up);
    });
    return el;
  };
  const head = h('div', { class: 'trow thead', style: { gridTemplateColumns: tpl, width: 'var(--tw)' } },
    cols.map(c => h('div', {
      class: 'th' + (c.num ? ' num' : '') + (sort.some(r => r.key === c.key) ? ' sorted' : ''),
      onclick: c.sort === null ? null : () => {
        // 點表頭：已是第一條件就反向；否則設成第一條件，原本的條件往後排（最多 5 個）
        setSort(sort[0].key === c.key ? [{ ...sort[0], dir: -sort[0].dir }, ...sort.slice(1)]
          : [{ key: c.key, dir: c.num ? -1 : 1 }, ...sort.filter(r => r.key !== c.key)].slice(0, 5), 'table');
      },
    }, h('span', { class: 'th-t' }, labelOf(c), (() => { const i = sort.findIndex(r => r.key === c.key); return i < 0 ? '' : (sort[i].dir > 0 ? ' ▲' : ' ▼') + (sort.length > 1 ? i + 1 : ''); })()), resizer(c))));
  const body = h('div', { class: 'tbody', style: { height: rows.length * ROW_H + 'px', width: 'var(--tw)' } });
  const wrap = h('div', { class: 'table-wrap' }, head, body);
  applyW();
  const toolbar = h('div', { class: 'view-toolbar' }, sortBtn('table'), fieldsBtn('table'), h('span', { class: 'hint' }, READONLY ? '點列看詳細；點欄名排序；拖曳欄名右緣調寬' : '點列開啟編輯；點欄名排序；拖曳欄名右緣調寬'));
  let lastRange = '';
  const draw = () => {
    const top = wrap.scrollTop - ROW_H;
    const start = Math.max(0, Math.floor(top / ROW_H) - 8);
    const end = Math.min(rows.length, Math.ceil((top + wrap.clientHeight) / ROW_H) + 8);
    const key = start + ':' + end;
    if (key === lastRange) return;
    lastRange = key;
    body.replaceChildren(...rows.slice(start, end).map((it, i) => tableRow(it, cols, tpl, (start + i) * ROW_H)));
  };
  wrap.addEventListener('scroll', () => requestAnimationFrame(draw), { passive: true });
  new ResizeObserver(() => { lastRange = ''; draw(); }).observe(wrap);
  return h('div', { class: 'table-view' }, toolbar, wrap, rows.length ? null : h('div', { class: 'empty' }, '沒有符合的' + T.thing));
}

function tableRow(it, cols, tpl, top) {
  const cell = c => {
    switch (c.key) {
      case 'cover': return coverEl(it, 'thumb');
      case 'title': return h('span', { class: 'title-cell' }, it.title || '（未命名）');
      case 'status': if (READONLY) return optPill('status', it.status) || '';
        return h('select', {
        class: 'status-sel c-' + (it.status ? colorOf('status', it.status) : 'default'), value: it.status || '',
        onclick: e => e.stopPropagation(),
        onchange: e => { e.stopPropagation(); applyStatus(it, e.target.value); },
      }, h('option', { value: '' }, '—'), opts('status').map(s => h('option', { value: s }, s)), it.status && !opts('status').includes(it.status) ? h('option', { value: it.status }, it.status) : null);
      case 'category': case 'origin': case 'popularity': case 'platform': return optPill(c.key, it[c.key]) || '';
      case 'ach': return achView(it) || (steamOf(it).noAch ? h('span', { class: 'muted small' }, '沒有成就') : '');
      case 'startDate': return slashDate(startOf(it));
      case 'endDate': return slashDate(endOf(it));
      case 'tags': return h('span', { class: 'tags' }, (it.tags || []).map(t => optPill('tags', t)));
      case 'hours': { const v = hoursOf(it); return v == null ? '' : v + ' h'; }
      case 'imdbScore': return isNum(it.imdbScore)
        ? h('span', { class: 'imdb-cell', title: isNum(it.imdbVotes) ? `${Number(it.imdbVotes).toLocaleString()} 票` : '' }, h('b', {}, 'IMDb'), Number(it.imdbScore).toFixed(1)) : '';
      case 'xuScore': case 'zhuScore': case 'xuTier': case 'zhuTier': {
        const pk = ownerOf(c.key); const sc = it[pk + 'Score'];
        if (!isNum(sc)) return '';
        if (isHidden(it, pk)) return h('span', { class: 'locked' }, '🔒');
        return c.key.endsWith('Tier') ? tierBadge(sc) : scoreView(sc, 30);
      }
      case 'xuNote': case 'zhuNote': {
        const pk = ownerOf(c.key), rv = it[pk + 'Review'];
        if (!it[c.key] && !rv) return '';
        if (isHidden(it, pk)) return h('span', { class: 'locked' }, '🔒 先隱藏');
        return rv ? h('span', {}, it[c.key] || '', reviewMark()) : it[c.key];
      }
      default: return it[c.key] ?? '';
    }
  };
  const noteCls = ['xuNote', 'zhuNote', 'notes'];
  return h('div', {
    class: 'trow', style: { gridTemplateColumns: tpl, top: top + 'px' },
    onclick: () => openDrawer(it.id),
  }, cols.map(c => h('div', { class: 'td' + (c.num ? ' num' : '') + (noteCls.includes(c.key) ? ' note' : ''), title: noteCls.includes(c.key) && !(c.key !== 'notes' && isHidden(it, ownerOf(c.key))) ? (it[c.key] || '') : null }, cell(c))));
}

// 欄位設定：表格存「隱藏哪些欄」，卡片檢視存「顯示哪些欄位」
function openFieldPicker(view) {
  const k = DISPLAY_KEYS[view];
  const WHAT = { table: '顯示哪些欄位、欄寬', gallery: '顯示哪些欄位、版面、卡片寬度', board: '顯示哪些欄位', timeline: '顯示哪些欄位' };
  const body = h('div', {});
  const draw = () => {
    let picker;
    if (view === 'table') {
      const hidden = hiddenCols();
      picker = h('div', { class: 'col-picker' }, COLUMNS.filter(c => c.key !== 'title').map(c => h('label', {},
        h('input', {
          type: 'checkbox', checked: !hidden.includes(c.key),
          onchange: e => { const cur = hiddenCols(); setViewLocal('table', 'hidden', e.target.checked ? cur.filter(x => x !== c.key) : [...cur, c.key]); renderMain(); draw(); },
        }), ' ', labelOf(c))));
    } else {
      const cur = new Set(cardFields(view));
      picker = h('div', { class: 'col-picker' }, CARD_FIELDS.map(f => h('label', {},
        h('input', {
          type: 'checkbox', checked: cur.has(f.key),
          onchange: e => {
            e.target.checked ? cur.add(f.key) : cur.delete(f.key);
            setViewLocal(view, 'fields', CARD_FIELDS.map(x => x.key).filter(x => cur.has(x)));
            renderMain(); draw();
          },
        }), ' ', labelOf(f))));
    }
    const extra = view === 'table'
      ? (Object.keys(viewOpt('table', 'colW') || {}).length ? h('div', { class: 'row' }, h('span', { class: 'muted' }, '欄寬：拖曳表格欄名右緣調整。'),
          h('button', { class: 'btn ghost sm', onclick: () => { setViewLocal('table', 'colW', {}); renderMain(); draw(); } }, '欄寬全部恢復預設')) : h('p', { class: 'muted' }, '欄寬：拖曳表格欄名右緣調整，雙擊恢復。'))
      : view === 'gallery' ? galleryControls(() => { renderMain(); draw(); }) : null;
    put(body, h('h4', { class: 'mh' }, '顯示欄位'), picker, extra ? [h('h4', { class: 'mh' }, view === 'table' ? '欄寬' : '版面'), extra] : null, sharedFooter(view, k, draw, WHAT[view]));
  };
  draw();
  openModal(`${VIEW_NAMES[view]}：顯示設定`, body);
}

// ----- 卡片背景（看板、封面牆、回憶錄共用） -----
const CARD_BG_MODES = [['tint', '封面主色'], ['cover', '封面圖'], ['tier', 'Tier 顏色'], ['none', '純色']];
const CARD_BG_SLIDERS = [['sat', '鮮豔度', 0, 200, '%'], ['bri', '明度', 10, 160, '%'], ['tr', '透明度', 0, 100, '%'], ['blur', '模糊', 0, 20, 'px']];
function cardBg() {
  const v = viewOpt('card', 'bg') || {}, base = BUILTIN_VIEW.card.bg;
  const out = { mode: CARD_BG_MODES.some(([m]) => m === v.mode) ? v.mode : base.mode };
  for (const m of ['tint', 'cover', 'tier']) out[m] = { ...base[m], ...(v[m] || {}) };
  return out;
}
function applyCardBg() {
  const bg = cardBg(), o = bg[bg.mode] || { sat: 100, bri: 100, tr: 100 };
  const root = document.documentElement;
  root.dataset.cardbg = bg.mode;
  root.style.setProperty('--cb-op', String(1 - o.tr / 100));
  root.style.setProperty('--cb-filter', `saturate(${o.sat}%) brightness(${o.bri}%)` + (o.blur ? ` blur(${o.blur}px)` : ''));
}
// 作品的 Tier：看得到的評分取平均（防偷看時不算對方的，免得從顏色猜到）
// 平均先四捨五入到小數一位再分級，顯示的分數和 Tier 才會一致
const avgScore = v => v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length * 10) / 10 : null;
function cardTier(it) {
  return tierOf(avgScore(PERSON_KEYS.filter(k => isNum(it[k + 'Score']) && !isHidden(it, k)).map(k => it[k + 'Score'])));
}
function cardProps(it, cls, extra) {
  const t = cardTier(it);
  return { class: `${cls} cbg` + (t ? ' tiered' : ''), style: t ? { '--tier': t.color } : null, onclick: () => openDrawer(it.id), ...extra };
}
const cardBgBtn = () => h('button', { class: 'btn ghost sm', onclick: openCardBg }, '🎨 卡片背景', isCustom('card', 'bg') ? ' •' : '');
function openCardBg() {
  const body = h('div', {});
  // 範例挑有封面又有評分的，不同 Tier 各一部
  const seen = new Set(), samples = [];
  for (const it of filtered().concat(store.items)) {
    const t = it.cover && cardTier(it);
    if (t && !seen.has(t.label)) { seen.add(t.label); samples.push(it); }
    if (samples.length === 3) break;
  }
  const change = patch => { setViewLocal('card', 'bg', { ...cardBg(), ...patch }); applyCardBg(); };
  const draw = () => {
    const bg = cardBg(), m = bg.mode;
    const slider = ([k, name, min, max, unit]) => {
      if (bg[m][k] === undefined) return null;
      const out = h('span', { class: 'gw-out' }, bg[m][k] + unit);
      return h('label', { class: 'cb-row' }, h('span', {}, name), h('input', {
        type: 'range', min, max, step: 1, value: bg[m][k], class: 'gw-range',
        oninput: e => { out.textContent = e.target.value + unit; change({ [m]: { ...cardBg()[m], [k]: Number(e.target.value) } }); },
        onchange: draw,
      }), out);
    };
    const HINT = { tint: '從封面取主色做成漸層。', cover: '直接用封面當背景，預設調暗讓字看得清楚。', tier: '用評分的 Tier 顏色；兩人都有評分時取平均，還沒評分的維持純色。', none: '不加背景。' };
    put(body,
      h('div', { class: 'row' }, CARD_BG_MODES.map(([k, l]) => h('button', { type: 'button', class: 'btn sm ' + (m === k ? 'primary' : 'ghost'), onclick: () => { change({ mode: k }); draw(); } }, l))),
      h('p', { class: 'muted' }, HINT[m]),
      m === 'none' ? null : h('div', { class: 'cb-sliders' }, CARD_BG_SLIDERS.map(slider),
        h('button', { type: 'button', class: 'btn ghost sm', onclick: () => { change({ [m]: { ...BUILTIN_VIEW.card.bg[m] } }); draw(); } }, '這個模式恢復建議值')),
      sampleBox,
      h('div', {}, sharedFooter('card', 'bg', draw, GAME ? '卡片背景的模式與各模式的數值，看板、封面牆、回憶錄都會套用' : '卡片背景的模式與各模式的數值，首頁、想看清單、回憶錄都會套用')));
  };
  const sampleBox = h('div', { class: 'cb-samples' }, samples.map(it => h('div', cardProps(it, 'bcard', { onclick: null }),
    coverEl(it, 'mini'), h('div', { class: 'bmeta' }, h('div', { class: 'btitle' }, it.title), cardBody(it, cardFields('board'))))));
  draw();
  openModal('卡片背景', body);
}

// 卡片大小滑桿（各分頁共用）：拖曳即時改 CSS 變數，放開存裝置偏好
function sizeControl(view, mn, mx, def, varName, selector) {
  const w = Math.max(mn, Math.min(mx, Number(LS.get('cardW.' + view)) || def));
  const out = h('span', { class: 'muted gw-out' }, w + 'px');
  const range = h('input', { type: 'range', min: mn, max: mx, step: 10, value: w, class: 'gw-range', title: '卡片大小',
    oninput: e => { document.querySelectorAll(selector).forEach(g => g.style.setProperty(varName, e.target.value + 'px')); out.textContent = e.target.value + 'px'; },
    onchange: e => LS.set('cardW.' + view, Number(e.target.value)) });
  return h('span', { class: 'gw' }, h('span', { class: 'muted' }, '卡片大小'), range, out);
}
const cardW = (view, def) => Number(LS.get('cardW.' + view)) || def;

// ----- 看板（拖曳換狀態） -----
const boardClosed = new Set(LS.get('boardClosed', []));   // 收合成一列的分組；預設全部展開
function renderBoard() {
  const group = ui.boardGroup;
  const STATUS_ORDER = ['觀看中', '超想看', '想看', '想推坑', '考慮看', '棄坑中', '已看完'];
  const savedOrder = LS.get('boardOrder', null);
  const groups = group === 'status'
    ? [...(Array.isArray(savedOrder) && savedOrder.length ? savedOrder : STATUS_ORDER), ...opts(group)].filter((g, i, a) => opts(group).includes(g) && a.indexOf(g) === i)
    : opts(group);
  const list = sorted(filtered(), curSort('board'));
  const keys = cardFields('board');
  const dropTo = (el, g) => {
    el.addEventListener('dragover', e => { e.preventDefault(); el.classList.add('over'); });
    el.addEventListener('dragleave', () => el.classList.remove('over'));
    el.addEventListener('drop', e => {
      e.preventDefault(); el.classList.remove('over');
      if (READONLY) return;
      const it = store.items.find(x => x.id === e.dataTransfer.getData('text/plain'));
      if (!it || (it[group] || '') === g) return;
      if (group === 'status') applyStatus(it, g);
      else { store.upsert({ ...it, [group]: g }); renderMain(); }
    });
    return el;
  };
  // 每個分組一橫列，沒有作品的不顯示；拖曳時空的分組會出現在下方，才拖得過去
  const label = g => g ? optPill(group, g) : h('b', { class: 'muted' }, '未分類');
  const empties = [];
  const extra = [...new Set(list.map(it => it[group]).filter(v => v && !groups.includes(v)))];
  const rows = [...groups, ...extra, ''].map(g => {
    const items = list.filter(it => (it[group] || '') === g);
    if (!items.length) { if (g) empties.push(g); return null; }
    const key = group + ':' + g;
    const row = h('div', { class: 'brow' + (g ? ' c-' + colorOf(group, g) : '') + (boardClosed.has(key) ? '' : ' open'), dataset: { group: g } });
    const more = h('button', { type: 'button', class: 'btn ghost sm bexp', onclick: () => {
      const open = row.classList.toggle('open');
      open ? boardClosed.delete(key) : boardClosed.add(key);
      LS.set('boardClosed', [...boardClosed]);
      more.textContent = open ? '收合' : '全部展開';
    } }, boardClosed.has(key) ? '全部展開' : '收合');
    const cards = h('div', { class: 'bcards' }, items.map(it => boardCard(it, keys, group)));
    row.append(h('div', { class: 'bhead' }, label(g), h('span', { class: 'bcount' }, items.length), more), cards);
    // 一列放得下就不需要展開／收合
    new ResizeObserver(() => {
      more.hidden = row.classList.contains('open') ? cards.lastElementChild.offsetTop === cards.firstElementChild.offsetTop : cards.scrollWidth <= cards.clientWidth + 1;
    }).observe(cards);
    return dropTo(row, g);
  });
  const dropBar = empties.length && !READONLY ? h('div', { class: 'bdrop' }, h('span', { class: 'muted' }, '拖到這裡改成'),
    empties.map(g => dropTo(h('div', { class: 'bdrop-to c-' + colorOf(group, g) }, label(g)), g))) : null;
  const toolbar = h('div', { class: 'view-toolbar' },
    h('span', {}, '分組：'),
    SELECT_KEYS.map(k => h('button', {
      class: 'btn sm ' + (group === k ? 'primary' : 'ghost'),
      onclick: () => { ui.boardGroup = k; LS.set('boardGroup', k); renderMain(); },
    }, LIST_NAMES[k])),
    h('span', { class: 'sep' }), sortBtn('board'), fieldsBtn('board'), cardBgBtn(), sizeControl('board', 140, 320, 220, '--bw', '.board'),
    READONLY ? null : h('span', { class: 'hint' }, isMobile() ? '用卡片下方的選單換分組' : '拖曳卡片可直接改分組'));
  return h('div', { class: 'board-view' }, toolbar, list.length ? h('div', { class: 'board', dataset: { by: group }, style: { '--bw': cardW('board', 220) + 'px' } }, rows) : h('div', { class: 'empty' }, '沒有符合的' + T.thing), dropBar);
}

function boardCard(it, keys, group) {
  // 手機不能拖曳：卡片上放一個下拉選單直接換欄
  const move = h('select', {
    class: 'bmove', value: it[group] || '', title: '移到…',
    onclick: e => e.stopPropagation(),
    onchange: e => { e.stopPropagation(); const v = e.target.value; if (group === 'status') applyStatus(it, v); else { store.upsert({ ...it, [group]: v }); renderMain(); } },
  }, h('option', { value: '' }, '未分類'), opts(group).map(g => h('option', { value: g }, g)));
  const el = h('div', cardProps(it, 'bcard', { draggable: READONLY ? null : 'true', dataset: { id: it.id } }),
    h('div', { class: 'poster-wrap' }, coverEl(it, 'poster'), scoreBadges(it), imdbBadge(it)),
    h('div', { class: 'bmeta' }, h('div', { class: titleCls(it.title), title: it.title }, it.title),
      cardBody(it, GAME ? keys : keys.filter(k => k !== 'xuScore' && k !== 'zhuScore')), READONLY ? null : move));
  el.addEventListener('dragstart', e => { e.dataTransfer.setData('text/plain', it.id); el.classList.add('dragging'); setTimeout(() => el.closest('.board-view')?.classList.add('is-dragging'), 0); });
  el.addEventListener('dragend', () => { el.classList.remove('dragging'); el.closest('.board-view')?.classList.remove('is-dragging'); });
  return el;
}

// ----- 封面牆 -----
// 封面牆的版面（直式／橫式）與卡片寬度；拖曳時直接改 CSS 變數，不重畫
const GW = { v: [120, 360], h: [260, 560] };
function galleryControls(after) {
  const layout = viewOpt('gallery', 'layout') === 'h' ? 'h' : 'v';
  const [mn, mx] = GW[layout];
  const w = Math.max(mn, Math.min(mx, Number(viewOpt('gallery', 'cardW')) || 160));
  const out = h('span', { class: 'muted gw-out' }, w + 'px');
  const range = h('input', {
    type: 'range', min: mn, max: mx, step: 10, value: w, class: 'gw-range', title: '卡片寬度',
    oninput: e => { document.querySelectorAll('.gallery').forEach(g => g.style.setProperty('--cw', e.target.value + 'px')); out.textContent = e.target.value + 'px'; },
    onchange: e => { setViewLocal('gallery', 'cardW', Number(e.target.value)); after && after(); },
  });
  const seg = (v, label) => h('button', {
    class: 'btn sm ' + (layout === v ? 'primary' : 'ghost'),
    onclick: () => { if (layout === v) return; setViewLocal('gallery', 'layout', v); setViewLocal('gallery', 'cardW', v === 'h' ? 340 : 160); renderMain(); after && after(); },
  }, label);
  return h('span', { class: 'gw' }, seg('v', '▯ 直式'), seg('h', '▭ 橫式'), h('span', { class: 'muted' }, '寬度'), range, out);
}

function renderGallery() {
  const list = sorted(filtered(), curSort('gallery'));
  const keys = cardFields('gallery');
  const layout = viewOpt('gallery', 'layout') === 'h' ? 'h' : 'v';
  const cw = Math.max(GW[layout][0], Math.min(GW[layout][1], Number(viewOpt('gallery', 'cardW')) || 160));
  const grid = h('div', { class: 'gallery ' + layout, style: { '--cw': cw + 'px' } }, list.map(it => h('div', cardProps(it, 'gcard'),
    h('div', { class: 'poster-wrap' }, coverEl(it, 'poster'), scoreBadges(it), imdbBadge(it)),
    h('div', { class: 'gmeta' }, h('div', { class: titleCls(it.title), title: it.title }, it.title),
      cardBody(it, GAME ? keys : keys.filter(k => k !== 'xuScore' && k !== 'zhuScore'))))));
  return h('div', { class: 'gallery-view' }, h('div', { class: 'view-toolbar' }, sortBtn('gallery'), fieldsBtn('gallery'), cardBgBtn(), h('span', { class: 'sep' }), galleryControls(() => {})), grid, list.length ? null : h('div', { class: 'empty' }, '沒有符合的' + T.thing));
}


// ----- Tier List -----
function renderTier() {
  const p = GAME ? 'xu' : ui.tierPerson;
  const isAvg = p === 'avg';   // 兩人平均：兩人都評過才算
  const scores = it => PERSON_KEYS.filter(k => isNum(it[k + 'Score']));
  const val = it => isAvg ? (scores(it).length === PERSON_KEYS.length ? avgScore(PERSON_KEYS.map(k => it[k + 'Score'])) : null) : it[p + 'Score'];
  const concealed = it => isAvg ? scores(it).some(k => isHidden(it, k)) : isHidden(it, p);
  const scope = GAME ? 'all' : ui.tierScope;
  const tiers = getTiers();
  const list = filtered().filter(it => scope === 'all' ? true : scope === 'movie' ? isMovieCat(it.category) : !isMovieCat(it.category));
  const rated = list.filter(it => isNum(val(it)) && !concealed(it)).sort((a, b) => val(b) - val(a));
  const hiddenCount = list.filter(it => (isAvg ? scores(it).length > 0 : isNum(val(it))) && concealed(it)).length;
  const unrated = isAvg ? list.filter(it => scores(it).length === 1 && !concealed(it)) : list.filter(it => !isNum(val(it)) && canRate(it.status));
  const rule = tiers.map((t, i) => i === tiers.length - 1 ? `其餘 ${t.label}` : `≥${t.min} ${t.label}`).join('、');
  const toolbar = h('div', { class: 'view-toolbar' },
    GAME ? null : [people().map(pp => h('button', { class: 'btn sm person-btn ' + (p === pp.key ? 'primary' : 'ghost'), onclick: () => { ui.tierPerson = pp.key; LS.set('tierPerson', pp.key); renderMain(); } }, avatar(pp, 'xs'), pp.name + '的')),
    h('button', { class: 'btn sm person-btn ' + (isAvg ? 'primary' : 'ghost'), onclick: () => { ui.tierPerson = 'avg'; LS.set('tierPerson', 'avg'); renderMain(); } }, people().map(pp => avatar(pp, 'xs')), '兩人平均'),
    h('span', { class: 'sep' }),
    [['all', '全部'], ['series', '影集・動畫'], ['movie', '電影']].map(([k, l]) => h('button', { class: 'btn sm ' + (scope === k ? 'primary' : 'ghost'), onclick: () => { ui.tierScope = k; LS.set('tierScope', k); renderMain(); } }, l))],
    sizeControl('tier', 110, 230, 170, '--tw', '.tier-view'), h('span', { class: 'hint' }, `分級：${rule}`));
  const rows = tiers.map(t => {
    const items = rated.filter(it => tierOf(val(it)) === t);
    return h('div', { class: 'tier-row' },
      h('div', { class: 'tier-label', style: { background: t.color } }, h('b', {}, t.label), t.desc ? h('small', {}, t.desc) : null),
      h('div', { class: 'tier-items' }, items.length ? items.map(it => h('div', { class: 'tier-item', title: isAvg ? `${it.title}（平均 ${val(it)}：${people().map(pp => pp.name + ' ' + it[pp.key + 'Score']).join('、')}）` : `${it.title}（${val(it)}）`, onclick: () => openDrawer(it.id) },
        h('div', { class: 'poster-wrap' }, coverEl(it, 'poster'),
          h('span', { class: 'tier-score' }, scoreView(val(it), 30)), imdbBadge(it)),
        h('div', { class: 'tier-name', title: it.title }, it.title))) : h('span', { class: 'muted' }, '—')));
  });
  const hiddenNote = hiddenCount ? h('div', { class: 'note-box lock-note' },
    `🔒 還有 ${hiddenCount} 部${isAvg ? '對方' : pname(p)}評過、但你（${pname(me())}）還沒評分的作品，先不顯示。`,
    h('button', { class: 'btn ghost sm', onclick: () => { ui.filter.todo = true; LS.set('filter', ui.filter); render(); } }, '去補評分')) : null;
  return h('div', { class: 'tier-view', style: { '--tw': cardW('tier', 170) + 'px' } }, toolbar, hiddenNote, h('div', { class: 'tiers' }, rows),
    unrated.length ? h('div', { class: 'unrated' }, h('b', {}, isAvg ? `只有一人評分，還不能算平均（${unrated.length}）：` : `${GAME ? '玩過但' : `已${T.done}但${pname(p)}`}還沒評分（${unrated.length}）：`),
      unrated.map(it => h('button', { class: 'chip', onclick: () => openDrawer(it.id) }, it.title, isAvg ? h('span', { class: 'muted' }, ` 缺${pname(PERSON_KEYS.find(k => !isNum(it[k + 'Score'])))}`) : null))) : null);
}

// ----- 回憶錄（時間軸） -----
function renderTimeline() {
  const list = filtered().filter(endOf).sort((a, b) => endOf(b).localeCompare(endOf(a)));
  const keys = cardFields('timeline');
  const byYear = new Map();
  for (const it of list) {
    const y = endOf(it).slice(0, 4);
    if (!byYear.has(y)) byYear.set(y, []);
    byYear.get(y).push(it);
  }
  const avg = (arr, k) => { const v = arr.filter(x => !isHidden(x, ownerOf(k))).map(x => x[k]).filter(isNum); return v.length ? (v.reduce((a, b) => a + b, 0) / v.length).toFixed(1) : '—'; };
  const years = [...byYear].map(([y, items]) => {
    const hrs = items.reduce((a, it) => a + (hoursOf(it) || 0), 0);
    const months = new Map();
    for (const it of items) { const m = endOf(it).slice(0, 7); if (!months.has(m)) months.set(m, []); months.get(m).push(it); }
    return h('section', { class: 'year' },
      h('div', { class: 'year-head' }, h('h2', {}, y),
        h('div', { class: 'stats' },
          h('span', {}, h('b', {}, items.length), ' ' + T.unit),
          h('span', {}, h('b', {}, Math.round(hrs)), ' 小時'),
          people().map(pp => h('span', { class: 'stat-p' }, avatar(pp, 'xs'), (GAME ? '' : pp.name) + '平均 ', h('b', {}, avg(items, pp.key + 'Score')))))),
      [...months].map(([m, its]) => h('div', { class: 'month' },
        h('div', { class: 'month-label' }, h('b', {}, ymLabel(m + '-01')),
          h('div', { class: 'mstats' },
            h('span', {}, its.length + ' ' + T.unit),
            (() => { const hm = its.reduce((a, it) => a + (hoursOf(it) || 0), 0); return hm ? h('span', {}, Math.round(hm) + ' 小時') : null; })(),
            people().map(pp => { const v = avg(its, pp.key + 'Score'); return v === '—' ? null : h('span', { class: 'mstat-p' }, avatar(pp, 'xs'), v); }))),
        h('div', { class: 'month-items' }, its.map(it => h('div', cardProps(it, 'mem'),
          coverEl(it, 'poster'),
          h('div', { class: 'mem-meta' },
            h('div', { class: 'mem-head' },
              h('div', { class: 'mem-title', title: it.title }, it.title),
              GAME ? null : h('div', { class: 'mem-scores' }, scoreBadges(it), imdbBadge(it))),
            h('div', { class: 'gsub' }, endOf(it).slice(5).replace('-', '/'), !startOf(it) || startOf(it) === endOf(it) ? '' : GAME ? `（第一次 ${startOf(it).replaceAll('-', '/')}）` : `（${it.startDate.slice(5).replace('-', '/')} 開始）`),
            cardBody(it, GAME ? keys : keys.filter(k => k !== 'xuScore' && k !== 'zhuScore')))))))));
  });
  return h('div', { class: 'timeline-view', style: { '--mw': cardW('timeline', 440) + 'px' } }, h('div', { class: 'view-toolbar flush' }, fieldsBtn('timeline'), cardBgBtn(), sizeControl('timeline', 360, 640, 440, '--mw', '.timeline-view')), years.length ? years : h('div', { class: 'empty' }, GAME ? '還沒有「最近一次遊玩」的日期。Steam 遊戲可以在 ⚙ 設定打開「遊玩日期」自動抓。' : `還沒有填「${T.end}」的${T.thing}`));
}

// ---------------- 新增 / 狀態變更 ----------------
function applyStatus(it, status) {
  if (READONLY) return;
  const next = { ...it, status };
  if (!GAME && isDone(status) && !next.endDate) next.endDate = todayISO();
  if (status === aliasOf('status', DOING) && !startOf(next) && !(GAME && next.steam)) next.startDate = todayISO();
  putItem(next);
  if (!isDraft(it.id)) renderMain();
  if (ui.editingId === it.id) refreshDrawer();
}

// 新增視窗：先放在 ui.draft，按「儲存」才寫進清單。編輯面板的欄位都透過 getItem／putItem 讀寫，兩邊共用
const isDraft = id => !!ui.draft && ui.draft.id === id;
const getItem = id => isDraft(id) ? ui.draft : store.items.find(x => x.id === id);
const putItem = it => { if (isDraft(it.id)) ui.draft = it; else store.upsert(it); };
const draftDirty = () => !!ui.draft && JSON.stringify(ui.draft) !== ui.draftBase;
function dropDraft() {
  if (ui.draftCover) URL.revokeObjectURL(ui.draftCover.url);
  Object.assign(ui, { draft: null, draftBase: '', draftCover: null, draftFilled: {}, draftSaving: false });
}
function openAdd() {
  if (READONLY) return;
  if (!store) return openSetup();
  const st = opts('status');
  dropDraft();
  ui.draft = { id: uid(), title: '', status: st.includes(aliasOf('status', WISH)) ? aliasOf('status', WISH) : st[0], tags: [] };
  ui.draftBase = JSON.stringify(ui.draft);
  openDrawer(ui.draft.id);
  $('#draftTitle').focus();
}
async function saveDraft() {
  const id = ui.draft && ui.draft.id;
  const title = id && ui.draft.title.trim();
  if (!title || ui.draftSaving) return;
  if (store.items.some(x => x.title === title) && !confirm(`「${title}」已經在清單裡，還要再新增一筆嗎？`)) return;
  let cover = ui.draft.cover;
  if (ui.draftCover && cover === ui.draftCover.url) {
    ui.draftSaving = true; refreshDrawer();
    try {
      cover = coverPath(id);
      await store.putFile(cover, new Uint8Array(await ui.draftCover.blob.arrayBuffer()), `封面：${title}`);
    } catch (e) {
      if (isDraft(id)) { ui.draftSaving = false; refreshDrawer(); }
      return toast('封面上傳失敗，還沒儲存：' + e.message);
    }
    if (!isDraft(id)) return;   // 上傳途中放棄了
  }
  const item = { ...ui.draft, title: ui.draft.title.trim() || title, createdAt: new Date().toISOString() };
  if (cover) item.cover = cover;
  closeDrawer({ force: true });
  store.upsert(item);
  render();
  toast(`已新增「${item.title}」`);
  localizeCover(id);
  if (GAME && item.steamFill) requestSteam();
}

// ---------------- 編輯面板 ----------------
function openDrawer(id) {
  ui.editingId = id;
  // 新增是置中的視窗、編輯是右側抽屜；切換樣式時不要播動畫
  const dr = $('#drawer');
  dr.style.transition = 'none';
  dr.classList.toggle('is-draft', isDraft(id));
  void dr.offsetWidth;
  dr.style.transition = '';
  refreshDrawer();
  $('#drawer').classList.add('open');
  $('#drawer').setAttribute('aria-hidden', 'false');
  $('#backdrop').classList.add('show');
  syncBack();
}
function closeDrawer(o) {
  // 用返回鍵關閉時，文字框可能還沒失去焦點；先讓它觸發 change 存檔，才不會漏掉正在打的字
  const d = $('#drawer'), act = document.activeElement;
  if (ui.editingId && d.contains(act) && getItem(ui.editingId)) act.blur();
  if (ui.draft && !(o && o.force === true) && draftDirty() && !confirm(`這${T.unit}${T.thing}還沒儲存，確定要放棄嗎？`)) { syncBack(); return false; }
  if (ui.draft) dropDraft();
  ui.editingId = null;
  syncBack();
  destroyPlayer();
  $('#drawer').classList.remove('open');
  $('#drawer').setAttribute('aria-hidden', 'true');
  $('#backdrop').classList.remove('show');
}

// 滑鼠按下時輸入框會先失去焦點並觸發重畫，按鈕被換掉就點不到；等放開後再重畫
let mouseHeld = false, redrawTimer = 0;
document.addEventListener('mousedown', e => { mouseHeld = !(e.target.closest && e.target.closest('select')); }, true);
document.addEventListener('mouseup', () => { mouseHeld = false; if (redrawTimer) redrawLater(0); }, true);
function redrawLater(ms) { clearTimeout(redrawTimer); redrawTimer = setTimeout(() => { redrawTimer = 0; mouseHeld = false; if (ui.editingId) refreshDrawer(); }, ms); }


// 抽屜樣式：orig 原本、a 經典海報欄、b 沉浸式橫幅；手動切換，記在這台裝置
const drawerStyle = () => ['orig', 'a', 'b', 'c'].includes(LS.get('drawerStyle', 'a')) ? LS.get('drawerStyle', 'a') : 'a';
function styleSwitch() {
  const cur = drawerStyle();
  return h('div', { class: 'style-switch', title: '抽屜樣式' },
    [['a', 'A'], ['b', 'B'], ['c', 'C'], ['orig', 'D']].map(([k, l]) => h('button', {
      type: 'button', class: cur === k ? 'on' : '',
      onclick: () => { LS.set('drawerStyle', k); refreshDrawer(); },
    }, l)));
}
const drawerHero = it => h('div', { class: 'drawer-hero' }, coverEl(it, 'hero-cover'),
  h('div', { class: 'hero-shade' }),
  h('div', { class: 'hero-text' }, h('div', { class: 'hero-title' }, it.title || '（未命名）'),
    h('div', { class: 'hero-meta' }, imdbBadge(it), it.status ? h('span', { class: 'poster-status hero-status' }, it.status) : null,
      [it.category, it.origin].filter(Boolean).join(' ・ '))));

function refreshDrawer() {
  if (mouseHeld) return redrawLater(600);
  const it = getItem(ui.editingId);
  const d = $('#drawer');
  if (!it) { closeDrawer(); return; }
  if (READONLY) return viewDrawer(it, d);
  const draft = isDraft(it.id);
  const set = (k, v) => {
    const cur = getItem(it.id);
    const next = { ...cur };
    if (v === '' || v == null || (typeof v === 'number' && Number.isNaN(v))) delete next[k]; else next[k] = v;
    putItem(next);
    if (!draft) renderMain();
  };
  const field = (label, input, extra) => h('label', { class: 'field' }, h('span', { class: 'flabel' }, label), input, extra || null);
  const text = (k, ph) => h('input', { type: 'text', value: it[k] || '', placeholder: ph || '', onchange: e => set(k, e.target.value.trim()) });
  const num = (k, attrs = {}) => h('input', { type: 'number', inputmode: 'decimal', value: it[k] ?? '', ...attrs, onchange: e => { set(k, e.target.value === '' ? '' : Number(e.target.value)); refreshDrawer(); } });
  const select = (k, list) => h('select', { class: it[k] ? 'colored c-' + colorOf(k, it[k]) : '', value: it[k] || '', onchange: e => { k === 'status' ? applyStatus(getItem(it.id), e.target.value) : (set(k, e.target.value), refreshDrawer()); } },
    h('option', { value: '' }, '—'), list.map(v => h('option', { value: v }, v)), it[k] && !list.includes(it[k]) ? h('option', { value: it[k] }, it[k]) : null);
  const date = k => h('div', { class: 'row' },
    h('input', { type: 'date', value: it[k] || '', onchange: e => set(k, e.target.value) }),
    h('button', { type: 'button', class: 'btn ghost sm', onclick: () => { set(k, todayISO()); refreshDrawer(); } }, '今天'));
  const tagBox = h('div', { class: 'tagbox' }, opts('tags').map(t => h('button', {
    type: 'button', class: `chip c-${colorOf('tags', t)}` + ((it.tags || []).includes(t) ? ' on' : ''),
    onclick: () => { const cur = getItem(it.id).tags || []; set('tags', cur.includes(t) ? cur.filter(x => x !== t) : [...cur, t]); refreshDrawer(); },
  }, t)));
  const scoreBlock = p => isHidden(it, p.key) ? h('div', { class: 'person locked-block' },
    h('div', { class: 'person-head' }, avatar(p, 'md'), h('b', {}, p.name), h('span', { class: 'locked' }, '🔒')),
    h('p', {}, isNum(it[p.key + 'Score']) || it[p.key + 'Note'] || it[p.key + 'Review'] ? `${p.name}已經評分了。` : `${p.name}還沒評分。`),
    h('p', { class: 'muted' }, '你先填自己的評分，存好後就會顯示。'),
    h('button', { type: 'button', class: 'btn ghost sm', onclick: () => { peek(it.id); refreshDrawer(); renderMain(); } }, '還是要看')) : h('div', { class: 'person' + (p.key === me() ? ' mine' : '') },
    h('div', { class: 'person-head' }, avatar(p, 'md'), h('b', {}, p.name), p.key === me() ? h('span', { class: 'muted' }, '（我）') : null, h('span', { class: 'grow' }), scoreView(it[p.key + 'Score'], 40)),
    field('評分（0–10）', num(p.key + 'Score', { min: 0, max: 10, step: 0.5 })),
    field('簡評', h('textarea', { rows: 2, class: 'autogrow', onchange: e => set(p.key + 'Note', e.target.value.trim()) }, it[p.key + 'Note'] || '')),
    field('心得', h('textarea', { rows: 5, class: 'autogrow review-input', placeholder: '想說的比較多寫這裡，可以寫很長；表格和卡片只顯示簡評', onchange: e => set(p.key + 'Review', e.target.value.trim()) }, it[p.key + 'Review'] || '')));
  const hrs = hoursOf(it);
  const lookupBtn = GAME ? '🎮 Steam 帶入' : '🔍 自動查詢';
  const themeBox = themeEditor(it, d);
  const optLabel = k => [LIST_NAMES[k], h('button', { type: 'button', class: 'opt-pen', title: `新增、修改、刪除${LIST_NAMES[k]}`, 'aria-label': `編輯${LIST_NAMES[k]}選項`, onclick: e => { e.preventDefault(); openOptions(k); } }, '✎')];
  const fromSteam = (v, btn = true) => h('div', { class: 'from-steam' }, v, h('span', { class: 'muted small' }, 'Steam 自動更新'),
    !btn ? null : h('button', { type: 'button', class: 'btn ghost sm', onclick: () => { const [d2, n] = achOf(it); putItem({ ...getItem(it.id), steamOff: true, playHours: hoursOf(it), ...(startOf(it) && { startDate: startOf(it) }), ...(endOf(it) && { endDate: endOf(it) }), ...(isNum(n) && { achDone: d2, achTotal: n }) }); refreshDrawer(); renderMain(); } }, '改成手動'));
  const coverBox = h('div', { class: 'cover-edit' }, coverEl(it, 'poster big'),
    h('div', { class: 'cover-actions' },
      draft ? null : h('button', { type: 'button', class: 'btn primary', onclick: () => openLookup(it.id) }, lookupBtn),
      h('button', { type: 'button', class: 'btn ghost sm', onclick: () => pickCoverFile(it.id) }, '上傳封面'),
      h('button', { type: 'button', class: 'btn ghost sm', onclick: () => { const u = prompt('貼上圖片網址（https://…）'); if (u && safeHttpUrl(u.trim())) { set('cover', u.trim()); refreshDrawer(); } } }, '貼圖片網址'),
      it.cover ? h('button', { type: 'button', class: 'btn ghost sm', onclick: () => { set('cover', ''); refreshDrawer(); } }, '移除封面') : null));
  const saveBtn = h('button', { type: 'button', class: 'btn primary', disabled: !(it.title || '').trim() || ui.draftSaving, onclick: saveDraft }, ui.draftSaving ? '儲存中…' : '儲存');
  const titleRow = draft ? field(T.title + '（必填）', h('div', { class: 'row draft-title' },
    h('input', {
      type: 'text', id: 'draftTitle', value: it.title || '', placeholder: '輸入' + T.title, autocomplete: 'off',
      oninput: e => { putItem({ ...getItem(it.id), title: e.target.value }); saveBtn.disabled = !e.target.value.trim() || !!ui.draftSaving; },
      onkeydown: e => { if (e.key === 'Enter' && !e.isComposing && e.target.value.trim()) { e.preventDefault(); openLookup(it.id); } },
    }),
    h('button', { type: 'button', class: 'btn', onclick: () => openLookup(it.id) }, lookupBtn))) : null;
  mountDrawer(d, it, ...[
    draft ? h('div', { class: 'drawer-head' }, h('b', { class: 'draft-head' }, '新增' + T.thing), h('button', { type: 'button', class: 'btn icon', onclick: closeDrawer, title: '關閉（Esc）' }, '✕')) :
    h('div', { class: 'drawer-head' },
      h('input', { class: 'title-input', value: it.title || '', onchange: e => { set('title', e.target.value.trim()); } }),
      styleSwitch(),
      h('button', { class: 'btn icon', onclick: closeDrawer, title: '關閉（Esc）' }, '✕')),
    h('div', { class: 'drawer-body' },
      drawerHero(it),
      titleRow,
      coverBox,
      GAME ? h('div', { class: 'grid2' },
        SELECT_KEYS.map(k => field(optLabel(k), select(k, opts(k)))),
        isNum(steamOf(it).min) ? field('遊玩時數', fromSteam(hoursOf(it) + ' 小時')) : field('遊玩時數', num('playHours', { min: 0, step: 0.1 })),
        steamOf(it).ach ? field('成就', fromSteam(achView(it))) : steamOf(it).noAch ? field('成就', h('div', { class: 'from-steam muted' }, '這款遊戲沒有 Steam 成就')) : field('成就（已解鎖／全部）', h('div', { class: 'row ach-edit' }, num('achDone', { min: 0, step: 1, 'aria-label': '已解鎖成就數' }), '／', num('achTotal', { min: 0, step: 1, 'aria-label': '全部成就數' })), achView(it)),
        steamOf(it).first ? field('第一次遊玩', fromSteam(startOf(it), false)) : field('第一次遊玩', date('startDate')),
        steamOf(it).last ? field('最近一次遊玩', fromSteam(endOf(it), false)) : field('最近一次遊玩', date('endDate')),
        field('發售日', h('input', { type: 'date', value: it.released || '', onchange: e => set('released', e.target.value) })),
        field('開發商', text('developer'))) : h('div', { class: 'grid2' },
        SELECT_KEYS.map(k => field(optLabel(k), select(k, opts(k)))),
        field('季度', text('season', '第1季 / 全3季 / 全1部')),
        field('首播日', text('premiere', '2024年4月')),
        field('集數', num('episodes', { min: 0, step: 1 })),
        field('單集分鐘', num('minutes', { min: 0, step: 1 }), h('small', { class: 'muted' }, hrs == null ? '' : `總需 ${hrs} 小時`)),
        field('觀看日期', date('startDate')),
        field('看完日期', date('endDate')),
        field('IMDb ID', text('imdb', 'tt1234567（自動查詢會帶入，配錯可改）'),
          h('small', { class: 'muted' }, isNum(it.imdbScore) ? `IMDb ${Number(it.imdbScore).toFixed(1)}${isNum(it.imdbVotes) ? ` · ${Number(it.imdbVotes).toLocaleString()} 票` : ''}（每日自動更新）` : '分數會在每日同步時自動補上'))),
      h('div', { class: 'field' }, h('span', { class: 'flabel' }, optLabel('tags')), tagBox),
      h('div', { class: 'grid2 scores-sec' }, orderedPeople().map(scoreBlock)),
      h('div', { class: 'field themes-sec' }, h('span', { class: 'flabel' }, '🎵 主題曲'), themeBox),
      field('備註', h('textarea', { rows: 3, class: 'autogrow', onchange: e => set('notes', e.target.value.trim()) }, it.notes || '')),
      draft ? null : h('div', { class: 'drawer-foot' },
        h('span', { class: 'muted' }, it.steam ? h('span', {}, steamLink(it), it.steamOff ? [' ', h('button', { type: 'button', class: 'btn ghost sm', onclick: () => { set('steamOff', ''); refreshDrawer(); } }, '時數改回 Steam 自動更新')] : '') : [it.tmdb ? `TMDB ${it.tmdb}` : it.anilist ? `AniList ${it.anilist}` : '', it.imdb ? `IMDb ${it.imdb}` : ''].filter(Boolean).join(' · '), it.updatedAt ? ` · 更新 ${new Date(it.updatedAt).toLocaleString('zh-TW')}` : ''),
        h('button', { class: 'btn danger sm', onclick: () => { if (confirm(`刪除「${it.title}」？`)) { store.remove(it.id); if (GAME && it.steam) store.setSettings({ steamSkip: [...new Set([...(store.settings.steamSkip || []), it.steam])] }); closeDrawer(); render(); toast('已刪除'); } } }, '刪除'))),
    draft ? h('div', { class: 'draft-foot' }, h('button', { type: 'button', class: 'btn ghost', onclick: closeDrawer }, '取消'), saveBtn) : null].filter(Boolean));
  requestAnimationFrame(() => d.querySelectorAll('textarea.autogrow').forEach(autoGrow));
}

// 文字框依內容自動長高
function autoGrow(el) { el.style.height = 'auto'; el.style.height = el.scrollHeight + 2 + 'px'; }
document.addEventListener('input', e => { if (e.target.matches && e.target.matches('textarea.autogrow')) autoGrow(e.target); });

// 卡片上的簡評：預設最多 3 行；真的被截斷時才出現「展開全文」，點了在原地展開（不會打開編輯面板）
const quoteRO = 'ResizeObserver' in window ? new ResizeObserver(entries => {
  // 先全部量完再一起改 class，避免每改一個就逼瀏覽器重排一次（幾百則簡評時會差好幾秒）
  const todo = [];
  for (const e of entries) {
    const span = e.target;
    if (!span.isConnected) { quoteRO.unobserve(span); continue; }
    const q = span.closest('.quote');
    if (q && !q.classList.contains('open')) todo.push([q, span.scrollHeight > span.clientHeight + 1]);
  }
  for (const [q, c] of todo) q.classList.toggle('clamped', c);
}) : null;
// 有寫長篇心得的標記（點開作品看全文）
const reviewMark = () => h('span', { class: 'review-mark', title: '有寫心得，打開看全文' }, ' 📖 心得');

function quoteEl(lead, text, extra) {
  const span = h('span', {}, text, extra || null);
  const more = h('button', { type: 'button', class: 'quote-more' }, '展開全文 ▾');
  const q = h('div', { class: 'quote' }, lead, h('div', { class: 'quote-body' }, span, more));
  more.onclick = e => {
    e.stopPropagation();
    const open = q.classList.toggle('open');
    more.textContent = open ? '收合 ▴' : '展開全文 ▾';
  };
  if (quoteRO) quoteRO.observe(span);
  return q;
}

// 唯讀檢視（訪客）
function viewDrawer(it, d) {
  const hrs = hoursOf(it);
  const info = (GAME ? [
    ['遊玩時數', hrs == null ? '' : hrs + ' 小時'], ['成就', achText(it)], ['第一次遊玩', startOf(it)], ['最近一次遊玩', endOf(it)],
    ['發售日', it.released], ['開發商', it.developer], ['商店', it.steam ? steamLink(it) : ''],
  ] : [
    ['季度', it.season], ['首播日', it.premiere], ['集數', isNum(it.episodes) ? it.episodes + ' 集' : ''],
    ['總時數', hrs == null ? '' : hrs + ' 小時'], ['觀看日期', it.startDate], ['看完日期', it.endDate],
  ]).filter(([, v]) => v);
  mountDrawer(d, it,
    h('div', { class: 'drawer-head' }, h('div', { class: 'title-input view-title' }, it.title || '（未命名）'),
      styleSwitch(),
      h('button', { class: 'btn icon', onclick: closeDrawer, title: '關閉（Esc）' }, '✕')),
    h('div', { class: 'drawer-body' },
      drawerHero(it),
      h('div', { class: 'cover-edit' }, coverEl(it, 'poster big'),
        h('div', { class: 'view-side' },
          h('div', { class: 'meta' }, SELECT_KEYS.map(k => optPill(k, it[k]))),
          (it.tags || []).length ? h('div', { class: 'tags' }, it.tags.map(t => optPill('tags', t))) : null,
          h('dl', { class: 'view-info' }, info.map(([k, v]) => [h('dt', {}, k), h('dd', {}, v)])))),
      h('div', { class: 'grid2 scores-sec' }, people().map(p => h('div', { class: 'person' },
        h('div', { class: 'person-head' }, avatar(p, 'md'), h('b', {}, p.name), h('span', { class: 'grow' }),
          isNum(it[p.key + 'Score']) ? scoreView(it[p.key + 'Score'], 40) : h('span', { class: 'muted' }, '還沒評分')),
        it[p.key + 'Note'] ? h('p', { class: 'view-note' }, it[p.key + 'Note']) : null,
        it[p.key + 'Review'] ? h('div', { class: 'view-review' }, h('span', { class: 'flabel' }, '📖 心得'), h('p', { class: 'view-note' }, it[p.key + 'Review'])) : null))),
      themesOf(it).length ? h('div', { class: 'field' }, h('span', { class: 'flabel' }, '🎵 主題曲'),
        h('ul', { class: 'theme-list' }, themesOf(it).map(t => h('li', {}, h('b', {}, t.kind || '主題曲'), ' ', t.title || '', t.artist ? h('span', { class: 'muted' }, ' · ' + t.artist) : null)))) : null,
      it.notes ? h('div', { class: 'field' }, h('span', { class: 'flabel' }, '備註'), h('p', { class: 'view-note' }, it.notes)) : null));
}

// ---------------- 主題曲 ----------------
// 每部作品 themes: [{ id, kind, title, artist, url, start }]；用 YouTube 或 Spotify 嵌入播放，start = 起播秒數
const THEME_KINDS = ['片頭曲', '片尾曲', '主題曲', '插曲'];
function ytId(url) {
  const v = String(url || '').trim();
  if (!v) return null;
  try {
    const u = new URL(v);
    const host = u.hostname.replace(/^(www|m|music)\./, '');
    if (host === 'youtu.be') return /^[\w-]{11}$/.test(u.pathname.slice(1, 12)) ? u.pathname.slice(1, 12) : null;
    if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
      const q = u.searchParams.get('v');
      if (q && /^[\w-]{11}$/.test(q)) return q;
      const m = u.pathname.match(/^\/(?:embed|shorts|live|v)\/([\w-]{11})/);
      return m ? m[1] : null;
    }
    return null;
  } catch { return /^[\w-]{11}$/.test(v) ? v : null; }
}
// Spotify 單曲：open.spotify.com/track/…（含 /intl-xx/、/embed/）或 spotify:track:…
const spId = url => (String(url || '').trim().match(/^(?:spotify:track:|(?:https?:\/\/)?open\.spotify\.com\/(?:intl-[\w-]+\/)?(?:embed\/)?track\/)([A-Za-z0-9]{22})(?![A-Za-z0-9])/) || [])[1] || null;
// 播放來源：'yt:影片' 或 'sp:單曲'，認不出來是 null
const mediaOf = url => { const y = ytId(url), s = y ? null : spId(url); return y ? 'yt:' + y : s ? 'sp:' + s : null; };
function ytStartFromUrl(url) {
  try {
    const u = new URL(url); const t = u.searchParams.get('t') || u.searchParams.get('start');
    if (!t) return 0;
    if (/^\d+$/.test(t)) return Number(t);
    const m = t.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/);
    return m ? (+(m[1] || 0)) * 3600 + (+(m[2] || 0)) * 60 + (+(m[3] || 0)) : 0;
  } catch { return 0; }
}
const fmtSec = sec => { const v = Math.max(0, Math.round(sec || 0)); return Math.floor(v / 60) + ':' + String(v % 60).padStart(2, '0'); };
const parseSec = v => { const t = String(v || '').trim(); if (!t) return 0; const p = t.split(':').map(Number); return p.some(Number.isNaN) ? 0 : p.reduce((a, b) => a * 60 + b, 0); };
const themesOf = it => (it.themes || []).filter(t => t && (t.url || t.title));
const playable = it => (it.themes || []).filter(t => t && mediaOf(t.url));
const defaultKind = it => /動畫/.test(it.category || '') ? '片頭曲' : '主題曲';

// 抽屜內容掛載：播放器列留在原處（iframe 一被移出畫面就會重載、音樂中斷），只換掉其他部分
// 抽屜寬度：拖左邊緣調整，雙擊恢復；記在這台裝置
const DRAWER_MIN = 380;
function setDrawerW(w) {
  if (!w) { document.documentElement.style.removeProperty('--drawer-w'); return; }
  document.documentElement.style.setProperty('--drawer-w', Math.round(Math.max(DRAWER_MIN, Math.min(w, window.innerWidth - 60))) + 'px');
}
setDrawerW(LS.get('drawerW', 0));
function drawerGrip(d) {
  let g = d.querySelector(':scope > .drawer-resize');
  if (g) return g;
  g = h('div', { class: 'drawer-resize', title: '拖曳調整寬度（雙擊恢復）' });
  g.addEventListener('pointerdown', e => {
    e.preventDefault(); g.setPointerCapture(e.pointerId); d.classList.add('resizing');
    const move = ev => { setDrawerW(window.innerWidth - ev.clientX); layoutPlayer(); };
    const up = () => {
      g.removeEventListener('pointermove', move); g.removeEventListener('pointerup', up); d.classList.remove('resizing');
      LS.set('drawerW', parseInt(getComputedStyle(document.documentElement).getPropertyValue('--drawer-w')) || 0);
    };
    g.addEventListener('pointermove', move); g.addEventListener('pointerup', up);
  });
  g.addEventListener('dblclick', () => { setDrawerW(0); LS.set('drawerW', 0); layoutPlayer(); });
  d.prepend(g);
  return g;
}

function mountDrawer(d, it, ...parts) {
  d.classList.remove('style-orig', 'style-a', 'style-b', 'style-c');
  d.classList.add('style-' + drawerStyle());
  const grip = drawerGrip(d);
  // 同一部作品重畫時留在原本的捲動位置
  const top = d.dataset.item === it.id ? d.querySelector('.drawer-body')?.scrollTop || 0 : 0;
  d.dataset.item = it.id;
  for (const c of [...d.children]) if (c !== player.bar && c !== grip) c.remove();
  for (const p of parts) d.insertBefore(p, player.bar && player.bar.parentNode === d ? player.bar : null);
  syncPlayer(d, it);
  const body = d.querySelector('.drawer-body');
  if (body) { body.scrollTop = top; if (top) requestAnimationFrame(() => { body.scrollTop = top; }); }
}

let ytReady = null;
function loadYT() {
  if (ytReady) return ytReady;
  ytReady = new Promise((resolve, reject) => {
    if (window.YT && window.YT.Player) return resolve(window.YT);
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => { if (prev) prev(); resolve(window.YT); };
    const sc = h('script', { src: 'https://www.youtube.com/iframe_api' });
    sc.onerror = () => { ytReady = null; reject(new Error('YouTube 載入失敗')); };
    document.head.append(sc);
  });
  return ytReady;
}

let spReady = null;
function loadSpotify() {
  if (spReady) return spReady;
  spReady = new Promise((resolve, reject) => {
    window.onSpotifyIframeApiReady = resolve;
    const sc = h('script', { src: 'https://open.spotify.com/embed/iframe-api/v1' });
    sc.onerror = () => { spReady = null; sc.remove(); reject(new Error('Spotify 載入失敗')); };
    document.head.append(sc);
  });
  return spReady;
}

// sp：Spotify 控制器；spState：最近一次回報的 { position, duration }（毫秒）
const player = { itemId: null, themeId: null, media: null, yt: null, sp: null, spState: null, bar: null, head: null, holder: null, chips: null, controls: null, err: null };
function destroyPlayer() {
  try { if (player.yt && player.yt.destroy) player.yt.destroy(); } catch { /* ignore */ }
  try { if (player.sp) player.sp.destroy(); } catch { /* ignore */ }
  if (player.bar) player.bar.remove();
  Object.assign(player, { itemId: null, themeId: null, media: null, yt: null, sp: null, spState: null, bar: null, head: null, holder: null, chips: null, controls: null, err: null });
}
// 播放器位置：side＝抽屜左邊的大畫面、top＝抽屜標題下方、空字串＝抽屜底部的小播放器。
// 只換 class、不搬動節點，iframe 才不會重載、音樂才不會中斷
const SIDE_MIN = 420, SIDE_GAP = 24;
// 手機（含橫放）預設縮小、電腦預設大畫面，各自記住使用者的選擇
const mqPhone = window.matchMedia('(max-width: 760px), (pointer: coarse) and (max-height: 500px)');
const smallKey = () => mqPhone.matches ? 'playerSmallPhone' : 'playerSmall';
const playerSmall = () => LS.get(smallKey(), mqPhone.matches);
function layoutPlayer() {
  const bar = player.bar; if (!bar) return;
  const d = bar.parentNode, avail = window.innerWidth - d.offsetWidth - SIDE_GAP * 2;
  const mode = player.media.startsWith('sp:') || playerSmall() ? ''
    : !isDraft(player.itemId) && avail >= SIDE_MIN ? 'side' : 'top';
  if (mode === 'side') bar.style.setProperty('--pw', Math.round(Math.max(SIDE_MIN, Math.min(avail, (window.innerHeight - 190) * 16 / 9, 1100))) + 'px');
  if (bar.dataset.mode === mode) return;
  bar.dataset.mode = mode;
  drawPlayerControls(getItem(player.itemId));
}
window.addEventListener('resize', layoutPlayer);
function syncPlayer(d, it) {
  const list = playable(it);
  if (!list.length) { if (player.bar) destroyPlayer(); return; }
  let cur = list.find(t => t.id === player.themeId);
  if (player.itemId !== it.id || !cur || !player.bar) {
    const opening = player.itemId !== it.id;
    if (player.bar) destroyPlayer();
    cur = list[0];
    buildPlayer(d, it, cur, opening && LS.get('autoplay', true));
  } else if (mediaOf(cur.url) !== player.media) {
    playTheme(cur, false);
  }
  drawPlayerControls(it);
}
function buildPlayer(d, it, t, autoplay) {
  const target = h('div');
  player.itemId = it.id; player.themeId = t.id; player.media = mediaOf(t.url); player.err = null;
  const isSp = player.media.startsWith('sp:');
  player.holder = h('div', { class: isSp ? 'sp-holder' : 'yt-holder' }, target);
  player.chips = h('div', { class: 'yt-chips' });
  player.controls = h('div', { class: 'yt-controls' });
  player.head = h('div', { class: 'yt-head' }, player.chips);
  player.bar = h('div', { class: 'player-bar' }, player.head, h('div', { class: isSp ? 'yt-row sp-row' : 'yt-row' }, player.holder, player.controls));
  d.append(player.bar);
  layoutPlayer();
  if (isSp) return startSpotify(target, it);
  loadYT().then(YT => {
    if (!player.holder || !player.holder.contains(target)) return;   // 已經換別部了
    player.yt = new YT.Player(target, {
      // 有 YouTube Premium 的裝置用一般網域，才帶得到登入狀態、不播廣告
      width: 192, height: 108, videoId: player.media.slice(3), host: LS.get('ytPremium', false) ? 'https://www.youtube.com' : 'https://www.youtube-nocookie.com',
      playerVars: { start: Math.floor(t.start || 0), autoplay: autoplay ? 1 : 0, playsinline: 1, rel: 0 },
      events: { onError: e => { player.err = e.data; const cur = getItem(player.itemId); if (cur) drawPlayerControls(cur); } },
    });
  }).catch(e => { player.err = e.message; drawPlayerControls(it); });
}
// Spotify 不自動播：由程式啟動時，有人回報登入 Premium 也只會播試聽；讓使用者按播放器上的 ▶ 才會是整首
const SP_PREVIEW_MS = 31000;   // 試聽固定約 30 秒
const spIsPreview = st => !!st && st.duration > 0 && st.duration <= SP_PREVIEW_MS;
function startSpotify(target, it) {
  const { holder, media, themeId } = player;
  loadSpotify().then(api => {
    if (player.holder !== holder) return;   // 已經換別首了
    api.createController(target, { uri: 'spotify:track:' + media.slice(3), width: '100%', height: 152 }, ctl => {
      if (player.holder !== holder) { try { ctl.destroy(); } catch { /* ignore */ } return; }
      player.sp = ctl;
      let begun = false;
      ctl.addListener('playback_update', e => {
        if (player.sp !== ctl) return;
        const was = spIsPreview(player.spState), st = player.spState = e.data;
        const cur = getItem(it.id) || it;
        if (spIsPreview(st) !== was) drawPlayerControls(cur);
        // 第一次開始播整首時跳到起播點；試聽只有一小段，不跳
        if (!begun && !st.isPaused && !st.isBuffering && st.duration > 0) {
          begun = true;
          const start = (cur.themes || []).find(x => x.id === themeId)?.start || 0;
          if (start && !spIsPreview(st) && st.position < 3000) ctl.seek(start);
        }
      });
    });
  }).catch(e => { if (player.holder !== holder) return; player.err = e.message; drawPlayerControls(getItem(it.id) || it); });
}
function playTheme(t, play = true) {
  const media = mediaOf(t.url);
  if (media.startsWith('sp:') || player.media.startsWith('sp:')) {   // 換平台或換 Spotify 單曲：整個重建
    const d = player.bar.parentNode, it = getItem(player.itemId);
    destroyPlayer();
    return buildPlayer(d, it, t, play);
  }
  player.themeId = t.id; player.media = media; player.err = null;
  if (!player.yt || !player.yt.loadVideoById) return;
  const opts = { videoId: media.slice(3), startSeconds: Math.floor(t.start || 0) };
  play ? player.yt.loadVideoById(opts) : player.yt.cueVideoById(opts);
}
function drawPlayerControls(it) {
  if (!player.bar) return;
  const list = playable(it);
  const cur = list.find(t => t.id === player.themeId) || list[0];
  if (!cur) return;
  put(player.chips, list.length > 1 ? list.map(t => h('button', {
    class: 'chip' + (t.id === cur.id ? ' on' : ''), title: [t.title, t.artist].filter(Boolean).join(' · '),
    onclick: () => { playTheme(t); drawPlayerControls(getItem(it.id) || it); },
  }, t.kind || '主題曲', t.title ? '：' + t.title.slice(0, 14) : '')) : null);
  const isSp = player.media.startsWith('sp:'), site = isSp ? 'Spotify' : 'YouTube';
  const restart = () => {
    if (isSp) { if (spIsPreview(player.spState)) return toast('現在是 30 秒試聽，不能跳到起播點'); player.sp?.seek(cur.start || 0); }
    else if (player.yt && player.yt.seekTo) { player.yt.seekTo(cur.start || 0, true); player.yt.playVideo(); }
  };
  const errMsg = player.err === 101 || player.err === 150 ? '這支影片的上傳者不允許嵌入播放，請到 YouTube 聽。'
    : player.err ? `播放器載入失敗，可以到 ${site} 聽。` : null;
  const small = !player.bar.dataset.mode, side = player.bar.dataset.mode === 'side';
  const sizeBtn = isSp ? null : h('button', {
    type: 'button', class: 'btn ghost sm yt-size', title: small ? '放大畫面' : '縮到抽屜底部',
    onclick: () => { LS.set(smallKey(), !small); layoutPlayer(); },
  }, small ? '⤢ 放大' : '⤡ 縮小');
  put(player.head, player.chips, side ? sizeBtn : null);
  put(player.controls,
    h('div', { class: 'yt-top' }, h('div', { class: 'yt-title' }, h('b', {}, cur.title || cur.kind || '主題曲'), cur.artist ? h('span', { class: 'muted' }, ' · ' + cur.artist) : null), side ? null : sizeBtn),
    errMsg ? h('div', { class: 'yt-err' }, errMsg) : null,
    isSp && spIsPreview(player.spState) ? h('div', { class: 'muted small' }, '現在是 30 秒試聽；這個瀏覽器登入 Spotify 後才能聽整首。') : null,
    h('div', { class: 'row' },
      h('button', { type: 'button', class: 'btn ghost sm', title: '回到起播點', onclick: restart }, `⏮ ${fmtSec(cur.start)}`),
      READONLY ? null : h('button', { type: 'button', class: 'btn ghost sm', title: '把現在播到的位置存成起播點', onclick: () => markStart(it.id, cur.id) }, '📍 記下目前秒數'),
      h('a', { class: 'btn ghost sm', href: isSp ? 'https://open.spotify.com/track/' + player.media.slice(3) : `https://www.youtube.com/watch?v=${player.media.slice(3)}&t=${Math.floor(cur.start || 0)}s`, target: '_blank', rel: 'noopener' }, `到 ${site} ↗`)));
}
function markStart(itemId, themeId) {
  let sec;
  if (player.sp) {
    if (!player.spState) return toast('先按播放，播到想要的地方再記');
    if (spIsPreview(player.spState)) return toast('現在是 30 秒試聽，秒數和整首對不上，請直接填起播時間');
    sec = Math.floor(player.spState.position / 1000);
  } else {
    if (!player.yt || !player.yt.getCurrentTime) return toast('播放器還沒準備好');
    sec = Math.floor(player.yt.getCurrentTime() || 0);
  }
  const it = getItem(itemId); if (!it) return;
  putItem({ ...it, themes: (it.themes || []).map(t => t.id === themeId ? { ...t, start: sec } : t) });
  toast(`起播點設為 ${fmtSec(sec)}`);
  refreshDrawer();
}

// 依 YouTube／Spotify 網址帶入歌名、歌手：只填空白的，或先前自動帶入、還沒被改過的
const autoSong = new Map();   // themeId → 上次自動帶入的 { title, artist }
async function fillSong(itemId, themeId, manual) {
  const find = () => (getItem(itemId)?.themes || []).find(t => t.id === themeId);
  const url = find()?.url, media = mediaOf(url);
  if (!media) return;
  const isSp = media.startsWith('sp:');
  let song;
  try { song = await (isSp ? lookup.songFromSpotify : lookup.songFromUrl)(media.slice(3)); } catch (e) { toast('歌名沒帶入，請自己填：' + (e.name === 'TimeoutError' ? '連線逾時' : e.message)); return; }
  const cur = find();
  if (!cur || cur.url !== url) return;   // 這段時間刪掉或換網址了
  const old = autoSong.get(themeId) || {}, patch = {};
  const row = document.querySelector(`.theme-row[data-id="${themeId}"]`);
  for (const [k, cls] of [['title', '.tt'], ['artist', '.ta']]) {
    const el = row?.querySelector(cls);
    if (el && el === document.activeElement && el.value !== (cur[k] || '')) continue;   // 正在打字
    if (cur[k] && cur[k] !== old[k]) continue;
    patch[k] = song[k];
    if (el) el.value = song[k];
  }
  autoSong.set(themeId, song);
  if ((patch.title ?? cur.title) !== cur.title || (patch.artist ?? cur.artist) !== cur.artist) {
    const it = getItem(itemId);
    const next = { ...it, themes: it.themes.map(t => t.id === themeId ? { ...t, ...patch } : t) };
    putItem(next);
    if (player.itemId === itemId) drawPlayerControls(next);
    row?.querySelector('.tf')?.remove();
    toast(song.artist ? '已帶入歌名和歌手，不對可以直接改' : isSp ? '已帶入歌名；Spotify 不提供歌手，請自己填' : '已帶入歌名，看不出歌手，請自己填');
  } else if (manual) toast('沒有新的資料可以帶入');
}

// 抽屜裡的主題曲清單編輯
function themeEditor(it, d) {
  const now = () => getItem(it.id) || it;
  const list = it.themes || [];
  const save = (arr, redraw) => {
    const next = { ...now() };
    if (arr.length) next.themes = arr; else delete next.themes;
    putItem(next); if (!isDraft(it.id)) renderMain();
    if (redraw) refreshDrawer(); else syncPlayer(d, next);
  };
  const upd = (i, patch, redraw) => save((now().themes || []).map((t, j) => j === i ? { ...t, ...patch } : t), redraw);
  const setUrl = (i, t, el) => {
    const u = el.value.trim(), cur = (now().themes || [])[i];
    el.classList.toggle('bad', !!u && !mediaOf(u));
    if (!cur || cur.url === u) return;
    upd(i, { url: u, start: ytStartFromUrl(u) || t.start || 0 }, true);
    if (mediaOf(u)) fillSong(it.id, t.id);
  };
  return h('div', { class: 'themes-edit' },
    list.map((t, i) => h('div', { class: 'theme-row', dataset: { id: t.id } },
      h('select', { class: 'tk', value: t.kind || '主題曲', onchange: e => upd(i, { kind: e.target.value }) }, THEME_KINDS.map(k => h('option', { value: k }, k))),
      h('input', { type: 'text', class: 'tt', value: t.title || '', placeholder: '歌名', onchange: e => upd(i, { title: e.target.value.trim() }) }),
      h('input', { type: 'text', class: 'ta', value: t.artist || '', placeholder: '歌手', onchange: e => upd(i, { artist: e.target.value.trim() }) }),
      h('button', { type: 'button', class: 'btn icon tx', title: '刪除這首', onclick: () => save((now().themes || []).filter((_, j) => j !== i), true) }, '✕'),
      h('input', {
        type: 'url', class: 'tu' + (t.url && !mediaOf(t.url) ? ' bad' : ''), value: t.url || '', placeholder: 'YouTube 或 Spotify 單曲網址',
        onchange: e => setUrl(i, t, e.target),
        onpaste: e => { const el = e.target; setTimeout(() => { if (mediaOf(el.value)) setUrl(i, t, el); }, 0); },   // 貼上就處理，不用等離開欄位
      }),
      h('label', { class: 'ts', title: '起播時間（分:秒）' }, '從', h('input', { type: 'text', inputmode: 'numeric', value: fmtSec(t.start), onchange: e => upd(i, { start: parseSec(e.target.value) }, true) }), '開始'),
      mediaOf(t.url) && !t.title ? h('button', { type: 'button', class: 'btn ghost sm tf', onclick: () => fillSong(it.id, t.id, true) }, '✨ 依網址帶入歌名、歌手') : null)),
    h('div', { class: 'row' },
      h('button', { type: 'button', class: 'btn ghost sm', onclick: () => save([...(now().themes || []), { id: uid(), kind: defaultKind(now()), title: '', artist: '', url: '', start: 0 }], true) }, '＋ 新增主題曲'),
      h('button', { type: 'button', class: 'btn ghost sm', onclick: () => openThemeSearch(it.id) }, '🔍 找主題曲')),
    list.length ? h('p', { class: 'muted small' }, '播到好聽的地方按播放器旁的「📍 記下目前秒數」，之後打開就從那裡開始。') : null);
}

// 找主題曲：預設用英文片名＋英文關鍵字搜尋。有 YouTube 金鑰就直接列出候選（含觀看數、長度、官方標記），沒有就開 YouTube 搜尋頁
const enTitleCache = LS.get('enTitles', {});
const fmtViews = n => n >= 1e8 ? (n / 1e8).toFixed(1).replace(/\.0$/, '') + ' 億次' : n >= 1e4 ? Math.round(n / 1e4) + ' 萬次' : n.toLocaleString() + ' 次';
const fmtDur = s => { const m = Math.floor(s / 60), r = s % 60; return m >= 60 ? `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}:${String(r).padStart(2, '0')}` : `${m}:${String(r).padStart(2, '0')}`; };
const isoDur = d => { const m = String(d || '').match(/P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/); return m ? ((+m[1] || 0) * 86400 + (+m[2] || 0) * 3600 + (+m[3] || 0) * 60 + (+m[4] || 0)) : 0; };
const officialChannel = ch => / - Topic$/.test(ch) || /vevo$/i.test(ch) || /official|公式/i.test(ch);

function openThemeSearch(id) {
  const it = getItem(id);
  const key = LS.get('ytKey', '');
  const isMovie = GAME || isMovieCat(it.category);
  const presets = isMovie ? ['soundtrack', 'main theme', 'OST', 'theme song'] : ['opening', 'ending', 'theme song', 'insert song', 'OST'];
  const kindWord = k => ({ 片頭曲: 'opening', 片尾曲: 'ending', 主題曲: isMovie ? 'soundtrack' : 'theme song', 插曲: 'insert song' }[k]);
  const zhTitle = String(it.title || '').replace(/\s*[-－]?\s*(S\d+|第.+季)$/i, '').trim() || it.title;
  let en = (!isDraft(id) && enTitleCache[id]) || null; // { title, sure }
  let useEn = !!en;
  let base = useEn ? en.title : zhTitle;
  let suffix = '';
  const kind = h('select', { value: defaultKind(it) }, THEME_KINDS.map(k => h('option', { value: k }, k)));
  const q = h('input', { type: 'search', value: '' });
  const setQ = sfx => { suffix = sfx; q.value = `${base} ${sfx}`; };
  setQ(kindWord(kind.value));
  kind.onchange = () => { setQ(kindWord(kind.value)); if (key) go(); };
  const titleNote = h('p', { class: 'muted small' });
  const drawTitle = msg => {
    if (msg) return put(titleNote, msg);
    if (!en && GAME) return put(titleNote);
    if (!en) return put(titleNote, '查不到英文片名，先用中文片名', LS.get('tmdbKey', '') ? '' : '（電影、劇要在 ⚙ 設定填 TMDB 金鑰才查得到）');
    put(titleNote, useEn ? `英文片名：${en.title}${en.sure ? '' : '（依片名比對，可能對錯作品）'}　` : `用中文片名：${zhTitle}　`,
      h('button', { type: 'button', class: 'btn ghost sm', onclick: () => { useEn = !useEn; const untouched = q.value === `${base} ${suffix}`; base = useEn ? en.title : zhTitle; if (untouched) setQ(suffix); drawTitle(); if (key) go(); } }, useEn ? '改用中文' : '改用英文'));
  };
  drawTitle(en ? '' : '查詢英文片名中…');
  const chips = h('div', { class: 'row wrap yt-presets' }, presets.map(w => h('button', { type: 'button', class: 'chip', onclick: () => { setQ(w); go(); } }, w)));
  let sortBy = LS.get('ytSort', 'relevance');
  let list = [];
  const sortBtns = h('div', { class: 'row yt-sort' });
  const results = h('div', { class: 'yt-results' });
  const add = (url, videoTitle, channel) => {
    const cur = getItem(id), themeId = uid();
    const { title, artist } = videoTitle ? lookup.parseSong(videoTitle, channel) : {};
    putItem({ ...cur, themes: [...(cur.themes || []), { id: themeId, kind: kind.value, title: title || '', artist: artist || '', url, start: ytStartFromUrl(url) }] });
    closeModal(); renderMain(); refreshDrawer(); toast('已加入主題曲');
    if (!videoTitle) fillSong(id, themeId);
  };
  const decode = s => { const t = document.createElement('textarea'); t.innerHTML = s; return t.value; };
  const drawSort = () => put(sortBtns, h('span', { class: 'muted small' }, '排序'),
    [['relevance', '相關性'], ['views', '觀看數']].map(([k, l]) => h('button', { type: 'button', class: 'btn sm ' + (sortBy === k ? 'primary' : 'ghost'), onclick: () => { sortBy = k; LS.set('ytSort', k); drawSort(); draw(); } }, l)));
  const draw = () => {
    if (!list.length) return put(results, h('div', { class: 'muted' }, '找不到，換個關鍵字試試'));
    const sorted = [...list].sort((a, b) => sortBy === 'views' ? b.views - a.views : a.idx - b.idx);
    // 太短（< 1 分鐘，多半是預告或短片）排到最後
    const short = v => v.secs > 0 && v.secs < 60;
    const ordered = [...sorted.filter(v => !short(v)), ...sorted.filter(short)];
    put(results, ordered.map(v => h('div', { class: 'yt-cand' + (short(v) ? ' dim' : '') },
      h('img', { src: v.thumb, alt: '', referrerpolicy: 'no-referrer', loading: 'lazy' }),
      h('div', {}, h('b', {}, v.title),
        h('div', { class: 'muted' }, v.channel, v.official ? h('span', { class: 'yt-tag ok' }, '官方') : null),
        h('div', { class: 'muted small' }, [v.views != null ? fmtViews(v.views) : '', v.secs ? fmtDur(v.secs) : ''].filter(Boolean).join(' · '),
          short(v) ? h('span', { class: 'yt-tag' }, '短片') : null, v.secs > 900 ? h('span', { class: 'yt-tag' }, '合輯') : null)),
      h('div', { class: 'col' },
        h('a', { class: 'btn ghost sm', href: 'https://www.youtube.com/watch?v=' + v.id, target: '_blank', rel: 'noopener' }, '試聽 ↗'),
        h('button', { class: 'btn primary sm', onclick: () => add('https://www.youtube.com/watch?v=' + v.id, v.title, v.channel) }, '加入')))));
  };
  const go = async () => {
    if (!key) { window.open('https://www.youtube.com/results?search_query=' + encodeURIComponent(q.value.trim()), '_blank', 'noopener'); return; }
    results.replaceChildren(h('div', { class: 'muted' }, '搜尋中…'));
    try {
      const yt = async (path, params) => {
        const res = await fetch(`https://www.googleapis.com/youtube/v3/${path}?` + new URLSearchParams({ ...params, key }));
        const j = await res.json();
        if (!res.ok) throw new Error((j.error && j.error.message) || res.status);
        return j;
      };
      // 搜尋 100 單位／次；再查觀看數與長度只多 1 單位
      const s = await yt('search', { part: 'snippet', type: 'video', videoEmbeddable: 'true', maxResults: '15', q: q.value.trim() });
      const items = s.items || [];
      const stat = {};
      if (items.length) {
        try {
          const v = await yt('videos', { part: 'statistics,contentDetails', id: items.map(x => x.id.videoId).join(',') });
          for (const x of v.items || []) stat[x.id] = { views: Number(x.statistics?.viewCount ?? NaN), secs: isoDur(x.contentDetails?.duration) };
        } catch { /* 拿不到觀看數就只顯示搜尋結果 */ }
      }
      list = items.map((x, idx) => {
        const st = stat[x.id.videoId] || {};
        const channel = decode(x.snippet.channelTitle);
        return { idx, id: x.id.videoId, title: decode(x.snippet.title), channel, official: officialChannel(channel),
          thumb: x.snippet.thumbnails?.medium?.url || '', views: Number.isFinite(st.views) ? st.views : null, secs: st.secs || 0 };
      });
      draw();
    } catch (e) { results.replaceChildren(h('div', { class: 'note-box err' }, '搜尋失敗：' + e.message)); }
  };
  const paste = h('input', { type: 'url', placeholder: '或直接貼上 YouTube／Spotify 單曲網址' });
  drawSort();
  openModal('找主題曲', h('div', { class: 'theme-search' },
    h('div', { class: 'row' }, kind, q, h('button', { class: 'btn primary', onclick: go }, key ? '搜尋' : '到 YouTube 搜尋 ↗')),
    titleNote, chips,
    key ? sortBtns : h('p', { class: 'muted' }, '還沒設定 YouTube 金鑰，會開 YouTube 搜尋頁；找到後複製網址貼到下面。在 ⚙ 設定填金鑰後可以直接在這裡列出結果，還會顯示觀看數。'),
    results,
    h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn ghost sm', onclick: () => window.open('https://open.spotify.com/search/' + encodeURIComponent(q.value.trim()) + '/tracks', '_blank', 'noopener') }, '到 Spotify 搜尋 ↗')),
    h('div', { class: 'row' }, paste, h('button', { class: 'btn ghost', onclick: () => { const u = paste.value.trim(); if (!mediaOf(u)) return toast('看起來不是 YouTube 或 Spotify 單曲網址'); add(u, '', ''); } }, '加入'))));
  q.addEventListener('keydown', e => { if (e.key === 'Enter') go(); });
  if (en) { if (key) go(); return; }
  (GAME ? Promise.resolve({ title: it.nameEn, sure: true }) : lookup.englishTitle(it, LS.get('tmdbKey', ''))).then(r => {
    if (r.title && r.title !== it.title) {
      en = r; if (!isDraft(id)) { enTitleCache[id] = r; LS.set('enTitles', enTitleCache); }
      // 使用者還沒改過關鍵字才換成英文
      const untouched = q.value === `${base} ${suffix}`;
      useEn = true; base = r.title; if (untouched) setQ(suffix);
    }
    drawTitle();
    if (key) go();
  });
}

// 圖片縮小後存進資料 repo；square = 裁成正方形（頭像）
async function toWebp(file, maxW, square) {
  const bmp = await createImageBitmap(file);
  let sx = 0, sy = 0, sw = bmp.width, sh = bmp.height;
  if (square) { const s = Math.min(sw, sh); sx = (sw - s) / 2; sy = (sh - s) / 2; sw = sh = s; }
  const w = Math.min(maxW, sw), hgt = Math.round(sh * w / sw);
  const cv = h('canvas', { width: w, height: hgt });
  cv.getContext('2d').drawImage(bmp, sx, sy, sw, sh, 0, 0, w, hgt);
  return new Promise(r => cv.toBlob(r, 'image/webp', 0.82));
}
async function uploadImage(file, path, maxW, square, message) {
  const blob = await toWebp(file, maxW, square);
  await store.putFile(path, new Uint8Array(await blob.arrayBuffer()), message);
  return path;
}

function pickFile(onFile) {
  const inp = h('input', { type: 'file', accept: 'image/*' });
  inp.onchange = () => { if (inp.files[0]) onFile(inp.files[0]); };
  inp.click();
}

const coverPath = id => `covers/${id}-${Date.now().toString(36)}.webp`;
// 封面是外部網址時下載一份存進資料 repo；對方網站不允許下載就維持網址
async function localizeCover(id) {
  const url = store.items.find(x => x.id === id)?.cover;
  if (READONLY || !/^https:/i.test(url || '')) return;
  try {
    const res = await fetch(url, { cache: 'reload', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(20000) });
    if (!res.ok) throw new Error(res.status);
    const path = await uploadImage(await res.blob(), coverPath(id), 400, false, `封面：${store.items.find(x => x.id === id)?.title || id}`);
    const cur = store.items.find(x => x.id === id);
    if (!cur || cur.cover !== url) return;   // 這段時間刪掉了或換了封面
    store.upsert({ ...cur, cover: path });
    renderMain();
    if (ui.editingId === id && !$('#drawer').contains(document.activeElement)) refreshDrawer();
  } catch (e) { console.info('封面維持用網址：', e.message); }
}

function pickCoverFile(id) {
  pickFile(async file => {
    try {
      if (isDraft(id)) {   // 還沒儲存：先放在記憶體，按儲存才上傳
        const blob = await toWebp(file, 400, false);
        if (isDraft(id) && !ui.draftSaving) {
          if (ui.draftCover) URL.revokeObjectURL(ui.draftCover.url);
          ui.draftCover = { blob, url: URL.createObjectURL(blob) };
          putItem({ ...ui.draft, cover: ui.draftCover.url });
          refreshDrawer();
          return;
        }
        if (!store.items.some(x => x.id === id)) return;   // 放棄新增了；若是剛好先按了儲存，就照一般方式上傳
      }
      toast('上傳中…');
      const title = store.items.find(x => x.id === id)?.title || id;
      const path = await uploadImage(file, coverPath(id), 400, false, `封面：${title}`);
      store.upsert({ ...store.items.find(x => x.id === id), cover: path });
      refreshDrawer(); renderMain(); toast('封面已更新');
    } catch (e) { toast('上傳失敗：' + e.message); }
  });
}

// ---------------- 自動查詢 ----------------
const FIELD_LABEL = { cover: '封面', category: '類別', origin: '產地', popularity: '熱度', season: '季度', premiere: '首播日', episodes: '集數', minutes: '單集分鐘', tags: '標籤', title: '名稱（改成查到的中文名）' };

// 遊戲：貼 Steam 商店網址，帶入封面、英文名稱與商店連結（Steam 不允許網頁直接讀取其他資料）
const steamLink = it => h('a', { href: `https://store.steampowered.com/app/${Number(it.steam)}/`, target: '_blank', rel: 'noopener' }, 'Steam 商店頁 ↗');
function parseSteam(v) {
  const m = String(v || '').trim().match(/^(?:https?:\/\/(?:store\.steampowered|steamcommunity)\.com\/app\/)?(\d{1,9})(?:\/([^/?#]*))?(?:[/?#].*)?$/i);
  if (!m) return null;
  let slug = m[2] || ''; try { slug = decodeURIComponent(slug); } catch { /* 用原字串 */ }
  return { appid: Number(m[1]), name: slug.replace(/_+/g, ' ').trim() };
}
const loadable = url => new Promise(res => { const i = new Image(); i.onload = () => res(true); i.onerror = () => res(false); i.referrerPolicy = 'no-referrer'; i.src = url; });
async function steamCover(appid) {
  for (const host of ['cdn.cloudflare.steamstatic.com', 'shared.akamai.steamstatic.com/store_item_assets']) {
    const url = `https://${host}/steam/apps/${appid}/library_600x900.jpg`;
    if (await loadable(url)) return url;
  }
  return null;
}
function openSteam(id) {
  const it = getItem(id);
  const url = h('input', { type: 'text', value: it.steam ? `https://store.steampowered.com/app/${it.steam}/` : '', placeholder: 'https://store.steampowered.com/app/1245620/ELDEN_RING/', 'aria-label': 'Steam 商店網址' });
  const out = h('div', {});
  let run = 0;
  const check = async picked => {
    const mine = ++run, info = picked || parseSteam(url.value);
    if (!picked && !url.value.trim()) return put(out);
    if (!info) return put(out, h('div', { class: 'note-box err' }, '看起來不是 Steam 商店網址。'));
    put(out, h('p', { class: 'muted' }, '讀取封面中…'));
    const cover = await steamCover(info.appid);
    if (mine !== run) return;
    const cur = getItem(id); if (!cur) return;
    const dup = store.items.find(x => x.id !== id && x.steam === info.appid);
    const box = (on, label) => ({ cb: h('input', { type: 'checkbox', checked: on }), label });
    const f = {
      title: info.name && info.name !== cur.title ? box(!(cur.title || '').trim(), `名稱：${info.name}`) : null,
      cover: cover ? box(!cur.cover, '封面') : null,
    };
    put(out,
      dup ? h('div', { class: 'note-box err' }, `「${dup.title}」已經用了這個 Steam 編號。`) : null,
      h('div', { class: 'steam-pv' }, cover ? h('img', { src: cover, alt: '', referrerpolicy: 'no-referrer' }) : h('p', { class: 'muted' }, '封面會在更新後自動補上。'),
        h('div', { class: 'col' }, h('b', {}, info.name || `Steam 編號 ${info.appid}`), Object.values(f).filter(Boolean).map(x => h('label', { class: 'blind-opt' }, x.cb, ' ' + x.label)), h('p', { class: 'muted small' }, '帶入後約 1 分鐘，會自動補上中文名稱、開發商、發售日、類型、時數和成就（只填空白的欄位）。'))),
      h('div', { class: 'row end' }, h('button', { type: 'button', class: 'btn primary', onclick: () => {
        const next = { ...getItem(id), steam: info.appid, steamFill: f.title && f.title.cb.checked ? info.name : info.name === cur.title ? cur.title : true };
        delete next.steamOff;
        if (info.name) next.nameEn = info.name; else if (next.steam !== it.steam) delete next.nameEn;
        const pf = aliasOf('platform', 'PC');
        if (!next.platform && opts('platform').includes(pf)) next.platform = pf;
        if (f.title && f.title.cb.checked) next.title = info.name;
        if (f.cover && f.cover.cb.checked) next.cover = cover;
        putItem(next); closeModal(); refreshDrawer();
        if (isDraft(id)) return toast('已填入，確認後按「儲存」');
        render(); toast('已寫入，Steam 資料更新中…'); localizeCover(id); requestSteam();
      } }, '帶入')));
    out.scrollIntoView({ block: 'nearest' });
  };
  const find = () => window.open('https://store.steampowered.com/search/?term=' + encodeURIComponent((getItem(id).title || '').trim()), '_blank', 'noopener');
  url.addEventListener('input', debounce(() => check(), 350));
  // 從遊戲庫挑（設定裡打開才有清單）
  const lib = steam.library || [];
  const used = new Set(store.items.map(x => x.steam).filter(Boolean));
  const q = h('input', { type: 'search', value: lib.length ? it.title || '' : '', placeholder: `搜尋我的遊戲庫（${lib.length} 款）`, 'aria-label': '搜尋我的遊戲庫' });
  const list = h('div', { class: 'steam-lib' });
  const drawLib = () => {
    const w = q.value.trim().toLowerCase(), hit = lib.filter(([, n]) => n.toLowerCase().includes(w));
    put(list, hit.length ? hit.slice(0, 80).map(([a, n, m]) => h('button', { type: 'button', class: 'steam-row', disabled: used.has(a) && a !== it.steam, onclick: e => { list.querySelectorAll('.on').forEach(x => x.classList.remove('on')); e.currentTarget.classList.add('on'); check({ appid: a, name: n }); } },
      h('span', {}, n), h('span', { class: 'muted' }, used.has(a) ? '已加入' : `${Math.round(m / 6) / 10} 小時`))) : h('p', { class: 'muted' }, `找不到，換個名稱或改貼商店網址（遊戲庫只列 ${steamMinHours()} 小時以上的）。`),
      hit.length > 80 ? h('p', { class: 'muted small' }, `只列前 80 款，輸入名稱可以縮小範圍。`) : null);
  };
  q.addEventListener('input', debounce(drawLib, 120)); if (lib.length) drawLib();
  openModal('從 Steam 帶入', h('div', { class: 'lookup' },
    lib.length ? [q, list, h('p', {}, '不在遊戲庫的，貼上 Steam 商店網址：')] : h('p', {}, '貼上遊戲的 Steam 商店網址。想直接從遊戲庫挑，可以在 ⚙ 設定打開「遊戲庫清單」。'),
    isDraft(id) && !steamImported() ? h('p', {}, h('button', { type: 'button', class: 'btn ghost sm', onclick: () => { if (closeDrawer() !== false) openSteamImport(); } }, '一次匯入很多款…')) : null,
    h('div', { class: 'row steam-url' }, url, h('button', { type: 'button', class: 'btn ghost', onclick: find }, '到 Steam 搜尋 ↗')), out));
  (lib.length ? q : url).focus(); if (it.steam) check();
}

// 批次匯入：從遊戲庫勾選，一次寫進清單；名稱以外的資料等下一次 Steam 更新補上
function openSteamImport() {
  if (READONLY) return;
  const body = h('div', { class: 'steam-import' });
  const alive = () => body.isConnected;
  const reload = async () => {
    put(body, h('p', {}, '讀取遊戲庫中，大約 1 分鐘，請不要關掉這個視窗…'));
    if (!store.settings.steamLibrary) store.setSettings({ steamLibrary: true });
    await requestSteam();
    if (alive()) draw(true);
  };
  const draw = tried => {
    if (!steamEnough().length) {
      return put(body,
        tried ? h('div', { class: 'note-box err' }, steam.error ? STEAM_ERR[steam.error] || steam.error : `沒有讀到玩過 ${steamMinHours()} 小時以上的遊戲。`) : null,
        h('p', {}, '要先讀取你的 Steam 遊戲庫清單。'),
        h('p', { class: 'muted' }, `讀取後會列出來讓你挑，不會直接匯入。玩過 ${steamMinHours()} 小時以上的遊戲名稱和時數會寫進公開的資料 repo，任何人都看得到，之後刪掉也還留在歷史紀錄；沒玩到這個時數的不會公開。不想公開的遊戲，請先把 Steam 編號加進 Secrets 的 STEAM_EXCLUDE（多個用逗號分開）。`),
        h('div', { class: 'row end' }, h('button', { type: 'button', class: 'btn primary', onclick: reload }, tried ? '再試一次' : '公開並讀取遊戲庫')));
    }
    const used = new Set(store.items.map(x => x.steam).filter(Boolean));
    const all = steamEnough().filter(([a]) => !used.has(a));
    const picked = new Set();
    const st = opts('status');
    const min = h('select', { 'aria-label': '最少時數' }, [['0', `全部（${steamMinHours()} 小時以上）`], ...[5, 10, 20, 50].filter(x => x > steamMinHours()).map(x => [String(x * 60), `${x} 小時以上`])].map(([v, l]) => h('option', { value: v }, l)));
    const q = h('input', { type: 'search', placeholder: '搜尋名稱', 'aria-label': '搜尋名稱' });
    const statusSel = (label, val) => h('select', { 'aria-label': label, value: st.includes(val) ? val : '' }, h('option', { value: '' }, '不填'), st.map(s => h('option', { value: s }, s)));
    const played = statusSel('匯入後的狀態', aliasOf('status', PLAYED));
    const list = h('div', { class: 'steam-lib' });
    const go = h('button', { type: 'button', class: 'btn primary' });
    const count = () => { go.textContent = `匯入 ${picked.size} 款`; go.disabled = !picked.size; };
    const shown = () => { const w = q.value.trim().toLowerCase(), m = Number(min.value); return all.filter(([, n, t]) => t >= m && n.toLowerCase().includes(w)); };
    const rows = () => {
      const s = shown();
      put(list, s.length ? s.map(([a, n, t]) => h('label', { class: 'steam-row' },
        h('input', { type: 'checkbox', checked: picked.has(a), onchange: e => { e.target.checked ? picked.add(a) : picked.delete(a); count(); } }),
        h('span', { class: 'grow' }, n), h('span', { class: 'muted' }, `${Math.round(t / 6) / 10} 小時`))) : h('p', { class: 'muted' }, all.length ? '沒有符合的遊戲' : '遊戲庫的遊戲都已經在清單裡了'));
      count();
    };
    // 換時數條件＝重新勾選符合的；搜尋只影響顯示
    const pickByMin = () => { picked.clear(); all.filter(x => x[2] >= Number(min.value)).forEach(x => picked.add(x[0])); rows(); };
    min.onchange = pickByMin;
    q.addEventListener('input', debounce(rows, 120));
    go.onclick = () => {
      const add = all.filter(([a]) => picked.has(a)).map(x => steamItem(x, played.value));
      const { steamAuto, steamSkip = [] } = store.settings;
      // 沒勾的記下來，自動加入時跳過
      store.setSettings({ steamAuto: steamAuto ?? true, steamSkip: [...new Set([...steamSkip, ...all.map(x => x[0])])].filter(a => !picked.has(a)) });
      store.upsertMany(add, `從 Steam 匯入 ${add.length} 款遊戲`);
      render(); requestSteam();
      put(body, h('p', {}, h('b', {}, `已匯入 ${add.length} 款。`), '封面、類型、開發商、成就大約 1 分鐘後補上，可以關掉這個視窗。'),
        h('div', { class: 'row end' },
          h('button', { type: 'button', class: 'btn ghost', onclick: () => { store.removeMany(add.map(x => x.id), `復原匯入 ${add.length} 款遊戲`); store.setSettings({ steamAuto, steamSkip }); render(); draw(); } }, '復原這次匯入'),
          h('button', { type: 'button', class: 'btn primary', onclick: closeModal }, '完成')));
    };
    put(body,
      h('p', { class: 'muted' }, `玩過 ${steamMinHours()} 小時以上的有 ${steamEnough().length} 款，還沒加入的 ${all.length} 款。取消勾選不想匯入的；沒勾的之後也不會自動加入。`),
      h('div', { class: 'row wrap' }, '勾選', min, q,
        h('button', { type: 'button', class: 'btn ghost sm', onclick: () => { shown().forEach(x => picked.add(x[0])); rows(); } }, '全選'),
        h('button', { type: 'button', class: 'btn ghost sm', onclick: () => { shown().forEach(x => picked.delete(x[0])); rows(); } }, '全不選')),
      list,
      h('div', { class: 'row wrap' }, '匯入後的狀態', played),
      h('p', { class: 'muted small' }, `Steam 沒有「是否破關」的紀錄，之後再到看板調整。成就全部解鎖的會自動標成「${aliasOf('status', FULL)}」。`),
      h('div', { class: 'row end' }, h('button', { type: 'button', class: 'btn ghost', onclick: reload }, '↻ 重新讀取遊戲庫'), go));
    pickByMin();
  };
  openModal('從 Steam 批次匯入', body);
  draw();
}

function openLookup(id) {
  if (GAME) return openSteam(id);
  const it = getItem(id);
  const draft = isDraft(id);
  const tmdbKey = LS.get('tmdbKey', '');
  const q = h('input', { type: 'search', value: it.title || '', placeholder: '片名（中文、日文、英文都可）' });
  const src = h('select', { value: tmdbKey ? 'all' : 'anilist' },
    h('option', { value: 'all' }, 'TMDB + AniList'), h('option', { value: 'tmdb' }, '只查 TMDB（劇、電影）'), h('option', { value: 'anilist' }, '只查 AniList（動畫）'));
  const results = h('div', { class: 'lk-results' });
  const detail = h('div', { class: 'lk-detail' });
  const go = async () => {
    if (!q.value.trim()) { put(results, h('div', { class: 'muted' }, '輸入片名再按查詢')); q.focus(); return; }
    results.replaceChildren(h('div', { class: 'muted' }, '查詢中…')); detail.replaceChildren();
    try {
      const { results: rs, errors } = await lookup.search(q.value.trim(), { tmdbKey, source: src.value });
      put(results,
        !tmdbKey ? h('div', { class: 'note-box' }, '尚未設定 TMDB 金鑰，目前只查 AniList（動畫）。劇、電影和中文片名要在「設定」填入 TMDB API key。') : null,
        errors.length ? h('div', { class: 'note-box err' }, errors.join('；')) : null,
        rs.length ? rs.map(c => h('button', { class: 'lk-cand', onclick: e => pick(c, e.currentTarget) },
          c.poster ? h('img', { src: c.poster, alt: '', referrerpolicy: 'no-referrer', loading: 'lazy' }) : h('div', { class: 'noimg' }),
          h('div', {}, h('b', {}, c.title), h('div', { class: 'muted' }, [c.original !== c.title ? c.original : '', c.year, c.kind, c.source === 'tmdb' ? 'TMDB' : 'AniList'].filter(Boolean).join(' · '))))) : h('div', { class: 'muted' }, '找不到，換個名字試試（日文原名、英文名常比較準）'));
    } catch (e) { results.replaceChildren(h('div', { class: 'note-box err' }, '查詢失敗：' + e.message)); }
  };
  const pick = async (c, btn) => {
    detail.replaceChildren(h('div', { class: 'muted' }, '讀取詳細資料…'));
    results.querySelectorAll('.lk-cand').forEach(b => b.classList.toggle('on', b === btn));
    try {
      const info = await lookup.details(c, { tmdbKey, tagOptions: opts('tags').map(t => origOf('tags', t)) });
      let vi = info.defaultIndex || 0;
      const draw = async () => {
        const v = info.variants[vi];
        const f = { ...v.fields };
        for (const k of ['category', 'origin', 'popularity']) if (f[k]) f[k] = aliasOf(k, f[k]);
        if (f.tags) f.tags = f.tags.map(t => aliasOf('tags', t));
        if (!f.minutes && info.needRuntime && info.tvId) f.minutes = await lookup.seasonRuntime(info.tvId, v.seasonNo, tmdbKey);
        const cur = getItem(id);
        const keys = ['cover', 'category', 'origin', 'popularity', 'season', 'premiere', 'episodes', 'minutes', 'tags'];
        if (f.zhTitle && f.zhTitle !== cur.title) { f.title = f.zhTitle; keys.push('title'); }
        const rows = keys.filter(k => f[k] != null && f[k] !== '' && !(Array.isArray(f[k]) && !f[k].length)).map(k => {
          const empty = cur[k] == null || cur[k] === '' || (Array.isArray(cur[k]) && !cur[k].length);
          const val = Array.isArray(f[k]) ? f[k].join('、') : f[k];
          const old = Array.isArray(cur[k]) ? cur[k].join('、') : cur[k];
          const same = String(val) === String(old ?? '');
          return { k, val: f[k], cb: h('input', { type: 'checkbox', checked: !same && (draft ? k === 'title' || empty || ui.draftFilled[k] === String(old) : k !== 'title' && empty), disabled: same }), show: val, old, same };
        });
        const table = h('table', { class: 'lk-table' },
          h('tr', {}, h('th', {}, ''), h('th', {}, '欄位'), h('th', {}, '查到的'), h('th', {}, '目前')),
          rows.map(r => h('tr', { class: r.same ? 'same' : '' },
            h('td', {}, r.cb), h('td', {}, FIELD_LABEL[r.k]),
            h('td', {}, r.k === 'cover' ? h('img', { src: r.show, class: 'lk-thumb', referrerpolicy: 'no-referrer' }) : r.show),
            h('td', { class: 'muted' }, r.k === 'cover' ? (r.old ? '有' : '') : (r.old ?? '')))));
        const variantSel = info.variants.length > 1 ? h('label', { class: 'field' }, h('span', { class: 'flabel' }, '要記錄的範圍'),
          h('select', { value: String(vi), onchange: e => { vi = Number(e.target.value); draw(); } }, info.variants.map((x, i) => h('option', { value: String(i) }, x.label)))) : null;
        put(detail, variantSel, table,
          h('div', { class: 'row end' },
            h('button', { class: 'btn ghost sm', onclick: () => rows.forEach(r => { if (!r.same) r.cb.checked = true; }) }, '全選（覆蓋現有）'),
            h('button', {
              class: 'btn primary', onclick: () => {
                const next = { ...getItem(id) };
                if (draft) { delete next.tmdb; delete next.anilist; delete next.imdb; delete next.enTitle; }
                for (const r of rows) if (r.cb.checked) { next[r.k] = r.val; if (draft) ui.draftFilled[r.k] = String(r.show); }
                if (f.tmdb) next.tmdb = f.tmdb;
                if (f.anilist) next.anilist = f.anilist;
                if (f.imdb) next.imdb = f.imdb;
                if (f.enTitle) next.enTitle = f.enTitle;
                putItem(next); closeModal(); refreshDrawer();
                if (draft) return toast('已填入，確認後按「儲存」');
                render(); toast('已寫入'); localizeCover(id);
              },
            }, draft ? '填入勾選的欄位' : '寫入勾選的欄位')));
      };
      await draw();
    } catch (e) { detail.replaceChildren(h('div', { class: 'note-box err' }, '讀取失敗：' + e.message)); }
  };
  q.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); go(); } });
  src.onchange = go;
  openModal('自動查詢', h('div', { class: 'lookup' }, h('div', { class: 'row' }, q, src, h('button', { class: 'btn primary', onclick: go }, '查詢')), h('div', { class: 'lk-cols' }, results, detail)), 'wide');
  go();
}

// ---------------- 對話框 ----------------
function openModal(title, body, cls = '') {
  const host = $('#modalHost');
  const m = h('div', { class: 'modal ' + cls, role: 'dialog' },
    h('div', { class: 'modal-head' }, h('b', {}, title), h('button', { class: 'btn icon', onclick: closeModal }, '✕')),
    h('div', { class: 'modal-body' }, body));
  host.replaceChildren(h('div', { class: 'modal-bg', onclick: e => { if (e.target === e.currentTarget) closeModal(); } }, m));
  syncBack();
}
function closeModal() { $('#modalHost').replaceChildren(); syncBack(); }

function openSetup(reason) {
  const token = h('input', { type: 'password', value: reason ? '' : cfg.token, placeholder: 'github_pat_…', autocomplete: 'off' });
  const repo = h('input', { type: 'text', value: cfg.repo, placeholder: '帳號/repo 名稱' });
  const expires = h('input', { type: 'date', value: reason ? '' : (cfg.expires || '') });
  const pend = store && store.pendingCount;
  const why = {
    expired: 'GitHub token 已過期或失效，所以讀不到或存不了資料。照下面步驟產生一組新的貼上就好。',
    forbidden: '這組 token 沒有寫入資料 repo 的權限（Contents 要選 Read and write）。',
  }[reason];
  openModal(reason ? '更新 GitHub token' : '連接資料庫（GitHub）', h('div', { class: 'setup' },
    why ? h('div', { class: 'note-box err' }, why, pend ? ` 這台裝置還有 ${pend} 筆修改沒存上去，換好 token 後會自動補存，不會不見。` : '') : null,
    h('p', {}, '沒有 token 只能看、不能改。要編輯的人每台裝置填一次 token，之後會記在這個瀏覽器。'),
    h('ol', {},
      h('li', {}, 'GitHub → Settings → Developer settings → Personal access tokens → ', h('b', {}, 'Fine-grained tokens'), ' → Generate new token'),
      h('li', {}, 'Repository access 選 ', h('b', {}, 'Only select repositories'), '，只勾資料 repo'),
      h('li', {}, 'Permissions → Repository permissions → ', h('b', {}, 'Contents：Read and write')),
      h('li', {}, '產生後複製，貼到下面')),
    h('label', { class: 'field' }, h('span', { class: 'flabel' }, 'Token'), token),
    h('label', { class: 'field' }, h('span', { class: 'flabel' }, 'Token 到期日（選填）'), expires,
      h('small', { class: 'muted' }, '產生 token 時 GitHub 會顯示「Expires on …」，照著填；到期前 14 天網頁會提醒你。選 No expiration 就留空。')),
    h('label', { class: 'field' }, h('span', { class: 'flabel' }, '資料 repo'), repo),
    h('p', { class: 'muted' }, 'Token 只存在這台裝置的瀏覽器裡，不會上傳到其他地方。共用電腦請勿使用。'),
    h('div', { class: 'row end' }, h('button', {
      class: 'btn primary', onclick: () => {
        if (!token.value.trim()) return toast('請貼上 token');
        cfg = { token: token.value.trim(), repo: repo.value.trim(), expires: expires.value || '' };
        LS.set('cfg', cfg); LS.set('noticeSnooze', ''); location.reload();
      },
    }, '儲存並連接'))));
}

// ---------------- 我是誰 / 防偷看 ----------------
function openWhoAmI(first) {
  const blind = h('input', { type: 'checkbox', checked: !LS.get('blindOff', false),
    onchange: () => { LS.set('blindOff', !blind.checked); render(); if (ui.editingId) refreshDrawer(); } });
  const choose = key => {
    LS.set('me', key || 'none');
    LS.set('blindOff', !blind.checked);
    closeModal(); render(); if (ui.editingId) refreshDrawer();
    toast(key ? `已設定：我是${pname(key)}` : '已設定：不指定');
  };
  openModal(first ? '你是誰？' : '我是誰／防偷看', h('div', { class: 'whoami' },
    h('p', {}, '選好之後會記在這台裝置。'),
    h('div', { class: 'who-btns' }, people().map(p => h('button', { class: 'who-btn' + (me() === p.key ? ' on' : ''), onclick: () => choose(p.key) }, avatar(p, 'lg'), h('b', {}, p.name)))),
    h('label', { class: 'blind-opt' }, blind, ' 防偷看：自己還沒評分的作品，先隱藏對方的評分和簡評'),
    h('p', { class: 'muted' }, '評完分後就會自動顯示；想先看也可以在作品裡按「還是要看」。這只是畫面遮罩，資料本身兩人都讀得到。'),
    h('div', { class: 'row end' },
      h('button', { class: 'btn ghost sm', onclick: () => choose(null) }, '不指定（全部顯示）'),
      me() ? h('button', { class: 'btn primary sm', onclick: () => choose(me()) }, '儲存') : null,
      peekSet.size ? h('button', { class: 'btn ghost sm', onclick: () => { peekSet.clear(); LS.set('peek2', []); closeModal(); render(); toast('已重新隱藏偷看過的作品'); } }, `重新隱藏已偷看的（${peekSet.size}）`) : null)));
}

// ---------------- 設定 ----------------
function colorSelect(value, onchange) {
  const sel = h('select', { class: 'color-sel c-' + value, value, onchange: e => { sel.className = 'color-sel c-' + e.target.value; onchange(e.target.value); } },
    Object.entries(COLOR_NAMES).map(([k, l]) => h('option', { value: k }, l)));
  return sel;
}

// 選項編輯（狀態、類別、類型…）：新增、改名、換色、排序、刪除。改名會一起更新已填的資料；刪除使用中的選項可以選要改成哪個
function optionEditor(k) {
  const used = new Map();
  for (const it of store.items) for (const v of k === 'tags' ? it.tags || [] : [it[k]]) if (v) used.set(v, (used.get(v) || 0) + 1);
  let list = opts(k).map(v => ({ orig: v, name: v, color: colorOf(k, v) }));
  const el = h('div', { class: 'opt-edit' });
  const draw = () => put(el, list.map((o, i) => {
    const n = used.get(o.orig) || 0;
    if (o.del) return h('div', { class: 'opt-row del' }, h('span', { class: 'grow' }, `刪除「${o.orig}」，使用中的 ${n} ${T.unit}`),
      h('select', { 'aria-label': `「${o.orig}」改成`, value: o.to, onchange: e => { o.to = e.target.value; } }, h('option', { value: '' }, k === 'tags' ? '移除這個標籤' : '改成空白'), list.filter(x => x.orig && !x.del).map(x => h('option', { value: x.orig }, '改成 ' + (x.name || x.orig)))),
      h('button', { type: 'button', class: 'btn ghost sm', onclick: () => { o.del = false; draw(); } }, '不刪了'));
    return h('div', { class: 'opt-row' },
      colorSelect(o.color, c => { o.color = c; }),
      h('input', { type: 'text', value: o.name, placeholder: '名稱', 'aria-label': '選項名稱', oninput: e => { o.name = e.target.value.trim(); } }),
      h('span', { class: 'muted small opt-n' }, n ? `${n} ${T.unit}` : ''),
      h('button', { type: 'button', class: 'btn icon', title: '上移', disabled: i === 0, onclick: () => { list.splice(i - 1, 0, list.splice(i, 1)[0]); draw(); } }, '↑'),
      h('button', { type: 'button', class: 'btn icon', title: '刪除', onclick: () => {
        if (n) { o.del = true; o.to = ''; } else list.splice(i, 1);
        for (const x of list) if (x.del && x.to === o.orig) x.to = '';
        draw();
      } }, '✕'));
  }), h('button', { type: 'button', class: 'btn ghost sm', onclick: () => { list.push({ name: '', color: 'default' }); draw(); [...el.querySelectorAll('input[type=text]')].pop().focus(); } }, '＋ 新增' + LIST_NAMES[k]));
  draw();
  return { k, el, read: () => list };
}
function applyOptions(editors) {
  const s = store.settings, options = { ...s.options }, optionColors = { ...s.optionColors }, optionAlias = { ...s.optionAlias }, maps = {};
  for (const { k, read } of editors) {
    const list = read(), keep = list.filter(o => !o.del && (o.name || o.orig)).map(o => ({ ...o, name: o.name || o.orig }));
    const now = new Map(keep.filter(o => o.orig).map(o => [o.orig, o.name])), map = maps[k] = new Map();
    for (const v of opts(k)) { const o = list.find(x => x.orig === v); const to = now.get(v) ?? (o && o.to ? now.get(o.to) : '') ?? ''; if (to !== v) map.set(v, to); }
    const names = [...new Set(keep.map(o => o.name))];
    const alias = {};
    for (const [a, b] of Object.entries(aliasMap(k))) { const to = now.get(b); if (to && to !== a) alias[a] = to; }
    for (const [a, b] of now) if (a !== b && !Object.values(aliasMap(k)).includes(a)) alias[a] = b;
    options[k] = names; optionAlias[k] = alias;
    optionColors[k] = Object.fromEntries([...keep].reverse().map(o => [o.name, o.color]));
  }
  const change = it => {
    let next = null;
    for (const [k, map] of Object.entries(maps)) {
      if (!map.size) continue;
      if (k === 'tags') { if ((it.tags || []).some(t => map.has(t))) (next ||= { ...it }).tags = [...new Set(it.tags.map(t => map.has(t) ? map.get(t) : t).filter(Boolean))]; }
      else if (map.has(it[k])) { next ||= { ...it }; const to = map.get(it[k]); if (to) next[k] = to; else delete next[k]; }
    }
    return next;
  };
  const items = store.items.map(change).filter(Boolean);
  if (ui.draft) ui.draft = change(ui.draft) || ui.draft;
  for (const key of MULTI_FILTERS) { const map = maps[key === 'tag' ? 'tags' : key]; if (map) ui.filter[key] = [...new Set(ui.filter[key].map(v => map.has(v) ? map.get(v) : v).filter(Boolean))]; }
  LS.set('filter', ui.filter);
  store.setSettings({ options, optionColors, optionAlias });
  store.upsertMany(items, `選項調整（${items.length} ${T.unit}）`, { touch: false });
  return items.length;
}
function openOptions(k) {
  const ed = optionEditor(k);
  openModal(`編輯${LIST_NAMES[k]}`, h('div', {},
    h('p', { class: 'muted' }, `改名會一起更新已經填的${T.thing}。按「儲存」才會生效。`), ed.el,
    h('div', { class: 'row end' }, h('button', { type: 'button', class: 'btn ghost', onclick: closeModal }, '取消'), h('button', { type: 'button', class: 'btn primary', onclick: () => {
      const n = applyOptions([ed]);
      closeModal(); render(); if (ui.editingId) refreshDrawer();
      toast(`${LIST_NAMES[k]}已更新` + (n ? `，一起改了 ${n} ${T.unit}` : ''));
    } }, '儲存'))));
}

function openSettings() {
  if (!store) return openSetup();
  // 編輯中的暫存，按「儲存設定」才寫回
  const draft = {
    tmdbKey: LS.get('tmdbKey', ''),
    people: Object.fromEntries(PERSON_KEYS.map(k => [k, { ...person(k) }])),
    tiers: getTiers().map(t => ({ ...t })),
  };

  // 兩人
  const peopleBox = h('div', { class: 'people-edit' });
  const drawPeople = () => put(peopleBox, PERSON_KEYS.map(k => {
    const p = draft.people[k];
    return h('div', { class: 'person-edit' },
      avatar(p, 'lg'),
      h('div', { class: 'col' },
        h('input', { type: 'text', value: p.name, placeholder: '名字', onchange: e => { p.name = e.target.value.trim() || DEFAULT_PERSON[k]; } }),
        h('div', { class: 'row' },
          h('button', {
            class: 'btn ghost sm', onclick: () => pickFile(async file => {
              try {
                toast('上傳中…');
                p.avatar = await uploadImage(file, `avatars/${k}-${Date.now().toString(36)}.webp`, 256, true, `頭像：${p.name}`);
                drawPeople(); toast('頭像已上傳，按「儲存設定」生效');
              } catch (e) { toast('上傳失敗：' + e.message); }
            }),
          }, '上傳頭像'),
          p.avatar ? h('button', { class: 'btn ghost sm', onclick: () => { p.avatar = ''; drawPeople(); } }, '移除') : null)));
  }));
  drawPeople();

  // Tier
  const tierBox = h('div', { class: 'tier-edit' });
  const drawTiers = () => {
    draft.tiers.sort((a, b) => b.min - a.min);
    put(tierBox,
      h('div', { class: 'te-row te-head' }, h('span', {}, '顏色'), h('span', {}, '名稱'), h('span', {}, '說明'), h('span', {}, '最低分'), h('span', {}, '')),
      draft.tiers.map((t, i) => {
        const last = i === draft.tiers.length - 1;
        return h('div', { class: 'te-row' },
          h('input', { type: 'color', value: t.color, oninput: e => { t.color = e.target.value; } }),
          h('input', { type: 'text', value: t.label, onchange: e => { t.label = e.target.value.trim() || '?'; } }),
          h('input', { type: 'text', value: t.desc || '', onchange: e => { t.desc = e.target.value.trim(); } }),
          last ? h('span', { class: 'muted' }, '其餘')
            : h('input', { type: 'number', step: 0.5, min: 0, max: 10, value: t.min, onchange: e => { t.min = Number(e.target.value); drawTiers(); } }),
          h('button', { class: 'btn icon', title: '刪除這一級', disabled: draft.tiers.length <= 2, onclick: () => { draft.tiers.splice(i, 1); drawTiers(); } }, '✕'));
      }),
      h('div', { class: 'row' },
        h('button', { class: 'btn ghost sm', onclick: () => { draft.tiers.push({ label: '新', desc: '', min: 0, color: '#888888' }); drawTiers(); } }, '＋ 新增一級'),
        h('button', { class: 'btn ghost sm', onclick: () => { draft.tiers = DEFAULT_TIERS.map(t => ({ ...t })); drawTiers(); } }, '恢復預設')));
  };
  drawTiers();

  // 選項清單（含顏色）
  const editors = Object.keys(LIST_NAMES).map(optionEditor);
  const listBoxes = editors.map(e => h('details', { class: 'opt-group' }, h('summary', {}, LIST_NAMES[e.k], h('span', { class: 'muted' }, ` （${opts(e.k).length}）`)), e.el));

  const siteTitle = h('input', { type: 'text', value: common().siteTitle || 'Our Media List', maxlength: 40 });
  const ytKey = h('input', { type: 'password', value: LS.get('ytKey', ''), placeholder: 'YouTube Data API v3 金鑰', autocomplete: 'off' });
  const steamMin = h('input', { type: 'number', min: 0, step: 0.5, value: steamMinHours(), class: 'num-s' });
  const steamAuto = h('input', { type: 'checkbox', checked: !!store.settings.steamAuto });
  const steamDates = h('input', { type: 'checkbox', checked: !!store.settings.steamDates });
  const steamLib = h('input', { type: 'checkbox', checked: !!store.settings.steamLibrary });
  const autoplay = h('input', { type: 'checkbox', checked: LS.get('autoplay', true) });
  const ytPremium = h('input', { type: 'checkbox', checked: LS.get('ytPremium', false) });
  const tmdb = h('input', { type: 'password', value: draft.tmdbKey, placeholder: 'TMDB API Key（v3）或 Read Access Token', autocomplete: 'off', onchange: e => { draft.tmdbKey = e.target.value.trim(); } });

  const save = () => {
    applyOptions(editors);
    const people = Object.fromEntries(PERSON_KEYS.map(k => [k, { name: draft.people[k].name, avatar: draft.people[k].avatar || '' }]));
    if (!GAME) LS.set('tmdbKey', tmdb.value.trim());
    LS.set('ytKey', ytKey.value.trim());
    LS.set('autoplay', autoplay.checked);
    LS.set('ytPremium', ytPremium.checked);
    if (GAME) {
      const was = !!store.settings.steamLibrary, dates0 = !!store.settings.steamDates;
      const hrs = Math.max(0, Number(steamMin.value) || 0), min0 = steamMinHours();
      store.setSettings({ steamLibrary: steamLib.checked, steamDates: steamDates.checked, steamMinHours: hrs, ...((steamAuto.checked || store.settings.steamAuto !== undefined) && { steamAuto: steamAuto.checked }) });
      if (was !== steamLib.checked || dates0 !== steamDates.checked || (steamLib.checked && hrs !== min0)) requestSteam();
      else autoAddSteam();
    }
    else store.setSettings({ siteTitle: siteTitle.value.trim() || 'Our Media List', tmdbKey: undefined, people, tiers: draft.tiers.map(({ label, desc, min, color }) => ({ label, desc, min, color })) });
    closeModal(); render(); if (ui.editingId) refreshDrawer(); toast('設定已儲存');
  };

  openModal('設定', h('div', { class: 'settings' },
    h('h4', {}, '外觀'), themeSettings(),
    GAME ? h('p', { class: 'muted' }, '網站名稱、頭像、Tier 分級和影視頁共用，請到影視頁的設定修改。') : [
      h('h4', {}, '網站名稱'), siteTitle,
      h('h4', {}, '我們'), peopleBox,
      h('h4', {}, 'Tier 分級'), h('p', { class: 'muted' }, '評分 ≥ 最低分就歸到那一級，由高到低判斷。'), tierBox],
    h('h4', {}, '選項與顏色'), h('p', { class: 'muted' }, '點開各類別修改名稱、顏色、順序。改名會一起更新已填的資料。'), listBoxes,
    GAME ? [h('h4', {}, 'Steam'),
      h('p', {}, steamInfo(), steam.error ? h('span', { class: 'yt-err' }, ' ⚠ ' + (STEAM_ERR[steam.error] || steam.error)) : ''),
      h('p', { class: 'muted' }, '時數和成就每 6 小時自動更新，也可以按篩選列的「↻ Steam」立即更新。金鑰放在資料 repo 的 Settings → Secrets and variables → Actions（STEAM_API_KEY、STEAM_ID），不要填在這裡。'),
      steamImported() ? null : h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn ghost sm', onclick: openSteamImport }, '從 Steam 批次匯入…')),
      h('label', { class: 'blind-opt' }, steamLib, ' 遊戲庫清單：新增遊戲時可以直接從我的遊戲庫挑'),
      h('label', { class: 'blind-opt' }, steamAuto, ' 自動加入新遊戲：玩到下面的時數就加進清單（匯入時沒勾的、刪掉的不會再加）'),
      h('label', { class: 'blind-opt' }, '只抓玩過 ', steamMin, ' 小時以上的遊戲'),
      h('label', { class: 'blind-opt' }, steamDates, ' 遊玩日期：自動抓第一次和最近一次遊玩的日期（只有日期，沒有幾點；會公開，之後關掉也還留在歷史紀錄）'),
      h('p', { class: 'muted' }, '遊戲庫清單打開後，達到時數的遊戲名稱和時數會寫進公開的資料 repo，任何人都看得到，之後關掉也還留在歷史紀錄。自動加入需要這份清單。不想公開的遊戲，請先把 Steam 編號加進 Secrets 的 STEAM_EXCLUDE（多個用逗號分開）再打開。'),
      steamImported() ? h('p', { class: 'small' }, h('a', { href: '#', class: 'muted', onclick: e => { e.preventDefault(); openSteamImport(); } }, '再次批次匯入（只會列出還沒加入的遊戲）')) : null] : [h('h4', {}, '自動查詢'),
    h('label', { class: 'field' }, h('span', { class: 'flabel' }, 'TMDB 金鑰（只存在這台裝置；資料 repo 是公開的，金鑰不放那裡）'), tmdb),
    h('p', { class: 'muted' }, '到 themoviedb.org 註冊 → Settings → API 申請。沒填也能查動畫（AniList）。')],
    h('h4', {}, '主題曲'),
    h('label', { class: 'blind-opt' }, autoplay, ' 打開作品時自動播放主題曲（只存在這台裝置；手機瀏覽器可能會擋，要自己按播放；Spotify 的歌一律要自己按）'),
    h('label', { class: 'blind-opt' }, ytPremium, ' 我有 YouTube Premium（只存在這台裝置；這個瀏覽器要登入 YouTube，播放主題曲就不會有廣告）'),
    h('label', { class: 'field' }, h('span', { class: 'flabel' }, 'YouTube 金鑰（選填，只存在這台裝置）'), ytKey),
    h('p', { class: 'muted' }, '填了之後「🔍 找主題曲」可以直接列出 YouTube 搜尋結果。申請：Google Cloud Console → 建立專案 → 啟用「YouTube Data API v3」→ 憑證 → 建立 API 金鑰（建議把金鑰限制在這個網站網址）。沒填也能用，會改開 YouTube 搜尋頁。'),
    h('div', { class: 'row end sticky-save' }, h('button', { class: 'btn ghost', onclick: closeModal }, '取消'), h('button', { class: 'btn primary', onclick: save }, '儲存設定')),
    h('h4', {}, '資料'),
    h('div', { class: 'row' },
      h('button', { class: 'btn ghost sm', onclick: exportJSON }, '下載備份（JSON）'),
      h('button', { class: 'btn ghost sm', onclick: () => openSetup() }, '更換 token / repo'),
      h('button', { class: 'btn ghost sm', onclick: async () => { if ('caches' in window) await caches.delete('ml-covers-v1'); location.reload(); } }, '清除圖片快取')),
    h('p', { class: 'muted' }, `資料 repo：${store.repo}　共 ${store.items.length} ${T.unit}　Token 到期日：${cfg.expires || '未填'}`),
    h('p', { class: 'muted' }, `網頁版本 v${APP_VERSION}　`, h('a', { href: 'https://github.com/alex86106pig/media-list/blob/main/CHANGELOG.md', target: '_blank', rel: 'noopener' }, '更新紀錄'))));
}

function exportJSON() {
  const blob = new Blob([JSON.stringify(store.data, null, 1)], { type: 'application/json' });
  const a = h('a', { href: URL.createObjectURL(blob), download: `${GAME ? 'game' : 'media'}-list-${todayISO()}.json` });
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

boot();
