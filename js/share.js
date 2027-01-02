// Makes a new video of the swing with the lines drawn into it, by playing it and recording a canvas.
import { TYPES } from './live.js';
import { seek } from './pose.js';

const LONG_SIDE = 1280;

// paint(ctx, width, height, time) draws the lines for one moment. lean turns the picture by that many degrees.
// Returns the finished video.
export async function videoWithLines({ video, lean = 0, from, to, rate, paint, report, signal }) {
  const canvas = document.createElement('canvas');
  const scale = Math.min(1, LONG_SIDE / Math.max(video.videoWidth, video.videoHeight));
  // Encoders want even sizes.
  canvas.width = Math.round(video.videoWidth * scale / 2) * 2; canvas.height = Math.round(video.videoHeight * scale / 2) * 2;
  const mimeType = window.MediaRecorder && canvas.captureStream && TYPES.find((t) => MediaRecorder.isTypeSupported(t));
  if (!mimeType) throw Object.assign(new Error('record'), { code: 'no-export' });
  const ctx = canvas.getContext('2d');
  const draw = (t) => {
    const { width, height } = canvas;
    ctx.save();
    if (lean) { ctx.fillStyle = '#000'; ctx.fillRect(0, 0, width, height); ctx.translate(width / 2, height / 2); ctx.rotate(lean * Math.PI / 180); ctx.translate(-width / 2, -height / 2); }
    ctx.drawImage(video, 0, 0, width, height);
    ctx.restore();
    paint(ctx, canvas.width, canvas.height, t); report((t - from) / (to - from), canvas);
  };

  await seek(video, from);
  signal.throwIfAborted();
  draw(from);
  const stream = canvas.captureStream(30), recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 8_000_000 }), parts = [];
  recorder.ondataavailable = (e) => { if (e.data.size) parts.push(e.data); };
  const stopped = new Promise((resolve) => { recorder.onstop = resolve; });
  recorder.start();
  const wasRate = video.playbackRate;
  try {
    video.playbackRate = rate;
    await video.play();
    await new Promise((resolve, reject) => {
      let last = from, moved = performance.now(), pushed = false;
      const next = () => (video.requestVideoFrameCallback ? video.requestVideoFrameCallback(step) : requestAnimationFrame(() => step(0, { mediaTime: video.currentTime })));
      const watch = setInterval(() => {
        if (signal.aborted) finish(reject, signal.reason);
        else if (video.ended) finish(resolve);
        else if (performance.now() - moved > 6000) finish(reject, new Error('stalled'));
        else if (performance.now() - moved > 2000 && !pushed) { pushed = true; video.currentTime = last; video.play().catch(() => {}); } // a busy device can get stuck, and asking again frees it
      }, 100);
      let over = false;
      const finish = (fn, arg) => { over = true; clearInterval(watch); fn(arg); };
      const step = (_, { mediaTime }) => {
        if (over) return;
        if (mediaTime !== last) { last = mediaTime; moved = performance.now(); pushed = false; }
        draw(Math.min(mediaTime, to));
        if (mediaTime >= to) finish(resolve); else next();
      };
      next();
    });
    await new Promise((r) => setTimeout(r, 300)); // lets the last picture be recorded
  } finally {
    video.pause();
    video.playbackRate = wasRate;
    if (recorder.state !== 'inactive') recorder.stop();
    await stopped;
    for (const track of stream.getTracks()) track.stop();
  }
  return new Blob(parts, { type: recorder.mimeType || mimeType });
}
