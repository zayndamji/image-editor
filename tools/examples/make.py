"""Rebuilds public/examples/. Run from anywhere: python3 tools/examples/make.py

Needs Pillow and numpy, ffmpeg, node, pdftoppm, and the test photos (npm run photos).
The source photos are CC0; see public/examples/CREDITS.txt.
"""
import math
import subprocess
import tempfile
import wave
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageOps

ROOT = Path(__file__).resolve().parents[2]
PHOTOS = ROOT / 'tests/photos'
OUT = ROOT / 'public/examples'
RATE = 44100

FOREST = PHOTOS / '028-4928x3264.jpg'
SHORE = PHOTOS / '016-2500x1667.jpg'
BAY = PHOTOS / '010-2500x1667.jpg'
GRAPES = PHOTOS / '075-1999x2998.jpg'


def ffmpeg(*args):
    subprocess.run(['ffmpeg', '-v', 'error', '-y', *map(str, args)], check=True)


def thumb(image, name, centre=(0.5, 0.5)):
    ImageOps.fit(image.convert('RGB'), (240, 160), Image.LANCZOS, centering=centre).save(
        OUT / f'{name}-thumb.webp', quality=72, method=6)


def photos():
    # No EXIF is passed on, so nothing about the camera ships with the app.
    # The grapes are tall, so their thumbnail is cut higher to keep the top of the bunch.
    for source, name, width, quality, centre in [(FOREST, 'forest-stream', 1600, 45, (0.5, 0.5)),
                                              (GRAPES, 'grapes', 900, 72, (0.5, 0.3))]:
        image = Image.open(source).convert('RGB')
        image = image.resize((width, round(image.height * width / image.width)), Image.LANCZOS)
        image.save(OUT / f'{name}.jpg', quality=quality, optimize=True, progressive=True)
        thumb(image, name, centre)


def ball():
    """A looping GIF in flat colours, drawn large and scaled down to smooth the edges."""
    frames = []
    for i in range(24):
        height = 1 - (2 * i / 24 - 1) ** 2  # 0 on the floor, 1 at the top
        squash = max(0, 1 - height * 6)
        image = Image.new('RGB', (1440, 1080), '#cfe6f5')
        draw = ImageDraw.Draw(image)
        draw.rectangle([0, 870, 1440, 1080], fill='#2f6b55')
        spread = 190 - 90 * height
        draw.ellipse([720 - spread, 895, 720 + spread, 945], fill='#24533f')
        rx, ry = 150 * (1 + 0.25 * squash), 150 * (1 - 0.25 * squash)
        bottom = 915 - 580 * height
        box = [720 - rx, bottom - 2 * ry, 720 + rx, bottom]
        draw.ellipse(box, fill='#d9502e')
        # The stripe turns once per bounce, so the loop has no jump.
        turn = i * 360 / 24
        draw.pieslice(box, turn, turn + 70, fill='#f4b23c')
        draw.pieslice(box, turn + 180, turn + 250, fill='#f4b23c')
        frames.append(image.resize((480, 360), Image.LANCZOS))
    # One small palette and no dithering keep the file small.
    palette = frames[6].quantize(32)
    frames = [f.quantize(palette=palette, dither=Image.Dither.NONE) for f in frames]
    frames[0].save(OUT / 'bouncing-ball.gif', save_all=True, append_images=frames[1:],
                   duration=50, loop=0, optimize=True)
    thumb(frames[5].convert('RGB'), 'bouncing-ball')


def note(track, start, midi, length, volume):
    """A soft mallet-like tone: a few harmonics, gentle attack, exponential decay."""
    first = int(start * RATE)
    t = np.arange(min(int(length * RATE), len(track) - first)) / RATE
    f = 440 * 2 ** ((midi - 69) / 12)
    tone = (np.sin(2 * np.pi * f * t) + 0.22 * np.sin(4 * np.pi * f * t) * np.exp(-3 * t)
            + 0.07 * np.sin(6 * np.pi * f * t) * np.exp(-6 * t))
    envelope = np.minimum(1, t / 0.015) * np.exp(-3.2 * t / length)
    envelope *= np.minimum(1, (t[-1] - t) / 0.08)  # no click at the end
    track[first:first + len(t)] += volume * tone * envelope


def save_wav(track, path, peak):
    samples = np.int16(track / np.abs(track).max() * peak * 32767)
    with wave.open(str(path), 'wb') as f:
        f.setnchannels(1)
        f.setsampwidth(2)
        f.setframerate(RATE)
        f.writeframes(samples.tobytes())


def melody(path):
    """Three phrases with silent gaps between them, so trimming silence has something to do."""
    track = np.zeros(int(12.5 * RATE))
    phrases = [(0.2, [72, 76, 79, 76, 81, 79], 48),
               (4.5, [74, 77, 81, 79, 76, 74], 53),
               (8.8, [76, 79, 84, 81, 79, 72], 48)]
    for start, notes, bass in phrases:
        for i, midi in enumerate(notes):
            note(track, start + i * 0.38, midi, 1.3 if i == 5 else 0.7, 0.6)
        note(track, start, bass, 3.0, 0.35)
        note(track, start, bass + 7, 3.0, 0.18)
    save_wav(track, path, 0.6)


def music(path):
    """Slow arpeggios under the video, one chord per scene."""
    track = np.zeros(int(9.6 * RATE))
    for scene, chord in enumerate([(48, 55, 64, 67, 72), (45, 52, 60, 64, 69), (53, 60, 65, 69, 76)]):
        start = scene * 3.2
        note(track, start, chord[0], 3.2, 0.5)
        for i, midi in enumerate([1, 2, 3, 4, 3, 2, 3]):
            note(track, start + 0.1 + i * 0.42, chord[midi], 1.1, 0.35)
    save_wav(track, path, 0.45)


def video(tmp):
    """Three scenes with hard cuts, so there are obvious places to split."""
    fps, per_scene, size = 24, 77, (1280, 720)
    # (photo, start view, end view); a view is centre x, centre y, width, all as fractions.
    scenes = [(SHORE, (0.40, 0.58, 0.78), (0.60, 0.56, 0.78)),
              (BAY, (0.50, 0.50, 1.00), (0.55, 0.45, 0.80)),
              (FOREST, (0.50, 0.52, 0.72), (0.50, 0.46, 0.90))]
    music(tmp / 'music.wav')
    frames = tmp / 'frames'
    frames.mkdir()
    n = 0
    for source, a, b in scenes:
        image = Image.open(source).convert('RGB')
        # Pre-scaling avoids shimmer from shrinking a large photo on every frame.
        image = image.resize((1900, round(image.height * 1900 / image.width)), Image.LANCZOS)
        for i in range(per_scene):
            p = i / (per_scene - 1)
            p = 0.5 * p + 0.5 * (1 - math.cos(math.pi * p)) / 2  # ease without stopping
            x, y, w = (a[k] + (b[k] - a[k]) * p for k in range(3))
            width = w * image.width
            height = width * 9 / 16
            left = min(max(x * image.width - width / 2, 0), image.width - width)
            top = min(max(y * image.height - height / 2, 0), image.height - height)
            image.transform(size, Image.AFFINE, (width / 1280, 0, left, 0, height / 720, top),
                            Image.BICUBIC).save(frames / f'{n:04d}.png')
            n += 1
    # Two passes hold the size; the light blur spends fewer bits on leaf noise.
    common = ['-framerate', fps, '-i', frames / '%04d.png', '-i', tmp / 'music.wav',
              '-vf', 'gblur=sigma=0.45,format=yuv420p', '-c:v', 'libx264', '-preset', 'veryslow',
              '-b:v', '390k', '-passlogfile', tmp / 'pass']
    ffmpeg(*common, '-pass', 1, '-an', '-f', 'null', '-')
    ffmpeg(*common, '-pass', 2, '-c:a', 'aac', '-b:a', '64k', '-shortest',
           '-movflags', '+faststart', '-map_metadata', -1, OUT / 'coast-and-forest.mp4')
    thumb(Image.open(frames / f'{per_scene // 2:04d}.png'), 'coast-and-forest')


def pdf(tmp):
    picture = tmp / 'shore.jpg'
    image = Image.open(SHORE).convert('RGB')
    image.resize((1000, 667), Image.LANCZOS).save(picture, quality=72, optimize=True)
    out = OUT / 'coastal-walk.pdf'
    subprocess.run(['node', str(ROOT / 'tools/examples/pdf.mjs'), str(picture), str(out)], check=True)
    subprocess.run(['pdftoppm', '-r', '50', '-png', '-f', '1', '-singlefile', str(out), str(tmp / 'page')], check=True)
    # The top of the page, which holds the title and picture.
    page = Image.open(tmp / 'page.png').convert('RGB')
    thumb(page.crop((0, 0, page.width, page.width * 2 // 3)), 'coastal-walk')


def main():
    OUT.mkdir(exist_ok=True)
    photos()
    ball()
    with tempfile.TemporaryDirectory() as folder:
        tmp = Path(folder)
        melody(tmp / 'melody.wav')
        ffmpeg('-i', tmp / 'melody.wav', '-c:a', 'libmp3lame', '-b:a', '96k',
               '-metadata', 'title=Morning Steps', '-metadata', 'artist=Media Editor examples',
               OUT / 'morning-steps.mp3')
        video(tmp)
        pdf(tmp)


if __name__ == '__main__':
    main()
