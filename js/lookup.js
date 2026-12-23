// 自動查詢：TMDB（劇、電影、動畫，中文搜尋佳）＋ AniList（動畫，免金鑰，日文/英文名較準）
// IMDb：TMDB 直接給 imdb_id；AniList 沒有，存英文名讓資料 repo 的每日同步用 IMDb 官方資料集配對

const TMDB = 'https://api.themoviedb.org/3';
const TMDB_IMG = 'https://image.tmdb.org/t/p/w342';
const ANILIST = 'https://graphql.anilist.co';

// ---------- 對應表 ----------
const COUNTRY = { JP: '日本', CN: '中國', TW: '台灣', KR: '韓國', IN: '印度', HK: '中國' };
const LANG = { ja: '日本', zh: '中國', ko: '韓國', hi: '印度', cn: '中國' };
const westCountry = c => ['US', 'GB', 'CA', 'AU', 'FR', 'DE', 'ES', 'IT', 'NZ', 'IE', 'SE', 'DK', 'NO', 'BE', 'NL'].includes(c);

function originFrom(countries = [], lang) {
  for (const c of countries) if (COUNTRY[c]) return COUNTRY[c];
  if (countries.some(westCountry)) return '歐美';
  if (LANG[lang]) return LANG[lang];
  if (['en', 'fr', 'de', 'es', 'it'].includes(lang)) return '歐美';
  return '';
}

const TMDB_GENRE_TAG = {
  28: '戰鬥', 10759: '戰鬥', 35: '搞笑', 18: '劇情', 14: '奇幻', 10765: '奇幻', 878: '奇幻',
  27: '恐怖', 9648: '懸疑', 53: '懸疑', 80: '懸疑', 10749: '戀愛', 10402: '音樂', 10764: '實境',
};
const ANI_GENRE_TAG = {
  Action: '戰鬥', Comedy: '搞笑', Drama: '劇情', Fantasy: '奇幻', Horror: '恐怖', Mystery: '懸疑',
  Psychological: '懸疑', Thriller: '懸疑', Romance: '戀愛', Music: '音樂', 'Slice of Life': '日常',
  Sports: '運動', 'Mahou Shoujo': '奇幻',
};
const ANI_TAG_TAG = {
  Isekai: '異世界', Iyashikei: '治癒', Gore: '血腥', 'Super Power': '英雄', Superhero: '英雄',
  Tragedy: '致鬱', 'Coming of Age': '勵志', Survival: '懸疑',
};

const ym = s => { if (!s) return ''; const [y, m] = s.split('-'); return m ? `${y}年${Number(m)}月` : `${y}年`; };

function popularityTMDB(voteCount, isAnime) {
  const v = voteCount || 0;
  const [a, b, c] = isAnime ? [1500, 400, 80] : [8000, 1500, 200];
  return v >= a ? '霸權' : v >= b ? '有名' : v >= c ? '普通' : '冷門';
}
function popularityAni(pop) {
  const v = pop || 0;
  return v >= 300000 ? '霸權' : v >= 100000 ? '有名' : v >= 20000 ? '普通' : '冷門';
}

// ---------- TMDB ----------
function tmdbFetch(path, key, params = {}) {
  const isBearer = key.length > 40;
  const q = new URLSearchParams({ language: 'zh-TW', ...params });
  if (!isBearer) q.set('api_key', key);
  return fetch(`${TMDB}${path}?${q}`, { headers: isBearer ? { Authorization: `Bearer ${key}` } : {} })
    .then(r => { if (!r.ok) throw new Error(`TMDB ${r.status}`); return r.json(); });
}

async function searchTMDB(query, key) {
  const j = await tmdbFetch('/search/multi', key, { query, include_adult: 'false' });
  return (j.results || []).filter(r => r.media_type === 'tv' || r.media_type === 'movie').slice(0, 10).map(r => ({
    source: 'tmdb', type: r.media_type, id: r.id,
    title: r.name || r.title, original: r.original_name || r.original_title,
    year: (r.first_air_date || r.release_date || '').slice(0, 4),
    poster: r.poster_path ? TMDB_IMG + r.poster_path : null,
    kind: r.media_type === 'movie' ? (r.genre_ids?.includes(16) ? '動畫電影' : '電影') : (r.genre_ids?.includes(16) ? '動畫' : '劇'),
  }));
}

async function detailsTMDB(c, key, tagOptions) {
  if (c.type === 'movie') {
    const d = await tmdbFetch(`/movie/${c.id}`, key);
    const isAnime = d.genres.some(g => g.id === 16);
    const base = {
      category: isAnime ? '動畫電影' : '電影',
      origin: originFrom(d.production_countries.map(x => x.iso_3166_1), d.original_language),
      popularity: popularityTMDB(d.vote_count, isAnime),
      tags: mapTags(d.genres.map(g => TMDB_GENRE_TAG[g.id]), tagOptions),
      cover: d.poster_path ? TMDB_IMG + d.poster_path : null,
      tmdb: `movie/${d.id}`,
      imdb: d.imdb_id || '',
      zhTitle: d.title,
    };
    return { variants: [{ label: '電影', fields: { ...base, season: '全1部', episodes: 1, minutes: d.runtime || null, premiere: ym(d.release_date) } }] };
  }
  const d = await tmdbFetch(`/tv/${c.id}`, key, { append_to_response: 'external_ids' });
  const isAnime = d.genres.some(g => g.id === 16);
  const isReality = d.genres.some(g => g.id === 10764);
  const seasons = (d.seasons || []).filter(s => s.season_number > 0 && s.episode_count > 0);
  const ended = d.status === 'Ended' || d.status === 'Canceled';
  const runtime0 = d.episode_run_time?.[0] || null;
  const base = {
    category: isAnime ? '動畫' : isReality ? '實境秀' : '劇',
    origin: originFrom(d.origin_country, d.original_language),
    popularity: popularityTMDB(d.vote_count, isAnime),
    tags: mapTags(d.genres.map(g => TMDB_GENRE_TAG[g.id]), tagOptions),
    cover: d.poster_path ? TMDB_IMG + d.poster_path : null,
    tmdb: `tv/${d.id}`,
    imdb: d.external_ids?.imdb_id || '',
    zhTitle: d.name,
  };
  const n = seasons.length;
  const total = seasons.reduce((a, s) => a + s.episode_count, 0);
  const variants = [];
  variants.push({
    label: n > 1 ? `整部（${ended ? `全${n}季` : `第1~${n}季`}，${total} 集）` : `整部（${total} 集）`,
    fields: { ...base, season: n > 1 ? (ended ? `全${n}季` : `第1~${n}季`) : (ended ? '全1季' : '第1季'), episodes: total || d.number_of_episodes || null, minutes: runtime0, premiere: ym(d.first_air_date) },
    seasonNo: null,
  });
  for (const s of seasons) {
    variants.push({
      label: `第${s.season_number}季（${s.episode_count} 集${s.air_date ? '，' + ym(s.air_date) : ''}）`,
      fields: { ...base, season: `第${s.season_number}季`, episodes: s.episode_count, minutes: runtime0, premiere: ym(s.air_date), cover: s.poster_path ? TMDB_IMG + s.poster_path : base.cover },
      seasonNo: s.season_number,
    });
  }
  // 預設：只有一季 → 整部；多季 → 最新一季
  const defaultIndex = n > 1 && !ended ? variants.length - 1 : 0;
  return { variants, defaultIndex, needRuntime: !runtime0, tvId: d.id };
}

// TMDB 沒給單集分鐘時，抓該季各集平均
export async function seasonRuntime(tvId, seasonNo, key) {
  try {
    const s = await tmdbFetch(`/tv/${tvId}/season/${seasonNo || 1}`, key);
    const rts = (s.episodes || []).map(e => e.runtime).filter(Boolean);
    if (!rts.length) return null;
    return Math.round(rts.reduce((a, b) => a + b, 0) / rts.length);
  } catch { return null; }
}

// ---------- AniList ----------
const ANI_Q = `query($q:String){Page(perPage:10){media(search:$q,type:ANIME,sort:SEARCH_MATCH){
 id title{romaji english native} synonyms format status episodes duration
 startDate{year month} countryOfOrigin genres tags{name rank} popularity coverImage{large} }}}`;

async function searchAniList(query) {
  const r = await fetch(ANILIST, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ query: ANI_Q, variables: { q: query } }) });
  if (!r.ok) throw new Error(`AniList ${r.status}`);
  const j = await r.json();
  return (j.data?.Page?.media || []).map(m => ({
    source: 'anilist', type: m.format, id: m.id,
    title: m.title.native || m.title.romaji, original: m.title.english || m.title.romaji,
    year: m.startDate?.year ? String(m.startDate.year) : '',
    poster: m.coverImage?.large || null,
    kind: m.format === 'MOVIE' ? '動畫電影' : '動畫',
    raw: m,
  }));
}

function seasonFromTitle(m) {
  const all = [m.title.romaji, m.title.english, m.title.native, ...(m.synonyms || [])].filter(Boolean).join(' ');
  const r = all.match(/(?:Season|第)\s*(\d+)\s*(?:期|季)?/i) || all.match(/(\d+)(?:nd|rd|th) Season/i);
  return r ? `第${r[1]}季` : '第1季';
}

function detailsAniList(c, tagOptions) {
  const m = c.raw;
  const isMovie = m.format === 'MOVIE';
  const tags = [
    ...(m.genres || []).map(g => ANI_GENRE_TAG[g]),
    ...(m.tags || []).filter(t => t.rank >= 60).map(t => ANI_TAG_TAG[t.name]),
  ];
  const fields = {
    category: isMovie ? '動畫電影' : '動畫',
    origin: COUNTRY[m.countryOfOrigin] || '',
    popularity: popularityAni(m.popularity),
    tags: mapTags(tags, tagOptions),
    cover: m.coverImage?.large || null,
    season: isMovie ? '全1部' : seasonFromTitle(m),
    episodes: isMovie ? 1 : (m.episodes || null),
    minutes: m.duration || null,
    premiere: m.startDate?.year ? `${m.startDate.year}年${m.startDate.month ? m.startDate.month + '月' : ''}` : '',
    anilist: m.id,
    enTitle: m.title.english || m.title.romaji || '',
  };
  return { variants: [{ label: isMovie ? '電影' : '這一季', fields }], defaultIndex: 0 };
}

function mapTags(list, options) {
  const out = [];
  for (const t of list) if (t && !out.includes(t) && (!options || options.includes(t))) out.push(t);
  return out.slice(0, 4);
}

// ---------- 英文片名（找主題曲用）----------
// 回傳 { title, sure }；sure=false 表示是用片名比對來的，可能對錯作品
// 順序：AniList id → TMDB id → TMDB 以中文片名搜尋（要金鑰）→ AniList 以片名搜尋（動畫，免金鑰，準確度較差）
const aniTitle = async (query, variables) => {
  const r = await fetch(ANILIST, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ query, variables }) });
  const t = (await r.json()).data?.Media?.title;
  return t ? (t.english || t.romaji || '') : '';
};
export async function englishTitle(it, tmdbKey) {
  const name = String(it.title || '').replace(/\s*[-－]?\s*(S\d+|第.+季)$/i, '').trim();
  try { if (it.anilist) { const t = await aniTitle('query($id:Int){Media(id:$id){title{english romaji}}}', { id: Number(it.anilist) }); if (t) return { title: t, sure: true }; } } catch { /* 下一個 */ }
  if (tmdbKey) {
    try {
      if (/^(movie|tv)\/\d+$/.test(it.tmdb || '')) {
        const d = await tmdbFetch(`/${it.tmdb}`, tmdbKey, { language: 'en-US' });
        if (d.title || d.name) return { title: d.title || d.name, sure: true };
      }
      const j = await tmdbFetch('/search/multi', tmdbKey, { query: name, language: 'en-US', include_adult: 'false' });
      const r = (j.results || []).find(x => x.media_type === 'tv' || x.media_type === 'movie');
      if (r && (r.title || r.name)) return { title: r.title || r.name, sure: false };
    } catch { /* 下一個 */ }
  }
  if (/動畫/.test(it.category || '')) {
    try { const t = await aniTitle('query($q:String){Media(search:$q,type:ANIME){title{english romaji}}}', { q: name }); if (t) return { title: t, sure: false }; } catch { /* 查不到 */ }
  }
  return { title: '', sure: false };
}

// ---------- 由 YouTube 影片標題猜歌名、歌手 ----------
const NOISE = /official|music\s*video|\bM\/?V\b|lyrics?|audio|visuali[sz]er|remaster|\b4K\b|\bHD\b|full ver|creditless|non-?credit|ノンクレジット|歌詞|動態|高音質|完整版|官方|主題歌|主題曲|片頭|片尾|插曲|テーマ|オープニング|エンディング|\bfrom\b|\bOP\b|\bED\b|\bOST\b|soundtrack|anime|アニメ|sing-along/i;
const SHOW = /(アニメ|映画|ドラマ|電影|劇場版|動畫|影集|電視劇|anime|movie)\s*$/i;   // 書名號前面是這些字，代表框住的是作品名
const CUT = /\s*[|｜／│♪]\s*|\s+\/\s+/;
const STUDIO = /anime|animation|アニメ|アニプレックス|映画|劇場版|warner|crunchyroll|soundtrack|marvel|disney|pictures|movie|動畫|追劇/i;   // 頻道是動畫公司或片商，不是歌手
const trimBits = t => t.replace(/[(（\[［【〔《][^)）\]］】〕》]*[)）\]］】〕》]/g, m => NOISE.test(m) ? ' ' : m)
  .replace(/\s*[-–—－]?\s*(official\s*)?(music\s*video|lyrics?\s*video|MUSiC CLiP|audio|video|\bMV\b)\s*[-－]?\s*$/i, '').replace(/\s+/g, ' ').replace(/^[\s\-–—－:：]+|[\s\-–—－:：]+$/g, '').trim();
const cleanChannel = ch => String(ch || '').replace(/ - Topic$/, '').replace(/VEVO$/, '').replace(/\s*[-－]?\s*(official\s*)?(youtube)?\s*(channel)?\s*$/i, '').replace(/\s*(公式|官方)?(チャンネル|頻道)$/, '').trim();
export function parseSong(title, channel) {
  const raw = String(title || '').trim(), ch = cleanChannel(channel);
  if (/ - Topic$/.test(channel || '')) return { title: raw, artist: ch };   // YouTube Music 自動產生的頻道，標題就是歌名
  const chArtist = STUDIO.test(ch) ? '' : ch;
  const clean = x => trimBits(x.replace(/【\s*(MV|PV|OFFICIAL)\s*】/gi, ' ').replace(/[\p{Extended_Pictographic}【】]/gu, ' '));
  // 歌手「歌名」、「歌名」歌手、"歌名" by 歌手；框住作品名的不算
  const quoted = [...raw.matchAll(/[「『《“"]([^」』》”"]+)[」』》”"]/g)].map(m => ({ song: m[1].trim(), before: raw.slice(0, m.index), after: raw.slice(m.index + m[0].length) }))
    .filter(q => !SHOW.test(q.before) && !/\bfrom\s*$/i.test(q.before) && !/[(（][^)）]*$/.test(q.before) && !/^\s*(ノンクレジット|第\d|\d期|主題歌|オープニング|エンディング|OP|ED|\[|公式)/.test(q.after))
    .map(q => {
      const lead = clean(q.before.split(CUT).pop().replace(/^.*[」』》：]/, ''));
      const by = (q.after.match(/^\s*by\s+([^|｜／([（]+)/i) || (!lead && q.after.match(/^\s*[-–—]?\s*([^|｜／#([（]+)/)) || [])[1];
      const singer = by ? clean(by) : lead;
      return { song: q.song, singer: singer && !NOISE.test(singer) && !/opening|ending|^第.*[期季]$/i.test(singer) ? singer : '' };
    });
  if (quoted.length) {
    const q = quoted.find(x => x.singer) || quoted[0];
    return { title: q.song, artist: q.singer || chArtist };
  }
  // 歌手 - 歌名
  const part = raw.split(CUT).find(x => /\s[-–—]\s/.test(x));
  if (part) {
    const [left, ...rest] = clean(part).split(/\s+[-–—]\s+/);
    const song = clean(rest[0] || '');
    if (song && left) {
      if (/^(official |main )*(theme|titles?|opening|ending|OP|ED)\b/i.test(song) && !/^main titles/i.test(song)) return { title: `${left} ${song}`, artist: chArtist };
      if (/opening|ending|\b(OP|ED)\b|^theme of/i.test(left)) return { title: song, artist: chArtist };
      return { title: song, artist: left };
    }
  }
  return { title: clean(raw.split(CUT)[0]) || raw, artist: chArtist };
}
// 用網址查影片標題（YouTube 官方 oEmbed，免金鑰）
export async function songFromUrl(videoId) {
  const r = await fetch('https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent('https://www.youtube.com/watch?v=' + videoId), { signal: AbortSignal.timeout(10000) });
  if (!r.ok) throw new Error(r.status === 404 || r.status === 400 ? '找不到這支影片' : r.status === 401 || r.status === 403 ? '這支影片不公開資訊' : 'YouTube ' + r.status);
  const j = await r.json();
  return parseSong(j.title, j.author_name);
}

// Spotify 官方 oEmbed，免金鑰；只給歌名，沒有歌手。偶爾會逾時，失敗再試一次
export async function songFromSpotify(trackId, retry = true) {
  const r = await fetch('https://open.spotify.com/oembed?url=' + encodeURIComponent('https://open.spotify.com/track/' + trackId), { signal: AbortSignal.timeout(10000) });
  if (r.status >= 500 && retry) return songFromSpotify(trackId, false);
  if (!r.ok) throw new Error(r.status === 404 || r.status === 400 ? '找不到這首歌' : 'Spotify ' + r.status);
  return { title: (await r.json()).title || '', artist: '' };
}

// ---------- 對外 ----------
export async function search(query, { tmdbKey, source }) {
  const jobs = [];
  if (tmdbKey && source !== 'anilist') jobs.push(searchTMDB(query, tmdbKey));
  if (source !== 'tmdb') jobs.push(searchAniList(query));
  const res = await Promise.allSettled(jobs);
  const out = []; const errors = [];
  for (const r of res) r.status === 'fulfilled' ? out.push(...r.value) : errors.push(r.reason.message);
  return { results: out, errors };
}

export async function details(c, { tmdbKey, tagOptions }) {
  if (c.source === 'tmdb') return detailsTMDB(c, tmdbKey, tagOptions);
  return detailsAniList(c, tagOptions);
}
