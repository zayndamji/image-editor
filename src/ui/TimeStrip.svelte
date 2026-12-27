<script lang="ts">
  import type { Clip } from '../lib/video';
  import { timeText } from '../lib/video';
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
  let drag: 'start' | 'end' | 'time' | null = null;
  const timeAt = (e: PointerEvent) => { const r = strip.getBoundingClientRect(); return Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * info.duration; };
  function press(e: PointerEvent) {
    if (e.button) return;
    strip.setPointerCapture(e.pointerId);
    drag = ((e.target as HTMLElement).dataset.edge as 'start' | 'end' | undefined) ?? 'time';
    if (drag === 'time') { player.pause(); player.seek(timeAt(e)); }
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
  /** I and O set the start and end of a trim where the video is, as in other editors. */
  function letters(e: KeyboardEvent) {
    if (!trimming || e.metaKey || e.ctrlKey || e.altKey || (e.target as HTMLElement).matches('input:not([type=range]):not([type=checkbox]), textarea, select')) return;
    if (e.key === 'i' && item.time < range.end - 0.1) setClip({ start: item.time }); else if (e.key === 'o' && item.time > range.start + 0.1) setClip({ end: item.time });
  }
</script>

<svelte:window onkeydown={letters} />

<div class="time">
  <button class="play" onclick={() => player.toggle()} aria-label={player.playing ? 'Pause' : 'Play'} title="{player.playing ? 'Pause' : 'Play'} (space)">
    <svg viewBox="0 0 16 16" aria-hidden="true">{#if player.playing}<path d="M3 2h3.5v12H3zM9.5 2H13v12H9.5z" />{:else}<path d="M4 2l10 6-10 6z" />{/if}</svg>
  </button>
  <output aria-live="off">{timeText(item.time)}<span class="soft">{` / ${timeText(info.duration)}`}</span></output>
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div class="strip" bind:this={strip} onpointerdown={press} onpointermove={move} onpointerup={() => (drag = null)} onpointercancel={() => (drag = null)}>
    <canvas bind:this={canvas}></canvas>
    <i class="cut" style:left="0" style:width="{at(range.start)}%"></i>
    <i class="cut" style:left="{at(range.end)}%" style:right="0"></i>
    {#each clip.parts as p, i}
      {#if !p.keep}<i class="cut" style:left="{at(p.from)}%" style:width="{at(p.to) - at(p.from)}%"></i>{/if}
      {#if i}<i class="split" style:left="{at(p.from)}%"></i>{/if}
    {/each}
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
  .kept { position: absolute; top: 0; bottom: 0; border: solid var(--accent); border-width: 2px 0; pointer-events: none; }
  b { position: absolute; top: 0; bottom: 0; width: 28px; cursor: ew-resize; } .start { margin-left: -21px; } .end { margin-left: -7px; }
  b::after { content: ''; position: absolute; top: 0; bottom: 0; width: 7px; background: var(--accent); } .start::after { right: 0; } .end::after { left: 0; margin-left: 7px; }
  .now { position: absolute; top: -4px; bottom: -4px; width: 2px; margin-left: -1px; background: var(--text); box-shadow: 0 0 0 1px var(--panel); pointer-events: none; }
  .now:focus-visible, b:focus-visible { outline-offset: 2px; }
  @media (max-width: 800px) { .time { gap: 8px; padding: 6px 14px 6px 8px; } output { min-width: 0; font-size: 12px; } output .soft { display: none; } .strip { height: 36px; } }
</style>
