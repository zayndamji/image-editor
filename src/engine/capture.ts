// Records the screen, a webcam, or a webcam in a corner of the screen. No app parts, so it can be used elsewhere.

export interface CaptureOptions {
  what: 'screen' | 'camera' | 'both';
  /** The sound of the shared tab or system, where the browser offers it. */
  systemSound: boolean;
  microphone: boolean;
  /** Where the webcam goes in `both`, and its width as a percentage. */
  corner: 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right'; size: number;
}
export interface Capture {
  /** What is being recorded, for a preview. */
  readonly stream: MediaStream;
  pause(): void; resume(): void;
  /** Ends the recording and gives the file. Everything is let go. */
  stop(): Promise<Blob>;
  /** Ends it and throws the recording away. */
  cancel(): void;
}

/** Pages in the background get their timers slowed down, and drawing stops. A worker's timer keeps going. */
function steadyTimer(fps: number, tick: () => void) {
  const url = URL.createObjectURL(new Blob([`setInterval(() => postMessage(0), ${1000 / fps})`], { type: 'text/javascript' })), worker = new Worker(url);
  worker.onmessage = tick;
  return () => { worker.terminate(); URL.revokeObjectURL(url); };
}
async function playing(stream: MediaStream): Promise<HTMLVideoElement> {
  const v = document.createElement('video');
  v.muted = true;
  v.playsInline = true;
  v.srcObject = stream;
  await v.play();
  return v;
}

/** Starts recording once the person has allowed it. `ended` runs when they stop sharing from the browser's own bar. */
export async function capture(o: CaptureOptions, ended: () => void): Promise<Capture> {
  const streams: MediaStream[] = [], cleaning: (() => void)[] = [];
  const release = () => { for (const s of streams) for (const t of s.getTracks()) t.stop(); for (const f of cleaning.splice(0)) f(); };
  try {
    let screen: MediaStream | null = null, camera: MediaStream | null = null;
    if (o.what !== 'camera') streams.push(screen = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 30 }, audio: o.systemSound }));
    if (o.what !== 'screen' || o.microphone) {
      const own = await navigator.mediaDevices.getUserMedia({ video: o.what === 'screen' ? false : { width: { ideal: 1280 }, height: { ideal: 720 } }, audio: o.microphone });
      streams.push(own);
      camera = own;
    }
    const sounds = streams.filter((s) => s.getAudioTracks().length), out = new MediaStream();
    if (o.what === 'both') out.addTrack(await corner(screen!, camera!, o, cleaning)); else out.addTrack((screen ?? camera)!.getVideoTracks()[0]);
    if (sounds.length === 1) out.addTrack(sounds[0].getAudioTracks()[0]);
    else if (sounds.length) {
      const context = new AudioContext(), mix = context.createMediaStreamDestination();
      void context.resume();
      for (const s of sounds) context.createMediaStreamSource(s).connect(mix);
      out.addTrack(mix.stream.getAudioTracks()[0]);
      cleaning.push(() => void context.close());
    }
    const type = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/mp4', 'video/webm'].find((t) => MediaRecorder.isTypeSupported(t)), chunks: Blob[] = [];
    const { width = 1280, height = 720 } = out.getVideoTracks()[0].getSettings(), recorder = new MediaRecorder(out, { ...(type && { mimeType: type }), videoBitsPerSecond: Math.round(Math.min(16e6, Math.max(2.5e6, width * height * 4))), audioBitsPerSecond: 160_000 });
    recorder.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    for (const s of streams) for (const t of s.getVideoTracks()) t.onended = ended;
    recorder.start(1000);
    return {
      stream: out,
      pause: () => recorder.pause(), resume: () => recorder.resume(),
      stop: () => new Promise((ok) => {
        const give = () => { release(); ok(new Blob(chunks, { type: recorder.mimeType })); };
        if (recorder.state === 'inactive') return give(); // it ends by itself when sharing stops
        recorder.onstop = give;
        recorder.stop();
      }),
      cancel() { recorder.ondataavailable = null; if (recorder.state !== 'inactive') recorder.stop(); release(); },
    };
  } catch (e) { release(); throw e; }
}

/** Draws the webcam into a corner of the screen, and gives the picture of both. */
async function corner(screen: MediaStream, camera: MediaStream, o: CaptureOptions, cleaning: (() => void)[]): Promise<MediaStreamTrack> {
  const [back, face] = [await playing(screen), await playing(new MediaStream(camera.getVideoTracks()))], canvas = document.createElement('canvas'), ctx = canvas.getContext('2d', { alpha: false })!;
  const draw = () => {
    const W = back.videoWidth & ~1, H = back.videoHeight & ~1;
    if (!W || !H) return;
    if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
    ctx.drawImage(back, 0, 0, W, H);
    const w = (W * o.size) / 100, h = (w * face.videoHeight) / Math.max(1, face.videoWidth), edge = Math.min(W, H) * 0.02;
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(o.corner.endsWith('left') ? edge : W - w - edge, o.corner.startsWith('top') ? edge : H - h - edge, w, h, w * 0.05);
    ctx.clip();
    ctx.drawImage(face, o.corner.endsWith('left') ? edge : W - w - edge, o.corner.startsWith('top') ? edge : H - h - edge, w, h);
    ctx.restore();
  };
  draw();
  cleaning.push(steadyTimer(30, draw), () => { back.srcObject = face.srcObject = null; canvas.width = canvas.height = 0; });
  const track = canvas.captureStream(30).getVideoTracks()[0];
  cleaning.push(() => track.stop());
  return track;
}

/** What to say when recording could not start. Null when the person simply closed the browser's question. */
export function captureProblem(e: unknown, what: CaptureOptions['what']): string | null {
  const { name } = e as Error;
  if (name === 'NotAllowedError') return what === 'screen' ? null : 'The browser did not allow it. Allow the camera and microphone for this site in the address bar or the browser settings, then try again.';
  if (name === 'NotFoundError') return 'No camera or microphone was found.';
  if (name === 'NotReadableError') return 'The camera or microphone could not be used. Another program may be holding it.';
  return 'This browser could not start the recording.';
}
