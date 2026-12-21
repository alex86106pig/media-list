# 發佈前執行：python tools/bump-version.py [patch|minor|major]
# - 更新 VERSION（語意化版號：major 大改版／minor 新功能／patch 修正）
# - 更新 index.html 的版號：<meta name="version"> 和所有 ?v=，讓瀏覽器一定載入新檔（GitHub Pages 會快取 10 分鐘）
# 之後記得在 CHANGELOG.md 補一行，commit 後打 tag：git tag vX.Y.Z && git push --tags
import re, sys, pathlib
root = pathlib.Path(__file__).resolve().parent.parent
vf = root / 'VERSION'
cur = vf.read_text(encoding='utf-8').strip() if vf.exists() else '0.0.0'
part = sys.argv[1] if len(sys.argv) > 1 else 'patch'
ma, mi, pa = map(int, cur.split('.'))
if part == 'major': ma, mi, pa = ma + 1, 0, 0
elif part == 'minor': mi, pa = mi + 1, 0
elif part == 'patch': pa += 1
elif re.fullmatch(r'\d+\.\d+\.\d+', part): ma, mi, pa = map(int, part.split('.'))
else: sys.exit('用法：bump-version.py [patch|minor|major|X.Y.Z]')
v = f'{ma}.{mi}.{pa}'
vf.write_text(v + '\n', encoding='utf-8', newline='\n')
p = root / 'index.html'
s = p.read_text(encoding='utf-8')
s = re.sub(r'\?v=[\w.]+', '?v=' + v, s)
s = re.sub(r'<meta name="version" content="[^"]*">', f'<meta name="version" content="{v}">', s)
p.write_text(s, encoding='utf-8', newline='\n')
print(f'{cur} -> {v}')
