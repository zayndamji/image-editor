<script lang="ts">
  import { pictureFile } from '../engine/picture-file';
  import { codes, type Kind } from './codes-state.svelte';
  import { download, editor, type Item } from './store.svelte';

  let { item }: { item: Item | null } = $props();
  codes.load();
  const made = $derived(codes.made), pixels = $derived(codes.pixels), qr = $derived(codes.kind !== 'code128' && codes.kind !== 'ean13');
  const warning = $derived(codes.lib?.colorWarning(codes.dark, codes.light) ?? '');
  const name = $derived(qr ? 'qr-code' : 'barcode');
  let note = $state(''), reading = $state(false), copied = $state(-1);

  async function png(): Promise<Blob> {
    const d = made.drawing!, { w, h, k } = pixels!, c = new OffscreenCanvas(w, h), x = c.getContext('2d')!;
    x.fillStyle = codes.light;
    x.fillRect(0, 0, w, h);
    x.fillStyle = codes.dark;
    for (const [left, top, wide, high] of d.cells) x.fillRect(left * k, top * k, wide * k, high * k);
    x.textAlign = 'center';
    for (const l of d.labels) { x.font = `${l.size * k}px monospace`; x.fillText(l.text, l.x * k, l.y * k); }
    return pictureFile(c, 'That size is too large for this browser.');
  }
  function give(blob: Blob, ext: string) {
    const url = URL.createObjectURL(blob);
    download(url, `${name}.${ext}`);
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }
  async function run(job: () => Promise<void>) {
    note = '';
    try { await job(); } catch (e) { note = (e as Error).message; }
  }
  const savePng = () => run(async () => give(await png(), 'png'));
  const saveSvg = () => give(new Blob([codes.svg], { type: 'image/svg+xml' }), 'svg');
  const asImage = () => run(async () => {
    const [opened] = await editor.open([new File([await png()], `${name}.png`)], true);
    if (opened) { opened.fresh = true; editor.tool = 'compress'; }
  });
  async function read(of: Item) {
    reading = true;
    copied = -1;
    await run(async () => {
      // The reader is only loaded once someone reads a code.
      const { readCodes } = await import('../engine/read-codes').catch(() => { throw new Error('The code reader could not be loaded. Connect to the internet once, then reload.'); });
      codes.read = { id: of.id, found: await readCodes(of.source) };
    });
    reading = false;
  }
  async function copy(text: string, n: number) {
    try { await navigator.clipboard.writeText(text); copied = n; } catch { note = 'The text could not be copied. Select it and copy it instead.'; }
  }
  const found = $derived(item && codes.read?.id === item.id ? codes.read.found : null);
  const names: Record<string, string> = { QRCode: 'QR code', Code128: 'Code 128', EAN13: 'EAN-13', EAN8: 'EAN-8', UPCA: 'UPC-A', UPCE: 'UPC-E', Code39: 'Code 39', DataMatrix: 'Data Matrix' };
  const size = (v: number) => (v >= 64 && v <= 8000 ? Math.round(v) : codes.width);
</script>

<fieldset class="mode"><legend class="unseen">Make or read</legend>
  <button aria-pressed={codes.mode === 'make'} onclick={() => { codes.mode = 'make'; note = ''; }}>Make a code</button>
  <button aria-pressed={codes.mode === 'read'} onclick={() => { codes.mode = 'read'; note = ''; }}>Read a code</button>
</fieldset>

{#if codes.mode === 'read'}
  {#if item}
    <button class="main" onclick={() => read(item)} disabled={reading}>{reading ? 'Looking…' : 'Read codes in this image'}</button>
    {#if found}
      {#each found as f, n}
        <div class="group found">
          <label class="field">{names[f.format] ?? f.format}<textarea readonly rows="4" value={f.text} spellcheck="false"></textarea></label>
          <button onclick={() => copy(f.text, n)}>{copied === n ? 'Copied' : 'Copy'}</button>
        </div>
      {:else}<p role="status">No QR code or barcode was found. Crop close to the code and try again.</p>{/each}
      {#if found.length}<p class="soft">This is only shown as text. Nothing is opened or fetched.</p>{/if}
    {/if}
  {:else}<p>Open a photo of a QR code or barcode to read it.</p>{/if}
{:else}
  <label class="field">Holds
    <select value={codes.kind} onchange={(e) => (codes.kind = e.currentTarget.value as Kind)}>
      <option value="text">Text</option><option value="link">Link</option><option value="wifi">Wi-Fi network</option><option value="contact">Contact</option>
      <option value="code128">Barcode: Code 128</option><option value="ean13">Barcode: EAN-13</option>
    </select>
  </label>
  {#if codes.kind === 'text'}
    <label class="field">Text<textarea rows="4" bind:value={codes.text}></textarea></label>
  {:else if codes.kind === 'link'}
    <label class="field">Address<input type="url" bind:value={codes.link} placeholder="https://example.org" autocomplete="off" spellcheck="false"></label>
  {:else if codes.kind === 'wifi'}
    <label class="field">Network name<input bind:value={codes.wifi.name} autocomplete="off" spellcheck="false"></label>
    <label class="field">Security<select bind:value={codes.wifi.security}><option value="WPA">WPA, WPA2 or WPA3</option><option value="WEP">WEP</option><option value="nopass">None, open network</option></select></label>
    {#if codes.wifi.security !== 'nopass'}<label class="field">Password<input bind:value={codes.wifi.password} autocomplete="off" spellcheck="false"></label>{/if}
    <label class="check"><input type="checkbox" bind:checked={codes.wifi.hidden}> The network is hidden</label>
  {:else if codes.kind === 'contact'}
    <label class="field">Name<input bind:value={codes.contact.name} autocomplete="off"></label>
    <label class="field">Phone<input type="tel" bind:value={codes.contact.phone} autocomplete="off"></label>
    <label class="field">Email<input type="email" bind:value={codes.contact.email} autocomplete="off"></label>
    <label class="field">Organization<input bind:value={codes.contact.organization} autocomplete="off"></label>
    <label class="field">Website<input bind:value={codes.contact.link} autocomplete="off" spellcheck="false"></label>
    <label class="field">Address<input bind:value={codes.contact.address} autocomplete="off"></label>
  {:else if codes.kind === 'code128'}
    <label class="field">Letters and digits<input bind:value={codes.barcode} maxlength="80" autocomplete="off" spellcheck="false"></label>
  {:else}
    <label class="field">12 or 13 digits<input inputmode="numeric" bind:value={codes.number} maxlength="17" autocomplete="off"></label>
  {/if}
  {#if made.note}<p role="alert">{made.note}</p>{/if}
  <div class="group">
    <label class="field">Width in pixels<input type="number" min="64" max="8000" value={codes.width} onchange={(e) => { codes.width = size(e.currentTarget.valueAsNumber); e.currentTarget.value = String(codes.width); }}></label>
    {#if pixels}<p class="soft">PNG will be {pixels.w} × {pixels.h} px, so that every bar is whole pixels.</p>{/if}
    {#if qr}
      <label class="field">Error correction<select bind:value={codes.level}><option value="L">Low: smallest code</option><option value="M">Medium</option><option value="Q">High</option><option value="H">Highest: survives most damage</option></select></label>
    {/if}
    <label class="color">Code color<input type="color" bind:value={codes.dark}></label>
    <label class="color">Background color<input type="color" bind:value={codes.light}></label>
    {#if warning}<p role="status">{warning}</p>{/if}
  </div>
  <div class="apply">
    <button class="main" onclick={savePng} disabled={!made.drawing}>Save PNG</button>
    <button onclick={saveSvg} disabled={!made.drawing}>Save SVG</button>
    <button class="wide" onclick={asImage} disabled={!made.drawing}>Open as image</button>
  </div>
{/if}
{#if note}<p role="alert">{note}</p>{/if}

<style>
  .mode { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
  textarea { resize: vertical; }
  p { margin: 0; }
</style>
