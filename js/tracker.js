// The body tracker. It works in the background where the browser allows that, and in the page otherwise.
const FILES = new URL('../vendor/mediapipe/', import.meta.url).href;
const options = (delegate) => ({
  baseOptions: { modelAssetPath: FILES + 'pose_landmarker_full.task', delegate },
  runningMode: 'VIDEO',
  numPoses: 1,
});

let loading = null;
let clock = 0; // the tracker needs timestamps that only ever go up
const ticks = (looks) => Array.from({ length: looks }, () => (clock += 33));

// Resolves to { look(canvas, looks), background }. look() copies the picture straight away and resolves to
// the body points, or undefined when nobody is in it. Pictures are read in the order they're given.
// The tracker leans on the picture before, so its answer lags a little when things move. Looking at the
// same picture a few times lets the answer settle.
export function loadTracker() {
  loading ??= inBackground().catch(inPage).catch((e) => { loading = null; throw e; });
  return loading;
}

// The first picture ever read on a device takes 10 seconds or more, while its graphics chip gets ready for the
// tracker. Reading a photo early means that's done by the time there's a swing to check.
export async function warmUp() {
  const tracker = await loadTracker(), photo = new Image();
  photo.src = new URL('../example/front.jpg', import.meta.url).href;
  await photo.decode();
  const canvas = Object.assign(document.createElement('canvas'), { width: 540, height: 720 });
  canvas.getContext('2d').drawImage(photo, 0, 0, 540, 720);
  await tracker.look(canvas, 2);
}

async function inBackground() {
  if (typeof OffscreenCanvas === 'undefined' || typeof createImageBitmap === 'undefined') throw new Error('unsupported');
  // A worker made from a blob follows this page's Content-Security-Policy. One loaded from a file wouldn't,
  // and the tracker could then send usage statistics. See index.html.
  const start = URL.createObjectURL(new Blob([`importScripts(${JSON.stringify(new URL('track-worker.js', import.meta.url).href)})`], { type: 'text/javascript' }));
  const worker = new Worker(start), waiting = new Map();
  let count = 0, dead = null;
  const fail = (e) => { dead = e; for (const { reject } of waiting.values()) reject(e); waiting.clear(); loading = null; worker.terminate(); };
  worker.onerror = (e) => { e.preventDefault(); fail(new Error('tracker stopped')); };
  worker.onmessage = ({ data }) => {
    const one = waiting.get(data.id);
    waiting.delete(data.id);
    if (data.error) one?.reject(new Error(data.error)); else one?.resolve(data.points);
  };
  const ask = (message, move = []) => new Promise((resolve, reject) => {
    if (dead) return reject(dead);
    const id = ++count;
    waiting.set(id, { resolve, reject });
    worker.postMessage({ ...message, id }, move);
  });
  try {
    await ask({ files: FILES, options: options('GPU') });
  } catch (e) { worker.terminate(); throw e; } finally { URL.revokeObjectURL(start); }
  let turn = Promise.resolve();
  return {
    background: true,
    look(canvas, looks = 1) {
      const copy = createImageBitmap(canvas);
      const sent = turn.then(async () => { const picture = await copy; return { answer: ask({ picture, times: ticks(looks) }, [picture]) }; });
      turn = sent.catch(() => {});
      return sent.then(({ answer }) => answer);
    },
  };
}

async function inPage() {
  const { FilesetResolver, PoseLandmarker } = await import('../vendor/mediapipe/vision_bundle.js');
  const files = await FilesetResolver.forVisionTasks(FILES + 'wasm');
  const tracker = await PoseLandmarker.createFromOptions(files, options('GPU')).catch(() => PoseLandmarker.createFromOptions(files, options('CPU')));
  return { background: false, look: async (canvas, looks = 1) => ticks(looks).map((time) => tracker.detectForVideo(canvas, time).landmarks[0]).at(-1) };
}
