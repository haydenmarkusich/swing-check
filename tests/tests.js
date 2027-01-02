// Draws made-up swings with known tempo, head movement, sway and arm bend, then checks
// that the analysis reads the same numbers back.
import { findMoments, measure, indexAt, median, fillGaps, blend, turned, splitAtCuts, turningPoints, finishedSwing, framing, SwingError, CLUBS } from '../js/swing.js';
import { describe, spoken, drillFor, span, sureOf, METRICS, VIEWS } from '../js/advice.js';
import { consistency, goodShots, goalProgress, inRange, judged, drillResult } from '../js/insights.js';
import { drill, startDrill, dropDrill, drillCard } from '../js/drill.js';
import { detailsOf, written, issueLink } from '../js/report.js';
import { steady, follow, unswap } from '../js/steady.js';
import { trend, backup, restore, all, keep, setShot, setClub } from '../js/history.js';
import { added, addGolfer, removeGolfer, rivals } from '../js/golfers.js';
import { GOLFERS } from '../js/golfer-data.js';
import { leaning } from '../js/level.js';
import { biggest } from '../js/differ.js';
import { partners, firstThing, advise } from '../js/both.js';
import { unsaved, notNow } from '../js/backup.js';
import { shaftScores, bestRun, canFollow } from '../js/club.js';
import { PROS, makePro, fitted, sized, timeOf, standing, linesOf, pack, unpack, isPacked } from '../js/lines.js';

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
  shift = 0, lean = 0, step = 0, bend = 0, lefty = false, sideOn = false, noise = 0.0015, pan = 0, feet = 1.25 } = {}) {
  const SH = 0.16, T = 0.24; // shoulder width and torso length
  const end = (wait + back + down + through + after) * slow;
  const frames = [];
  for (let i = 0; i < end * fps; i++) {
    const t = i / fps, s = t / slow - wait;
    const b = ease(s / back);                           // 0 at setup, 1 at the top
    const d = s <= back ? 0 : Math.min(1, (s - back) / down) ** 1.6;
    const f = Math.sin((Math.PI / 2) * Math.min(1, Math.max(0, (s - back - down) / through))); // the hands don't stop at the ball
    const turn = s <= back ? -b * 2.5 : s <= back + down ? -2.5 * (1 - d) : f * 2.5; // hand angle from straight down
    const hips = { x: 0.5 - sway * SH * b * (1 - d) + shift * SH * d, y: 0.55 };
    const neck = { x: 0.5, y: hips.y - T };
    const hand = { x: neck.x + Math.sin(turn) * 0.27, y: neck.y + 0.02 + Math.cos(turn) * 0.27 };
    const w = sideOn ? SH * 0.2 : SH;
    const p = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, v: 1 }));
    const set = (j, x, y) => { p[j] = { x, y, v: 1 }; };
    const headX = 0.5 - head * SH * b * (1 - d) + lean * SH * d;
    set(7, headX + 0.02, neck.y - 0.09); set(8, headX - 0.02, neck.y - 0.09);
    set(11, neck.x + w / 2, neck.y); set(12, neck.x - w / 2, neck.y);
    set(15, hand.x, hand.y); set(16, hand.x, hand.y);
    for (const [sh, el] of [[11, 13], [12, 14]]) {      // an elbow that bends by `bend` degrees at the top
      const a = p[sh], len = Math.hypot(hand.x - a.x, hand.y - a.y);
      const off = Math.tan((bend * Math.min(1, b * 2.5) * (1 - d) * Math.PI) / 360) * len / 2;
      set(el, (a.x + hand.x) / 2 - ((hand.y - a.y) / len) * off, (a.y + hand.y) / 2 + ((hand.x - a.x) / len) * off);
    }
    set(23, hips.x + 0.04, hips.y); set(24, hips.x - 0.04, hips.y);
    set(27, 0.5 + (feet * SH) / 2, 0.95); set(28, 0.5 - (feet * SH) / 2 + (s > back + down + through + 0.5 ? step * T : 0), 0.95);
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
test('a tempo that can’t be right is not shown, and a partly slowed video is pointed out', () => {
  // f at normal speed until a moment, and slowed 8 times after it, as phones often do
  const slowedFrom = (when, back = 99) => { const f = swing({ fps: 240, noise: 0 }), out = []; let s = 0; while (s < f.at(-1).t) { out.push({ t: out.length / 60, p: f[indexAt(f, s)].p }); s += (s >= when && s < back ? 1 / 8 : 1) / 60; } return out; };
  const check = (f) => { const r = measure(f, findMoments(f), 'iron'); return { r, told: describe(r) }; };
  const half = check(slowedFrom(1.45));
  same(half.r.tempo.partly, true, 'noticed'); same(half.told.focus?.id === 'tempo', false, 'no advice from it'); same(/part of the swing/.test(half.told.list[0].note ?? half.told.list[0].text), true, 'said');
  const cut = check(slowedFrom(0, 1.9));
  same(cut.r.tempo.grade, 'unsure', 'impossible'); same(cut.told.list[0].value, '–', 'not shown');
  same(check(slowedFrom(0)).r.tempo.partly, false, 'all slow is fine'); same(read({}).r.tempo.partly, false, 'normal speed is fine');
});
test('a slow start with a pause in it is timed from where it began', () => {
  // The hands creep back for half a second, stop for a moment, then the quick part of the backswing follows.
  const f = swing({ wait: 1.5, noise: 0.0005 }), creep = (t) => 0.06 * Math.min(1, Math.max(0, (1.42 - t) / 0.5));
  const slow = f.map((q) => ({ t: q.t, p: q.p.map((w, j) => (j === 15 || j === 16 ? { ...w, x: w.x + creep(q.t) } : w)) }));
  near(slow[findMoments(slow).setup].t, 0.92, 0.19, 'start'); // startOfMove allows 0.15 of the backswing
});

test('a waggle that runs into the swing is not counted as backswing', () => {
  const f = swing({ wait: 2, noise: 0.002 });
  for (const { t, p } of f) if (t > 1 && t < 1.95) for (const j of [15, 16]) { const k = Math.sin(Math.PI * (t - 1) / 0.95) * 0.12; p[j] = { ...p[j], x: p[j].x - k, y: p[j].y - k * 0.3 }; }
  near(f[findMoments(f).setup].t, 2, 0.2, 'setup');
});
test('tempos timed the old way are kept but not compared, and a new one replaces it', () => {
  const before = localStorage.getItem('swings');
  try {
    localStorage.setItem('swings', JSON.stringify([{ id: 'a|1', at: '2026-12-30T10:00:00Z', club: 'iron', view: 'front', values: { tempo: 3.1, head: 10 }, shot: 'good' }]));
    const [e] = all(); same('tempo' in e.values, false, 'not compared'); same(e.olderTempo, 3.1, 'kept'); same(e.values.head, 10, 'others stay');
    setShot('a|1', 'left'); same(all()[0].olderTempo, 3.1, 'still there after saving');
    keep('a|1', read({}).r); same(all().length, 1, 'same swing'); near(all()[0].values.tempo, 2.96, 0.4, 'new'); same('olderTempo' in all()[0], false, 'old one gone'); same(all()[0].shot, 'left', 'shot mark stays');
    setShot('a|1', 'good'); near(all()[0].values.tempo, 2.96, 0.4, 'new one stays');
  } finally { if (before === null) localStorage.removeItem('swings'); else localStorage.setItem('swings', before); }
});
// The same swing filmed 12 times, with one wrist lost behind the head around the top, as the tracker often does.
for (const [fps, slow, spread] of [[60, 1, 0.12], [30, 1, 0.25], [60, 4, 0.08]]) test(`tempo hardly changes when the same swing is read again (${fps} fps${slow > 1 ? `, ${slow}x slow` : ''})`, () => {
  const got = Array.from({ length: 12 }, () => {
    const f = swing({ fps, slow, noise: 0.003 });
    for (const { t, p } of f) if (Math.abs(t / slow - 1.84) < 0.1) p[15] = { x: p[15].x + rand() * 0.15, y: p[15].y + rand() * 0.25, v: 0.8 };
    return measure(f, findMoments(f)).tempo.value;
  });
  near(Math.max(...got) - Math.min(...got), 0, spread * 2, 'from lowest to highest'); near(median(got), 2.96, 0.4, 'tempo');
});
test('a corrected moment is used as it is, not the worked out time', () => {
  const { f, m, r } = read({}), top = m.top - 6;
  const moved = measure(f, { ...m, top, times: { ...m.times, top: undefined } });
  near(moved.tempo.value, (f[top].t - m.times.setup) / (m.times.impact - f[top].t), 1e-9, 'tempo'); same(moved.tempo.value < r.tempo.value, true, 'lower');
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
  same(r.view, 'side', 'view'); same(r.head.grade, 'angle', 'head');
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
  same(r.view, 'behind', 'view'); same(r.sway.grade, 'angle', 'sway');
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
    near(f[seen].t, 4.25, 0.3, `noticed at ${fps} fps`);
  }
});
test('live: standing, a waggle and a half swing back do not count', () => {
  const quiet = swing({ fps: 30, wait: 5 }).filter((f) => f.t < 4.9);
  same(finishedSwing(quiet), null, 'standing');
  const f = swing({ fps: 30, wait: 2 }).filter((x) => x.t < 2.4), back = [...f].reverse();
  const waggle = [...f, ...back].map((x, i) => ({ p: x.p, t: i / 30 }));
  same(finishedSwing(waggle), null, 'waggle');
});
test('live: a leaning phone is noticed, a foot pulled back a little is not', () => {
  const [{ p }] = swing({ noise: 0 }), about = { x: 0.5, y: 0.5 };
  const lean = (deg) => { const [c, s] = [Math.cos(deg * Math.PI / 180), Math.sin(deg * Math.PI / 180)]; return p.map((q) => ({ ...q, x: about.x + (q.x - about.x) * c - (q.y - about.y) * s, y: about.y + (q.x - about.x) * s + (q.y - about.y) * c })); };
  same(framing(p, 1), 'ready', 'level');
  same(framing(lean(4), 1), 'ready', '4 degrees');
  same(framing(lean(13), 1), 'tilt', '13 degrees');
  same(framing(lean(-13), 1), 'tilt', '13 degrees the other way');
});
test('live: the motion sensor shows a leaning phone, whichever way it is held', () => {
  const held = (deg, back = 0) => { const a = deg * Math.PI / 180, b = back * Math.PI / 180; return [9.8 * Math.sin(a) * Math.cos(b), 9.8 * Math.cos(a) * Math.cos(b), 9.8 * Math.sin(b)]; };
  for (const way of [0, 90, 180, -90]) for (const off of [-10, -4, 0, 4, 10]) near(leaning(...held(way + off)), Math.abs(off), 0.01, `${way} and ${off}`);
  near(leaning(...held(7, 30)), 7, 0.01, 'tipped back against a bag');
  same(leaning(...held(7, 80)), null, 'lying flat'); same(leaning(null, null, null), null, 'no sensor'); same(leaning(0, 0, 0), null, 'no gravity');
});
test('live: framing advice', () => {
  const [{ p }] = swing({}), move = (fn) => p.map((q) => ({ ...q, ...fn(q) }));
  same(framing(p, 1), 'ready', 'fine'); same(framing(null, 1), 'nobody', 'empty');
  same(framing(move((q) => ({ y: q.y + 0.05 })), 1), 'feet', 'feet cut off');
  same(framing(move((q) => ({ x: q.x + 0.4 })), 1), 'side', 'off to the side');
  same(framing(move((q) => ({ x: 0.5 + (q.x - 0.5) * 0.3, y: 0.5 + (q.y - 0.5) * 0.3 })), 1), 'far', 'too far');
  same(framing(swing({ sideOn: true })[0].p, 1), 'ready-side', 'side-on');
  const angled = p.map((q) => ({ ...q })); angled[11].x = 0.545; angled[12].x = 0.455;
  same(framing(angled, 1), 'turn', 'halfway round');
  same(framing(swing({}).find((f) => f.t > 1.75).p, 1), null, 'arms up');
});

// Side view, ball to the right unless faces is -1. tilt and knee are degrees at setup. lose is how
// many degrees of tilt go by impact, and push is how far the hips move to the ball (share of torso).
function sideSwing({ tilt = 32, knee = 155, lose = 0, push = 0, over = 0, faces = 1, fps = 60, noise = 0.0015, pan = 0 } = {}) {
  const T = 0.24, frames = [], rad = Math.PI / 180;
  for (let i = 0; i < 3.4 * fps; i++) {
    const t = i / fps, s = t - 1, b = ease(s / 0.8), f = ease((s - 1.07) / 0.45);
    const d = s <= 0.8 ? 0 : Math.min(1, (s - 0.8) / 0.27) ** 1.6;
    const up = s <= 0.8 ? b : s <= 1.07 ? 1 - d : f, early = s <= 0.8 ? 0 : Math.min(1, ease((s - 0.8) / 0.17));
    const lean = (tilt - lose * early) * rad, foot = { x: 0.5, y: 0.95 };
    const half = ((180 - knee) / 2) * rad, kn = { x: foot.x + Math.sin(half) * 0.2, y: foot.y - Math.cos(half) * 0.2 };
    const hip = { x: kn.x - Math.sin(half) * 0.2 + push * T * early, y: kn.y - Math.cos(half) * 0.2 };
    const sh = { x: hip.x + Math.sin(lean) * T, y: hip.y - Math.cos(lean) * T };
    const out = s <= 0.8 ? 0 : Math.sin(Math.PI * d) * over * T; // hands swinging out toward the ball on the way down
    const hand = { x: sh.x + 0.03 - up * 0.13 + out, y: sh.y + 0.24 - up * 0.38 };
    const p = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, v: 1 }));
    for (const [j, q] of [[7, { x: sh.x + 0.05, y: sh.y - 0.08 }], [11, sh], [13, { x: (sh.x + hand.x) / 2, y: (sh.y + hand.y) / 2 }], [15, hand], [23, hip], [25, kn], [27, foot]]) {
      for (const k of [0, 1]) p[j + k] = { x: q.x + (k ? -0.008 : 0.008), y: q.y, v: 1 };
    }
    for (const q of p) { q.x += rand() * noise + pan * t; q.y += rand() * noise; if (faces < 0) q.x = 1 - q.x; }
    frames.push({ t, p });
  }
  return frames;
}
const readSide = (o) => { const f = sideSwing(o); return measure(f, findMoments(f)); };
test('side view: tilt, knees, posture and hips are measured', () => {
  for (const faces of [1, -1]) {
    const r = readSide({ faces });
    same(r.view, 'side', 'view'); near(r.bend.value, 32, 1.5, 'tilt'); near(r.knees.value, 155, 4, 'knees');
    near(r.posture.value, 0, 2, 'posture'); near(r.hips.value, 0, 3, 'hips'); same(r.leadIsLeft, faces > 0, 'lead side');
    for (const k of ['bend', 'knees', 'posture', 'hips']) same(r[k].grade, 'good', k);
    const bad = readSide({ faces, lose: 15, push: 0.3 });
    near(bad.posture.value, 15, 3, 'tilt lost'); near(bad.hips.value, 30, 5, 'hips forward');
    same(bad.posture.grade, 'work', 'posture'); same(bad.hips.grade, 'work', 'hips');
  }
  same(readSide({ tilt: 10 }).bend.grade, 'work', 'too upright'); same(readSide({ knee: 179 }).knees.grade, 'work', 'straight legs');
  near(readSide({ pan: 0.03 }).hips.value, 0, 5, 'moving camera');
});
test('side view: hands coming down outside the line they went back on are noticed', () => {
  for (const faces of [1, -1]) for (const fps of [30, 60]) {
    const on = readSide({ faces, fps }), out = readSide({ faces, fps, over: 0.5 }), some = readSide({ faces, fps, over: 0.2 }), in_ = readSide({ faces, fps, over: -0.12 });
    near(on.path.value, 0, 4, 'on line'); same(on.path.grade, 'good', 'on line');
    near(out.path.value, 38, 6, 'over the top'); same(out.path.grade, 'work', 'over the top');
    same(some.path.grade, 'good', 'as far out as some pros'); same(out.path.rough, fps === 30 ? 'few' : null, 'rough at normal speed');
    near(in_.path.value, -9, 4, 'inside'); same(in_.path.grade, 'good', 'inside');
  }
  near(readSide({ pan: 0.03 }).path.value, 0, 5, 'moving camera');
  const told = describe(readSide({ over: 0.5 }));
  same(told.focus.id, 'path', 'focus'); same(/over the top/.test(told.list[1].text), true, 'words');
  same(describe(readSide({})).list[1].value.includes('undefined'), false, 'value');
});
test('a side view from a little to one side is still a side view, and halfway round is not', () => {
  // Seen from some degrees off: the body's width starts to show, and how far the hands hang out shrinks.
  const seen = (deg) => { const k = deg * Math.PI / 180; return sideSwing({ fps: 60 }).map(({ t, p }) => { const mx = (p[27].x + p[28].x) / 2; return { t, p: p.map((q, j) => {
    const wide = { 11: 0.09, 12: -0.09, 23: 0.06, 24: -0.06, 27: 0.11, 28: -0.11 }[j] ?? 0;
    return { ...q, x: mx + (q.x - mx) * Math.cos(k) + wide * Math.sin(k) };
  }) }; }); };
  const view = (deg) => { const f = seen(deg); return measure(f, findMoments(f)).view; };
  same(view(0), 'side', 'straight on'); same(view(25), 'side', '25 degrees off'); same(view(50) === 'side', false, '50 degrees off');
});
test('a leaning video can be straightened, and a leaning front view is noticed', () => {
  const f = sideSwing({ noise: 0 }), m = findMoments(f), tilted = turned(f, -6, 0.6), straight = measure(f, m);
  near(measure(tilted, m).bend.value, straight.bend.value - 6, 0.3, 'leaning');
  near(measure(turned(tilted, 6, 0.6), m).bend.value, straight.bend.value, 0.01, 'straightened');
  same(turned(f, 0, 0.6), f, 'left alone');
  const face = swing({}), n = findMoments(face);
  same(measure(face, n).leaning, 0, 'level'); near(Math.abs(measure(turned(face, 11, 1), n).leaning), 11, 2, 'noticed');
});
test('side view: the right advice is shown, and hips moving back is not a fault', () => {
  same(readSide({ push: -0.3 }).hips.value, 0, 'hips back');
  const d = describe(readSide({ lose: 15 }));
  same(d.list.map((m) => m.id).join(), VIEWS.side.metrics.filter((k) => k !== 'plane').join(), 'rows'); same(d.focus.id, 'posture', 'focus');
  same(describe(read({}).r).list.map((m) => m.id).join(), VIEWS.front.metrics.join(), 'front rows');
});
test('trends need 6 swings, ignore small changes and know which way is good', () => {
  same(trend('head', [30, 30, 30, 30, 30], [0, 20]), null, 'too few');
  same(trend('head', [40, 40, 40, 40, 40, 25, 25, 25, 25, 25], [0, 20]).word, 'better', 'less head movement');
  same(trend('head', [25, 25, 25, 25, 25, 40, 40, 40, 40, 40], [0, 20]).word, 'worse', 'more');
  same(trend('head', [30, 30, 30, 30, 30, 28, 28, 28, 28, 28], [0, 20]).word, 'steady', 'tiny change');
  same(trend('tempo', [3, 3, 3, 3, 3, 4, 4, 4, 4, 4], [2.5, 4.5]).word, 'good', 'both fine');
  same(trend('tempo', [2, 2, 2, 2, 2, 3, 3, 3, 3, 3], [2.5, 4.5]).word, 'reached', 'low to good');
  same(trend('tempo', [1, 2, 2, 2, 3, 3, 3], [2.5, 4.5]).before, 2, 'equal halves');
});

const JOINTS = [7, 8, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28];
const gap = (p, q) => Math.max(...JOINTS.map((j) => Math.hypot(p[j].x - q[j].x, p[j].y - q[j].y)));
for (const sideOn of [false, true]) test(`a pro's lines land on the same swing, ${sideOn ? 'side' : 'front'} view`, () => {
  const { f, m, r } = read({ fps: 120, noise: 0, sideOn }), pro = makePro({ club: 'iron' }, f, m), place = standing(f, m.setup);
  for (const i of [m.setup, (m.setup + m.top) >> 1, m.top, m.impact, m.finish]) near(gap(fitted(pro.frames, { frames: f, moments: m }, r, place, f[i].t), f[i].p), 0, 0.015, `frame ${i}`);
});
test('a pro is resized, moved, mirrored and retimed to fit the golfer', () => {
  const a = read({ fps: 120, noise: 0 }), pro = makePro({ club: 'iron' }, a.f, a.m);
  // The same swing by a left-hander who looks smaller, stands elsewhere, and is filmed at a third of the speed.
  const f = a.f.map(({ t, p }) => ({ t: t * 3, p: p.map((q) => ({ x: 0.9 - q.x * 0.6, y: 0.2 + q.y * 0.6, v: q.v })) }));
  // A mirrored picture shows the left side where the right was.
  for (const frame of f) for (const j of [7, 11, 13, 15, 23, 25, 27]) [frame.p[j], frame.p[j + 1]] = [frame.p[j + 1], frame.p[j]];
  const m = findMoments(f), r = measure(f, m), place = standing(f, m.setup);
  same(r.leadIsLeft, false, 'left-handed');
  for (const k of ['setup', 'top', 'impact']) {
    const got = fitted(pro.frames, { frames: f, moments: m }, r, place, f[m[k]].t), hand = f[m[k]].p[15];
    near(Math.hypot(got[15].x - hand.x, got[15].y - hand.y), 0, 0.02, `hands at ${k}`);
  }
});
test('a swing laid over another one takes its build and place, and keeps its own movement', () => {
  const KEPT = JOINTS, mid = (q, j, c) => (q[KEPT.indexOf(j) * 2 + c] + q[KEPT.indexOf(j + 1) * 2 + c]) / 2;
  const worst = (a, b) => Math.max(...a.flatMap((q, i) => q.map((v, n) => Math.abs(v - b[i][n]))));
  const me = PROS[0].frames;
  near(worst(sized(me, me), me), 0, 0.001, 'over itself');
  near(worst(sized(me.map((q) => q.map((v, n) => v * 0.9 + (n % 2 ? 20 : -60))), me), me), 0, 0.5, 'smaller and elsewhere');
  // A sway by only one of them has to stay visible.
  const sway = me.map((q, i) => q.map((v, n) => (n % 2 || i < 20 || i > 28 ? v : v - 80)));
  near(mid(me[24], 23, 0) - mid(sized(sway, me)[24], 23, 0), 80, 1, 'sway');
  for (const a of PROS) for (const b of PROS) if (a !== b && a.view === b.view) {
    const out = sized(a.frames, b.frames), off = (k) => k.slice(0, 45).reduce((sum, q, i) => sum + Math.hypot(mid(q, 23, 0) - mid(b.frames[i], 23, 0), mid(q, 23, 1) - mid(b.frames[i], 23, 1)), 0);
    same(out.length === 77 && out.every((q) => q.length === 28 && q.every(Number.isFinite)), true, `${a.id} complete`);
    same(off(out) < off(a.frames), true, `${a.id} over ${b.id} is closer`);
  }
});
test('the biggest difference is named, at the right moment, and alike swings say nothing', () => {
  for (const p of [...rivals('front'), ...rivals('side')]) same(biggest(p.frames, p.frames, p.view, { name: 'X' }), null, `${p.id} and itself`);
  const pro = PROS.find((p) => p.view === 'front'), low = pro.frames.map((q, i) => q.map((v, n) => (n === JOINTS.indexOf(15) * 2 + 1 || n === JOINTS.indexOf(16) * 2 + 1 ? v + 300 * Math.min(1, i / 24) : v)));
  const hit = biggest(low, pro.frames, 'front', { name: 'Ann' });
  same(hit.at, 24, 'moment'); same(hit.text, 'At the top, your hands are much lower than Ann’s.', 'words');
  same(/than in your swing from May 1\.$/.test(biggest(low, pro.frames, 'front', { own: 'your swing from May 1' }).text), true, 'own swing');
  for (const view of ['front', 'side']) for (const a of rivals(view)) for (const b of rivals(view)) {
    const d = biggest(a.frames, sized(b.frames, a.frames), view, { name: 'Ann' });
    same(!d || (d.at >= 0 && d.at <= 44 && /^(At|Early) .*Ann.*\.$/.test(d.text) && !/[#~]/.test(d.text)), true, `${a.id} and ${b.id}`);
  }
  const s = read({ fps: 60 }), t = { frames: s.f, moments: s.m };
  near(timeOf(24, t), s.f[s.m.top].t, 0.001, 'top'); near(timeOf(44, t), s.f[s.m.impact].t, 0.001, 'impact'); near(timeOf(0, t), s.f[s.m.setup].t, 0.001, 'setup');
});
test('weight shift: hips toward the target by impact, and whether the head went along', () => {
  for (const lefty of [false, true]) {
    const { weight } = read({ shift: 0.3, lefty }).r;
    near(weight.value, 30, 4, 'hips'); near(weight.head, 0, 4, 'head'); same(weight.grade, 'good', 'grade');
  }
  const text = (o) => describe(read(o).r).list.find((m) => m.id === 'weight').text;
  same(/stayed behind/.test(text({ shift: 0.3 })), true, 'head stayed'); same(/went along/.test(text({ shift: 0.3, lean: 0.3 })), true, 'head went along');
  same(/by itself/.test(text({ shift: 0, lean: 0.3 })), true, 'only the head'); same(read({ shift: 0 }).r.weight.grade, 'work', 'stayed back'); same(read({ shift: 0.9 }).r.weight.grade, 'work', 'slid');
});
test('finish balance: a held finish, a step, and a video that ends too soon', () => {
  const held = read({ after: 1.5 }).r.balance, out = read({ after: 1.5, step: 0.5 }).r.balance;
  same(held.grade, 'good', 'held'); same(out.grade, 'work', 'step'); same(out.foot, true, 'the foot'); near(out.value, 50, 6, 'how far');
  same(read({ after: 0.3 }).r.balance.grade, 'unsure', 'too soon'); same(read({ after: 1.5, step: 0.5, slow: 8 }).r.balance.grade, 'work', 'slow motion');
  same(read({ after: 1.5, step: 0.5, pan: 0.04 }).r.balance.grade, 'work', 'moving camera'); same(read({ after: 1.5, pan: 0.04 }).r.balance.grade, 'good', 'held, moving camera');
});
test('a slow practice swing in slow motion isn’t taken for faster video', () => {
  same(read({ back: 1.3, down: 0.28, slow: 8, fps: 30 }).r.slowdown, 8, 'slow backswing'); same(read({ back: 0.75, down: 0.16, slow: 8, fps: 30 }).r.slowdown, 8, 'quick downswing');
});
test('ranges are written the way people say them', () => {
  const is = (key, ends, want) => same(span(key, ends), want, key);
  is('path', [33, 43], '33–43% outside'); is('path', [-43, -33], '33–43% inside'); is('path', [-4, 6], '4% in to 6% out'); is('path', [0, 8], '0–8% outside'); is('path', [-8, 0], '0–8% inside');
  is('tempo', [2.8, 3.3], '2.8–3.3 to 1'); is('arm', [150, 160], '150–160°'); is('head', [7, 7.2], '7%'); is('weight', [-3, 3], '−3–3%');
  for (const o of [{ fps: 30 }, { fps: 60 }, { fps: 30, slow: 8 }]) for (const r of [read(o).r, readSide(o)]) for (const k of VIEWS[r.view].metrics) if (r[k]) {
    const [low, high] = sureOf(k, r); same(low <= r[k].value && high >= r[k].value, true, `${k} inside its own range`);
  }
  const wide = (fps) => { const r = readSide({ fps }), [a, b] = sureOf('path', r); return b - a; };
  same(wide(30) > wide(240), true, 'surer with more pictures');
});
test('advice comes from several swings once there are three, and one odd swing doesn’t decide it', () => {
  const e = (n, values, more = {}) => ({ id: `s${n}`, view: 'front', club: 'iron', at: new Date(2026, 5, 1, n).toISOString(), values: { tempo: 3, head: 10, sway: 5, weight: 25, arm: 160, ...values }, ...more });
  const odd = [e(1, {}), e(2, {}), e(3, { head: 60 })], same3 = [e(1, { sway: 26 }), e(2, { sway: 28 }), e(3, { head: 60, sway: 27 })];
  same(advise(odd[1], odd), null, 'two are too few'); same(advise(odd[2], odd).focus, null, 'one odd swing');
  const told = advise(same3[2], same3); same(told.focus.key, 'sway', 'what keeps happening'); same(told.focus.out, 3, 'how often'); same(/your last 3 .*3 of 3.*27%/.test(told.why), true, 'why');
  same(firstThing([odd.slice(1)]).key, 'head', 'the newest of two'); same(firstThing([[odd[2], odd[0]]]), null, 'not the older one');
  const gaps = [e(1, { balance: 40 }), e(2, { balance: 4 }), e(3, {})]; same(advise(gaps[2], gaps).focus, null, 'two numbers are too few');
  same(advise(e(4, {}, { club: '' }), same3), null, 'no club'); same(advise(e(4, {}, { club: 'driver' }), same3), null, 'another club');
  same(advise(e(24 * 40, {}), [...same3, e(24 * 40, {})]), null, 'long ago');
  const many = Array.from({ length: 9 }, (_, n) => e(n + 1, { sway: n < 4 ? 40 : 5 })); same(advise(many[8], many).count, 5, 'the last five'); same(advise(many[8], many).focus, null, 'old ones don’t count');
});
const posed = (n, posture, more = {}) => ({ id: `p${n}`, view: 'side', club: 'iron', at: new Date(2026, 5, 1, 10, n).toISOString(), values: { posture, tempo: 3 }, off: { posture: 1 }, ...more });
test('drill check: a real change is told apart from one that happens by itself', () => {
  const since = new Date(2026, 5, 1, 10, 5).toISOString(), check = { metric: 'posture', view: 'side', before: ['p1'], since };
  const word = (was, ...now) => drillResult(check, [posed(1, was), ...now.map((v, i) => posed(6 + i, v))]);
  same(word(11).now, null, 'nothing filmed yet'); same(word(11, 9).word, 'same', 'a little'); same(word(11, 5).word, 'reached', 'into the good range'); same(word(16, 9).word, 'better', 'closer');
  same(word(8, 15).word, 'worse', 'worse'); same(word(6, 0).word, 'fine', 'good both times'); same(word(11, 5).change, '6°', 'how much');
  const room = (o) => parseFloat(o.room); same(room(word(11, 5, 5, 5)) < room(word(11, 5)), true, 'more swings are surer');
  same(word(11, 5, 5, 40).now.value, 5, 'one odd swing');
  const rough = [posed(1, 11, { off: { posture: 9 } }), posed(6, 4, { off: { posture: 9 } })]; same(drillResult(check, rough).word, 'same', 'rough readings');
  same(drillResult({ ...check, metric: 'bend' }, [posed(1, 0, { values: { bend: 10 } }), posed(6, 0, { values: { bend: 60 } })]).word, 'past', 'too far the other way');
  same(drillResult(check, [posed(6, 5)]), null, 'the first swing is gone');
});
test('drill check: only swings like the first one count, and it says why', () => {
  const check = { metric: 'posture', view: 'side', before: ['p1'], since: new Date(2026, 5, 1, 10, 5).toISOString() }, missed = (e) => drillResult(check, [posed(1, 11), e]);
  same(missed(posed(7, 5, { club: 'driver' })).missed, 'club', 'club'); same(missed(posed(7, 5, { view: 'front', values: { head: 3 } })).missed, 'view', 'view'); same(missed(posed(7, 5, { values: { tempo: 3 } })).missed, 'unread', 'not measured');
  same(missed(posed(7, 5, { club: 'driver' })).now, null, 'not counted'); same(missed(posed(3, 5)).now, null, 'from before the drill');
});
test('drill check: it’s kept for a week, uses the swings from the same day, and survives damage', () => {
  const was = localStorage.getItem('drill'), now = new Date(2026, 5, 1, 11);
  try {
    const swings = [posed(1, 11, { id: 'old', at: new Date(2026, 4, 30).toISOString() }), posed(2, 12), posed(3, 10), posed(4, 9, { club: 'driver' })];
    same(startDrill('posture', swings[2], swings, now).before.join(), 'p2,p3', 'same day, same club'); same(startDrill('posture', swings[0], swings, now).before.join(), 'old', 'an older swing by itself');
    same(drill(+now + 6 * 864e5).metric, 'posture', 'kept'); same(drill(+now + 8 * 864e5), null, 'a week later');
    localStorage.setItem('drill', JSON.stringify({ metric: 'posture', view: 'side', before: ['p3'], since: new Date().toISOString() }));
    same(/posture lost before: 10°/i.test(drillCard(swings, () => {}).textContent), true, 'card'); same(/undefined|NaN/.test(drillCard([...swings, posed(5, 4, { at: new Date(Date.now() + 1000).toISOString() })], () => {}).textContent), false, 'words');
    for (const bad of ['junk', '{}', '{"metric":"posture","view":"front","before":["a"],"since":"2026-06-01"}']) { localStorage.setItem('drill', bad); same(drill(), null, bad); }
    dropDrill(); same(drillCard(swings, () => {}), null, 'finished');
  } finally { if (was === null) localStorage.removeItem('drill'); else localStorage.setItem('drill', was); }
});
test('a swing keeps how far off each reading can be', () => {
  const was = localStorage.getItem('swings');
  try {
    localStorage.removeItem('swings'); keep('x', readSide({}), undefined);
    const [e] = all(); same(Object.keys(e.off).join(), Object.keys(e.values).join(), 'one for each number'); same(Object.values(e.off).every((v) => v >= 0), true, 'sizes');
  } finally { if (was === null) localStorage.removeItem('swings'); else localStorage.setItem('swings', was); }
});
test('a practice swing without a club: tempo and stance are shown but not graded, and the rest is', () => {
  for (const o of [{ back: 1.3, down: 0.16 }, { feet: 3 }]) {
    const f = swing({ fps: 240, ...o }), r = measure(f, findMoments(f), 'practice'), told = describe(r), by = (id) => told.list.find((m) => m.id === id);
    for (const id of ['tempo', 'stance']) { same(by(id).verdict, 'Not graded', id); same(by(id).scale, null, `${id} bar`); same(by(id).value === '–', false, `${id} shown`); same(/undefined|NaN/.test(by(id).text + by(id).shown), false, 'words'); }
    same(['tempo', 'stance'].includes(told.focus?.id), false, 'not the thing to work on'); same(by('head').verdict, 'Good', 'head'); same(r.tempo.partly, false, 'not called a half-slowed video');
  }
  const f = sideSwing({ fps: 240 }), m = findMoments(f); same('plane' in measure(f, m, 'practice', undefined, [{ t: 0, sure: true, p: [{ x: 0, y: 0 }, { x: 1, y: 1 }] }]), false, 'no club line');
});
test('practice swings stay out of goals and of advice for real clubs', () => {
  const e = (n, club, head) => ({ id: `q${n}`, view: 'front', club, at: new Date(2026, 5, 1, n).toISOString(), values: { tempo: club === 'practice' ? 7 : 3, head } });
  const list = [e(1, 'iron', 10), e(2, 'practice', 50), e(3, 'practice', 50), e(4, 'practice', 50), e(5, 'iron', 10), e(6, 'iron', 10)];
  const p = goalProgress({ metric: 'head', days: 7, since: new Date(2026, 5, 1).toISOString() }, list); same(p.swings, 3, 'swings'); same(p.hits, 3, 'in range');
  same(advise(list[5], list).focus, null, 'iron advice'); const told = advise(list[3], list); same(told.focus.key, 'head', 'practice advice'); same(/your last 3 practice swings/.test(told.why), true, 'words');
});
test('the club of a saved swing can be corrected', () => {
  const was = localStorage.getItem('swings');
  try {
    localStorage.removeItem('swings'); const f = swing({}); keep('x', measure(f, findMoments(f), 'iron'), undefined);
    setClub('x', 'practice'); same(all()[0].club, 'practice', 'changed'); setClub('x', 'junk'); same(all()[0].club, '', 'unknown');
  } finally { if (was === null) localStorage.removeItem('swings'); else localStorage.setItem('swings', was); }
});
test('a problem report has what was written, and leaves the details out when asked', () => {
  const about = detailsOf(['View side']), d = { kind: 'A number looks wrong', text: ' Tempo & 50%? ', details: true };
  same(/View side/.test(about) && /App version [0-9a-f]{7}\n/.test(about), true, 'details'); same(written(d, about).includes('Tempo & 50%?'), true, 'text');
  same(written({ ...d, details: false }, about), 'A number looks wrong\n\nTempo & 50%?', 'without details');
  const link = new URL(issueLink(d, about)); same(link.hostname, 'github.com', 'where'); same(link.searchParams.get('title'), d.kind, 'title'); same(link.searchParams.get('body').includes('50%?'), true, 'body');
  same(issueLink({ ...d, text: 'é'.repeat(9000) }, about).length < 12000, true, 'not endless');
});
// A picture with a soft background and a thin bright line from the hands.
const shaftPicture = (deg, { long = 90, post = true } = {}) => {
  const w = 300, h = 300, g = new Uint8Array(w * h), a = deg * Math.PI / 180, ux = Math.cos(a), uy = Math.sin(a);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const dx = x - 150, dy = y - 150, along = dx * ux + dy * uy, across = Math.abs(dx * uy - dy * ux);
    g[y * w + x] = 90 + 10 * Math.sin(x / 40) + (post && Math.abs(x - 158) < 1.5 ? 90 : 0) + (along > 8 && along < long && across < 1.5 ? 90 : 0);
  }
  return g;
};
test('the club is found in a picture, and a post behind it is not', () => {
  const ways = [60, 75, 200, 230, 260], pics = ways.map((d) => shaftPicture(d));
  const scores = pics.map((g, i) => shaftScores(g, 300, 300, { x: 150, y: 150 }, 60, { near: pics.filter((_, k) => Math.abs(k - i) === 1), far: pics.filter((_, k) => Math.abs(k - i) >= 2) }));
  bestRun(scores.map((s) => s.score), ways.map(() => 0.5)).forEach((a, i) => { const d = Math.abs((a * 2 - ways[i] + 540) % 360 - 180); if (d > 4) throw new Error(`${ways[i]} read as ${a * 2}`); });
  const none = shaftScores(shaftPicture(0, { long: 0, post: false }), 300, 300, { x: 150, y: 150 }, 60);
  same(Math.max(...none.score) < 6, true, 'no club, no line');
});
test('the club is only followed from the side with enough pictures, and its line is compared with the ball', () => {
  for (const faces of [1, -1]) {
    const f = sideSwing({ faces, fps: 240 }), m = findMoments(f), found = { frames: f, moments: m, fps: 240 }, r0 = measure(f, m);
    same(canFollow(found, 'side'), true, 'slow motion'); same(canFollow(found, 'front'), false, 'front'); same(canFollow({ ...found, fps: 30 }, 'side'), false, 'normal speed'); same('plane' in r0, false, 'no club line without the club');
    const hand = (i) => ({ x: (f[i].p[15].x + f[i].p[16].x) / 2, y: (f[i].p[15].y + f[i].p[16].y) / 2 }), foot = (f[m.setup].p[27].y + f[m.setup].p[28].y) / 2, from = hand(m.setup);
    const ball = { x: from.x + faces * 0.16, y: foot + 0.03 };
    const marks = (turn) => f.slice(0, m.impact + 1).map((z, i) => { const h = hand(i), a = Math.atan2(h.y - ball.y, h.x - ball.x) + (i > m.top ? turn * faces * Math.PI / 180 : 0), way = i < m.setup + 8 ? a + Math.PI : a; return { t: z.t, sure: true, p: [h, { x: h.x + Math.cos(way) * 0.25, y: h.y + Math.sin(way) * 0.25 }] }; });
    const on = measure(f, m, 'iron', undefined, marks(0)).plane, one = measure(f, m, 'iron', undefined, marks(25)).plane, other = measure(f, m, 'iron', undefined, marks(-25)).plane;
    near(on.value, 0, 3, 'at the ball'); same(on.grade, 'good', 'grade'); near(Math.abs(one.value), 25, 4, 'turned'); same(Math.sign(one.value), -Math.sign(other.value), 'flat and steep differ');
    same(describe(measure(f, m, 'iron', undefined, marks(0))).list.some((x) => x.id === 'plane'), true, 'shown');
    same(measure(f, m, 'iron', undefined, marks(0).map((s) => ({ ...s, sure: false }))).plane.grade, 'unsure', 'not seen');
  }
});
test('a front and a side swing share one thing to work on', () => {
  const e = (id, view, club, hour, values) => ({ id, view, club, at: new Date(2026, 5, 1, hour).toISOString(), values });
  const front = e('f', 'front', 'iron', 10, { tempo: 3, stance: 1.2, head: 26, sway: 5, arm: 160 });
  const side = e('s', 'side', 'iron', 11, { tempo: 2.2, path: 25, bend: 35, knees: 155, posture: 15, hips: 5 });
  same(partners(front, [front, e('a', 'side', 'iron', 2, {}), side, e('b', 'side', 'driver', 10, {}), e('c', 'front', 'iron', 10, {})]).map((o) => o.id).join(), 's,a', 'same club, other view, closest first');
  const first = firstThing([[front], [side]]);
  same(first.key, 'posture', 'worst one'); same(first.view, 'side', 'view');
  same(firstThing([[{ ...front, values: { head: 10 } }], [{ ...side, values: { tempo: 2.2, path: 25 } }]]), null, 'rough ones don’t count when they’re close');
  same(judged('head', 24, 'driver').grade, 'good', 'driver room'); same(judged('head', 30, 'iron').grade, 'close', 'close'); same(judged('stance', 1.2, '').grade, null, 'no club');
});
test('the backup reminder comes after 10 new swings, and waits after Later', () => {
  const was = localStorage.getItem('backedUp'), list = (n) => Array.from({ length: n }, (_, i) => ({ at: new Date(2026, 5, 1, 0, i).toISOString() }));
  try {
    localStorage.removeItem('backedUp');
    same(unsaved(list(9)), 0, '9'); same(unsaved(list(10)), 10, '10');
    notNow(list(10)); same(unsaved(list(19)), 0, 'later'); same(unsaved(list(20)), 20, '10 more');
    localStorage.setItem('backedUp', JSON.stringify({ at: list(20)[14].at })); same(unsaved(list(20)), 0, 'after a backup'); same(unsaved(list(25)), 10, 'only new ones count');
    localStorage.setItem('backedUp', 'junk'); same(unsaved(list(3)), 0, 'damaged');
  } finally { if (was === null) localStorage.removeItem('backedUp'); else localStorage.setItem('backedUp', was); }
});
test('every pro swing is complete and has every number its view shows', () => {
  same(PROS.length, 4, 'swings'); same(new Set(PROS.map((p) => p.id)).size, 4, 'ids');
  for (const p of PROS) {
    same(p.frames.length, 77, p.id); same(p.frames.every((q) => q.length === 28 && q.every(Number.isFinite)), true, p.id);
    for (const k of VIEWS[p.view].metrics) if (k !== 'balance' && k !== 'plane') same(Number.isFinite(p.values[k]), true, `${p.id} ${k}`);
  }
});

test('lines survive being packed for storage', () => {
  for (const p of PROS) {
    const text = pack(p.frames);
    same(isPacked(text), true, 'valid'); same(JSON.stringify(unpack(text)), JSON.stringify(p.frames), p.id);
  }
  same(isPacked(pack(PROS[0].frames).slice(1)), false, 'cut short'); same(isPacked(null), false, 'missing');
  same(isPacked('<'.repeat(pack(PROS[0].frames).length)), false, 'wrong letters');
});
test('a left-hander is kept as a right-hander, so the lead arm keeps its color', () => {
  const kept = (lefty) => { const { f, m, r } = read({ lefty, fps: 120, noise: 0, bend: 30 }); return linesOf(f, m, r); };
  const [a, b] = [kept(false), kept(true)];
  for (const i of [0, 24, 44, 60]) near(Math.max(...a[i].map((v, n) => Math.abs(v - b[i][n]))), 0, 30, `pose ${i}`);
});

const HANDS = [15, 16], away = (a, b, joints, from, to) => {
  let sum = 0, n = 0;
  for (let i = from; i <= to; i++) for (const j of joints) { sum += (a[i].p[j].x - b[i].p[j].x) ** 2 + (a[i].p[j].y - b[i].p[j].y) ** 2; n++; }
  return Math.sqrt(sum / n);
};
for (const [fps, slow, share] of [[30, 1, 0.95], [60, 1, 0.75], [60, 6, 0.4]]) test(`steadying brings wobbly lines closer to the real swing at ${fps} fps${slow > 1 ? ' in slow motion' : ''}`, () => {
  const truth = swing({ fps, slow, noise: 0 }), m = findMoments(truth);
  // One downswing at 30 fps is only 8 pictures, so a single wobbly swing says little. This averages 20.
  const tries = Array.from({ length: 20 }, () => { const rough = swing({ fps, slow, noise: 0.012 }); return [rough, steady(rough, m)]; });
  for (const [name, a, b, most] of [['whole swing', m.setup, m.finish, share], ['downswing', m.top, m.impact, fps === 30 ? 1.15 : 1]]) {
    const mean = (which) => tries.reduce((sum, t) => sum + away(t[which], truth, HANDS, a, b), 0) / tries.length, was = mean(0), now = mean(1);
    if (now > was * most) throw new Error(`${name}: ${now.toFixed(4)} from ${was.toFixed(4)}`);
  }
});
test('steadying drops a jump, keeps the timing, and never blends across a cut', () => {
  const f = swing({ fps: 60, slow: 6, noise: 0.002 }), m = findMoments(f), mid = (m.setup + m.top) >> 1, real = f[mid].p[15];
  const bad = f.map((q, i) => (Math.abs(i - mid) <= 1 ? { t: q.t, p: q.p.map((w, j) => (j === 15 ? { ...w, x: w.x + 0.2 } : w)) } : q));
  const got = steady(bad, m); near(got[mid].p[15].x, real.x, 0.02, 'jump'); same(got.length, f.length, 'frames'); same(got[9].t, f[9].t, 'times');
  const cut = f.map((q, i) => (i < 40 ? { t: q.t, p: q.p.map((w) => ({ ...w, x: w.x + 0.5 })) } : q)), joined = steady(cut, m);
  near(joined[39].p[23].x, cut[39].p[23].x, 0.01, 'before the cut'); near(joined[40].p[23].x, cut[40].p[23].x, 0.01, 'after it');
});

test('left and right legs that trade places for a moment are put back', () => {
  const f = swing({ fps: 60, noise: 0.002 }), m = findMoments(f), from = m.impact + 8;
  const bad = f.map((q, i) => { if (i < from || i > from + 5) return q; const p = q.p.slice(); for (const j of [11, 23, 25, 27]) [p[j], p[j + 1]] = [p[j + 1], p[j]]; return { t: q.t, p }; });
  const got = steady(bad, m);
  for (let i = from; i < from + 6; i++) near(got[i].p[27].x, f[i].p[27].x, 0.02, `frame ${i - from}`);
  same(unswap(f).every((q, i) => q === f[i]), true, 'a clean swing is left alone');
});

test('a hand that reads far from the club is brought back to the other one', () => {
  const f = swing({ fps: 60, slow: 6, noise: 0.002 }), m = findMoments(f);
  // For a third of the swing the hidden hand reads as down by the hip, with low confidence.
  const bad = f.map((q, i) => (i > m.top - 60 && i < m.top + 30 ? { t: q.t, p: q.p.map((w, j) => (j === 16 ? { x: q.p[24].x, y: q.p[24].y, v: 0.2 } : w)) } : q));
  const got = steady(bad, m);
  for (const i of [m.top - 40, m.top, m.top + 20]) near(Math.hypot(got[i].p[16].x - f[i].p[16].x, got[i].p[16].y - f[i].p[16].y), 0, 0.02, `frame ${i - m.top} from the top`);
  same(bad[m.top].p[16].v, 0.2, 'the readings themselves are left alone');
});

test('the live preview is calmer at rest, keeps up with a swing, and drops a lost body', () => {
  const truth = swing({ fps: 30, wait: 2, noise: 0 }), rough = swing({ fps: 30, wait: 2, noise: 0.012 }), m = findMoments(truth);
  const run = (frames) => { const go = follow(); return frames.map((f) => ({ t: f.t, p: go(f.p, f.t) })); };
  const shake = (f) => { let sum = 0; for (let i = 20; i < 50; i++) for (const j of JOINTS) sum += Math.hypot(f[i + 1].p[j].x - f[i].p[j].x, f[i + 1].p[j].y - f[i].p[j].y); return sum; };
  if (shake(run(rough)) > shake(rough) * 0.4) throw new Error(`still shaking: ${(shake(run(rough)) / shake(rough)).toFixed(2)}`);
  near(away(run(truth), truth, HANDS, m.setup, m.finish), 0, 0.03, 'lag');
  const go = follow(), p = truth[0].p;
  go(p, 1); same(go(null, 1.05) !== null, true, 'one missed frame'); same(go(null, 1.3), null, 'gone'); same(go(p, 1.4), p, 'back again');
});

const past = (n, make) => Array.from({ length: n }, (_, i) => ({ id: `${i}`, at: new Date(2026, 0, 1, i).toISOString(), club: 'iron', view: 'front', ...make(i) }));
test('consistency is high for matching swings, low for scattered ones, and names what varies', () => {
  const rows = (n, wobble) => past(n, (i) => ({ values: { tempo: 3 + (i % 2) * 0.1, stance: 1.2, head: 12 + (i % 2) * wobble, sway: 5, arm: 160 } }));
  same(consistency(rows(4, 1), 'front'), null, 'too few');
  const tight = consistency(rows(10, 1), 'front'), loose = consistency(rows(10, 30), 'front');
  same(tight.score, 100, 'tight'); same(tight.loosest, null, 'nothing varies'); same(loose.score, 80, 'one of five all over'); same(loose.loosest, 'head', 'loosest');
  same(consistency([...rows(10, 30), ...rows(10, 1)], 'front').before, 80, 'the ten before');
});
test('a saved number is judged the way it’s shown', () => {
  same([METRICS.tempo.format(4.55), judged('tempo', 4.55, 'driver').grade].join(), '4.5 to 1,good', 'shown as 4.5');
  same(judged('tempo', 4.56, 'driver').grade, 'close', 'shown as 4.6');
});

test('good shots are only called different when the gap is big and steady', () => {
  const marked = (gap, noise) => past(24, (i) => ({ shot: i % 2 ? 'good' : ['left', 'right', 'mishit'][i % 3], values: { tempo: 3, head: 20 - (i % 2 ? gap : 0) + ((i * 7) % 5 - 2) * noise } }));
  const found = goodShots(marked(10, 1), 'front'); same(found.found.length, 1, 'found'); same(found.found[0].key, 'head', 'what'); near(found.found[0].other - found.found[0].good, 10, 1, 'by how much');
  same(goodShots(marked(2, 1), 'front').found.length, 0, 'too small'); same(goodShots(marked(6, 9), 'front').found.length, 0, 'could be luck');
  same(goodShots(marked(10, 1).slice(0, 8), 'front').enough, false, 'too few');
});
test('a goal counts swings since it was set, against the good range', () => {
  const list = past(20, (i) => ({ values: { head: i < 10 ? 30 : 15 } })), p = goalProgress({ metric: 'head', since: list[10].at }, list);
  same(p.swings, 10, 'swings'); same(p.hits, 10, 'hits'); same(p.before, 30, 'before'); same(p.now, 15, 'now');
  same(inRange('head', 20.4, 'iron'), true, 'rounds like the screen'); same(inRange('stance', 1.2, ''), null, 'no club');
  for (const k of Object.keys(METRICS)) for (const v of [0, 1000, undefined]) same(drillFor(k, v, METRICS[k].good('iron')).length, 2, `drill for ${k}`);
});
test('the famous golfers are complete, and a file of them loaded earlier is not listed twice', () => {
  same(GOLFERS.length, 24, 'swings'); same(new Set(GOLFERS.map((g) => g.id)).size, 24, 'ids: each golfer, view and club once');
  for (const g of GOLFERS) {
    same(isPacked(g.lines) && Object.hasOwn(CLUBS, g.club) && g.name.length > 0, true, g.id);
    for (const [k, v] of Object.entries(g.values)) same(VIEWS[g.view].metrics.includes(k) && Number.isFinite(v), true, `${g.id} ${k}`);
  }
  for (const view of ['front', 'side']) for (const r of rivals(view)) same(r.view === view && r.frames.length, 77, r.label);
  same(addGolfer({ ...GOLFERS[0], id: GOLFERS[0].id.replace('tour|', 'golfer|') }), false, 'already built in');
});
test('added golfers are kept, offered first, backed up, and checked', () => {
  const before = localStorage.getItem('golfers'), goalBefore = localStorage.getItem('goal'), swingsBefore = localStorage.getItem('swings');
  try {
    localStorage.removeItem('golfers');
    const g = { id: 'g1', name: '  A golfer ', club: 'iron', view: 'front', values: { tempo: 3.123, bend: 30 }, lines: pack(PROS[0].frames) };
    same(addGolfer(g), true, 'kept'); same(JSON.stringify(added()[0].values), '{"tempo":3.12}', 'only this view’s numbers');
    same(rivals('front')[0].label, 'A golfer, iron', 'first'); same(rivals('side').some((x) => x.id === 'g1'), false, 'other view');
    same(addGolfer({ ...g, club: 'driver' }) && added().length, 1, 'same id replaces');
    same(addGolfer({ ...g, id: 'g2', lines: '<img>' }) || addGolfer({ ...g, id: 'g3', name: ' ' }) || addGolfer({ ...g, id: 'g4', view: 'constructor' }), false, 'bad ones refused');
    const file = backup(); removeGolfer('g1'); same(added().length, 0, 'removed'); same(restore(file).golfers, 1, 'one new'); same(added()[0].club, 'driver', 'restored'); same(restore(file).golfers, 0, 'not added twice'); same(restore('{}'), null, 'not a backup');
    for (let i = 0; i < 59; i++) addGolfer({ ...g, id: `more${i}` });
    same(addGolfer({ ...g, id: 'extra' }), false, 'a full list refuses more'); same(added().length === 60 && added()[0].id, 'g1', 'and drops nobody');
    same(restore(JSON.stringify({ app: 'swing-check', swings: [], golfers: [{ ...g, id: 'late' }] })).golfers, 0, 'nor does a file'); same(added().length, 60, 'still full');
    same(addGolfer({ ...g, name: 'Fixed' }) && added().length, 60, 'a full list can still correct one');
  } finally { for (const [k, v] of [['golfers', before], ['goal', goalBefore], ['swings', swingsBefore]]) if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); }
});
test('results read well out loud', () => {
  const { r } = read({ head: 0.4 }), told = describe(r, true), text = spoken(told, 'head');
  same(/^Head movement \d+ percent, (good|close|needs work)\. Tempo [\d.]+ to 1\./.test(text), true, text);
  same(/[%°×–]/.test(spoken(describe(read({ sideOn: true }).r, true)) + text), false, 'no symbols');
});

// Phones only fetch a new version when this list changes, so a forgotten stamp.command would keep them on the old one.
{
  const list = JSON.parse((await (await fetch('../sw.js')).text()).match(/const FILES = (\{[^}]*\});/)[1]);
  const wrong = (await Promise.all(Object.entries(list).map(async ([path, want]) => {
    const sum = await crypto.subtle.digest('SHA-256', await (await fetch(`../${path}`)).arrayBuffer());
    return [...new Uint8Array(sum)].map((b) => b.toString(16).padStart(2, '0')).join('').startsWith(want) ? null : path;
  }))).filter(Boolean);
  const page = await (await fetch('../index.html')).text(), asked = [...page.matchAll(/(?:href|src)="((?:js|css|example)\/[^"]+)"/g)].map((m) => m[1]);
  test('sw.js lists every file as it is now', () => {
    same(wrong.join(), '', 'changed since stamp.command was run');
    same(asked.filter((f) => !(f in list)).join(), '', 'missing from the list');
  });
}

document.title = failed ? `${failed} failed` : 'all passed';
document.body.dataset.done = '1';
