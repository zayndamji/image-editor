<script lang="ts">
  import { hexToRgb } from '../lib/effects';
  import { fileSize, formatName } from '../lib/files';
  import { quantize } from '../lib/quantize';
  import { rateText, timeText } from '../lib/video';
  import type { Item } from './store.svelte';

  let { item }: { item: Item } = $props();
  let colors = $state<{ hex: string; share: number }[]>([]), clear = $state(false), note = $state('');

  const shape = $derived.by(() => {
    const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a), g = gcd(item.w, item.h);
    return item.w / g <= 50 && item.h / g <= 50 ? `${item.w / g}:${item.h / g}` : `${(item.w / item.h).toFixed(2)}:1`;
  });
  $effect(() => {
    const { source } = item;
    let live = true;
    void createImageBitmap(source).then((b) => {
      const k = Math.min(1, 200 / Math.max(b.width, b.height)), c = document.createElement('canvas');
      c.width = Math.max(1, b.width * k); c.height = Math.max(1, b.height * k);
      const ctx = c.getContext('2d')!;
      ctx.drawImage(b, 0, 0, c.width, c.height);
      b.close();
      if (!live) return;
      const { data } = ctx.getImageData(0, 0, c.width, c.height), { palette, indices } = quantize(data, c.width, c.height, 8);
      const counts = new Array(palette.length / 4).fill(0);
      for (const i of indices) counts[i]++;
      clear = data.some((v, i) => i % 4 === 3 && v < 255);
      colors = counts.map((n, i) => ({ n, a: palette[i * 4 + 3], hex: '#' + [0, 1, 2].map((j) => palette[i * 4 + j].toString(16).padStart(2, '0')).join('') }))
        .filter((c) => c.a > 0 && c.n > 0).sort((a, b) => b.n - a.n).map(({ n, hex }) => ({ hex, share: n / indices.length }));
    });
    return () => { live = false; };
  });

  const v = $derived(item.video?.info);
  const codecs: Record<string, string> = { avc: 'H.264', hevc: 'HEVC (H.265)' };
  async function copy(text: string, what: string) {
    try { await navigator.clipboard.writeText(text); note = `${what} copied.`; } catch { note = 'The browser did not allow copying.'; }
  }
  async function copyData() {
    const blob = item.changed ? (await item.make(true))?.data.blob : item.original;
    if (!blob) return;
    const reader = new FileReader();
    reader.onload = () => copy(reader.result as string, 'Base64 data URI');
    reader.readAsDataURL(blob);
  }
</script>

<dl>
  <dt>File</dt><dd class="name">{item.name}</dd>
  <dt>Type</dt><dd>{formatName[item.format]}</dd>
  <dt>File size</dt><dd>{fileSize(item.size)}</dd>
  <dt>Dimensions</dt><dd>{item.w} × {item.h} px</dd>
  {#if v}
    <dt>Length</dt><dd>{timeText(v.duration)}</dd>
    <dt>Frames per second</dt><dd>{Number(v.fps.toFixed(2))}</dd>
    <dt>Data rate</dt><dd>{rateText(v.bitrate)}</dd>
    <dt>Picture</dt><dd>{codecs[v.codec] ?? v.codec.toUpperCase()}{v.hdr ? ', HDR' : ''}</dd>
    <dt>Sound</dt><dd>{v.sound ? v.sound.toUpperCase() : 'None'}</dd>
  {/if}
  <dt>Pixels</dt><dd>{((item.w * item.h) / 1e6).toFixed(2)} million</dd>
  <dt>Shape</dt><dd>{shape}</dd>
  {#if !item.video}<dt>Transparency</dt><dd>{clear ? 'Yes' : 'No'}</dd>{/if}
</dl>
<h3>Main colors{item.video ? ' of the first frame' : ''}</h3>
<ul>
  {#each colors as c}
    <li><button onclick={() => copy(c.hex, c.hex)} title="Copy {c.hex}, rgb({hexToRgb(c.hex).join(', ')})"><i style:background={c.hex}></i>{c.hex}<span>{Math.max(1, Math.round(c.share * 100))}%</span></button></li>
  {/each}
</ul>
{#if !item.video}<button onclick={copyData} disabled={item.working}>Copy finished image as Base64</button>{/if}
<p role="status" class="soft">{note}</p>

<style>
  dl { display: grid; grid-template-columns: auto 1fr; gap: 6px 16px; margin: 0; }
  dt { color: var(--soft); } dd { margin: 0; text-align: right; font-variant-numeric: tabular-nums; } .name { overflow-wrap: anywhere; }
  h3 { font-size: inherit; font-weight: 600; margin: 4px 0 -6px; }
  ul { list-style: none; margin: 0; padding: 0; }
  li button { display: flex; width: 100%; gap: 10px; align-items: center; border-color: transparent; background: none; padding: 4px 0; font-family: ui-monospace, monospace; }
  i { width: 28px; height: 20px; box-shadow: inset 0 0 0 1px #8886; } span { margin-left: auto; color: var(--soft); }
  p { margin: 0; min-height: 1.4em; }
</style>
