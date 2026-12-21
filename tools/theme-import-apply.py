# 把審核頁匯出的 theme-selection.json 寫進資料 repo：python tools/theme-import-apply.py <theme-selection.json> [--push]
# - 先 git pull 資料 repo，拿最新的 media.json
# - 只新增：作品已有同一個網址的主題曲就跳過，不覆蓋原有主題曲
# - 加 --push 才 commit 並推上 GitHub；沒加只寫檔，方便先看 git diff
import datetime, json, pathlib, re, secrets, subprocess, sys

sys.stdout.reconfigure(encoding='utf-8')
ROOT = pathlib.Path(__file__).resolve().parent.parent
REPO = ROOT.parent / 'media-list-data'
DATA = REPO / 'media.json'
args = [a for a in sys.argv[1:] if not a.startswith('--')]
push = '--push' in sys.argv
if not args:
    sys.exit('用法：theme-import-apply.py <theme-selection.json> [--push]')
sel = json.loads(pathlib.Path(args[0]).read_text(encoding='utf-8'))

subprocess.run(['git', '-C', str(REPO), 'pull', '--ff-only', '-q'], check=True)
data = json.loads(DATA.read_text(encoding='utf-8'))
by_id = {x['id']: x for x in data['items']}
now = datetime.datetime.now(datetime.timezone.utc).isoformat(timespec='milliseconds').replace('+00:00', 'Z')


def yt_id(u):
    m = re.search(r'(?:v=|youtu\.be/|shorts/|embed/)([\w-]{11})', u)
    return m[1] if m else None


def start_of(u):
    m = re.search(r'[?&#](?:t|start)=(?:(\d+)h)?(?:(\d+)m)?(\d+)s?', u)
    return (int(m[1] or 0) * 3600 + int(m[2] or 0) * 60 + int(m[3])) if m else 0


_ydl = None


def yt_info(vid):
    # 自己貼的網址沒有歌名：用 yt-dlp 讀影片標題與頻道（不需金鑰）
    global _ydl
    try:
        if _ydl is None:
            import yt_dlp
            _ydl = yt_dlp.YoutubeDL({'quiet': True, 'no_warnings': True, 'extract_flat': True, 'skip_download': True})
        i = _ydl.extract_info(f'https://www.youtube.com/watch?v={vid}', download=False, process=False)
        return i.get('title') or '', i.get('channel') or i.get('uploader') or ''
    except Exception:
        return '', ''


def clean_artist(a):
    a = re.sub(r' - Topic$', '', a or '').strip()
    return re.split(r' and (?:\d+ more|.+)$', a)[0].strip()


added = skipped = missing = 0
for s in sel:
    it = by_id.get(s['itemId'])
    if not it:
        missing += 1; print('找不到作品（可能已刪除）：', s.get('itemTitle')); continue
    vid = yt_id(s['url'])
    themes = it.setdefault('themes', [])
    if not vid or any(yt_id(t.get('url', '')) == vid for t in themes):
        skipped += 1; continue
    title, artist = s.get('title') or '', s.get('artist') or ''
    if not title:
        title, artist = yt_info(vid)
        print(f'  補標題：{s.get("itemTitle")} → {title or "（讀不到）"}')
    themes.append({'id': secrets.token_hex(16), 'kind': s['kind'], 'title': title, 'artist': clean_artist(artist),
                   'url': f'https://www.youtube.com/watch?v={vid}', 'start': start_of(s['url'])})
    it['updatedAt'] = now
    added += 1

DATA.write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding='utf-8', newline='\n')
print(f'新增 {added} 首、跳過 {skipped} 首（重複或網址不對）、找不到作品 {missing} 部')
if push and added:
    subprocess.run(['git', '-C', str(REPO), 'add', 'media.json'], check=True)
    subprocess.run(['git', '-C', str(REPO), 'commit', '-q', '-m', f'批次匯入主題曲 {added} 首'], check=True)
    subprocess.run(['git', '-C', str(REPO), 'push', '-q'], check=True)
    print('已推上 GitHub')
