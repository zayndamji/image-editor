import { groups } from '../../src/ui/groups';
import { toolsFor } from '../../src/ui/tools';
import { expect, test, tool } from './helpers';

/** What would only be true of a real file: a size or a time taken from the stand-in. */
const madeUp = /1600|1200 ×|× 1200|× 900|\d becomes|becomes \d|0:10|is about \d|will be kept|original is|It is now at|This file would be/;
/** Buttons that act on a file there and then. */
const acts = /^(Save frames|Save \d+|Save this frame|Save contact sheet|Save recipe|Open as an image|Join |Split|Make a video|Leave out silent|Try 3 seconds|Open the sound|Measure the shaking|Add a subtitle|Freeze at|Fix automatically|Trim empty|Start in the middle|Choose a color instead|Choose where to copy|Start here|End here|Use on|Half the size|Corners$|Result$)/;

for (const kind of ['photo', 'video'] as const) {
  test(`every ${kind} tool can be looked at with nothing open`, async ({ editor: page }) => {
    test.slow();
    if (kind === 'video') await page.getByRole('tab', { name: 'Video' }).click();
    const list = toolsFor(kind), shown = groups[kind].flatMap((g) => g.tools), options = page.getByRole('complementary', { name: 'Options' });
    for (const id of shown) {
      const { name } = list.find((t) => t.id === id)!;
      await tool(page, name);
      await expect(options.getByRole('heading', { name, level: 2 })).toBeVisible();
      for (const summary of await options.locator('summary').all()) await summary.click();
      expect.soft(await options.innerText(), name).not.toMatch(madeUp);
      for (const button of await options.getByRole('button', { name: acts }).all()) await expect.soft(button, `${name}: ${await button.textContent()}`).toBeDisabled();
      expect((await options.innerText()).trim().length, name).toBeGreaterThan(20);
    }
  });
}
