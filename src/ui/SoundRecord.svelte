<script lang="ts">
  import { timeText } from '../lib/video';
  import { recorder } from './recorder.svelte';
  import { sounds } from './sounds.svelte';

  let clean = $state(true);
  const on = $derived(recorder.state === 'recording' || recorder.state === 'paused');
</script>

{#if !on}
  <p>Records from your microphone. It stays on this device.</p>
  <label class="check"><input type="checkbox" bind:checked={clean} disabled={recorder.state === 'asking'}> Let the browser reduce noise and echo (for speech)</label>
  <button class="main" onclick={() => sounds.record(clean)} disabled={recorder.state === 'asking'}>{recorder.state === 'asking' ? 'Waiting for the microphone…' : 'Start recording'}</button>
{:else}
  <p class="length" data-testid="recorded">{timeText(recorder.seconds)}</p>
  <p role="status" class="soft">{recorder.state === 'paused' ? 'Paused.' : 'Recording.'}</p>
  <div class="meter" role="meter" aria-label="Microphone level" aria-valuemin="0" aria-valuemax="100" aria-valuenow={recorder.level}><i style:width="{recorder.level}%"></i></div>
  <div class="pair">
    {#if recorder.state === 'recording'}<button onclick={() => recorder.pause()}>Pause</button>{:else}<button onclick={() => recorder.resume()}>Continue</button>{/if}
    <button class="main" onclick={() => recorder.stop()}>Stop and keep</button>
  </div>
  <button onclick={() => recorder.cancel()}>Throw away</button>
{/if}
{#if recorder.error}<p role="alert">{recorder.error}</p>{/if}

<style>
  .length { font-size: 32px; font-weight: 600; font-variant-numeric: tabular-nums; }
  .meter { height: 8px; background: var(--hover); border: 1px solid var(--line); } .meter i { display: block; height: 100%; background: var(--accent); }
</style>
