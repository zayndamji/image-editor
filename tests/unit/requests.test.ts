import { describe, expect, it } from 'vitest';
import { match, readRequests } from '../../src/lib/requests';

const first = (text: string) => readRequests(text)[0];

describe('reading what is typed', () => {
  it.each([
    ['webp', 'webp'], ['convert to jpg', 'jpeg'], ['make it a png please', 'png'], ['save as MP4', 'mp4'], ['.heic to jpg', 'jpeg'], ['turn into mp3', 'mp3'], ['jpeg xl', 'jxl'],
  ])('%s converts', (text, to) => expect(first(text)).toEqual({ do: 'convert', to }));
  it.each([
    ['under 500 kb', 500e3], ['500kb', 500e3], ['compress to 2 MB', 2e6], ['max 1.5mb', 1.5e6], ['make it smaller than 10 megabytes', 1e7], ['shrink to 1,200 KB', 1.2e6],
  ])('%s asks for a size', (text, bytes) => expect(first(text)).toEqual({ do: 'size', bytes }));
  it.each([
    ['resize 1200', { by: 'width', value: 1200 }], ['resize to 1200px wide', { by: 'width', value: 1200 }], ['height 800', { by: 'height', value: 800 }], ['800 px tall', { by: 'height', value: 800 }],
    ['resize 50%', { by: 'percent', value: 50 }], ['1920x1080', { by: 'exact', value: 1920, height: 1080 }], ['resize to 1080 by 1350', { by: 'exact', value: 1080, height: 1350 }], ['half size', { by: 'percent', value: 50 }],
  ])('%s resizes', (text, want) => expect(first(text)).toEqual({ do: 'resize', ...want }));
  it.each([
    ['crop square', 1], ['square', 1], ['crop to 16:9', 16 / 9], ['9:16', 9 / 16], ['crop 4x5', 4 / 5],
  ])('%s crops', (text, ratio) => expect(first(text)).toMatchObject({ do: 'crop', ratio }));
  it('crops to a circle', () => expect(first('crop to a circle')).toMatchObject({ do: 'crop', circle: true }));
  it.each([
    ['rotate left', { do: 'turn', quarters: 3 }], ['rotate', undefined], ['rotate 90', { do: 'turn', quarters: 1 }], ['turn 180', { do: 'turn', quarters: 2 }], ['turn upside down', { do: 'turn', quarters: 2 }], ['rotate -90 degrees', { do: 'turn', quarters: 3 }],
    ['straighten 3', { do: 'tilt', angle: 3 }], ['rotate 12', { do: 'tilt', angle: 12 }], ['flip', { do: 'flip', axis: 'h' }], ['mirror', { do: 'flip', axis: 'h' }], ['flip vertically', { do: 'flip', axis: 'v' }],
  ])('%s turns', (text, want) => expect(first(text)).toEqual(want));
  it.each([
    ['trim 0:05 to 0:20', { from: 5, to: 20 }], ['trim from 5 to 20', { from: 5, to: 20 }], ['keep 1:00-1:30', { from: 60, to: 90 }], ['cut the first 5 seconds', { from: 5, to: null }], ['remove last 3s', { from: 0, to: null, less: 3 }],
    ['first 10 seconds', { from: 0, to: 10 }], ['start at 0:07', { from: 7, to: null }],
  ])('%s trims', (text, want) => expect(first(text)).toEqual({ do: 'trim', ...want }));
  it.each([
    ['brightness 20', { do: 'adjust', key: 'brightness', value: 20 }], ['contrast -10', { do: 'adjust', key: 'contrast', value: -10 }], ['brighter', { do: 'adjust', key: 'brightness', by: 20 }], ['less saturation', { do: 'adjust', key: 'saturation', by: -20 }],
    ['blur 30', { do: 'effect', key: 'blur', value: 30 }], ['quality 60', { do: 'quality', value: 60 }], ['compress 60%', { do: 'quality', value: 60 }],
    ['2x', { do: 'speed', percent: 200 }], ['speed 1.5x', { do: 'speed', percent: 150 }], ['speed 150%', { do: 'speed', percent: 150 }], ['slower', { do: 'speed', percent: 50 }],
    ['louder', { do: 'volume', db: 6 }], ['volume -3', { do: 'volume', db: -3 }], ['mute', { do: 'mute' }], ['remove the sound', { do: 'mute' }], ['add text Hello There', { do: 'text', text: 'Hello There' }], ['write "Sale"', { do: 'text', text: 'Sale' }],
  ])('%s', (text, want) => expect(first(text)).toEqual(want));
  it('leaves other words alone', () => { for (const t of ['', 'dark', 'curves', 'open', 'text', 'crop', 'join two pdfs', 'trim', 'speed']) expect(readRequests(t), t).toEqual([]); });
});

describe('matching a command', () => {
  const save = { name: 'Save all as a zip', words: ['download everything'] };
  it('needs every word, in any order, and forgives one slip', () => {
    expect(match('save zip', save)).toBeGreaterThan(0);
    expect(match('zip save', save)).toBeGreaterThan(0);
    expect(match('downlaod', save)).toBeGreaterThan(0);
    expect(match('save pdf', save)).toBe(0);
  });
  it('counts a slip for less than anything found as typed', () => expect(match('bright', { name: 'Turn right', words: [] })).toBeLessThan(match('bright', { name: 'Set brightness', words: [] }) / 5));
  it('puts names before other words, and beginnings first', () => {
    expect(match('crop', { name: 'Crop', words: [] })).toBeGreaterThan(match('crop', { name: 'Crop to a circle', words: [] }));
    expect(match('dark', { name: 'Dark colors', words: [] })).toBeGreaterThan(match('dark', { name: 'Theme', words: ['dark'] }));
  });
  it('skips words that carry nothing', () => expect(match('open the settings', { name: 'Open settings', words: [] })).toBeGreaterThan(0));
});
