# Media editor

An editor for photos, videos, sound, text, PDF and ZIP files on one page, with a tab for each. It runs entirely in your browser. Your files are never uploaded. Small example files are included, so you can try it at once.

## What it does

- Open JPG, PNG, WebP, AVIF, GIF, BMP, SVG, ICO, HEIC and TIFF, the preview picture in camera RAW files, or an image as Base64 text. Choose pages and layers from TIFF, HEIC and Photoshop files. Clean, recolor and resize an SVG and keep it an SVG.
- Open MP4, MOV, WebM and MKV videos, and older ones such as AVI, WMV, FLV and MPEG, which are converted first. Play, trim, crop, rotate and resize them, change their speed or volume, or remove the sound.
- Put text, a logo or drawings on a video, and cover or blur areas, for all of it or only between two times.
- Take the shaking out of a video.
- Replace a green or blue screen with a color, a gradient or a picture.
- Play a video backwards, there and back or several times, freeze a frame, and fade in and out.
- Record the screen, a webcam or both.
- Fit a video or photo into another shape over a blurred copy of itself, with borders and rounded corners.
- Add music or a voice recording to a video, with its own start, volume and fades.
- Write subtitles or open SRT and VTT files, retime them, draw them into the video, and save them.
- Split a video, by hand, where it falls silent or where a new scene begins, leave parts out, or save the parts as separate files.
- Join video clips, each with its own edits, straight or with fades between them. Open a video's sound in the audio editor.
- Compress images, videos and sounds to a quality or data rate, or images and videos to a file size, and keep the kind of file.
- Convert images to JPG, PNG, WebP, AVIF, JPEG XL, TIFF, GIF, BMP or ICO, and videos to MP4, WebM, AV1, MOV, MKV, GIF or animated WebP. Quality stays high, and a video is copied without loss where that is possible. Use both tools together for the smallest files.
- Save frames of a video as images, one, many or on a contact sheet.
- Crop, also to a circle or by trimming empty edges, rotate, flip, straighten, resize by one side, by megapixels or to an exact size, and add borders, frames, shadows, space or rounded corners.
- Make icons and a full favicon set.
- Enlarge a photo 2 or 4 times with the AI upscaler, which adds believable detail.
- Join images into a row, column, grid or animated GIF. Split one into pieces by number, size or your own cuts.
- Adjust color, exposure, highlights and shadows, by hand or automatically, bend tone curves, apply filters and looks such as grayscale or sepia, blur, sharpen, pixelate, on photos and videos.
- Replace a color in a photo. Compare a photo with the original while you edit.
- Draw arrows, lines, boxes, ovals, highlights and freehand lines, and add numbered steps, speech bubbles and stickers.
- Make colors transparent, hide private areas of any shape, add styled or curved text in your own font, a logo or a watermark. Pick any color from the image.
- Turn photos into a video slideshow with fades, a slow zoom and music.
- Play an animated GIF, WebP or PNG with its edits while you work on it.
- Make or edit an animated GIF, WebP or PNG: add, remove, reorder and time its frames, or save them.
- See a photo's metadata, choose what to keep, and set its date, author, copyright and print resolution.
- Straighten perspective by four corners, or skew, swirl, wave and correct fisheye.
- Clone, heal, lighten, darken and erase with a brush.
- Limit color, looks, blur and sharpening to an area you select. Blur the background, add motion blur, or take out noise.
- Make a free-form collage, or a QR code or barcode, and read the codes in a picture.
- See dimensions and main colors, or copy an image as Base64.
- Open MP3, M4A, AAC, WAV, FLAC, Ogg and Opus sounds. Trim, cut, copy and paste parts, zoom in, change volume, speed or pitch, fade, reverse, and save as Opus, MP3, M4A, WAV or FLAC.
- Set a sound's loudness (LUFS), use an equalizer, echo or compressor, remove pauses and steady noise. Join, mix, split or record sounds, edit their tags and cover, make ringtones, or convert many at once. Cut and convert recordings of many hours.
- Write or open plain text. Find and replace, also with patterns, change case, clean up lines, compare two texts, encode and hash, and check and format JSON, XML and CSV. See Markdown as a page and save it as HTML.
- Make a PDF from pictures, or save its pages as pictures. Join, split and arrange pages, compress, sign, number, add a watermark, remove private parts for good, fill in forms, copy text, compare two versions, and add or remove a password.
- Look through a ZIP, preview its files, save them or open them in the editor. Make a ZIP from files and folders, or add, rename, move and remove files in one. Clean out hidden system files and repeats, pack it smaller, split it for email, join two, check it for damage, and lock or unlock it with a password (AES-256).
- Copy a picture or share it, choose light or dark, and use the keyboard for everything (press ? for the keys). Installed, it opens files from the system's Open with menu and takes what phones share.
- Save a set of edits as a recipe and use it on many files. Name files by a pattern, or type a name before saving.
- See an edit at once and undo it at any time. Each file keeps its own edits, format and quality, and one button does the same to all open files. Originals are never changed.
- Type what you want in the bar at the top (⌘K or Ctrl K), such as "webp", "under 500 kb", "trim 0:05 to 0:20" or "dark". It runs edits, tools, settings and actions, and finds open files.
- Start from a common job, keep the usual tools beside the file, and find every other one in a list that says what each does. The format Save will use is always shown next to it.

## How it works

- It is a website made of plain files, with no server code. After the first visit it works offline, and your browser can install it as an app.
- Videos and sounds are read and written with Mediabunny and the browser's own encoders. MP3 files are made with LAME. HDR videos become standard color.
- Edits are stored as settings and applied when a file is made, by workers in your browser.
- PDFs are written with pdf-lib (the @cantoo version) and shown with pdf.js.
- ZIP files are written with zip.js, in a worker. Files you don't change are copied as they are, without packing them again.
- Image encoding uses MozJPEG, OxiPNG, libwebp and libaom, and HEIC opens with libheif, all built as WebAssembly. Their licences are in `licences.txt` in the build.
- The AI upscaler runs a LocalSR model by Hermes Reisner (CC BY 4.0) on your graphics card through WebGPU.
- Saved files leave out location and camera details, unless you choose to keep them.
- The page's security policy tells the browser to refuse connections to other sites.

## Run it on your computer

```bash
npm install
npm run build
npm run preview
```

Then open the address it prints, usually `http://localhost:4173`. Your browser's install button adds it as an app, which keeps working after you stop the server.

| Command | What it does |
| --- | --- |
| `npm run dev` | Runs it while you change the code |
| `npm run build` | Makes the site in `dist/` |
| `npm run preview` | Serves `dist/` on this computer |
| `npm test` | Unit tests |
| `npm run photos` | Downloads 20 test photos from picsum.photos into `tests/photos/`. Git ignores them |
| `npm run videos` | Downloads 5 test videos from samplelib.com into `tests/videos/`. Git ignores them |
| `npm run test:e2e` | Builds, then tests the site in Chrome |
| `npm run check` | Type check |

## Put it online

Upload `dist/` to any static host that uses HTTPS. For Cloudflare Workers, connect the repository, set the build command to `npm run build` and the deploy command to `npx wrangler deploy`. `wrangler.jsonc` tells it to publish `dist/`.

## Repository layout

| Path | What it is |
| --- | --- |
| `src/lib/` | The logic: geometry, pixels, palettes, file formats. No browser needed |
| `src/engine/` | Rendering and encoding in workers |
| `src/ui/` | The screen |
| `tools/av1/` | Rebuilds the AV1 encoder |
| `build/` | Build steps: the security policy, offline use and licences |
| `tests/` | Unit and browser tests |
