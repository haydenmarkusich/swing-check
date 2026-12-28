// Reads a video frame by frame and tracks the body in each one, all on this device.
import { FilesetResolver, PoseLandmarker } from '../vendor/mediapipe/vision_bundle.js';
import { findMoments, fillGaps } from './swing.js';
import { steady } from './steady.js';

const FILES = new URL('../vendor/mediapipe/', import.meta.url).href;
const MAX_FRAMES = 600;   // most frames tracked in one pass
const SCAN_FRAMES = 240;  // frames used to find the swing inside a long clip
const LONG_SIDE = 960;    // frames are shrunk to this before tracking
const SETTLE = 3;         // extra looks at a picture after jumping to it, until the reading stops moving

let loading = null;
let clock = 0; // the tracker needs timestamps that only ever go up

export function loadTracker() {
  loading ??= (async () => {
    const files = await FilesetResolver.forVisionTasks(FILES + 'wasm');
    const make = (delegate) => PoseLandmarker.createFromOptions(files, {
      baseOptions: { modelAssetPath: FILES + 'pose_landmarker_full.task', delegate },
      runningMode: 'VIDEO',
      numPoses: 1,
    });
    try { return await make('GPU'); } catch { return make('CPU'); }
  })().catch((e) => { loading = null; throw e; });
  return loading;
}

// Tracks the body in one live camera frame. Uses a smaller picture than a full check, to keep up.
export function trackLive(tracker, video, canvas) {
  const scale = Math.min(1, 640 / Math.max(video.videoWidth, video.videoHeight));
  const w = Math.round(video.videoWidth * scale), h = Math.round(video.videoHeight * scale);
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  canvas.getContext('2d').drawImage(video, 0, 0, w, h);
  const found = tracker.detectForVideo(canvas, (clock += 33)).landmarks[0];
  return found ? found.map((q) => ({ x: (q.x * w) / h, y: q.y, v: q.visibility ?? 1 })) : null;
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

function seek(video, t) {
  return new Promise((resolve, reject) => {
    if (Math.abs(video.currentTime - t) < 1e-4 && !video.seeking && video.readyState >= 2) return resolve();
    const done = (fn, arg) => { clearTimeout(timer); clearInterval(nudge); video.removeEventListener('seeked', ok); video.removeEventListener('error', bad); fn(arg); };
    const ok = () => done(resolve);
    const bad = () => done(reject, new Error('video'));
    const timer = setTimeout(bad, 20000);
    const nudge = setInterval(() => { video.currentTime = t; }, 2500); // on a busy device a jump can get stuck, and asking again frees it
    video.addEventListener('seeked', ok);
    video.addEventListener('error', bad);
    video.currentTime = t;
  });
}

// Browsers don't report a video's frame rate, so play a moment of it slowly and time the frames.
export async function frameRate(video, from) {
  if (!video.requestVideoFrameCallback) return 30;
  const times = [];
  let on = true;
  const note = (_, info) => { times.push(info.mediaTime); if (on) video.requestVideoFrameCallback(note); };
  await seek(video, from);
  video.requestVideoFrameCallback(note);
  video.playbackRate = 0.25;
  try { await video.play(); } catch { return 30; }
  for (let i = 0; i < 30 && times.length < 12; i++) await wait(60);
  on = false;
  video.pause();
  video.playbackRate = 1;
  const gaps = times.slice(1).map((t, i) => t - times[i]).filter((g) => g > 0.003).sort((a, b) => a - b);
  if (gaps.length < 3) return 30;
  const fps = 1 / gaps[Math.floor(gaps.length * 0.3)];
  const common = [24, 25, 30, 50, 60, 120, 240].find((f) => Math.abs(f - fps) / f < 0.06);
  return common ?? Math.min(240, Math.max(15, fps));
}

// Tracks the body at evenly spaced times. Playing the clip is much faster than jumping to
// every frame, so it plays first, then jumps only to the times that were missed.
async function pass(video, tracker, { from, to, step, fps, play }, report, signal) {
  const scale = Math.min(1, LONG_SIDE / Math.max(video.videoWidth, video.videoHeight));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(video.videoWidth * scale);
  canvas.height = Math.round(video.videoHeight * scale);
  const ctx = canvas.getContext('2d');
  const aspect = canvas.width / canvas.height;
  const count = Math.max(1, Math.floor((to - from) / step));
  const frames = new Array(count).fill(null);
  let done = 0, cost = 0;

  const look = () => {
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    return tracker.detectForVideo(canvas, (clock += 33)).landmarks[0];
  };
  const track = (i) => {
    const start = performance.now();
    const found = look();
    frames[i] = { t: from + (i + 0.5) * step, p: found ? found.map((q) => ({ x: q.x * aspect, y: q.y, v: q.visibility ?? 1 })) : null };
    done++;
    if (done % 4 === 0) report(done / count, canvas, frames[i]);
    cost = performance.now() - start;
  };

  if (play && video.requestVideoFrameCallback) {
    await seek(video, from);
    for (let i = 0; i < 3; i++) track(0); // warm up, so the timing below is realistic
    frames[0] = null; done = 0;
    await playThrough(video, to, Math.min(4, Math.max(0.25, (step * 1000) / (cost * 2.5))), signal, (time) => {
      const i = Math.max(0, Math.ceil((time - from) / step - 0.5));
      // This picture stays up until time + 1/fps. Use it if one of our times falls inside that.
      if (i < count && !frames[i] && from + (i + 0.5) * step < time + 1 / fps) track(i);
    });
  }
  let last = -1;
  for (let i = 0; i < count; i++) {
    signal.throwIfAborted();
    if (frames[i]) continue;
    await seek(video, from + (i + 0.5) * step);
    // The tracker leans on the picture before. After a jump that was a different part of the
    // swing, so let it settle on this one first.
    if (i !== last + 1 || i === 0) for (let k = 0; k < SETTLE; k++) look();
    last = i;
    track(i);
  }
  return frames;
}

async function playThrough(video, to, rate, signal, onFrame) {
  let last = performance.now(), over = false, failure = null;
  const step = (_, info) => {
    if (over) return;
    last = performance.now();
    try { onFrame(info.mediaTime); } catch (e) { failure = e; over = true; return; }
    if (info.mediaTime >= to) over = true; else video.requestVideoFrameCallback(step);
  };
  video.requestVideoFrameCallback(step);
  video.playbackRate = rate;
  try {
    await video.play();
    // Stop when the end is reached, or if playback stalls (a hidden tab, for example).
    while (!over && !video.ended && !signal.aborted && performance.now() - last < 2500) await wait(30);
  } catch { /* not allowed to play: every frame is fetched by jumping instead */ }
  over = true;
  video.pause();
  video.playbackRate = 1;
  signal.throwIfAborted();
  if (failure) throw failure;
}

// Returns { frames, calm, moments, fps }: frames are the readings to measure, calm the ones to draw. report(stage, share, canvas, frame) is called as it goes.
export async function trackSwing(video, range, report, signal, { play = true, edited = true } = {}) {
  report('load', 0);
  const tracker = await loadTracker();
  signal.throwIfAborted();
  const fps = await frameRate(video, range.from);
  let { from, to } = range;

  if ((to - from) * fps > MAX_FRAMES) {
    const scan = await pass(video, tracker, { from, to, step: (to - from) / SCAN_FRAMES, fps, play }, (s, c, f) => report('scan', s, c, f), signal);
    const filled = fillGaps(scan);
    const m = findMoments(filled, { edited });
    const length = filled[m.finish].t - filled[m.setup].t;
    from = Math.max(from, filled[m.setup].t - Math.max(0.5, length * 0.15));
    to = Math.min(to, filled[m.finish].t + Math.max(0.4, length * 0.1));
  }
  const step = Math.max(1 / fps, (to - from) / MAX_FRAMES);
  const frames = fillGaps(await pass(video, tracker, { from, to, step, fps, play }, (s, c, f) => report('track', s, c, f), signal));
  const moments = findMoments(frames, { edited });
  return { frames, calm: steady(frames, moments, { edited }), moments, fps };
}

// Fresh recordings often don't say how long they are until the end has been visited.
export async function clipLength(video) {
  if (Number.isFinite(video.duration) && video.duration > 0) return video.duration;
  await new Promise((resolve) => {
    const timer = setTimeout(resolve, 4000);
    const look = () => { if (Number.isFinite(video.duration) && video.duration > 0) { clearTimeout(timer); video.removeEventListener('durationchange', look); resolve(); } };
    video.addEventListener('durationchange', look);
    video.addEventListener('seeked', () => setTimeout(look, 50), { once: true });
    video.currentTime = 1e7;
  });
  return Number.isFinite(video.duration) && video.duration > 0 ? video.duration : video.currentTime;
}

// Tracks a recording from the camera. clip.from is where the swing should start. If it isn't there,
// the whole recording is searched and clip.from becomes 0.
export async function readRecording(video, clip, report, signal) {
  const track = () => trackSwing(video, clip, report, signal, { edited: false });
  const found = await track().catch((e) => {
    if (!e.code || signal.aborted || clip.from === 0) throw e;
    clip.from = 0;
    return track();
  });
  found.slowdown = 1;
  return found;
}
