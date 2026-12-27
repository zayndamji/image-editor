<script lang="ts">
  import { readDetails, takesDetails, writes, type Choice, type Details } from '../lib/exif';
  import { formatName } from '../lib/files';
  import { editor, outputOf, type Item } from './store.svelte';

  let { item }: { item: Item } = $props();
  let found = $state.raw<Details | null>(null), note = $state('');
  const choice = $derived(editor.view(item).meta), to = $derived(outputOf(item, item.output ?? { ...editor.settings, format: 'same' }));

  $effect(() => {
    const { original } = item;
    let live = true;
    found = null;
    if (item.blank) return;
    original.arrayBuffer().then((b) => { if (live) found = readDetails(new Uint8Array(b)); }, () => { if (live) note = 'The file could not be read.'; });
    return () => { live = false; };
  });

  const set = (c: Partial<Choice>) => editor.edit(`meta-${Object.keys(c)}`, (d) => ({ ...d, meta: { ...d.meta, ...c } }));
  const lines = $derived(found ? ([['Camera', found.camera], ['Lens', found.lens], ['Settings', found.settings], ['Taken', found.date], ['Author', found.author], ['Copyright', found.copyright],
    ['Made with', found.software], ['Description', found.description],
    ['Location', found.location && `${found.location.lat.toFixed(5)}, ${found.location.lon.toFixed(5)}${found.location.alt === undefined ? '' : `, ${Math.round(found.location.alt)} m up`}`],
    ['Print size', found.dpi && `${found.dpi} DPI`]] as const).filter((l) => l[1]) : []);
  const words = (e: Event & { currentTarget: HTMLInputElement }) => e.currentTarget.value.trim() || undefined;
  function dpi(e: Event & { currentTarget: HTMLInputElement }) {
    const v = Math.round(e.currentTarget.valueAsNumber);
    set({ dpi: v >= 1 && v <= 30000 ? v : undefined });
    if (e.currentTarget.value && !(v >= 1 && v <= 30000)) e.currentTarget.value = String(choice.dpi ?? '');
  }
</script>

{#if found || item.blank}
  {#if found}
    <h3>In this file</h3>
    {#if lines.length || found.other.length}
      <dl>{#each lines as [name, value]}<dt>{name}</dt><dd>{value}</dd>{/each}</dl>
      {#if found.other.length}<p class="soft">Also {found.other.join(', ')}. These are always removed.</p>{/if}
    {:else}<p class="soft">No camera details, date, author or location.</p>{/if}
  {/if}

  <h3>Keep in the saved file</h3>
  <p class="soft">Everything is removed unless you tick it.</p>
  <label class="check"><input type="checkbox" checked={choice.camera} onchange={(e) => set({ camera: e.currentTarget.checked })}> Camera, lens and settings</label>
  <label class="check"><input type="checkbox" checked={choice.date} onchange={(e) => set({ date: e.currentTarget.checked })}> Date and time</label>
  <label class="check"><input type="checkbox" checked={choice.author} onchange={(e) => set({ author: e.currentTarget.checked })}> Author and copyright</label>
  <label class="check"><input type="checkbox" checked={choice.location} onchange={(e) => set({ location: e.currentTarget.checked })}> Location</label>
  {#if choice.location}<p>Anyone who gets the file can see where the photo was taken.</p>{/if}

  <h3>Write</h3>
  <label class="field">Date and time taken<input type="datetime-local" step="1" value={choice.newDate?.replace(' ', 'T') ?? ''} onchange={(e) => { const v = e.currentTarget.value.replace('T', ' '); set({ newDate: v ? (v.length === 16 ? `${v}:00` : v) : undefined }); }}></label>
  <label class="field">Author<input type="text" maxlength="200" placeholder={found?.author ?? ''} value={choice.newAuthor ?? ''} onchange={(e) => set({ newAuthor: words(e) })}></label>
  <label class="field">Copyright<input type="text" maxlength="200" placeholder={found?.copyright ?? ''} value={choice.newCopyright ?? ''} onchange={(e) => set({ newCopyright: words(e) })}></label>
  <label class="field">DPI, for printing<input type="number" min="1" max="30000" placeholder={String(found?.dpi ?? '')} value={choice.dpi ?? ''} onchange={dpi}></label>
  <p class="soft">The pixels stay the same. DPI only tells a printer how large to print them{choice.dpi && !item.blank ? `: ${(item.w / choice.dpi * 2.54).toFixed(1)} × ${(item.h / choice.dpi * 2.54).toFixed(1)} cm` : ''}.</p>
  {#if writes(choice) && !takesDetails(to)}<p>{formatName[to]} can't hold these here. Choose JPG, PNG, WebP or TIFF under Compress and convert.</p>{/if}
{/if}
{#if note}<p role="alert">{note}</p>{/if}

<style>
  p { margin: 0; } h3 { font-size: inherit; font-weight: 600; margin: 4px 0 -6px; }
  dl { display: grid; grid-template-columns: auto 1fr; gap: 6px 16px; margin: 0; }
  dt { color: var(--soft); } dd { margin: 0; text-align: right; overflow-wrap: anywhere; font-variant-numeric: tabular-nums; }
</style>
