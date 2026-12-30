import { pdfs, type PdfTool } from './pdfs.svelte';
import { player } from './player.svelte';
import { recorder } from './recorder.svelte';
import { soundPlayer, sounds, type SoundTool } from './sounds.svelte';
import { editor } from './store.svelte';
import { tabs, type Tab } from './tabs.svelte';
import { texts, type TextTool } from './texts.svelte';
import type { ToolId } from './tools';
import { zips, type ZipTool } from './zips.svelte';

/** Goes to a tab, and to one of its tools if given. What was playing or being recorded stops. */
export function goTo(tab: Tab, tool?: string) {
  if (tab !== 'audio') recorder.stop();
  soundPlayer.pause();
  player.pause();
  // Choosing the tab that is already open goes back to its start.
  if (tool) tabs.picked[tab] = true; else if (tabs.now === tab) tabs.picked[tab] = false;
  tabs.list = false;
  tabs.now = tab;
  if (!tool) return;
  if (tab === 'audio') sounds.tool = tool as SoundTool;
  else if (tab === 'text') texts.tool = tool as TextTool;
  else if (tab === 'pdf') pdfs.tool = tool as PdfTool;
  else if (tab === 'zip') zips.tool = tool as ZipTool;
  else editor.tool = tool as ToolId;
}
