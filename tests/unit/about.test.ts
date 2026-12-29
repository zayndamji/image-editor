import { expect, test } from 'vitest';
import { about } from '../../src/ui/about';
import { groups, usual } from '../../src/ui/groups';

for (const [tab, list] of Object.entries(groups)) test(`every ${tab} tool is explained, and few are always in sight`, () => {
  const all = list.flatMap((g) => g.tools), mine = usual[tab as keyof typeof usual];
  for (const id of all) expect(about[tab as keyof typeof about][id]?.length, id).toBeGreaterThan(15);
  for (const id of all) expect(about[tab as keyof typeof about][id].length, id).toBeLessThanOrEqual(80);
  expect(mine.length).toBeLessThanOrEqual(8);
  for (const id of mine) expect(all).toContain(id);
});
