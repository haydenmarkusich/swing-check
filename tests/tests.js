// Draws made-up swings with known tempo, head movement, sway and arm bend, then checks
// that the analysis reads the same numbers back.
import { findMoments, measure, fillGaps, blend, splitAtCuts, turningPoints, finishedSwing, framing, SwingError } from '../js/swing.js';

const out = document.getElementById('out');
let failed = 0;
function test(name, fn) {
  const li = document.createElement('li');
  try { fn(); li.textContent = 'ok: ' + name; }
  catch (e) { failed++; li.className = 'bad'; li.textContent = `FAILED: ${name} (${e.message})`; }
  out.append(li);
}
const near = (got, want, slack, what) => {
  if (!(Math.abs(got - want) <= slack)) throw new Error(`${what}: got ${got.toFixed(3)}, wanted ${want} ± ${slack}`);
};
const same = (got, want, what) => { if (got !== want) throw new Error(`${what}: got ${got}, wanted ${want}`); };

let seed = 7;
const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) - 0.5;
const ease = (k) => (1 - Math.cos(Math.PI * Math.min(1, Math.max(0, k)))) / 2;

// Right-handed, face-on, target to the right of the picture unless lefty.
function swing({ fps = 60, wait = 1, back = 0.8, down = 0.27, through = 0.45, after = 0.6, slow = 1, head = 0, sway = 0,
  bend = 0, lefty = false, sideOn = false, noise = 0.0015, pan = 0, feet = 1.25 } = {}) {
  const SH = 0.16, T = 0.24; // shoulder width and torso length
  const end = (wait + back + down + through + after) * slow;
  const frames = [];
  for (let i = 0; i < end * fps; i++) {
    const t = i / fps, s = t / slow - wait;
    const b = ease(s / back);                           // 0 at setup, 1 at the top
    const d = s <= back ? 0 : Math.min(1, (s - back) / down) ** 1.6;
    const f = ease((s - back - down) / through);
    const turn = s <= back ? -b * 2.5 : s <= back + down ? -2.5 * (1 - d) : f * 2.5; // hand angle from straight down
    const hips = { x: 0.5 - sway * SH * b * (1 - d), y: 0.55 };
    const neck = { x: 0.5, y: hips.y - T };
    const hand = { x: neck.x + Math.sin(turn) * 0.27, y: neck.y + 0.02 + Math.cos(turn) * 0.27 };
    const w = sideOn ? SH * 0.2 : SH;
    const p = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, v: 1 }));
    const set = (j, x, y) => { p[j] = { x, y, v: 1 }; };
    const headX = 0.5 - head * SH * b * (1 - d);
    set(7, headX + 0.02, neck.y - 0.09); set(8, headX - 0.02, neck.y - 0.09);
    set(11, neck.x + w / 2, neck.y); set(12, neck.x - w / 2, neck.y);
    set(15, hand.x, hand.y); set(16, hand.x, hand.y);
    for (const [sh, el] of [[11, 13], [12, 14]]) {      // an elbow that bends by `bend` degrees at the top
      const a = p[sh], len = Math.hypot(hand.x - a.x, hand.y - a.y);
      const off = Math.tan((bend * Math.min(1, b * 2.5) * (1 - d) * Math.PI) / 360) * len / 2;
      set(el, (a.x + hand.x) / 2 - ((hand.y - a.y) / len) * off, (a.y + hand.y) / 2 + ((hand.x - a.x) / len) * off);
    }
    set(23, hips.x + 0.04, hips.y); set(24, hips.x - 0.04, hips.y);
    set(27, 0.5 + (feet * SH) / 2, 0.95); set(28, 0.5 - (feet * SH) / 2, 0.95);
    for (const q of p) { q.x += rand() * noise + pan * t; q.y += rand() * noise; }
    if (lefty) {
      for (const q of p) q.x = 1 - q.x;
      for (const j of [7, 11, 13, 15, 23, 27]) [p[j], p[j + 1]] = [p[j + 1], p[j]];
    }
    frames.push({ t, p });
  }
  return frames;
}
const read = (o) => { const f = swing(o), m = findMoments(f); return { f, m, r: measure(f, m) }; };

for (const fps of [60, 120]) test(`moments land in the right place at ${fps} fps`, () => {
  const { f, m } = read({ fps });
  near(f[m.setup].t, 1, 0.12, 'setup'); near(f[m.top].t, 1.8, 0.04, 'top'); near(f[m.impact].t, 2.07, 0.035, 'impact');
  if (f[m.finish].t < 2.2) throw new Error('finish too early');
});
test('a 3 to 1 swing reads close to 3 and a rushed one reads quick', () => {
  near(read({ back: 0.81, down: 0.27 }).r.tempo.value, 3, 0.45, 'tempo');
  const { tempo } = read({ back: 0.45, down: 0.27 }).r;
  near(tempo.value, 1.67, 0.35, 'tempo'); same(tempo.quick, true, 'quick');
});
test('slow motion gives the same tempo and is noticed', () => {
  const { r } = read({ fps: 30, slow: 8 });
  near(r.tempo.value, 2.96, 0.4, 'tempo'); same(r.slowdown, 8, 'slowdown');
  same(read({ fps: 60 }).r.slowdown, 1, 'normal speed');
});
test('30 fps still finds the swing', () => near(read({ fps: 30 }).r.tempo.value, 2.96, 0.8, 'tempo'));
test('head movement is measured, with direction', () => {
  const { head } = read({ head: 0.4 }).r;
  near(head.value, 40, 5, 'head'); same(head.towardTarget, false, 'direction'); same(head.grade, 'work', 'grade');
  same(read({ head: 0.05 }).r.head.grade, 'good', 'steady head');
  same(read({ head: -0.4 }).r.head.towardTarget, true, 'toward');
});
test('sway is measured, and moving toward the target is not called sway', () => {
  near(read({ sway: 0.35 }).r.sway.value, 35, 5, 'sway');
  same(read({ sway: 0 }).r.sway.grade, 'good', 'no sway');
  near(read({ sway: -0.35 }).r.sway.value, 0, 3, 'other way');
});
test('lead arm bend is measured', () => {
  near(read({ bend: 0 }).r.arm.value, 180, 6, 'straight'); near(read({ bend: 60 }).r.arm.value, 120, 8, 'bent');
});
const withClub = (o, club) => { const f = swing(o); return measure(f, findMoments(f), club); };
test('stance is measured and judged by club', () => {
  near(read({ feet: 1.5 }).r.stance.value, 1.5, 0.05, 'stance');
  same(read({}).r.stance.grade, 'club', 'no club chosen');
  same(withClub({ feet: 1.5 }, 'driver').stance.grade, 'good', 'wide with a driver');
  same(withClub({ feet: 1.5 }, 'wedge').stance.grade, 'work', 'wide with a wedge');
  same(withClub({ feet: 0.95 }, 'wedge').stance.grade, 'good', 'narrow with a wedge');
  same(withClub({ feet: 0.9 }, 'driver').stance.grade, 'work', 'narrow with a driver');
});
test('a driver gets more room for the head, but only away from the target', () => {
  same(withClub({ head: 0.235 }, 'driver').head.grade, 'good', 'driver, back');
  same(withClub({ head: 0.235 }, 'iron').head.grade, 'close', 'iron, back');
  same(withClub({ head: -0.235 }, 'driver').head.grade, 'close', 'driver, forward');
});
test('the club does not change tempo, sway or arm', () => {
  const [a, b] = [withClub({ noise: 0 }, 'driver'), withClub({ noise: 0 }, 'wedge')];
  for (const k of ['tempo', 'sway', 'arm']) same(JSON.stringify(a[k]), JSON.stringify(b[k]), k);
});
test('left-handed swings work the same', () => {
  const { r } = read({ lefty: true, head: 0.4, sway: 0.35 });
  same(r.leadIsLeft, false, 'lead side'); near(r.head.value, 40, 5, 'head'); near(r.sway.value, 35, 5, 'sway');
  same(read({}).r.leadIsLeft, true, 'righty');
});
test('a slowly moving camera is not mistaken for head movement', () => near(read({ pan: 0.03 }).r.head.value, 0, 6, 'head'));
test('a side-on view is noticed and not graded', () => {
  const { r } = read({ sideOn: true });
  same(r.faceOn, false, 'faceOn'); same(r.head.grade, 'angle', 'head');
});
test('of a slow practice swing and a full swing, the full one is used', () => {
  for (const fps of [30, 60]) for (let n = 0; n < 15; n++) { // many noise patterns, so it can't pass by luck
    const a = swing({ fps, back: 1.6, down: 0.9, through: 0.9 }), b = swing({ fps });
    const from = a.at(-1), to = b[0], lower = [];         // then lowers the club back to the ball
    for (let i = 1; i < fps; i++) lower.push({ t: from.t + i / fps, p: blend(from.p, to.p, ease(i / fps)) });
    const start = from.t + 1;
    const all = [...a, ...lower, ...b.map((f) => ({ ...f, t: f.t + start }))];
    const m = findMoments(all);
    near(all[m.impact].t, start + 2.07, 0.06, 'impact'); near(all[m.top].t, start + 1.8, 0.08, 'top');
  }
});
test('a clip that starts mid-swing does not get a tempo grade', () => {
  const f = swing({}).filter((x) => x.t > 1.3);
  same(measure(f, findMoments(f)).tempo.grade, 'unsure', 'tempo');
});
test('a finish that cuts to the next setup is not mistaken for a swing', () => {
  const end = swing({ fps: 30, slow: 8 }).filter((x) => x.t > 21), next = swing({ fps: 30, slow: 8 });
  const moved = (f, dx) => ({ t: f.t, p: f.p.map((q) => ({ ...q, x: q.x + dx })) });
  const all = [...end.map((f) => ({ ...f, t: f.t - end[0].t })), ...next.map((f) => ({ ...moved(f, 0.12), t: f.t + end.length / 30 }))];
  same(splitAtCuts(all).length, 2, 'parts');
  const r = measure(all, findMoments(all));
  near(r.tempo.value, 2.96, 0.4, 'tempo');
});
test('one wrist jumping away for a few frames does not matter', () => {
  const f = swing({}); for (const i of [100, 101, 102, 112, 113]) f[i].p[15] = { x: 0.8, y: 0.9, v: 0.2 };
  near(measure(f, findMoments(f)).tempo.value, 2.96, 0.45, 'tempo');
});
test('a view from behind is noticed and not graded', () => {
  const f = swing({}); for (const { p } of f) for (const j of [7, 11, 13, 15, 23, 27]) [p[j], p[j + 1]] = [p[j + 1], p[j]];
  const r = measure(f, findMoments(f));
  same(r.behind, true, 'behind'); same(r.sway.grade, 'angle', 'sway');
});
test('standing still is not a swing', () => {
  try { findMoments(swing({}).slice(0, 50)); } catch (e) { return same(e instanceof SwingError && e.code, 'no-swing', 'code'); }
  throw new Error('found a swing');
});
test('missing frames are filled in, but not a clip without a person', () => {
  const f = swing({}); for (const i of [70, 71, 100]) f[i].p = null;
  const g = fillGaps(f); near(g[70].p[0].x, 0.5, 0.01, 'filled'); findMoments(g);
  try { fillGaps(f.map((x) => ({ t: x.t, p: null }))); } catch (e) { return same(e.code, 'no-person', 'code'); }
  throw new Error('no error');
});
test('turning points ignore small wiggles', () => same(turningPoints([0, 0.1, 0, 0.1, 1, 0.9, 1, 0], 0.5).length, 3, 'count'));

test('live: a swing is noticed soon after it ends, and not before', () => {
  for (const fps of [15, 20, 30]) for (let n = 0; n < 5; n++) {
    const f = swing({ fps, wait: 2, after: 1.5 }); // impact at 3.07 s, finish at about 3.5 s
    const seen = f.findIndex((_, i) => i > 20 && finishedSwing(f.slice(0, i + 1)));
    if (seen < 0) throw new Error(`never noticed at ${fps} fps`);
    near(f[seen].t, 3.95, 0.3, `noticed at ${fps} fps`);
  }
});
test('live: standing, a waggle and a half swing back do not count', () => {
  const quiet = swing({ fps: 30, wait: 5 }).filter((f) => f.t < 4.9);
  same(finishedSwing(quiet), null, 'standing');
  const f = swing({ fps: 30, wait: 2 }).filter((x) => x.t < 2.4), back = [...f].reverse();
  const waggle = [...f, ...back].map((x, i) => ({ p: x.p, t: i / 30 }));
  same(finishedSwing(waggle), null, 'waggle');
});
test('live: framing advice', () => {
  const [{ p }] = swing({}), move = (fn) => p.map((q) => ({ ...q, ...fn(q) }));
  same(framing(p, 1), 'ready', 'fine'); same(framing(null, 1), 'nobody', 'empty');
  same(framing(move((q) => ({ y: q.y + 0.05 })), 1), 'feet', 'feet cut off');
  same(framing(move((q) => ({ x: q.x + 0.4 })), 1), 'side', 'off to the side');
  same(framing(move((q) => ({ x: 0.5 + (q.x - 0.5) * 0.3, y: 0.5 + (q.y - 0.5) * 0.3 })), 1), 'far', 'too far');
  same(framing(swing({ sideOn: true })[0].p, 1), 'turn', 'side-on');
});

document.title = failed ? `${failed} failed` : 'all passed';
document.body.dataset.done = '1';
