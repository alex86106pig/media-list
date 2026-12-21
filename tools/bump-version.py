# 每次發佈前執行：更新 index.html 裡的版本號，讓瀏覽器一定載入新檔（GitHub Pages 會快取 10 分鐘）
import re, time, pathlib
p = pathlib.Path(__file__).resolve().parent.parent / 'index.html'
s = p.read_text(encoding='utf-8')
v = time.strftime('%Y%m%d%H%M%S')
s2 = re.sub(r'\?v=\w+', '?v=' + v, s)
p.write_text(s2, encoding='utf-8', newline='\n')
print('version', v, 'replaced', len(re.findall(r'\?v=\w+', s)))
