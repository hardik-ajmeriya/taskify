"""
Recolour the ink illustrations into one copy per theme.

Why offline instead of a CSS filter: the architecture's plan was a static
filter per theme, but invert() fixes the ink and turns the green magenta, and
any filter is one careless line away from being animated, which the motion
rules forbid. Doing it at build time means no filter in the app at all, and
exact token colours in every theme.

Mapping, per pixel:
  * green  (#2F6B4F family)  -> that theme's --accent
  * ink    (dark, low sat)   -> that theme's --ink
  * near-white fills         -> that theme's --bg, so overlaps still occlude
  * transparent              -> left alone
Alpha is untouched, so the hand-drawn antialiasing survives.

Run from the repo root:   python scripts/build-illustrations.py
Reads  design/illustrations-src/*.png   (the masters, committed)
Writes public/ink/*.webp                (one per illustration per theme)

Re-runnable: it reads from the repo rather than from a chat upload, so adding
a fifth theme is one entry in THEMES and one command.
"""
from PIL import Image
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'design', 'illustrations-src')
OUT = os.path.join(ROOT, 'public', 'ink')
os.makedirs(OUT, exist_ok=True)

# Must match the [data-theme] blocks in app/globals.css.
THEMES = {
    'daylight': {'ink': (0x0F, 0x17, 0x2A), 'accent': (0x23, 0x57, 0xD9), 'bg': (0xFF, 0xFF, 0xFF)},
    'graphite': {'ink': (0xEC, 0xED, 0xEE), 'accent': (0xF2, 0xA9, 0x3B), 'bg': (0x11, 0x13, 0x15)},
    'meadow':   {'ink': (0x1F, 0x1D, 0x1A), 'accent': (0x2F, 0x6B, 0x4F), 'bg': (0xF6, 0xF3, 0xEC)},
    'forest':   {'ink': (0xE8, 0xEE, 0xE9), 'accent': (0x4F, 0xA9, 0x7A), 'bg': (0x0F, 0x15, 0x12)},
}

ASSETS = [
    ('capture',      'Onboarding 1 - catch every task'),
    ('plan',         'Onboarding 2 - plan in two minutes'),
    ('shutdown',     'Onboarding 3 / Close the day'),
    ('calendar',     'Connect calendar, step 2 of 3'),
    ('reminders',    'Reminders, step 3 of 3'),
    ('offline',      'Offline / sync state'),
    ('welcome',      'Splash / welcome'),
    ('inbox-empty',  'Inbox, empty'),
    ('today-empty',  'Today, nothing planned yet'),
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
for slug, purpose in ASSETS:
    im = Image.open(os.path.join(SRC, f'{slug}.png')).convert('RGBA')
    w, h = im.size
    scale = LONGEST / max(w, h)
    im = im.resize((round(w * scale), round(h * scale)), Image.LANCZOS)
    px = list(im.getdata())

    # Classified once per illustration, reused for every theme.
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
icon_src = os.path.join(SRC, 'app-icon.png')
if os.path.exists(icon_src):
    icon = Image.open(icon_src).convert('RGBA')
    for size in (512, 192, 180):
        ic = icon.resize((size, size), Image.LANCZOS)
        name = 'apple-touch-icon.png' if size == 180 else f'icon-{size}.png'
        p = os.path.join(ROOT, 'public', name)
        ic.save(p, 'PNG')
        report.append((name, os.path.getsize(p), (size, size), 'PWA icon'))

total = sum(s for _, s, _, _ in report)
print(f"{'file':<30}{'KB':>8}  {'size':<12} purpose")
print('-' * 90)
for n, s, sz, p in report:
    print(f'{n:<30}{s / 1024:>8.1f}  {str(sz[0]) + "x" + str(sz[1]):<12} {p}')
print('-' * 90)
print(f'{len(report)} files, {total / 1024:.0f} KB total')
