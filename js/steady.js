// Takes the twitching out of the drawn lines. The tracker reads every frame on its own, so points
// wobble even when the golfer is still, and jump when a hand or knee is hidden for a moment.
import { POINT, median, splitAtCuts } from './swing.js';

const KEPT = Object.values(POINT);
const SLOW = 0.45, FAST = 0.07; // how far to look either side, in downswings, for a still point and for a quick one
const PASSES = 3;
const LEEWAY = 0.6;       // the share of that movement a reading may be off by before it's doubted

// Fits a small curve (not a flat average, which would cut the corners off a swing) through the
// readings around each frame. Points the tracker wasn't sure of count for less, and readings that
// don't fit their neighbours count for almost nothing. travel is how far the point really moves per
// frame there: a quick hand can be well off the curve without being a mistake.
function fit(values, trust, reach, travel) {
  let out = values.slice();
  let doubt = null;
  for (let pass = 0; pass < PASSES; pass++) {
    out = values.map((_, i) => {
      const s = reach[i], r = Math.max(2, Math.ceil(s * 2.5));
      let w0 = 0, w1 = 0, w2 = 0, w3 = 0, w4 = 0, y0 = 0, y1 = 0, y2 = 0;
      for (let j = Math.max(0, i - r); j <= Math.min(values.length - 1, i + r); j++) {
        const d = (j - i) / s, w = Math.exp(-d * d / 2) * trust[j] * (doubt ? doubt[j] : 1);
        w0 += w; w1 += w * d; w2 += w * d * d; w3 += w * d ** 3; w4 += w * d ** 4;
        y0 += w * values[j]; y1 += w * d * values[j]; y2 += w * d * d * values[j];
      }
      const a = w2 * w4 - w3 * w3, b = w1 * w4 - w2 * w3, c = w1 * w3 - w2 * w2, det = w0 * a - w1 * b + w2 * c;
      return det > 1e-6 * w0 ** 3 ? (y0 * a - y1 * b + y2 * c) / det : y0 / w0;
    });
    const miss = values.map((v, i) => Math.abs(v - out[i])), usual = median(miss) * 6 + 1e-5;
    doubt = miss.map((m, i) => Math.max(0.02, 1 - Math.min(1, m / (usual + (travel ? travel[i] * LEEWAY : 0))) ** 2) ** 2);
  }
  return out;
}

// frames as tracked, moments as found. Returns the same frames with calmer points, for drawing.
// edited: false skips the search for cuts, for video straight from the camera.
export function steady(frames, moments, { edited = true } = {}) {
  const span = Math.max(3, moments.impact - moments.top);
  const parts = edited ? splitAtCuts(frames) : [[0, frames.length - 1]]; // never blend across a cut
  frames = joinHands(frames, moments);
  return parts.flatMap(([a, b]) => (b - a < 4 ? frames.slice(a, b + 1) : steadyPart(unswap(frames.slice(a, b + 1)), span)));
}

const torsoOf = (frames) => median(frames.map(({ p }) => Math.hypot(p[11].x + p[12].x - p[23].x - p[24].x, p[11].y + p[12].y - p[23].y - p[24].y) / 2));

// Both hands are on the club from setup to finish. When the wrists read far apart, one is wrong,
// often because it's hidden behind the head or the other arm, so it's moved to the one that's right:
// the one the tracker is surer of and that is closer to where the hands just were.
function joinHands(frames, { setup, finish }) {
  const torso = torsoOf(frames);
  const { leftWrist: l, rightWrist: r } = POINT;
  let last = null;
  return frames.map((f, i) => {
    if (i < setup || i > finish) return f;
    const a = f.p[l], b = f.p[r], gap = Math.hypot(a.x - b.x, a.y - b.y) / torso;
    const score = (q) => q.v - (last ? Math.hypot(q.x - last.x, q.y - last.y) / torso : 0);
    const share = Math.min(1, Math.max(0, (gap - 0.2) / 0.2)); // eases in, so the fix isn't a jump itself
    if (!share) { last = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; return f; }
    const [good, bad] = score(a) >= score(b) ? [a, r] : [b, l];
    last = good;
    const p = f.p.slice(), q = p[bad];
    p[bad] = { x: q.x + (good.x - q.x) * share, y: q.y + (good.y - q.y) * share, v: good.v };
    return { t: f.t, p };
  });
}

// As the body turns through, the tracker can take the left side for the right for a few frames. Feet
// can't trade places in an instant, so when they seem to, the sides are put back the right way round.
const SIDES = [['leftAnkle', 'rightAnkle'], ['leftKnee', 'rightKnee'], ['leftHip', 'rightHip'], ['leftShoulder', 'rightShoulder'], ['leftElbow', 'rightElbow'], ['leftWrist', 'rightWrist']].map((pair) => pair.map((k) => POINT[k]));
const LOOK_BACK = 5, TRADED = 0.5; // frames to compare with, and how much closer (in torso lengths, both feet) trading must be
export function unswap(frames) {
  const torso = torsoOf(frames), done = [];
  const better = (p, [l, r]) => { // how much closer to the last few frames the two points are when traded
    const was = (j) => ({ x: median(done.slice(-LOOK_BACK).map((f) => f.p[j].x)), y: median(done.slice(-LOOK_BACK).map((f) => f.p[j].y)) });
    const a = was(l), b = was(r), off = (q, o) => Math.hypot(q.x - o.x, q.y - o.y);
    return (off(p[l], a) + off(p[r], b) - off(p[l], b) - off(p[r], a)) / torso;
  };
  for (const f of frames) {
    if (done.length < LOOK_BACK || better(f.p, SIDES[0]) < TRADED) { done.push(f); continue; }
    const p = f.p.slice();
    for (const [l, r] of SIDES) if (better(f.p, [l, r]) > 0) [p[l], p[r]] = [p[r], p[l]];
    done.push({ t: f.t, p });
  }
  return done;
}

function steadyPart(frames, span) {
  const n = frames.length;
  const torso = torsoOf(frames);
  const calm = frames.map((f) => ({ t: f.t, p: f.p.slice() }));
  for (const j of KEPT) {
    const x = frames.map((f) => f.p[j].x), y = frames.map((f) => f.p[j].y), trust = frames.map((f) => 0.05 + f.p[j].v ** 2);
    // How far the point travels in the time of a downswing decides how much it can be calmed.
    const even = new Array(n).fill(Math.max(1, span * 0.15)), gx = fit(x, trust, even), gy = fit(y, trust, even), k = Math.max(1, Math.round(span * 0.15));
    const pace = gx.map((_, i) => { const a = Math.max(0, i - k), b = Math.min(n - 1, i + k); return Math.hypot(gx[b] - gx[a], gy[b] - gy[a]) / (b - a) * span / torso; });
    const reach = pace.map((_, i) => {
      const most = Math.max(...pace.slice(Math.max(0, i - 2 * k), i + 2 * k + 1));
      return Math.max(0.8, span * (FAST + (SLOW - FAST) / (1 + (most / 0.25) ** 2)));
    });
    const travel = pace.map((v) => v * torso / span);
    const sx = fit(x, trust, reach, travel), sy = fit(y, trust, reach, travel);
    for (let i = 0; i < n; i++) calm[i].p[j] = { x: sx[i], y: sy[i], v: frames[i].p[j].v };
  }
  return calm;
}

// The same idea for the live preview, where the next frames aren't known yet. Each point follows
// its readings lazily while it's slow and closely while it's quick (a "one euro" filter), so a still
// golfer looks still and a swing doesn't lag. Returns a function: give it each reading, get what to draw.
const EASE = 0.5, QUICKEN = 4;       // lower EASE is calmer at rest, higher QUICKEN keeps up better
const SENSE = 3;                      // how quickly a change of speed is noticed
const HOLD = 0.12;                   // seconds to keep showing the body when it isn't found
export function follow() {
  let held = null, seen = 0; // held: what was drawn last (p), and each point's position and speed (at)
  const pull = (cutoff, dt) => 1 / (1 + 1 / (2 * Math.PI * cutoff * dt));
  return (p, t) => {
    if (!p) { if (held && t - seen > HOLD) held = null; return held?.p ?? null; }
    const dt = t - seen;
    seen = t;
    const torso = torsoOf([{ p }]) || 0.2;
    if (!held || dt > 0.5 || dt <= 0) { held = { p, at: p.map((q) => ({ x: q.x, y: q.y, vx: 0, vy: 0 })) }; return p; }
    const { leftWrist: l, rightWrist: r } = POINT;
    const out = p.slice();
    for (const j of KEPT) {
      let q = p[j];
      // One hand hidden and the other clear, both near the club a moment ago: trust the clear one.
      const other = j === l ? r : j === r ? l : -1;
      if (other >= 0 && q.v < 0.5 && p[other].v > 0.7 && Math.hypot(q.x - p[other].x, q.y - p[other].y) > torso * 0.35 && Math.hypot(held.p[l].x - held.p[r].x, held.p[l].y - held.p[r].y) < torso * 0.4) q = p[other];
      // Speed keeps its direction, so a wobble back and forth cancels out and doesn't count as moving.
      const h = held.at[j], settle = pull(SENSE, dt);
      h.vx += ((q.x - h.x) / dt / torso - h.vx) * settle; h.vy += ((q.y - h.y) / dt / torso - h.vy) * settle;
      const k = pull((EASE + QUICKEN * Math.hypot(h.vx, h.vy)) * (0.4 + 0.6 * q.v), dt);
      h.x += (q.x - h.x) * k; h.y += (q.y - h.y) * k;
      out[j] = { x: h.x, y: h.y, v: q.v };
    }
    held.p = out;
    return out;
  };
}
