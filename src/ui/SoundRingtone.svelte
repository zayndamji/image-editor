<script lang="ts">
  import { timeText } from '../lib/video';
  import type { Sound } from './sounds.svelte';

  /** A short part saved as an .m4r file, which iPhones use for ringtones. */
  let { sound }: { sound: Sound } = $props();
  let fade = $state(true);
  /** The selected part, or else from the position, and never more than 30 seconds. */
  const from = $derived(sound.selection?.from ?? (sound.time < sound.seconds - 1 ? sound.time : 0));
  const to = $derived(Math.min(sound.selection?.to ?? sound.seconds, from + 30));
</script>

<p class="soft">Drag across the sound to choose where it starts and ends. At most 30 seconds are used.</p>
<label class="check"><input type="checkbox" bind:checked={fade}> Fade out at the end</label>
<p role="status">{timeText(to - from)} will be saved.</p>
<button class="main" onclick={() => sound.ringtone(from, to, fade)} disabled={sound.working || !!sound.draft}>Save ringtone</button>
<p class="soft">It is an M4A file named .m4r. iPhones take it through a computer. Android phones also play it.</p>
