// Kept swings drawn as moving lines, with the path of the hands behind them. Used where there's no video.
import { POINT } from './swing.js';
import { skeleton, head } from './draw.js';
import { MARKS, LAST, poseAt } from './lines.js';

const SIZE = 0.6, FLOOR = 0.92;     // body length and where the feet are, in canvas heights
const TRAIL = 26;                   // how many poses back the hand path is still visible
const REST = 1.2;                   // seconds of standing still between swings
const LENGTHS = [2.4, 0.8, 0.9, 1]; // seconds to the top, to impact, to the finish, and after it

const hands = (p) => ({ x: (p[POINT.leftWrist].x + p[POINT.rightWrist].x) / 2, y: (p[POINT.leftWrist].y + p[POINT.rightWrist].y) / 2 });

function draw(canvas, kept, at, trail = TRAIL, weight = 2.2) {
  const ctx = canvas.getContext('2d'), { width, height: h } = canvas, place = { x: width / h / 2, y: FLOOR, size: SIZE };
  ctx.clearRect(0, 0, width, h);
  ctx.lineCap = 'butt';
  for (let i = Math.max(0, at - trail); i < at; i += 0.5) {
    const a = hands(poseAt(kept, i, place)), b = hands(poseAt(kept, Math.min(at, i + 0.5), place));
    ctx.beginPath(); ctx.moveTo(a.x * h, a.y * h); ctx.lineTo(b.x * h, b.y * h);
    ctx.globalAlpha = 0.7 * (1 - (at - i) / (trail + 1)); ctx.strokeStyle = '#ffd9a8'; ctx.lineWidth = h * 0.006 * weight; ctx.stroke();
  }
  ctx.globalAlpha = 1;
  const p = poseAt(kept, at, place);
  skeleton(ctx, p, h, true, weight);
  head(ctx, p, SIZE * 0.085, h, weight);
}

// One small still picture of a swing: the top, with the path the hands took to get there.
export function thumb(kept) {
  const canvas = Object.assign(document.createElement('canvas'), { width: 132, height: 156, className: 'thumb' });
  canvas.setAttribute('aria-hidden', 'true');
  if (kept) draw(canvas, kept, MARKS[1], 24, 5);
  return canvas;
}

let playing = 0; // only the newest figure moves

// Plays a swing over and over for as long as the canvas is on screen.
export function play(canvas, kept) {
  const mine = ++playing, ratio = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(canvas.clientWidth * ratio); canvas.height = Math.round(canvas.clientHeight * ratio);
  if (!canvas.width) return;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return draw(canvas, kept, MARKS[2], 40);
  const starts = LENGTHS.map((_, k) => LENGTHS.slice(0, k).reduce((a, b) => a + b, 0)), total = starts.at(-1) + LENGTHS.at(-1);
  const began = performance.now();
  const step = (now) => {
    if (mine !== playing || !canvas.isConnected || !canvas.offsetParent) return;
    const t = Math.max(0, (now - began) / 1000 % (total + REST) - REST), k = starts.findLastIndex((s) => t >= s);
    draw(canvas, kept, Math.min(LAST, MARKS[k] + ((MARKS[k + 1] ?? LAST) - MARKS[k]) * Math.min(1, (t - starts[k]) / LENGTHS[k])));
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}
export const stopFigure = () => { playing++; };
