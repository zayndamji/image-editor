<script lang="ts">
  import { untrack } from 'svelte';
  import { preview } from '../engine/pool';
  import { textBlock } from '../engine/render';
  import { still } from '../engine/source';
  import { defaultDoc, paints, samePixels, type HideBox, type Mark, type Stamp, type TextItem } from '../lib/doc';
  import { fileSize, formatName } from '../lib/files';
  import { boxArea, type Area } from '../lib/area';
  import { edges } from '../lib/cuts';
  import { histogram } from '../lib/histogram';
  import { apply, invert, type Matrix } from '../lib/geometry';
  import { corners, fullMatrix, layout } from '../lib/layout';
  import { boundsOf, outline, reshape } from '../lib/outline';
  import { hasCorners, markPath, moveMark, setCorner } from '../lib/marks';
  import { brushRadius, pickSource, type Stroke } from '../lib/retouch';
  import BrushLayer from './BrushLayer.svelte';
  import { distorts, mapping, withPerspective, type Corners } from '../lib/warp';
  import PerspectiveHandles from './PerspectiveHandles.svelte';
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
  const comparing = $derived(editor.tool === 'compress'), tried = $derived(item.output ? null : item.tried);
  const toImage = $derived(fullMatrix(doc, item.w, item.h));
  // Before and after: the original in place of the edits while something is held, or left of a line.
  let held = $state(false), splitView = $state(false);
  const changed = $derived((item.video ? paints(doc) : !samePixels(doc)) && editor.tool !== 'compress' && !cornering);
  const before = $derived(changed && (held || splitView));
  $effect(() => { void item.id; void editor.tool; untrack(() => { held = false; splitView = false; }); });

  $effect(() => { void item.id; untrack(() => { zoom = null; pan = { x: 0, y: 0 }; }); });
  $effect(() => {
    if (item.video) return;
    void item.made; // drawn again once it is upscaled
    const count = editor.tool === 'adjust' || editor.tool === 'curves';
    preview({
      from: item, doc, mark: editor.tool === 'area' ? doc.area : null, maxSide: comparing || editor.tool === 'upscale' || editor.tool === 'denoise' ? 8192 : 1600, // comparing and noise need the real pixels
      show: (b) => {
        error = '';
        if (!canvas) return b.close();
        canvas.width = b.width; canvas.height = b.height;
        canvas.getContext('bitmaprenderer')!.transferFromImageBitmap(b);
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
  function begin(e: PointerEvent, move: (x: number, y: number) => void) {
    if (e.button) return;
    if (fingers.size) { finish = null; sketch = null; } // a second finger means zooming, not drawing
    e.stopPropagation();
    stage.setPointerCapture(e.pointerId);
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    drag = move;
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

  function startPan(e: PointerEvent) {
    const from = { x: e.clientX, y: e.clientY }, start = pan;
    begin(e, (x, y) => { pan = { x: start.x + x - from.x, y: start.y + y - from.y }; });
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
      if (!made) return;
      active = made.id;
      editor.edit(`mark-${made.id}`, (d) => ({ ...d, marks: [...d.marks, made] }));
    };
  }
  const editMark = (id: number, change: (m: Mark) => Mark) => editor.edit(`mark-${id}`, (d) => ({ ...d, marks: d.marks.map((m) => (m.id === id ? change(m) : m)) }));
  function dragMark(e: PointerEvent, mark: Mark, corner: number | null) {
    active = mark.id;
    const a = onSource(e.clientX, e.clientY), from = { x: e.clientX, y: e.clientY };
    let moved = false;
    begin(e, (x, y) => {
      if (!moved && Math.hypot(x - from.x, y - from.y) < 3) return; // a click only selects
      moved = true;
      const p = onSource(x, y);
      editMark(mark.id, () => (corner === null ? moveMark(mark, p.x - a.x, p.y - a.y) : setCorner(mark, corner, p.x, p.y)));
    });
  }
  /** Holding B shows the original, unless a field is being typed in. */
  function peek(e: KeyboardEvent) {
    if (e.key.toLowerCase() === 'b' && !e.ctrlKey && !e.metaKey && !(e.target as HTMLElement).matches('input:not([type=range]):not([type=checkbox]), textarea, select')) held = e.type === 'keydown';
  }
  const holds = (e: KeyboardEvent) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); held = e.type === 'keydown'; } };
  function keys(e: KeyboardEvent) {
    peek(e);
    if (e.key === 'Escape' && editor.picking) { editor.picking = null; return; }
    if ((e.key !== 'Delete' && e.key !== 'Backspace') || editor.tool !== 'draw' || editor.drawing !== 'select' || (e.target as HTMLElement).matches('input, textarea, select')) return;
    if (doc.marks.some((m) => m.id === active)) { e.preventDefault(); editor.removeMark(active); }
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
  }
  const editBox = (b: HideBox, change: Partial<HideBox>) => editor.edit(`hide-${b.id}`, (d) => ({ ...d, hide: d.hide.map((h) => (h.id === b.id ? { ...h, ...change } : h)) }));
  function moveBox(e: PointerEvent, b: HideBox) {
    active = b.id;
    const a = onSource(e.clientX, e.clientY);
    begin(e, (x, y) => { const p = onSource(x, y); editBox(b, reshape(b, { x: b.x + p.x - a.x, y: b.y + p.y - a.y, w: b.w, h: b.h })); });
  }
  function sizeBox(e: PointerEvent, b: HideBox, corner: number) {
    const ax = corner === 0 || corner === 3 ? b.x + b.w : b.x, ay = corner < 2 ? b.y + b.h : b.y;
    begin(e, (x, y) => {
      const p = onSource(x, y);
      editBox(b, reshape(b, { x: Math.min(ax, p.x), y: Math.min(ay, p.y), w: Math.max(1, Math.abs(p.x - ax)), h: Math.max(1, Math.abs(p.y - ay)) }));
    });
  }
  function moveText(e: PointerEvent, t: TextItem) {
    active = t.id;
    const a = onImage(e.clientX, e.clientY);
    begin(e, (x, y) => {
      const p = onImage(x, y), at = (v: number) => Math.min(1, Math.max(0, Math.abs(v - 0.5) < 0.012 ? 0.5 : v)); // snaps to the middle
      editor.edit(`text-${t.id}`, (d) => ({ ...d, text: d.text.map((o) => (o.id === t.id ? { ...o, x: at(t.x + (p.x - a.x) / size.w), y: at(t.y + (p.y - a.y) / size.h) } : o)) }));
    });
  }
  /** The space a text takes on the finished image, to drag it by. */
  const ruler = new OffscreenCanvas(1, 1).getContext('2d')!;
  const textArea = (t: TextItem) => textBlock(ruler, t, Math.min(size.w, size.h));
  function moveStamp(e: PointerEvent, s: Stamp) {
    active = s.id;
    const a = onImage(e.clientX, e.clientY);
    begin(e, (x, y) => {
      const p = onImage(x, y), at = (v: number) => Math.min(1, Math.max(0, v));
      editor.edit(`stamp-${s.id}`, (d) => ({ ...d, stamps: d.stamps.map((o) => (o.id === s.id ? { ...o, x: at(s.x + (p.x - a.x) / size.w), y: at(s.y + (p.y - a.y) / size.h) } : o)) }));
    });
  }
  function moveSplit(e: PointerEvent) {
    begin(e, (x) => { split = Math.min(100, Math.max(0, (onImage(x, 0).x / size.w) * 100)); });
  }
</script>

<svelte:window onkeydown={keys} onkeyup={peek} onblur={() => (held = false)} />
<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class={['stage', { draw: editor.tool === 'hide' || editor.tool === 'area' || editor.tool === 'bokeh' || editor.tool === 'retouch' || centered || !!editor.picking || (editor.tool === 'draw' && editor.drawing !== 'select') }]} onpointerdowncapture={pickFirst} bind:this={stage} bind:clientWidth={width} bind:clientHeight={height}
  {@attach onwheel} onpointerdown={press} onpointermove={moved} onpointerup={ended} onpointercancel={ended}>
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
    {#if editor.tool === 'hide'}
      <svg viewBox="0 0 {size.w} {size.h}">
        {#each doc.hide as b (b.id)}
                    <polygon points={outline(b).map(([x, y]) => apply(toImage, x, y)).map((p) => `${p.x},${p.y}`).join(' ')} class={{ active: active === b.id }} onpointerdown={(e) => moveBox(e, b)} />
          {#if active === b.id}
            {#each corners(toImage, b) as p, i}<circle cx={p.x} cy={p.y} r={7 / scale} onpointerdown={(e) => sizeBox(e, b, i)} />{/each}
          {/if}
        {/each}
      </svg>
    {:else if editor.tool === 'draw'}
      <svg viewBox="0 0 {size.w} {size.h}">
        {#if sketch}
          {const p = $derived(markPath(sketch, toImage, item.w, item.h))}
          <g class={sketch.kind}><path d={p.line} fill="none" stroke={sketch.color} stroke-width={p.width} stroke-linecap="round" stroke-linejoin={sketch.kind === 'box' ? 'miter' : 'round'} /><path d={p.solid} fill={sketch.color} /></g>
        {/if}
        {#if editor.drawing === 'select'}
          {#each doc.marks as mark (mark.id)}
            {const p = $derived(markPath(mark, toImage, item.w, item.h))}
            <path class={['hit', { active: active === mark.id }]} d={p.line + p.solid} stroke-width={Math.max(p.width, 16 / scale)} fill={p.solid ? 'transparent' : 'none'} onpointerdown={(e) => dragMark(e, mark, null)} />
            {#if active === mark.id}
              <path class="chosen" d={p.line + p.solid} />
              {#if hasCorners(mark)}{#each mark.points as [x, y], i}{const c = $derived(apply(toImage, x, y))}<circle cx={c.x} cy={c.y} r={7 / scale} onpointerdown={(e) => dragMark(e, mark, i)} />{/each}{/if}
            {/if}
          {/each}
        {/if}
      </svg>
    {:else if editor.tool === 'split'}
      {const at = $derived(edges(editor.pieces, size.w, size.h))}
      {#each at.x.slice(1, -1) as x}<i class="cut" style:left="{(x / size.w) * 100}%"></i>{/each}
      {#each at.y.slice(1, -1) as y}<i class="cut across" style:top="{(y / size.h) * 100}%"></i>{/each}
    {:else if editor.tool === 'picture'}
      {#each doc.stamps as s (s.id)}
        {#if !s.repeat}
          <div class={['text', { active: active === s.id }]} onpointerdown={(e) => moveStamp(e, s)} style:left="{s.x * 100}%" style:top="{s.y * 100}%"
            style:width="{s.size}%" style:aspect-ratio="{s.picture.width} / {s.picture.height}" style:transform="translate(-50%, -50%) rotate({s.angle}deg)"></div>
        {/if}
      {/each}
    {:else if editor.tool === 'text'}
      {#each doc.text as t (t.id)}
        {#if !t.repeat}
          {const area = $derived(textArea(t))}
          <div class={['text', { active: active === t.id }]} onpointerdown={(e) => moveText(e, t)}
            style:left="{t.x * 100}%" style:top="{t.y * 100}%" style:width="{area.w * scale}px" style:height="{area.h * scale}px"
            style:font-size="{area.size * scale}px" style:transform="translate(-50%, -50%) rotate({t.angle}deg)">{t.text || ' '}</div>
        {/if}
      {/each}
    {/if}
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
  .image { position: absolute; background: var(--checks); }
  .image canvas, .after, .after img, .after video, .moving, svg { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
  .moving { overflow: hidden; background: #000; } .after video { object-fit: fill; }
  .after { background: var(--checks); }
  .pixels canvas, .pixels img { image-rendering: pixelated; }
  svg { overflow: visible; }
  .split { position: absolute; top: 0; bottom: 0; width: 32px; margin-left: -16px; cursor: ew-resize; }
  .split::before { content: ''; position: absolute; inset: 0 15px; background: #fff; box-shadow: 0 0 0 1px #0006; }
  .split i { position: absolute; top: 50%; left: 7px; width: 18px; height: 36px; margin-top: -18px; background: #fff; box-shadow: 0 0 0 1px #0006; }
  .split i::before, .split i::after { content: ''; position: absolute; top: 14px; border: solid transparent; border-width: 4px 5px; } .split i::before { left: -2px; border-right-color: #444; } .split i::after { right: -2px; border-left-color: #444; }
  .tag { position: absolute; bottom: 0; margin: 0; padding: 4px 10px; background: var(--panel); font-size: 12px; pointer-events: none; }
  .left { left: 0; } .right { right: 0; }
  polygon { fill: transparent; stroke: #fff; stroke-width: 1.5; vector-effect: non-scaling-stroke; stroke-dasharray: 4 3; cursor: move; filter: drop-shadow(0 0 1px #000); }
  polygon.active { stroke: var(--accent); stroke-dasharray: none; stroke-width: 2; }
  circle { pointer-events: all; fill: #fff; stroke: var(--accent); stroke-width: 2; vector-effect: non-scaling-stroke; cursor: nwse-resize; }
  .highlighter { mix-blend-mode: multiply; }
  .hit { stroke: transparent; stroke-linecap: round; cursor: move; } .chosen { fill: none; stroke: var(--accent); stroke-width: 2; stroke-dasharray: 5 4; vector-effect: non-scaling-stroke; pointer-events: none; }
  .center { position: absolute; width: 18px; height: 18px; margin: -9px; border: 2px solid #fff; border-radius: 50%; box-shadow: 0 0 0 1px #000a, inset 0 0 0 1px #000a; pointer-events: none; }
  .cut { position: absolute; top: 0; bottom: 0; width: 1px; background: #fff; box-shadow: 0 0 0 1px #0007; pointer-events: none; }
  .cut.across { top: auto; bottom: auto; left: 0; right: 0; width: auto; height: 1px; }
  .text { position: absolute; white-space: pre; overflow: hidden; text-align: center; line-height: 1.2; color: transparent; outline: 1px dashed #fff; box-shadow: 0 0 0 1px #0008; cursor: move; min-width: 1em; }
  .text.active { outline: 2px solid var(--accent); }
  .bar { flex-wrap: wrap; display: flex; justify-content: space-between; align-items: center; gap: 12px; padding: 4px 12px; border-top: 1px solid var(--line); background: var(--panel); min-height: 41px; }
  .bar label { display: flex; align-items: center; gap: 8px; min-width: 0; } .bar input { accent-color: var(--accent); min-width: 0; }
  .zoom { display: flex; align-items: center; gap: 2px; } .zoom button { border-color: transparent; background: none; padding: 4px 8px; white-space: nowrap; }
  output { min-width: 3.2em; text-align: center; font-variant-numeric: tabular-nums; }
  @media (max-width: 800px) and (pointer: coarse) { .zoom { display: none; } .bar:not(:has(label, .compare)) { display: none; } } /* two fingers do this */
  @media (max-width: 800px) { output, .bar label { font-size: 12px; } .bar input { width: 90px; } }
</style>
