"""Make the tab icon (favicon) and the link-preview image from the red Chintok logo, on white.

Owner, 2026-12-20: "add a favicon and a link review image. use the red chintok logo and white background."

Reads  site/assets/logo-light.png  (the red-ink logo, 246 x 128, transparent background)
Writes site/favicon.ico            (16, 32 and 48 px; at the site's root, where browsers look for it)
       site/assets/favicon-32.png  (the 32 px icon as PNG, for <link rel="icon">)
       site/assets/og-image.png    (1200 x 630, the image WhatsApp, Facebook, X and others show for a link)

The logo is small, so it is never simply stretched: its ink (the alpha channel) is enlarged smoothly and its
edges are then drawn sharp again, and the ink is filled with the logo's own red. The strokes keep their shape.
For the small icons the strokes are thickened a little first, so they do not vanish at 16 px.

Run from build/:  python -B make_icons.py
"""
from pathlib import Path
from PIL import Image, ImageFilter

SITE = Path(__file__).resolve().parent.parent / 'site'
LOGO = SITE / 'assets' / 'logo-light.png'
WHITE = (255, 255, 255)


def ink_and_colour():
    """The logo's ink as an 8-bit mask cropped to its drawing, and its red (the mean colour of solid ink)."""
    im = Image.open(LOGO).convert('RGBA')
    im = im.crop(im.getchannel('A').getbbox())
    alpha = im.getchannel('A')
    solid = [p[:3] for p in im.get_flattened_data() if p[3] >= 250] if hasattr(im, 'get_flattened_data') \
        else [p[:3] for p in im.getdata() if p[3] >= 250]
    red = tuple(round(sum(c[i] for c in solid) / len(solid)) for i in range(3))
    return alpha, red


def sharp(mask, size, lo=0.32, hi=0.62):
    """Enlarge (or shrink) an ink mask to size, then redraw its soft edges as crisp ones."""
    m = mask.resize(size, Image.LANCZOS)
    a, b = int(lo * 255), int(hi * 255)
    return m.point(lambda v: 0 if v <= a else 255 if v >= b else round((v - a) * 255 / (b - a)))


def paint(mask, red, canvas, at):
    """Red ink through the mask, onto a white canvas at the given corner."""
    canvas.paste(Image.new('RGB', mask.size, red), at, mask)


def fit(mask, box_w, box_h):
    w, h = mask.size
    s = min(box_w / w, box_h / h)
    return max(1, round(w * s)), max(1, round(h * s))


def icon(mask, red, px):
    """A square icon: the whole logo across it, ink thickened so it stays visible when small."""
    grow = 5 if px <= 16 else 3
    thick = mask.filter(ImageFilter.MaxFilter(grow))
    size = fit(thick, px * 0.96, px * 0.96)
    # shrink in two steps: smooth first, then sharpen only a little (a tiny icon needs its grey edge pixels)
    m = thick.resize((size[0] * 4, size[1] * 4), Image.LANCZOS)
    m = sharp(m, size, 0.12, 0.7)
    out = Image.new('RGB', (px, px), WHITE)
    paint(m, red, out, ((px - size[0]) // 2, (px - size[1]) // 2))
    return out


def main():
    mask, red = ink_and_colour()

    # link preview: 1200 x 630, white, the logo large in the middle (inside the safe area that crops keep)
    og = Image.new('RGB', (1200, 630), WHITE)
    size = fit(mask, 760, 400)
    paint(sharp(mask, size), red, og, ((1200 - size[0]) // 2, (630 - size[1]) // 2))
    og.save(SITE / 'assets' / 'og-image.png', optimize=True)

    icons = {px: icon(mask, red, px) for px in (16, 32, 48)}
    icons[32].save(SITE / 'assets' / 'favicon-32.png', optimize=True)
    icons[48].save(SITE / 'favicon.ico', sizes=[(16, 16), (32, 32), (48, 48)], append_images=[icons[16], icons[32]])
    print('red', red, '| wrote site/favicon.ico, site/assets/favicon-32.png, site/assets/og-image.png')


if __name__ == '__main__':
    main()
