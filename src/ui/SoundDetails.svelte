<script lang="ts">
  import { fileSize, formatName } from '../lib/files';
  import { rateText, timeText } from '../lib/video';
  import type { Sound } from './sounds.svelte';

  /** What the file is, and the title, artist, album and cover that are saved with it. */
  let { sound }: { sound: Sound } = $props();
  const tags = $derived(sound.tags), cover = $derived(tags.images?.find((i) => i.kind === 'coverFront') ?? tags.images?.[0]);
  let problem = $state('');
  const fields = [['title', 'Title'], ['artist', 'Artist'], ['album', 'Album']] as const;
  async function choose(file: File | undefined) {
    if (!file) return;
    problem = '';
    try {
      const image = await createImageBitmap(file), scale = Math.min(1, 1400 / Math.max(image.width, image.height));
      let data: Blob = file, mimeType = file.type;
      // Players read JPG and PNG covers. Others, and very large ones, are made into a smaller JPG.
      if (scale < 1 || (mimeType !== 'image/jpeg' && mimeType !== 'image/png')) {
        const canvas = new OffscreenCanvas(Math.round(image.width * scale), Math.round(image.height * scale));
        canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
        data = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.9 });
        mimeType = 'image/jpeg';
      }
      image.close();
      sound.setTags({ images: [{ data: new Uint8Array(await data.arrayBuffer()), mimeType, kind: 'coverFront' }] });
    } catch { problem = 'That file is not a picture this browser can read.'; }
  }
  /** Drawn on a canvas, so no link to the picture is left behind. */
  const show = (data: Uint8Array) => (canvas: HTMLCanvasElement) => {
    void createImageBitmap(new Blob([data as Uint8Array<ArrayBuffer>])).then((image) => {
      canvas.width = image.width;
      canvas.height = image.height;
      canvas.getContext('2d')!.drawImage(image, 0, 0);
      image.close();
    }).catch(() => {});
  };
</script>

{#each fields as [key, name]}
  <label class="field">{name}<input type="text" value={tags[key] ?? ''} onchange={(e) => { const v = e.currentTarget.value.trim(); if (v !== (tags[key] ?? '')) sound.setTags({ [key]: v || undefined }); }}></label>
{/each}
{#if cover}
  <div role="img" aria-label="Cover"><canvas {@attach show(cover.data)}></canvas></div>
{/if}
<div class="pair">
  <label class="file">{cover ? 'Change cover' : 'Add cover'}<input type="file" accept="image/*" aria-label="Choose a cover" onchange={(e) => { void choose(e.currentTarget.files?.[0]); e.currentTarget.value = ''; }}></label>
  <button onclick={() => sound.setTags({ images: [] })} disabled={!cover}>Remove cover</button>
</div>
{#if problem}<p role="alert">{problem}</p>{/if}
{#if !sound.blank}<dl>
  <dt>File</dt><dd>{sound.name}</dd>
  <dt>Type</dt><dd>{formatName[sound.format]}</dd>
  <dt>File size</dt><dd>{fileSize(sound.size)}</dd>
  <dt>Length</dt><dd>{timeText(sound.info.seconds)}</dd>
  <dt>Data rate</dt><dd>{rateText(sound.info.bitrate)}</dd>
  <dt>Sample rate</dt><dd>{sound.info.rate / 1000} kHz</dd>
  <dt>Channels</dt><dd>{sound.info.channels === 1 ? 'Mono' : 'Stereo'}</dd>
</dl>{/if}

<style>
  input[type='text'] { border: 1px solid var(--edge); border-radius: 4px; background: var(--field); padding: 6px 10px; min-width: 0; width: 100%; }
  canvas { max-width: 100%; max-height: 160px; justify-self: start; }
  dl { display: grid; grid-template-columns: auto 1fr; gap: 6px 16px; margin: 0; border-top: 1px solid var(--line); padding-top: 14px; }
  dt { color: var(--soft); } dd { margin: 0; text-align: right; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
</style>
