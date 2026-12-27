import type { Adjust, Effects } from './doc';

/** Filters made of the ordinary color controls, so photos and videos get them the same way. */
export const presets: { id: string; name: string; adjust: Partial<Adjust> }[] = [
  { id: 'vivid', name: 'Vivid', adjust: { contrast: 12, saturation: 15, vibrance: 40 } },
  { id: 'bright', name: 'Bright', adjust: { exposure: 18, shadows: 30, highlights: -10 } },
  { id: 'warm', name: 'Warm', adjust: { warmth: 45, vibrance: 15 } },
  { id: 'cool', name: 'Cool', adjust: { warmth: -45, tint: -6, contrast: 5 } },
  { id: 'soft', name: 'Soft', adjust: { contrast: -25, highlights: -20, shadows: 35, saturation: -8 } },
  { id: 'faded', name: 'Faded', adjust: { blacks: 55, contrast: -12, saturation: -30, warmth: 15 } },
  { id: 'vintage', name: 'Vintage', adjust: { warmth: 45, tint: 10, saturation: -25, blacks: 35, whites: -20 } },
  { id: 'dramatic', name: 'Dramatic', adjust: { contrast: 40, highlights: -35, shadows: 25, saturation: -12, blacks: -20 } },
  { id: 'mono', name: 'Mono', adjust: { saturation: -100, contrast: 15 } },
  { id: 'noir', name: 'Noir', adjust: { saturation: -100, contrast: 55, exposure: -12, blacks: -25 } },
];

const none: Adjust = { brightness: 0, contrast: 0, saturation: 0, warmth: 0, hue: 0, highlights: 0, shadows: 0, exposure: 0, vibrance: 0, tint: 0, whites: 0, blacks: 0 };

/** The color settings of the chosen filter at its strength, or null without one. */
export function presetAdjust({ preset, strength }: Pick<Effects, 'preset' | 'strength'>): Adjust | null {
  const found = presets.find((p) => p.id === preset);
  if (!found || !strength) return null;
  return { ...none, ...Object.fromEntries(Object.entries(found.adjust).map(([k, v]) => [k, (v * strength) / 100])) };
}
