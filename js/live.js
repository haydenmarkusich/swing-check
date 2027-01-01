// Records from the camera, watches for a finished swing, and hands back the clip.
import { loadTracker } from './tracker.js';
import { trackLive } from './pose.js';
import { finishedSwing, framing } from './swing.js';
import { skeleton } from './draw.js';
import { follow } from './steady.js';

const WATCH = 6;       // seconds of movement kept for spotting a swing
const RESTART = 20;    // start a fresh recording after this long without a swing
const MANUAL = 12;     // seconds checked when recording is stopped by hand
const LEANS = 4, LEVEL = 3; // degrees: warn from the first, and stop warning under the second

export const TYPES = ['video/mp4;codecs=avc1.640028', 'video/mp4;codecs=avc1.42E01F', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];

function startRecorder(stream) {
  const mimeType = TYPES.find((t) => MediaRecorder.isTypeSupported(t));
  const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 10_000_000 });
  const parts = [];
  const began = performance.now() / 1000;
  recorder.ondataavailable = (e) => { if (e.data.size) parts.push(e.data); };
  recorder.start();
  return {
    began,
    stop: () => new Promise((resolve) => {
      const done = () => resolve(new Blob(parts, { type: recorder.mimeType || mimeType }));
      if (recorder.state === 'inactive') return done();
      recorder.onstop = done;
      recorder.stop();
    }),
  };
}

const nextFrame = (video) => new Promise((resolve) => {
  const timer = setTimeout(resolve, 400);
  const go = () => { clearTimeout(timer); resolve(); };
  if (video.requestVideoFrameCallback) video.requestVideoFrameCallback(go); else requestAnimationFrame(go);
});

// facing: 'environment' (back camera) or 'user' (front camera). Returns { stream, close }.
export async function openCamera(facing) {
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) throw Object.assign(new Error('camera'), { code: 'no-camera' });
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: facing, width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 60 } },
    });
  } catch (e) {
    throw Object.assign(e, { code: e.name === 'NotAllowedError' ? 'camera-blocked' : e.name === 'NotReadableError' ? 'camera-busy' : 'no-camera' });
  }
  const lock = await navigator.wakeLock?.request('screen').catch(() => null); // keep the screen on
  return { stream, close() { lock?.release().catch(() => {}); for (const track of stream.getTracks()) track.stop(); } };
}

// Records one swing from an open camera. onStatus gets 'loading', 'swing', 'tilt-side' or one of the
// framing() answers. lean() gives the phone's lean in degrees, or null if it can't tell.
// Aborting `cancel` throws. Aborting `stop` ends the recording and returns what there is.
// Returns { blob, last }: the clip, and how many seconds at its end hold the swing. It counts from
// the end because a busy phone can start recording late, but always stops when it's told to.
export async function recordSwing({ stream, video, canvas, onStatus, cancel, stop, lean }) {
  onStatus('loading');
  let recorder;
  try {
    cancel.throwIfAborted();
    if (video.srcObject !== stream) video.srcObject = stream;
    await video.play();
    const tracker = await loadTracker();
    cancel.throwIfAborted();

    recorder = startRecorder(stream);
    const small = document.createElement('canvas'), ctx = canvas.getContext('2d');
    const calm = follow(); // only for drawing: spotting the swing uses the readings as they are
    let frames = [], status = 'loading', next = null, since = 0, checked = 0;

    for (;;) {
      await nextFrame(video);
      cancel.throwIfAborted();
      if (!stream.active || stream.getVideoTracks()[0].readyState === 'ended') throw Object.assign(new Error('camera'), { code: 'camera-busy' });
      const now = performance.now() / 1000;
      if (stop.aborted) return { blob: await recorder.stop(), last: MANUAL };
      if (!video.videoWidth) continue;

      const p = await trackLive(tracker, video, small);
      frames.push({ t: now, p });
      while (now - frames[0].t > WATCH) frames.shift();

      if (canvas.width !== small.width || canvas.height !== small.height) { canvas.width = small.width; canvas.height = small.height; }
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const shown = calm(p, now);
      if (shown) skeleton(ctx, shown, canvas.height, true);

      // Only change the message once the new answer has held for a moment. While the arms are
      // moving the answer can flicker, and a flicker shouldn't be read out or beeped.
      const held = /^(ready|tilt)/.test(status) ? status : 'ready';
      let answer = framing(p, small.width / small.height) ?? held;
      if (answer === 'ready-side' && lean() > (status === 'tilt-side' ? LEVEL : LEANS)) answer = 'tilt-side';
      if (answer !== next) { next = answer; since = now; }
      if (next !== status && now - since > (next.startsWith('ready') ? 0.5 : 1)) { status = next; onStatus(status); }

      if (now - checked > 0.15 && frames.length > 20) {
        checked = now;
        const swing = finishedSwing(frames);
        if (swing) {
          const last = performance.now() / 1000 - swing.from + 0.8;
          const blob = await recorder.stop();
          onStatus('swing');
          return { blob, last };
        }
      }
      if (now - recorder.began > RESTART && still(frames, now)) {
        await recorder.stop();
        recorder = startRecorder(stream);
        frames = [];
      }
      await new Promise((r) => setTimeout(r, 4)); // let the page breathe
    }
  } finally {
    recorder?.stop();
    canvas.getContext('2d').clearRect(0, 0, canvas.width, canvas.height);
  }
}

// Safe to restart the recording: nobody there, or nothing has moved much for a second.
function still(frames, now) {
  const recent = frames.filter((f) => now - f.t < 1 && f.p);
  if (!recent.length) return true;
  const spread = (axis) => { const v = recent.map((f) => (f.p[15][axis] + f.p[16][axis]) / 2); return Math.max(...v) - Math.min(...v); };
  return spread('x') < 0.02 && spread('y') < 0.02;
}
