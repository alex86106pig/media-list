# 批次找主題曲候選：python tools/theme-import.py [media.json 路徑]
# 1. Wikidata：中文片名 → 英文名、日文名（依首播年份挑對的作品）
# 2. 動畫：AniList 對到正確的季（依首播年月）；AnimeThemes 有開就取官方 OP／ED 歌名
# 3. YouTube（yt-dlp，不需金鑰）：每列取前 3 個候選，官方頻道、觀看數高、長度合理的排前面
# 結果寫到 data/theme-import/candidates.json（data/ 不納入版控），再用 theme-review.html 勾選
import json, math, pathlib, re, sys, time, urllib.parse, urllib.request

sys.stdout.reconfigure(encoding='utf-8')
ROOT = pathlib.Path(__file__).resolve().parent.parent
DATA = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT.parent / 'media-list-data' / 'media.json'
OUT = ROOT / 'data' / 'theme-import'
OUT.mkdir(parents=True, exist_ok=True)
CACHE_F = OUT / 'cache.json'
cache = json.loads(CACHE_F.read_text(encoding='utf-8')) if CACHE_F.exists() else {}
UA = 'media-list-theme-import/1.0 (personal script)'


def save_cache():
    CACHE_F.write_text(json.dumps(cache, ensure_ascii=False), encoding='utf-8')


def http_json(url, body=None, wait=1.0):
    for attempt in range(6):
        req = urllib.request.Request(url, data=json.dumps(body).encode() if body else None,
                                     headers={'User-Agent': UA, 'Accept': 'application/json', **({'Content-Type': 'application/json'} if body else {})})
        try:
            with urllib.request.urlopen(req, timeout=30) as r:
                time.sleep(wait)
                return json.load(r)
        except urllib.error.HTTPError as e:
            if e.code in (429, 500, 502, 503, 504) and attempt < 5:
                time.sleep(5 * (attempt + 1)); continue
            raise


def cached(key, fn):
    if key not in cache:
        cache[key] = fn(); save_cache()
    return cache[key]


# ---------- 片名處理 ----------
def base_title(t):
    t = re.sub(r'\s*[-－]?\s*(S\d+.*|第.+季.*)$', '', t, flags=re.I)
    return re.sub(r'\(\d{4}\)$', '', t).strip()


def premiere(it):
    m = re.match(r'(\d{4})年(?:(\d+)月)?', it.get('premiere') or '')
    return (int(m[1]), int(m[2]) if m[2] else None) if m else (None, None)


# ---------- Wikidata ----------
GOOD = {'Q11424', 'Q202866', 'Q5398426', 'Q63952888', 'Q581714', 'Q1259759', 'Q117467246', 'Q15416', 'Q24862', 'Q506240', 'Q93204', 'Q1366112', 'Q24856'}
SEASON = {'Q3464665', 'Q100269041', 'Q70990126'}
BAD = {'Q21198342', 'Q482994', 'Q13406463', 'Q7889', 'Q8274', 'Q1667921', 'Q196600', 'Q4167410', 'Q747381', 'Q1004'}


def wd_search(q):
    u = 'https://www.wikidata.org/w/api.php?' + urllib.parse.urlencode({'action': 'wbsearchentities', 'search': q, 'language': 'zh-tw', 'uselang': 'zh-tw', 'type': 'item', 'limit': 8, 'format': 'json'})
    return [x['id'] for x in http_json(u).get('search', [])]


def wd_entities(ids):
    u = 'https://www.wikidata.org/w/api.php?' + urllib.parse.urlencode({'action': 'wbgetentities', 'ids': '|'.join(ids), 'props': 'labels|claims|sitelinks', 'sitefilter': 'enwiki|jawiki', 'languages': 'en|ja|zh-tw|zh-hant|zh', 'format': 'json'})
    out = {}
    for qid, e in http_json(u)['entities'].items():
        cl = e.get('claims', {})
        val = lambda p: [c['mainsnak'].get('datavalue', {}).get('value') for c in cl.get(p, []) if c['mainsnak'].get('datavalue')]
        years = [int(v['time'][1:5]) for p in ('P577', 'P580') for v in val(p) if isinstance(v, dict) and v.get('time', '')[1:5].isdigit()]
        L = e.get('labels', {})
        sl = e.get('sitelinks', {})
        strip = lambda t: re.sub(r'\s*[(（][^)）]*[)）]$', '', t) if t else t
        out[qid] = {'qid': qid, 'en': strip(L.get('en', {}).get('value') or sl.get('enwiki', {}).get('title')), 'ja': strip(L.get('ja', {}).get('value') or sl.get('jawiki', {}).get('title')),
                    'types': [v['id'] for v in val('P31')], 'years': years, 'anilist': val('P8729'),
                    'tmdb_movie': val('P4947'), 'tmdb_tv': val('P4983')}
    return out


def wikidata(it):
    t = base_title(it['title'])
    qs = list(dict.fromkeys([t, t.replace('-', '：'), t.replace('-', ' '), t.split('-')[0]]))
    year = premiere(it)[0]
    best, best_s = None, -99
    for q in qs:
        ids = cached('wds:' + q, lambda: wd_search(q))
        if not ids:
            continue
        ents = cached('wde:' + ','.join(ids), lambda: wd_entities(ids))
        for rank, qid in enumerate(ids):
            e = ents.get(qid)
            if not e:
                continue
            ty = set(e['types'])
            s = -rank * 0.5
            s += 3 if ty & GOOD else 1 if ty & SEASON else 0
            s -= 6 if ty & BAD else 0
            if year and e['years']:
                s += 3 if year in e['years'] else 1 if any(abs(year - y) <= 1 for y in e['years']) else -2
            if not e['en'] and not e['ja']:
                s -= 2
            if s > best_s:
                best, best_s = e, s
        if best_s >= 4:
            break
    return best if best_s > 0 else None


# ---------- AniList ----------
ANI_Q = '''query($q:String){Page(perPage:25){media(search:$q,type:ANIME){id idMal format episodes
 title{romaji english native} startDate{year month} popularity}}}'''


def anilist_pick(names, it):
    y, m = premiere(it)
    seen = {}
    for n in names:
        if not n:
            continue
        res = cached('ani:' + n, lambda: (http_json('https://graphql.anilist.co', {'query': ANI_Q, 'variables': {'q': n}}, wait=0.8).get('data') or {}).get('Page', {}).get('media', []))
        for r in res:
            seen.setdefault(r['id'], r)
        if res:
            break
    cands = [r for r in seen.values() if r['format'] in ('TV', 'TV_SHORT', 'ONA', 'MOVIE', 'OVA')]
    if not cands:
        return None
    want_movie = it.get('category') == '動畫電影'

    def score(r):
        sy, sm = r['startDate'].get('year'), r['startDate'].get('month')
        s = 0
        if y and sy == y:
            s += 4 + (3 if m and sm == m else 0)
        elif y and sy and abs(sy - y) <= 1 and m and sm and abs((sy * 12 + sm) - (y * 12 + m)) <= 2:
            s += 4
        s += 2 if (r['format'] == 'MOVIE') == want_movie else 0
        s += math.log10((r.get('popularity') or 0) + 1) * 0.3
        return s
    return max(cands, key=score)


AT_DOWN = False


def animethemes(anilist_id):
    global AT_DOWN
    if AT_DOWN:
        return None
    u = 'https://api.animethemes.moe/anime?' + urllib.parse.urlencode({'filter[has]': 'resources', 'filter[site]': 'AniList', 'filter[external_id]': anilist_id, 'include': 'animethemes.song.artists'})
    try:
        req = urllib.request.Request(u, headers={'User-Agent': UA, 'Accept': 'application/json'})
        with urllib.request.urlopen(req, timeout=15) as r:
            d = json.load(r)
        time.sleep(0.8)
    except Exception:
        AT_DOWN = True  # 服務沒開：這次執行都改用 YouTube 搜尋，不再重試
        print('AnimeThemes 無法使用，動畫改用 YouTube 搜尋', flush=True)
        return None
    a = (d.get('anime') or [None])[0]
    if not a:
        return []
    out = []
    for t in sorted(a.get('animethemes', []), key=lambda t: (t['type'], t.get('sequence') or 1)):
        if t['type'] in ('OP', 'ED') and (t.get('sequence') or 1) == 1 and t.get('song'):
            out.append({'type': t['type'], 'song': t['song']['title'], 'artist': '、'.join(x['name'] for x in t['song'].get('artists', []))})
    return out


# ---------- YouTube ----------
_ydl = None


def yt_search(q, n=8):
    global _ydl
    def run():
        global _ydl
        if _ydl is None:
            import yt_dlp
            _ydl = yt_dlp.YoutubeDL({'quiet': True, 'no_warnings': True, 'extract_flat': True, 'skip_download': True})
        info = _ydl.extract_info(f'ytsearch{n}:{q}', download=False)
        time.sleep(1)
        return [{'id': e['id'], 'title': e.get('title') or '', 'channel': e.get('channel') or e.get('uploader') or '',
                 'views': e.get('view_count'), 'secs': int(e.get('duration') or 0)} for e in info.get('entries', []) if e and e.get('id')]
    return cached('yt:' + q, run)


OFFICIAL = re.compile(r' - Topic$|vevo$|official|公式|aniplex|toho animation|crunchyroll|muse|ani-one|kadokawa|ponycanyon|lantis|sonymusic|avex|marvel|disney|pixar|netflix|warner|universal|sony pictures|dreamworks|illumination|hbo', re.I)
JUNK = re.compile(r'reaction|react|cover|piano|guitar|tutorial|karaoke|nightcore|8d audio|1 hour|10 hours|amv|edit|fan ?made|remix|speed ?up|slowed|歌ってみた|弾いてみた|翻唱|教學|trailer|teaser|預告', re.I)


def norm(t):
    return re.sub(r'[\s\W_]+', '', (t or '').lower())


def rank(vs, must=(), names=(), want=(), avoid=()):
    names = [norm(n) for n in names if n and len(norm(n)) >= 2]
    def score(v):
        s = math.log10((v['views'] or 0) + 10)
        if OFFICIAL.search(v['channel']):
            s += 2.5
        if JUNK.search(v['title']):
            s -= 3
        if v['secs'] and v['secs'] < 60:
            s -= 4
        if v['secs'] > 900:
            s -= 3
        low = (v['title'] + ' ' + v['channel']).lower()
        s += sum(1.5 for w in must if w and w.lower() in low)
        if names and not any(n in norm(v['title'] + v['channel']) for n in names):
            s -= 5
        if want and any(w.lower() in low for w in want):
            s += 2
        s -= sum(3 for w in avoid if w.lower() in low)
        return s
    return sorted(vs, key=score, reverse=True)


def merged(queries, **kw):
    seen = {}
    for q in queries:
        for v in yt_search(q):
            seen.setdefault(v['id'], v)
    return [dict(v) for v in rank(list(seen.values()), **kw)[:3]]


def season_no(it):
    m = re.search(r'S(\d+)', it['title'], re.I) or re.match(r'第(\d+)季', it.get('season') or '')
    return int(m[1]) if m else 1


OP_W = ['オープニング', 'opening', ' op', 'op ', 'ＯＰ']
ED_W = ['エンディング', 'ending', ' ed', 'ed ', 'ＥＤ']
NOT_SONG = [' pv', 'pv ', '予告', '挿入歌', 'insert song', 'trailer', 'teaser', 'cm', 'episode', '第話']
MOVIE_AVOID = ['trailer', 'teaser', 'clip', 'scene', 'review', 'reaction', 'explained', 'behind the scenes', 'featurette', 'interview', '預告']


# ---------- 主流程 ----------
def build(it):
    cat = it.get('category') or ''
    wd = wikidata(it)
    zh = base_title(it['title'])
    en = (wd or {}).get('en') or ''
    ja = (wd or {}).get('ja') or ''
    sn = season_no(it)
    is_anime = cat in ('動畫', '動畫電影') and it.get('origin') in ('日本', '中國', None, '')
    rows = []
    info = {'en': en, 'ja': ja, 'wikidata': (wd or {}).get('qid')}
    if is_anime:
        ani = anilist_pick([ja, en, zh], it)
        themes = None
        if ani:
            info['anilist'] = ani['id']
            info['aniTitle'] = ani['title'].get('native') or ani['title'].get('romaji')
            themes = cached(f'at:{ani["id"]}', lambda: animethemes(ani['id']))
            if themes is None:
                cache.pop(f'at:{ani["id"]}', None)
            en = en or ani['title'].get('english') or ani['title'].get('romaji') or ''
        # 搜尋用的名字：去掉（TV）、第N期、Season N
        clean = lambda t: re.sub(r'\s*([(（][^)）]*[)）]|第\d+期.*|season \d+.*|\d+(st|nd|rd|th) season.*)$', '', t or '', flags=re.I).strip()
        name = clean(ja) or clean((ani or {}).get('title', {}).get('native')) or clean(en) or zh
        names = [name, clean(en), clean((ani or {}).get('title', {}).get('romaji')), clean((ani or {}).get('title', {}).get('english')), zh]
        season_w = [f'season {sn}', f'第{sn}期', f'{sn}期', f'第{sn}季', f'{sn}nd season', f'{sn}rd season', f'{sn}th season'] if sn > 1 else []
        other_seasons = [f'season {k}' for k in range(2, 7) if k != sn] + [f'第{k}期' for k in range(2, 7) if k != sn]
        info['ja'], info['en'] = name, en
        if cat == '動畫電影' and not themes:
            rows.append({'kind': '主題曲', 'label': '主題曲', 'options': merged([f'{name} 主題歌', f'{en or zh} theme song'], names=names, want=['主題歌', 'theme song', 'mv', 'music video'], avoid=['予告', 'trailer', 'teaser'])})
        else:
            for typ, kind, words, want, opp in (('OP', '片頭曲', ['ノンクレジットオープニング', 'opening'], OP_W, ED_W), ('ED', '片尾曲', ['ノンクレジットエンディング', 'ending'], ED_W, OP_W)):
                t = next((x for x in (themes or []) if x['type'] == typ), None)
                sq = f' {season_w[0]}' if season_w else ''
                if t:
                    rows.append({'kind': kind, 'label': f'{typ}：{t["song"]} / {t["artist"]}', 'song': t['song'], 'artist': t['artist'],
                                 'options': merged([f'{t["artist"]} {t["song"]}', f'{name}{sq} {typ}'], must=[t['song'], t['artist']], avoid=NOT_SONG)})
                else:
                    rows.append({'kind': kind, 'label': typ, 'options': merged([f'{name}{sq} {words[0]}', f'{en or name}{sq} {words[1]}'],
                                 names=names, want=want + season_w, avoid=opp + NOT_SONG + other_seasons + (['season 2', '第2期'] if sn == 1 else []))})
    else:
        name = en or zh
        names = [en, zh]
        if cat in ('電影', '動畫電影'):
            rows.append({'kind': '主題曲', 'label': '主題曲', 'options': merged([f'{name} main theme', f'{name} soundtrack'], names=names,
                         want=['main theme', 'theme', 'soundtrack', 'ost', 'score', 'original motion picture'], avoid=MOVIE_AVOID)})
        else:
            rows.append({'kind': '主題曲', 'label': '主題曲', 'options': merged([f'{name} theme song', f'{name} opening theme'], names=names,
                         want=['theme', 'intro', 'opening', 'title sequence', 'main title', 'ost'], avoid=MOVIE_AVOID)})
    return {'itemId': it['id'], 'title': it['title'], 'category': cat, 'premiere': it.get('premiere') or '', 'info': info, 'rows': rows}


def main():
    data = json.loads(DATA.read_text(encoding='utf-8'))
    items = [x for x in data['items'] if not x.get('themes')]
    out = []
    for i, it in enumerate(items, 1):
        try:
            r = build(it)
        except Exception as e:
            r = {'itemId': it['id'], 'title': it['title'], 'category': it.get('category') or '', 'error': str(e), 'rows': []}
        out.append(r)
        print(f'[{i}/{len(items)}] {it["title"]} → {r.get("info", {}).get("en") or r.get("info", {}).get("ja") or "?"}  {sum(1 for x in r["rows"] if x["options"])} 列' + (f'  錯誤：{r["error"]}' if r.get('error') else ''), flush=True)
        (OUT / 'candidates.json').write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding='utf-8')
    print('完成：', OUT / 'candidates.json')


if __name__ == '__main__':
    main()
