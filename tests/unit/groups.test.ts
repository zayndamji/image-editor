import { expect, test } from 'vitest';
import { pdfTools, soundTools, textTools, zipTools } from '../../src/ui/catalog';
import { groups } from '../../src/ui/groups';
import { toolsFor } from '../../src/ui/tools';

const lists = { photo: toolsFor('photo'), video: toolsFor('video'), audio: soundTools, text: textTools, pdf: pdfTools, zip: zipTools };

test.each(Object.entries(lists))('every %s tool is in exactly one group', (tab, tools) => {
  const placed = groups[tab as keyof typeof lists].flatMap((g) => g.tools);
  expect([...placed].sort()).toEqual(tools.map((t) => t.id).sort());
});
test('groups are small enough to see at once', () => {
  for (const g of Object.values(groups).flat()) expect(g.tools.length, g.name).toBeLessThanOrEqual(8);
});
test('names under the icons are short', () => {
  for (const t of Object.values(lists).flat()) expect((t.short ?? t.name).length, t.name).toBeLessThanOrEqual(12);
});
