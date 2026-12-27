<script lang="ts">
  import { painter } from '../engine/video-paint';
  import { paints } from '../lib/doc';
  import type { Matrix } from '../lib/geometry';
  import { layout } from '../lib/layout';
  import { resultSeconds, shade } from '../lib/playlist';
  import { player, unloads } from './player.svelte';
  import { editor, type Item } from './store.svelte';

  /**
   * `m` takes pixels of the video to pixels on screen, and `clip` keeps its cut-off edges out of the space around it.
   * `onpaint` runs after a frame with the current edits is drawn. `before` is how much of the width, from the left,
   * shows the original instead, in percent.
   */
  let { item, m, clip = 'none', before = 0, onpaint }: { item: Item; m: Matrix; clip?: string; before?: number; onpaint?: () => void } = $props();
  let failed = $state(false), video = $state<HTMLVideoElement>(), canvas = $state<HTMLCanvasElement>(), drawn = $state(false), problem = $state('');
  const doc = $derived(editor.view(item)), painting = $derived(paints(doc) && !failed);

  // The browser moves and crops the video on its own. Anything drawn on it needs a canvas over it, frame by frame.
  $effect(() => {
    const el = video, to = canvas;
    if (!painting || !el || !to) { drawn = false; return; }
    const { out } = layout(doc, item.w, item.h), k = Math.min(1, 1600 / Math.max(out.w, out.h)), size = { w: Math.max(1, Math.round(out.w * k)), h: Math.max(1, Math.round(out.h * k)) };
    if (to.width !== size.w || to.height !== size.h) { to.width = size.w; to.height = size.h; }
    const paint = painter(doc, item.w, item.h, size, item.video!.info), ctx = to.getContext('2d', { alpha: false })!;
    let live = true, due = true, last = -1;
    const again = () => { due = true; }, watch = () => { due = true; if (live) el.requestVideoFrameCallback?.(watch); };
    const tick = () => {
      if (!live) return;
      if ((due || el.currentTime !== last) && el.readyState > 1 && !el.seeking) {
        due = false;
        last = el.currentTime;
        try { ctx.drawImage(paint((c) => c.drawImage(el, 0, 0, item.w, item.h), last), 0, 0); } catch (e) { problem = (e as Error).message; drawn = false; return; }
        problem = '';
        drawn = true;
        onpaint?.();
      }
      requestAnimationFrame(tick);
    };
    el.addEventListener('seeked', again);
    el.addEventListener('loadeddata', again);
    el.requestVideoFrameCallback?.(watch); // Safari shows the new frame a little after it says it has moved
    requestAnimationFrame(tick);
    return () => { live = false; el.removeEventListener('seeked', again); el.removeEventListener('loadeddata', again); };
  });
</script>

<!-- svelte-ignore a11y_media_has_caption -->
<div class="under" style:clip-path={clip}><video bind:this={video} src={item.video!.url} poster={failed ? item.thumb : undefined} aria-label="Preview of {item.name}" playsinline preload="auto" muted={doc.clip.mute} onerror={() => (failed = true)}
  style:width="{item.w}px" style:height="{item.h}px" style:transform="matrix({m.join(', ')})" {@attach unloads} {@attach (el) => player.show(item, el as HTMLVideoElement)}></video></div>
{#if painting}<canvas bind:this={canvas} style:visibility={drawn ? 'visible' : 'hidden'} style:clip-path={before ? `inset(0 0 0 ${before}%)` : 'none'} aria-hidden="true"></canvas>{/if}
{#if (doc.clip.fadeIn || doc.clip.fadeOut) && (player.playing || editor.tool === 'fade')}<div class="dark" style:opacity={shade(doc.clip, player.out, resultSeconds(doc.clip, item.video!.info.duration))}></div>{/if}
{#if failed}<p role="alert">This browser can't play this video, but it can still save it.</p>
{:else if painting && problem}<p role="alert">{problem}</p>{/if}

<style>
  video { position: absolute; left: 0; top: 0; max-width: none; transform-origin: 0 0; object-fit: fill; display: block; pointer-events: none; }
  .under { position: absolute; inset: 0; }
  canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; pointer-events: none; }
  .dark { position: absolute; inset: 0; background: #000; pointer-events: none; }
  p { position: absolute; left: 0; bottom: 0; margin: 0; padding: 4px 10px; background: var(--panel); font-size: 12px; }
</style>
