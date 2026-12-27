<script lang="ts">
  import { goTo } from './go-to';
  import type { Tab } from './tabs.svelte';

  /** Common jobs for an empty tab. Each goes to its tool, and then asks for files unless the tool works without any. */
  let { jobs, choose }: { jobs: { name: string; tab: Tab; tool: string; alone?: boolean }[]; choose: () => void } = $props();
</script>

<h3>Or start with what you want to do</h3>
<ul>
  {#each jobs as j}<li><button onclick={() => { goTo(j.tab, j.tool); if (!j.alone) choose(); }}>{j.name}</button></li>{/each}
</ul>

<style>
  h3 { font-size: 14px; font-weight: 400; color: var(--soft); margin: 28px 0 4px; }
  ul { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: 1fr 1fr; column-gap: 24px; }
  li { border-top: 1px solid var(--rule); } button { width: 100%; text-align: left; border: 0; border-radius: 0; background: none; padding: 9px 0; }
  button:hover { color: var(--accent); }
</style>
