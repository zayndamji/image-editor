import { describe, expect, it } from 'vitest';
import { cutCues, readSubtitles, shiftCues, wrapText, writeSubtitles } from '../../src/lib/subtitles';
import { noClip } from '../../src/lib/video';

const srt = '\uFEFF1\r\n00:00:01,500 --> 00:00:03,000\r\nHello <i>there</i>\r\nsecond line\r\n\r\n2\r\n00:01:02,000 --> 00:01:04,250\r\nBye\r\n';
const cues = [{ id: 1, from: 1.5, to: 3, text: 'Hello <i>there</i>\nsecond line' }, { id: 2, from: 62, to: 64.25, text: 'Bye' }];

describe('subtitles', () => {
  it('reads SRT and VTT, with their odd corners', () => {
    expect(readSubtitles(srt)).toEqual(cues);
    const vtt = 'WEBVTT - title\nKind: captions\n\nNOTE a comment\nover two lines\n\nSTYLE\n::cue { color: red }\n\nintro\n00:01.500 --> 00:03.000 line:0 align:start\nHello\n\n1:00:02.000 --> 1:00:03.000\nLate\n';
    expect(readSubtitles(vtt)).toEqual([{ id: 1, from: 1.5, to: 3, text: 'Hello' }, { id: 2, from: 3602, to: 3603, text: 'Late' }]);
    expect(readSubtitles('1\n0:0:1.5 --> 0:0:2\nshort numbers\n')).toEqual([{ id: 1, from: 1.5, to: 2, text: 'short numbers' }]);
    expect(readSubtitles('2\n00:00:05,000 --> 00:00:06,000\nB\n\n1\n00:00:01,000 --> 00:00:02,000\nA\n').map((c) => c.text)).toEqual(['A', 'B']); // sorted by time
    expect(readSubtitles('Just a letter')).toEqual([]);
  });
  it('writes both, and reads its own files back', () => {
    expect(writeSubtitles(cues, 'srt')).toBe('1\n00:00:01,500 --> 00:00:03,000\nHello <i>there</i>\nsecond line\n\n2\n00:01:02,000 --> 00:01:04,250\nBye\n');
    expect(writeSubtitles(cues, 'vtt')).toMatch(/^WEBVTT\n\n00:00:01\.500 --> 00:00:03\.000\n/);
    for (const kind of ['srt', 'vtt'] as const) expect(readSubtitles(writeSubtitles(cues, kind))).toEqual(cues);
    expect(writeSubtitles([{ id: 1, from: 0, to: 1, text: 'a\n\nb' }], 'srt')).toBe('1\n00:00:00,000 --> 00:00:01,000\na\nb\n'); // an empty line would end it early
  });
  it('moves all of them, and never before the start', () => {
    expect(shiftCues(cues, 0.5)[0]).toMatchObject({ from: 2, to: 3.5 });
    expect(shiftCues(cues, -2)[0]).toMatchObject({ from: 0, to: 1 });
    expect(shiftCues(cues, -5)).toHaveLength(1);
  });
  it('follows cuts, a trim and another speed', () => {
    const list = [{ id: 1, from: 1, to: 3, text: 'a' }, { id: 2, from: 4.5, to: 5.5, text: 'gone' }, { id: 3, from: 7, to: 8, text: 'b' }];
    const parts = [{ from: 0, to: 4, keep: true }, { from: 4, to: 6, keep: false }, { from: 6, to: 10, keep: true }];
    expect(cutCues(list, { ...noClip, parts }, 10)).toEqual([list[0], { id: 3, from: 5, to: 6, text: 'b' }]);
    expect(cutCues(list, { ...noClip, start: 2, speed: 200 }, 10)[0]).toEqual({ id: 1, from: 0, to: 0.5, text: 'a' });
  });
  it('wraps long lines at spaces, and very long words anywhere', () => {
    const width = (s: string) => s.length;
    expect(wrapText('one two three\nfour', 8, width)).toEqual(['one two', 'three', 'four']);
    expect(wrapText('abcdefghij', 4, width)).toEqual(['abcd', 'efgh', 'ij']);
  });
});
