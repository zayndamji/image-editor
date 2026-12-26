<script lang="ts">
  import { timeText } from '../lib/video';
  import { points, soundPlayer, type Sound } from './sounds.svelte';

  let { sound }: { sound: Sound } = $props();
  let box: HTMLElement;
  const at = (t: number) => (t / sound.seconds) * 100, part = $derived(sound.selection);
  /** One outline: along the highest points, then back along the lowest. */
  const shape = $derived.by(() => {
    const p = sound.view?.peaks;
    if (!p) return '';
    let top = '', low = '';
    for (let i = 0; i < points; i++) {
      top += `${i ? 'L' : 'M'}${i} ${(-Math.max(p[i * 2 + 1], 0.004)).toFixed(3)}`;
      low = `L${i} ${Math.max(-p[i * 2], 0.004).toFixed(3)}${low}`;
    }
    return `${top}${low}Z`;
  });
  /** Round times that fit about eight to a screen. */
  const marks = $derived.by(() => {
    const step = [0.1, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600].find((s) => sound.seconds / s <= 8) ?? 1200;
    return Array.from({ length: Math.ceil(sound.seconds / step) }, (_, i) => i * step);
  });

  let from: number | null = null, dragged = false;
  const timeAt = (e: PointerEvent) => { const r = box.getBoundingClientRect(); return Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * sound.seconds; };
  function press(e: PointerEvent) {
    if (e.button) return;
    box.setPointerCapture(e.pointerId);
    const edge = (e.target as HTMLElement).dataset.edge, t = timeAt(e);
    from = part && edge ? (edge === 'from' ? part.to : part.from) : t;
    dragged = !!edge;
  }
  function move(e: PointerEvent) {
    if (from === null) return;
    const t = timeAt(e);
    if (!dragged && Math.abs(t - from) / sound.seconds * box.clientWidth < 4) return;
    dragged = true;
    if (Math.abs(t - from) >= 0.01) sound.selection = { from: Math.min(t, from), to: Math.max(t, from) };
  }
  function lift(e: PointerEvent) {
    if (from === null) return;
    if (dragged) { if (part) soundPlayer.seek(sound, part.from); }
    else { sound.selection = null; soundPlayer.seek(sound, timeAt(e)); }
    from = null;
  }
  function key(e: KeyboardEvent, value: number, to: (t: number) => void) {
    const step = e.shiftKey ? 1 : 0.1, next = ({ ArrowLeft: value - step, ArrowRight: value + step, ArrowDown: value - step, ArrowUp: value + step, Home: 0, End: sound.seconds } as Record<string, number>)[e.key];
    if (next === undefined) return;
    e.preventDefault();
    to(Math.min(sound.seconds, Math.max(0, next)));
  }
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class="stage" bind:this={box} onpointerdown={press} onpointermove={move} onpointerup={lift} onpointercancel={() => (from = null)}>
  {#each marks as m}<i class="mark" style:left="{at(m)}%"><span>{timeText(m)}</span></i>{/each}
  <svg viewBox="0 -1 {points} 2" preserveAspectRatio="none" role="img" aria-label="Loudness of {sound.name} over time"><path d={shape} /></svg>
  {#if part}
    <div class="part" style:left="{at(part.from)}%" style:width="{at(part.to - part.from)}%"></div>
    {#each [['from', part.from, 'Start of the selection'], ['to', part.to, 'End of the selection']] as const as [edge, value, name]}
      <b data-edge={edge} role="slider" tabindex="0" aria-label={name} aria-valuemin={0} aria-valuemax={sound.seconds} aria-valuenow={value} aria-valuetext={timeText(value)} style:left="{at(value)}%"
        onkeydown={(e) => key(e, value, (t) => { const next = { ...part, [edge]: t }; if (next.to - next.from >= 0.01) sound.selection = next; })}></b>
    {/each}
  {/if}
  <div class="now" role="slider" tabindex="0" aria-label="Position" aria-valuemin={0} aria-valuemax={sound.seconds} aria-valuenow={sound.time} aria-valuetext={timeText(sound.time)}
    style:left="{at(sound.time)}%" onkeydown={(e) => key(e, sound.time, (t) => soundPlayer.seek(sound, t))}></div>
</div>
<div class="bar">
  <button class="play" onclick={() => soundPlayer.toggle(sound)} aria-label={soundPlayer.playing ? 'Pause' : 'Play'} title="{soundPlayer.playing ? 'Pause' : 'Play'} (space)">
    <svg viewBox="0 0 16 16" aria-hidden="true">{#if soundPlayer.playing}<path d="M3 2h3.5v12H3zM9.5 2H13v12H9.5z" />{:else}<path d="M4 2l10 6-10 6z" />{/if}</svg>
  </button>
  <output>{timeText(sound.time)}<span class="soft">{` / ${timeText(sound.seconds)}`}</span></output>
  <span class="soft hint">{part ? 'Plays the selected part.' : 'Click to move, drag to select.'}</span>
</div>

<style>
  .stage { position: relative; flex: 1; min-height: 0; margin: 0 20px; touch-action: none; cursor: text; user-select: none; -webkit-user-select: none; }
  .stage svg { position: absolute; inset: 40px 0 20px; width: 100%; height: calc(100% - 60px); max-height: 420px; margin: auto 0; fill: var(--text); overflow: visible; pointer-events: none; }
  .mark { position: absolute; top: 0; bottom: 0; border-left: 1px solid var(--line); pointer-events: none; font-style: normal; }
  .mark span { position: absolute; top: 8px; left: 6px; font-size: 12px; color: var(--soft); font-variant-numeric: tabular-nums; white-space: nowrap; }
  .part { position: absolute; top: 0; bottom: 0; background: var(--accent); opacity: 0.2; pointer-events: none; }
  b { position: absolute; top: 0; bottom: 0; width: 20px; margin-left: -10px; cursor: ew-resize; } b::after { content: ''; position: absolute; inset: 0 9px; background: var(--accent); }
  .now { position: absolute; top: 0; bottom: 0; width: 2px; margin-left: -1px; background: var(--accent); pointer-events: none; }
  .bar { display: flex; align-items: center; gap: 12px; padding: 8px 12px; border-top: 1px solid var(--line); background: var(--panel); }
  .play { width: 40px; height: 36px; padding: 0; display: grid; place-items: center; } .play svg { width: 15px; fill: currentColor; }
  output { font-variant-numeric: tabular-nums; white-space: nowrap; } .hint { margin-left: auto; }
  @media (max-width: 800px) { .hint { display: none; } }
</style>
