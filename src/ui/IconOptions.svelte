<script lang="ts">
  import { icons } from '../engine/pool';
  import { faviconFiles, faviconSizes, icoSizes } from '../lib/icon';
  import ColorField from './ColorField.svelte';
  import { editor, type Item } from './store.svelte';

  let { item }: { item: Item } = $props();
  const chosen = $derived(editor.settings.icoSizes?.length ? editor.settings.icoSizes : [16, 32, 48, 256]);
  const toggle = (size: number, on: boolean) => {
    const next = icoSizes.filter((s) => (s === size ? on : chosen.includes(s)));
    if (next.length) editor.set({ icoSizes: next });
  };
  let background = $state('#ffffff'), busy = $state(false), note = $state('');
  async function set() {
    busy = true;
    note = '';
    try {
      // Phones show the large touch icon on its own tile, so it can't be clear.
      const pngs = await icons(item, item.doc, faviconSizes.map((size) => ({ size, background: size === 180 ? background : undefined })));
      editor.saveZip(faviconFiles(new Map(faviconSizes.map((size, i) => [size, pngs[i]]))), 'favicons.zip');
    } catch (e) { note = (e as Error).message; } finally { busy = false; }
  }
</script>

<fieldset><legend>Sizes in the icon file</legend>
  {#each icoSizes as size}<label class="check"><input type="checkbox" checked={chosen.includes(size)} onchange={(e) => { toggle(size, e.currentTarget.checked); e.currentTarget.checked = chosen.includes(size); }}> {size}</label>{/each}
</fieldset>
<p class="soft">Crop to a square first for the best fit.</p>
<details>
  <summary>Full favicon set for a website</summary>
  <div class="more">
    <p class="soft">A zip with favicon.ico, PNG icons up to 512 pixels, the lines for the page's head and a web manifest. It uses the image as it is applied.</p>
    <ColorField label="Phone icon background" value={background} onchange={(v) => (background = v)} />
    <button onclick={set} disabled={busy || item.blank}>{busy ? 'Making icons…' : 'Save favicon set'}</button>
    {#if note}<p role="alert">{note}</p>{/if}
  </div>
</details>

<style>
  fieldset { display: flex; flex-wrap: wrap; gap: 6px 14px; }
  summary { cursor: pointer; } .more { display: grid; gap: 12px; margin-top: 10px; }
  p { margin: 0; }
</style>
