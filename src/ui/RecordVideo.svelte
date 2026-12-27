<script lang="ts">
  import { timeText } from '../lib/video';
  import { screenRecorder as r } from './screen-recorder.svelte';
  import Slider from './Slider.svelte';

  const canShare = 'getDisplayMedia' in (navigator.mediaDevices ?? {}), o = $derived(r.options), going = $derived(r.state === 'recording' || r.state === 'paused');
  const show = (el: HTMLVideoElement) => { el.srcObject = r.stream; void el.play().catch(() => {}); return () => { el.srcObject = null; }; };
  if (!canShare && r.options.what !== 'camera') r.options.what = 'camera';
</script>

{#if going}
  <video muted playsinline aria-label="What is being recorded" {@attach (el) => show(el as HTMLVideoElement)}></video>
  <p class="length" data-testid="recorded">{timeText(r.seconds)}</p>
  <p role="status" class="soft">{r.state === 'paused' ? 'Paused.' : 'Recording. You can go to other windows and come back.'}</p>
  <div class="pair">
    {#if r.state === 'recording'}<button onclick={() => r.pause()}>Pause</button>{:else}<button onclick={() => r.resume()}>Continue</button>{/if}
    <button class="main" onclick={() => r.stop()}>Stop and keep</button>
  </div>
  <button onclick={() => r.cancel()}>Throw away</button>
{:else}
  <fieldset><legend>Record</legend>
    {#each [['screen', 'The screen, a window or a tab'], ['camera', 'The webcam'], ['both', 'The screen, with the webcam in a corner']] as const as [what, name]}
      <label><input type="radio" name="what" checked={o.what === what} disabled={what !== 'camera' && !canShare} onchange={() => (r.options.what = what)}> {name}</label>
    {/each}
  </fieldset>
  {#if !canShare}<p class="soft">This browser can't record the screen. Browsers on phones can't, but most on computers can.</p>{/if}
  <label class="check"><input type="checkbox" bind:checked={r.options.microphone}> Microphone</label>
  {#if o.what !== 'camera'}<label class="check"><input type="checkbox" bind:checked={r.options.systemSound}> Sound of what is shared</label>
    <p class="soft">Chrome and Edge can record the sound of a tab, and on some systems of the whole computer. The browser asks what to share.</p>{/if}
  {#if o.what === 'both'}
    <label class="field">Webcam corner<select bind:value={r.options.corner}><option value="bottom-right">Bottom right</option><option value="bottom-left">Bottom left</option><option value="top-right">Top right</option><option value="top-left">Top left</option></select></label>
    <Slider label="Webcam size" normal={20} value={o.size} min={10} max={50} unit="%" onchange={(size) => (r.options.size = size)} />
  {/if}
  <button class="main" onclick={() => r.start()} disabled={r.state !== 'idle'}>{r.state === 'asking' ? 'Waiting for the browser…' : r.state === 'saving' ? 'Opening the recording…' : 'Start recording'}</button>
  <p class="soft">The recording stays on this device, and opens here when you stop.</p>
{/if}
{#if r.error}<p role="alert">{r.error}</p>{/if}

<style>
  fieldset { display: grid; gap: 8px; } video { width: 100%; background: #000; display: block; }
  .length { font-size: 32px; font-weight: 600; font-variant-numeric: tabular-nums; }
  p { margin: 0; }
</style>
