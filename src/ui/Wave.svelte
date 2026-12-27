<script lang="ts">
  import { untrack } from 'svelte';
  import { windowPeaks, type Channels } from '../lib/sound';
  import { timeText } from '../lib/video';
  import { soundPlayer, type Sound } from './sounds.svelte';

  let { sound }: { sound: Sound } = $props();
  /** How many points are drawn across the window. */
  const points = 1600;
  let box: HTMLElement;
  /** How many times closer than the whole sound, and the time at the left edge when closer. */
  let zoom = $state(1), left = $state(0);
  const most = $derived(Math.max(1, sound.seconds / 0.2)), span = $derived(sound.seconds / Math.min(zoom, most));
  const from = $derived(Math.min(Math.max(0, left), Math.max(0, sound.seconds - span)));
  const at = (t: number) => ((t - from) / span) * 100, part = $derived(sound.selection);
  const inside = (t: number) => at(t) >= -0.1 && at(t) <= 100.1;
  /** One outline: along the highest points, then back along the lowest. */
  const shape = $derived.by(() => {
    const view = sound.view;
    if (!view) return '';
    const b = view.buffer, channels = Array.from({ length: b.numberOfChannels }, (_, i) => b.getChannelData(i)) as Channels;
    const p = windowPeaks(channels, view.blocks, from * b.sampleRate, Math.min(b.length, (from + span) * b.sampleRate), points);
    let top = '', low = '';
    for (let i = 0; i < points; i++) {
      top += `${i ? 'L' : 'M'}${i} ${(-Math.max(p[i * 2 + 1], 0.004)).toFixed(3)}`;
      low = `L${i} ${Math.max(-p[i * 2], 0.004).toFixed(3)}${low}`;
    }
    return `${top}${low}Z`;
  });
  /** Round times that fit about eight to a screen. */
  const marks = $derived.by(() => {
    const step = [0.1, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600].find((s) => span / s <= 8) ?? 1200;
    const first = Math.ceil(from / step - 1e-6);
    return Array.from({ length: Math.max(0, Math.ceil((from + span) / step - 1e-6) - first) }, (_, i) => (first + i) * step);
  });

  /** Shows `by` times closer, keeping `time` at the same place, a share of the width from the left. */
  function zoomTo(by: number, time: number, place: number) {
    zoom = Math.min(most, Math.max(1, by));
    left = Math.min(Math.max(0, time - place * (sound.seconds / zoom)), sound.seconds - sound.seconds / zoom);
  }
  /** Zooms around the playing position if it is in view, or else around the middle. */
  function zoomBy(factor: number) {
    const time = inside(sound.time) ? sound.time : from + span / 2;
    zoomTo(Math.min(zoom, most) * factor, time, (time - from) / span);
  }
  // The window follows the position when it moves out of view, as in playback.
  $effect(() => {
    const t = sound.time;
    untrack(() => { if (t < from || t > from + span) left = t - (soundPlayer.playing ? 0 : span / 2); });
  });

  const share = (x: number) => { const r = box.getBoundingClientRect(); return (x - r.left) / r.width; };
  function wheel(e: WheelEvent) {
    e.preventDefault();
    const unit = e.deltaMode ? 16 : 1;
    if (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) left = from + (((e.deltaX || e.deltaY) * unit) / box.clientWidth) * span;
    else zoomTo(Math.min(zoom, most) * Math.exp(-e.deltaY * unit * 0.003), from + share(e.clientX) * span, share(e.clientX));
  }
  /** Listening this way, and not with `onwheel`, lets the page be kept from scrolling and zooming. */
  function wheels(node: HTMLElement) {
    node.addEventListener('wheel', wheel, { passive: false });
    return () => node.removeEventListener('wheel', wheel);
  }

  let start: number | null = null, dragged = false;
  const fingers = new Map<number, number>();
  let pinch: { apart: number; zoom: number; time: number } | null = null;
  const spread = () => { const [a, b] = [...fingers.values()]; return { apart: Math.max(10, Math.abs(a - b)), middle: share((a + b) / 2) }; };
  const timeAt = (e: PointerEvent) => from + Math.min(1, Math.max(0, share(e.clientX))) * span;
  function press(e: PointerEvent) {
    if (e.button) return;
    box.setPointerCapture(e.pointerId);
    fingers.set(e.pointerId, e.clientX);
    if (fingers.size > 1) {
      // Two fingers zoom, and stop whatever one finger was doing.
      const { apart, middle } = spread();
      pinch = { apart, zoom: Math.min(zoom, most), time: from + middle * span };
      start = null;
      return;
    }
    const edge = (e.target as HTMLElement).dataset.edge, t = timeAt(e);
    start = part && edge ? (edge === 'from' ? part.to : part.from) : t;
    dragged = !!edge;
  }
  function move(e: PointerEvent) {
    if (!fingers.has(e.pointerId)) return;
    fingers.set(e.pointerId, e.clientX);
    if (pinch && fingers.size > 1) { const { apart, middle } = spread(); zoomTo((pinch.zoom * apart) / pinch.apart, pinch.time, middle); return; }
    if (start === null) return;
    const t = timeAt(e);
    if (!dragged && (Math.abs(t - start) / span) * box.clientWidth < 4) return;
    dragged = true;
    if (Math.abs(t - start) >= 0.01) sound.selection = { from: Math.min(t, start), to: Math.max(t, start) };
  }
  function lift(e: PointerEvent) {
    fingers.delete(e.pointerId);
    if (fingers.size < 2) pinch = null;
    if (start === null) return;
    if (e.type === 'pointerup') {
      if (dragged) { if (part) soundPlayer.seek(sound, part.from); }
      else { sound.selection = null; soundPlayer.seek(sound, timeAt(e)); }
    }
    start = null;
  }
  function key(e: KeyboardEvent, value: number, to: (t: number) => void) {
    if (e.key === '+' || e.key === '=' || e.key === '-') { e.preventDefault(); zoomBy(e.key === '-' ? 0.5 : 2); return; }
    const fine = Math.min(0.1, span / 100), step = e.shiftKey ? fine * 10 : fine;
    const next = ({ ArrowLeft: value - step, ArrowRight: value + step, ArrowDown: value - step, ArrowUp: value + step, Home: 0, End: sound.seconds } as Record<string, number>)[e.key];
    if (next === undefined) return;
    e.preventDefault();
    to(Math.min(sound.seconds, Math.max(0, next)));
  }
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class="stage" bind:this={box} {@attach wheels} onpointerdown={press} onpointermove={move} onpointerup={lift} onpointercancel={lift}>
  {#each marks as m (m)}<i class="mark" style:left="{at(m)}%"><span>{timeText(m)}</span></i>{/each}
  <svg viewBox="0 -1 {points} 2" preserveAspectRatio="none" role="img" aria-label="Loudness of {sound.name} over time"><path d={shape} /></svg>
  {#if part}
    <div class="part" style:left="{Math.max(0, at(part.from))}%" style:width="{Math.max(0, Math.min(100, at(part.to)) - Math.max(0, at(part.from)))}%"></div>
    {#each [['from', part.from, 'Start of the selection'], ['to', part.to, 'End of the selection']] as const as [edge, value, name]}
      <b data-edge={edge} class={{ gone: !inside(value) }} role="slider" tabindex="0" aria-label={name} aria-valuemin={0} aria-valuemax={sound.seconds} aria-valuenow={value} aria-valuetext={timeText(value)} style:left="{at(value)}%"
        onkeydown={(e) => key(e, value, (t) => { const next = { ...part, [edge]: t }; if (next.to - next.from >= 0.01) sound.selection = next; })}></b>
    {/each}
  {/if}
  <div class={['now', { gone: !inside(sound.time) }]} role="slider" tabindex="0" aria-label="Position" aria-valuemin={0} aria-valuemax={sound.seconds} aria-valuenow={sound.time} aria-valuetext={timeText(sound.time)}
    style:left="{at(sound.time)}%" onkeydown={(e) => key(e, sound.time, (t) => soundPlayer.seek(sound, t))}></div>
</div>
{#if zoom > 1}
  <input class="scroll" type="range" aria-label="Scroll along the sound" aria-valuetext="{timeText(from)} to {timeText(from + span)}" min="0" max={sound.seconds - span} step={span / 100} value={from} oninput={(e) => (left = e.currentTarget.valueAsNumber)}>
{/if}
<div class="bar">
  <button class="play" onclick={() => soundPlayer.toggle(sound)} aria-label={soundPlayer.playing ? 'Pause' : 'Play'} title="{soundPlayer.playing ? 'Pause' : 'Play'} (space)">
    <svg viewBox="0 0 16 16" aria-hidden="true">{#if soundPlayer.playing}<path d="M3 2h3.5v12H3zM9.5 2H13v12H9.5z" />{:else}<path d="M4 2l10 6-10 6z" />{/if}</svg>
  </button>
  <output aria-live="off">{timeText(sound.time)}<span class="soft">{` / ${timeText(sound.seconds)}`}</span></output>
  <span class="soft hint">{part ? 'Plays the selected part.' : 'Click to move, drag to select.'}</span>
  <span class="zooms">
    <button aria-label="Zoom out" title="Zoom out (-)" onclick={() => zoomBy(0.5)} disabled={zoom <= 1}>−</button>
    <button aria-label="Zoom in" title="Zoom in (+)" onclick={() => zoomBy(2)} disabled={zoom >= most}>+</button>
    <button aria-label="Show the whole sound" onclick={() => (zoom = 1)} disabled={zoom <= 1}>All</button>
  </span>
</div>

<style>
  .stage { position: relative; flex: 1; min-height: 0; overflow: hidden; margin: 0 20px; touch-action: none; cursor: text; user-select: none; -webkit-user-select: none; }
  .stage svg { position: absolute; inset: 40px 0 20px; width: 100%; height: calc(100% - 60px); max-height: 420px; margin: auto 0; fill: var(--text); overflow: visible; pointer-events: none; }
  .mark { position: absolute; top: 0; bottom: 0; border-left: 1px solid var(--line); pointer-events: none; font-style: normal; }
  .mark span { position: absolute; top: 8px; left: 6px; font-size: 12px; color: var(--soft); font-variant-numeric: tabular-nums; white-space: nowrap; }
  .part { position: absolute; top: 0; bottom: 0; background: var(--accent); opacity: 0.2; pointer-events: none; }
  b { position: absolute; top: 0; bottom: 0; width: 20px; margin-left: -10px; cursor: ew-resize; } b::after { content: ''; position: absolute; inset: 0 9px; background: var(--accent); }
  .now { position: absolute; top: 0; bottom: 0; width: 2px; margin-left: -1px; background: var(--accent); pointer-events: none; }
  .bar { display: flex; align-items: center; gap: 12px; padding: 8px 12px; border-top: 1px solid var(--line); background: var(--panel); }
  .play { width: 40px; height: 36px; padding: 0; display: grid; place-items: center; } .play svg { width: 15px; fill: currentColor; }
  output { font-variant-numeric: tabular-nums; white-space: nowrap; } .hint { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; min-width: 0; }
  .zooms { display: flex; gap: 4px; margin-left: auto; } .zooms button { min-width: 36px; padding: 6px 8px; }
  .gone { display: none; }
  .scroll { width: calc(100% - 40px); margin: 0 20px 4px; accent-color: var(--accent); }
  @media (max-width: 800px) { .hint { display: none; } }
</style>
