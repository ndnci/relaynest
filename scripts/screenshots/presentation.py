#!/usr/bin/env python3
"""Compose the README's presentation image from two real screenshots.

    presentation.py LIGHT.png DARK.png OUT.png [MARK.png]

Also imported by publish.py, which calls compose(light, dark, out).

The light screenshot fills the frame; the dark one shows to the right of a diagonal cut. Around
them: the name, a headline, and a footer saying they are actual application screenshots.
Needs Pillow and the Noto Sans font (fonts-noto-core).
"""
import subprocess
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

W, H = 1680, 1200
BACKGROUND = (242, 241, 255)
INK = (30, 27, 75)
MUTED = (88, 88, 150)
FAINT = (110, 110, 168)
# The "nest" of the wordmark goes from the emblem's blue to its violet.
NEST = ((66, 119, 246), (131, 90, 246))
MARK = Path(__file__).resolve().parents[2] / "apps/web/public/brand/mark-light.png"


def font(weight: str, size: int) -> ImageFont.FreeTypeFont:
    path = subprocess.run(
        ["fc-match", "-f", "%{file}", f"Noto Sans:style={weight}"], capture_output=True, text=True
    ).stdout
    return ImageFont.truetype(path, size)


def spaced(draw: ImageDraw.ImageDraw, xy, text: str, fnt, fill, spacing: float = 1.6, anchor_right: bool = False):
    """Letter-spaced capitals."""
    widths = [draw.textlength(c, font=fnt) for c in text]
    total = sum(widths) + spacing * (len(text) - 1)
    x, y = xy
    if anchor_right:
        x -= total
    for c, w in zip(text, widths):
        draw.text((x, y), c, font=fnt, fill=fill)
        x += w + spacing
    return total


def wordmark(canvas: Image.Image, xy) -> None:
    """relay in ink, nest in the emblem's gradient."""
    fnt = font("Bold", 29)
    draw = ImageDraw.Draw(canvas)
    x, y = xy
    draw.text((x, y), "relay", font=fnt, fill=INK)
    x += draw.textlength("relay", font=fnt)
    box = draw.textbbox((0, 0), "nest", font=fnt)
    width, height = box[2], box[3]
    mask = Image.new("L", (width, height), 0)
    ImageDraw.Draw(mask).text((0, 0), "nest", font=fnt, fill=255)
    gradient = Image.new("RGB", (width, height))
    (a, b) = NEST
    for i in range(width):
        t = i / max(1, width - 1)
        colour = tuple(round(a[k] + (b[k] - a[k]) * t) for k in range(3))
        ImageDraw.Draw(gradient).line((i, 0, i, height), fill=colour)
    canvas.paste(gradient, (round(x), y), mask)


def compose(light_path: str, dark_path: str, out_path: str, mark_path: str = str(MARK)) -> None:
    canvas = Image.new("RGB", (W, H), BACKGROUND)
    # A soft blue wash in the top right corner.
    glow = Image.new("L", (W, H), 0)
    ImageDraw.Draw(glow).ellipse((W - 760, -420, W + 300, 520), fill=150)
    glow = glow.filter(ImageFilter.GaussianBlur(160))
    canvas.paste(Image.new("RGB", (W, H), (224, 230, 255)), (0, 0), glow)
    draw = ImageDraw.Draw(canvas)

    mark = Image.open(mark_path).convert("RGBA")
    mark = mark.resize((76, round(76 * mark.height / mark.width)), Image.LANCZOS)
    canvas.paste(mark, (90, 64), mark)
    wordmark(canvas, (182, 72))
    small = font("Medium", 14)
    spaced(draw, (W - 90, 82), "YOUR EMAIL INFRASTRUCTURE, ONE CONTROL PLANE", small, MUTED, anchor_right=True)

    draw.text((88, 162), "Every domain, address and provider in one nest.", font=font("Bold", 44), fill=INK)
    draw.text(
        (90, 230),
        "Self-hostable and provider-agnostic: domains, identities, mailboxes, SMTP, MCP and an AI assistant.",
        font=font("Regular", 17),
        fill=MUTED,
    )
    spaced(draw, (W - 90, 236), "LIGHT  /  DARK", small, MUTED, anchor_right=True)

    # The screenshots, cut along a diagonal.
    box = (90, 280, W - 90, 1096)
    bw, bh = box[2] - box[0], box[3] - box[1]

    def fit(path: str) -> Image.Image:
        shot = Image.open(path).convert("RGB")
        scale = max(bw / shot.width, bh / shot.height)
        shot = shot.resize((round(shot.width * scale), round(shot.height * scale)), Image.LANCZOS)
        return shot.crop((0, 0, bw, bh))

    light, dark = fit(light_path), fit(dark_path)
    cut = Image.new("L", (bw, bh), 0)
    ImageDraw.Draw(cut).polygon([(bw * 0.64, 0), (bw, 0), (bw, bh), (bw * 0.42, bh)], fill=255)
    shot = light.copy()
    shot.paste(dark, (0, 0), cut)

    corners = Image.new("L", (bw, bh), 0)
    ImageDraw.Draw(corners).rounded_rectangle((0, 0, bw - 1, bh - 1), radius=22, fill=255)
    shadow = Image.new("L", (W, H), 0)
    ImageDraw.Draw(shadow).rounded_rectangle((box[0], box[1] + 14, box[2], box[3] + 14), radius=26, fill=90)
    shadow = shadow.filter(ImageFilter.GaussianBlur(26))
    canvas.paste(Image.new("RGB", (W, H), (176, 170, 236)), (0, 0), shadow)
    canvas.paste(shot, box[:2], corners)
    draw = ImageDraw.Draw(canvas)
    draw.rounded_rectangle(box, radius=22, outline=(220, 218, 247), width=1)

    footer = font("Medium", 13)
    spaced(draw, (90, 1136), "NEXT.JS · ADONISJS  /  DOCKER · POSTGRESQL · REDIS", footer, FAINT)
    label = "ACTUAL APPLICATION SCREENSHOTS"
    width = spaced(ImageDraw.Draw(Image.new("RGB", (1, 1))), (0, 0), label, footer, FAINT)
    x = (W - width) / 2
    draw.rounded_rectangle((x - 18, 1122, x + width + 18, 1160), radius=6, outline=(188, 184, 240), width=1)
    spaced(draw, (x, 1136), label, footer, FAINT)
    bold = font("Bold", 13)
    # A small north-east arrow, drawn: not every font has the glyph.
    end = W - 90 - 16
    ax, ay = W - 90 - 9, 1138
    draw.line((ax, ay + 9, ax + 9, ay), fill=FAINT, width=2)
    draw.line((ax + 2, ay, ax + 9, ay, ax + 9, ay + 7), fill=FAINT, width=2)
    name_width = spaced(ImageDraw.Draw(Image.new("RGB", (1, 1))), (0, 0), "NDNCI", bold, INK)
    spaced(draw, (end - name_width, 1136), "NDNCI", bold, INK)
    spaced(draw, (end - name_width - 8, 1136), "CREATED BY", footer, FAINT, anchor_right=True)

    canvas.save(out_path, optimize=True)


if __name__ == "__main__":
    compose(*sys.argv[1:5])
