import type { Frame } from './doc';

const plain: Frame = { padding: 0, paddingColor: '#ffffff', border: 0, borderColor: '#000000', radius: 0, sides: null, corners: null, shadow: 0 };
const make = (name: string, change: Partial<Frame>) => ({ name, frame: { ...plain, ...change } });

/** Settings of the ordinary frame controls, so each can be changed further. */
export const frameStyles = [
  make('None', {}),
  make('White', { border: 4, borderColor: '#ffffff' }),
  make('Thin black', { border: 1 }),
  make('Polaroid', { borderColor: '#fdfdfb', sides: [4, 4, 16, 4], shadow: 30, padding: 2, paddingColor: null }),
  make('Mat', { border: 1, borderColor: '#222222', padding: 8, paddingColor: '#ffffff' }),
  make('Card', { radius: 5, shadow: 45, padding: 3, paddingColor: '#eeeeee' }),
  make('Film', { borderColor: '#111111', sides: [9, 2, 9, 2] }),
];
