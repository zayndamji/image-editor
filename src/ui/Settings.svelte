<script lang="ts">
  import { defaultSoundSettings } from '../lib/sound';
  import { remember, type Theme } from './remember.svelte';
  import { sounds } from './sounds.svelte';
  import { editor } from './store.svelte';

  /** `keys` opens it at the list of keyboard shortcuts. */
  let { open = $bindable(), mac }: { open: 'settings' | 'keys' | null; mac: boolean } = $props();
  let box: HTMLDialogElement, note = $state('');
  $effect(() => { if (!open || box.open) return; note = ''; box.showModal(); if (open === 'keys') box.querySelector('#keys')!.scrollIntoView(); });
  const cmd = $derived(mac ? '⌘' : 'Ctrl');
  const keys = $derived<[string, [string, string][]][]>([
    ['Everywhere', [[`${cmd} O`, 'Open files'], [`${cmd} S`, 'Save'], [`${cmd} Z`, 'Undo'], [mac ? '⌘ Shift Z' : 'Ctrl Y', 'Redo'], ['/', 'Find a tool'], ['?', 'This list']]],
    ['On the picture', [['Delete', 'Remove what is selected'], ['Esc', 'Deselect'], ['← → ↑ ↓', 'Nudge it, further with Shift'], [`${cmd} D`, 'Duplicate it'], [mac ? 'Option drag' : 'Alt drag', 'Drag out a copy'], ['Enter', 'Type in a text, or add a drawing or covered area'], ['Shift', 'Turn in steps of 15°']]],
    ['Zoom', [[`${cmd} + −`, 'Zoom in and out'], [`${cmd} 0`, 'Fit the picture'], [`${cmd} 1`, 'Actual size'], ['Space drag', 'Move the view']]],
    ['Crop', [['Enter', 'Apply, or double-click'], ['Esc', 'Cancel'], ['Shift', 'Keep the shape while dragging']]],
    ['Photos', [[`${cmd} V`, 'Open a copied picture'], [`${cmd} C`, 'Copy the picture'], ['B', 'Hold to see the original'], ['← → ↑ ↓', 'Move the brush, or the corner that is in focus'], ['Space, S', 'Paint, or take the source, with the brush']]],
    ['Video and sound', [['Space', 'Play or pause'], ['← →', 'One frame or step back or forward'], ['J, K, L', 'A second back, pause and play, for videos'], [`S or ${cmd} K`, 'Split, in Cut and split'], ['Delete', 'Leave out the part clicked on the timeline'], ['Shift ← →', 'One second back or forward'], ['Home, End', 'To the start or end'], ['I, O', 'Start and end of a trim, for videos']]],
  ]);
  function reset() {
    editor.resetSettings();
    sounds.setOutput(defaultSoundSettings);
    note = 'The formats and qualities are back to how they came.';
  }
</script>

<dialog bind:this={box} aria-labelledby="settings-name" onclose={() => (open = null)} onclick={(e) => { if (e.target === box) box.close(); }}>
  {#if open}
  <div>
    <header><h2 id="settings-name">Settings</h2><button onclick={() => box.close()}>Close</button></header>
    <fieldset><legend>Colors of the screen</legend>
      {#each [['system', 'As the device'], ['light', 'Light'], ['dark', 'Dark']] as const as [theme, name]}<label><input type="radio" name="theme" checked={remember.theme === theme} onchange={() => remember.setTheme(theme as Theme)}> {name}</label>{/each}
    </fieldset>
    <section>
      <h3>On this device</h3>
      <label class="check"><input type="checkbox" checked={remember.on} onchange={(e) => remember.allow(e.currentTarget.checked)}> Remember my formats, qualities and colors</label>
      <p class="soft">Files are never kept, and nothing leaves this device. Drafts of texts have their own switch in the Text tab.</p>
      <p><button onclick={reset}>Reset formats and qualities</button></p>
      {#if note}<p role="status">{note}</p>{/if}
    </section>
    <section id="keys">
      <h3>Keyboard</h3>
      {#each keys as [where, list]}
        <h4>{where}</h4>
        <dl>{#each list as [key, does]}<dt>{key}</dt><dd>{does}</dd>{/each}</dl>
      {/each}
      <p class="soft">In the list of tools, use the up and down arrows.</p>
    </section>
  </div>
  {/if}
</dialog>

<style>
  dialog { width: min(560px, calc(100vw - 24px)); max-height: min(720px, calc(100dvh - 24px)); padding: 0; border: 1px solid var(--line); background: var(--panel); color: inherit; }
  dialog::backdrop { background: #0007; } dialog > div { padding: 0 24px 24px; display: grid; gap: 22px; }
  header { display: flex; justify-content: space-between; align-items: center; position: sticky; top: 0; background: var(--panel); padding: 16px 0 12px; border-bottom: 1px solid var(--line); }
  h2 { font-size: 20px; margin: 0; } h3, legend { font-size: 15px; font-weight: 600; margin: 0 0 8px; } h4 { font-size: 13px; font-weight: 400; color: var(--soft); margin: 14px 0 4px; }
  fieldset label { margin-right: 18px; } p { margin: 8px 0 0; }
  dl { display: grid; grid-template-columns: 110px 1fr; margin: 0; } dt, dd { margin: 0; padding: 7px 0; border-top: 1px solid var(--line); } dt { font-weight: 600; }
</style>
