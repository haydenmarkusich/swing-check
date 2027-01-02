// Body lines that can be kept and compared: a whole swing as 77 poses, free of the golfer's size,
// position, speed and handedness. They can then be fitted over any other swing, whether they're
// from a pro (pro-data.js) or one of the golfer's own past swings (history.js).
import { POINT, MOMENTS, CLUBS, median, smooth, measure } from './swing.js';
import { VIEWS } from './advice.js';
import { DATA } from './pro-data.js';
import { steady } from './steady.js';

const KEPT = Object.values(POINT); // the points stored for every frame, in this order
const STEPS = [24, 20, 16, 16];    // samples from setup to top, to impact, to finish, and after it
export const MARKS = [0, 24, 44, 60]; // so this is where each moment sits
export const LAST = 76;
const REACH = 1.5;                 // body lengths from the feet up to a pro's raised hands, with some room
const TAIL = 2;                    // how long the part after the finish lasts, in downswings

export const PROS = DATA.map((d) => ({ ...d, label: `${d.name}, ${CLUBS[d.club].name.toLowerCase()}` }));

const far = (p, a, b) => Math.hypot(p[a].x - p[b].x, p[a].y - p[b].y);
const between = (p, a, b) => ({ x: (p[a].x + p[b].x) / 2, y: (p[a].y + p[b].y) / 2 });

// Where someone stands at setup, the space their swing takes up, and how long their body is, from the ankles up to the shoulders
// along the legs and back. That length is what makes a tall and a short golfer comparable.
export function standing(frames, setup) {
  const rest = frames.slice(Math.max(0, setup - 4), setup + 1).map(({ p }) => {
    const feet = between(p, POINT.leftAnkle, POINT.rightAnkle), hips = between(p, POINT.leftHip, POINT.rightHip), top = between(p, POINT.leftShoulder, POINT.rightShoulder);
    const leg = (side) => far(p, POINT.leftHip + side, POINT.leftKnee + side) + far(p, POINT.leftKnee + side, POINT.leftAnkle + side);
    return { x: feet.x, y: feet.y, size: Math.hypot(top.x - hips.x, top.y - hips.y) + (leg(0) + leg(1)) / 2 };
  });
  const mid = (key) => median(rest.map((r) => r[key]));
  const size = mid('size'), room = size * 0.18; // around the points, for the head
  const all = (c) => frames.flatMap(({ p }) => KEPT.map((j) => p[j][c])).sort((a, b) => a - b);
  const [xs, ys] = [all('x'), all('y')], edge = Math.floor(xs.length * 0.002); // leaves out a few stray points
  return { x: mid('x'), y: mid('y'), size, box: { left: xs[edge] - room, right: xs.at(-1 - edge) + room, top: Math.min(ys[edge] - room, mid('y') - size * REACH), bottom: ys.at(-1 - edge) + room } };
}

// 1 or -1: which way the golfer faces in the picture. A left-hander is a right-hander mirrored.
const way = (result) => (result.view === 'side' ? result.facing : result.target);

// The body points of a kept swing at one of its poses (fractions are blended), at a place and size.
export function poseAt(kept, at, place, flip = 1) {
  const i = Math.min(LAST - 1, Math.floor(at)), a = kept[i], b = kept[i + 1], p = [];
  KEPT.forEach((j, n) => {
    const v = (o) => (a[n * 2 + o] + (b[n * 2 + o] - a[n * 2 + o]) * (at - i)) / 1000 * place.size;
    p[j] = { x: place.x + v(0) * flip, y: place.y + v(1) };
  });
  return p;
}

// How big each part of a golfer is in a kept swing. Legs and back are as they look around setup. Shoulders and arms can
// point at the camera there, so theirs is nearly the longest they look on the way to impact.
export const spot = (pose, j) => { const n = KEPT.indexOf(j) * 2; return { x: pose[n], y: pose[n + 1] }; };
export const middle = (pose, j) => between({ a: spot(pose, j), b: spot(pose, j + 1) }, 'a', 'b'); // of a left point and its right one
const apart = (pose, j, k) => far({ a: spot(pose, j), b: spot(pose, k) }, 'a', 'b');
function build(kept) {
  const swing = kept.slice(0, MARKS[2] + 1), long = (f) => swing.map(f).sort((a, b) => a - b)[Math.floor(MARKS[2] * 0.9)];
  const tall = (low, high) => median(kept.slice(0, 5).map((pose) => far({ a: middle(pose, low), b: middle(pose, high) }, 'a', 'b')));
  return {
    legs: tall(POINT.leftAnkle, POINT.leftHip),
    back: tall(POINT.leftHip, POINT.leftShoulder),
    shoulders: long((pose) => apart(pose, POINT.leftShoulder, POINT.rightShoulder)),
    arms: long((pose) => [0, 1].reduce((sum, s) => sum + apart(pose, POINT.leftShoulder + s, POINT.leftElbow + s) + apart(pose, POINT.leftElbow + s, POINT.leftWrist + s), 0)),
  };
}

// A kept swing laid over another one. Every part gets the other golfer's length and keeps its own direction, and the
// whole body is put where the two overlap best from setup to impact. It's moved once, not pose by pose, so a sway or a
// dip still shows. What's left is the difference in the swing, not in the golfer.
export function sized(kept, like) {
  const a = build(kept), b = build(like);
  const k = Object.fromEntries(Object.keys(a).map((part) => [part, Math.min(1.4, Math.max(0.7, b[part] / a[part] || 1))]));
  const grow = (p, base, was, by) => ({ x: base.x + (p.x - was.x) * by, y: base.y + (p.y - was.y) * by }), zero = { x: 0, y: 0 };
  const out = kept.map((pose) => {
    const at = (j) => spot(pose, j), p = {}, sides = [0, 1];
    for (const j of [POINT.leftHip, POINT.leftKnee, POINT.leftAnkle]) for (const s of sides) p[j + s] = grow(at(j + s), zero, zero, k.legs);
    const chest = middle(pose, POINT.leftShoulder), top = grow(chest, between(p, POINT.leftHip, POINT.rightHip), middle(pose, POINT.leftHip), k.back);
    for (const s of sides) {
      p[POINT.leftEar + s] = grow(at(POINT.leftEar + s), top, chest, k.back);
      p[POINT.leftShoulder + s] = grow(at(POINT.leftShoulder + s), top, chest, k.shoulders);
      p[POINT.leftElbow + s] = grow(at(POINT.leftElbow + s), p[POINT.leftShoulder + s], at(POINT.leftShoulder + s), k.arms);
      p[POINT.leftWrist + s] = grow(at(POINT.leftWrist + s), p[POINT.leftElbow + s], at(POINT.leftElbow + s), k.arms);
    }
    // Wider or narrower shoulders would pull the hands apart, but they're both on the club.
    const hands = between(p, POINT.leftWrist, POINT.rightWrist), held = middle(pose, POINT.leftWrist);
    for (const s of sides) {
      const wrist = grow(at(POINT.leftWrist + s), hands, held, k.arms), was = p[POINT.leftWrist + s], elbow = p[POINT.leftElbow + s];
      p[POINT.leftElbow + s] = { x: elbow.x + (wrist.x - was.x) / 2, y: elbow.y + (wrist.y - was.y) / 2 };
      p[POINT.leftWrist + s] = wrist;
    }
    return KEPT.flatMap((j) => [p[j].x, p[j].y]);
  });
  const off = (c) => median(like.slice(0, MARKS[2] + 1).flatMap((pose, i) => [POINT.leftHip, POINT.leftShoulder].map((j) => middle(pose, j)[c] - middle(out[i], j)[c])));
  const move = [off('x'), off('y')];
  return out.map((pose) => pose.map((v, n) => v + move[n % 2]));
}

// The body points of a kept swing at time t of this swing, placed over this golfer.
export function fitted(kept, { frames, moments }, result, place, t) {
  const times = MOMENTS.map((m) => frames[moments[m]].t);
  let at = 0;
  if (t > times[3]) at = MARKS[3] + STEPS[3] * Math.min(1, (t - times[3]) / (TAIL * (times[2] - times[1])));
  else for (let k = 0; k < 3; k++) if (t > times[k]) at = MARKS[k] + STEPS[k] * Math.min(1, (t - times[k]) / (times[k + 1] - times[k]));
  return poseAt(kept, at, place, way(result));
}

// When a pose of a kept swing comes up in this swing: fitted() the other way round.
export function timeOf(at, { frames, moments }) {
  const times = MOMENTS.map((m) => frames[moments[m]].t), k = Math.max(0, Math.min(2, MARKS.findLastIndex((m) => at >= m)));
  return times[k] + (times[k + 1] - times[k]) * (at - MARKS[k]) / STEPS[k];
}

// Turns a tracked swing into lines to keep. A left-hander is stored as a right-hander.
export function linesOf(frames, moments, result) {
  const place = standing(frames, moments.setup);
  const span = moments.impact - moments.top;
  const points = result.leadIsLeft ? KEPT : KEPT.map((j) => (j % 2 ? j + 1 : j - 1)); // left points are odd, right ones follow
  const curves = points.flatMap((j) => ['x', 'y'].map((c) => smooth(frames.map((f) => f.p[j][c]), Math.max(0.2, span * 0.03))));
  const times = MOMENTS.map((m) => frames[moments[m]].t);
  times.push(times[3] + TAIL * (times[2] - times[1]));
  const sample = (t) => {
    let i = 0;
    while (i < frames.length - 2 && frames[i + 1].t <= t) i++;
    const k = Math.min(1, Math.max(0, (t - frames[i].t) / (frames[i + 1].t - frames[i].t)));
    return curves.map((c, n) => {
      const v = c[i] + (c[i + 1] - c[i]) * k;
      return Math.round((n % 2 ? v - place.y : (v - place.x) * way(result)) / place.size * 1000);
    });
  };
  const out = [sample(times[0])];
  STEPS.forEach((steps, k) => { for (let s = 1; s <= steps; s++) out.push(sample(times[k] + (times[k + 1] - times[k]) * s / steps)); });
  return out;
}

// An entry for pro-data.js. Used by tests/make-pro.html.
export function makePro(about, frames, moments) {
  const result = measure(frames, moments, about.club);
  const values = Object.fromEntries(VIEWS[result.view].metrics.filter((m) => result[m] && result[m].grade !== 'unsure').map((m) => [m, Math.round(result[m].value * 100) / 100]));
  return { ...about, view: result.view, values, frames: linesOf(steady(frames, moments), moments, result) };
}

// Two letters per number, so a swing takes about 4 KB in the browser's small storage.
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_', MIDDLE = 2048;
const WIDTH = KEPT.length * 2, SIZE = (LAST + 1) * WIDTH * 2;
export const pack = (kept) => kept.flat().map((v) => {
  const n = Math.min(4095, Math.max(0, Math.round(v) + MIDDLE));
  return LETTERS[n >> 6] + LETTERS[n & 63];
}).join('');
export const isPacked = (text) => typeof text === 'string' && text.length === SIZE && /^[\w-]+$/.test(text);
export function unpack(text) {
  const read = (i) => LETTERS.indexOf(text[i]) * 64 + LETTERS.indexOf(text[i + 1]) - MIDDLE;
  return Array.from({ length: LAST + 1 }, (_, f) => Array.from({ length: WIDTH }, (_, n) => read((f * WIDTH + n) * 2)));
}
