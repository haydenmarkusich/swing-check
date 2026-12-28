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
  // Front view again.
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
};

const TYPICAL_DOWNSWING = 0.26; // seconds, used only to guess how much a clip is slowed down
const FACE_ON_MIN = 0.45;       // shoulder width / torso length seen by the camera at setup
const SIDE_ON_MAX = 0.3;        // narrower than this means the camera is side-on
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

// Both hands are on the club, so frames with the wrists far apart are tracking mistakes.
// Those are bridged from the good frames around them, then the path is smoothed.
function handPath(frames, sigma, torso = torsoLength(frames)) {
  const hands = frames.map((f) => {
    const [l, r] = [f.p[POINT.leftWrist], f.p[POINT.rightWrist]];
    return dist(l, r) < torso * 0.5 ? mid(l, r) : null;
  });
  const good = hands.map((h, i) => (h ? i : -1)).filter((i) => i >= 0);
  if (good.length < frames.length * 0.4) throw new SwingError('no-hands');
  let n = 0;
  const path = hands.map((h, i) => {
    if (h) return h;
    while (n < good.length - 1 && good[n] < i) n++;
    const b = hands[good[n]], a = hands[good[Math.max(0, n - 1)]];
    const from = good[Math.max(0, n - 1)], k = good[n] === from ? 0 : clamp((i - from) / (good[n] - from), 0, 1);
    return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k };
  });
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
        best = { score: m.score, setupFound: m.setupFound, whole: m.whole };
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
  const sigma = Math.max(0.8, span * 0.05);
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
  // Hands can hover at the top, so the highest frame may come well before the downswing.
  // Two estimates of when the drop began: the end of the hover, and working back from the
  // speeding-up of the hands (the first 10% of the drop takes nearly as long as the next
  // 30%). Tracking wobble usually makes these too early, so use the later one.
  const highest = height[top], drop = highest - height[impact];
  const lastAbove = (level) => {
    let i = impact;
    while (i > top && height[i] < level) i--;
    return i;
  };
  let hover = top;
  while (hover + 1 < impact && height[hover + 1] >= highest - 0.01) hover++;
  const early = lastAbove(highest - drop * 0.1), later = lastAbove(highest - drop * 0.4);
  top = Math.max(hover, Math.round(early - (later - early) * 0.8));
  let finish = best.finish;
  for (let i = impact; i <= best.finish; i++) if (height[i] >= height[best.finish] - 0.08) { finish = i; break; }

  // Setup is the last moment the hands are low and still before the backswing.
  const speed = path.x.map((_, i) => {
    const a = Math.max(0, i - 1), b = Math.min(path.x.length - 1, i + 1);
    return Math.hypot(path.x[b] - path.x[a], path.y[b] - path.y[a]) / (b - a);
  });
  const still = Math.max(...speed.slice(top, finish + 1)) * 0.05;
  const hold = Math.max(2, Math.round(span * 0.25));
  let setup = -1;
  for (let i = top; i >= best.from && setup < 0; i--) {
    if (height[i] > height[impact] + 0.5) continue;
    if (Math.max(...speed.slice(Math.max(0, i - hold), i + 1)) <= still) setup = i;
  }
  let setupFound = setup >= 0;
  if (setup < 0) setup = peak(best.from, top, -1);
  if (setup < 1) setupFound = false; // the clip starts with the hands already moving
  return { setup, top, impact, finish, setupFound, score: best.score, whole: best.whole };
}

const shouldersOf = (p) => mid(p[POINT.leftShoulder], p[POINT.rightShoulder]);
const hipsOf = (p) => mid(p[POINT.leftHip], p[POINT.rightHip]);
const anklesOf = (p) => mid(p[POINT.leftAnkle], p[POINT.rightAnkle]);
const degrees = (rad) => (rad * 180) / Math.PI;
const elbowOrKnee = (a, b, c) => { // the angle at b
  const deg = Math.abs(degrees(Math.atan2(a.y - b.y, a.x - b.x) - Math.atan2(c.y - b.y, c.x - b.x))) % 360;
  return deg > 180 ? 360 - deg : deg;
};

// Side view: how the golfer stands, and whether they keep that shape down to the ball.
function measureSide(frames, { top, impact }, restOf, torso) {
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
  return { facing, bend, knees, posture, hips };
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
  if (filled.at(-1).t - t('finish') < 0.5) return null; // still swinging
  return { from: t('setup'), to: t('finish') };
}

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
  return Math.abs(across) < torso * SIDE_ON_MAX ? 'ready-side' : 'turn';
}

export function indexAt(frames, t) {
  let lo = 0, hi = frames.length - 1;
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (frames[m].t < t) lo = m + 1; else hi = m;
  }
  return lo > 0 && t - frames[lo - 1].t < frames[lo].t - t ? lo - 1 : lo;
}

function guessSlowdown(downswing) {
  return [1, 2, 4, 8, 16].reduce((best, f) =>
    Math.abs(Math.log(downswing / f / TYPICAL_DOWNSWING)) < Math.abs(Math.log(downswing / best / TYPICAL_DOWNSWING)) ? f : best);
}

const grade = (value, good, close) => (value <= good ? 'good' : value <= close ? 'close' : 'work');
// Judged on the number people see (one decimal), so the verdict never disagrees with it.
const gradeRange = (value, { good, close }) => {
  const shown = Math.round(value * 10) / 10;
  return shown >= good[0] && shown <= good[1] ? 'good' : shown >= close[0] && shown <= close[1] ? 'close' : 'work';
};

// moments: frame indexes for setup, top, impact and finish. club: a key of CLUBS, or nothing.
// slowdown: how many times the video is slowed down, if known.
export function measure(frames, moments, club, knownSlowdown) {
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
  const view = faceOn ? 'front' : shoulders / torso < SIDE_ON_MAX ? 'side' : wide ? 'behind' : 'angled';

  // The hands travel toward the target after impact, which tells us which way that is.
  const hx = handPath(frames, 1).x;
  const target = Math.sign(average(hx, impact, finish) - average(hx, setup, top)) || 1;
  const leadIsLeft = target * restOf((p) => p[POINT.leftShoulder].x - p[POINT.rightShoulder].x) > 0;

  const backswing = frames[top].t - frames[setup].t;
  const downswing = frames[impact].t - frames[top].t;
  const step = (frames[frames.length - 1].t - frames[0].t) / (frames.length - 1);
  const slowdown = knownSlowdown ?? guessSlowdown(downswing);

  const tempo = {
    value: backswing / downswing,
    low: Math.max(0, backswing - step) / (downswing + step),
    high: span > 1 ? (backswing + step) / (downswing - step) : Infinity,
    backswing: backswing / slowdown,
    downswing: downswing / slowdown,
    frames: span,
  };
  tempo.grade = gradeRange(tempo.value, RANGES.tempo);
  tempo.quick = tempo.value < (RANGES.tempo.good[0] + RANGES.tempo.good[1]) / 2;
  if (moments.setupFound === false) tempo.grade = 'unsure';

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
  stance.grade = stance.seen < 0.4 ? 'unsure' : forClub ? gradeRange(stance.value, forClub.stance) : 'club';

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
  const arm = { value: median(angles), at: level, reached: level < top, seen: median(around.map(({ p }) => Math.min(p[sh].v, p[el].v, p[wr].v))) };
  arm.grade = arm.value >= RANGES.arm.good ? 'good' : arm.value >= RANGES.arm.close ? 'close' : 'work';
  if (arm.seen < 0.4 || !arm.reached) arm.grade = 'unsure';

  if (!faceOn) for (const m of [stance, head, sway, arm]) m.grade = 'angle';

  const side = view === 'side' ? measureSide(frames, moments, restOf, torso) : {};

  return { club: forClub ? club : null, view, tempo, stance, head, sway, arm, ...side, faceOn, slowdown, target,
    // From the side, assume the camera is behind the golfer looking at the target, as is usual.
    leadIsLeft: view === 'side' ? side.facing > 0 : leadIsLeft, shoulders, viewRatio: shoulders / torso };
}
