# Draw original pixel-art tree sprites (broadleaf, palm) with outline and 3-tone shading.
import math, sys
from PIL import Image
out = sys.argv[1]
OUT = (22, 30, 24, 255)

def outline(img):
    w, h = img.size; px = img.load(); src = img.copy().load()
    for y in range(h):
        for x in range(w):
            if src[x, y][3] == 0 and any(0 <= x+dx < w and 0 <= y+dy < h and src[x+dx, y+dy][3] and src[x+dx, y+dy] != OUT for dx, dy in ((1,0),(-1,0),(0,1),(0,-1))):
                px[x, y] = OUT
    return img

def shade(base, light, dark, nx, ny):
    d = -0.6 * nx - 0.8 * ny  # light from upper left
    return light if d > 0.35 else dark if d < -0.25 else base

def broadleaf(w=44, h=56, seed=3):
    img = Image.new('RGBA', (w, h)); p = img.load()
    for y in range(h - 16, h - 1):
        for x in range(w // 2 - 2, w // 2 + 2): p[x, y] = (110, 72, 44, 255) if x < w // 2 + 1 else (80, 50, 32, 255)
    blobs = [(22, 20, 14), (13, 27, 9), (31, 27, 10), (22, 32, 10), (16, 15, 8), (29, 14, 8)]
    pal = [(64, 138, 72, 255), (116, 186, 92, 255), (36, 92, 56, 255)]
    for y in range(h):
        for x in range(w):
            for cx, cy, r in blobs:
                dx, dy = x - cx, y - cy
                if dx*dx + dy*dy <= r*r:
                    nx, ny = dx / r, dy / r
                    # each blob shaded on its own, so clumps read as clumps
                    c = shade(*pal, nx, ny)
                    if (x * 7 + y * 13) % 11 == 0 and c == pal[0]: c = pal[1]
                    p[x, y] = c
    return outline(img)

def palm(w=52, h=64):
    img = Image.new('RGBA', (w, h)); p = img.load()
    for i in range(42):  # curved trunk, ringed
        t = i / 41; x = int(26 + 6 * math.sin(t * 1.9)); y = h - 2 - i
        for dx in (-1, 0, 1): p[x + dx, y] = (150, 108, 64, 255) if (i // 3) % 2 else (118, 82, 46, 255)
    top = (int(26 + 6 * math.sin(1.9)), h - 44)
    pal = [(70, 150, 70, 255), (128, 200, 100, 255), (38, 96, 54, 255)]
    for ang, L in [(-3.0, 22), (-2.5, 20), (-1.95, 15), (-1.2, 15), (-0.65, 20), (-0.15, 22), (2.6, 13), (0.55, 13)]:
        for s in range(L):
            t = s / L
            x = top[0] + math.cos(ang) * s; y = top[1] + math.sin(ang) * s + 0.022 * s * s
            wdt = 2.6 * math.sin(math.pi * min(1, t * 1.3 + 0.1))
            for o in range(-int(wdt), int(wdt) + 1):
                xx, yy = int(round(x)), int(round(y + o))
                if 0 <= xx < w and 0 <= yy < h: p[xx, yy] = pal[1] if o < 0 else pal[2] if o > 0 else pal[0]
    for dx, dy in ((0, 1), (2, 2), (-2, 2)):
        p[top[0] + dx, top[1] + dy] = (120, 70, 40, 255)
    return outline(img)

broadleaf().save(f'{out}/broadleaf.png')
palm().save(f'{out}/palm.png')
