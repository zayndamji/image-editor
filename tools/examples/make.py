"""Rebuilds public/examples/. Run: python3 tools/examples/make.py FOLDER

FOLDER holds the originals, which are too large for the repository. Download them from the pages in
public/examples/CREDITS.txt and name them cliffs.jpg, plant.jpg, launch.webm, armstrong.ogg and chopin.ogg.
Needs Pillow, ffmpeg, node and pdftoppm. Keep the examples under 5 MB together: the app stores them for offline use.
"""
import subprocess
import sys
import tempfile
import zipfile
from pathlib import Path

from PIL import Image, ImageDraw, ImageOps

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / 'public/examples'


def ffmpeg(*args):
    subprocess.run(['ffmpeg', '-v', 'error', '-y', *map(str, args)], check=True)


def thumb(image, name, centre=(0.5, 0.5)):
    """Twice the size it is shown at, for sharp screens."""
    ImageOps.fit(image.convert('RGB'), (480, 320), Image.LANCZOS, centering=centre).save(
        OUT / f'{name}-thumb.webp', quality=76, method=6)


def photos(originals):
    # No EXIF is passed on, so nothing about the camera ships with the app.
    # The plant stands low in a tall photo, so its thumbnail is cut there.
    for source, name, width, centre in [('cliffs', 'coastal-cliffs', 2400, (0.5, 0.5)),
                                        ('plant', 'succulent', 1600, (0.3, 0.62))]:
        image = Image.open(originals / f'{source}.jpg').convert('RGB')
        image = image.resize((width, round(image.height * width / image.width)), Image.LANCZOS)
        image.save(OUT / f'{name}.jpg', quality=80, optimize=True, progressive=True)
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


def video(originals, tmp):
    """The liftoff only. The original starts with a title card and has an empty sound track."""
    out = OUT / 'moon-rocket.mp4'
    ffmpeg('-ss', 28, '-t', 10, '-i', originals / 'launch.webm', '-an',
           '-vf', 'scale=1280:720:flags=lanczos,fps=30,format=yuv420p',
           '-c:v', 'libx264', '-preset', 'slow', '-crf', 23, '-movflags', '+faststart', '-map_metadata', -1, out)
    ffmpeg('-ss', 7, '-i', out, '-frames:v', 1, tmp / 'rocket.png')
    thumb(Image.open(tmp / 'rocket.png'), 'moon-rocket', (0.45, 0.5))


def sounds(originals):
    ffmpeg('-i', originals / 'armstrong.ogg', '-map_metadata', -1, '-metadata', 'title=One small step',
           '-metadata', 'artist=Neil Armstrong, NASA', '-ar', 22050, '-ac', 1, '-c:a', 'libmp3lame', '-b:a', '64k',
           OUT / 'one-small-step.mp3')
    ffmpeg('-t', 20, '-i', originals / 'chopin.ogg', '-af', 'afade=t=out:st=17.5:d=2.5', '-map_metadata', -1,
           '-metadata', 'title=Waltz in A minor', '-metadata', 'artist=Frédéric Chopin, played by Aya Higuchi',
           '-c:a', 'libmp3lame', '-b:a', '160k', OUT / 'chopin-waltz.mp3')


def pdf(originals, tmp):
    image = Image.open(originals / 'cliffs.jpg').convert('RGB')
    ImageOps.fit(image, (1400, 1318), Image.LANCZOS, centering=(0.33, 0.5)).save(tmp / 'cover.jpg', quality=80, optimize=True)
    width, top = int(image.width * 0.55), int(image.height * 0.2)
    image.crop((image.width - width, top, image.width, top + int(width * 0.68))).resize(
        (1200, 816), Image.LANCZOS).save(tmp / 'banner.jpg', quality=78, optimize=True)
    out = OUT / 'coast-weekend.pdf'
    subprocess.run(['node', str(ROOT / 'tools/examples/pdf.mjs'), str(tmp / 'cover.jpg'), str(tmp / 'banner.jpg'), str(out)], check=True)
    subprocess.run(['pdftoppm', '-r', '70', '-png', '-l', '2', str(out), str(tmp / 'page')], check=True)
    # The first two pages side by side.
    sheet = Image.new('RGB', (960, 640), '#dfe1e3')
    for i, file in enumerate(sorted(tmp.glob('page-*.png'))):
        page = Image.open(file).convert('RGB')
        page = page.resize((round(page.width * 560 / page.height), 560), Image.LANCZOS)
        sheet.paste(page, (480 + 14 if i else 480 - 14 - page.width, 40))
    thumb(sheet, 'coast-weekend')


def archive():
    """Small copies of the other examples in folders, with one file twice for the Clean up tool to find."""
    with zipfile.ZipFile(OUT / 'coast-trip.zip', 'w', zipfile.ZIP_DEFLATED) as z:
        for path, source in [('Notes/Packing list.md', 'packing-list.md'), ('Notes/Planets.csv', 'planets.csv'),
                             ('Notes/Old/Packing list.md', 'packing-list.md'), ('Photos/Cliffs.webp', 'coastal-cliffs-thumb.webp'),
                             ('Photos/Succulent.jpg', 'succulent.jpg')]:
            info = zipfile.ZipInfo(path, (2026, 12, 28, 12, 0, 0))
            info.compress_type, info.external_attr = zipfile.ZIP_DEFLATED, 0o644 << 16
            z.writestr(info, (OUT / source).read_bytes())


def main():
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    originals = Path(sys.argv[1])
    OUT.mkdir(exist_ok=True)
    photos(originals)
    ball()
    sounds(originals)
    with tempfile.TemporaryDirectory() as folder:
        video(originals, Path(folder))
        pdf(originals, Path(folder))
    archive()


if __name__ == '__main__':
    main()
