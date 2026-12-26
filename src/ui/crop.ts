import { fitRatio, limitCrop, orientedSize, type Rect } from '../lib/geometry';
import { editor, type Item } from './store.svelte';

/** Crops this image. Other images, when included, get the same ratio or the same share of their area. */
export function cropAll(item: Item, crop: Rect | null, ratio: number | null) {
  const own = orientedSize(item.w, item.h, editor.view(item).shape.turns);
  editor.edit('crop', (d, other) => {
    if (other === item || !crop) return { ...d, shape: { ...d.shape, crop } };
    const { w, h } = orientedSize(other.w, other.h, d.shape.turns), { angle } = d.shape;
    const next = ratio ? fitRatio(ratio, w, h, angle)
      : limitCrop({ x: w / 2, y: h / 2, w: 0, h: 0 }, { x: (crop.x / own.w) * w, y: (crop.y / own.h) * h, w: (crop.w / own.w) * w, h: (crop.h / own.h) * h }, w, h, angle, false);
    return { ...d, shape: { ...d.shape, crop: next } };
  });
}
