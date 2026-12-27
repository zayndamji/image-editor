import { runPattern, type PatternJob } from '../lib/pattern';

self.onmessage = (e: MessageEvent<PatternJob>) => self.postMessage(runPattern(e.data));
