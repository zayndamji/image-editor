<script lang="ts">
  import { untrack } from 'svelte';
  import { preview } from '../engine/pool';
  import { openFrames, still } from '../engine/source';
  import { listOf } from '../lib/animation';
  import { calm } from './motion';
  import { defaultDoc, paints, samePixels, type HideBox, type Mark } from '../lib/doc';
  import { fileSize, formatName } from '../lib/files';
  import { boxArea, type Area } from '../lib/area';
  import { edges } from '../lib/cuts';
  import { histogram } from '../lib/histogram';
  import { apply, invert, type Matrix } from '../lib/geometry';
  import { fullMatrix, layout } from '../lib/layout';
  import { boundsOf } from '../lib/outline';
  import { markPath } from '../lib/marks';
  import { brushRadius, pickSource, type Stroke } from '../lib/retouch';
  import BrushLayer from './BrushLayer.svelte';
  import { distorts, mapping, withPerspective, type Corners } from '../lib/warp';
  import PerspectiveHandles from './PerspectiveHandles.svelte';
  import { elsewhere } from './keys';
  import { findObject, type Kind } from '../lib/objects';
  import Objects from './Objects.svelte';
  import { player, unloads } from './player.svelte';
  import { editor, type Item } from './store.svelte';
  import Original from './Original.svelte';
  import VideoPicture from './VideoPicture.svelte';

  let { item, active = $bindable() }: { item: Item; active: number } = $props();
  let width = $state(0), height = $state(0), canvas = $state<HTMLCanvasElement>();
  /** A result this browser can't show, such as a TIFF, so there is nothing to compare with. */
  let unseen = $state('');
  let zoom = $state<number | null>(null), pan = $state({ x: 0, y: 0 }), split = $state(50), error = $state('');

  /** While corners are dragged, the picture shows as it was, whole. */
  const cornering = $derived(editor.tool === 'perspective' && !editor.showResult);
  const doc = $derived.by(() => { const d = editor.view(item); return cornering ? { ...defaultDoc, shape: { ...d.shape, crop: null, angle: 0 }, adjust: d.adjust } : d; }), made = $derived(item.current);
  const sizes = $derived(layout(doc, item.w, item.h)), size = $derived(sizes.out);
  const fit = $derived(Math.min(1 / devicePixelRatio, Math.max(0.001, (width - 32) / size.w), Math.max(0.001, (height - 32) / size.h)));
  const scale = $derived(zoom ?? fit);
  /** Keeps a video's cut-off edges out of the space around it. */
  const clip = $derived(`inset(${sizes.space.y * scale}px ${(size.w - sizes.space.x - sizes.inner.w) * scale}px ${(size.h - sizes.space.y - sizes.inner.h) * scale}px ${sizes.space.x * scale}px)`);
  const box = $derived({ w: size.w * scale, h: size.h * scale, x: (width - size.w * scale) / 2 + pan.x, y: (height - size.h * scale) / 2 + pan.y });
  const comparing = $derived(editor.tool === 'compress' || editor.tool === 'convert'), tried = $derived(item.current ? null : item.tried);
  const toImage = $derived(fullMatrix(doc, item.w, item.h));
  // Before and after: the original in place of the edits while something is held, or left of a line.
  let held = $state(false), splitView = $state(false);
  const changed = $derived((item.video ? paints(doc) : !samePixels(doc)) && !comparing && !cornering);
  const before = $derived(changed && (held || splitView));
  $effect(() => { void item.id; void editor.tool; untrack(() => { held = false; splitView = false; }); });

  $effect(() => { void item.id; untrack(() => { zoom = null; pan = { x: 0, y: 0 }; }); });
  // An animation plays, except while something is placed, picked or compared on the picture.
  const stands = ['frames', 'draw', 'hide', 'area', 'retouch', 'bokeh', 'motion', 'perspective', 'upscale', 'split'];
  const moves = $derived(!item.video && listOf(doc.animation.frames, item.frames).length > 1);
  let play = $state(!calm());
  const playing = $derived(moves && play && !stands.includes(editor.tool) && !editor.picking && !before && !(comparing && made) && !item.upscaled?.(doc));
  $effect(() => {
    if (!playing) return;
    const from = item;
    let live = true, wake = () => {}, timer: ReturnType<typeof setTimeout>;
    void (async () => {
      const file = await openFrames(from);
      try {
        for (let i = 0, round = 1; live; i++) {
          const now = doc, a = now.animation, list = listOf(a.frames, from.frames), loops = a.loops ?? file.loops;
          if (i >= list.length) { i = 0; if (loops && ++round > loops) { play = false; return; } }
          const began = performance.now(), picture = await file.get(list[a.reverse ? list.length - 1 - i : i]);
          if (!live) return picture.bitmap.close();
          await new Promise<void>((next, fail) => {
            wake = next;
            preview({ from, doc: now, picture, maxSide: 1600, fail: (m) => fail(new Error(m)), show: (b) => {
              if (live) put(b); else b.close();
              if (live && canvas && !i) editor.histogram = editor.tool === 'adjust' || editor.tool === 'curves' ? histogramOf(canvas) : null; // once a round is enough
              next();
            } });
          });
          if (!live) return;
          await new Promise<void>((next) => { wake = next; timer = setTimeout(next, Math.max(0, Math.max(20, (picture.delay * 100) / a.speed) - (performance.now() - began))); });
        }
      } finally { file.close(); }
    })().catch(() => { if (live) play = false; }); // the still picture then says what is wrong
    return () => { live = false; clearTimeout(timer); wake(); };
  });
  function put(b: ImageBitmap) {
    error = '';
    if (!canvas) return b.close();
    canvas.width = b.width; canvas.height = b.height;
    canvas.getContext('bitmaprenderer')!.transferFromImageBitmap(b);
  }
  $effect(() => {
    if (item.video || playing) return;
    void item.made; // drawn again once it is upscaled
    const count = editor.tool === 'adjust' || editor.tool === 'curves';
    preview({
      from: item, doc, mark: editor.tool === 'area' ? doc.area : null, maxSide: comparing || editor.tool === 'upscale' || editor.tool === 'denoise' ? 8192 : 1600, // comparing and noise need the real pixels
      show: (b) => {
        put(b);
        if (!canvas) return;
        if (!finish) sketch = null; // now part of the picture
        editor.histogram = count ? histogramOf(canvas) : null;
      },
      fail: (m) => { error = m; },
    });
  });

  /** From a small copy, which is quick and counts nearly the same. */
  function histogramOf(from: HTMLCanvasElement) {
    const k = Math.min(1, 256 / Math.max(from.width, from.height)), c = new OffscreenCanvas(Math.max(1, from.width * k), Math.max(1, from.height * k)).getContext('2d', { willReadFrequently: true })!;
    c.drawImage(from, 0, 0, c.canvas.width, c.canvas.height);
    return histogram(c.getImageData(0, 0, c.canvas.width, c.canvas.height).data);
  }
  $effect(() => () => { editor.histogram = null; });

  function zoomTo(next: number | null, cx = width / 2, cy = height / 2) {
    if (next === null) { zoom = null; pan = { x: 0, y: 0 }; return; }
    next = Math.min(32, Math.max(Math.min(fit, 0.02), next));
    const k = next / scale, x = cx - width / 2, y = cy - height / 2;
    pan = { x: x - (x - pan.x) * k, y: y - (y - pan.y) * k };
    zoom = next;
  }
  function wheel(e: WheelEvent) {
    e.preventDefault();
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    if (e.ctrlKey || e.metaKey) zoomTo(scale * Math.exp(-e.deltaY * 0.01), e.clientX - r.left, e.clientY - r.top);
    else pan = { x: pan.x - e.deltaX, y: pan.y - e.deltaY };
  }
  /** Listens to wheel events in a way that can stop the page from scrolling. */
  const onwheel = (node: HTMLElement) => { node.addEventListener('wheel', wheel, { passive: false }); };

  // One drag at a time. Two fingers pinch.
  const fingers = new Map<number, { x: number; y: number }>();
  let drag: ((x: number, y: number) => void) | null = null;
  function begin(e: PointerEvent, move: (x: number, y: number) => void, done?: () => void) {
    if (e.button) return;
    if (fingers.size) { finish = null; sketch = null; } // a second finger means zooming, not drawing
    e.stopPropagation();
    stage.setPointerCapture(e.pointerId);
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    drag = move;
    if (done) finish = done;
  }
  let stage: HTMLElement;
  function moved(e: PointerEvent) {
    const was = fingers.get(e.pointerId);
    if (!was) return;
    const now = { x: e.clientX, y: e.clientY };
    if (fingers.size === 2) {
      const other = [...fingers.entries()].find(([id]) => id !== e.pointerId)![1], r = stage.getBoundingClientRect();
      const k = Math.hypot(now.x - other.x, now.y - other.y) / Math.max(1, Math.hypot(was.x - other.x, was.y - other.y));
      zoomTo(scale * k, (now.x + other.x) / 2 - r.left, (now.y + other.y) / 2 - r.top);
    } else drag?.(e.clientX, e.clientY);
    fingers.set(e.pointerId, now);
  }
  /** Runs when the last finger lifts. */
  let finish: (() => void) | null = null;
  const ended = (e: PointerEvent) => {
    fingers.delete(e.pointerId);
    if (fingers.size) return;
    drag = null;
    const done = finish;
    finish = null;
    done?.();
  };
  const onImage = (x: number, y: number) => {
    const r = stage.getBoundingClientRect();
    return { x: (x - r.left - box.x) / scale, y: (y - r.top - box.y) / scale };
  };
  const onSource = (x: number, y: number) => { const p = onImage(x, y); return apply(invert(toImage), p.x, p.y); };

  /** A drag moves the view. A click without one lets go of what was selected, or else plays or pauses a video. */
  function startPan(e: PointerEvent) {
    if (e.button) return;
    const from = { x: e.clientX, y: e.clientY }, start = pan, second = fingers.size > 0;
    let moved = false;
    begin(e, (x, y) => {
      moved ||= Math.hypot(x - from.x, y - from.y) >= 4;
      if (moved) pan = { x: start.x + x - from.x, y: start.y + y - from.y };
    }, () => {
      if (moved || second || spaced) return;
      const selected = selectable.some((k) => k === editor.tool && findObject(doc, k, active));
      active = 0;
      if (item.video && !selected) player.toggle(); // with nothing to let go of
    });
  }
  /** What is being drawn. It shows at once, and joins the edits when the finger lifts. */
  let sketch = $state.raw<Mark | null>(null);
  function startMark(e: PointerEvent, kind: Mark['kind']) {
    if (fingers.size) return begin(e, () => {});
    const a = onSource(e.clientX, e.clientY), round = (v: number) => Math.round(v * 10) / 10, start: [number, number] = [round(a.x), round(a.y)], free = kind === 'pen' || kind === 'highlighter', step = kind === 'step';
    const mark: Mark = { id: Date.now(), kind, ...editor.ink(kind), points: [start], ...(step && { n: Math.max(0, ...doc.marks.map((m) => m.n ?? 0)) + 1 }) };
    let last = { x: e.clientX, y: e.clientY };
    begin(e, (x, y) => {
      if (Math.hypot(x - last.x, y - last.y) < (free ? 2 : 0)) return;
      last = { x, y };
      const p = onSource(x, y), next: [number, number] = [round(p.x), round(p.y)];
      sketch = { ...mark, points: free ? [...(sketch?.points ?? [start]), next] : step ? [next] : [start, next] };
    });
    if (free || step) sketch = mark;
    finish = () => {
      const made = sketch;
      if (!made) return void (active = 0); // a click lets go of what was selected
      active = made.id;
      editor.edit(`mark-${made.id}`, (d) => ({ ...d, marks: [...d.marks, made] }));
      // As in other editors, a shape is left selected to adjust. Pens and steps go on drawing.
      if (!free && !step) editor.drawing = 'select';
    };
  }
  /** Holding B shows the original, unless a field is being typed in. */
  function peek(e: KeyboardEvent) {
    if (e.key.toLowerCase() === 'b' && !e.ctrlKey && !e.metaKey && !elsewhere(e)) held = e.type === 'keydown';
  }
  const holds = (e: KeyboardEvent) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); held = e.type === 'keydown'; } };
  function keys(e: KeyboardEvent) {
    peek(e);
    if (e.key === 'Escape' && editor.picking) { editor.picking = null; return; }
    if (!(e.metaKey || e.ctrlKey) || elsewhere(e)) return;
    // The keys that zoom a page zoom the picture here.
    const to = ({ '=': scale * 1.5, '+': scale * 1.5, '-': scale / 1.5, '0': null, '1': 1 / devicePixelRatio } as Record<string, number | null>)[e.key];
    if (to === undefined) return;
    e.preventDefault();
    zoomTo(to);
  }

  /** Whether Space is held, which makes a drag move the view. */
  let spaced = $state(false), panned = false;
  /** Taken before anything else sees Space, so that holding it can pan a video, which it otherwise plays. */
  function space(e: KeyboardEvent) {
    if (e.key !== ' ') return;
    if (e.type === 'keydown') {
      if (!spaced && (elsewhere(e) || (e.target as Element).closest('button, input, summary, a, [role=button], [role=application]:not(.stage)'))) return;
      if (!e.repeat) panned = false;
      spaced = true;
    } else {
      if (!spaced) return;
      spaced = false;
      if (item.video && !panned) player.toggle();
    }
    e.preventDefault();
    e.stopImmediatePropagation();
  }
  $effect(() => {
    addEventListener('keydown', space, true); addEventListener('keyup', space, true);
    return () => { removeEventListener('keydown', space, true); removeEventListener('keyup', space, true); };
  });
  function pressFirst(e: PointerEvent) {
    if (spaced && !e.button) { e.stopPropagation(); panned = true; startPan(e); } else pickFirst(e);
  }
  /** Reads the color under the pointer, averaged over 3 by 3 pixels so grain doesn't matter. */
  async function pickColor(e: PointerEvent) {
    const wait = editor.picking!, p = wait.source ? onSource(e.clientX, e.clientY) : onImage(e.clientX, e.clientY);
    begin(e, () => {});
    const color = await colorAt(p, wait.source);
    if (!color || editor.picking !== wait) return;
    wait.done(color);
    editor.picking = null;
  }
  /** `p` is in the original's pixels with `source`, otherwise in the finished image's. */
  async function colorAt(p: { x: number; y: number }, source: boolean): Promise<string | null> {
    if (source && (doc.perspective || distorts(doc.distort))) { const [x, y] = mapping(doc.perspective?.corners ?? null, doc.distort, item.w, item.h)(p.x, p.y); p = { x, y }; }
    const from = item.video ? player.picture(source ? defaultDoc : doc) : source ? (await still(item, doc)).bitmap : canvas!;
    if (!from) return null;
    const x = Math.floor(source ? p.x : (p.x / size.w) * from.width), y = Math.floor(source ? p.y : (p.y / size.h) * from.height);
    const c = new OffscreenCanvas(3, 3).getContext('2d')!;
    c.drawImage(from, 1 - x, 1 - y);
    if (from instanceof ImageBitmap) from.close();
    const { data } = c.getImageData(0, 0, 3, 3), sum = [0, 0, 0];
    let weight = 0;
    for (let i = 0; i < data.length; i += 4) { weight += data[i + 3]; for (let k = 0; k < 3; k++) sum[k] += data[i + k] * data[i + 3]; }
    if (!weight) return null; // outside the image, or on a clear part
    return `#${sum.map((v) => Math.round(v / weight).toString(16).padStart(2, '0')).join('')}`;
  }

  /** Draws a selection, or takes the color that was clicked. */
  function startArea(e: PointerEvent) {
    const a = onSource(e.clientX, e.clientY), shape = editor.selecting, behind = editor.tool === 'bokeh', was = behind ? doc.bokeh.keep : doc.area;
    const keep = { ...boxArea(0, 0, 0, 0), ...(was && { feather: was.feather, invert: was.invert, tolerance: was.tolerance, connected: was.connected }), shape };
    const put = (label: string, area: Area) => editor.edit(label, (d) => (behind ? { ...d, bokeh: { amount: d.bokeh.amount || 40, keep: area } } : { ...d, area }));
    if (shape === 'color') {
      begin(e, () => {});
      void colorAt(a, true).then((color) => { if (color) put(`area-${Date.now()}`, { ...keep, color, at: [a.x, a.y] }); });
      return;
    }
    const label = `area-${Date.now()}`, points: [number, number][] = [[a.x, a.y]];
    begin(e, (x, y) => {
      const b = onSource(x, y);
      if (shape === 'free') points.push([b.x, b.y]);
      const at = shape === 'free' ? { points: [...points], ...boundsOf(points) } : { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) };
      if (at.w * scale >= 3 || at.h * scale >= 3) put(label, { ...keep, ...at });
    });
  }
  /** Comes before everything on the image that can be dragged. */
  function pickFirst(e: PointerEvent) { if (editor.picking && !e.button) { e.stopPropagation(); void pickColor(e); } }

  /** Sets the point a spin or zoom blur turns around. */
  function moveCenter(e: PointerEvent) {
    const label = `smear-center-${Date.now()}`;
    const put = (x: number, y: number) => {
      const p = onImage(x, y), at = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 1000) / 1000;
      editor.edit(label, (d) => ({ ...d, smear: { ...d.smear, x: at((p.x - sizes.inset.x - sizes.space.x) / sizes.inner.w), y: at((p.y - sizes.inset.y - sizes.space.y) / sizes.inner.h) } }));
    };
    begin(e, put);
    put(e.clientX, e.clientY);
  }
  const centered = $derived(editor.tool === 'motion' && (doc.smear.kind === 'spin' || doc.smear.kind === 'zoom'));
  const quad = $derived<Corners>(editor.view(item).perspective?.corners
    ?? [[item.w * 0.1, item.h * 0.1], [item.w * 0.9, item.h * 0.1], [item.w * 0.9, item.h * 0.9], [item.w * 0.1, item.h * 0.9]]);
  function putCorner(label: string, i: number, x: number, y: number) {
    const next = quad.map((c, k) => (k === i ? [Math.round(Math.min(item.w, Math.max(0, x))), Math.round(Math.min(item.h, Math.max(0, y)))] : c)) as Corners;
    editor.edit(label, (d, of) => ({ ...d, ...withPerspective(d, next, d.perspective?.only ?? true, of.w, of.h) }));
  }
  function dragCorner(e: PointerEvent, i: number) {
    const a = onSource(e.clientX, e.clientY), was = quad[i], label = `corner-${Date.now()}`;
    begin(e, (x, y) => { const p = onSource(x, y); putCorner(label, i, was[0] + p.x - a.x, was[1] + p.y - a.y); });
  }
  /** The stroke being painted, shown at once and added to the edits when it ends. */
  let painting = $state.raw<[number, number][] | null>(null);
  const tenths = (p: { x: number; y: number }): [number, number] => [Math.round(p.x * 10) / 10, Math.round(p.y * 10) / 10];
  const source = $derived(editor.copying?.item === item.id ? editor.copying : null);
  const copies = $derived(editor.brush.kind === 'clone' || editor.brush.kind === 'heal');
  function chooseSource(from: [number, number]) {
    editor.copying = { item: item.id, from, offset: null };
    editor.choosingSource = false;
  }
  function startBrush(e: PointerEvent) {
    const start = tenths(onSource(e.clientX, e.clientY));
    if (copies && !fingers.size && (e.altKey || editor.choosingSource || (editor.brush.kind === 'clone' && !source))) { begin(e, () => {}); return chooseSource(start); }
    if (fingers.size) return begin(e, () => {});
    let last = { x: e.clientX, y: e.clientY };
    begin(e, (x, y) => {
      if (Math.hypot(x - last.x, y - last.y) < 3) return;
      last = { x, y };
      painting = [...(painting ?? [start]), tenths(onSource(x, y))];
    });
    painting = [start];
    // A second finger takes the stroke away again, so that pinching paints nothing.
    finish = () => { const points = painting; painting = null; if (points) void paint(points); };
  }
  async function paint(points: [number, number][]) {
    const { kind, size: width, hard, strength } = editor.brush, start = points[0];
    let dx = 0, dy = 0;
    if (kind === 'clone' || kind === 'heal') {
      if (source) {
        // The distance stays the same from stroke to stroke, as long as the source is not chosen anew.
        const offset = source.offset ?? [source.from[0] - start[0], source.from[1] - start[1]];
        [dx, dy] = offset;
        editor.copying = { ...source, offset };
      } else if (kind === 'clone') return;
      else ({ dx, dy } = await nearby(points, brushRadius(width, Math.min(item.w, item.h))));
    }
    const stroke: Stroke = { id: Date.now(), kind, points, size: width, hard, strength: strength[kind], dx, dy };
    editor.edit(`retouch-${stroke.id}`, (d) => ({ ...d, retouch: [...d.retouch, stroke] }));
  }
  /** A spot to heal from, judged on a small copy of what is around the stroke. */
  async function nearby(points: [number, number][], radius: number) {
    const picture = (await still(item, doc)).bitmap;
    const xs = points.map((p) => p[0]), ys = points.map((p) => p[1]), room = radius * 6 + Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
    const x = Math.max(0, Math.floor(Math.min(...xs) - room)), y = Math.max(0, Math.floor(Math.min(...ys) - room));
    const w = Math.min(picture.width, Math.ceil(Math.max(...xs) + room)) - x, h = Math.min(picture.height, Math.ceil(Math.max(...ys) + room)) - y;
    const k = Math.min(1, 400 / Math.max(w, h)), c = new OffscreenCanvas(Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k))).getContext('2d', { willReadFrequently: true })!;
    c.drawImage(picture, x, y, w, h, 0, 0, c.canvas.width, c.canvas.height);
    picture.close();
    const found = pickSource(c.getImageData(0, 0, c.canvas.width, c.canvas.height).data, c.canvas.width, c.canvas.height, points.map(([px, py]) => [(px - x) * k, (py - y) * k]), radius * k);
    return { dx: Math.round(found.dx / k), dy: Math.round(found.dy / k) };
  }
  function press(e: PointerEvent) {
    if (editor.tool === 'draw' && editor.drawing !== 'select') return startMark(e, editor.drawing);
    if (editor.tool === 'area' || editor.tool === 'bokeh') return startArea(e);
    if (editor.tool === 'retouch' && !e.button) return startBrush(e);
    if (centered && !e.button) return moveCenter(e);
    if (editor.tool !== 'hide') return startPan(e);
    const a = onSource(e.clientX, e.clientY), id = Date.now(), last = doc.hide.at(-1);
    const look = last ? { style: last.style, color: last.color, strength: last.strength } : { style: 'solid' as const, color: '#000000', strength: 50 };
    const shape = editor.hiding, points: [number, number][] = [[a.x, a.y]];
    begin(e, (x, y) => {
      const b = onSource(x, y);
      if (shape === 'free') points.push([b.x, b.y]);
      const area = shape === 'free' ? { points: [...points], ...boundsOf(points) } : { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) };
      const next: HideBox = { id, ...look, shape, ...area };
      if (next.w * scale < 3 && next.h * scale < 3) return;
      active = id;
      editor.edit(`hide-${id}`, (d) => ({ ...d, hide: [...d.hide.filter((h) => h.id !== id), next] }));
    });
    active = 0;
  }
  /** Without a mouse or finger, Enter puts a mark or a covered area in the middle. Arrows then move it. */
  function addInMiddle(e: KeyboardEvent) {
    if (!adding || e.key !== 'Enter' || e.target !== stage) return;
    e.preventDefault();
    const id = Date.now(), at = (u: number, v: number) => tenths(onMiddle(u, v));
    if (editor.tool === 'hide') {
      const [x, y] = at(0.35, 0.35), [x2, y2] = at(0.65, 0.65), last = doc.hide.at(-1), shape = editor.hiding === 'oval' ? 'oval' as const : 'rect' as const;
      const next: HideBox = { id, style: last?.style ?? 'solid', color: last?.color ?? '#000000', strength: last?.strength ?? 50, shape, x: Math.min(x, x2), y: Math.min(y, y2), w: Math.abs(x2 - x), h: Math.abs(y2 - y) };
      editor.edit(`hide-${id}`, (d) => ({ ...d, hide: [...d.hide, next] }));
    } else if (editor.drawing !== 'select') {
      const kind = editor.drawing, level = kind === 'box' || kind === 'oval' ? [0.35, 0.65] : [0.5, 0.5];
      const mark: Mark = { id, kind, ...editor.ink(kind), points: kind === 'step' ? [at(0.5, 0.5)] : [at(0.35, level[0]), at(0.65, level[1])], ...(kind === 'step' && { n: Math.max(0, ...doc.marks.map((m) => m.n ?? 0)) + 1 }) };
      editor.edit(`mark-${id}`, (d) => ({ ...d, marks: [...d.marks, mark] }));
      editor.drawing = 'select';
    }
    active = id;
  }
  const onMiddle = (u: number, v: number) => apply(invert(toImage), u * size.w, v * size.h);
  const adding = $derived(editor.tool === 'hide' || (editor.tool === 'draw' && editor.drawing !== 'select'));
  /** What can be picked up now. Tools that drag over the picture for something else take the pointer for themselves. */
  const selectable = $derived.by((): Kind[] => {
    if (editor.picking || ['area', 'bokeh', 'retouch'].includes(editor.tool) || cornering || centered || (comparing && (tried || (made && item.output)))) return [];
    if (editor.tool === 'hide') return ['hide'];
    if (editor.tool === 'draw' && editor.drawing !== 'select') return ['draw'];
    return ['hide', 'draw', 'picture', 'text'];
  });
  function moveSplit(e: PointerEvent) {
    begin(e, (x) => { split = Math.min(100, Math.max(0, (onImage(x, 0).x / size.w) * 100)); });
  }
</script>

<svelte:window onkeydown={keys} onkeyup={peek} onblur={() => { held = false; spaced = false; }} />
<!-- svelte-ignore a11y_no_static_element_interactions, a11y_no_noninteractive_tabindex -->
<div class={['stage', { spaced, draw: editor.tool === 'hide' || editor.tool === 'area' || editor.tool === 'bokeh' || editor.tool === 'retouch' || centered || !!editor.picking || (editor.tool === 'draw' && editor.drawing !== 'select') }]} onpointerdowncapture={pressFirst} bind:this={stage} bind:clientWidth={width} bind:clientHeight={height}
  {@attach onwheel} onpointerdown={press} onpointermove={moved} onpointerup={ended} onpointercancel={ended}
  tabindex={adding ? 0 : undefined} role={adding ? 'application' : undefined} aria-label={adding ? `Picture. Enter adds ${editor.tool === 'hide' ? 'a covered area' : 'a drawing'} in the middle.` : undefined} onkeydown={addInMiddle}>
  <div class={['image', { pixels: scale * devicePixelRatio >= 3 }]} style:left="{box.x}px" style:top="{box.y}px" style:width="{box.w}px" style:height="{box.h}px">
    {#if item.video}<div class="moving" style:background={doc.resize.fill ?? '#000'}><VideoPicture {item} {clip} before={!before ? 0 : held ? 100 : split} m={toImage.map((v) => v * scale) as Matrix} onpaint={() => { if (!finish) sketch = null; }} /></div>
    {:else}<!-- svelte-ignore a11y_no_interactive_element_to_noninteractive_role --><canvas bind:this={canvas} role="img" aria-label="Preview of {item.name}"></canvas>{/if}
    {#if comparing && tried}
      <div class="after" style:clip-path="inset(0 0 0 {split}%)"><!-- svelte-ignore a11y_media_has_caption --><video src={tried.url} aria-label="Trial result" muted playsinline preload="auto" {@attach unloads} {@attach (el) => player.showAfter(el as HTMLVideoElement, tried.from)}></video></div>
      <div class="split" style:left="{split}%" onpointerdown={moveSplit}><i></i></div>
    {:else if comparing && made && item.output && unseen !== made.url}
      <div class="after" style:clip-path="inset(0 0 0 {split}%)">{#if item.video && made.to !== 'gif' && made.to !== 'webp'}<!-- svelte-ignore a11y_media_has_caption --><video src={made.url} aria-label="Compressed result" muted playsinline preload="auto" {@attach unloads} {@attach (el) => player.showAfter(el as HTMLVideoElement)}></video>
        {:else}<img src={made.url} alt="Compressed result" draggable="false" onerror={() => (unseen = made.url)}>{/if}</div>
      <div class="split" style:left="{split}%" onpointerdown={moveSplit}><i></i></div>
    {/if}
    {#if before}
      {#if !item.video}<div class="original" style:clip-path={held ? 'none' : `inset(0 ${Math.max(0, 100 - ((split / 100) * size.w - sizes.inset.x - sizes.space.x) / sizes.inner.w * 100)}% 0 0)`}
        style:left="{(sizes.inset.x + sizes.space.x) * scale}px" style:top="{(sizes.inset.y + sizes.space.y) * scale}px" style:width="{sizes.inner.w * scale}px" style:height="{sizes.inner.h * scale}px">
        <Original {item} {doc} />
      </div>{/if}
      {#if !held}<div class="split" style:left="{split}%" onpointerdown={moveSplit}><i></i></div>{/if}
    {/if}
    {#if centered}
      <i class="center" style:left="{((sizes.inset.x + sizes.space.x + doc.smear.x * sizes.inner.w) / size.w) * 100}%" style:top="{((sizes.inset.y + sizes.space.y + doc.smear.y * sizes.inner.h) / size.h) * 100}%"></i>
    {/if}
    {#if cornering}
      <PerspectiveHandles corners={quad} m={toImage} {size} {scale} onpress={dragCorner} onnudge={(i, dx, dy) => { const a = apply(toImage, ...quad[i]), p = apply(invert(toImage), a.x + dx * scale, a.y + dy * scale); putCorner(`corner-key-${i}`, i, p.x, p.y); }} />
    {/if}
    {#if editor.tool === 'retouch'}
      <BrushLayer m={toImage} {size} {scale} original={{ w: item.w, h: item.h }} radius={brushRadius(editor.brush.size, Math.min(item.w, item.h))}
        {painting} source={copies && source ? (source.offset && painting ? [painting.at(-1)![0] + source.offset[0], painting.at(-1)![1] + source.offset[1]] : source.from) : null}
        onpaint={(at) => { if (copies && (editor.choosingSource || (editor.brush.kind === 'clone' && !source))) chooseSource(at); else void paint([at]); }} onsource={chooseSource} />
    {/if}
    {#if editor.tool === 'draw' && sketch}
      {const p = $derived(markPath(sketch, toImage, item.w, item.h))}
      <svg viewBox="0 0 {size.w} {size.h}">
        <g class={sketch.kind}><path d={p.line} fill="none" stroke={sketch.color} stroke-width={p.width} stroke-linecap="round" stroke-linejoin={sketch.kind === 'box' ? 'miter' : 'round'} /><path d={p.solid} fill={sketch.color} /></g>
      </svg>
    {:else if editor.tool === 'split'}
      {const at = $derived(edges(editor.pieces, size.w, size.h))}
      {#each at.x.slice(1, -1) as x}<i class="cut" style:left="{(x / size.w) * 100}%"></i>{/each}
      {#each at.y.slice(1, -1) as y}<i class="cut across" style:top="{(y / size.h) * 100}%"></i>{/each}
    {/if}
    <Objects {item} {doc} {toImage} {size} {scale} bind:active kinds={selectable} drag={begin} {onImage} />
  </div>
  {#if comparing && tried}
    <p class="tag left">Before</p>
    <p class="tag right">After, the part you tried</p>
  {/if}
  {#if comparing && made && item.output}
    <p class="tag left">Before{#if item.size}, {formatName[item.format]} {fileSize(item.size)}{/if}</p>
    <p class="tag right">After, {formatName[made.to]} {fileSize(made.data.blob.size)}{unseen === made.url ? '. This browser can’t show it' : ''}</p>
  {/if}
  {#if error}<p class="tag left" role="alert">{error}</p>{/if}
</div>
<div class="bar">
  {#if comparing && (tried || (made && item.output && unseen !== made.url))}
    <label>Compare <input type="range" min="0" max="100" bind:value={split} aria-label="Before and after position"></label>
  {:else if changed}
    <span class="compare">
      <button title="Hold to see the original (or hold B)" onpointerdown={() => (held = true)} onpointerup={() => (held = false)} onpointerleave={() => (held = false)} onpointercancel={() => (held = false)} onkeydown={holds} onkeyup={holds} oncontextmenu={(e) => e.preventDefault()}>See original</button>
      <button aria-pressed={splitView} onclick={() => (splitView = !splitView)}>Split view</button>
      {#if splitView}<input type="range" min="0" max="100" bind:value={split} aria-label="Before and after position">{/if}
    </span>
  {:else}<span></span>{/if}
  <span class="zoom">
    {#if moves}<button title={!playing && play ? 'Stands still while you use this tool' : ''} disabled={!playing && play} onclick={() => (play = !play)}>{playing ? 'Stand still' : 'Play'}</button>{/if}
    <button onclick={() => zoomTo(scale / 1.5)} aria-label="Zoom out">−</button>
    <output aria-live="off">{Math.round(scale * devicePixelRatio * 100)}%</output>
    <button onclick={() => zoomTo(scale * 1.5)} aria-label="Zoom in">+</button>
    <button onclick={() => zoomTo(null)} aria-pressed={zoom === null}>Fit</button>
    <button onclick={() => zoomTo(1 / devicePixelRatio)}>Actual size</button>
  </span>
</div>

<style>
  .compare { display: flex; align-items: center; gap: 4px; min-width: 0; } .compare button { padding: 4px 8px; white-space: nowrap; touch-action: none; user-select: none; -webkit-user-select: none; }
  .original { position: absolute; background: var(--checks); }
  .stage { position: relative; overflow: hidden; flex: 1; min-height: 0; touch-action: none; cursor: grab; user-select: none; -webkit-user-select: none; }
  .stage:active { cursor: grabbing; }
  .stage.draw { cursor: crosshair; }
  .stage.spaced, .stage.spaced :global(*) { cursor: grab; }
  .stage:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
  .image { position: absolute; background: var(--checks); }
  .image canvas, .after, .after img, .after video, .moving, svg { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
  .moving { overflow: hidden; background: #000; } .after video { object-fit: fill; }
  .after { background: var(--checks); }
  .pixels canvas, .pixels img { image-rendering: pixelated; }
  svg { overflow: visible; pointer-events: none; }
  .split { position: absolute; top: 0; bottom: 0; width: 32px; margin-left: -16px; cursor: ew-resize; z-index: 3; }
  .split::before { content: ''; position: absolute; inset: 0 15px; background: #fff; box-shadow: 0 0 0 1px #0006; }
  @media (pointer: coarse) { .split { width: 44px; margin-left: -22px; } .split::before { inset: 0 21px; } .split i { left: 13px; } }
  .split i { position: absolute; top: 50%; left: 7px; width: 18px; height: 36px; margin-top: -18px; background: #fff; box-shadow: 0 0 0 1px #0006; }
  .split i::before, .split i::after { content: ''; position: absolute; top: 14px; border: solid transparent; border-width: 4px 5px; } .split i::before { left: -2px; border-right-color: #444; } .split i::after { right: -2px; border-left-color: #444; }
  .tag { position: absolute; bottom: 0; margin: 0; padding: 4px 10px; background: var(--panel); font-size: 12px; pointer-events: none; }
  .left { left: 0; } .right { right: 0; }
  .center { position: absolute; width: 18px; height: 18px; margin: -9px; border: 2px solid #fff; border-radius: 50%; box-shadow: 0 0 0 1px #000a, inset 0 0 0 1px #000a; pointer-events: none; }
  .cut { position: absolute; top: 0; bottom: 0; width: 1px; background: #fff; box-shadow: 0 0 0 1px #0007; pointer-events: none; }
  .cut.across { top: auto; bottom: auto; left: 0; right: 0; width: auto; height: 1px; }
  .bar { flex-wrap: wrap; display: flex; justify-content: space-between; align-items: center; gap: 12px; padding: 4px 12px; border-top: 1px solid var(--line); background: var(--panel); min-height: 41px; }
  .bar label { display: flex; align-items: center; gap: 8px; min-width: 0; } .bar input { accent-color: var(--accent); min-width: 0; }
  .zoom { display: flex; align-items: center; gap: 2px; } .zoom button { border-color: transparent; background: none; padding: 4px 8px; white-space: nowrap; }
  output { min-width: 3.2em; text-align: center; font-variant-numeric: tabular-nums; }
  @media (max-width: 800px) and (pointer: coarse) { .zoom { display: none; } .bar:not(:has(label, .compare)) { display: none; } } /* two fingers do this */
  @media (max-width: 800px) { output, .bar label { font-size: 12px; } .bar input { width: 90px; } }
</style>
