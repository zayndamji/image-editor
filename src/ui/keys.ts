/** Fields where letters, arrows and Delete belong to the text. */
const fields = 'textarea, select, input:not([type=range]):not([type=checkbox]):not([type=radio]), [contenteditable]';
/** Whether a key press is meant for something else: a field being typed in, or an open dialog. */
export const elsewhere = (e: KeyboardEvent) => (e.target as Element).matches(fields) || !!document.querySelector('dialog[open]');
/** Whether the arrows already do something where the focus is, such as moving a slider. */
export const usesArrows = (e: KeyboardEvent) => e.defaultPrevented || (e.target as Element).matches('input, select, textarea, [role=slider]');
export const arrows: Record<string, [number, number] | undefined> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
