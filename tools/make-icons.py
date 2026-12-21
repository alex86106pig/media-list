# 產生主畫面圖示（PWA）：python tools/make-icons.py
# 不需要額外套件；深色底＋藍色圓角方塊＋白色播放三角形，圖案在中央 60% 內（maskable 安全區）
import math, pathlib, struct, zlib

root = pathlib.Path(__file__).resolve().parent.parent
out = root / 'icons'
out.mkdir(exist_ok=True)

BG = (0x16, 0x16, 0x1a)
CARD = (0x6e, 0x8b, 0xff)
PLAY = (0xff, 0xff, 0xff)


def rounded_rect(x, y, cx, cy, hw, hh, r):
    dx = max(abs(x - cx) - (hw - r), 0)
    dy = max(abs(y - cy) - (hh - r), 0)
    return math.hypot(dx, dy) <= r


def in_triangle(x, y, pts):
    (x1, y1), (x2, y2), (x3, y3) = pts
    d1 = (x - x2) * (y1 - y2) - (x1 - x2) * (y - y2)
    d2 = (x - x3) * (y2 - y3) - (x2 - x3) * (y - y3)
    d3 = (x - x1) * (y3 - y1) - (x3 - x1) * (y - y1)
    neg = d1 < 0 or d2 < 0 or d3 < 0
    pos = d1 > 0 or d2 > 0 or d3 > 0
    return not (neg and pos)


def color_at(u, v):
    # u, v 為 0..1 的座標
    if not rounded_rect(u, v, 0.5, 0.5, 0.29, 0.29, 0.07):
        return BG
    tri = [(0.42, 0.36), (0.42, 0.64), (0.65, 0.5)]
    return PLAY if in_triangle(u, v, tri) else CARD


def render(size, ss=4):
    rows = []
    for py in range(size):
        row = bytearray([0])
        for px in range(size):
            r = g = b = 0
            for sy in range(ss):
                for sx in range(ss):
                    c = color_at((px + (sx + 0.5) / ss) / size, (py + (sy + 0.5) / ss) / size)
                    r += c[0]; g += c[1]; b += c[2]
            n = ss * ss
            row += bytes((round(r / n), round(g / n), round(b / n)))
        rows.append(bytes(row))
    return b''.join(rows)


def png(size, raw):
    def chunk(t, d):
        return struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d) & 0xffffffff)
    ihdr = struct.pack('>IIBBBBB', size, size, 8, 2, 0, 0, 0)
    return b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', ihdr) + chunk(b'IDAT', zlib.compress(raw, 9)) + chunk(b'IEND', b'')


for s in (180, 192, 512):
    (out / f'icon-{s}.png').write_bytes(png(s, render(s)))
    print(f'icons/icon-{s}.png')
