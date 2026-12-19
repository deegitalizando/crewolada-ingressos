"""Remove fundos das logos e gera PNGs transparentes prontos para animar."""
import sys
from collections import deque
import numpy as np
from PIL import Image, ImageFilter

A = sys.argv[1]  # pasta assets
OUT = A + "/logos/"


def load(name):
    return np.asarray(Image.open(A + "/" + name).convert("RGB")).astype(np.float32)


def save(rgb, alpha, name):
    rgba = np.dstack([np.clip(rgb, 0, 255), np.clip(alpha, 0, 1) * 255]).astype(np.uint8)
    im = Image.fromarray(rgba, "RGBA")
    im = im.crop(im.getbbox())
    im.save(OUT + name)
    print(name, im.size)


def white_on_dark(img, lo, hi):
    """Logo branca sobre fundo escuro: alpha pela luminância mínima."""
    m = img.min(axis=2)
    a = np.clip((m - lo) / (hi - lo), 0, 1)
    return np.full_like(img, 255), a


def glow_on_black(img):
    """Logo brilhante sobre preto: alpha = canal máximo, cor despremultiplicada."""
    a = img.max(axis=2) / 255.0
    a = np.clip((a - 0.06) / 0.94, 0, 1)
    rgb = np.where(a[..., None] > 0.001, img / np.maximum(a[..., None], 1e-3), 0)
    return np.clip(rgb, 0, 255), a


def flood_bg(img, tol):
    """Flood fill a partir das bordas: pixels parecidos com a cor de fundo."""
    h, w, _ = img.shape
    bg = np.median(np.concatenate([img[0], img[-1], img[:, 0], img[:, -1]]), axis=0)
    d = np.sqrt(((img - bg) ** 2).sum(axis=2))
    close = d < tol
    seen = np.zeros((h, w), bool)
    q = deque()
    for x in range(w):
        for y in (0, h - 1):
            if close[y, x] and not seen[y, x]:
                seen[y, x] = True; q.append((y, x))
    for y in range(h):
        for x in (0, w - 1):
            if close[y, x] and not seen[y, x]:
                seen[y, x] = True; q.append((y, x))
    while q:
        y, x = q.popleft()
        for ny, nx in ((y + 1, x), (y - 1, x), (y, x + 1), (y, x - 1)):
            if 0 <= ny < h and 0 <= nx < w and not seen[ny, nx] and close[ny, nx]:
                seen[ny, nx] = True; q.append((ny, nx))
    return seen, d, bg


# 1) Marcio Naculla: branco sobre azul
img = load("1.jpg")
rgb, a = white_on_dark(img, 120, 200)
save(rgb, a, "marcio.png")

# 2) Mano Cris: arte colorida sobre cinza escuro -> flood fill
img = load("2.jpg")
bgmask, d, bg = flood_bg(img, 28)
alpha = (~bgmask).astype(np.float32)
alpha = np.asarray(Image.fromarray((alpha * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(0.8))) / 255.0
save(img, alpha, "manocris.png")

# 3) DJ Blayd: cromado com brilho sobre preto
img = load("3.jpg")
rgb, a = glow_on_black(img)
save(rgb, a, "blayd.png")

# 4) DJ Dee: preto sobre branco -> versão branca
img = load("4.webp")
m = img.min(axis=2)
a = np.clip((235 - m) / 180, 0, 1)
save(np.full_like(img, 255), a, "dee.png")


def unblend_white(img, solid_min=20):
    mn = img.min(axis=2)
    a = np.clip((250 - mn) / (250 - solid_min), 0, 1)
    rgb = (img - 255 * (1 - a[..., None])) / np.maximum(a[..., None], 1e-3)
    return np.clip(rgb, 0, 255), a


# 5) Aliance Brasil: versão para fundo escuro (azul-marinho -> branco, laranja mantido)
img = load("5.png")
rgb, a = unblend_white(img, 25)
navy = rgb[..., 2] > rgb[..., 0] + 10
rgb[navy] = 255
save(rgb, a, "aliance_white.png")
rgb2, a2 = unblend_white(img, 25)
save(rgb2, a2, "aliance_color.png")

# 6/7) Crewolada: versão transparente original + versão "sticker" com borda branca
for src, name in (("7.png", "crewolada"), ("6.png", "macaco")):
    img = load(src)
    rgb, a = unblend_white(img, 10)
    save(rgb, a, name + ".png")
    # sticker: dilata a máscara e preenche com branco por trás
    pad = 60
    im = Image.fromarray((a * 255).astype(np.uint8))
    big = Image.new("L", (im.width + pad * 2, im.height + pad * 2), 0)
    big.paste(im, (pad, pad))
    mask = big.point(lambda v: 255 if v > 20 else 0).filter(ImageFilter.MaxFilter(41)).filter(ImageFilter.GaussianBlur(2))
    mask = mask.point(lambda v: 255 if v > 128 else 0).filter(ImageFilter.GaussianBlur(1.2))
    sticker = Image.new("RGBA", big.size, (255, 255, 255, 0))
    sticker.putalpha(mask)
    logo = Image.fromarray(np.dstack([rgb, a * 255]).astype(np.uint8), "RGBA")
    sticker.alpha_composite(logo, (pad, pad))
    sticker = sticker.crop(sticker.getbbox())
    sticker.save(OUT + name + "_sticker.png")
    print(name + "_sticker.png", sticker.size)
