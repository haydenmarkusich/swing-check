// Reads a video frame by frame and tracks the body in each one, all on this device.
import { loadTracker } from './tracker.js';
import { findMoments, fillGaps, blend } from './swing.js';
import { steady } from './steady.js';

const MAX_FRAMES = 600;   // most frames tracked in one pass
const SCAN_FRAMES = 240;  // frames used to find the swing inside a long clip
export const LONG_SIDE = 960; // frames are shrunk to this before tracking
const SETTLE = 4;         // looks at a picture after jumping to it, until the reading stops moving
const CLOSE = 3;          // looks at each picture where the exact moment matters
const DETAIL = 48;        // a downswing with fewer pictures than this is read again, every frame
const EXACT = 30;         // and with fewer than this, by jumping to each one
const AHEAD = 4;          // pictures that can wait for the tracker while the clip plays on

const points = (found, aspect) => (found ? found.map((q) => ({ x: q.x * aspect, y: q.y, v: q.visibility ?? 1 })) : null);

// Tracks the body in one live camera frame. Uses a smaller picture than a full check, to keep up.
export async function trackLive(tracker, video, canvas) {
  const scale = Math.min(1, 640 / Math.max(video.videoWidth, video.videoHeight));
  const w = Math.round(video.videoWidth * scale), h = Math.round(video.videoHeight * scale);
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  canvas.getContext('2d').drawImage(video, 0, 0, w, h);
  return points(await tracker.look(canvas), w / h);
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

export function seek(video, t) {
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
// rate: how slowly. Slow-motion clips need a quarter speed, or the screen can't show every frame.
async function frameRate(video, from, rate) {
  if (!video.requestVideoFrameCallback) return 30;
  const times = [];
  let on = true;
  const note = (_, info) => { times.push(info.mediaTime); if (on) video.requestVideoFrameCallback(note); };
  await seek(video, from);
  video.requestVideoFrameCallback(note);
  video.playbackRate = rate;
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

// Tracks the body at evenly spaced times. Playing the clip is much faster than jumping to every frame,
// so it plays first, then jumps only to the times that were missed.
// The times are slots: slot i is at from + (i + 0.5) * step. frames holds what's been read so far.
// stride: 2 reads about every second slot, and leaves the ones between empty. looks: how often to look at each.
async function pass(video, tracker, { from, step, fps, frames, first = 0, end = frames.length, stride = 1, looks = 1, play }, share, report, signal) {
  const scale = Math.min(1, LONG_SIDE / Math.max(video.videoWidth, video.videoHeight));
  const width = Math.round(video.videoWidth * scale), height = Math.round(video.videoHeight * scale), aspect = width / height;
  const at = (i) => from + (i + 0.5) * step;
  const asked = new Set(), waiting = new Set();
  // Each picture keeps its own canvas until its answer is back, so the lines shown over it match.
  const spare = Array.from({ length: AHEAD }, () => Object.assign(document.createElement('canvas'), { width, height }));
  let done = 0;

  const look = (canvas, times) => {
    canvas.getContext('2d').drawImage(video, 0, 0, width, height);
    return tracker.look(canvas, times);
  };
  const track = (i, times = looks) => {
    const canvas = spare.pop();
    asked.add(i);
    const job = look(canvas, times).then((found) => {
      frames[i] = { t: at(i), p: points(found, aspect) };
      done++;
      if (done % 3 === 0) report(share((i - first) / (end - first)), canvas, frames[i]);
    }).finally(() => { spare.push(canvas); waiting.delete(job); });
    job.catch(() => {}); // reported below, where it's waited for
    waiting.add(job);
    return job;
  };

  if (play && video.requestVideoFrameCallback) {
    await seek(video, Math.max(0, at(first) - step / 2));
    let cost = 0, last = -Infinity;
    for (let i = 0; i < 4; i++) { const start = performance.now(); await look(spare[0], looks); cost = performance.now() - start; } // the first ones are slow
    // In the background, pictures queue up while the clip plays on, so it can play nearly as fast as they're read.
    // Screens show 60 pictures a second, so any faster than that would only skip some.
    const each = step * stride, room = tracker.background ? 1.4 : 2.5;
    await playThrough(video, at(end - 1) + step / 2, Math.min(4, each * 57, Math.max(0.25, (each * 1000) / (cost * room))), signal, (time) => {
      const i = Math.max(first, Math.ceil((time - from) / step - 0.5));
      // This picture stays up until time + 1/fps. Use it if one of our times falls inside that.
      if (i < end && i - last >= stride && !asked.has(i) && spare.length && at(i) < time + 1 / fps) { last = i; track(i); }
    });
    await Promise.all(waiting);
  }
  let last = -1, empty = 0;
  for (let i = first; i < end; i++) {
    signal.throwIfAborted();
    // With a stride, a few empty slots in a row are fine. They're filled in from both sides.
    if (frames[i]) { empty = 0; continue; }
    if (++empty < stride * 2 - 1 && i !== first && i !== end - 1) continue;
    empty = 0;
    await seek(video, at(i));
    // After a jump, the picture before was a different part of the swing, so settle on this one first.
    await track(i, i !== last + 1 || i === first ? SETTLE : looks);
    last = i;
  }
}

// Puts a pose in every slot that wasn't read, between the two that were.
function between(frames, from, step) {
  let before = -1;
  return frames.map((f, i) => {
    if (f) { before = i; return f; }
    const after = frames.findIndex((g, k) => k > i && g), t = from + (i + 0.5) * step;
    const a = frames[before]?.p, b = frames[after]?.p;
    return { t, p: a && b ? blend(a, b, (i - before) / (after - before)) : null };
  });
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
  // Cameras record at 60 frames a second at most, so those clips can be timed faster than slow motion.
  const fps = range.fps ?? await frameRate(video, range.from, edited ? 0.25 : 0.5);
  let { from, to } = range;

  if ((to - from) * fps > MAX_FRAMES) {
    const scan = new Array(SCAN_FRAMES).fill(null), step = (to - from) / SCAN_FRAMES;
    await pass(video, tracker, { from, step, fps, frames: scan, play }, (k) => k, (s, c, f) => report('scan', s, c, f), signal);
    const filled = fillGaps(scan);
    const m = findMoments(filled, { edited });
    const length = filled[m.finish].t - filled[m.setup].t;
    // A slow start is easy to miss in so few pictures, so this leaves room for one.
    from = Math.max(from, filled[m.setup].t - Math.max(0.5, length * 0.15, (filled[m.top].t - filled[m.setup].t) * 0.5));
    to = Math.min(to, filled[m.finish].t + Math.max(0.4, length * 0.8));
  }
  // Read about 30 pictures a second first. The downswing is over in a quarter of a second, so then
  // read every picture from the middle of the backswing to just after impact, unless slow motion
  // already spreads that over plenty of them. Those are all read again, so they come from one smooth pass.
  let step, stride, read, frames, moments;
  for (let again = false; ; again = true) {
    step = Math.max(1 / fps, (to - from) / MAX_FRAMES); stride = step < 1 / 45 ? 2 : 1;
    read = new Array(Math.max(1, Math.floor((to - from) / step))).fill(null);
    await pass(video, tracker, { from, step, fps, frames: read, stride, play }, (k) => k * (stride > 1 ? 0.7 : 1), (s, c, f) => report('track', s, c, f), signal);
    frames = fillGaps(between(read, from, step)); moments = findMoments(frames, { edited });
    if (moments.setupFound || again || from <= range.from) break;
    from = Math.max(range.from, 2 * from - frames[moments.top].t - 0.5); // the part that was picked starts after the swing does, so look further back once
  }
  const down = moments.impact - moments.top;
  if (down < DETAIL) {
    // While a clip plays, browsers now and then hand over the next picture under this one's time. In a short
    // downswing that matters, so there each picture is jumped to, which always gives the right one.
    // At normal speed the start of the backswing matters as much, so then it's from just before setup.
    const first = Math.max(0, down < EXACT ? moments.setup - Math.round(down * 0.6) : Math.round(moments.top - (moments.top - moments.setup) * 0.6)), end = Math.min(read.length, moments.impact + Math.max(6, Math.round(down * 0.5)));
    read.fill(null, first, end);
    await pass(video, tracker, { from, step, fps, frames: read, first, end, looks: CLOSE, play: play && down >= EXACT }, (k) => (stride > 1 ? 0.7 + k * 0.3 : 1), (s, c, f) => report('track', s, c, f), signal);
    frames = fillGaps(between(read, from, step));
    moments = findMoments(frames, { edited });
  }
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
