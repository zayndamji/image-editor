import { describe, expect, it } from 'vitest';
import { defaultDoc, defaultSettings, FontFile, type Doc, type TextItem } from '../../src/lib/doc';
import { fillName, fileName } from '../../src/lib/names';
import { applyRecipe, makeRecipe, readRecipes, recipeWords } from '../../src/lib/recipes';

const note: TextItem = { id: 1, text: 'me', x: 0.5, y: 0.9, size: 5, color: '#ffffff', opacity: 100, angle: 0, font: 'sans', bold: false, outline: false, repeat: false, face: new FontFile('mine', 'mine.ttf', new ArrayBuffer(1)) };
const doc: Doc = {
  ...defaultDoc, shape: { ...defaultDoc.shape, turns: 1, crop: { x: 50, y: 100, w: 100, h: 100 } }, resize: { mode: 'width', value: 800 },
  adjust: { ...defaultDoc.adjust, brightness: 20 }, text: [note], marks: [{ id: 2, kind: 'line', points: [[0, 0], [1, 1]], color: '#000000', size: 1, fill: false }],
  meta: { camera: false, date: false, author: true, location: true, newDate: '2020-01-01 00:00:00', newAuthor: 'Ada' },
};

describe('recipes', () => {
  // The image is 400 x 200, so 200 x 400 once turned.
  const recipe = makeRecipe('Web', doc, { ...defaultSettings, format: 'webp', quality: 60 }, 400, 200);
  const stored = JSON.parse(JSON.stringify([recipe]));

  it('keeps what fits any image and survives storage', () => {
    const [back] = readRecipes(stored);
    expect(back.name).toBe('Web');
    expect([back.settings.format, back.settings.quality]).toEqual(['webp', 60]);
    const out = applyRecipe({ ...defaultDoc, marks: [] }, back, 800, 400);
    expect(out.shape.crop).toEqual({ x: 100, y: 200, w: 200, h: 200 });
    expect([out.shape.turns, out.resize.value, out.adjust.brightness, out.text[0].text, out.text[0].face]).toEqual([1, 800, 20, 'me', null]);
    expect(out.meta).toEqual({ camera: false, date: false, author: true, location: false, newAuthor: 'Ada' });
  });
  it('leaves what belongs to one image alone', () => {
    const mine = { ...defaultDoc, marks: doc.marks, hide: [{ id: 1, x: 0, y: 0, w: 5, h: 5, style: 'solid' as const, color: '#000000', strength: 50 }] };
    const out = applyRecipe(mine, readRecipes(stored)[0], 400, 200);
    expect([out.marks, out.hide]).toEqual([mine.marks, mine.hide]);
  });
  it('says what is in it', () => {
    expect(recipeWords(recipe)).toBe('Crop, turn, resize, color, text, metadata. WebP, quality 60.');
    expect(recipeWords(makeRecipe('x', defaultDoc, defaultSettings, 10, 10))).toBe('AVIF, quality 72.');
  });
  it('drops what is damaged', () => {
    expect(readRecipes('nonsense')).toEqual([]);
    expect(readRecipes([null, { name: 5 }, { name: 'bad', edits: { resize: { mode: 'width', value: 'huge' }, curves: 3 }, settings: { quality: 'x' } }])).toHaveLength(1);
    const [bad] = readRecipes([{ name: 'bad', edits: { adjust: { brightness: NaN }, text: 'x', crop: { x: 'a' } }, settings: { quality: 'x', format: 'exe' } }]);
    expect(applyRecipe(defaultDoc, bad, 10, 10)).toEqual(defaultDoc);
    expect([bad.settings.quality, bad.settings.format]).toEqual([defaultSettings.quality, defaultSettings.format]);
  });
});

describe('file name patterns', () => {
  const values = { name: 'IMG_1', number: 3, of: 120, date: '2026-12-27', width: 800, height: 600 };
  it('puts in the name, number, date and size', () => {
    expect(fillName('{date} {name} {number} {size}', values)).toBe('2026-12-27 IMG_1 003 800x600');
    expect(fillName('holiday-{number}', { ...values, of: 4 })).toBe('holiday-3');
    expect(fillName('{nope} {name}', values)).toBe('{nope} IMG_1');
  });
  it('never makes a name that a file system refuses', () => {
    expect(fillName('a/b\\c:d*e?f"g<h>i|j', values)).toBe('a-b-c-d-e-f-g-h-i-j');
    expect(fillName('  ..  ', values)).toBe('IMG_1');
    expect(fillName('', values)).toBe('IMG_1');
    expect(fillName('x'.repeat(400), values)).toHaveLength(180);
  });
  it('names the file that is saved, keeping its ending', () => {
    expect(fileName('beach.png', 'IMG_1.heic', 'jpg')).toBe('beach.png.jpg');
    expect(fileName('beach.JPG', 'a.png', 'jpg')).toBe('beach.JPG');
    expect(fileName('a', 'a.jpg', 'jpg')).toBe('a-edited.jpg'); // never the original's own name
    expect(fileName('a', 'a.png', 'jpg')).toBe('a.jpg');
  });
});
