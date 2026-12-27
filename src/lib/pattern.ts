/** Find and replace with regular expressions. A slow pattern can hang, so run this where it can be stopped. */
export interface PatternOptions { matchCase: boolean; words: boolean }
export type PatternJob = PatternOptions & { text: string; query: string; to: string } & ({ kind: 'find' } | { kind: 'all' } | { kind: 'one'; at: number });
export type PatternResult = { found: [number, number][] } | { text: string; count: number } | { text: string; end: number };

const letter = '[\\p{L}\\p{N}_]';
function compile(query: string, o: PatternOptions, flags: string) {
  const source = o.words ? `(?<!${letter})(?:${query})(?!${letter})` : query;
  return new RegExp(source, `${flags}mu${o.matchCase ? '' : 'i'}`);
}
export function patternProblem(query: string, o: PatternOptions): string {
  // Checked without the word boundaries first, so that they can't complete a half-written pattern.
  try { compile(query, { ...o, words: false }, 'g'); return ''; } catch (e) {
    return `This pattern isn’t complete: ${(e as Error).message.replace(/^Invalid regular expression: (\/.*\/\w*: )?/, '')}.`;
  }
}
/** \n, \t and \\ in the replacement mean a line break, a tab and a backslash. $1 and $& are left for `replace`. */
const replacement = (to: string) => to.replace(/\\([nt\\])/g, (_, c: string) => (c === 'n' ? '\n' : c === 't' ? '\t' : '\\'));

export function runPattern(job: PatternJob): PatternResult {
  const { text, query, to } = job;
  if (job.kind === 'find') return { found: query ? Array.from(text.matchAll(compile(query, job, 'g')), (m) => [m.index, m.index + m[0].length] as [number, number]) : [] };
  if (job.kind === 'all') {
    const count = Array.from(text.matchAll(compile(query, job, 'g'))).length;
    return { text: text.replace(compile(query, job, 'g'), replacement(to)), count };
  }
  const here = compile(query, job, 'y');
  here.lastIndex = job.at;
  const match = here.exec(text);
  if (!match) return { text, end: job.at };
  here.lastIndex = job.at;
  const made = text.replace(here, replacement(to));
  return { text: made, end: job.at + match[0].length + made.length - text.length };
}
