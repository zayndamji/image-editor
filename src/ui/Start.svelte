<script lang="ts">
  import type { Snippet } from 'svelte';
  import { examples, openExample, type Example } from './examples';
  import { goTo } from './go-to';
  import { groups } from './groups';
  import { tabIcons, toolIcons } from './icons';
  import { tabs } from './tabs.svelte';

  /** What a tab shows while nothing is open: where to put files, files to try, and common jobs. */
  interface Props {
    title: string; lead: string; kinds: string; choose: () => void; /** The buttons, the main one first. */ children: Snippet;
    /** Each goes to its tool, and then asks for files. */
    jobs: { name: string; tool: string; /** Sets the tool up for the job. */ plan?: () => void }[];
  }
  let { title, lead, kinds, choose, children, jobs }: Props = $props();
  const count = $derived(groups[tabs.now].reduce((n, g) => n + g.tools.length, 0));
  const mine = $derived(examples.filter((e) => e.tab === tabs.now)), Kind = $derived(tabIcons[tabs.now]);
  let busy = $state('');
  async function open(e: Example) {
    busy = e.file;
    try { await openExample(e); } catch { tabs.message = 'The example could not be loaded. Connect to the internet once, then try again.'; } finally { busy = ''; }
  }
</script>

<div class="start">
  <section class="drop">
    <h2>{title}</h2>
    <p>{lead}</p>
    <p class="buttons">{@render children()}</p>
    <p class="soft">{kinds} Everything happens in this browser. Your files are never uploaded.</p>
  </section>
  {#if mine.length}
    <h3>Or try an example</h3>
    <ul class="examples">
      {#each mine as e (e.file)}
        <li><button disabled={!!busy} onclick={() => open(e)}>
          {#if e.thumb}<picture>{#if e.moving}<source media="(prefers-reduced-motion: no-preference)" srcset="./examples/{e.moving}">{/if}<img src="./examples/{e.thumb}" alt="" width="240" height="160"></picture>{:else}<i><Kind size={28} strokeWidth={1.5} /></i>{/if}
          <span><b>{e.name}</b><small>{busy === e.file ? 'Opening…' : e.note}</small></span>
        </button></li>
      {/each}
    </ul>
  {/if}
  <h3>Or start with what you want to do</h3>
  <ul class="jobs">
    {#each jobs as j (j.name)}{const Icon = $derived(toolIcons[tabs.now][j.tool])}<li><button onclick={() => { goTo(tabs.now, j.tool); j.plan?.(); choose(); }}><Icon size={18} strokeWidth={1.75} />{j.name}</button></li>{/each}
  </ul>
  {#if !tabs.picked[tabs.now]}<p class="all"><button aria-expanded={tabs.list} onclick={() => (tabs.list = !tabs.list)}>{tabs.list ? 'Hide the list of tools' : `See all ${count} tools`}</button></p>{/if}
</div>

<style>
  .start { overflow: auto; flex: 1; min-height: 0; padding: 32px max(32px, calc(50% - 340px)); }
  .drop { border: 1.5px dashed var(--edge); border-radius: 8px; padding: 32px; background: var(--panel); }
  h2 { font-size: 26px; font-weight: 600; margin: 0 0 6px; letter-spacing: -0.01em; } p { margin: 0; } .buttons { display: flex; flex-wrap: wrap; gap: 8px; margin: 18px 0; } .buttons :global(button) { padding: 9px 18px; }
  .all { margin-top: 24px; } h3 { font-size: 14px; font-weight: 600; margin: 28px 0 8px; } ul { list-style: none; margin: 0; padding: 0; }
  .examples { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 16px; }
  .examples button { width: 100%; padding: 0; border: 0; background: none; text-align: left; display: grid; gap: 6px; } .examples img, .examples i { width: 100%; height: auto; aspect-ratio: 3 / 2; object-fit: cover; border-radius: 6px; display: block; }
  .examples picture { display: contents; }
  .examples i { display: grid; place-items: center; background: var(--panel); border: 1px solid var(--line); color: var(--soft); } .examples button:hover :is(img, i) { outline: 2px solid var(--accent); outline-offset: 1px; }
  .examples b { font-weight: 500; display: block; } small { color: var(--soft); }
  .jobs { display: grid; grid-template-columns: 1fr 1fr; column-gap: 24px; } .jobs li { border-top: 1px solid var(--rule); } .jobs button { display: flex; align-items: center; gap: 10px; width: 100%; text-align: left; border: 0; border-radius: 0; background: none; padding: 10px 0; } .jobs button:hover { color: var(--accent); }
  @media (max-width: 800px) { .start { padding: 16px; } .drop { padding: 18px; } h2 { font-size: 21px; } .examples { gap: 10px; } .examples small { display: none; } .jobs { grid-template-columns: 1fr; } }
</style>
