#!/usr/bin/env python3
"""Render a vertical 1080x1920 Reels/TikTok video from product photos + on-screen text.

Usage:
    python make_reel.py spec.json [--preview]
    (--preview also saves <video>.preview.png, one frame per scene, to check the layout)

spec.json (paths are relative to the spec file):
{
  "output": "reel.mp4",
  "brand": "Lina Style DZ",            # optional, small watermark at the top
  "accent": "#E63946",                  # optional, main color for cards
  "images": ["photo1.jpg", "photo2.jpg"],  # optional; no images -> animated color background
  "music": "music.mp3",                 # optional background track (volume lowered)
  "voiceover": "voice.m4a",             # optional, the merchant's recorded voice
  "scenes": [
    {"duration": 3, "text": "فريت بلا زيت؟!", "style": "hook", "image": 0},
    {"duration": 5, "text": "ريحة الزيت؟ الوسخ؟", "image": 1},
    {"duration": 5, "text": "12 900 دج", "old": "15 500 دج", "style": "price"},
    {"duration": 5, "text": "الدفع عند الاستلام", "sub": "التوصيل لـ 58 ولاية", "style": "cta"}
  ]
}

Styles: "hook" (big, centered, shakes in), "normal" (lower-third card),
"price" (big yellow price tag; optional "old" = struck-through old price, "sub" = small line under it), "cta" (bottom band, pulsing).
"image" is an index into "images"; if omitted, images are cycled scene by scene.
Requires: Pillow built with libraqm (for Arabic shaping), numpy, ffmpeg on PATH.
"""
import json
import math
import os
import re
import subprocess
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont, features

W, H, FPS = 1080, 1920, 30
# Layout (fractions of height): brand ~0.04-0.07, hook band ~0.08-0.25,
# photo band 0.27-0.67 (centered at PHOTO_CY), text band 0.70-0.95.
PHOTO_CY = 0.47
HERE = os.path.dirname(os.path.abspath(__file__))
FONT = os.path.join(HERE, "..", "assets", "fonts", "Cairo-ExtraBold.ttf")

# Emoji are dropped from on-screen text: the bundled font has no emoji glyphs and
# colored emoji render inconsistently. Platforms' own text tools can add them later.
EMOJI_RE = re.compile(
    "[\U0001F000-\U0001FAFF\U00002600-\U000027BF\U0001F900-\U0001F9FF️‍⭐⬆↔-⇿✅❌]+"
)


def clean(text):
    text = re.sub(r"[ \t\r\n]+", " ", EMOJI_RE.sub("", text or "")).strip()
    # Keep "12 900" together in right-to-left lines: a normal space between digits
    # lets the bidi algorithm swap the groups ("900 12"); a no-break space does not.
    text = re.sub(r"(?<=\d) (?=\d)", "\u00a0", text)
    # (No whitespace collapsing with \s after this point: \s also matches the no-break space.)
    return text


def is_rtl(text):
    return bool(re.search(r"[؀-ۿ]", text))


def font(size):
    return ImageFont.truetype(FONT, size, layout_engine=ImageFont.Layout.RAQM)


def wrap(text, fnt, max_w, draw):
    words, lines, cur = text.split(" "), [], ""
    for w in words:
        trial = (cur + " " + w).strip()
        if draw.textlength(trial, font=fnt, direction="rtl" if is_rtl(trial) else "ltr") <= max_w or not cur:
            cur = trial
        else:
            lines.append(cur)
            cur = w
    if cur:
        lines.append(cur)
    return lines


def hex_rgb(h):
    h = h.lstrip("#")
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))


def text_block(text, size, max_w, fill, box=None, stroke=0, pad=40, radius=36, strike=False, max_lines=3):
    """Render centered multi-line text (optionally on a rounded box) to an RGBA image."""
    text = clean(text)
    probe = ImageDraw.Draw(Image.new("RGBA", (10, 10)))
    fnt = font(size)
    # shrink until it fits in max_lines lines
    while True:
        lines = wrap(text, fnt, max_w - 2 * pad, probe)
        if len(lines) <= max_lines or size < 40:
            break
        size -= 6
        fnt = font(size)
    line_h = int(size * 1.35)
    widths = [probe.textlength(l, font=fnt, direction="rtl" if is_rtl(l) else "ltr") for l in lines]
    bw = int(max(widths) + 2 * pad + 2 * stroke)
    bh = int(line_h * len(lines) + 2 * pad * 0.6)
    im = Image.new("RGBA", (bw, bh), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    if box:
        d.rounded_rectangle([0, 0, bw - 1, bh - 1], radius=radius, fill=box)
    y = pad * 0.6 + line_h / 2
    for l, lw in zip(lines, widths):
        d.text((bw / 2, y), l, font=fnt, fill=fill, anchor="mm",
               direction="rtl" if is_rtl(l) else "ltr",
               stroke_width=stroke, stroke_fill=(0, 0, 0, 255))
        if strike:
            d.line([(bw / 2 - lw / 2, y), (bw / 2 + lw / 2, y)], fill=(230, 30, 30, 255), width=max(6, size // 10))
        y += line_h
    return im


def cover(img, w, h):
    s = max(w / img.width, h / img.height)
    img = img.resize((max(w, int(img.width * s)), max(h, int(img.height * s))), Image.LANCZOS)
    x, y = (img.width - w) // 2, (img.height - h) // 2
    return img.crop((x, y, x + w, y + h))


def contain(img, w, h):
    s = min(w / img.width, h / img.height)
    return img.resize((int(img.width * s), int(img.height * s)), Image.LANCZOS)


def scene_background(img, accent):
    """Return (blurred full-screen backdrop, sharp foreground photo or None)."""
    if img is None:
        # vertical gradient from accent to a dark shade
        a = np.array(hex_rgb(accent), dtype=float)
        top, bottom = a * 0.9, a * 0.25
        t = np.linspace(0, 1, H)[:, None]
        grad = (top * (1 - t) + bottom * t)[:, None, :].repeat(W, axis=1)
        return Image.fromarray(grad.astype(np.uint8)), None
    bg = cover(img, W, H).filter(ImageFilter.GaussianBlur(40))
    bg = Image.blend(bg, Image.new("RGB", (W, H), (0, 0, 0)), 0.45)
    fg = contain(img, int(W * 0.90), int(H * 0.40))
    return bg, fg


def ease_out_back(t):
    c1, c3 = 1.70158, 2.70158
    return 1 + c3 * (t - 1) ** 3 + c1 * (t - 1) ** 2


def paste_scaled(frame, layer, cx, cy, scale):
    if scale <= 0.01:
        return
    if abs(scale - 1) > 0.01:
        layer = layer.resize((max(1, int(layer.width * scale)), max(1, int(layer.height * scale))), Image.BILINEAR)
    frame.alpha_composite(layer, (int(cx - layer.width / 2), int(cy - layer.height / 2)))


def build_layers(scene, accent, has_image=True):
    style = scene.get("style", "normal")
    # with a product photo, text sits under it; without one, it moves up to fill the screen
    y_main, y_sub = (0.80, 0.91) if has_image else (0.48, 0.62)
    acc = hex_rgb(accent)
    text, sub = scene.get("text", ""), scene.get("sub")
    layers = []  # (image, cx, cy, kind)
    if style == "hook":
        layers.append((text_block(text, 104, W - 80, (255, 255, 255, 255), box=(0, 0, 0, 170), stroke=4, max_lines=2), W / 2, H * (0.165 if has_image else 0.40), "pop"))
    elif style == "price":
        py = 0.81 if has_image else 0.50
        layers.append((text_block(text, 150, W - 120, (20, 20, 20, 255), box=(255, 214, 10, 255)), W / 2, H * py, "pop"))
        if scene.get("old"):  # old price, struck through, above the new one
            layers.append((text_block(scene["old"], 64, W - 200, (255, 255, 255, 255), box=(0, 0, 0, 170), strike=True), W / 2, H * (py - 0.095), "pop_late"))
        if sub:
            layers.append((text_block(sub, 60, W - 160, (255, 255, 255, 255), box=(0, 0, 0, 170)), W / 2, H * (py + 0.09), "pop_late"))
    elif style == "cta":
        layers.append((text_block(text, 92, W - 80, (255, 255, 255, 255), box=acc + (240,), max_lines=2), W / 2, H * y_main, "pulse"))
        if sub:
            layers.append((text_block(sub, 60, W - 160, (255, 255, 255, 255), box=(0, 0, 0, 170)), W / 2, H * y_sub, "pop_late"))
    else:
        layers.append((text_block(text, 84, W - 100, (255, 255, 255, 255), box=(0, 0, 0, 175), stroke=2, max_lines=2), W / 2, H * y_main, "pop"))
        if sub:
            layers.append((text_block(sub, 56, W - 160, (255, 255, 255, 255), box=acc + (230,)), W / 2, H * y_sub, "pop_late"))
    return layers


def render(spec_path):
    if not features.check("raqm"):
        sys.exit("Pillow was built without libraqm: Arabic text would render broken. Install a Pillow wheel with raqm.")
    base = os.path.dirname(os.path.abspath(spec_path))
    spec = json.load(open(spec_path, encoding="utf-8"))
    rel = lambda p: p if os.path.isabs(p) else os.path.join(base, p)
    accent = spec.get("accent", "#E63946")
    images = [Image.open(rel(p)).convert("RGB") for p in spec.get("images", [])]
    scenes = spec["scenes"]
    out = rel(spec.get("output", "reel.mp4"))
    total = sum(float(s["duration"]) for s in scenes)

    brand = None
    if spec.get("brand"):
        brand = text_block(spec["brand"], 44, W - 200, (255, 255, 255, 230), box=(0, 0, 0, 110), radius=28, pad=26)

    tmp_video = out + ".noaudio.mp4"
    ff = subprocess.Popen([
        "ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgb24",
        "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-",
        "-c:v", "libx264", "-preset", "medium", "-crf", "20", "-pix_fmt", "yuv420p", tmp_video,
    ], stdin=subprocess.PIPE)

    frame_no, total_frames = 0, int(round(total * FPS))
    for i, sc in enumerate(scenes):
        n = int(round(float(sc["duration"]) * FPS))
        idx = sc.get("image", i % len(images) if images else None)
        img = images[idx] if images and idx is not None and idx < len(images) else None
        bg, fg = scene_background(img, accent)
        layers = build_layers(sc, accent, has_image=fg is not None)
        shake = sc.get("style") == "hook"
        for f in range(n):
            t = f / FPS
            frame = bg.copy().convert("RGBA")
            if fg is not None:
                # slow Ken Burns zoom on the product photo
                z = 1.0 + 0.08 * (f / max(1, n - 1))
                fz = fg.resize((int(fg.width * z), int(fg.height * z)), Image.BILINEAR)
                dx = int(8 * math.sin(t * 20)) if shake and t < 0.4 else 0
                frame.paste(fz, (int((W - fz.width) / 2) + dx, int(PHOTO_CY * H - fz.height / 2)))
            for layer, cx, cy, kind in layers:
                if kind == "pop":
                    p = min(1, t / 0.25)
                    s = ease_out_back(p) if p < 1 else 1
                elif kind == "pop_late":
                    p = min(1, max(0, (t - 0.4) / 0.25))
                    s = ease_out_back(p) if 0 < p < 1 else p
                else:  # pulse
                    s = (ease_out_back(min(1, t / 0.25)) if t < 0.25 else 1 + 0.04 * math.sin(t * 2 * math.pi * 1.5))
                paste_scaled(frame, layer, cx, cy, s)
            if brand is not None and not shake:  # the hook gets the top of the screen to itself
                frame.alpha_composite(brand, (int(W / 2 - brand.width / 2), 70))
            # thin progress bar at the very top keeps people watching to the end
            d = ImageDraw.Draw(frame)
            d.rectangle([0, 0, int(W * (frame_no + 1) / total_frames), 12], fill=hex_rgb(accent) + (255,))
            ff.stdin.write(frame.convert("RGB").tobytes())
            frame_no += 1
    ff.stdin.close()
    if ff.wait() != 0:
        sys.exit("ffmpeg failed while encoding video")

    # audio: voice-over and/or music; a silent track otherwise (some apps reject videos with no audio stream)
    cmd = ["ffmpeg", "-y", "-loglevel", "error", "-i", tmp_video]
    music, voice = spec.get("music"), spec.get("voiceover")
    if voice and music:
        cmd += ["-i", rel(voice), "-stream_loop", "-1", "-i", rel(music), "-filter_complex",
                "[2:a]volume=0.18[m];[1:a][m]amix=inputs=2:duration=longest[a]", "-map", "0:v", "-map", "[a]"]
    elif voice or music:
        cmd += (["-stream_loop", "-1"] if music and not voice else []) + ["-i", rel(voice or music)]
        cmd += ["-map", "0:v", "-map", "1:a"] + (["-af", "volume=0.6"] if music and not voice else [])
    else:
        cmd += ["-f", "lavfi", "-i", "anullsrc=r=44100:cl=stereo", "-map", "0:v", "-map", "1:a"]
    cmd += ["-c:v", "copy", "-c:a", "aac", "-b:a", "128k", "-t", f"{total:.2f}", "-movflags", "+faststart", out]
    subprocess.run(cmd, check=True)
    os.remove(tmp_video)
    print(f"Wrote {out} ({total:.1f}s, {W}x{H})")
    return out, scenes


def contact_sheet(video, scenes):
    """Save <video>.preview.png: one frame from the middle of every scene, side by side."""
    t, frames = 0.0, []
    for sc in scenes:
        mid = t + float(sc["duration"]) * 0.6
        t += float(sc["duration"])
        png = f"{video}.f{len(frames)}.png"
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-ss", f"{mid:.2f}", "-i", video,
                        "-frames:v", "1", "-vf", "scale=270:480", png], check=True)
        frames.append(png)
    sheet = Image.new("RGB", (270 * len(frames), 480))
    for i, png in enumerate(frames):
        sheet.paste(Image.open(png), (270 * i, 0))
        os.remove(png)
    path = os.path.splitext(video)[0] + ".preview.png"
    sheet.save(path)
    print(f"Preview: {path}")


if __name__ == "__main__":
    args = [a for a in sys.argv[1:] if a != "--preview"]
    if len(args) != 1:
        sys.exit(__doc__)
    video, scenes = render(args[0])
    if "--preview" in sys.argv:
        contact_sheet(video, scenes)
