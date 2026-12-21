import { h, debounce, isNum, hours, TIERS, tierOf, tierBadge, todayISO, premiereKey, ymLabel, uid, safeHttpUrl } from './util.js';
import { Store } from './store.js';
import { initCovers, coverEl } from './covers.js';
import * as lookup from './lookup.js';

// ---------------- 預設選項（沿用 Notion） ----------------
const DEFAULT_OPTIONS = {
  status: ['超想看', '想看', '考慮看', '想推坑', '觀看中', '棄坑中', '已看完'],
  origin: ['日本', '歐美', '韓國', '台灣', '中國', '印度'],
  category: ['動畫', '劇', '實境秀', '動畫電影', '電影'],
  popularity: ['霸權', '有名', '普通', '冷門'],
  tags: ['熱血', '奇幻', '運動', '劇情', '日常', '戀愛', '搞笑', '洋蔥', '治癒', '致鬱', '溫腥', '戰鬥', '音樂', '異世界', '經費', '懸疑', '勵志', '實境', '英雄', '恐怖', '血腥'],
};
const STATUS_COLOR = { 超想看: '#e5484d', 想看: '#f76b15', 考慮看: '#e2a336', 想推坑: '#d6409f', 觀看中: '#3e63dd', 棄坑中: '#7c7c85', 已看完: '#30a46c' };
const MOVIE_CATS = ['電影', '動畫電影'];
const PEOPLE = [{ key: 'xu', name: '許' }, { key: 'zhu', name: '朱' }];

const COLUMNS = [
  { key: 'cover', label: '封面', w: 52, sort: null },
  { key: 'title', label: '名稱', w: 220 },
  { key: 'status', label: '狀態', w: 100 },
  { key: 'season', label: '季度', w: 90 },
  { key: 'category', label: '類別', w: 80 },
  { key: 'origin', label: '產地', w: 64 },
  { key: 'popularity', label: '熱度', w: 64 },
  { key: 'tags', label: '標籤', w: 160 },
  { key: 'premiere', label: '首播日', w: 96 },
  { key: 'episodes', label: '集數', w: 60, num: true },
  { key: 'minutes', label: '單集分鐘', w: 76, num: true },
  { key: 'hours', label: '總時數', w: 70, num: true },
  { key: 'xuScore', label: '許評分', w: 66, num: true },
  { key: 'xuTier', label: '許Tier', w: 60 },
  { key: 'zhuScore', label: '朱評分', w: 66, num: true },
  { key: 'zhuTier', label: '朱Tier', w: 60 },
  { key: 'startDate', label: '觀看日期', w: 100 },
  { key: 'endDate', label: '看完日期', w: 100 },
  { key: 'xuNote', label: '許的簡評', w: 220 },
  { key: 'zhuNote', label: '朱的簡評', w: 220 },
];
const DEFAULT_HIDDEN = ['zhuNote', 'xuNote', 'minutes'];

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
  sort: LS.get('sort', { key: 'updatedAt', dir: -1 }),
  hidden: LS.get('hidden', DEFAULT_HIDDEN),
  tierPerson: LS.get('tierPerson', 'xu'),
  tierScope: LS.get('tierScope', 'all'),
  boardGroup: LS.get('boardGroup', 'status'),
  editingId: null,
};
let cfg = LS.get('cfg', { token: '', repo: 'alex86106pig/media-list-data' });
const params = new URLSearchParams(location.search);
const LOCAL_MODE = params.has('local');
let store;

const $ = s => document.querySelector(s);
const put = (el, ...kids) => el.replaceChildren(...kids.flat(Infinity).filter(k => k != null && k !== false));
const opts = k => (store.settings.options && store.settings.options[k]) || DEFAULT_OPTIONS[k];

// ---------------- 啟動 ----------------
async function boot() {
  buildChrome();
  if (!LOCAL_MODE && !cfg.token) { renderEmpty('尚未設定'); openSetup(); return; }
  store = new Store({ token: cfg.token, repo: LOCAL_MODE ? 'local-test' : cfg.repo, mode: LOCAL_MODE ? 'local' : 'github' });
  initCovers(store);
  store.onStatus = setSync;
  store.onRemoteChange = () => { render(); if (ui.editingId) refreshDrawer(); };
  if (store.loadCache()) render();
  else renderEmpty('載入中…');
  try {
    setSync('loading');
    await store.load();
    setSync(LOCAL_MODE ? 'local' : 'ok');
    fillStatusSelect();
    render();
  } catch (e) {
    setSync('error', e);
    if (e.status === 401 || e.status === 404) { toast(`讀取失敗（${e.status}）：請檢查 token 與 repo 名稱`); openSetup(); }
    else toast('讀取失敗，顯示上次的快取資料');
  }
  window.addEventListener('focus', debounce(() => store.refreshIfChanged().then(c => c && toast('已載入對方的更新')).catch(() => {}), 500));
  window.addEventListener('beforeunload', e => { if (store.changed.size || store.settingsChanged) { store.save(); e.preventDefault(); e.returnValue = ''; } });
}

function buildChrome() {
  const tabs = $('#viewTabs');
  tabs.replaceChildren(...VIEWS.map(v => h('button', {
    class: 'tab' + (ui.view === v.key ? ' active' : ''), dataset: { view: v.key },
    onclick: () => { ui.view = v.key; LS.set('view', v.key); buildChrome(); render(); },
  }, v.label)));
  $('#btnSettings').onclick = openSettings;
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
  const map = { loading: ['同步中…', ''], ok: ['✓ 已同步', 'ok'], dirty: ['● 未儲存', 'dirty'], saving: ['儲存中…', 'dirty'], error: ['⚠ 儲存失敗', 'err'], local: ['本機測試模式', 'dirty'] };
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
    if (q) {
      const hay = [it.title, it.xuNote, it.zhuNote, it.notes, it.season, ...(it.tags || [])].join(' ').toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

function sortVal(it, key) {
  switch (key) {
    case 'hours': return hours(it) ?? -1;
    case 'premiere': return premiereKey(it.premiere);
    case 'status': return opts('status').indexOf(it.status);
    case 'xuTier': return isNum(it.xuScore) ? it.xuScore : -1;
    case 'zhuTier': return isNum(it.zhuScore) ? it.zhuScore : -1;
    case 'tags': return (it.tags || []).join(',');
    default: { const v = it[key]; return v == null || v === '' ? null : v; }
  }
}

function sorted(list, sort = ui.sort) {
  const { key, dir } = sort;
  return [...list].sort((a, b) => {
    const va = sortVal(a, key), vb = sortVal(b, key);
    if (va == null && vb == null) return 0;
    if (va == null) return 1;           // 空值永遠排最後
    if (vb == null) return -1;
    if (typeof va === 'number' && typeof vb === 'number') return (va - vb) * dir;
    return String(va).localeCompare(String(vb), 'zh-Hant') * dir;
  });
}

function renderFilters() {
  const f = ui.filter;
  const save = () => { LS.set('filter', f); render(); };
  const sel = (key, label, list) => h('select', { class: 'fsel' + (f[key] ? ' on' : ''), value: f[key], onchange: e => { f[key] = e.target.value; save(); } },
    h('option', { value: '' }, label), list.map(v => h('option', { value: v }, v)));
  const chips = opts('status').map(s => h('button', {
    class: 'chip' + (f.status.includes(s) ? ' on' : ''), style: { '--c': STATUS_COLOR[s] || '#888' },
    onclick: () => { f.status = f.status.includes(s) ? f.status.filter(x => x !== s) : [...f.status, s]; save(); },
  }, s));
  const count = filtered().length;
  const search = h('input', {
    id: 'fSearch', type: 'search', placeholder: '搜尋名稱、簡評、標籤（/）', value: f.q,
    oninput: debounce(e => { f.q = e.target.value; LS.set('filter', f); renderMain(); updateCount(); }, 150),
  });
  const any = f.q || f.status.length || f.category || f.origin || f.tag;
  put($('#filters'),
    search,
    h('div', { class: 'chips' }, chips),
    sel('category', '全部類別', opts('category')),
    sel('origin', '全部產地', opts('origin')),
    sel('tag', '全部標籤', opts('tags')),
    any ? h('button', { class: 'btn ghost sm', onclick: () => { ui.filter = { q: '', status: [], category: '', origin: '', tag: '' }; LS.set('filter', ui.filter); render(); } }, '清除篩選') : null,
    h('span', { class: 'count', id: 'fCount' }, `${count} / ${store.items.length} 部`),
  );
}
function updateCount() { const c = $('#fCount'); if (c) c.textContent = `${filtered().length} / ${store.items.length} 部`; }

// ---------------- 主畫面 ----------------
function render() {
  if (!store) return;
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

const statusPill = s => s ? h('span', { class: 'pill', style: { '--c': STATUS_COLOR[s] || '#888' } }, s) : '';

// ----- 表格（虛擬捲動：只畫看得到的列） -----
const ROW_H = 52;
function renderTable() {
  const cols = COLUMNS.filter(c => !ui.hidden.includes(c.key));
  const rows = sorted(filtered());
  const width = cols.reduce((a, c) => a + c.w, 0);
  const tpl = cols.map(c => c.w + 'px').join(' ');
  const head = h('div', { class: 'trow thead', style: { gridTemplateColumns: tpl, width: width + 'px' } },
    cols.map(c => h('div', {
      class: 'th' + (c.num ? ' num' : '') + (ui.sort.key === c.key ? ' sorted' : ''),
      onclick: c.sort === null ? null : () => {
        ui.sort = ui.sort.key === c.key ? { key: c.key, dir: -ui.sort.dir } : { key: c.key, dir: c.num ? -1 : 1 };
        LS.set('sort', ui.sort); renderMain();
      },
    }, c.label, ui.sort.key === c.key ? (ui.sort.dir > 0 ? ' ▲' : ' ▼') : '')));
  const body = h('div', { class: 'tbody', style: { height: rows.length * ROW_H + 'px', width: width + 'px' } });
  const wrap = h('div', { class: 'table-wrap' }, head, body);
  const toolbar = h('div', { class: 'view-toolbar' },
    h('button', { class: 'btn ghost sm', onclick: openColumnPicker }, '欄位'),
    h('span', { class: 'hint' }, '點列開啟編輯；狀態可直接切換；點欄名排序'),
  );
  let lastRange = '';
  const draw = () => {
    const top = wrap.scrollTop - ROW_H;      // 表頭高度約一列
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
      case 'status': return h('select', {
        class: 'status-sel', style: { '--c': STATUS_COLOR[it.status] || '#888' }, value: it.status || '',
        onclick: e => e.stopPropagation(),
        onchange: e => { e.stopPropagation(); applyStatus(it, e.target.value); },
      }, h('option', { value: '' }, '—'), opts('status').map(s => h('option', { value: s }, s)));
      case 'tags': return h('span', { class: 'tags' }, (it.tags || []).map(t => h('span', { class: 'tag' }, t)));
      case 'hours': { const v = hours(it); return v == null ? '' : v + ' h'; }
      case 'xuTier': return isNum(it.xuScore) ? tierBadge(it.xuScore) : '';
      case 'zhuTier': return isNum(it.zhuScore) ? tierBadge(it.zhuScore) : '';
      default: return it[c.key] ?? '';
    }
  };
  return h('div', {
    class: 'trow', style: { gridTemplateColumns: tpl, top: top + 'px' },
    onclick: () => openDrawer(it.id),
  }, cols.map(c => h('div', { class: 'td' + (c.num ? ' num' : '') + (c.key === 'xuNote' || c.key === 'zhuNote' ? ' note' : '') }, cell(c))));
}

function openColumnPicker() {
  const body = h('div', { class: 'col-picker' }, COLUMNS.filter(c => c.key !== 'title').map(c => h('label', {},
    h('input', {
      type: 'checkbox', checked: !ui.hidden.includes(c.key),
      onchange: e => { ui.hidden = e.target.checked ? ui.hidden.filter(k => k !== c.key) : [...ui.hidden, c.key]; LS.set('hidden', ui.hidden); renderMain(); },
    }), ' ', c.label)));
  openModal('顯示欄位', body);
}

// ----- 看板（拖曳換狀態） -----
function renderBoard() {
  const group = ui.boardGroup;
  const groups = group === 'status' ? opts('status') : group === 'category' ? opts('category') : opts('origin');
  const list = sorted(filtered(), { key: 'updatedAt', dir: -1 });
  const cols = [...groups, ''].map(g => {
    const items = list.filter(it => (it[group] || '') === g);
    if (g === '' && !items.length) return null;
    const col = h('div', { class: 'bcol', dataset: { group: g } },
      h('div', { class: 'bhead', style: { '--c': STATUS_COLOR[g] || 'var(--muted)' } }, h('b', {}, g || '未分類'), h('span', {}, items.length)),
      h('div', { class: 'bcards' }, items.map(it => boardCard(it))));
    col.addEventListener('dragover', e => { e.preventDefault(); col.classList.add('over'); });
    col.addEventListener('dragleave', () => col.classList.remove('over'));
    col.addEventListener('drop', e => {
      e.preventDefault(); col.classList.remove('over');
      const it = store.items.find(x => x.id === e.dataTransfer.getData('text/plain'));
      if (!it || (it[group] || '') === g) return;
      if (group === 'status') applyStatus(it, g);
      else { store.upsert({ ...it, [group]: g }); renderMain(); }
    });
    return col;
  });
  const toolbar = h('div', { class: 'view-toolbar' },
    h('span', {}, '分組：'),
    ['status', 'category', 'origin'].map(k => h('button', {
      class: 'btn sm ' + (group === k ? 'primary' : 'ghost'),
      onclick: () => { ui.boardGroup = k; LS.set('boardGroup', k); renderMain(); },
    }, { status: '狀態', category: '類別', origin: '產地' }[k])),
    h('span', { class: 'hint' }, '拖曳卡片可直接改分組'));
  return h('div', { class: 'board-view' }, toolbar, h('div', { class: 'board' }, cols));
}

function boardCard(it) {
  const el = h('div', { class: 'bcard', draggable: 'true', onclick: () => openDrawer(it.id) },
    coverEl(it, 'mini'),
    h('div', { class: 'bmeta' },
      h('div', { class: 'btitle' }, it.title),
      h('div', { class: 'bsub' }, [it.category, it.origin, it.season].filter(Boolean).join(' · ')),
      h('div', { class: 'bscores' }, scoreLine(it))));
  el.addEventListener('dragstart', e => { e.dataTransfer.setData('text/plain', it.id); el.classList.add('dragging'); });
  el.addEventListener('dragend', () => el.classList.remove('dragging'));
  return el;
}

function scoreLine(it) {
  return PEOPLE.filter(p => isNum(it[p.key + 'Score'])).map(p => h('span', { class: 'score' }, `${p.name} ${it[p.key + 'Score']}`, ' ', tierBadge(it[p.key + 'Score'])));
}

// ----- 封面牆 -----
function renderGallery() {
  const sortSel = h('select', {
    class: 'fsel', value: ui.sort.key + ':' + ui.sort.dir,
    onchange: e => { const [k, d] = e.target.value.split(':'); ui.sort = { key: k, dir: Number(d) }; LS.set('sort', ui.sort); renderMain(); },
  }, [['updatedAt:-1', '最近更新'], ['createdAt:-1', '最近新增'], ['premiere:-1', '首播日（新→舊）'], ['endDate:-1', '看完日期（新→舊）'], ['xuScore:-1', '許評分（高→低）'], ['zhuScore:-1', '朱評分（高→低）'], ['title:1', '名稱']]
    .map(([v, l]) => h('option', { value: v }, l)));
  const list = sorted(filtered());
  const grid = h('div', { class: 'gallery' }, list.map(it => h('div', { class: 'gcard', onclick: () => openDrawer(it.id) },
    coverEl(it, 'poster'),
    h('div', { class: 'gmeta' },
      h('div', { class: 'gtitle' }, it.title),
      h('div', { class: 'gsub' }, statusPill(it.status), ' ', [it.category, it.season].filter(Boolean).join(' · ')),
      h('div', { class: 'bscores' }, scoreLine(it))))));
  return h('div', { class: 'gallery-view' }, h('div', { class: 'view-toolbar' }, h('span', {}, '排序：'), sortSel), grid, list.length ? null : h('div', { class: 'empty' }, '沒有符合的作品'));
}

// ----- Tier List -----
function renderTier() {
  const p = ui.tierPerson;
  const key = p + 'Score';
  const scope = ui.tierScope;
  const list = filtered().filter(it => scope === 'all' ? true : scope === 'movie' ? MOVIE_CATS.includes(it.category) : !MOVIE_CATS.includes(it.category));
  const rated = list.filter(it => isNum(it[key])).sort((a, b) => b[key] - a[key]);
  const unrated = list.filter(it => !isNum(it[key]) && it.status === '已看完');
  const toolbar = h('div', { class: 'view-toolbar' },
    PEOPLE.map(pp => h('button', { class: 'btn sm ' + (p === pp.key ? 'primary' : 'ghost'), onclick: () => { ui.tierPerson = pp.key; LS.set('tierPerson', pp.key); renderMain(); } }, pp.name + '的')),
    h('span', { class: 'sep' }),
    [['all', '全部'], ['series', '影集・動畫'], ['movie', '電影']].map(([k, l]) => h('button', { class: 'btn sm ' + (scope === k ? 'primary' : 'ghost'), onclick: () => { ui.tierScope = k; LS.set('tierScope', k); renderMain(); } }, l)),
    h('span', { class: 'hint' }, 'Tier 依評分自動分級：≥9.5 SSS、≥8.5 S、≥7.5 A、≥6.5 B、≥5.5 C、≥4.5 D'));
  const rows = TIERS.map(t => {
    const items = rated.filter(it => tierOf(it[key]) === t);
    return h('div', { class: 'tier-row' },
      h('div', { class: 'tier-label', style: { background: t.color } }, h('b', {}, t.label), h('small', {}, t.desc)),
      h('div', { class: 'tier-items' }, items.length ? items.map(it => h('div', { class: 'tier-item', title: `${it.title}（${it[key]}）`, onclick: () => openDrawer(it.id) },
        coverEl(it, 'poster'), h('span', { class: 'tier-score' }, it[key]), h('div', { class: 'tier-name' }, it.title))) : h('span', { class: 'muted' }, '—')));
  });
  return h('div', { class: 'tier-view' }, toolbar, h('div', { class: 'tiers' }, rows),
    unrated.length ? h('div', { class: 'unrated' }, h('b', {}, `已看完但${PEOPLE.find(x => x.key === p).name}還沒評分（${unrated.length}）：`),
      unrated.map(it => h('button', { class: 'chip', onclick: () => openDrawer(it.id) }, it.title))) : null);
}

// ----- 回憶錄（時間軸） -----
function renderTimeline() {
  const list = filtered().filter(it => it.endDate).sort((a, b) => b.endDate.localeCompare(a.endDate));
  const byYear = new Map();
  for (const it of list) {
    const y = it.endDate.slice(0, 4);
    if (!byYear.has(y)) byYear.set(y, []);
    byYear.get(y).push(it);
  }
  const avg = (arr, k) => { const v = arr.map(x => x[k]).filter(isNum); return v.length ? (v.reduce((a, b) => a + b, 0) / v.length).toFixed(1) : '—'; };
  const years = [...byYear].map(([y, items]) => {
    const hrs = items.reduce((a, it) => a + (hours(it) || 0), 0);
    const months = new Map();
    for (const it of items) { const m = it.endDate.slice(0, 7); if (!months.has(m)) months.set(m, []); months.get(m).push(it); }
    return h('section', { class: 'year' },
      h('div', { class: 'year-head' }, h('h2', {}, y),
        h('div', { class: 'stats' },
          h('span', {}, h('b', {}, items.length), ' 部'),
          h('span', {}, h('b', {}, Math.round(hrs)), ' 小時'),
          h('span', {}, '許平均 ', h('b', {}, avg(items, 'xuScore'))),
          h('span', {}, '朱平均 ', h('b', {}, avg(items, 'zhuScore'))))),
      [...months].map(([m, its]) => h('div', { class: 'month' },
        h('div', { class: 'month-label' }, ymLabel(m + '-01')),
        h('div', { class: 'month-items' }, its.map(it => h('div', { class: 'mem', onclick: () => openDrawer(it.id) },
          coverEl(it, 'poster'),
          h('div', { class: 'mem-meta' },
            h('div', { class: 'gtitle' }, it.title),
            h('div', { class: 'gsub' }, it.endDate.slice(5).replace('-', '/'), it.startDate && it.startDate !== it.endDate ? `（${it.startDate.slice(5).replace('-', '/')} 開始）` : ''),
            h('div', { class: 'bscores' }, scoreLine(it)),
            it.xuNote ? h('div', { class: 'quote' }, '許：', it.xuNote) : null,
            it.zhuNote ? h('div', { class: 'quote' }, '朱：', it.zhuNote) : null)))))));
  });
  return h('div', { class: 'timeline-view' }, years.length ? years : h('div', { class: 'empty' }, '還沒有填「看完日期」的作品'));
}

// ---------------- 新增 / 狀態變更 ----------------
function applyStatus(it, status) {
  const next = { ...it, status };
  if (status === '已看完' && !next.endDate) next.endDate = todayISO();
  if (status === '觀看中' && !next.startDate) next.startDate = todayISO();
  store.upsert(next);
  renderMain();
  if (ui.editingId === it.id) refreshDrawer();
}

function onQuickAdd(e) {
  e.preventDefault();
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
  const select = (k, list) => h('select', { value: it[k] || '', onchange: e => { k === 'status' ? applyStatus(store.items.find(x => x.id === it.id), e.target.value) : set(k, e.target.value); } },
    h('option', { value: '' }, '—'), list.map(v => h('option', { value: v }, v)), it[k] && !list.includes(it[k]) ? h('option', { value: it[k] }, it[k]) : null);
  const date = k => h('div', { class: 'row' },
    h('input', { type: 'date', value: it[k] || '', onchange: e => set(k, e.target.value) }),
    h('button', { type: 'button', class: 'btn ghost sm', onclick: () => { set(k, todayISO()); refreshDrawer(); } }, '今天'));
  const tagBox = h('div', { class: 'tagbox' }, opts('tags').map(t => h('button', {
    type: 'button', class: 'chip' + ((it.tags || []).includes(t) ? ' on' : ''),
    onclick: () => { const cur = store.items.find(x => x.id === it.id).tags || []; set('tags', cur.includes(t) ? cur.filter(x => x !== t) : [...cur, t]); refreshDrawer(); },
  }, t)));
  const scoreBlock = p => h('div', { class: 'person' },
    h('div', { class: 'person-head' }, h('b', {}, p.name), ' ', tierBadge(it[p.key + 'Score'])),
    field('評分（0–10）', num(p.key + 'Score', { min: 0, max: 10, step: 0.5 })),
    field('簡評', h('textarea', { rows: 2, onchange: e => set(p.key + 'Note', e.target.value.trim()) }, it[p.key + 'Note'] || '')));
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
      h('div', { class: 'grid2' }, PEOPLE.map(scoreBlock)),
      field('備註', h('textarea', { rows: 3, onchange: e => set('notes', e.target.value.trim()) }, it.notes || '')),
      h('div', { class: 'drawer-foot' },
        h('span', { class: 'muted' }, it.tmdb ? `TMDB ${it.tmdb}` : it.anilist ? `AniList ${it.anilist}` : '', it.updatedAt ? ` · 更新 ${new Date(it.updatedAt).toLocaleString('zh-TW')}` : ''),
        h('button', { class: 'btn danger sm', onclick: () => { if (confirm(`刪除「${it.title}」？`)) { store.remove(it.id); closeDrawer(); render(); toast('已刪除'); } } }, '刪除'))));
}

// 上傳封面：縮成 400px 寬 webp 再存進資料 repo
function pickCoverFile(id) {
  const inp = h('input', { type: 'file', accept: 'image/*' });
  inp.onchange = async () => {
    const file = inp.files[0]; if (!file) return;
    try {
      toast('上傳中…');
      const bmp = await createImageBitmap(file);
      const w = Math.min(400, bmp.width), hgt = Math.round(bmp.height * w / bmp.width);
      const cv = h('canvas', { width: w, height: hgt });
      cv.getContext('2d').drawImage(bmp, 0, 0, w, hgt);
      const blob = await new Promise(r => cv.toBlob(r, 'image/webp', 0.8));
      const path = `covers/${id}-${Date.now().toString(36)}.webp`;
      await store.putFile(path, new Uint8Array(await blob.arrayBuffer()), `封面：${store.items.find(x => x.id === id)?.title || id}`);
      const cur = store.items.find(x => x.id === id);
      store.upsert({ ...cur, cover: path });
      refreshDrawer(); renderMain(); toast('封面已更新');
    } catch (e) { toast('上傳失敗：' + e.message); }
  };
  inp.click();
}

// ---------------- 自動查詢 ----------------
const FIELD_LABEL = { cover: '封面', category: '類別', origin: '產地', popularity: '熱度', season: '季度', premiere: '首播日', episodes: '集數', minutes: '單集分鐘', tags: '標籤', title: '名稱（改成查到的中文名）' };

function openLookup(id) {
  const it = store.items.find(x => x.id === id);
  const tmdbKey = store.settings.tmdbKey || '';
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
        rs.length ? rs.map(c => h('button', { class: 'lk-cand', onclick: () => pick(c) },
          c.poster ? h('img', { src: c.poster, alt: '', referrerpolicy: 'no-referrer', loading: 'lazy' }) : h('div', { class: 'noimg' }),
          h('div', {}, h('b', {}, c.title), h('div', { class: 'muted' }, [c.original !== c.title ? c.original : '', c.year, c.kind, c.source === 'tmdb' ? 'TMDB' : 'AniList'].filter(Boolean).join(' · '))))) : h('div', { class: 'muted' }, '找不到，換個名字試試（日文原名、英文名常比較準）'));
    } catch (e) { results.replaceChildren(h('div', { class: 'note-box err' }, '查詢失敗：' + e.message)); }
  };
  const pick = async c => {
    detail.replaceChildren(h('div', { class: 'muted' }, '讀取詳細資料…'));
    results.querySelectorAll('.lk-cand').forEach(b => b.classList.toggle('on', b.firstChild?.src === c.poster && b.textContent.includes(c.title)));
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
        detail.replaceChildren(variantSel || '', table,
          h('div', { class: 'row end' },
            h('button', { class: 'btn ghost sm', onclick: () => rows.forEach(r => { if (!r.same) r.cb.checked = true; }) }, '全選（覆蓋現有）'),
            h('button', {
              class: 'btn primary', onclick: () => {
                const next = { ...store.items.find(x => x.id === id) };
                for (const r of rows) if (r.cb.checked) next[r.k] = r.val;
                if (f.tmdb) next.tmdb = f.tmdb; if (f.anilist) next.anilist = f.anilist;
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
    h('p', {}, '資料存在 GitHub 私人 repo。每台裝置第一次使用要填一次 token，之後會記在這個瀏覽器。'),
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

function openSettings() {
  if (!store) return openSetup();
  const tmdb = h('input', { type: 'password', value: store.settings.tmdbKey || '', placeholder: 'TMDB API Key（v3）或 Read Access Token', autocomplete: 'off' });
  const lists = ['status', 'category', 'origin', 'popularity', 'tags'].map(k => ({ k, el: h('textarea', { rows: k === 'tags' ? 3 : 1 }, opts(k).join('、')) }));
  const names = { status: '狀態', category: '類別', origin: '產地', popularity: '熱度', tags: '標籤' };
  openModal('設定', h('div', { class: 'settings' },
    h('h4', {}, '自動查詢'),
    h('label', { class: 'field' }, h('span', { class: 'flabel' }, 'TMDB 金鑰（存在資料 repo，兩人共用）'), tmdb),
    h('p', { class: 'muted' }, '到 themoviedb.org 註冊 → Settings → API 申請。沒填也能查動畫（AniList）。'),
    h('h4', {}, '選項清單（用「、」分隔，順序就是顯示順序）'),
    lists.map(({ k, el }) => h('label', { class: 'field' }, h('span', { class: 'flabel' }, names[k]), el)),
    h('div', { class: 'row end' },
      h('button', {
        class: 'btn primary', onclick: () => {
          const options = {};
          for (const { k, el } of lists) options[k] = el.value.split(/[、,，\n]/).map(s => s.trim()).filter(Boolean);
          store.setSettings({ tmdbKey: tmdb.value.trim(), options });
          fillStatusSelect(); closeModal(); render(); toast('設定已儲存');
        },
      }, '儲存設定')),
    h('h4', {}, '資料'),
    h('div', { class: 'row' },
      h('button', { class: 'btn ghost sm', onclick: exportJSON }, '下載備份（JSON）'),
      h('button', { class: 'btn ghost sm', onclick: openSetup }, '更換 token / repo'),
      h('button', { class: 'btn ghost sm', onclick: async () => { if ('caches' in window) await caches.delete('ml-covers-v1'); location.reload(); } }, '清除封面快取')),
    h('p', { class: 'muted' }, `資料 repo：${store.repo}　共 ${store.items.length} 部`)));
}

function exportJSON() {
  const blob = new Blob([JSON.stringify(store.data, null, 1)], { type: 'application/json' });
  const a = h('a', { href: URL.createObjectURL(blob), download: `media-list-${todayISO()}.json` });
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

boot();
