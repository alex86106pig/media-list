// 資料儲存：GitHub repo 的 media.json（影視）、games.json（遊戲）（Contents API）
// - mode 'public'：沒有 token 的訪客，唯讀，讀公開 repo
// - 每次儲存 = 一次 commit，衝突時（對方也剛存過）自動拉最新版合併後重試
// - 合併以「單筆作品」為單位：本機改過的那幾筆蓋掉遠端，其他以遠端為準
import { utf8ToB64, b64ToUtf8, b64encodeBytes } from './util.js';

const API = 'https://api.github.com';
const RAW = 'https://raw.githubusercontent.com';

export class Store {
  constructor({ token, repo, mode = 'github', localBase = 'data/', branch = '', path = 'media.json', cacheKey = 'ml.cache.v1', optional = false }) {
    this.path = path;          // 資料檔
    this.cacheKey = cacheKey;
    this.optional = optional;  // true：檔案還不存在時當成空清單，第一次儲存時建立
    this.token = token;
    this.repo = repo;          // "owner/name"
    this.mode = mode;          // 'github' | 'public'（唯讀訪客） | 'local'（本機測試用，不寫回）
    this.localBase = localBase;
    this.branch = branch;      // 測試用；空字串 = 預設分支
    this.data = { version: 1, settings: {}, items: [], deleted: {} };
    this.sha = null;
    this.changed = new Set();  // 本機改過、尚未成功寫回的作品 id
    this.settingsChanged = false;
    this.saving = null;
    this.onStatus = () => {};
    this.onRemoteChange = () => {};
  }

  get readonly() { return this.mode === 'public'; }
  get pendingCount() { return this.changed.size + (this.settingsChanged ? 1 : 0); }

  headers(extra) {
    return {
      ...(this.token && { Authorization: `Bearer ${this.token}` }),
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      ...extra,
    };
  }

  async api(path, opts = {}) {
    const res = await fetch(`${API}/repos/${this.repo}/${path}`, {
      cache: 'no-store',
      ...opts,
      headers: this.headers(opts.headers),
    });
    if (!res.ok) {
      const err = new Error(`GitHub ${res.status}`);
      err.status = res.status;
      try { err.detail = (await res.json()).message; } catch { /* ignore */ }
      throw err;
    }
    return res;
  }

  // ---- 讀取 ----
  loadCache() {
    try {
      const c = JSON.parse(localStorage.getItem(this.cacheKey) || 'null');
      if (c && c.repo === this.repo && c.data) {
        this.data = normalize(c.data); this.sha = c.sha;
        // 上次沒存成功的修改（例如 token 過期）也一起還原，之後載入時會合併、補存
        for (const id of c.changed || []) this.changed.add(id);
        if (c.settingsChanged) this.settingsChanged = true;
        return true;
      }
    } catch { /* ignore */ }
    return false;
  }

  saveCache() {
    try { localStorage.setItem(this.cacheKey, JSON.stringify({ repo: this.repo, sha: this.sha, data: this.data, changed: [...this.changed], settingsChanged: this.settingsChanged })); } catch { /* 容量滿就算了 */ }
  }

  async fetchRemote() {
    try { return await this.fetchFile(); } catch (e) {
      if (this.optional && e.status === 404) return { data: normalize({}), sha: null };
      throw e;
    }
  }

  async fetchFile() {
    if (this.mode === 'local') {
      const r = await fetch(`${this.localBase}${this.path}`, { cache: 'no-store' });
      if (!r.ok) { const err = new Error(`本機檔案 ${r.status}`); err.status = r.status; throw err; }
      return { data: normalize(await r.json()), sha: 'local' };
    }
    if (this.mode === 'public') {
      // 先走 API（即時）；訪客每小時 60 次的額度用完就改讀 raw（CDN，最多晚幾分鐘）
      try {
        const res = await this.api(`contents/${this.path}`, { headers: { Accept: 'application/vnd.github.raw' } });
        const text = await res.text();
        return { data: normalize(JSON.parse(text)), sha: res.headers.get('etag') || String(text.length) + text.slice(-40) };
      } catch (e) {
        if (e.status === 404) throw e;
        const r = await fetch(`${RAW}/${this.repo}/HEAD/${this.path}`, { cache: 'no-store' });
        if (!r.ok) { const err = new Error(`GitHub ${r.status}`); err.status = r.status; throw err; }
        const text = await r.text();
        return { data: normalize(JSON.parse(text)), sha: String(text.length) + text.slice(-40) };
      }
    }
    const meta = await (await this.api(`contents/${this.path}${this.branch ? '?ref=' + this.branch : ''}`)).json();
    let text;
    if (meta.content && meta.encoding === 'base64') text = b64ToUtf8(meta.content);
    else {
      // 超過 1 MB 時 contents API 不給內容，改走 blob API
      const blob = await (await this.api(`git/blobs/${meta.sha}`)).json();
      text = b64ToUtf8(blob.content);
    }
    return { data: normalize(JSON.parse(text)), sha: meta.sha };
  }

  async load() {
    const { data, sha } = await this.fetchRemote();
    this.data = this.changed.size || this.settingsChanged ? this.merge(data) : data;
    this.sha = sha;
    this.saveCache();
  }

  // 視窗回到前景時檢查對方有沒有更新
  async refreshIfChanged() {
    if (this.mode === 'local' || this.saving || this.changed.size || this.settingsChanged) return false;
    const { data, sha } = await this.fetchRemote();
    if (sha === this.sha || this.changed.size || this.settingsChanged) return false;
    this.data = data; this.sha = sha; this.saveCache();
    this.onRemoteChange();
    return true;
  }

  merge(remote) {
    const local = this.data;
    const byId = new Map(remote.items.map(i => [i.id, i]));
    for (const id of this.changed) {
      const li = local.items.find(i => i.id === id);
      if (li) byId.set(id, li);
      else if (local.deleted[id]) byId.delete(id);
    }
    const deleted = { ...remote.deleted, ...local.deleted };
    for (const id of Object.keys(deleted)) if (!this.changed.has(id) || local.deleted[id]) byId.delete(id);
    // 保留遠端順序，新的接在後面
    const order = [...remote.items.map(i => i.id), ...local.items.map(i => i.id)];
    const seen = new Set();
    const items = [];
    for (const id of order) if (!seen.has(id) && byId.has(id)) { seen.add(id); items.push(byId.get(id)); }
    return {
      ...remote,
      settings: this.settingsChanged ? local.settings : remote.settings,
      items,
      deleted,
    };
  }

  // ---- 修改 ----
  get items() { return this.data.items; }
  get settings() { return this.data.settings; }

  upsert(item) {
    item.updatedAt = new Date().toISOString();
    const i = this.data.items.findIndex(x => x.id === item.id);
    if (i >= 0) this.data.items[i] = item; else this.data.items.push(item);
    delete this.data.deleted[item.id];
    this.changed.add(item.id);
    this.scheduleSave(item.title);
  }

  // 一次寫入／刪除很多筆，只存一次
  // touch: false 不改更新時間（例如選項改名），才不會打亂「最近更新」的排序
  upsertMany(items, label, { touch = true } = {}) {
    const at = new Map(this.data.items.map((x, i) => [x.id, i])), now = new Date().toISOString();
    for (const it of items) {
      if (touch || !it.updatedAt) it.updatedAt = now;
      if (at.has(it.id)) this.data.items[at.get(it.id)] = it; else { at.set(it.id, this.data.items.length); this.data.items.push(it); }
      delete this.data.deleted[it.id];
      this.changed.add(it.id);
    }
    if (items.length) this.scheduleSave(label);
  }

  removeMany(ids, label) {
    const set = new Set(ids), now = new Date().toISOString();
    this.data.items = this.data.items.filter(x => !set.has(x.id));
    for (const id of set) { this.data.deleted[id] = now; this.changed.add(id); }
    if (set.size) this.scheduleSave(label);
  }

  remove(id) {
    const it = this.data.items.find(x => x.id === id);
    this.data.items = this.data.items.filter(x => x.id !== id);
    this.data.deleted[id] = new Date().toISOString();
    this.changed.add(id);
    this.scheduleSave(it ? `刪除 ${it.title}` : '刪除');
  }

  setSettings(patch) {
    this.data.settings = { ...this.data.settings, ...patch };
    this.settingsChanged = true;
    this.scheduleSave('設定');
  }

  scheduleSave(label) {
    if (this.readonly) return;
    this.pendingLabels = this.pendingLabels || new Set();
    if (label) this.pendingLabels.add(label);
    this.saveCache();
    this.onStatus('dirty');
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.save(), 1500);
  }

  async save() {
    if (this.saving) { this.again = true; return; }
    if (!this.changed.size && !this.settingsChanged) { this.onStatus('ok'); return; }
    if (this.mode === 'local') {
      this.changed.clear(); this.settingsChanged = false; this.saveCache();
      this.onStatus('local');
      return;
    }
    const labels = [...(this.pendingLabels || [])];
    this.pendingLabels = new Set();
    const msg = labels.length ? `更新：${labels.slice(0, 5).join('、')}${labels.length > 5 ? ` 等 ${labels.length} 筆` : ''}` : '更新';
    const snapshotChanged = new Set(this.changed);
    const snapshotSettings = this.settingsChanged;
    this.saving = (async () => {
      this.onStatus('saving');
      for (let attempt = 0; attempt < 4; attempt++) {
        try {
          const body = JSON.stringify(this.data, null, 1);
          const res = await this.api(`contents/${this.path}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ message: msg, content: utf8ToB64(body), ...(this.sha && { sha: this.sha }), ...(this.branch && { branch: this.branch }) }),
          });
          const j = await res.json();
          this.sha = j.content.sha;
          for (const id of snapshotChanged) this.changed.delete(id);
          if (snapshotSettings) this.settingsChanged = false;
          this.saveCache();
          this.onStatus(this.changed.size || this.settingsChanged ? 'dirty' : 'ok');
          return;
        } catch (e) {
          if (e.status === 409 || e.status === 422) {
            // 對方剛好也存了：拉最新、合併、再存
            const { data, sha } = await this.fetchRemote();
            this.data = this.merge(data);
            this.sha = sha;
            this.onRemoteChange();
            continue;
          }
          for (const l of labels) this.pendingLabels.add(l);
          this.onStatus('error', e);
          return;
        }
      }
      this.onStatus('error', new Error('多次衝突，請重新整理'));
    })();
    await this.saving;
    this.saving = null;
    if (this.again) { this.again = false; this.save(); }
  }

  // ---- 封面圖檔 ----
  async putFile(path, bytes, message) {
    if (this.mode === 'local') { (this.localFiles ||= new Map()).set(path, new Blob([bytes], { type: 'image/webp' })); return; }   // 只留在記憶體
    if (this.readonly) throw new Error('唯讀模式不能上傳');
    const body = JSON.stringify({ message, content: b64encodeBytes(bytes) });
    for (let attempt = 0; ; attempt++) {
      if (this.saving) await this.saving;   // 和存資料錯開，同時寫 GitHub 會衝突
      try { await this.api(`contents/${path}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body }); return; } catch (e) {
        if (e.status !== 409 || attempt >= 3) throw e;
        await new Promise(r => setTimeout(r, 800));
      }
    }
  }

  // ---- 其他 JSON 檔（steam.json 等）；檔案不存在回 null ----
  async readJSON(path) {
    if (this.mode === 'github') {
      try { return await (await this.api(`contents/${path}`, { headers: { Accept: 'application/vnd.github.raw' } })).json(); } catch (e) {
        if (e.status === 404) return null;
        throw e;
      }
    }
    // 訪客讀 CDN，不佔每小時 60 次的 API 額度
    const r = await fetch(this.mode === 'local' ? this.localBase + path : `${RAW}/${this.repo}/HEAD/${path}`, { cache: 'no-store' });
    if (r.status === 404) return null;
    if (!r.ok) throw new Error('GitHub ' + r.status);
    return r.json();
  }

  async writeJSON(path, obj, message) {
    if (this.mode !== 'github') throw new Error('這個模式不能寫入');
    for (let attempt = 0; ; attempt++) {
      if (this.saving) await this.saving;
      try {
        let sha;
        try { sha = (await (await this.api(`contents/${path}`)).json()).sha; } catch (e) { if (e.status !== 404) throw e; }
        await this.api(`contents/${path}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ message, content: utf8ToB64(JSON.stringify(obj) + '\n'), ...(sha && { sha }) }) });
        return;
      } catch (e) {
        if ((e.status !== 409 && e.status !== 422) || attempt >= 3) throw e;
        await new Promise(r => setTimeout(r, 800));
      }
    }
  }

  async getFileBlob(path) {
    if (this.mode === 'local') return this.localFiles?.get(path) || (await fetch(this.localBase + path)).blob();
    if (this.mode === 'public') {
      const r = await fetch(`${RAW}/${this.repo}/HEAD/${path.split('/').map(encodeURIComponent).join('/')}`);
      if (!r.ok) throw new Error('圖片 ' + r.status);
      return r.blob();
    }
    const res = await this.api(`contents/${path}`, { headers: { Accept: 'application/vnd.github.raw' } });
    return res.blob();
  }
}

function normalize(d) {
  return {
    version: d.version || 1,
    settings: d.settings || {},
    items: Array.isArray(d.items) ? d.items : [],
    deleted: d.deleted || {},
  };
}
