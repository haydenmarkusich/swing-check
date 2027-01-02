// Turns tracked body points into swing moments and measurements.
// Nothing in here touches the page or the video, so it can be tested on its own.
//
// A frame is { t: seconds, p: [{ x, y, v }] } with the 33 MediaPipe pose points.
// x and y use the same unit (fractions of the video's height). y grows downward.

export const POINT = {
  leftEar: 7, rightEar: 8,
  leftShoulder: 11, rightShoulder: 12,
  leftElbow: 13, rightElbow: 14,
  leftWrist: 15, rightWrist: 16,
  leftHip: 23, rightHip: 24,
  leftKnee: 25, rightKnee: 26,
  leftAnkle: 27, rightAnkle: 28,
};

export const MOMENTS = ['setup', 'top', 'impact', 'finish'];

// Target ranges. These are starting points based on common coaching advice,
// not limits taken from a study. Change them here and the whole app follows.
export const RANGES = {
  tempo: { good: [2.5, 4.5], close: [2.0, 5.5] },   // backswing time / downswing time
  head: { good: 20, close: 35 },                    // % of shoulder width
  sway: { good: 15, close: 30 },                    // % of shoulder width
  // Side view. The hips and body tilt wobble by several points even in a good swing, so these are wide.
  bend: { good: [24, 45], close: [17, 52] },        // degrees the body tilts forward at setup
  knees: { good: [140, 168], close: [130, 175] },   // degrees at the knee, 180 is straight
  posture: { good: 6, close: 12 },                  // degrees of that tilt lost by impact
  hips: { good: 12, close: 22 },                    // % of body (hip to shoulder) length moved toward the ball
  // How far outside the line of the backswing the hands come down, % of body (hip to shoulder) length. Below 0 is inside.
  // Wide on purpose: in the 14 pro swings built in, it runs from 32% inside to 19% outside. Two amateur swings that clearly
  // came over the top read 36% and 38%.
  path: { good: [-33, 20], close: [-45, 30] },
  // Where the club points on the way down, in degrees from a line to the ball. Above 0 is flatter.
  plane: { good: [-15, 15], close: [-22, 22] },
  // Front view again. How far the hips have moved toward the target at impact, in % of shoulder width. From 15% to 48% in the built-in pros.
  weight: { good: [14, 50], close: [5, 62] },
  // Either view: how far the back foot or the hips move in the second after the finish, in % of body (hip to shoulder) length.
  balance: { good: 15, close: 25 },
  arm: { good: 145, close: 125 },                   // degrees at the elbow; a straight arm reads 150 to 180 on video
};

// What changes with the club. Stance is the distance between the ankles divided by the distance
// between the shoulder joints. The usual advice is feet about shoulder width for a wedge, getting
// wider up to the driver. headBack is extra room for the head to drift away from the target.
// Tempo, sway and lead arm are the same for every club: there's no good evidence for changing them.
export const CLUBS = {
  driver: { name: 'Driver', stance: { good: [1.2, 1.7], close: [1.0, 1.9] }, headBack: 7 },
  wood: { name: 'Fairway wood or hybrid', stance: { good: [1.1, 1.6], close: [0.9, 1.8] }, headBack: 0 },
  iron: { name: 'Iron', stance: { good: [1.0, 1.4], close: [0.8, 1.6] }, headBack: 0 },
  wedge: { name: 'Wedge', stance: { good: [0.8, 1.2], close: [0.7, 1.4] }, headBack: 0 },
  // Without a club's weight the downswing is much faster, so tempo isn't judged. Neither is stance, which depends on the club.
  practice: { name: 'No club, practice swing', short: 'Practice swing', practice: true, headBack: 0 },
};

const POSSIBLE_TEMPO = [1.2, 8];   // outside this the swing was misread, or the video changes speed partway
const WITHOUT_CLUB = [1.2, 12];
const TYPICAL_DOWNSWING = 0.26; // seconds, used only to guess how much a clip is slowed down
const TYPICAL_BACKSWING = 0.8;
const FACE_ON_MIN = 0.45;       // shoulder width / torso length seen by the camera at setup
const SIDE_ON_MAX = 0.3;        // narrower than this means the camera is side-on
const NEAR_SIDE = { hands: 0.35, feet: 0.5 }; // up to FACE_ON_MIN it's still a side view if the hands hang at least this far in front of the hips, and the feet look no farther apart than this (in torso lengths)
const AFTER = [0.1, 1.1], HELD = 0.6; // seconds after the finish that balance is read from, and the least that has to be filmed
const CREEP = 0.06;             // torso lengths the hands may move over one downswing's time while they're resting over the ball
const ROUGH_PATH = 12;          // with fewer pictures of the downswing than this, the hand path can be off by about 10
const CUT = 0.4;                // torso lengths the whole body can move in one frame before it must be a video cut
const ARM_LEVEL = 0.2;          // the lead arm is read when the hands get this close (in torso lengths) to shoulder height

export class SwingError extends Error {
  constructor(code) { super(code); this.code = code; }
}

const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, v: Math.min(a.v, b.v) });
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

export function median(list) {
  const s = [...list].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

// Gaussian smoothing. sigma is in frames.
export function smooth(values, sigma) {
  const r = Math.ceil(sigma * 3);
  return values.map((_, i) => {
    let sum = 0, weight = 0;
    for (let k = -r; k <= r; k++) {
      const j = i + k;
      if (j < 0 || j >= values.length) continue;
      const w = Math.exp(-(k * k) / (2 * sigma * sigma));
      sum += values[j] * w; weight += w;
    }
    return sum / weight;
  });
}

// High and low points of a curve, ignoring wiggles smaller than minMove.
export function turningPoints(h, minMove) {
  const out = [];
  let hi = 0, lo = 0, dir = 0;
  for (let i = 1; i < h.length; i++) {
    if (h[i] > h[hi]) hi = i;
    if (h[i] < h[lo]) lo = i;
    if (dir >= 0 && h[hi] - h[i] >= minMove) {
      out.push({ i: hi, high: true }); dir = -1; lo = i;
    } else if (dir <= 0 && h[i] - h[lo] >= minMove) {
      out.push({ i: lo, high: false }); dir = 1; hi = i;
    }
  }
  if (dir === 1) out.push({ i: hi, high: true });
  if (dir === -1) out.push({ i: lo, high: false });
  return out;
}

// Frames where nobody was found are filled in from their neighbours.
export function fillGaps(frames) {
  const seen = frames.map((f, i) => (f.p ? i : -1)).filter((i) => i >= 0);
  if (seen.length < 8 || seen.length < frames.length * 0.6) throw new SwingError('no-person');
  let n = 0;
  return frames.map((f, i) => {
    if (f.p) return f;
    while (n < seen.length && seen[n] < i) n++;
    const after = seen[Math.min(n, seen.length - 1)];
    const before = seen[Math.max(0, n - 1)];
    const k = after === before ? 0 : clamp((i - before) / (after - before), 0, 1);
    return { t: f.t, p: blend(frames[before].p, frames[after].p, k) };
  });
}

export function blend(a, b, k) {
  return a.map((p, j) => ({
    x: p.x + (b[j].x - p.x) * k,
    y: p.y + (b[j].y - p.y) * k,
    v: Math.min(p.v, b[j].v),
  }));
}

// Where the hands are in each frame. Both are on the club, but one is often hidden behind the head or the
// other arm, and its reading jumps about. So each frame offers three answers (halfway, left wrist, right
// wrist), and the ones used are those that join up into the smoothest path through the whole clip.
const ONE_HAND = 0.002, APART = 0.05; // what it costs to use one wrist, and to use halfway when the wrists disagree
function handPath(frames, sigma, torso = torsoLength(frames)) {
  const choices = frames.map(({ p }) => { const l = p[POINT.leftWrist], r = p[POINT.rightWrist]; return [mid(l, r), l, r]; });
  const gap = choices.map(([, l, r]) => dist(l, r) / torso);
  if (gap.filter((d) => d < 0.5).length < frames.length * 0.4) throw new SwingError('no-hands');
  const price = (i, k) => (k ? ONE_HAND : APART * gap[i] ** 2);
  // cost[a][b] is the least it takes to get here with answer a in the frame before and b in this one.
  let cost = [0, 1, 2].map((a) => [0, 1, 2].map((b) => price(0, a) + price(1, b)));
  const came = [null, null];
  for (let i = 2; i < frames.length; i++) {
    const from = [[], [], []], next = [[], [], []];
    for (let b = 0; b < 3; b++) for (let c = 0; c < 3; c++) {
      const now = choices[i][c], last = choices[i - 1][b];
      let low = Infinity;
      for (let a = 0; a < 3; a++) {
        const first = choices[i - 2][a], jolt = ((now.x - 2 * last.x + first.x) ** 2 + (now.y - 2 * last.y + first.y) ** 2) / torso ** 2;
        if (cost[a][b] + jolt < low) { low = cost[a][b] + jolt; from[b][c] = a; }
      }
      next[b][c] = low + price(i, c);
    }
    cost = next; came.push(from);
  }
  const all = cost.flat(), best = all.indexOf(Math.min(...all)), path = new Array(frames.length);
  for (let i = frames.length - 1, c = best % 3, b = Math.floor(best / 3); i >= 0; i--) {
    path[i] = choices[i][c];
    [b, c] = [i > 1 ? came[i][b][c] : 0, b];
  }
  const steady = (get) => smooth(path.map((_, i) => median(path.slice(Math.max(0, i - 1), i + 2).map(get))), sigma);
  return { x: steady((h) => h.x), y: steady((h) => h.y) };
}

// Edited clips can jump from the end of one swing to the start of another.
// Splits the frames wherever the whole body jumps at once. Returns [first, last] pairs.
export function splitAtCuts(frames) {
  const torso = torsoLength(frames);
  const pairs = [POINT.leftShoulder, POINT.leftHip, POINT.leftKnee, POINT.leftAnkle];
  const body = frames.map(({ p }) => pairs.map((j) => mid(p[j], p[j + 1])));
  const parts = [];
  let first = 0;
  for (let i = 1; i <= frames.length; i++) {
    const cut = i === frames.length || body[i].reduce((s, q, j) => s + dist(q, body[i - 1][j]), 0) / pairs.length > torso * CUT;
    if (cut) { parts.push([first, i - 1]); first = i; }
  }
  return parts;
}

function torsoLength(frames) {
  return median(frames.map((f) => dist(
    mid(f.p[POINT.leftShoulder], f.p[POINT.rightShoulder]),
    mid(f.p[POINT.leftHip], f.p[POINT.rightHip]),
  )));
}

const average = (list, a, b) => {
  let s = 0;
  for (let i = a; i <= b; i++) s += list[i];
  return s / (b - a + 1);
};

// Moments fall between pictures. At normal speed a downswing is only about 15 pictures (or 8), so counting
// whole ones would move tempo by 10% for being one out. These work out the time in between.

// When a curve passes a level, on its way from frame i to the next.
const crossing = (frames, curve, i, level) => {
  const j = Math.min(i + 1, curve.length - 1);
  return frames[i].t + (frames[j].t - frames[i].t) * clamp((level - curve[i]) / ((curve[j] - curve[i]) || 1), 0, 1);
};

// The value at x of the straight line that fits these points best.
function lineBack(xs, ys, x) {
  const mx = average(xs, 0, xs.length - 1), my = average(ys, 0, ys.length - 1);
  const slope = xs.reduce((sum, v, i) => sum + (v - mx) * (ys[i] - my), 0) / xs.reduce((sum, v) => sum + (v - mx) ** 2, 0);
  return my + slope * (x - mx);
}

// When the hands leave the ball. Their speed says little while they're nearly still, so this goes by how far they
// are from where they rested, and works back from the first clear part of the move the way startOfDrop does.
function startOfMove(frames, path, setup, top, hold, torso, final) {
  const from = Math.max(0, setup - hold), rest = (list) => median(list.slice(from, setup + 1)), x = rest(path.x), y = rest(path.y);
  const moved = path.x.map((v, i) => Math.hypot(v - x, path.y[i] - y) / torso), roots = [], when = [];
  let clear = top; // the last time they leave for good, so a waggle that runs into the swing isn't counted
  while (clear > from + 1 && moved[clear - 1] >= 0.45) clear--;
  for (let s = 0.28; s < 0.65; s += 0.04) { // 8% to 41% of body (hip to shoulder) length
    let i = clear - 1;
    while (i > from && moved[i] > s * s) i--;
    roots.push(s); when.push(crossing(frames, moved, Math.max(0, i), s * s));
  }
  // After a slow creep the line points too far back, so the start stays close to when the hands were last seen resting.
  let i = Math.max(0, indexAt(frames, when[0]));
  while (i > from && moved[i] > 0.04) i--;
  const least = final ? frames[i].t - 0.15 * (frames[top].t - frames[i].t) : 0;
  return clamp(lineBack(roots, when, 0), Math.max(frames[0].t, least), when[0]);
}

// When the hands start down. They hover at the top, so the highest frame says little, and the first bit of
// the drop is lost in the wobble. Something speeding up steadily covers a distance that grows with the
// square of time, so the clear part of the drop, from a quarter to four fifths, gives a straight line back to the start.
function startOfDrop(frames, height, top, impact) {
  const high = median(height.slice(Math.max(0, top - Math.max(1, Math.round((impact - top) * 0.5))), top + 1));
  const drop = high - height[impact], roots = [], when = [];
  for (let s = 0.5; s < 0.91; s += 0.03) {
    const level = high - drop * s * s;
    let i = impact - 1;
    while (i > 0 && height[i] < level) i--;
    roots.push(s); when.push(crossing(frames, height, i, level));
  }
  return lineBack(roots, when, 0.063); // just after the very start, when the move can first be seen
}

// When the hands are lowest: the bottom of a curve (a parabola) through the frames around it.
function lowest(frames, height, impact, span) {
  const near = Math.max(2, Math.round(span * 0.25)), S = [0, 0, 0, 0, 0], T = [0, 0, 0];
  for (let i = Math.max(0, impact - near); i <= Math.min(height.length - 1, impact + near); i++) {
    const x = frames[i].t - frames[impact].t;
    for (let k = 0; k < 5; k++) S[k] += x ** k;
    for (let k = 0; k < 3; k++) T[k] += height[i] * x ** k;
  }
  const det = (a, b, c, d, e, f, g, h, i) => a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g);
  const tilt = det(S[0], T[0], S[2], S[1], T[1], S[3], S[2], T[2], S[4]), bend = det(S[0], S[1], T[0], S[1], S[2], T[1], S[2], S[3], T[2]);
  const most = (frames[impact].t - frames[Math.max(0, impact - near)].t) / 2;
  return frames[impact].t + (bend > 0 ? clamp(-tilt / (2 * bend), -most, most) : 0);
}

// Finds the swing from the path of the hands: high (top of backswing), low (impact),
// high again on the other side (finish). Compares shapes, not seconds, so it works
// the same for normal and slow-motion clips.
// edited: false skips the search for cuts, for video straight from the camera.
export function findMoments(frames, { edited = true } = {}) {
  let best = null, problem = null;
  for (const [first, last] of edited ? splitAtCuts(frames) : [[0, frames.length - 1]]) {
    if (last - first < 6) continue;
    try {
      const m = findSwing(frames.slice(first, last + 1));
      if (!best || m.score > best.score) {
        best = { score: m.score, setupFound: m.setupFound, whole: m.whole, times: m.times };
        for (const k of MOMENTS) best[k] = m[k] + first;
      }
    } catch (e) { if (!(e instanceof SwingError)) throw e; problem ??= e; }
  }
  if (!best) throw problem ?? new SwingError('no-swing');
  delete best.score;
  return best;
}

function findSwing(frames) {
  const torso = torsoLength(frames);
  let path = handPath(frames, 1);
  let height = path.y.map((y) => -y / torso);
  const turns = turningPoints(height, 0.35);

  let best = null;
  for (let k = 0; k + 2 < turns.length; k++) {
    const [a, b, c] = [turns[k], turns[k + 1], turns[k + 2]];
    if (!a.high) continue;
    const drop = height[a.i] - height[b.i];
    const rise = height[c.i] - height[b.i];
    if (drop < 0.6 || rise < 0.5) continue;
    const crossing = Math.abs(average(path.x, b.i, c.i) - average(path.x, a.i, b.i)) / torso;
    const speed = drop / (frames[b.i].t - frames[a.i].t);
    // A real backswing starts with the hands low and takes longer than the downswing.
    const before = k > 1 ? turns[k - 2].i : 0;
    let low = a.i;
    while (low > before && height[low] > height[b.i] + 0.45) low--;
    const whole = height[low] <= height[b.i] + 0.45 && a.i - low > (b.i - a.i) * 0.7;
    const score = speed * (crossing < 0.2 ? 0.4 : 1) * (whole ? 1 : 0.2);
    if (!best || score > best.score) best = { top: a.i, impact: b.i, finish: c.i, from: k > 1 ? turns[k - 2].i : 0, score, whole };
  }
  if (!best) throw new SwingError('no-swing');

  // Look again with smoothing matched to how many frames the downswing covers.
  const span = best.impact - best.top;
  const sigma = Math.max(0.5, span * 0.05); // more than this at 30 pictures a second would blur the turn at the top, and tempo would read low
  path = handPath(frames, sigma);
  height = path.y.map((y) => -y / torso);
  const peak = (from, to, sign) => {
    let m = from;
    for (let i = from; i <= to; i++) if (sign * height[i] > sign * height[m]) m = i;
    return m;
  };
  const reach = Math.max(2, Math.round(span * 0.4));
  let top = peak(Math.max(0, best.top - reach), Math.min(best.top + reach, best.impact - 1), 1);
  const impact = peak(Math.max(top + 1, best.impact - reach), Math.min(best.impact + reach, best.finish), -1);
  const times = { impact: lowest(frames, height, impact, span) };
  for (let i = 0; i < 2; i++) { // again from the first answer, because the hands may have been highest well before it
    times.top = startOfDrop(frames, height, top, impact);
    top = clamp(indexAt(frames, times.top), best.from + 1, impact - 1);
  }
  let finish = best.finish;
  for (let i = impact; i <= best.finish; i++) if (height[i] >= height[best.finish] - 0.08) { finish = i; break; }

  // Setup is the last moment the hands are low and still before the backswing.
  const speed = path.x.map((_, i) => {
    const a = Math.max(0, i - 1), b = Math.min(path.x.length - 1, i + 1);
    return Math.hypot(path.x[b] - path.x[a], path.y[b] - path.y[a]) / (b - a);
  });
  const still = Math.max(...speed.slice(top, finish + 1)) * 0.05;
  const hold = Math.max(2, Math.round(span * 0.25));
  const resting = (creep) => {
    for (let i = top; i >= best.from; i--) {
      if (height[i] > height[impact] + 0.5) continue;
      const j = Math.max(best.from, i - span);
      if (Math.max(...speed.slice(Math.max(0, i - hold), i + 1)) <= still && Math.hypot(path.x[i] - path.x[j], path.y[i] - path.y[j]) <= creep * torso) return i;
    }
    return -1;
  };
  // Some golfers start back so slowly that a pause in the creep looks like rest, so the hands also have to have
  // stayed in one place for a while. Someone who never settles over the ball is timed from that last pause after all.
  const pause = resting(Infinity), settled = resting(CREEP);
  let setup = settled >= 0 && top - settled <= 2 * (top - pause) ? settled : pause;
  let setupFound = setup >= 0;
  if (setupFound) for (let i = 0; i < 2; i++) { // again from the first answer, for a better idea of where the hands rest
    times.setup = startOfMove(frames, path, setup, top, hold, torso, i === 1);
    setup = clamp(indexAt(frames, times.setup), best.from, top - 1);
  }
  else setup = peak(best.from, top, -1);
  if (setup < 1) setupFound = false; // the clip starts with the hands already moving
  return { setup, top, impact, finish, setupFound, times, score: best.score, whole: best.whole };
}

const shouldersOf = (p) => mid(p[POINT.leftShoulder], p[POINT.rightShoulder]);
const hipsOf = (p) => mid(p[POINT.leftHip], p[POINT.rightHip]);
const anklesOf = (p) => mid(p[POINT.leftAnkle], p[POINT.rightAnkle]);
const degrees = (rad) => (rad * 180) / Math.PI;
const elbowOrKnee = (a, b, c) => { // the angle at b
  const deg = Math.abs(degrees(Math.atan2(a.y - b.y, a.x - b.x) - Math.atan2(c.y - b.y, c.x - b.x))) % 360;
  return deg > 180 ? 360 - deg : deg;
};

// Side view: where the hands go back and come down. In an over-the-top swing they go out toward the ball as the
// downswing starts. Near the ball everyone's hands are farther out than they were on the way back, so only the
// first part counts: from 90% of the way up down to 55%, comparing both directions at the same heights.
function handsBackAndDown(frames, { setup, top, impact }, facing, torso) {
  const { x, y } = handPath(frames, Math.max(0.8, (impact - top) * 0.05), torso);
  const feet = smooth(frames.map((f) => anklesOf(f.p).x), Math.max(1, (impact - top) * 0.3)); // so a slightly moving camera doesn't count
  let peak = setup;
  for (let i = setup; i <= impact; i++) if (y[i] < y[peak]) peak = i;
  const trail = { x, y, setup, peak, impact }, rise = y[setup] - y[peak];
  if (rise < torso * 0.7 || peak === impact) return { value: 0, grade: 'unsure', at: top, trail };
  // Where the hands are, out from the feet, when they pass a height between frames i and i + 1.
  const out = (i, level) => { const k = clamp((level - y[i]) / ((y[i + 1] - y[i]) || 1), 0, 1); return x[i] - feet[i] + (x[i + 1] - feet[i + 1] - x[i] + feet[i]) * k; };
  const gaps = [];
  let at = peak;
  for (let share = 0.9; share > 0.54; share -= 0.05) {
    const level = y[setup] - rise * share;
    let back = peak - 1, down = peak;
    while (back > setup && y[back] < level) back--;
    while (down < impact - 1 && y[down + 1] < level) down++;
    gaps.push(((out(down, level) - out(back, level)) * facing / torso) * 100);
    if (share > 0.69) at = down;
  }
  const value = average(gaps, 0, gaps.length - 1);
  return { value, grade: gradeRange(Math.round(value), RANGES.path), at, trail };
}

// Side view: how the golfer stands, and whether they keep that shape down to the ball.
function measureSide(frames, { setup, top, impact }, restOf, torso) {
  // The hands hang in front of the hips, which tells us which way the ball is.
  const facing = Math.sign(restOf((p) => mid(p[POINT.leftWrist], p[POINT.rightWrist]).x - hipsOf(p).x)) || 1;
  const tilt = (p) => degrees(Math.atan2((shouldersOf(p).x - hipsOf(p).x) * facing, hipsOf(p).y - shouldersOf(p).y));
  // Measured against the feet, so a slightly moving camera doesn't count.
  const reach = (p) => ((hipsOf(p).x - anklesOf(p).x) * facing / torso) * 100;

  const bend = { value: restOf(tilt) };
  bend.grade = gradeRange(Math.round(bend.value), RANGES.bend);
  const knees = {
    value: restOf((p) => (elbowOrKnee(p[POINT.leftHip], p[POINT.leftKnee], p[POINT.leftAnkle])
      + elbowOrKnee(p[POINT.rightHip], p[POINT.rightKnee], p[POINT.rightAnkle])) / 2),
  };
  knees.grade = gradeRange(Math.round(knees.value), RANGES.knees);

  // The last third of the downswing. One frame alone is too jumpy to judge.
  const late = frames.slice(top + Math.round((impact - top) * 0.65), impact + 1);
  const lateOf = (get) => median(late.map((f) => get(f.p)));
  const posture = { value: Math.max(0, bend.value - lateOf(tilt)) };
  posture.grade = grade(Math.round(posture.value), RANGES.posture.good, RANGES.posture.close);
  const hips = { value: Math.max(0, lateOf(reach) - restOf(reach)) };
  hips.grade = grade(Math.round(hips.value), RANGES.hips.good, RANGES.hips.close);
  return { facing, bend, knees, posture, hips, path: handsBackAndDown(frames, { setup, top, impact }, facing, torso) };
}

// Does the golfer hold the finish? Everything is measured from the front foot, so a camera that follows the golfer doesn't count.
// Only a move that lasts counts: around the finish the tracker sometimes mixes up the legs for a moment.
function afterFinish(frames, finish, lead, slowdown, torso) {
  const from = frames[finish].t, secs = (f) => (f.t - from) / slowdown;
  const part = frames.filter((f) => secs(f) >= AFTER[0] && secs(f) <= AFTER[1]);
  const seen = part.length ? secs(part.at(-1)) : 0;
  if (seen < HELD || part.length < 9) return { value: 0, grade: 'unsure', at: finish };
  const front = POINT.leftAnkle + lead, back = POINT.leftAnkle + 1 - lead;
  const away = (get) => (list) => ['x', 'y'].map((c) => median(list.map((f) => get(f.p)[c] - f.p[front][c])) / torso * 100);
  const parts = Array.from({ length: 4 }, (_, k) => part.slice(Math.floor(part.length * k / 4), Math.floor(part.length * (k + 1) / 4)));
  const moves = [away((p) => p[back]), away(hipsOf)].map((spot) => {
    const all = parts.map(spot);
    return all.map(([x, y]) => Math.hypot(x - all[0][0], y - all[0][1]));
  });
  const [foot, hips] = moves.map((m) => Math.max(...m)), value = Math.max(foot, hips);
  const when = moves[foot >= hips ? 0 : 1].findIndex((v) => v > RANGES.balance.good), when_ = when < 0 ? null : secs(parts[when][0]);
  return { value, grade: grade(Math.round(value), RANGES.balance.good, RANGES.balance.close), foot: foot >= hips, when: when_, at: frames.indexOf(part.at(-1)) };
}

// Where the club points while the hands come down, compared with a line from the hands to the ball. The ball is where the
// shaft meets the ground at setup.
function clubPlane(shaft, frames, { setup, top, impact }, facing, torso) {
  const none = { value: 0, grade: 'unsure', at: top, shaft }, { t: t0 } = frames[setup], t1 = frames[top].t, t2 = frames[impact].t;
  const rest = shaft.filter((s) => s.sure && s.t <= t0 + (t1 - t0) * 0.06);
  if (!rest.length) return none;
  const feet = median(frames.slice(Math.max(0, setup - 4), setup + 1).map((f) => anklesOf(f.p).y)) + torso * 0.12;
  const balls = rest.map(({ p: [a, b] }) => a.x + (b.x - a.x) * (feet - a.y) / (b.y - a.y)), ball = { x: median(balls), y: feet };
  const low = median(rest.map((s) => s.p[0].y)), high = Math.min(...shaft.filter((s) => s.t <= t2).map((s) => s.p[0].y));
  const way = (a, b) => degrees(Math.atan2(a.y - b.y, (a.x - b.x) * -facing)); // how steeply b is up from a, behind the golfer
  const offs = shaft.filter((s) => s.sure && s.t > t1 && s.t < t2).map((s) => ({ t: s.t, up: (low - s.p[0].y) / (low - high), off: way(ball, s.p[0]) - way(s.p[0], s.p[1]) })).filter((s) => s.up < 0.8 && s.up > 0.35);
  if (offs.length < 3) return { ...none, ball };
  const value = median(offs.map((s) => s.off)), spread = median(offs.map((s) => Math.abs(s.off - value)));
  return { value, spread, grade: spread > 9 ? 'unsure' : gradeRange(Math.round(value), RANGES.plane), at: indexAt(frames, offs[offs.length >> 1].t), shaft, ball };
}

// For live recording: has a full swing just finished? Returns when it started and ended, or null.
export function finishedSwing(frames) {
  let filled, m;
  try { filled = fillGaps(frames); m = findMoments(filled, { edited: false }); } catch (e) {
    if (e instanceof SwingError) return null;
    throw e;
  }
  const t = (k) => filled[m[k]].t;
  const back = t('top') - t('setup'), down = t('impact') - t('top');
  if (!m.whole || down < 0.1 || down > 0.7 || back < 0.25) return null;
  if (filled.at(-1).t - t('finish') < 0.8) return null; // still swinging, or just starting to hold the finish
  return { from: t('setup'), to: t('finish') };
}

// Between a clear side view and a front view: is the camera just a little off to the side?
const nearSide = (p, torso) => Math.abs(mid(p[POINT.leftWrist], p[POINT.rightWrist]).x - mid(p[POINT.leftHip], p[POINT.rightHip]).x) >= torso * NEAR_SIDE.hands
  && Math.abs(p[POINT.leftAnkle].x - p[POINT.rightAnkle].x) <= torso * NEAR_SIDE.feet;

const LEAN = 9 * Math.PI / 180; // a foot pulled back a little already looks like 4 degrees

// For live recording: is the golfer placed well enough to be measured?
// aspect is the picture's width divided by its height. Returns 'ready' for a front view and
// 'ready-side' for a side view, or null when it can't tell because the arms are up.
export function framing(p, aspect) {
  if (!p) return 'nobody';
  const head = mid(p[POINT.leftEar], p[POINT.rightEar]);
  const feet = [p[POINT.leftAnkle], p[POINT.rightAnkle]];
  const bottom = Math.max(feet[0].y, feet[1].y);
  if (bottom > 0.97 || Math.min(feet[0].v, feet[1].v) < 0.4) return 'feet';
  if (head.y < 0.12) return 'head';
  if (bottom - head.y < 0.22) return 'far';
  const xs = [POINT.leftShoulder, POINT.rightShoulder, POINT.leftAnkle, POINT.rightAnkle].map((j) => p[j].x);
  if (Math.min(...xs) < aspect * 0.08 || Math.max(...xs) > aspect * 0.92) return 'side';
  const torso = dist(mid(p[POINT.leftShoulder], p[POINT.rightShoulder]), mid(p[POINT.leftHip], p[POINT.rightHip]));
  const across = p[POINT.leftShoulder].x - p[POINT.rightShoulder].x;
  const hands = mid(p[POINT.leftWrist], p[POINT.rightWrist]);
  const down = hands.y > mid(p[POINT.leftHip], p[POINT.rightHip]).y - torso * 0.3;
  if (!down) return null; // mid-swing the shoulders turn, so their width says nothing about the camera
  if (across >= torso * FACE_ON_MIN) {
    // From the front the feet are level, so if they aren't, the phone is leaning.
    const wide = Math.abs(feet[0].x - feet[1].x);
    return wide > torso * 0.3 && Math.abs(feet[0].y - feet[1].y) > wide * Math.tan(LEAN) ? 'tilt' : 'ready';
  }
  return Math.abs(across) < torso * SIDE_ON_MAX || (Math.abs(across) < torso * FACE_ON_MIN && nearSide(p, torso)) ? 'ready-side' : 'turn';
}

// The same readings with the picture turned by some degrees around its middle, for a video that was filmed leaning.
// Clockwise is positive, as on screen. aspect is the picture's width divided by its height.
export function turned(frames, deg, aspect) {
  if (!deg) return frames;
  const c = Math.cos(deg * Math.PI / 180), s = Math.sin(deg * Math.PI / 180), mx = aspect / 2, my = 0.5;
  return frames.map((f) => ({ ...f, p: f.p && f.p.map((q) => ({ ...q, x: mx + (q.x - mx) * c - (q.y - my) * s, y: my + (q.x - mx) * s + (q.y - my) * c })) }));
}

export function indexAt(frames, t) {
  let lo = 0, hi = frames.length - 1;
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (frames[m].t < t) lo = m + 1; else hi = m;
  }
  return lo > 0 && t - frames[lo - 1].t < frames[lo].t - t ? lo - 1 : lo;
}

// Both halves of the swing count: a slow practice swing has a long downswing or a long backswing, seldom both.
function guessSlowdown(backswing, downswing) {
  const off = (f) => Math.abs(Math.log(downswing / f / TYPICAL_DOWNSWING)) + Math.abs(Math.log(backswing / f / TYPICAL_BACKSWING));
  return [1, 2, 4, 8, 16].reduce((best, f) => (off(f) < off(best) ? f : best));
}

const grade = (value, good, close) => (value <= good ? 'good' : value <= close ? 'close' : 'work');
// Judged on the number people see (one decimal), so the verdict never disagrees with it.
const gradeRange = (value, { good, close }) => {
  const shown = Math.round(value * 10) / 10;
  return shown >= good[0] && shown <= good[1] ? 'good' : shown >= close[0] && shown <= close[1] ? 'close' : 'work';
};

// moments: frame indexes for setup, top, impact and finish, and the exact times between frames. club: a key of CLUBS, or nothing.
// slowdown: how many times the video is slowed down, if known.
// shaft: where the club is, from club.js, if it could be followed.
export function measure(frames, moments, club, knownSlowdown, shaft) {
  const forClub = CLUBS[club] ?? null;
  const { setup, top, impact, finish } = moments;
  if (!(setup < top && top < impact && impact < finish)) throw new SwingError('order');
  const span = impact - top;
  const sigma = Math.max(1, span * 0.08);
  const track = (get) => {
    const pts = frames.map((f) => get(f.p));
    return { x: smooth(pts.map((q) => q.x), sigma), y: smooth(pts.map((q) => q.y), sigma) };
  };

  // Body position at setup: the middle value over the moments just before the swing.
  const restFrom = Math.max(0, setup - Math.max(2, Math.round(span * 0.6)));
  const rest = frames.slice(restFrom, setup + 1);
  const restOf = (get) => median(rest.map((f) => get(f.p)));
  const shoulders = restOf((p) => dist(p[POINT.leftShoulder], p[POINT.rightShoulder]));
  const torso = restOf((p) => dist(mid(p[POINT.leftShoulder], p[POINT.rightShoulder]), mid(p[POINT.leftHip], p[POINT.rightHip])));
  // Which way the camera was looking. Someone facing it has their left shoulder on the right of the picture.
  const behind = restOf((p) => p[POINT.leftShoulder].x - p[POINT.rightShoulder].x) < 0;
  const wide = shoulders / torso >= FACE_ON_MIN;
  const faceOn = wide && !behind;
  const view = faceOn ? 'front' : shoulders / torso < SIDE_ON_MAX || (!wide && rest.filter((f) => nearSide(f.p, torso)).length > rest.length / 2) ? 'side' : wide ? 'behind' : 'angled';
  // From the front the feet are level, so a slope between them means the picture leans. In degrees.
  const slope = restOf((p) => degrees(Math.atan2(p[POINT.leftAnkle].y - p[POINT.rightAnkle].y, p[POINT.leftAnkle].x - p[POINT.rightAnkle].x)));
  const leaning = faceOn && Math.abs(slope) * Math.PI / 180 > LEAN && Math.abs(slope) < 30 ? Math.round(slope) : 0;

  // The hands travel toward the target after impact, which tells us which way that is.
  const hx = handPath(frames, 1).x;
  const target = Math.sign(average(hx, impact, finish) - average(hx, setup, top)) || 1;
  const leadIsLeft = target * restOf((p) => p[POINT.leftShoulder].x - p[POINT.rightShoulder].x) > 0;

  // The exact times, or the frame itself for a moment someone has corrected.
  const at = (k) => moments.times?.[k] ?? frames[moments[k]].t;
  const backswing = at('top') - at('setup');
  const downswing = at('impact') - at('top');
  const step = (frames[frames.length - 1].t - frames[0].t) / (frames.length - 1);
  const slowdown = knownSlowdown ?? guessSlowdown(backswing, downswing);

  const tempo = {
    value: backswing / downswing,
    // Each moment is good to about half a picture.
    low: Math.max(0, backswing - step / 2) / (downswing + step / 2),
    high: downswing > step ? (backswing + step / 2) / (downswing - step / 2) : Infinity,
    backswing: backswing / slowdown,
    downswing: downswing / slowdown,
    frames: span,
  };
  tempo.grade = gradeRange(tempo.value, RANGES.tempo);
  tempo.quick = tempo.value < (RANGES.tempo.good[0] + RANGES.tempo.good[1]) / 2;
  // Phones often slow only the middle of a video. Then the two halves of the swing play at different speeds.
  const practice = Boolean(forClub?.practice), possible = practice ? WITHOUT_CLUB : POSSIBLE_TEMPO;
  tempo.partly = !practice && knownSlowdown === undefined && slowdown > 1 && (tempo.value < RANGES.tempo.close[0] || tempo.value > RANGES.tempo.close[1]);
  tempo.odd = tempo.value < possible[0] || tempo.value > possible[1];
  if (practice) tempo.grade = 'practice';
  if (moments.setupFound === false || tempo.odd) tempo.grade = 'unsure';

  // Side-to-side movement since setup, as a share of shoulder width. Positive is toward
  // the target. Measured against the feet so a slightly moving camera doesn't count.
  const feet = track((p) => mid(p[POINT.leftAnkle], p[POINT.rightAnkle])).x;
  const drift = (get) => {
    const x = track(get).x.map((v, i) => v - feet[i]);
    const base = median(x.slice(restFrom, setup + 1));
    return x.map((v) => ((v - base) * target / shoulders) * 100);
  };
  const headDrift = drift((p) => mid(p[POINT.leftEar], p[POINT.rightEar]));
  let headAt = setup;
  for (let i = setup; i <= impact; i++) if (Math.abs(headDrift[i]) > Math.abs(headDrift[headAt])) headAt = i;
  const head = {
    value: Math.abs(headDrift[headAt]),
    towardTarget: headDrift[headAt] > 0,
    inBackswing: headAt <= top,
    at: headAt,
  };
  const extra = forClub && !head.towardTarget ? forClub.headBack : 0;
  head.limit = RANGES.head.good + extra;
  head.grade = grade(head.value, head.limit, RANGES.head.close + extra);

  const stance = {
    value: restOf((p) => Math.abs(p[POINT.leftAnkle].x - p[POINT.rightAnkle].x)) / shoulders,
    seen: restOf((p) => Math.min(p[POINT.leftAnkle].v, p[POINT.rightAnkle].v)),
  };
  stance.grade = stance.seen < 0.4 ? 'unsure' : practice ? 'practice' : forClub ? gradeRange(stance.value, forClub.stance) : 'club';

  const hipDrift = drift((p) => mid(p[POINT.leftHip], p[POINT.rightHip]));
  let swayAt = setup;
  for (let i = setup; i <= top; i++) if (hipDrift[i] < hipDrift[swayAt]) swayAt = i;
  const sway = { value: Math.max(0, -hipDrift[swayAt]), at: swayAt };
  sway.grade = grade(sway.value, RANGES.sway.good, RANGES.sway.close);

  const [sh, el, wr] = leadIsLeft
    ? [POINT.leftShoulder, POINT.leftElbow, POINT.leftWrist]
    : [POINT.rightShoulder, POINT.rightElbow, POINT.rightWrist];
  // At the very top the lead shoulder turns under the chin and can't be tracked, so the
  // arm is read on the way up, once it is about level with the ground.
  const hy = handPath(frames, sigma).y;
  let level = setup;
  while (level < top && hy[level] > mid(frames[level].p[POINT.leftShoulder], frames[level].p[POINT.rightShoulder]).y + ARM_LEVEL * torso) level++;
  const near = Math.max(1, Math.round(span * 0.1));
  const around = frames.slice(Math.max(0, level - near), Math.min(level + near, top) + 1);
  const angles = around.map(({ p }) => {
    const a = Math.atan2(p[sh].y - p[el].y, p[sh].x - p[el].x) - Math.atan2(p[wr].y - p[el].y, p[wr].x - p[el].x);
    const deg = Math.abs(a * 180 / Math.PI) % 360;
    return deg > 180 ? 360 - deg : deg;
  });
  // Hips toward the target at impact, and whether the head went along. Good players' heads stay well behind their hips.
  const weight = { value: hipDrift[impact], head: headDrift[impact], at: impact };
  weight.grade = gradeRange(Math.round(weight.value), RANGES.weight);

  const arm = { value: median(angles), at: level, reached: level < top, seen: median(around.map(({ p }) => Math.min(p[sh].v, p[el].v, p[wr].v))) };
  arm.grade = arm.value >= RANGES.arm.good ? 'good' : arm.value >= RANGES.arm.close ? 'close' : 'work';
  if (arm.seen < 0.4 || !arm.reached) arm.grade = 'unsure';

  if (!faceOn) for (const m of [stance, head, sway, arm, weight]) m.grade = 'angle';

  const side = view === 'side' ? measureSide(frames, moments, restOf, torso) : {};
  const lead = (view === 'side' ? side.facing > 0 : leadIsLeft) ? 0 : 1;
  const balance = afterFinish(frames, finish, lead, slowdown, torso);
  if (shaft && view === 'side' && !practice) side.plane = clubPlane(shaft, frames, moments, side.facing, torso);
  if (side.path) side.path.rough = span < ROUGH_PATH ? 'few' : shoulders / torso >= SIDE_ON_MAX ? 'angle' : null;

  return { club: forClub ? club : null, view, tempo, stance, head, sway, arm, weight, balance, ...side, faceOn, slowdown, target,
    // From the side, assume the camera is behind the golfer looking at the target, as is usual.
    leadIsLeft: view === 'side' ? side.facing > 0 : leadIsLeft, shoulders, viewRatio: shoulders / torso, leaning };
}
