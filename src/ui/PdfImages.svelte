<script lang="ts">
  import { pdfs } from './pdfs.svelte';

  let dragged = $state('');
  function drop(e: DragEvent, at: number) {
    if (!dragged) return;
    e.preventDefault();
    pdfs.moveImage(dragged, at);
    dragged = '';
  }
</script>

<ol aria-label="Pictures, in page order">
  {#each pdfs.images as image, i (image.id)}
    <li draggable="true" class={{ dragged: dragged === image.id }}
      ondragstart={(e) => { dragged = image.id; e.dataTransfer?.setData('text/plain', image.name); }} ondragend={() => (dragged = '')}
      ondragover={(e) => { if (dragged) e.preventDefault(); }} ondrop={(e) => drop(e, i)}>
      <span class="sheet"><img src={image.url} alt="" draggable="false"></span>
      <span class="name">{i + 1}. {image.name}</span>
      <span class="moves">
        <button onclick={() => pdfs.moveImage(image.id, i - 1)} disabled={i === 0} aria-label="Move {image.name} earlier">←</button>
        <button onclick={() => pdfs.moveImage(image.id, i + 1)} disabled={i === pdfs.images.length - 1} aria-label="Move {image.name} later">→</button>
        <button onclick={() => pdfs.removeImage(image.id)} aria-label="Remove {image.name}">Remove</button>
      </span>
    </li>
  {/each}
</ol>

<style>
  ol { flex: 1; min-height: 0; overflow: auto; margin: 0; padding: 20px; list-style: none; display: grid; grid-template-columns: repeat(auto-fill, minmax(148px, 1fr)); gap: 24px 16px; align-content: start; }
  li { display: grid; gap: 6px; justify-items: center; min-width: 0; cursor: grab; }
  .dragged { opacity: 0.45; }
  .sheet { display: grid; place-items: center; height: 150px; width: 100%; }
  img { max-width: 100%; max-height: 150px; background: var(--checks); outline: 1px solid var(--line); }
  .name { max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .moves { display: flex; gap: 4px; } .moves button { padding: 3px 9px; }
</style>
