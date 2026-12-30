export const tabNames = { photo: 'Photos', video: 'Video', audio: 'Audio', text: 'Text', pdf: 'PDF', zip: 'ZIP' };
export type Tab = keyof typeof tabNames;

/** Which kind of media is on screen. Each tab keeps its own files, tools and undo steps. */
class Tabs {
  now = $state<Tab>('photo');
  /** Something the person should know, such as a file that could not be opened. */
  message = $state('');
  /** How many times files were chosen that are not open yet. */
  opening = $state(0);
  /** The list of all tools, while open. */
  list = $state(false);
  /** The command bar, while open. */
  commands = $state(false);
  /** Whether a tool was chosen while nothing is open, so that its options show in place of only the start. */
  picked = $state<Record<Tab, boolean>>({ photo: false, video: false, audio: false, text: false, pdf: false, zip: false });
  /** The settings, or the list of keys in them, while open. */
  panel = $state<'settings' | 'keys' | null>(null);
}
export const tabs = new Tabs();
