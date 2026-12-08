"""Makes the small images the site needs from the full photos in img/releases/.

  img/thumbs/<id>/<n>.webp   card-size copies (max 480 px wide) so phones load far less
  img/og/<id>.jpg            1200x630 link-preview picture for each release (WhatsApp, Instagram, X...)
  img/og/site.jpg            link-preview picture for the home page

Only missing or out-of-date files are made. Run locally with:  python tools/make_thumbs.py
It runs automatically before each commit when data or photos change (.githooks/pre-commit).
"""
import json
import os
import re
import sys

from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(ROOT)

THUMB_W = 480
OG_W, OG_H = 1200, 630


FORCE = os.environ.get("FORCE") == "1"   # FORCE=1 rebuilds everything


def stale(src, dst):
    return FORCE or not os.path.exists(dst) or os.path.getmtime(dst) < os.path.getmtime(src)


def open_rgb(path):
    im = Image.open(path)
    im.load()
    if im.mode in ("RGBA", "LA", "P"):
        im = im.convert("RGBA")
        bg = Image.new("RGB", im.size, (255, 255, 255))
        bg.paste(im, mask=im.split()[-1])
        return bg
    return im.convert("RGB")


def make_thumb(src, dst):
    im = open_rgb(src)
    if im.width > THUMB_W:
        im = im.resize((THUMB_W, round(im.height * THUMB_W / im.width)), Image.LANCZOS)
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    im.save(dst, "WEBP", quality=72, method=6)


def fit_on_white(im, w, h, margin=40):
    canvas = Image.new("RGB", (w, h), (255, 255, 255))
    box_w, box_h = w - 2 * margin, h - 2 * margin
    scale = min(box_w / im.width, box_h / im.height)
    im = im.resize((max(1, round(im.width * scale)), max(1, round(im.height * scale))), Image.LANCZOS)
    canvas.paste(im, ((w - im.width) // 2, (h - im.height) // 2))
    return canvas


def lead_image(r):
    imgs = r.get("images") or []
    t = r.get("thumb")
    if isinstance(t, int) or (isinstance(t, str) and t.isdigit()):
        return imgs[int(t)] if int(t) < len(imgs) else (imgs[0] if imgs else None)
    if isinstance(t, str) and t:
        return t
    return imgs[0] if imgs else None


def main():
    made_t = made_o = 0
    # 1) thumbnails for every local photo
    for dirpath, _, files in os.walk("img/releases"):
        for f in files:
            if not re.search(r"\.(webp|jpe?g|png)$", f, re.I):
                continue
            src = os.path.join(dirpath, f)
            dst = os.path.join("img/thumbs", os.path.relpath(src, "img/releases"))
            dst = os.path.splitext(dst)[0] + ".webp"
            if stale(src, dst):
                make_thumb(src, dst)
                made_t += 1

    # 2) link-preview pictures, one per release, from its card photo
    with open("data/releases.json", encoding="utf-8") as fh:
        data = json.load(fh)
    os.makedirs("img/og", exist_ok=True)
    leads = []
    for r in data.get("releases", []):
        rid = r.get("id") or r.get("sku")
        src = lead_image(r)
        if not rid or not src or src.startswith("http") or not os.path.exists(src):
            continue
        leads.append((r, src))
        dst = os.path.join("img/og", re.sub(r"[^A-Za-z0-9_.-]", "_", rid) + ".jpg")
        # rebuild when the photo changed, or the data changed (e.g. a different "thumb" was picked)
        if stale(src, dst) or stale("data/releases.json", dst):
            fit_on_white(open_rgb(src), OG_W, OG_H).save(dst, "JPEG", quality=84, optimize=True, progressive=True)
            made_o += 1

    # 3) home-page preview: four recent regular releases side by side
    picks = [src for r, src in leads if r.get("type") == "Regular"][:4]
    if picks:
        site = Image.new("RGB", (OG_W, OG_H), (255, 255, 255))
        cw, ch = OG_W // 2, OG_H // 2
        for i, src in enumerate(picks):
            tile = fit_on_white(open_rgb(src), cw, ch, margin=18)
            site.paste(tile, ((i % 2) * cw, (i // 2) * ch))
        site.save("img/og/site.jpg", "JPEG", quality=84, optimize=True, progressive=True)

    print(f"thumbnails made: {made_t}, previews made: {made_o}")


if __name__ == "__main__":
    sys.exit(main())
