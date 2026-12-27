<script lang="ts">
  import { setKept, splitAt, type VideoPart } from '../lib/parts';
  import type { Clip } from '../lib/video';
  import { timeText } from '../lib/video';
  import { arrows, elsewhere, usesArrows } from './keys';
  import { player } from './player.svelte';
  import { editor, videoEngine, type Item } from './store.svelte';

  let { item }: { item: Item } = $props();
  const info = $derived(item.video!.info), range = $derived(player.range(item)), trimming = $derived(editor.tool === 'trim'), clip = $derived(editor.view(item).clip);
  const at = (t: number) => (t / info.duration) * 100, frame = $derived(1 / info.fps);
  let strip: HTMLElement, canvas: HTMLCanvasElement;
  const count = 14, tall = 44;

  $effect(() => {
    const stop = new AbortController(), wide = Math.max(1, Math.round((tall * item.w) / item.h)), cell = 80;
    canvas.width = count * cell; canvas.height = tall;
    const ctx = canvas.getContext('2d')!;
    void videoEngine().then((v) => v.videoThumbs(item.original, count, tall, (i, b) => {
      const w = Math.max(cell, wide), h = (tall * w) / wide; // fills the cell, cutting off what sticks out
      ctx.save(); ctx.beginPath(); ctx.rect(i * cell, 0, cell, tall); ctx.clip();
      ctx.drawImage(b, i * cell + (cell - w) / 2, (tall - h) / 2, w, h);
      ctx.restore(); b.close();
    }, stop.signal)).catch(() => { /* the strip works without pictures */ });
    return () => stop.abort();
  });

  const setClip = (change: Partial<Clip>) => editor.edit(`clip-${Object.keys(change)}`, (d, i) => (i === item ? { ...d, clip: { ...d.clip, ...change } } : d));
  function setEdge(edge: 'start' | 'end', time: number) {
    if (edge === 'start') setClip({ start: Math.min(Math.max(0, time), range.end - 0.1) });
    else setClip({ end: time >= info.duration - 0.001 ? null : Math.max(time, range.start + 0.1) });
    player.seek(edge === 'start' ? player.range(item).start : player.range(item).end);
  }
  const splitting = $derived(editor.tool === 'parts');
  const setParts = (label: string, next: VideoPart[]) => editor.edit(`parts-${label}`, (d, i) => (i === item ? { ...d, clip: { ...d.clip, parts: next } } : d));
  /** The part clicked in "Cut and split", by where it starts. */
  let picked = $state<number | null>(null);
  const part = $derived(splitting ? clip.parts.find((p) => p.from === picked) : undefined);

  let drag: 'start' | 'end' | 'time' | null = null, pressed = 0;
  const timeAt = (e: PointerEvent) => { const r = strip.getBoundingClientRect(); return Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * info.duration; };
  function press(e: PointerEvent) {
    if (e.button) return;
    strip.setPointerCapture(e.pointerId);
    drag = ((e.target as HTMLElement).dataset.edge as 'start' | 'end' | undefined) ?? 'time';
    if (drag === 'time') { pressed = e.clientX; player.pause(); player.seek(timeAt(e)); }
  }
  /** A click, without a drag, also selects the part under it. */
  function release(e: PointerEvent) {
    if (drag === 'time' && splitting && Math.abs(e.clientX - pressed) < 4) { const t = timeAt(e); picked = clip.parts.find((p) => t >= p.from && t < p.to)?.from ?? null; }
    drag = null;
  }
  function move(e: PointerEvent) {
    if (!drag) return;
    if (drag === 'time') player.seek(timeAt(e)); else setEdge(drag, timeAt(e));
  }
  function key(e: KeyboardEvent, from: number, to: (t: number) => void) {
    const step = e.shiftKey ? 1 : frame;
    const next = ({ ArrowLeft: from - step, ArrowRight: from + step, ArrowDown: from - step, ArrowUp: from + step, Home: 0, End: info.duration } as Record<string, number>)[e.key];
    if (next === undefined) return;
    e.preventDefault(); e.stopPropagation();
    player.pause();
    to(next);
  }
  /**
   * The keys of other video editors: arrows step a frame, J goes back a second, K pauses and L plays. S or
   * Cmd K splits in "Cut and split", Delete leaves the selected part out, and I and O set the ends of a trim.
   */
  function keys(e: KeyboardEvent) {
    if (e.defaultPrevented || e.altKey || elsewhere(e)) return;
    const mod = e.metaKey || e.ctrlKey, key = e.key.toLowerCase(), way = arrows[e.key]?.[0];
    if (splitting && key === (mod ? 'k' : 's') && !e.shiftKey) setParts(`split-${item.time}`, splitAt(clip.parts, info.duration, item.time));
    else if (mod) return;
    else if (part && (e.key === 'Delete' || e.key === 'Backspace')) setParts('leave', setKept(clip.parts, clip.parts.indexOf(part), false));
    else if (part && e.key === 'Escape') picked = null;
    else if (way && !usesArrows(e)) { player.pause(); player.seek(item.time + way * (e.shiftKey ? 1 : frame)); }
    else if (key === 'j') { player.pause(); player.seek(item.time - 1); }
    else if (key === 'k') player.pause();
    else if (key === 'l') { if (!player.playing) player.toggle(); }
    else if (trimming && key === 'i' && item.time < range.end - 0.1) setClip({ start: item.time });
    else if (trimming && key === 'o' && item.time > range.start + 0.1) setClip({ end: item.time });
    else return;
    e.preventDefault();
  }
</script>

<svelte:window onkeydown={keys} />

<div class="time">
  <button class="play" onclick={() => player.toggle()} aria-label={player.playing ? 'Pause' : 'Play'} title="{player.playing ? 'Pause' : 'Play'} (space)">
    <svg viewBox="0 0 16 16" aria-hidden="true">{#if player.playing}<path d="M3 2h3.5v12H3zM9.5 2H13v12H9.5z" />{:else}<path d="M4 2l10 6-10 6z" />{/if}</svg>
  </button>
  <output aria-live="off">{timeText(item.time)}<span class="soft">{` / ${timeText(info.duration)}`}</span></output>
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div class="strip" bind:this={strip} onpointerdown={press} onpointermove={move} onpointerup={release} onpointercancel={() => (drag = null)}>
    <canvas bind:this={canvas}></canvas>
    <i class="cut" style:left="0" style:width="{at(range.start)}%"></i>
    <i class="cut" style:left="{at(range.end)}%" style:right="0"></i>
    {#each clip.parts as p, i}
      {#if !p.keep}<i class="cut" style:left="{at(p.from)}%" style:width="{at(p.to) - at(p.from)}%"></i>{/if}
      {#if i}<i class="split" style:left="{at(p.from)}%"></i>{/if}
    {/each}
    {#if part}<i class="picked" style:left="{at(part.from)}%" style:width="{at(part.to) - at(part.from)}%"></i>{/if}
    {#if trimming}
      <div class="kept" style:left="{at(range.start)}%" style:right="{100 - at(range.end)}%"></div>
      {#each [['start', range.start, 'Start of the trim'], ['end', range.end, 'End of the trim']] as const as [edge, value, name]}
        <b class={edge} data-edge={edge} role="slider" tabindex="0" aria-label={name} aria-valuemin={0} aria-valuemax={info.duration} aria-valuenow={value} aria-valuetext={timeText(value)}
          style:left="{at(value)}%" onkeydown={(e) => key(e, value, (t) => setEdge(edge, t))}></b>
      {/each}
    {/if}
    <div class="now" role="slider" tabindex="0" aria-label="Position" aria-valuemin={0} aria-valuemax={info.duration} aria-valuenow={item.time} aria-valuetext={timeText(item.time)}
      style:left="{at(item.time)}%" onkeydown={(e) => key(e, item.time, (t) => player.seek(t))}></div>
  </div>
</div>

<style>
  .time { display: grid; grid-template-columns: auto auto 1fr; align-items: center; gap: 12px; padding: 8px 20px 8px 12px; background: var(--panel); border-top: 1px solid var(--line); }
  .play { width: 40px; height: 36px; padding: 0; display: grid; place-items: center; } svg { width: 15px; fill: currentColor; }
  output { font-variant-numeric: tabular-nums; white-space: nowrap; min-width: 8.6em; }
  .strip { position: relative; height: 44px; background: var(--stage); touch-action: none; cursor: pointer; user-select: none; -webkit-user-select: none; min-width: 0; }
  canvas { width: 100%; height: 100%; display: block; }
  .cut { position: absolute; top: 0; bottom: 0; background: var(--panel); opacity: 0.78; pointer-events: none; }
  .split { position: absolute; top: 0; bottom: 0; width: 2px; margin-left: -1px; background: var(--accent); pointer-events: none; }
  .picked { position: absolute; top: 0; bottom: 0; border: 2px solid var(--accent); pointer-events: none; }
  .kept { position: absolute; top: 0; bottom: 0; border: solid var(--accent); border-width: 2px 0; pointer-events: none; }
  b { position: absolute; top: 0; bottom: 0; width: 28px; cursor: ew-resize; } .start { margin-left: -21px; } .end { margin-left: -7px; }
  b::after { content: ''; position: absolute; top: 0; bottom: 0; width: 7px; background: var(--accent); } .start::after { right: 0; } .end::after { left: 0; margin-left: 7px; }
  .now { position: absolute; top: -4px; bottom: -4px; width: 2px; margin-left: -1px; background: var(--text); box-shadow: 0 0 0 1px var(--panel); pointer-events: none; }
  .now:focus-visible, b:focus-visible { outline-offset: 2px; }
  @media (pointer: coarse) { b { width: 44px; } .start { margin-left: -29px; } .end { margin-left: -15px; } .play { height: 40px; } }
  @media (max-width: 800px) { .time { gap: 8px; padding: 6px 14px 6px 8px; } output { min-width: 0; font-size: 12px; } output .soft { display: none; } .strip { height: 36px; } }
</style>
