<script lang="ts">
  import { isFont } from '../engine/fontfile';
  import { FontFile, type Doc, type TextItem } from '../lib/doc';
  import { fonts, impact } from '../lib/fonts';
  import { beside } from '../lib/places';
  import ColorField from './ColorField.svelte';
  import Slider from './Slider.svelte';
  import TimeSpan from './TimeSpan.svelte';
  import { editor, type Item } from './store.svelte';

  let { item, doc, active = $bindable() }: { item: Item; doc: Doc; active: number } = $props();
  const thing = $derived(item.video ? 'video' : 'image');
  const label = $derived(doc.text.find((t) => t.id === active) ?? doc.text.at(-1));
  const edit = (change: Partial<TextItem>) => { const id = label!.id; editor.edit(`text-${id}-${Object.keys(change)}`, (d) => ({ ...d, text: d.text.map((t) => (t.id === id ? { ...t, ...change } : t)) })); };

  const stickers = ['😀', '😂', '😍', '😎', '🤔', '👍', '👎', '❤️', '⭐', '🔥', '🎉', '✅', '❌', '➡️', '⬅️', '⚠️'];
  function add(kind: 'plain' | 'watermark' | 'caption' | 'bubble' | 'sticker', sticker = '') {
    const id = Date.now(), base: TextItem = { id, text: 'Your text', x: 0.5, y: 0.5, size: 10, color: '#ffffff', opacity: 100, angle: 0, font: fonts[0][0], bold: true, outline: false, repeat: false };
    const next = kind === 'watermark' ? { ...base, text: '© Your name', size: 5, opacity: 35, angle: -30, repeat: true }
      : kind === 'caption' ? { ...base, text: 'TOP TEXT', y: doc.text.some((t) => t.y < 0.3) ? 0.9 : 0.1, font: impact, bold: false, outline: true }
      : kind === 'bubble' ? { ...base, text: 'Hello!', size: 8, color: '#111111', background: '#ffffff', bubble: true, bold: false }
      : kind === 'sticker' ? { ...base, text: sticker, size: 18, bold: false } : base;
    active = id;
    editor.edit(`text-${id}`, (d) => ({ ...d, text: [...d.text, next.repeat ? next : { ...next, ...beside(d.text.filter((t) => !t.repeat), next.x, next.y) }] }));
  }
  let note = $state('');
  async function ownFont(file: File | undefined) {
    if (!file) return;
    note = '';
    const data = await file.arrayBuffer();
    if (data.byteLength > 30e6 || !(await isFont(data))) { note = `${file.name} is not a font this browser can read.`; return; }
    edit({ face: new FontFile(`own-${crypto.randomUUID()}`, file.name, data) });
  }
  const aligns = [['left', 'Left'], ['center', 'Center'], ['right', 'Right']] as const;
</script>

<div class="add"><button onclick={() => add('plain')}>Add text</button><button onclick={() => add('watermark')}>Add watermark</button><button onclick={() => add('caption')}>Add meme caption</button><button onclick={() => add('bubble')}>Add speech bubble</button></div>
<details>
  <summary>Stickers</summary>
  <div class="stickers">{#each stickers as s}<button aria-label="Add {s}" onclick={() => add('sticker', s)}>{s}</button>{/each}</div>
</details>
{#if label}
  <label class="field">Text<textarea rows="2" value={label.text} oninput={(e) => edit({ text: e.currentTarget.value })}></textarea></label>
  <label class="field">Font
    <select value={label.face ? 'own' : label.font} onchange={(e) => edit({ font: e.currentTarget.value, face: null })}>
      {#if label.face}<option value="own">{label.face.name}</option>{/if}
      {#each fonts as [value, name]}<option {value}>{name}</option>{/each}
    </select>
  </label>
  <label class="file">Use a font file of yours<input type="file" accept=".ttf,.otf,.woff,.woff2" onchange={(e) => { void ownFont(e.currentTarget.files?.[0]); e.currentTarget.value = ''; }}></label>
  {#if note}<p role="alert">{note}</p>{/if}
  <Slider label="Size" normal={10} value={label.size} min={1} max={50} step={0.5} unit="%" onchange={(size) => edit({ size })} />
  <ColorField label="Color" value={label.color} onchange={(color) => edit({ color })} />
  <div class="row">
    <label class="check"><input type="checkbox" checked={label.bold} onchange={(e) => edit({ bold: e.currentTarget.checked })}> Bold</label>
    <label class="check"><input type="checkbox" checked={label.italic ?? false} onchange={(e) => edit({ italic: e.currentTarget.checked })}> Italic</label>
  </div>
  <fieldset><legend>Lines</legend>
    {#each aligns as [value, name]}<button aria-pressed={(label.align ?? 'center') === value} onclick={() => edit({ align: value })}>{name}</button>{/each}
  </fieldset>
  <Slider label="Opacity" normal={100} value={label.opacity} min={5} max={100} unit="%" onchange={(opacity) => edit({ opacity })} />
  <Slider label="Angle" normal={0} value={label.angle} min={-180} max={180} unit="°" onchange={(angle) => edit({ angle })} />
  <label class="check"><input type="checkbox" checked={label.outline} onchange={(e) => edit({ outline: e.currentTarget.checked })}> Outline</label>
  {#if label.outline}
    <ColorField label="Outline color" value={label.outlineColor ?? '#000000'} onchange={(outlineColor) => edit({ outlineColor })} />
  {/if}
  <label class="check"><input type="checkbox" checked={label.repeat} onchange={(e) => edit({ repeat: e.currentTarget.checked })}> Repeat across the {thing}</label>
  <details>
    <summary>Box, shadow, spacing and curve</summary>
    <label class="check"><input type="checkbox" checked={!!label.background} onchange={(e) => edit({ background: e.currentTarget.checked ? '#000000' : null, bubble: false })}> Box behind the text</label>
    {#if label.background}<label class="check"><input type="checkbox" checked={label.bubble ?? false} onchange={(e) => edit({ bubble: e.currentTarget.checked })}> Speech bubble tail</label>{/if}
    {#if label.background}<ColorField label="Box color" value={label.background} onchange={(background) => edit({ background })} />{/if}
    <label class="check"><input type="checkbox" checked={label.shadow ?? false} onchange={(e) => edit({ shadow: e.currentTarget.checked })}> Shadow</label>
    <Slider label="Letter spacing" normal={0} value={label.spacing ?? 0} min={-10} max={100} unit="%" onchange={(spacing) => edit({ spacing })} />
    <Slider label="Line spacing" normal={120} value={label.lineHeight ?? 120} min={80} max={250} unit="%" onchange={(lineHeight) => edit({ lineHeight })} />
    <Slider label="Curve" normal={0} value={label.curve ?? 0} min={-100} max={100} onchange={(curve) => edit({ curve })} />
  </details>
  {#if !label.repeat}<p class="soft">Drag the text on the {thing} to move it.</p>{/if}
  {#if item.video}<TimeSpan {item} value={label} name="This text" onchange={edit} />{/if}
  <button onclick={() => { const { id } = label!; editor.edit('text-remove', (d) => ({ ...d, text: d.text.filter((t) => t.id !== id) })); }}>Remove this text</button>
{/if}

<style>
  .add { display: grid; gap: 6px; }
  .row { display: flex; gap: 16px; }
  .stickers { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; } .stickers button { font-size: 22px; padding: 4px; }
  fieldset { display: flex; flex-wrap: wrap; gap: 6px; }
  details { display: grid; gap: 14px; } details > :global(*) { margin-top: 14px; } details > summary { margin-top: 0; cursor: pointer; }
  p { margin: 0; }
</style>
