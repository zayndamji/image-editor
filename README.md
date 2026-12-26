# Media editor

An editor for images and videos with every tool on one screen. It runs entirely in your browser and works on one file or many at once. Your files are never uploaded.

## What it does

- Open JPG, PNG, WebP, AVIF, GIF, BMP, SVG, ICO, HEIC and TIFF, or an image as Base64 text.
- Open MP4, MOV, WebM and MKV videos. Play, trim, crop, rotate and resize them, or remove the sound.
- Compress a video with a ready-made setup, to a quality, or to a file size in MB. Save it as WebM (smallest), MP4 or GIF, or save one frame as an image.
- Compress an image with a ready-made setup (AVIF, WebP or JPG), to a quality, or to a file size in KB. Save as JPG, PNG, WebP, AVIF, GIF, BMP or ICO.
- Crop, rotate, flip, straighten, resize, and add borders, space or rounded corners.
- Enlarge a photo 2 or 4 times with the AI upscaler, which adds believable detail.
- Join images into a row, column, grid or animated GIF. Split one into pieces.
- Adjust color, apply looks such as grayscale or sepia, blur, sharpen, pixelate.
- Make a color transparent, hide private areas, add text, a logo or a watermark.
- Edit an animated GIF and keep it moving, change its speed, or save its frames.
- See dimensions and main colors, or copy an image as Base64.
- Try an edit in the preview, then apply it to one image or all of them. Undo every edit. Originals are never changed.

## How it works

- There are two versions: a website that works offline after the first visit, and one HTML file you open by double-click.
- Videos are read and written with Mediabunny and the browser's own video encoder. HDR videos become standard color.
- Edits are stored as settings and applied when a file is made, by workers in your browser.
- Encoding uses MozJPEG, OxiPNG, libwebp and libaom, and HEIC opens with libheif, all built as WebAssembly. Their licences are in `licences.txt` next to each build.
- The AI upscaler runs a LocalSR model by Hermes Reisner (CC BY 4.0) on your graphics card through WebGPU.
- Saved files leave out location and camera details.
- The page's security policy tells the browser to refuse connections to other sites.

## Run it

```bash
npm install
npm run dev
```

| Command | What it does |
| --- | --- |
| `npm run build` | Makes `dist/site/` (upload to any static host) and `dist/media-editor.html` (double-click) |
| `npm run preview` | Serves the built site on this computer |
| `npm test` | Unit tests |
| `npm run photos` | Downloads 20 test photos from picsum.photos into `tests/photos/`. Git ignores them |
| `npm run videos` | Downloads 5 test videos from samplelib.com into `tests/videos/`. Git ignores them |
| `npm run test:e2e` | Builds, then tests both versions in Chrome |
| `npm run check` | Type check |

## Put it online

The site is plain files, so any static host works. For Cloudflare Workers, connect the repository, set the build command to `npm run build` and the deploy command to `npx wrangler deploy`. `wrangler.jsonc` tells it to publish `dist/site/`.

## Repository layout

| Path | What it is |
| --- | --- |
| `src/lib/` | The logic: geometry, pixels, palettes, file formats. No browser needed |
| `src/engine/` | Rendering and encoding in workers |
| `src/ui/` | The screen |
| `build/` | Build steps for the two versions |
| `tests/` | Unit and browser tests |
