import { expect, open, save, test, tool } from './helpers';

const mac = process.platform === 'darwin', key = mac ? 'Meta' : 'Control';

test('writes a new text, undoes by keyboard, names and saves it', async ({ editor: page }) => {
  await page.getByRole('tab', { name: 'Text' }).click();
  await page.getByRole('button', { name: 'New text' }).click();
  const box = page.getByRole('textbox', { name: /^Text of/ });
  await box.click();
  await page.keyboard.type('hello world');
  await expect(page.getByText('2 words')).toBeVisible();
  await tool(page, 'Change case');
  await page.getByRole('button', { name: 'UPPER CASE' }).click();
  await expect(box).toHaveValue('HELLO WORLD');
  await box.click();
  await page.keyboard.press(`${key}+z`);
  await expect(box).toHaveValue('hello world');
  await page.keyboard.press(`${key}+Shift+z`);
  await expect(box).toHaveValue('HELLO WORLD');
  await tool(page, 'Name and format');
  await page.getByLabel('File name').fill('note.md');
  const { name, bytes } = await save(page);
  expect([name, bytes.toString()]).toEqual(['note.md', 'HELLO WORLD']);
  await expect(page.getByTitle('Nothing to save yet.')).toBeVisible();
});

test('opens text in its own tab, and finds and replaces', async ({ editor: page }) => {
  await open(page, { name: 'list.csv', buffer: Buffer.from('cat,1\r\ndog,2\r\nCat,3\r\n') });
  await expect(page.getByRole('tab', { name: 'Text 1' })).toHaveAttribute('aria-selected', 'true');
  const box = page.getByRole('textbox', { name: /^Text of/ }), query = page.getByLabel('Find', { exact: true });
  await query.fill('cat');
  await expect(page.locator('#options').getByRole('status')).toHaveText('2 found');
  await query.press('Enter');
  await expect(page.locator('#options').getByRole('status')).toHaveText('1 of 2');
  await query.press('Enter');
  await expect(page.locator('#options').getByRole('status')).toHaveText('2 of 2');
  await expect(query).toBeFocused(); // so Enter never lands in the text
  await page.getByLabel('Replace with').fill('fox');
  await page.getByRole('button', { name: 'Replace', exact: true }).click();
  await expect(box).toHaveValue('cat,1\ndog,2\nfox,3\n');
  await page.getByRole('button', { name: 'Replace all' }).click();
  await expect(page.locator('#options').getByRole('status')).toHaveText('Replaced 1.');
  expect((await save(page)).bytes.toString()).toBe('fox,1\r\ndog,2\r\nfox,3\r\n');
});

test('cleans up only the selected lines', async ({ editor: page }) => {
  await open(page, { name: 'a.txt', buffer: Buffer.from('c\nb\na\nz\ny') });
  const box = page.getByRole('textbox', { name: /^Text of/ });
  await box.focus();
  await page.keyboard.press(mac ? 'Meta+ArrowUp' : 'Control+Home');
  for (let i = 0; i < 2; i++) await page.keyboard.press('Shift+ArrowDown');
  await page.keyboard.press('Shift+ArrowRight');
  await tool(page, 'Clean up lines');
  await page.getByRole('button', { name: 'Sort A to Z' }).click();
  await expect(box).toHaveValue('a\nb\nc\nz\ny');
});

test('puts mixed files in the right tabs, and keeps each tab as it was', async ({ editor: page }) => {
  await open(page, { name: 'a.txt', buffer: Buffer.from('one') });
  await page.getByRole('textbox', { name: /^Text of/ }).fill('two');
  await page.getByRole('tab', { name: 'Audio' }).click();
  await expect(page.getByRole('heading', { name: 'Open a sound to start' })).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('textbox', { name: /^Text of/ })).toHaveValue('two');
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(page.getByRole('textbox', { name: /^Text of/ })).toHaveValue('one');
});

test('fits a phone with a text open', async ({ editor: page }) => {
  await page.setViewportSize({ width: 375, height: 750 });
  await open(page, { name: 'a.txt', buffer: Buffer.from('one') });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeInViewport();
  expect((await page.getByRole('textbox', { name: /^Text of/ }).boundingBox())!.height).toBeGreaterThan(80);
});

test('numbers, joins and wraps lines, and removes accents, each as one undo step', async ({ editor: page }) => {
  await open(page, { name: 'a.txt', buffer: Buffer.from('café\nthé\n') });
  const box = page.getByRole('textbox', { name: /^Text of/ }), undo = page.getByRole('button', { name: 'Undo', exact: true });
  await tool(page, 'Clean up lines');
  await page.getByRole('button', { name: 'Remove accents' }).click();
  await expect(box).toHaveValue('cafe\nthe\n');
  await page.getByRole('button', { name: 'Number the lines' }).click();
  await expect(box).toHaveValue('1. cafe\n2. the\n');
  await undo.click();
  await page.getByLabel('Before each line').fill('- ');
  await page.getByLabel('After each line').fill(';');
  await page.getByRole('button', { name: 'Add to each line' }).click();
  await expect(box).toHaveValue('- cafe;\n- the;\n');
  await undo.click();
  await page.getByLabel('Put between joined lines').fill(', ');
  await page.getByRole('button', { name: 'Join the lines' }).click();
  await expect(box).toHaveValue('cafe, the\n');
});

test('finds with a pattern and replaces using its groups', async ({ editor: page }) => {
  await open(page, { name: 'a.txt', buffer: Buffer.from('a=1\nbb=22\n') });
  const box = page.getByRole('textbox', { name: /^Text of/ });
  await page.getByLabel('Use a pattern').check();
  await page.getByLabel('Find', { exact: true }).fill('(\\w+)=(\\d+)');
  await expect(page.locator('#options').getByRole('status')).toHaveText('2 found');
  await page.getByLabel('Replace with').fill('$2 is $1');
  await page.getByRole('button', { name: 'Replace all' }).click();
  await expect(box).toHaveValue('1 is a\n22 is bb\n');
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('button', { name: 'Replace', exact: true }).click();
  await expect(box).toHaveValue('1 is a\nbb=22\n');
  await expect(page.locator('#options').getByRole('status')).toHaveText('1 of 1');
  await page.getByLabel('Find', { exact: true }).fill('(');
  await expect(page.locator('#options').getByRole('status')).toContainText('isn’t complete');
});

test('stops a pattern that would take too long, and keeps working', async ({ editor: page }) => {
  await open(page, { name: 'a.txt', buffer: Buffer.from(`${'a'.repeat(60)}!`) });
  await page.getByLabel('Use a pattern').check();
  await page.getByLabel('Find', { exact: true }).fill('(a+)+$');
  await expect(page.locator('#options').getByRole('status')).toContainText('took too long', { timeout: 10_000 });
  await page.getByLabel('Find', { exact: true }).fill('a!');
  await expect(page.locator('#options').getByRole('status')).toHaveText('1 found');
});

test('encodes, decodes, hashes and inserts placeholder text', async ({ editor: page }) => {
  await open(page, { name: 'a.txt', buffer: Buffer.from('héllo') });
  const box = page.getByRole('textbox', { name: /^Text of/ });
  await tool(page, 'Encode and hash');
  await page.getByRole('button', { name: 'Encode', exact: true }).click();
  await expect(box).toHaveValue('aMOpbGxv');
  await page.getByRole('button', { name: 'Decode', exact: true }).click();
  await expect(box).toHaveValue('héllo');
  await page.getByRole('button', { name: 'Decode', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('not Base64');
  await expect(box).toHaveValue('héllo');
  await page.getByRole('button', { name: 'Work out hashes' }).click();
  await expect(page.getByLabel('SHA-256')).toHaveValue('3c48591d8d098a4538f5e013dfcf406e948eac4d3277b10bf614e295d6068179');
  await tool(page, 'Placeholder text');
  await box.focus();
  await page.keyboard.press(mac ? 'Meta+ArrowDown' : 'Control+End');
  await page.getByLabel('Paragraphs').fill('2');
  await page.getByRole('button', { name: 'Insert' }).click();
  await expect(box).toHaveValue(/^hélloLorem ipsum[^\n]+\n\n[^\n]+$/);
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(box).toHaveValue('héllo');
});

test('checks and formats JSON and XML, saying the line of a mistake', async ({ editor: page }) => {
  await open(page, { name: 'a.json', buffer: Buffer.from('{"a":[1,2],\n"b":}') });
  const box = page.getByRole('textbox', { name: /^Text of/ }), said = page.locator('#options').getByRole('status');
  await tool(page, 'Check and format');
  await page.getByRole('button', { name: 'Check', exact: true }).click();
  await expect(said).toContainText('Line 2');
  await page.getByRole('button', { name: 'Go to the mistake' }).click();
  expect(await box.evaluate((t: HTMLTextAreaElement) => t.selectionStart)).toBe(16);
  await box.fill('{"a":[1,2]}');
  await page.getByRole('button', { name: 'Format', exact: true }).click();
  await expect(box).toHaveValue('{\n  "a": [\n    1,\n    2\n  ]\n}');
  await page.getByRole('button', { name: 'Make compact' }).click();
  await expect(box).toHaveValue('{"a":[1,2]}');
  await box.fill('<a><b/></a>');
  await page.getByLabel('Kind of text').selectOption('xml');
  await page.getByRole('button', { name: 'Format', exact: true }).click();
  await expect(box).toHaveValue('<a>\n  <b/>\n</a>');
});

test('shows thousands of CSV rows as a table, and changes the separator', async ({ editor: page }) => {
  const rows = Array.from({ length: 50_000 }, (_, i) => `${i + 1};"name ${i + 1}; x";ok`);
  await open(page, { name: 'a.csv', buffer: Buffer.from(`id;name;state\n${rows.join('\n')}\n`) });
  await tool(page, 'Check and format');
  await page.getByLabel('Show as a table').check();
  const table = page.getByRole('table');
  await expect(table.getByRole('columnheader', { name: 'name' })).toBeVisible();
  await expect(table.getByRole('cell', { name: 'name 1; x', exact: true })).toBeVisible();
  await expect(page.getByText('50,001 rows, 3 columns')).toBeVisible();
  await table.locator('.scroll').evaluate((e) => e.scrollTo(0, e.scrollHeight));
  await expect(table.getByRole('cell', { name: 'name 50000; x' })).toBeVisible();
  expect(await table.getByRole('row').count()).toBeLessThan(100);
  await page.getByLabel('Show as a table').uncheck();
  await page.getByLabel('Change the separator to').selectOption(',');
  await page.getByRole('button', { name: 'Change separator' }).click();
  await expect(page.getByRole('textbox', { name: /^Text of/ })).toHaveValue(/^id,name,state\n1,name 1; x,ok\n/);
});

test('shows Markdown as a page that runs nothing and fetches nothing, and saves it as HTML', async ({ editor: page }) => {
  const outside: string[] = [];
  page.on('request', (r) => { if (/^https?:/.test(r.url()) && !r.url().startsWith(new URL(page.url()).origin)) outside.push(r.url()); });
  await open(page, { name: 'a.md', buffer: Buffer.from('# Title\n\n<img src="https://example.com/a.png" onerror="window.ran = 1">\n\n![far](https://example.com/b.png) [link](https://example.com)\n') });
  await tool(page, 'Markdown preview');
  const preview = page.getByRole('region', { name: 'Preview' });
  await expect(preview.getByRole('heading', { name: 'Title' })).toBeVisible();
  await expect(preview).toContainText('<img src=');
  await expect(preview.locator('img')).toHaveCount(0);
  await page.getByRole('textbox', { name: /^Text of/ }).fill('## Changed');
  await expect(preview.getByRole('heading', { name: 'Changed' })).toBeVisible();
  const { name, bytes } = await save(page, 'Save as HTML');
  expect(name).toBe('a.html');
  expect(bytes.toString()).toContain('<h2 id="md-changed">Changed</h2>');
  await page.getByRole('button', { name: 'Preview only' }).click();
  await expect(page.getByRole('textbox', { name: /^Text of/ })).toBeHidden();
  expect(await page.evaluate(() => (window as unknown as { ran?: number }).ran)).toBeUndefined();
  expect(outside).toEqual([]);
});

test('compares two texts, with changed words marked', async ({ editor: page }) => {
  const lines = Array.from({ length: 10_000 }, (_, i) => `line ${i}`);
  const other = lines.map((l, i) => (i === 5000 ? 'line five thousand' : l));
  await open(page, { name: 'old.txt', buffer: Buffer.from(lines.join('\n')) }, { name: 'new.txt', buffer: Buffer.from(other.join('\n')) });
  await tool(page, 'Compare');
  await page.getByLabel('Compare with').selectOption({ label: 'new.txt' });
  const view = page.getByRole('region', { name: 'Comparison' });
  await expect(view).toContainText('1 line removed, 1 added');
  await view.getByRole('button', { name: 'Next difference' }).click();
  await expect(view.locator('mark').first()).toHaveText('5000');
  await expect(view.locator('mark').nth(1)).toHaveText('five thousand');
  await page.getByLabel('Compare with').selectOption({ label: 'Text pasted below' });
  await page.getByLabel('Pasted text').fill('line 0\nline 1');
  await expect(view).toContainText('9,998 lines removed');
});

test('numbers the lines, goes to a line and colors the text', async ({ editor: page }) => {
  const rows = Array.from({ length: 900 }, (_, i) => `  "k${i}": ${i},`);
  await open(page, { name: 'a.json', buffer: Buffer.from(`{\n${rows.join('\n')}\n  "end": true\n}`) });
  const box = page.getByRole('textbox', { name: /^Text of/ });
  await tool(page, 'Lines and colors');
  await page.getByLabel('Line numbers').check();
  await page.getByLabel('Syntax colors').check();
  await expect(page.locator('.editor [data-n="1"]')).toBeVisible();
  await expect(page.locator('.editor .name').first()).toHaveText('"k0"');
  await page.getByLabel('Go to line').fill('700');
  await page.getByRole('button', { name: 'Go', exact: true }).click();
  expect(await box.evaluate((t: HTMLTextAreaElement) => t.value.slice(t.selectionStart, t.selectionEnd))).toBe('  "k698": 698,');
  await expect.poll(() => box.evaluate((t) => t.scrollTop)).toBeGreaterThan(1000);
  await expect(page.locator('.editor [data-n="700"]')).toBeInViewport();
  // The colored copy lies exactly under the typed text.
  const line = () => page.locator('.editor [data-n="700"]').boundingBox();
  const at = (await line())!;
  await page.getByLabel('Wrap lines').uncheck();
  await expect.poll(async () => Math.abs(((await line())?.y ?? 0) - at.y)).toBeLessThan(2);
});

test('keeps a draft only when asked, and can delete it', async ({ editor: page }) => {
  const stored = () => page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('draft')).length);
  await page.getByRole('tab', { name: 'Text' }).click();
  await page.getByRole('button', { name: 'New text' }).click();
  const box = page.getByRole('textbox', { name: /^Text of/ });
  await box.fill('remember me');
  expect(await stored()).toBe(0);
  await tool(page, 'Keep a draft');
  const keep = page.getByLabel('Keep a draft on this device');
  await expect(keep).not.toBeChecked();
  await keep.check();
  await expect(page.locator('#options').getByRole('status')).toContainText('Kept');
  await box.fill('remember me too');
  await page.reload();
  await page.getByRole('tab', { name: 'Text 1' }).click();
  await expect(box).toHaveValue('remember me too');
  await tool(page, 'Keep a draft');
  await expect(keep).toBeChecked();
  await page.getByRole('button', { name: 'Delete the draft' }).click();
  await expect(keep).not.toBeChecked();
  expect(await stored()).toBe(0);
});

test('keeps words for screen readers out of sight, and leaves room on a phone', async ({ editor: page }) => {
  await page.setViewportSize({ width: 375, height: 750 });
  await open(page, { name: 'a.txt', buffer: Buffer.from('one\ntwo') });
  await tool(page, 'Compare');
  await page.getByLabel('Pasted text').fill('one\nthree');
  const view = page.getByRole('region', { name: 'Comparison' });
  expect((await view.getByText('Removed:').boundingBox())!.width).toBeLessThanOrEqual(1);
  expect((await view.getByRole('button', { name: 'Next difference' }).boundingBox())!.y).toBeLessThan((await view.boundingBox())!.y + 45);
  await expect(page.getByLabel('Wrap lines')).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});

test('shows a table only for the text it was chosen for', async ({ editor: page }) => {
  await open(page, { name: 'a.csv', buffer: Buffer.from('a,b\n1,2') }, { name: 'b.json', buffer: Buffer.from('[1]') });
  await tool(page, 'Check and format');
  await page.getByLabel('Show as a table').check();
  await page.getByRole('button', { name: /^b\.json/ }).click();
  await expect(page.getByRole('textbox', { name: 'Text of b.json' })).toBeVisible();
  await page.getByRole('button', { name: /^a\.csv/ }).click();
  await expect(page.getByRole('table')).toBeVisible();
});
