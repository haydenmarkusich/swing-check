// Draws the tracked body and head rings. h is the height of the canvas in pixels.
import { POINT } from './swing.js';

const LEFT = [[POINT.leftShoulder, POINT.leftElbow], [POINT.leftElbow, POINT.leftWrist], [POINT.leftHip, POINT.leftKnee], [POINT.leftKnee, POINT.leftAnkle]];
const RIGHT = LEFT.map(([a, b]) => [a + 1, b + 1]); // right-side points come straight after left ones
const TRUNK = [[POINT.leftShoulder, POINT.rightShoulder], [POINT.leftHip, POINT.rightHip], [POINT.leftShoulder, POINT.leftHip], [POINT.rightShoulder, POINT.rightHip]];

// weight: how thick the lines are. Small pictures need thicker ones.
export function skeleton(ctx, p, h, leadIsLeft, weight = 1) {
  const line = (pairs, color) => {
    ctx.beginPath();
    for (const [a, b] of pairs) { ctx.moveTo(p[a].x * h, p[a].y * h); ctx.lineTo(p[b].x * h, p[b].y * h); }
    ctx.strokeStyle = 'rgb(0 0 0 / .4)'; ctx.lineWidth = h * 0.009 * weight; ctx.stroke();
    ctx.strokeStyle = color; ctx.lineWidth = h * 0.005 * weight; ctx.stroke();
  };
  ctx.lineCap = ctx.lineJoin = 'round';
  line(TRUNK, '#ffffff');
  line(leadIsLeft ? RIGHT : LEFT, '#5cc8ff');
  line(leadIsLeft ? LEFT : RIGHT, '#ff8a3d');
  ctx.fillStyle = '#ffffff';
  for (const j of new Set([...LEFT, ...RIGHT].flat())) { ctx.beginPath(); ctx.arc(p[j].x * h, p[j].y * h, h * 0.0045 * Math.min(2, weight), 0, Math.PI * 2); ctx.fill(); }
}

const headOf = (p) => ({ x: (p[POINT.leftEar].x + p[POINT.rightEar].x) / 2, y: (p[POINT.leftEar].y + p[POINT.rightEar].y) / 2 });

// Side view: dashed lines showing the body's tilt at setup, and how far forward the hips were.
export function setupLines(ctx, start, h) {
  const mid = (a, b) => ({ x: (start[a].x + start[b].x) / 2 * h, y: (start[a].y + start[b].y) / 2 * h });
  const hip = mid(POINT.leftHip, POINT.rightHip), top = mid(POINT.leftShoulder, POINT.rightShoulder), feet = mid(POINT.leftAnkle, POINT.rightAnkle);
  ctx.lineWidth = h * 0.0035; ctx.strokeStyle = '#ffe08a'; ctx.setLineDash([h * 0.012, h * 0.01]);
  ctx.beginPath();
  ctx.moveTo(hip.x, hip.y); ctx.lineTo(hip.x + (top.x - hip.x) * 1.35, hip.y + (top.y - hip.y) * 1.35);
  ctx.moveTo(hip.x, hip.y); ctx.lineTo(hip.x, feet.y);
  ctx.stroke();
  ctx.setLineDash([]);
}

// Side view: where the hands went back (green) and came down (pink). The whole way is faint, and the part up to
// frame `at` is solid, so it grows as the swing plays.
export const BACK_COLOR = '#6ff0b0', DOWN_COLOR = '#ff6fae';
export function handTrail(ctx, { x, y, setup, peak, impact }, at, h) {
  const stroke = (a, b, color, width) => {
    if (b <= a) return;
    ctx.beginPath(); ctx.moveTo(x[a] * h, y[a] * h);
    for (let i = a + 1; i <= b; i++) ctx.lineTo(x[i] * h, y[i] * h);
    ctx.strokeStyle = color; ctx.lineWidth = h * width; ctx.stroke();
  };
  ctx.lineCap = ctx.lineJoin = 'round';
  for (const [a, b, color] of [[setup, peak, BACK_COLOR], [peak, impact, DOWN_COLOR]]) {
    ctx.globalAlpha = 0.4; stroke(a, b, color, 0.003);
    ctx.globalAlpha = 1; stroke(a, Math.min(b, at), 'rgb(0 0 0 / .4)', 0.0085); stroke(a, Math.min(b, at), color, 0.0045);
  }
}

// Side view in slow motion: the club, wherever it was seen clearly. marks come from club.js.
export const CLUB_COLOR = '#ffe600';
export function clubLine(ctx, marks, t, h) {
  const n = marks.findLastIndex((m) => m.t <= t), a = marks[n], b = marks[n + 1];
  if (!a?.sure || !b?.sure) return;
  const k = (t - a.t) / (b.t - a.t), at = (i) => [(a.p[i].x + (b.p[i].x - a.p[i].x) * k) * h, (a.p[i].y + (b.p[i].y - a.p[i].y) * k) * h];
  ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(...at(0)); ctx.lineTo(...at(1));
  ctx.strokeStyle = 'rgb(0 0 0 / .4)'; ctx.lineWidth = h * 0.0085; ctx.stroke();
  ctx.strokeStyle = CLUB_COLOR; ctx.lineWidth = h * 0.0045; ctx.stroke();
}
// A dashed line from the hands to the ball, which the club should point along on the way down.
export function ballLine(ctx, marks, ball, t, h) {
  const n = marks.findLastIndex((m) => m.t <= t), at = marks[Math.max(0, n)].p[0];
  ctx.beginPath(); ctx.moveTo(at.x * h, at.y * h); ctx.lineTo(ball.x * h, ball.y * h);
  ctx.strokeStyle = CLUB_COLOR; ctx.lineWidth = h * 0.0025; ctx.setLineDash([h * 0.008, h * 0.01]); ctx.globalAlpha = 0.8; ctx.stroke();
  ctx.setLineDash([]); ctx.globalAlpha = 1;
}

// Plain rings for the heads, for when there's no picture to see them in.
export function head(ctx, p, r, h, weight = 1) {
  const q = headOf(p);
  ctx.strokeStyle = '#ffffff'; ctx.lineWidth = h * 0.005 * weight;
  ctx.beginPath(); ctx.arc(q.x * h, q.y * h, r * h, 0, Math.PI * 2); ctx.stroke();
}

// A pro's body: one wide soft line, so it can't be mistaken for the golfer's own.
export const PRO_COLOR = '#b79bff';
export function ghost(ctx, p, r, h) {
  const q = headOf(p);
  ctx.lineCap = ctx.lineJoin = 'round';
  ctx.beginPath();
  for (const [a, b] of [...TRUNK, ...LEFT, ...RIGHT]) { ctx.moveTo(p[a].x * h, p[a].y * h); ctx.lineTo(p[b].x * h, p[b].y * h); }
  ctx.moveTo((q.x + r) * h, q.y * h); ctx.arc(q.x * h, q.y * h, r * h, 0, Math.PI * 2);
  ctx.globalAlpha = 0.8; ctx.strokeStyle = PRO_COLOR; ctx.lineWidth = h * 0.011; ctx.stroke();
  ctx.globalAlpha = 1;
}

// A faint grid, for lining up a leaning video with something that's really upright or level.
export function grid(ctx, w, h) {
  const gap = Math.min(w, h) / 6;
  ctx.beginPath();
  for (let x = w / 2 % gap; x < w; x += gap) { ctx.moveTo(x, 0); ctx.lineTo(x, h); }
  for (let y = h / 2 % gap; y < h; y += gap) { ctx.moveTo(0, y); ctx.lineTo(w, y); }
  ctx.strokeStyle = 'rgb(0 0 0 / .45)'; ctx.lineWidth = h * 0.004; ctx.stroke();
  ctx.strokeStyle = 'rgb(255 224 138 / .9)'; ctx.lineWidth = h * 0.0018; ctx.stroke();
}

// A dashed ring where the head started and a solid ring where it is now.
export function headRings(ctx, start, now, shoulders, h) {
  ctx.lineWidth = h * 0.0035; ctx.strokeStyle = '#ffffff';
  for (const [p, dash] of [[start, [h * 0.012, h * 0.01]], [now, []]]) {
    const q = headOf(p);
    ctx.setLineDash(dash); ctx.beginPath(); ctx.arc(q.x * h, q.y * h, shoulders * 0.42 * h, 0, Math.PI * 2); ctx.stroke();
  }
  ctx.setLineDash([]);
}
