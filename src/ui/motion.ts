// Short movements that show where something came from or went. Nothing moves for people who asked their device for less.

export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const ease = 'cubic-bezier(0.2, 0, 0, 1)';

/** Brings in what replaced something else, from a few pixels away. */
export function arrive(node: Element | null | undefined, x = 0, y = 4) {
  if (node && !calm()) node.animate([{ opacity: 0, translate: `${x}px ${y}px` }, { opacity: 1, translate: '0 0' }], { duration: 130, easing: ease });
}

/**
 * Lets the mark of the chosen button glide over from the one chosen before. The mark is the button's `::before`.
 * Call it once for each set of buttons, and the result whenever the choice changes.
 */
export function glide(chosen: string) {
  let last: { x: number; y: number; w: number; h: number } | null = null;
  return (box: HTMLElement) => {
    const now = box.querySelector<HTMLElement>(chosen);
    if (!now) { last = null; return; }
    const next = { x: now.offsetLeft, y: now.offsetTop, w: now.offsetWidth, h: now.offsetHeight }, from = last;
    last = next;
    if (!from || calm() || !next.w || (from.x === next.x && from.y === next.y)) return;
    // Only along one line. After a change of layout the old place means nothing.
    if (from.x !== next.x && from.y !== next.y) return;
    now.animate([{ transform: `translate(${from.x - next.x}px, ${from.y - next.y}px) scale(${from.w / next.w}, ${from.h / next.h})` }, { transform: 'none' }], { duration: 160, easing: ease, pseudoElement: '::before' });
  };
}
