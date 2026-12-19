"""
Recolour the ink illustrations into one copy per theme.

Why offline instead of a CSS filter: the architecture's plan was a static
filter per theme, but invert() fixes the ink and turns the green magenta, and
any filter is one careless line away from being animated, which the motion
rules forbid. Doing it at build time means no filter in the app at all, and
exact token colours in both themes.

Mapping, per pixel:
  * green  (#2F6B4F family)  -> that theme's --accent
  * ink    (dark, low sat)   -> that theme's --ink
  * near-white fills         -> that theme's --bg, so overlaps still occlude
  * transparent              -> left alone
Alpha is untouched, so the hand-drawn antialiasing survives.
"""
from PIL import Image
import os, json

SRC = '/mnt/user-data/uploads'
OUT = '/mnt/user-data/outputs/ink'
os.makedirs(OUT, exist_ok=True)

THEMES = {
    'daylight': {'ink': (0x0F, 0x17, 0x2A), 'accent': (0x23, 0x57, 0xD9), 'bg': (0xFF, 0xFF, 0xFF)},
    'graphite': {'ink': (0xEC, 0xED, 0xEE), 'accent': (0xF2, 0xA9, 0x3B), 'bg': (0x11, 0x13, 0x15)},
}

ASSETS = [
    ('10b12ca4-image.png', 'capture',      'Onboarding 1 - catch every task'),
    ('93c90727-image.png', 'plan',         'Onboarding 2 - plan in two minutes'),
    ('8acec82b-image.png', 'shutdown',     'Onboarding 3 / Close the day'),
    ('b72fb22f-image.png', 'calendar',     'Connect calendar, step 2 of 3'),
    ('a5bd999d-image.png', 'reminders',    'Reminders, step 3 of 3'),
    ('f9ffe36d-image.png', 'offline',      'Offline / sync state'),
    ('9c185e32-image.png', 'welcome',      'Splash / welcome'),
    ('56f9e4f6-image.png', 'inbox-empty',  'Inbox, empty'),
    ('2b13ee80-image.png', 'today-empty',  'Today, nothing planned yet'),
]

LONGEST = 640  # 320 CSS px at 2x

def classify(r, g, b):
    mx, mn = max(r, g, b), min(r, g, b)
    sat = mx - mn
    if g > r + 12 and g > b + 8 and sat > 24:
        return 'accent'
    if mx < 170:
        return 'ink'
    if mn > 200:
        return 'bg'
    return 'ink' if mx < 215 else 'bg'

report = []
for fname, slug, purpose in ASSETS:
    im = Image.open(os.path.join(SRC, fname)).convert('RGBA')
    w, h = im.size
    scale = LONGEST / max(w, h)
    im = im.resize((round(w * scale), round(h * scale)), Image.LANCZOS)
    px = list(im.getdata())

    classes = [None if a < 8 else classify(r, g, b) for (r, g, b, a) in px]

    for theme, c in THEMES.items():
        out = []
        for (r, g, b, a), k in zip(px, classes):
            if k is None:
                out.append((0, 0, 0, 0))
            else:
                nr, ng, nb = c[k]
                out.append((nr, ng, nb, a))
        img = Image.new('RGBA', im.size)
        img.putdata(out)
        path = os.path.join(OUT, f'{slug}-{theme}.webp')
        img.save(path, 'WEBP', quality=90, method=6)
        report.append((f'{slug}-{theme}.webp', os.path.getsize(path), im.size, purpose))

# App icon: already on-brand and square, just produce the sizes a PWA needs.
icon = Image.open(os.path.join(SRC, 'b6e455c3-image.png')).convert('RGBA')
for size in (512, 192, 180):
    ic = icon.resize((size, size), Image.LANCZOS)
    name = 'apple-touch-icon.png' if size == 180 else f'icon-{size}.png'
    p = os.path.join(OUT, name)
    ic.save(p, 'PNG')
    report.append((name, os.path.getsize(p), (size, size), 'PWA icon'))

total = sum(s for _, s, _, _ in report)
print(f"{'file':<28}{'KB':>8}  {'size':<12} purpose")
print('-' * 86)
for n, s, sz, p in report:
    print(f'{n:<28}{s/1024:>8.1f}  {str(sz):<12} {p}')
print('-' * 86)
print(f'{"TOTAL":<28}{total/1024:>8.1f} KB   ({len(report)} files)')
