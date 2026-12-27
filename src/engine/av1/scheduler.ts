import { frameBytes, ordered, pieceFrames, queueFrames, workerCount } from './plan';
import type { Av1Config, Av1Packet, FromEncoder, ToEncoder } from './types';

/** What the scheduler needs of a worker. */
export interface EncoderWorker {
  postMessage(message: ToEncoder, transfer?: Transferable[]): void;
  terminate(): void;
  onmessage: ((e: MessageEvent<FromEncoder>) => void) | null;
  onerror: ((e: ErrorEvent) => void) | null;
}
export interface Av1Options {
  config: Av1Config;
  wasm: WebAssembly.Module;
  spawn: () => EncoderWorker;
  cores: number;
  /** Bytes the encoders may use together, about. */
  memory?: number;
  /** How many frames are expected, if known. Short videos are shared out better with it. */
  frames?: number;
  packet: (packet: Av1Packet) => void;
  /** Frames that have come out so far. Also called, with the same number, whenever an encoder takes a frame. */
  progress?: (frames: number) => void;
}

interface Piece {
  number: number; worker: EncoderWorker; times: { timestamp: number; duration: number }[];
  /** Frames not yet sent to the worker, and how many it has that it hasn't taken. */
  queue: ArrayBuffer[]; sent: number; ended: boolean; told: boolean;
}

/** Encodes a stream of I420 frames as AV1 on several workers. `add` waits when enough frames are queued. */
export class Av1Encoder {
  readonly workers: number;
  private length: number;
  private most: number;
  private active = new Set<Piece>();
  private current: Piece | null = null;
  private count = 0;
  private held = 0;
  private out = 0;
  private failed: Error | null = null;
  private waiting: (() => void)[] = [];
  private order: ReturnType<typeof ordered<Av1Packet>>;

  constructor(private options: Av1Options) {
    const { width, height, fps } = options.config;
    this.workers = workerCount(options.cores, width, height, options.memory);
    this.length = pieceFrames(fps, this.workers, options.frames);
    this.most = queueFrames(width, height, this.workers);
    this.order = ordered(options.packet);
  }

  /** Takes the bytes of the frame: they are moved to a worker, and can't be used again. */
  async add(data: Uint8Array<ArrayBuffer>, timestamp: number, duration: number) {
    const { width, height } = this.options.config;
    if (data.byteLength !== frameBytes(width, height)) throw new Error('A frame has the wrong size.');
    if (this.current && this.current.times.length >= this.length) this.end();
    if (!this.current) {
      await this.until(() => this.active.size < this.workers);
      this.current = this.start();
    }
    const piece = this.current;
    piece.times.push({ timestamp, duration });
    piece.queue.push(data.buffer);
    this.held++;
    this.send(piece);
    await this.until(() => this.held < this.most);
  }

  /** Waits for every packet. */
  async finish() {
    this.end();
    await this.until(() => !this.active.size);
    this.close();
  }

  /** Stops at once and frees every worker. */
  close(reason = new Error('The encoder was closed.')) {
    this.failed ??= reason;
    for (const piece of this.active) { piece.worker.terminate(); piece.queue = []; }
    this.active.clear();
    this.current = null;
    this.held = 0;
    this.wake();
  }

  private start(): Piece {
    const piece: Piece = { number: this.count++, worker: this.options.spawn(), times: [], queue: [], sent: 0, ended: false, told: false };
    this.active.add(piece);
    piece.worker.onerror = (e) => { e.preventDefault?.(); this.close(new Error('The video encoder needs more memory than the browser allows. Make the picture smaller.')); };
    piece.worker.onmessage = ({ data: m }) => {
      if (m.type === 'error') return this.close(new Error(m.message));
      if (m.type === 'took') {
        piece.sent--;
        this.held--;
        this.send(piece);
      } else if (m.type === 'packet') {
        const time = piece.times[m.index];
        this.out++;
        this.order.add(piece.number, { data: new Uint8Array(m.data), key: m.key, ...time });
      } else {
        piece.worker.terminate();
        this.active.delete(piece);
        this.order.done(piece.number);
      }
      this.options.progress?.(this.out);
      this.wake();
    };
    piece.worker.postMessage({ type: 'start', wasm: this.options.wasm, config: this.options.config });
    return piece;
  }

  private end() {
    if (!this.current) return;
    this.current.ended = true;
    this.send(this.current);
    this.current = null;
  }

  /** Only two frames are on their way at once, so that stopping and counting stay here. */
  private send(piece: Piece) {
    while (piece.sent < 2 && piece.queue.length) {
      const data = piece.queue.shift()!;
      piece.sent++;
      piece.worker.postMessage({ type: 'frame', data }, [data]);
    }
    if (piece.ended && !piece.told && !piece.queue.length) {
      piece.told = true;
      piece.worker.postMessage({ type: 'end' });
    }
  }

  private wake() {
    for (const check of this.waiting.splice(0)) check();
  }

  private until(ready: () => boolean) {
    return new Promise<void>((done, fail) => {
      const check = () => {
        if (this.failed) fail(this.failed);
        else if (ready()) done();
        else this.waiting.push(check);
      };
      check();
    });
  }
}
