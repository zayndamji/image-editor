<script lang="ts">
  import type { Matrix } from '../lib/geometry';
  import { player } from './player.svelte';
  import { editor, type Item } from './store.svelte';

  /** `m` takes pixels of the video to pixels on screen. */
  let { item, m }: { item: Item; m: Matrix } = $props();
  let failed = $state(false);
</script>

<!-- svelte-ignore a11y_media_has_caption -->
<video src={item.video!.url} poster={failed ? item.thumb : undefined} aria-label="Preview of {item.name}" playsinline preload="auto" muted={editor.view(item).clip.mute} onerror={() => (failed = true)}
  style:width="{item.w}px" style:height="{item.h}px" style:transform="matrix({m.join(', ')})" {@attach (el) => player.show(item, el as HTMLVideoElement)}></video>
{#if failed}<p role="alert">This browser can't play this video, but it can still save it.</p>{/if}

<style>
  video { position: absolute; left: 0; top: 0; max-width: none; transform-origin: 0 0; object-fit: fill; display: block; pointer-events: none; }
  p { position: absolute; left: 0; bottom: 0; margin: 0; padding: 4px 10px; background: var(--panel); font-size: 12px; }
</style>
