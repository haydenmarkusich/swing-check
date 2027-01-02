// Follows the club in a slow-motion video from the side: the shaft is a thin straight line that starts at the hands.
// Every picture offers a score for each direction, and the run of directions that fits the whole swing best is used.
import { seek } from './pose.js';
import { POINT, median } from './swing.js';

const TURN = 2, WAYS = 360 / TURN;  // degrees between the directions that are tried
const LONG_SIDE = 1280;             // a shaft is only a few pixels wide, so this needs a larger picture than the body does
const START = 0.12, REACH = 2.3;    // where along the shaft to look, in torso lengths from the hands
const MOST = 30, LEAST = 5;         // brightness: what a single spot can add, and what it has to beat
const SURE = 6, LONG = 0.8;         // the score and the length (in torso lengths) that make a line surely the club
const FAR = 7;                      // pictures away that count as far
const QUICK = 900;                  // the most degrees the shaft turns over the time of one downswing
const ENOUGH = 24;                  // pictures of the downswing. With fewer, the club is a blur

// Is this a video the club can be followed in? fps: pictures a second in the video.
export const canFollow = ({ frames, moments, fps }, view) => view === 'side' && (frames[moments.impact].t - frames[moments.top].t) * fps >= ENOUGH;

// How much each direction from the hand looks like a shaft. gray, near, far: pictures as brightness, w wide. near are from just before
// and after, and far from longer before and after: something that was already there then is a fence or a tree, not the club.
// Returns { score, reach, off } for every direction. reach is how long the line is, and off how far beside the hand it starts, in pixels.
export function shaftScores(gray, w, h, hand, torso, { near = [], far = [], elbows = [], allowed = null } = {}) {
  const at = (I, x, y) => {
    const a = Math.floor(x), b = Math.floor(y);
    if (a < 0 || b < 0 || a >= w - 1 || b >= h - 1) return NaN;
    const fx = x - a, fy = y - b, i = b * w + a;
    return (I[i] * (1 - fx) + I[i + 1] * fx) * (1 - fy) + (I[i + w] * (1 - fx) + I[i + w + 1] * fx) * fy;
  };
  const score = new Float32Array(WAYS), reach = new Float32Array(WAYS), off = new Float32Array(WAYS);
  const moved = (others, c, x, y) => { // 0 when this spot looks the same in any of them, 1 when it's different in all
    let least = 12;
    for (const I of others) least = Math.min(least, Math.abs(c - at(I, x, y)) || 0);
    return least / 12;
  };
  const side = Math.max(2.5, torso * 0.03), step = Math.max(1, torso * 0.01), steps = Math.floor((REACH - START) * torso / step);
  for (let a = 0; a < WAYS; a++) {
    for (const beside of [-0.1, -0.05, 0, 0.05, 0.1]) for (const lean of [-1, 0, 1]) { // the hands aren't read exactly
      const turn = (a + lean / 3) * TURN * Math.PI / 180, ux = Math.cos(turn), uy = Math.sin(turn);
      const x0 = hand.x - uy * beside * torso, y0 = hand.y + ux * beside * torso;
      let sum = 0, top = 0, end = 0;
      for (let s = 0; s < steps; s++) {
        const r = START * torso + s * step, x = x0 + ux * r, y = y0 + uy * r;
        const c = at(gray, x, y), l = c - at(gray, x - uy * side, y + ux * side), m = c - at(gray, x + uy * side, y - ux * side);
        if (Number.isNaN(l + m)) break;
        let v = l * m > 0 ? Math.min(Math.abs(l), Math.abs(m)) : 0; // brighter, or darker, than both sides of it
        if (v) v *= (0.3 + 0.7 * moved(near, c, x, y)) * (0.1 + 0.9 * moved(far, c, x, y));
        sum += Math.min(v, MOST) - LEAST;
        if (sum > top) { top = sum; end = r; }
        if (sum < top - 2.6 * torso / step) break; // a long gap ends it
      }
      top *= step / torso;
      if (top > score[a]) { score[a] = top; reach[a] = end; off[a] = beside * torso; }
    }
  }
  // A line along the forearm is only the club if it goes on well past the elbow.
  for (const e of elbows) {
    const way = Math.atan2(e.y - hand.y, e.x - hand.x) * 180 / Math.PI, arm = Math.hypot(e.y - hand.y, e.x - hand.x);
    for (let a = 0; a < WAYS; a++) {
      const d = Math.abs((a * TURN - way + 540) % 360 - 180);
      if (d < 40 && reach[a] < arm + torso * 0.55) score[a] *= d < 25 ? 0 : (d - 25) / 15;
    }
  }
  if (allowed) for (let a = 0; a < WAYS; a++) score[a] *= allowed(a * TURN, reach[a] / torso);
  return { score, reach, off };
}

// The run of directions that fits all the pictures best. gaps[i]: the time since the picture before, in downswings.
export function bestRun(scores, gaps) {
  let cost = Array.from(scores[0], (s) => -s);
  const came = [null];
  for (let i = 1; i < scores.length; i++) {
    const next = new Array(WAYS).fill(Infinity), from = new Int16Array(WAYS), room = Math.min(WAYS / 2, Math.max(3, Math.ceil(QUICK * gaps[i] / TURN)));
    for (let a = 0; a < WAYS; a++) for (let d = -room; d <= room; d++) {
      const b = (a + d + WAYS) % WAYS, c = cost[b] + 0.02 * Math.abs(d) / Math.sqrt(room);
      if (c < next[a]) { next[a] = c; from[a] = b; }
    }
    for (let a = 0; a < WAYS; a++) next[a] -= scores[i][a];
    came.push(from); cost = next;
  }
  const run = [];
  for (let i = scores.length - 1, a = cost.indexOf(Math.min(...cost)); i >= 0; a = came[i]?.[a], i--) run[i] = a;
  return run;
}

// From the side the club points down at the ball or up behind the golfer. In between it points along the camera's view and
// looks short. facing: 1 when the ball is on the right of the picture. up: how high the hands are, in torso lengths above setup.
const likely = (facing, up) => (deg, long) => {
  const d = facing > 0 ? deg : (540 - deg) % 360, low = d >= 20 && d <= 100, high = d >= 195 && d <= 305;
  return (up < 0.3 ? low : up < 0.6 ? low || high : high) ? 1 : long < 0.7 ? 0.6 : 0.1;
};

// Looks through the swing and returns where the club is: [{ t, p: [hands, end of the shaft], sure }]. p is like the body points in swing.js.
export async function followClub(video, { frames, calm, moments }, { facing, shoulders, viewRatio }, report, signal) {
  const { setup, top, impact } = moments, span = impact - top, pick = new Set();
  const spread = (a, b, n) => { for (let i = 0; i <= n; i++) pick.add(Math.min(frames.length - 1, Math.max(0, Math.round(a + (b - a) * i / n)))); };
  spread(setup - span * 0.3, setup, 2); spread(setup, top, 18); spread(top, top + span * 0.3, 7); spread(top + span * 0.3, top + span * 0.85, 26); spread(impact - span * 0.1, impact + span * 0.15, 6);
  const at = [...pick].sort((a, b) => a - b);

  const scale = Math.min(1, LONG_SIDE / Math.max(video.videoWidth, video.videoHeight));
  const w = Math.round(video.videoWidth * scale), h = Math.round(video.videoHeight * scale), torso = shoulders / viewRatio * h;
  const canvas = Object.assign(document.createElement('canvas'), { width: w, height: h }), ctx = canvas.getContext('2d', { willReadFrequently: true });
  const point = (i, j) => ({ x: calm[i].p[j].x * h, y: calm[i].p[j].y * h });
  const hand = (i) => { const a = point(i, POINT.leftWrist), b = point(i, POINT.rightWrist); return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; };
  const low = median(at.slice(0, 3).map((i) => hand(i).y)), pictures = [], found = [];
  const look = (n) => { // once the pictures around it are in
    const i = at[n], from = hand(i);
    found[n] = { from, ...shaftScores(pictures[n], w, h, from, torso, {
      near: [pictures[n - 2], pictures[n + 2]].filter(Boolean), far: [pictures[n - FAR], pictures[n + FAR]].filter(Boolean),
      elbows: [point(i, POINT.leftElbow), point(i, POINT.rightElbow)], allowed: likely(facing, (low - from.y) / torso) }) };
    pictures[n - FAR] = null;
  };
  for (let n = 0; n < at.length; n++) {
    await seek(video, frames[at[n]].t);
    signal.throwIfAborted();
    ctx.drawImage(video, 0, 0, w, h);
    const d = ctx.getImageData(0, 0, w, h).data, gray = pictures[n] = new Uint8Array(w * h);
    for (let j = 0; j < gray.length; j++) gray[j] = d[j * 4] * 0.3 + d[j * 4 + 1] * 0.59 + d[j * 4 + 2] * 0.11;
    if (n >= FAR) look(n - FAR);
    report((n + 1) / at.length, canvas, calm[at[n]]);
  }
  for (let n = Math.max(0, at.length - FAR); n < at.length; n++) look(n);

  const down = frames[impact].t - frames[top].t;
  const run = bestRun(found.map((f) => f.score), at.map((i, n) => (n ? (frames[i].t - frames[at[n - 1]].t) / down : 0)));
  // At setup the whole shaft shows, so a line longer than that has run on into the background.
  const whole = median([0, 1, 2, 3].map((n) => found[n].reach[run[n]])) * 1.05;
  return at.map((i, n) => {
    const a = run[n], { from, score, reach, off } = found[n], turn = a * TURN * Math.PI / 180, ux = Math.cos(turn), uy = Math.sin(turn);
    const x = from.x - uy * off[a], y = from.y + ux * off[a], long = Math.min(reach[a], whole);
    return { t: frames[i].t, sure: score[a] >= SURE && reach[a] >= torso * LONG, p: [{ x: x / h, y: y / h }, { x: (x + ux * long) / h, y: (y + uy * long) / h }] };
  });
}
