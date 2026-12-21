import { h, debounce, isNum, hours, DEFAULT_TIERS, setTiers, getTiers, tierOf, tierBadge, scoreRing, scoreView, todayISO, premiereKey, ymLabel, uid, safeHttpUrl, COLOR_NAMES, autoColor } from './util.js';
import { Store } from './store.js';
import { initCovers, coverEl, imgEl } from './covers.js';
import * as lookup from './lookup.js';

// ---------------- 預設選項（沿用 Notion） ----------------
const DEFAULT_OPTIONS = {
  status: ['超想看', '想看', '考慮看', '想推坑', '觀看中', '棄坑中', '已看完'],
  origin: ['日本', '歐美', '韓國', '台灣', '中國', '印度'],
  category: ['動畫', '劇', '實境秀', '動畫電影', '電影'],
  popularity: ['霸權', '有名', '普通', '冷門'],
  tags: ['熱血', '奇幻', '運動', '劇情', '日常', '戀愛', '搞笑', '洋蔥', '治癒', '致鬱', '溫腥', '戰鬥', '音樂', '異世界', '經費', '懸疑', '勵志', '實境', '英雄', '恐怖', '血腥'],
};
const LIST_NAMES = { status: '狀態', category: '類別', origin: '產地', popularity: '熱度', tags: '標籤' };
const MOVIE_CATS = ['電影', '動畫電影'];
const PERSON_KEYS = ['xu', 'zhu'];
const DEFAULT_PERSON = { xu: '許', zhu: '朱' };

// 表格欄位；label 可以是函式（人名會變）
const COLUMNS = [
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
  { key: 'startDate', label: '觀看日期', w: 100 },
  { key: 'endDate', label: '看完日期', w: 100 },
  { key: 'notes', label: '備註', w: 200 },
];
const DEFAULT_HIDDEN = ['minutes', 'notes', 'xuTier', 'zhuTier'];

// 卡片型檢視（看板、封面牆、回憶錄）可選的欄位
const CARD_FIELDS = [
  { key: 'status', label: '狀態' }, { key: 'category', label: '類別' }, { key: 'origin', label: '產地' },
  { key: 'popularity', label: '熱度' }, { key: 'season', label: '季度' }, { key: 'premiere', label: '首播日' },
  { key: 'episodes', label: '集數' }, { key: 'hours', label: '總時數' }, { key: 'startDate', label: '觀看日期' },
  { key: 'endDate', label: '看完日期' }, { key: 'tags', label: '標籤' },
  { key: 'xuScore', label: () => pname('xu') + '評分' }, { key: 'zhuScore', label: () => pname('zhu') + '評分' },
  { key: 'xuNote', label: () => pname('xu') + '的簡評' }, { key: 'zhuNote', label: () => pname('zhu') + '的簡評' },
  { key: 'notes', label: '備註' },
];
const DEFAULT_CARD_FIELDS = {
  board: ['category', 'origin', 'season', 'xuScore', 'zhuScore'],
  gallery: ['status', 'category', 'season', 'xuScore', 'zhuScore'],
  timeline: ['category', 'xuScore', 'zhuScore', 'xuNote', 'zhuNote'],
  tier: ['title'],
};
const labelOf = f => typeof f.label === 'function' ? f.label() : f.label;

const VIEWS = [
  { key: 'table', label: '表格' },
  { key: 'board', label: '看板' },
  { key: 'gallery', label: '封面牆' },
  { key: 'tier', label: 'Tier List' },
  { key: 'timeline', label: '回憶錄' },
];

// ---------------- 狀態 ----------------
const LS = {
  get: (k, d) => { try { const v = JSON.parse(localStorage.getItem('ml.' + k)); return v ?? d; } catch { return d; } },
  set: (k, v) => localStorage.setItem('ml.' + k, JSON.stringify(v)),
};
const ui = {
  view: LS.get('view', 'table'),
  filter: LS.get('filter', { q: '', status: [], category: '', origin: '', tag: '' }),
  tierPerson: LS.get('tierPerson', 'xu'),
  tierScope: LS.get('tierScope', 'all'),
  boardGroup: LS.get('boardGroup', 'status'),
  editingId: null,
};
let cfg = LS.get('cfg', { token: '', repo: 'alex86106pig/media-list-data' });
const params = new URLSearchParams(location.search);
const APP_VERSION = document.querySelector('meta[name="version"]')?.content || '?';
const LOCAL_MODE = params.has('local');
// 沒有 token = 訪客唯讀；?readonly 可強制用唯讀畫面看（測試用）
const READONLY = params.has('readonly') || (!LOCAL_MODE && !cfg.token);

// ---- 檢視設定（排序、顯示欄位）：這台裝置的自訂 > 共用預設（存在資料檔，所有人含唯讀訪客）> 內建 ----
const VIEW_NAMES = { table: '表格', board: '看板', gallery: '封面牆', timeline: '回憶錄' };
const BUILTIN_VIEW = {
  table: { sort: [{ key: 'updatedAt', dir: -1 }], hidden: DEFAULT_HIDDEN, colW: {} },
  board: { sort: [{ key: 'updatedAt', dir: -1 }], fields: DEFAULT_CARD_FIELDS.board },
  gallery: { sort: [{ key: 'updatedAt', dir: -1 }], fields: DEFAULT_CARD_FIELDS.gallery, cardW: 160, layout: 'v' },
  timeline: { fields: DEFAULT_CARD_FIELDS.timeline },
};
const normSort = v => (Array.isArray(v) ? v : v && v.key ? [v] : []).filter(x => x && x.key).map(x => ({ key: x.key, dir: x.dir < 0 ? -1 : 1 }));
(function migrateViewPrefs() {   // 舊版存在本機的排序／欄位 → 新格式（只做一次）
  if (LS.get('viewMigrated', false)) return;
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
const sharedView = v => (store && store.settings.viewDefaults && store.settings.viewDefaults[v]) || {};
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
  const s = (store && store.settings.people && store.settings.people[key]) || {};
  return { key, name: s.name || DEFAULT_PERSON[key], avatar: s.avatar || '' };
};
const people = () => PERSON_KEYS.map(person);
const pname = key => person(key).name;
const avatar = (p, size = 'sm') => imgEl(p.avatar, 'avatar ' + size, p.name.slice(0, 1));

// 防偷看：自己還沒評分的作品，先遮住對方的評分與簡評（只是畫面遮罩，不是加密）
const me = () => { if (READONLY) return null; const m = LS.get('me', null); return PERSON_KEYS.includes(m) ? m : null; };
const blindOn = () => !!me() && !LS.get('blindOff', false);
const peekSet = new Set(LS.get('peek', []));
function isHidden(it, key) {
  if (!blindOn() || key === me()) return false;
  if (isNum(it[me() + 'Score'])) return false;
  return !peekSet.has(it.id);
}
// 待評分：我還沒評，且已看完或對方已經評了
const isTodo = it => { const m = me(); if (!m || isNum(it[m + 'Score'])) return false; return it.status === '已看完' || PERSON_KEYS.some(k => k !== m && isNum(it[k + 'Score'])); };
function peek(id) { peekSet.add(id); LS.set('peek', [...peekSet]); }
const ownerOf = k => PERSON_KEYS.find(p => k.startsWith(p));
const orderedPeople = () => { const m = me(); return m ? [person(m), ...people().filter(p => p.key !== m)] : people(); };
const lockTag = (p, text = '已評') => h('span', { class: 'locked', title: `你還沒評分，先隱藏${p.name}的評分與簡評` }, avatar(p, 'xs'), '🔒 ' + text);

// 顏色
const colorOf = (list, v) => (store.settings.optionColors && store.settings.optionColors[list] && store.settings.optionColors[list][v]) || autoColor(v);
const optPill = (list, v) => v ? h('span', { class: 'pill c-' + colorOf(list, v) }, v) : null;

// ---------------- 啟動 ----------------
async function boot() {
  buildChrome();
  document.body.classList.toggle('readonly', READONLY);
  store = new Store({ token: READONLY ? '' : cfg.token, repo: LOCAL_MODE ? 'local-test' : cfg.repo, mode: LOCAL_MODE ? 'local' : READONLY ? 'public' : 'github' });
  initCovers(store);
  store.onStatus = setSync;
  store.onRemoteChange = () => { render(); if (ui.editingId) refreshDrawer(); };
  if (store.loadCache()) render();
  else renderEmpty('載入中…');
  try {
    setSync('loading');
    await store.load();
    setSync(READONLY ? 'readonly' : LOCAL_MODE ? 'local' : 'ok');
    render();
    if (!READONLY && LS.get('me', undefined) === undefined) openWhoAmI(true);
  } catch (e) {
    setSync('error', e);
    if (READONLY) toast('讀取失敗：資料 repo 可能還沒公開');
    else if (e.status === 401 || e.status === 404) { toast(`讀取失敗（${e.status}）：請檢查 token 與 repo 名稱`); openSetup(); }
    else toast('讀取失敗，顯示上次的快取資料');
  }
  window.addEventListener('focus', debounce(() => store.refreshIfChanged().then(c => c && toast('已載入對方的更新')).catch(() => {}), 500));
  window.addEventListener('beforeunload', e => { if (store.changed.size || store.settingsChanged) { store.save(); e.preventDefault(); e.returnValue = ''; } });
}

function buildChrome() {
  $('#brand').title = READONLY ? '' : '名稱可在設定修改';
  if (!$('#appVer')) $('#brand').append(h('small', { id: 'appVer', class: 'ver', title: '網頁版本' }, 'v' + APP_VERSION));
  const tabs = $('#viewTabs');
  tabs.replaceChildren(...VIEWS.map(v => h('button', {
    class: 'tab' + (ui.view === v.key ? ' active' : ''), dataset: { view: v.key },
    onclick: () => { ui.view = v.key; LS.set('view', v.key); buildChrome(); render(); },
  }, v.label)));
  $('#btnSettings').onclick = () => READONLY ? openSetup() : openSettings();
  $('#btnMe').onclick = () => store ? openWhoAmI(false) : openSetup();
  if (READONLY) { $('#btnSettings').textContent = '🔑 編輯'; $('#btnSettings').title = '輸入 token 開始編輯'; $('#btnSettings').classList.remove('icon'); $('#btnSettings').classList.add('ghost', 'sm'); }
  $('#quickAdd').onsubmit = onQuickAdd;
  $('#backdrop').onclick = closeDrawer;
  document.onkeydown = e => {
    if (e.key === 'Escape') { if ($('#modalHost').childElementCount) closeModal(); else closeDrawer(); }
    if (e.key === '/' && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) { e.preventDefault(); $('#fSearch')?.focus(); }
  };
}

function fillStatusSelect() {
  const sel = $('#qaStatus');
  const keep = sel.value || LS.get('qaStatus', '想看');
  sel.replaceChildren(...opts('status').map(s => h('option', { value: s }, s)));
  sel.value = opts('status').includes(keep) ? keep : opts('status')[0];
  sel.onchange = () => LS.set('qaStatus', sel.value);
}

function setSync(state, err) {
  const el = $('#syncStatus');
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
    if (f.status.length && !f.status.includes(it.status)) return false;
    if (f.category && it.category !== f.category) return false;
    if (f.origin && it.origin !== f.origin) return false;
    if (f.tag && !(it.tags || []).includes(f.tag)) return false;
    if (f.todo && me() && !isTodo(it)) return false;
    if (q) {
      const notes = PERSON_KEYS.filter(k => !isHidden(it, k)).map(k => it[k + 'Note']);
      const hay = [it.title, ...notes, it.notes, it.season, ...(it.tags || [])].join(' ').toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

function sortVal(it, key) {
  if (/^(xu|zhu)(Score|Tier|Note)$/.test(key) && isHidden(it, ownerOf(key))) return null;   // 遮住的不參與排序，免得從順序猜到
  switch (key) {
    case 'hours': return hours(it) ?? null;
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
      READONLY ? '' : '按「存成所有人的預設」後，所有人（包含用網址打開的唯讀訪客）都會用這個設定；各自之後再改只影響自己的裝置。'),
    h('div', { class: 'row end' },
      custom ? h('button', { class: 'btn ghost sm', onclick: () => { keys.forEach(x => setViewLocal(view, x, undefined)); renderMain(); rerender(); } }, '恢復共用預設') : null,
      READONLY ? null : h('button', { class: 'btn primary sm', onclick: () => { saveShared(view, keys); renderMain(); rerender(); } }, '存成所有人的預設')),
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
  const sel = (key, label, list) => h('select', { class: 'fsel' + (f[key] ? ' on' : ''), value: f[key], onchange: e => { f[key] = e.target.value; save(); } },
    h('option', { value: '' }, label), list.map(v => h('option', { value: v }, v)));
  const chips = opts('status').map(s => h('button', {
    class: `chip c-${colorOf('status', s)}` + (f.status.includes(s) ? ' on' : ''),
    onclick: () => { f.status = f.status.includes(s) ? f.status.filter(x => x !== s) : [...f.status, s]; save(); },
  }, s));
  const search = h('input', {
    id: 'fSearch', type: 'search', placeholder: '搜尋名稱、簡評、標籤（/）', value: f.q,
    oninput: debounce(e => { f.q = e.target.value; LS.set('filter', f); renderMain(); updateCount(); }, 150),
  });
  const any = f.q || f.status.length || f.category || f.origin || f.tag || f.todo;
  const m = me();
  const todoN = m ? store.items.filter(isTodo).length : 0;
  const todo = m ? h('button', {
    class: 'chip todo' + (f.todo ? ' on' : ''), title: '已看完或對方已評、但我還沒評分',
    onclick: () => { f.todo = !f.todo; save(); },
  }, `✍ ${pname(m)}待評分 ${todoN}`) : null;
  // 手機上：搜尋 + 「篩選」按鈕常駐，其餘收進 .fmore，點按鈕才展開
  const nActive = f.status.length + ['category', 'origin', 'tag', 'todo'].filter(k => f[k]).length;
  const fbox = $('#filters');
  fbox.classList.toggle('open', !!ui.filtersOpen);
  put(fbox,
    search,
    h('button', { class: 'btn ghost sm fbtn' + (nActive ? ' on' : ''), onclick: () => { ui.filtersOpen = !ui.filtersOpen; fbox.classList.toggle('open', ui.filtersOpen); } },
      '篩選', nActive ? ` (${nActive})` : '', ' ▾'),
    h('div', { class: 'fmore' },
      todo,
      h('div', { class: 'chips' }, chips),
      sel('category', '全部類別', opts('category')),
      sel('origin', '全部產地', opts('origin')),
      sel('tag', '全部標籤', opts('tags')),
      any ? h('button', { class: 'btn ghost sm', onclick: () => { ui.filter = { q: '', status: [], category: '', origin: '', tag: '', todo: false }; LS.set('filter', ui.filter); render(); } }, '清除篩選') : null),
    h('span', { class: 'count', id: 'fCount' }, `${filtered().length} / ${store.items.length} 部`),
  );
}
function updateCount() { const c = $('#fCount'); if (c) c.textContent = `${filtered().length} / ${store.items.length} 部`; }

// ---------------- 主畫面 ----------------
function render() {
  if (!store) return;
  setTiers(store.settings.tiers);
  const title = store.settings.siteTitle || 'Our Media List';
  $('#brandText').textContent = title; document.title = title;
  fillStatusSelect();
  const m = me();
  if (READONLY) $('#btnMe').hidden = true;
  else put($('#btnMe'), m ? [avatar(person(m), 'xs'), person(m).name, blindOn() ? ' 🔒' : ''] : '我是誰？');
  renderFilters();
  renderMain();
}
function renderMain() {
  const main = $('#main');
  main.className = 'view-' + ui.view;
  const fn = { table: renderTable, board: renderBoard, gallery: renderGallery, tier: renderTier, timeline: renderTimeline }[ui.view] || renderTable;
  main.replaceChildren(fn());
}
function renderEmpty(msg) { $('#main').replaceChildren(h('div', { class: 'empty' }, msg)); }

const fieldsBtn = view => h('button', { class: 'btn ghost sm fields-btn', onclick: () => openFieldPicker(view) }, '⚙ 顯示設定', isCustom(view, DISPLAY_KEYS[view]) ? ' •' : '');

// 卡片內容：依該檢視設定的欄位組出來
function cardBody(it, keys) {
  const meta = []; const scores = []; const notes = []; let tags = null;
  for (const k of keys) {
    switch (k) {
      case 'status': case 'category': case 'origin': case 'popularity': { const p = optPill(k, it[k]); if (p) meta.push(p); break; }
      case 'season': case 'premiere': if (it[k]) meta.push(h('span', { class: 'meta-t' }, it[k])); break;
      case 'episodes': if (isNum(it.episodes)) meta.push(h('span', { class: 'meta-t' }, it.episodes + ' 集')); break;
      case 'hours': { const v = hours(it); if (v != null) meta.push(h('span', { class: 'meta-t' }, v + ' 小時')); break; }
      case 'startDate': if (it.startDate) meta.push(h('span', { class: 'meta-t' }, '開始 ' + it.startDate)); break;
      case 'endDate': if (it.endDate) meta.push(h('span', { class: 'meta-t' }, '看完 ' + it.endDate)); break;
      case 'tags': if (it.tags && it.tags.length) tags = h('div', { class: 'tags' }, it.tags.map(t => optPill('tags', t))); break;
      case 'xuScore': case 'zhuScore': {
        if (!isNum(it[k])) break;
        const p = person(ownerOf(k));
        if (isHidden(it, p.key)) { scores.push(lockTag(p)); break; }
        scores.push(h('span', { class: 'score' }, avatar(p, 'xs'), scoreView(it[k], 26)));
        break;
      }
      case 'xuNote': case 'zhuNote': {
        if (!it[k]) break;
        const p = person(ownerOf(k));
        notes.push(isHidden(it, p.key)
          ? h('div', { class: 'quote' }, avatar(p, 'xs'), h('span', { class: 'locked' }, '🔒 簡評先隱藏'))
          : quoteEl(avatar(p, 'xs'), it[k]));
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
    rows.length ? null : h('div', { class: 'empty' }, '沒有符合的作品'));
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
      h('div', { class: 'meta' }, optPill('status', it.status), optPill('category', it.category), it.season ? h('span', { class: 'meta-t' }, it.season) : null),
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
  return h('div', { class: 'table-view' }, toolbar, wrap, rows.length ? null : h('div', { class: 'empty' }, '沒有符合的作品'));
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
      }, h('option', { value: '' }, '—'), opts('status').map(s => h('option', { value: s }, s)));
      case 'category': case 'origin': case 'popularity': return optPill(c.key, it[c.key]) || '';
      case 'tags': return h('span', { class: 'tags' }, (it.tags || []).map(t => optPill('tags', t)));
      case 'hours': { const v = hours(it); return v == null ? '' : v + ' h'; }
      case 'xuScore': case 'zhuScore': case 'xuTier': case 'zhuTier': {
        const pk = ownerOf(c.key); const sc = it[pk + 'Score'];
        if (!isNum(sc)) return '';
        if (isHidden(it, pk)) return h('span', { class: 'locked' }, '🔒');
        return c.key.endsWith('Tier') ? tierBadge(sc) : scoreView(sc, 30);
      }
      case 'xuNote': case 'zhuNote':
        if (!it[c.key]) return '';
        return isHidden(it, ownerOf(c.key)) ? h('span', { class: 'locked' }, '🔒 先隱藏') : it[c.key];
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

// ----- 看板（拖曳換狀態） -----
function renderBoard() {
  const group = ui.boardGroup;
  const groups = opts(group);
  const list = sorted(filtered(), curSort('board'));
  const keys = cardFields('board');
  const cols = [...groups, ''].map(g => {
    const items = list.filter(it => (it[group] || '') === g);
    if (g === '' && !items.length) return null;
    const col = h('div', { class: 'bcol' + (g ? ' c-' + colorOf(group, g) : ''), dataset: { group: g } },
      h('div', { class: 'bhead' }, g ? optPill(group, g) : h('b', { class: 'muted' }, '未分類'), h('span', {}, items.length)),
      h('div', { class: 'bcards' }, items.map(it => boardCard(it, keys, group))));
    col.addEventListener('dragover', e => { e.preventDefault(); col.classList.add('over'); });
    col.addEventListener('dragleave', () => col.classList.remove('over'));
    col.addEventListener('drop', e => {
      e.preventDefault(); col.classList.remove('over');
      if (READONLY) return;
      const it = store.items.find(x => x.id === e.dataTransfer.getData('text/plain'));
      if (!it || (it[group] || '') === g) return;
      if (group === 'status') applyStatus(it, g);
      else { store.upsert({ ...it, [group]: g }); renderMain(); }
    });
    return col;
  });
  const toolbar = h('div', { class: 'view-toolbar' },
    h('span', {}, '分組：'),
    ['status', 'category', 'origin', 'popularity'].map(k => h('button', {
      class: 'btn sm ' + (group === k ? 'primary' : 'ghost'),
      onclick: () => { ui.boardGroup = k; LS.set('boardGroup', k); renderMain(); },
    }, LIST_NAMES[k])),
    h('span', { class: 'sep' }), sortBtn('board'), fieldsBtn('board'),
    READONLY ? null : h('span', { class: 'hint' }, isMobile() ? '用卡片下方的選單換欄' : '拖曳卡片可直接改分組'));
  return h('div', { class: 'board-view' }, toolbar, h('div', { class: 'board' }, cols));
}

function boardCard(it, keys, group) {
  // 手機不能拖曳：卡片上放一個下拉選單直接換欄
  const move = h('select', {
    class: 'bmove', value: it[group] || '', title: '移到…',
    onclick: e => e.stopPropagation(),
    onchange: e => { e.stopPropagation(); const v = e.target.value; if (group === 'status') applyStatus(it, v); else { store.upsert({ ...it, [group]: v }); renderMain(); } },
  }, h('option', { value: '' }, '未分類'), opts(group).map(g => h('option', { value: g }, g)));
  const el = h('div', { class: 'bcard', draggable: READONLY ? null : 'true', onclick: () => openDrawer(it.id) },
    coverEl(it, 'mini'),
    h('div', { class: 'bmeta' }, h('div', { class: 'btitle' }, it.title), cardBody(it, keys), READONLY ? null : move));
  el.addEventListener('dragstart', e => { e.dataTransfer.setData('text/plain', it.id); el.classList.add('dragging'); });
  el.addEventListener('dragend', () => el.classList.remove('dragging'));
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
  const grid = h('div', { class: 'gallery ' + layout, style: { '--cw': cw + 'px' } }, list.map(it => h('div', { class: 'gcard', onclick: () => openDrawer(it.id) },
    coverEl(it, 'poster'),
    h('div', { class: 'gmeta' }, h('div', { class: 'gtitle' }, it.title), cardBody(it, keys)))));
  return h('div', { class: 'gallery-view' }, h('div', { class: 'view-toolbar' }, sortBtn('gallery'), fieldsBtn('gallery'), h('span', { class: 'sep' }), galleryControls(() => {})), grid, list.length ? null : h('div', { class: 'empty' }, '沒有符合的作品'));
}

// ----- Tier List -----
function renderTier() {
  const p = ui.tierPerson;
  const key = p + 'Score';
  const scope = ui.tierScope;
  const tiers = getTiers();
  const list = filtered().filter(it => scope === 'all' ? true : scope === 'movie' ? MOVIE_CATS.includes(it.category) : !MOVIE_CATS.includes(it.category));
  const rated = list.filter(it => isNum(it[key]) && !isHidden(it, p)).sort((a, b) => b[key] - a[key]);
  const hiddenCount = list.filter(it => isNum(it[key]) && isHidden(it, p)).length;
  const unrated = list.filter(it => !isNum(it[key]) && it.status === '已看完');
  const rule = tiers.map((t, i) => i === tiers.length - 1 ? `其餘 ${t.label}` : `≥${t.min} ${t.label}`).join('、');
  const toolbar = h('div', { class: 'view-toolbar' },
    people().map(pp => h('button', { class: 'btn sm person-btn ' + (p === pp.key ? 'primary' : 'ghost'), onclick: () => { ui.tierPerson = pp.key; LS.set('tierPerson', pp.key); renderMain(); } }, avatar(pp, 'xs'), pp.name + '的')),
    h('span', { class: 'sep' }),
    [['all', '全部'], ['series', '影集・動畫'], ['movie', '電影']].map(([k, l]) => h('button', { class: 'btn sm ' + (scope === k ? 'primary' : 'ghost'), onclick: () => { ui.tierScope = k; LS.set('tierScope', k); renderMain(); } }, l)),
    h('span', { class: 'hint' }, `分級：${rule}（可在設定修改）`));
  const rows = tiers.map(t => {
    const items = rated.filter(it => tierOf(it[key]) === t);
    return h('div', { class: 'tier-row' },
      h('div', { class: 'tier-label', style: { background: t.color } }, h('b', {}, t.label), t.desc ? h('small', {}, t.desc) : null),
      h('div', { class: 'tier-items' }, items.length ? items.map(it => h('div', { class: 'tier-item', title: `${it.title}（${it[key]}）`, onclick: () => openDrawer(it.id) },
        coverEl(it, 'poster'), h('span', { class: 'tier-score' }, scoreRing(it[key], 30)), h('div', { class: 'tier-name' }, it.title))) : h('span', { class: 'muted' }, '—')));
  });
  const hiddenNote = hiddenCount ? h('div', { class: 'note-box lock-note' },
    `🔒 還有 ${hiddenCount} 部${pname(p)}評過、但你（${pname(me())}）還沒評分的作品，先不顯示。`,
    h('button', { class: 'btn ghost sm', onclick: () => { ui.filter.todo = true; LS.set('filter', ui.filter); render(); } }, '去補評分')) : null;
  return h('div', { class: 'tier-view' }, toolbar, hiddenNote, h('div', { class: 'tiers' }, rows),
    unrated.length ? h('div', { class: 'unrated' }, h('b', {}, `已看完但${pname(p)}還沒評分（${unrated.length}）：`),
      unrated.map(it => h('button', { class: 'chip', onclick: () => openDrawer(it.id) }, it.title))) : null);
}

// ----- 回憶錄（時間軸） -----
function renderTimeline() {
  const list = filtered().filter(it => it.endDate).sort((a, b) => b.endDate.localeCompare(a.endDate));
  const keys = cardFields('timeline');
  const byYear = new Map();
  for (const it of list) {
    const y = it.endDate.slice(0, 4);
    if (!byYear.has(y)) byYear.set(y, []);
    byYear.get(y).push(it);
  }
  const avg = (arr, k) => { const v = arr.filter(x => !isHidden(x, ownerOf(k))).map(x => x[k]).filter(isNum); return v.length ? (v.reduce((a, b) => a + b, 0) / v.length).toFixed(1) : '—'; };
  const years = [...byYear].map(([y, items]) => {
    const hrs = items.reduce((a, it) => a + (hours(it) || 0), 0);
    const months = new Map();
    for (const it of items) { const m = it.endDate.slice(0, 7); if (!months.has(m)) months.set(m, []); months.get(m).push(it); }
    return h('section', { class: 'year' },
      h('div', { class: 'year-head' }, h('h2', {}, y),
        h('div', { class: 'stats' },
          h('span', {}, h('b', {}, items.length), ' 部'),
          h('span', {}, h('b', {}, Math.round(hrs)), ' 小時'),
          people().map(pp => h('span', { class: 'stat-p' }, avatar(pp, 'xs'), pp.name + '平均 ', h('b', {}, avg(items, pp.key + 'Score')))))),
      [...months].map(([m, its]) => h('div', { class: 'month' },
        h('div', { class: 'month-label' }, h('b', {}, ymLabel(m + '-01')),
          h('div', { class: 'mstats' },
            h('span', {}, its.length + ' 部'),
            (() => { const hm = its.reduce((a, it) => a + (hours(it) || 0), 0); return hm ? h('span', {}, Math.round(hm) + ' 小時') : null; })(),
            people().map(pp => { const v = avg(its, pp.key + 'Score'); return v === '—' ? null : h('span', { class: 'mstat-p' }, avatar(pp, 'xs'), v); }))),
        h('div', { class: 'month-items' }, its.map(it => h('div', { class: 'mem', onclick: () => openDrawer(it.id) },
          coverEl(it, 'poster'),
          h('div', { class: 'mem-meta' },
            h('div', { class: 'gtitle' }, it.title),
            h('div', { class: 'gsub' }, it.endDate.slice(5).replace('-', '/'), it.startDate && it.startDate !== it.endDate ? `（${it.startDate.slice(5).replace('-', '/')} 開始）` : ''),
            cardBody(it, keys))))))));
  });
  return h('div', { class: 'timeline-view' }, h('div', { class: 'view-toolbar flush' }, fieldsBtn('timeline')), years.length ? years : h('div', { class: 'empty' }, '還沒有填「看完日期」的作品'));
}

// ---------------- 新增 / 狀態變更 ----------------
function applyStatus(it, status) {
  if (READONLY) return;
  const next = { ...it, status };
  if (status === '已看完' && !next.endDate) next.endDate = todayISO();
  if (status === '觀看中' && !next.startDate) next.startDate = todayISO();
  store.upsert(next);
  renderMain();
  if (ui.editingId === it.id) refreshDrawer();
}

function onQuickAdd(e) {
  e.preventDefault();
  if (READONLY) return;
  if (!store) return openSetup();
  const title = $('#qaTitle').value.trim();
  if (!title) return;
  const dup = store.items.find(x => x.title === title);
  if (dup && !confirm(`「${title}」已經在清單裡，還要新增一筆嗎？`)) { openDrawer(dup.id); return; }
  const now = new Date().toISOString();
  const item = { id: uid(), title, status: $('#qaStatus').value, tags: [], createdAt: now };
  if (item.status === '已看完') item.endDate = todayISO();
  if (item.status === '觀看中') item.startDate = todayISO();
  store.upsert(item);
  $('#qaTitle').value = '';
  render();
  openDrawer(item.id);
  openLookup(item.id);
}

// ---------------- 編輯面板 ----------------
function openDrawer(id) {
  ui.editingId = id;
  refreshDrawer();
  $('#drawer').classList.add('open');
  $('#drawer').setAttribute('aria-hidden', 'false');
  $('#backdrop').classList.add('show');
}
function closeDrawer() {
  ui.editingId = null;
  $('#drawer').classList.remove('open');
  $('#drawer').setAttribute('aria-hidden', 'true');
  $('#backdrop').classList.remove('show');
}

function refreshDrawer() {
  const it = store.items.find(x => x.id === ui.editingId);
  const d = $('#drawer');
  if (!it) { closeDrawer(); return; }
  if (READONLY) return viewDrawer(it, d);
  const set = (k, v) => {
    const cur = store.items.find(x => x.id === it.id);
    const next = { ...cur };
    if (v === '' || v == null || (typeof v === 'number' && Number.isNaN(v))) delete next[k]; else next[k] = v;
    store.upsert(next);
    renderMain();
  };
  const field = (label, input, extra) => h('label', { class: 'field' }, h('span', { class: 'flabel' }, label), input, extra || null);
  const text = (k, ph) => h('input', { type: 'text', value: it[k] || '', placeholder: ph || '', onchange: e => set(k, e.target.value.trim()) });
  const num = (k, attrs = {}) => h('input', { type: 'number', inputmode: 'decimal', value: it[k] ?? '', ...attrs, onchange: e => { set(k, e.target.value === '' ? '' : Number(e.target.value)); refreshDrawer(); } });
  const select = (k, list) => h('select', { class: it[k] ? 'colored c-' + colorOf(k, it[k]) : '', value: it[k] || '', onchange: e => { k === 'status' ? applyStatus(store.items.find(x => x.id === it.id), e.target.value) : (set(k, e.target.value), refreshDrawer()); } },
    h('option', { value: '' }, '—'), list.map(v => h('option', { value: v }, v)), it[k] && !list.includes(it[k]) ? h('option', { value: it[k] }, it[k]) : null);
  const date = k => h('div', { class: 'row' },
    h('input', { type: 'date', value: it[k] || '', onchange: e => set(k, e.target.value) }),
    h('button', { type: 'button', class: 'btn ghost sm', onclick: () => { set(k, todayISO()); refreshDrawer(); } }, '今天'));
  const tagBox = h('div', { class: 'tagbox' }, opts('tags').map(t => h('button', {
    type: 'button', class: `chip c-${colorOf('tags', t)}` + ((it.tags || []).includes(t) ? ' on' : ''),
    onclick: () => { const cur = store.items.find(x => x.id === it.id).tags || []; set('tags', cur.includes(t) ? cur.filter(x => x !== t) : [...cur, t]); refreshDrawer(); },
  }, t)));
  const scoreBlock = p => isHidden(it, p.key) ? h('div', { class: 'person locked-block' },
    h('div', { class: 'person-head' }, avatar(p, 'md'), h('b', {}, p.name), h('span', { class: 'locked' }, '🔒')),
    h('p', {}, isNum(it[p.key + 'Score']) || it[p.key + 'Note'] ? `${p.name}已經評分了。` : `${p.name}還沒評分。`),
    h('p', { class: 'muted' }, '你先填自己的評分，存好後就會顯示。'),
    h('button', { type: 'button', class: 'btn ghost sm', onclick: () => { peek(it.id); refreshDrawer(); renderMain(); } }, '還是要看')) : h('div', { class: 'person' + (p.key === me() ? ' mine' : '') },
    h('div', { class: 'person-head' }, avatar(p, 'md'), h('b', {}, p.name), p.key === me() ? h('span', { class: 'muted' }, '（我）') : null, h('span', { class: 'grow' }), scoreView(it[p.key + 'Score'], 40)),
    field('評分（0–10）', num(p.key + 'Score', { min: 0, max: 10, step: 0.5 })),
    field('簡評', h('textarea', { rows: 2, class: 'autogrow', onchange: e => set(p.key + 'Note', e.target.value.trim()) }, it[p.key + 'Note'] || '')));
  const hrs = hours(it);
  const coverBox = h('div', { class: 'cover-edit' }, coverEl(it, 'poster big'),
    h('div', { class: 'cover-actions' },
      h('button', { type: 'button', class: 'btn primary', onclick: () => openLookup(it.id) }, '🔍 自動查詢'),
      h('button', { type: 'button', class: 'btn ghost sm', onclick: () => pickCoverFile(it.id) }, '上傳封面'),
      h('button', { type: 'button', class: 'btn ghost sm', onclick: () => { const u = prompt('貼上圖片網址（https://…）'); if (u && safeHttpUrl(u.trim())) { set('cover', u.trim()); refreshDrawer(); } } }, '貼圖片網址'),
      it.cover ? h('button', { type: 'button', class: 'btn ghost sm', onclick: () => { set('cover', ''); refreshDrawer(); } }, '移除封面') : null));
  d.replaceChildren(
    h('div', { class: 'drawer-head' },
      h('input', { class: 'title-input', value: it.title || '', onchange: e => { set('title', e.target.value.trim()); } }),
      h('button', { class: 'btn icon', onclick: closeDrawer, title: '關閉（Esc）' }, '✕')),
    h('div', { class: 'drawer-body' },
      coverBox,
      h('div', { class: 'grid2' },
        field('狀態', select('status', opts('status'))),
        field('類別', select('category', opts('category'))),
        field('產地', select('origin', opts('origin'))),
        field('熱度', select('popularity', opts('popularity'))),
        field('季度', text('season', '第1季 / 全3季 / 全1部')),
        field('首播日', text('premiere', '2024年4月')),
        field('集數', num('episodes', { min: 0, step: 1 })),
        field('單集分鐘', num('minutes', { min: 0, step: 1 }), h('small', { class: 'muted' }, hrs == null ? '' : `總需 ${hrs} 小時`)),
        field('觀看日期', date('startDate')),
        field('看完日期', date('endDate'))),
      field('標籤', tagBox),
      h('div', { class: 'grid2 scores-sec' }, orderedPeople().map(scoreBlock)),
      field('備註', h('textarea', { rows: 3, class: 'autogrow', onchange: e => set('notes', e.target.value.trim()) }, it.notes || '')),
      h('div', { class: 'drawer-foot' },
        h('span', { class: 'muted' }, it.tmdb ? `TMDB ${it.tmdb}` : it.anilist ? `AniList ${it.anilist}` : '', it.updatedAt ? ` · 更新 ${new Date(it.updatedAt).toLocaleString('zh-TW')}` : ''),
        h('button', { class: 'btn danger sm', onclick: () => { if (confirm(`刪除「${it.title}」？`)) { store.remove(it.id); closeDrawer(); render(); toast('已刪除'); } } }, '刪除'))));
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
function quoteEl(lead, text) {
  const span = h('span', {}, text);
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
  const hrs = hours(it);
  const info = [
    ['季度', it.season], ['首播日', it.premiere], ['集數', isNum(it.episodes) ? it.episodes + ' 集' : ''],
    ['總時數', hrs == null ? '' : hrs + ' 小時'], ['觀看日期', it.startDate], ['看完日期', it.endDate],
  ].filter(([, v]) => v);
  d.replaceChildren(
    h('div', { class: 'drawer-head' }, h('div', { class: 'title-input view-title' }, it.title || '（未命名）'),
      h('button', { class: 'btn icon', onclick: closeDrawer, title: '關閉（Esc）' }, '✕')),
    h('div', { class: 'drawer-body' },
      h('div', { class: 'cover-edit' }, coverEl(it, 'poster big'),
        h('div', { class: 'view-side' },
          h('div', { class: 'meta' }, ['status', 'category', 'origin', 'popularity'].map(k => optPill(k, it[k]))),
          (it.tags || []).length ? h('div', { class: 'tags' }, it.tags.map(t => optPill('tags', t))) : null,
          h('dl', { class: 'view-info' }, info.map(([k, v]) => [h('dt', {}, k), h('dd', {}, v)])))),
      h('div', { class: 'grid2 scores-sec' }, people().map(p => h('div', { class: 'person' },
        h('div', { class: 'person-head' }, avatar(p, 'md'), h('b', {}, p.name), h('span', { class: 'grow' }),
          isNum(it[p.key + 'Score']) ? scoreView(it[p.key + 'Score'], 40) : h('span', { class: 'muted' }, '還沒評分')),
        it[p.key + 'Note'] ? h('p', { class: 'view-note' }, it[p.key + 'Note']) : null))),
      it.notes ? h('div', { class: 'field' }, h('span', { class: 'flabel' }, '備註'), h('p', { class: 'view-note' }, it.notes)) : null));
}

// 圖片縮小後存進資料 repo；square = 裁成正方形（頭像）
async function uploadImage(file, path, maxW, square, message) {
  const bmp = await createImageBitmap(file);
  let sx = 0, sy = 0, sw = bmp.width, sh = bmp.height;
  if (square) { const s = Math.min(sw, sh); sx = (sw - s) / 2; sy = (sh - s) / 2; sw = sh = s; }
  const w = Math.min(maxW, sw), hgt = Math.round(sh * w / sw);
  const cv = h('canvas', { width: w, height: hgt });
  cv.getContext('2d').drawImage(bmp, sx, sy, sw, sh, 0, 0, w, hgt);
  const blob = await new Promise(r => cv.toBlob(r, 'image/webp', 0.82));
  await store.putFile(path, new Uint8Array(await blob.arrayBuffer()), message);
  return path;
}

function pickFile(onFile) {
  const inp = h('input', { type: 'file', accept: 'image/*' });
  inp.onchange = () => { if (inp.files[0]) onFile(inp.files[0]); };
  inp.click();
}

function pickCoverFile(id) {
  pickFile(async file => {
    try {
      toast('上傳中…');
      const title = store.items.find(x => x.id === id)?.title || id;
      const path = await uploadImage(file, `covers/${id}-${Date.now().toString(36)}.webp`, 400, false, `封面：${title}`);
      store.upsert({ ...store.items.find(x => x.id === id), cover: path });
      refreshDrawer(); renderMain(); toast('封面已更新');
    } catch (e) { toast('上傳失敗：' + e.message); }
  });
}

// ---------------- 自動查詢 ----------------
const FIELD_LABEL = { cover: '封面', category: '類別', origin: '產地', popularity: '熱度', season: '季度', premiere: '首播日', episodes: '集數', minutes: '單集分鐘', tags: '標籤', title: '名稱（改成查到的中文名）' };

function openLookup(id) {
  const it = store.items.find(x => x.id === id);
  const tmdbKey = LS.get('tmdbKey', '');
  const q = h('input', { type: 'search', value: it.title, placeholder: '片名（中文、日文、英文都可）' });
  const src = h('select', { value: tmdbKey ? 'all' : 'anilist' },
    h('option', { value: 'all' }, 'TMDB + AniList'), h('option', { value: 'tmdb' }, '只查 TMDB（劇、電影）'), h('option', { value: 'anilist' }, '只查 AniList（動畫）'));
  const results = h('div', { class: 'lk-results' });
  const detail = h('div', { class: 'lk-detail' });
  const go = async () => {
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
      const info = await lookup.details(c, { tmdbKey, tagOptions: opts('tags') });
      let vi = info.defaultIndex || 0;
      const draw = async () => {
        const v = info.variants[vi];
        const f = { ...v.fields };
        if (!f.minutes && info.needRuntime && info.tvId) f.minutes = await lookup.seasonRuntime(info.tvId, v.seasonNo, tmdbKey);
        const cur = store.items.find(x => x.id === id);
        const keys = ['cover', 'category', 'origin', 'popularity', 'season', 'premiere', 'episodes', 'minutes', 'tags'];
        if (f.zhTitle && f.zhTitle !== cur.title) { f.title = f.zhTitle; keys.push('title'); }
        const rows = keys.filter(k => f[k] != null && f[k] !== '' && !(Array.isArray(f[k]) && !f[k].length)).map(k => {
          const empty = cur[k] == null || cur[k] === '' || (Array.isArray(cur[k]) && !cur[k].length);
          const val = Array.isArray(f[k]) ? f[k].join('、') : f[k];
          const old = Array.isArray(cur[k]) ? cur[k].join('、') : cur[k];
          const same = String(val) === String(old ?? '');
          return { k, val: f[k], cb: h('input', { type: 'checkbox', checked: k !== 'title' && empty && !same, disabled: same }), show: val, old, same };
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
                const next = { ...store.items.find(x => x.id === id) };
                for (const r of rows) if (r.cb.checked) next[r.k] = r.val;
                if (f.tmdb) next.tmdb = f.tmdb;
                if (f.anilist) next.anilist = f.anilist;
                store.upsert(next); closeModal(); render(); refreshDrawer(); toast('已寫入');
              },
            }, '寫入勾選的欄位')));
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
}
function closeModal() { $('#modalHost').replaceChildren(); }

function openSetup() {
  const token = h('input', { type: 'password', value: cfg.token, placeholder: 'github_pat_…', autocomplete: 'off' });
  const repo = h('input', { type: 'text', value: cfg.repo, placeholder: '帳號/repo 名稱' });
  openModal('連接資料庫（GitHub）', h('div', { class: 'setup' },
    h('p', {}, '沒有 token 只能看、不能改。要編輯的人每台裝置填一次 token，之後會記在這個瀏覽器。'),
    h('ol', {},
      h('li', {}, 'GitHub → Settings → Developer settings → Personal access tokens → ', h('b', {}, 'Fine-grained tokens'), ' → Generate new token'),
      h('li', {}, 'Repository access 選 ', h('b', {}, 'Only select repositories'), '，只勾資料 repo'),
      h('li', {}, 'Permissions → Repository permissions → ', h('b', {}, 'Contents：Read and write')),
      h('li', {}, '產生後複製，貼到下面')),
    h('label', { class: 'field' }, h('span', { class: 'flabel' }, 'Token'), token),
    h('label', { class: 'field' }, h('span', { class: 'flabel' }, '資料 repo'), repo),
    h('p', { class: 'muted' }, 'Token 只存在這台裝置的瀏覽器裡，不會上傳到其他地方。共用電腦請勿使用。'),
    h('div', { class: 'row end' }, h('button', {
      class: 'btn primary', onclick: () => {
        cfg = { token: token.value.trim(), repo: repo.value.trim() };
        LS.set('cfg', cfg); location.reload();
      },
    }, '儲存並連接'))));
}

// ---------------- 我是誰 / 防偷看 ----------------
function openWhoAmI(first) {
  const blind = h('input', { type: 'checkbox', checked: !LS.get('blindOff', false) });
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
      peekSet.size ? h('button', { class: 'btn ghost sm', onclick: () => { peekSet.clear(); LS.set('peek', []); closeModal(); render(); toast('已重新隱藏偷看過的作品'); } }, `重新隱藏已偷看的（${peekSet.size}）`) : null)));
}

// ---------------- 設定 ----------------
function colorSelect(value, onchange) {
  const sel = h('select', { class: 'color-sel c-' + value, value, onchange: e => { sel.className = 'color-sel c-' + e.target.value; onchange(e.target.value); } },
    Object.entries(COLOR_NAMES).map(([k, l]) => h('option', { value: k }, l)));
  return sel;
}

function openSettings() {
  if (!store) return openSetup();
  const s = store.settings;
  // 編輯中的暫存，按「儲存設定」才寫回
  const draft = {
    tmdbKey: LS.get('tmdbKey', ''),
    people: Object.fromEntries(PERSON_KEYS.map(k => [k, { ...person(k) }])),
    tiers: getTiers().map(t => ({ ...t })),
    lists: Object.fromEntries(Object.keys(LIST_NAMES).map(k => [k, opts(k).map(v => ({ name: v, color: colorOf(k, v) }))])),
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
  const listBoxes = Object.keys(LIST_NAMES).map(k => {
    const box = h('div', { class: 'opt-edit' });
    const draw = () => put(box, draft.lists[k].map((o, i) => h('div', { class: 'opt-row' },
      colorSelect(o.color, c => { o.color = c; }),
      h('input', { type: 'text', value: o.name, onchange: e => { o.name = e.target.value.trim(); } }),
      h('button', { class: 'btn icon', title: '上移', disabled: i === 0, onclick: () => { draft.lists[k].splice(i - 1, 0, draft.lists[k].splice(i, 1)[0]); draw(); } }, '↑'),
      h('button', { class: 'btn icon', title: '刪除', onclick: () => { draft.lists[k].splice(i, 1); draw(); } }, '✕'))),
      h('button', { class: 'btn ghost sm', onclick: () => { draft.lists[k].push({ name: '', color: 'default' }); draw(); box.querySelector('.opt-row:last-of-type input[type=text]')?.focus(); } }, '＋ 新增'));
    draw();
    return h('details', { class: 'opt-group' }, h('summary', {}, LIST_NAMES[k], h('span', { class: 'muted' }, ` （${draft.lists[k].length}）`)), box);
  });

  const siteTitle = h('input', { type: 'text', value: s.siteTitle || 'Our Media List', maxlength: 40 });
  const tmdb = h('input', { type: 'password', value: draft.tmdbKey, placeholder: 'TMDB API Key（v3）或 Read Access Token', autocomplete: 'off', onchange: e => { draft.tmdbKey = e.target.value.trim(); } });

  const save = () => {
    const options = {}; const optionColors = {};
    for (const k of Object.keys(LIST_NAMES)) {
      const list = draft.lists[k].filter(o => o.name);
      options[k] = [...new Set(list.map(o => o.name))];
      optionColors[k] = Object.fromEntries(list.map(o => [o.name, o.color]));
    }
    const people = Object.fromEntries(PERSON_KEYS.map(k => [k, { name: draft.people[k].name, avatar: draft.people[k].avatar || '' }]));
    LS.set('tmdbKey', tmdb.value.trim());
    store.setSettings({ siteTitle: siteTitle.value.trim() || 'Our Media List', tmdbKey: undefined, options, optionColors, people, tiers: draft.tiers.map(({ label, desc, min, color }) => ({ label, desc, min, color })) });
    closeModal(); render(); if (ui.editingId) refreshDrawer(); toast('設定已儲存');
  };

  openModal('設定', h('div', { class: 'settings' },
    h('h4', {}, '網站名稱'), siteTitle,
    h('h4', {}, '我們'), peopleBox,
    h('h4', {}, 'Tier 分級'), h('p', { class: 'muted' }, '評分 ≥ 最低分就歸到那一級，由高到低判斷。'), tierBox,
    h('h4', {}, '選項與顏色'), h('p', { class: 'muted' }, '點開各類別修改名稱、顏色、順序。改名不會自動更新已填的作品。'), listBoxes,
    h('h4', {}, '自動查詢'),
    h('label', { class: 'field' }, h('span', { class: 'flabel' }, 'TMDB 金鑰（只存在這台裝置；資料 repo 是公開的，金鑰不放那裡）'), tmdb),
    h('p', { class: 'muted' }, '到 themoviedb.org 註冊 → Settings → API 申請。沒填也能查動畫（AniList）。'),
    h('div', { class: 'row end sticky-save' }, h('button', { class: 'btn ghost', onclick: closeModal }, '取消'), h('button', { class: 'btn primary', onclick: save }, '儲存設定')),
    h('h4', {}, '資料'),
    h('div', { class: 'row' },
      h('button', { class: 'btn ghost sm', onclick: exportJSON }, '下載備份（JSON）'),
      h('button', { class: 'btn ghost sm', onclick: openSetup }, '更換 token / repo'),
      h('button', { class: 'btn ghost sm', onclick: async () => { if ('caches' in window) await caches.delete('ml-covers-v1'); location.reload(); } }, '清除圖片快取')),
    h('p', { class: 'muted' }, `資料 repo：${store.repo}　共 ${store.items.length} 部`),
    h('p', { class: 'muted' }, `網頁版本 v${APP_VERSION}　`, h('a', { href: 'https://github.com/alex86106pig/media-list/blob/main/CHANGELOG.md', target: '_blank', rel: 'noopener' }, '更新紀錄'))));
}

function exportJSON() {
  const blob = new Blob([JSON.stringify(store.data, null, 1)], { type: 'application/json' });
  const a = h('a', { href: URL.createObjectURL(blob), download: `media-list-${todayISO()}.json` });
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

boot();
