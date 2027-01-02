// What a group of past swings says together. Every list is for one view and one club, oldest first:
// a driver and a wedge swing are meant to differ, so mixing them would say nothing.
import { METRICS, VIEWS, inside, isPractice, unsureBy } from './advice.js';
import { MARKS, middle as between, unpack } from './lines.js';
import { POINT } from './swing.js';

const mean = (list) => list.reduce((a, b) => a + b, 0) / list.length;
const middle = (list) => { const s = [...list].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const spread = (list) => { const m = mean(list); return Math.sqrt(list.reduce((s, v) => s + (v - m) ** 2, 0) / (list.length - 1)); };
const valuesOf = (swings, key) => swings.filter((e) => key in e.values).map((e) => e.values[key]);

export const ENOUGH = 5; // swings needed before saying anything
const RECENT = 10;

// Whether a value is in the good range, judged on the number people see. null without a range.
export function inRange(key, value, club) {
  const good = METRICS[key].good(club);
  return good ? inside(key, value, good) : null;
}

// The newest swings like this one, up to and including it, which are judged together.
export const TOGETHER = 3; // the fewest that say more than one swing does
const MOST = 5, DAYS = 30;
export const lately = (e, swings) => swings.filter((o) => o.view === e.view && o.club === e.club && o.at <= e.at && Date.parse(e.at) - Date.parse(o.at) < DAYS * 864e5).slice(-MOST);

// Did this saved swing's head move toward the target? A driver's extra room is only for a head that stays back.
function headForward(e) {
  if (!e.lines) return false;
  const at = unpack(e.lines).slice(0, MARKS[2] + 1).map((pose) => between(pose, POINT.leftEar).x - between(pose, POINT.leftAnkle).x);
  return at.map((x) => x - at[0]).reduce((a, b) => (Math.abs(b) > Math.abs(a) ? b : a), 0) > 0;
}

// The one thing to work on from a few groups of swings. Each group has one view and one club, and is judged by its middle
// numbers, so one odd swing or rough reading doesn't decide. With fewer than three, only the newest counts, and tempo and
// hand path only when they're clearly off, because a saved number doesn't say whether it was a rough reading.
export function biggestIssue(groups) {
  const rank = { work: 2, close: 1 };
  return groups.map((list) => (list.length < TOGETHER ? list.slice(-1) : list)).flatMap((list) => VIEWS[list[0].view].metrics.map((key) => {
    const had = list.filter((e) => key in e.values), { view } = list[0];
    if (had.length < Math.min(TOGETHER, list.length)) return null; // too few have this number
    const ahead = had.map((e) => key === 'head' && headForward(e)), forward = ahead.filter(Boolean).length > had.length / 2;
    const club = forward ? '' : list[0].club, value = middle(had.map((e) => e.values[key]));
    const m = { key, view, value, ...judged(key, value, club), forward, count: had.length, out: had.filter((e, i) => inRange(key, e.values[key], ahead[i] ? '' : e.club) === false).length };
    if (key === 'balance') m.off /= 1.5; // a step at the end matters less than what led to it
    return m.grade === 'close' && had.length < TOGETHER && (key === 'tempo' || key === 'path') ? null : m;
  })).filter((m) => m && rank[m.grade]).sort((a, b) => rank[b.grade] - rank[a.grade] || b.off - a.off)[0] ?? null;
}

// Did a number change after a drill? check: { metric, view, before: [ids], since } from drill.js. Returns null if the swings
// from before are gone. word: reached or better (closer to the good range), same (it changes this much by itself), past
// (over to the other side), worse, or fine (good both times). missed: why the newest swing doesn't count.
export function drillResult({ metric, view, before, since }, swings) {
  const had = swings.filter((e) => before.includes(e.id) && e.view === view && metric in e.values), { club } = had.at(-1) ?? {};
  const first = had.filter((e) => e.club === club), later = swings.filter((e) => e.at > since && !before.includes(e.id));
  if (!first.length) return null;
  const then = later.filter((e) => e.view === view && e.club === club && metric in e.values).slice(-MOST), last = later.at(-1);
  const missed = !last || then.includes(last) ? null : last.view !== view ? 'view' : last.club !== club ? 'club' : 'unread';
  const forward = metric === 'head' && first.filter(headForward).length > first.length / 2, range = METRICS[metric].good(forward ? '' : club);
  const unit = metric === 'tempo' || metric === 'stance' ? 0.1 : 1, steps = (v) => Math.round(v / unit), write = (n) => (unit === 1 ? `${n}${/°/.test(METRICS[metric].format(n)) ? '°' : '%'}` : (n * unit).toFixed(1));
  const sum = (list) => ({ value: middle(list.map((e) => e.values[metric])), count: list.length });
  const was = sum(first), out = { club, forward, range, before: was, now: null, missed };
  if (!then.length) return out;
  // Each reading can be off, and no two swings are alike. More swings make the middle one surer.
  const loose = (list) => {
    const values = list.map((e) => e.values[metric]), off = middle(list.map((e) => e.off?.[metric] ?? unsureBy(metric, e.values[metric])));
    return Math.hypot(off, Math.max(METRICS[metric].noise, list.length >= TOGETHER ? spread(values) * 1.3 : 0)) / Math.sqrt(list.length);
  };
  // Judged on the numbers people see, so the words never disagree with them.
  const now = sum(then), change = Math.abs(steps(now.value) - steps(was.value)), room = Math.ceil(Math.hypot(loose(first), loose(then)) / unit - 1e-9);
  const miss = (v) => { const s = steps(v) * unit; return !range || (s >= range[0] - 1e-9 && s <= range[1] + 1e-9) ? 0 : s < range[0] ? s - range[0] : s - range[1]; };
  const a = miss(was.value), b = miss(now.value);
  const word = change <= room ? 'same' : !b ? (a ? 'reached' : 'fine') : a && Math.sign(a) !== Math.sign(b) ? 'past' : Math.abs(b) < Math.abs(a) ? 'better' : 'worse';
  return { ...out, now, change: write(change), room: write(room), word };
}

// The grade of a saved number, and how far off it is: 1 is the far edge of "close". No grade without a range.
export function judged(key, value, club) {
  const good = METRICS[key].good(club), close = METRICS[key].close(club);
  if (!good) return { grade: null, off: 0, club };
  if (inRange(key, value, club)) return { grade: 'good', off: 0, club };
  const low = value < good[0], room = Math.abs(low ? good[0] - close[0] : close[1] - good[1]) || 1;
  const off = Math.abs(value - (low ? good[0] : good[1])) / room;
  return { grade: off <= 1 ? 'close' : 'work', off, club };
}

// How alike the last swings are, 0 to 100. Every measurement's spread is compared with how much it
// wanders by itself: half of that or less is 100, three times that or more is 0.
export function consistency(swings, view) {
  const rate = (part) => {
    const rows = VIEWS[view].metrics.map((key) => ({ key, values: valuesOf(part, key) })).filter((r) => r.values.length >= ENOUGH)
      .map((r) => ({ key: r.key, wander: spread(r.values) / METRICS[r.key].noise }));
    if (!rows.length) return null;
    return { score: Math.round(mean(rows.map((r) => Math.min(1, Math.max(0, (3 - r.wander) / 2.5)))) * 100), rows };
  };
  const now = rate(swings.slice(-RECENT));
  if (!now) return null;
  const loosest = now.rows.reduce((a, b) => (b.wander > a.wander ? b : a));
  return {
    score: now.score, count: Math.min(RECENT, swings.length), before: rate(swings.slice(-2 * RECENT, -RECENT))?.score ?? null,
    word: now.score >= 75 ? 'Very repeatable' : now.score >= 50 ? 'Fairly repeatable' : 'Changes a lot from swing to swing',
    loosest: loosest.wander > 1 ? loosest.key : null,
  };
}

// What's different about the shots marked good. Only says so when the gap is bigger than the
// measurement's own wander and unlikely to be luck.
export function goodShots(swings, view) {
  const good = swings.filter((e) => e.shot === 'good'), other = swings.filter((e) => e.shot && e.shot !== 'good');
  if (good.length < ENOUGH || other.length < ENOUGH) return { good: good.length, other: other.length, enough: false, found: [] };
  const found = VIEWS[view].metrics.map((key) => {
    const [a, b] = [valuesOf(good, key), valuesOf(other, key)];
    if (a.length < ENOUGH || b.length < ENOUGH) return null;
    const gap = mean(a) - mean(b), doubt = Math.sqrt(spread(a) ** 2 / a.length + spread(b) ** 2 / b.length);
    return Math.abs(gap) > METRICS[key].noise && Math.abs(gap) > 2.5 * doubt ? { key, good: mean(a), other: mean(b), size: Math.abs(gap) / METRICS[key].noise } : null;
  }).filter(Boolean).sort((x, y) => y.size - x.size);
  return { good: good.length, other: other.length, enough: true, found };
}

// Practice swings without a club aren't part of it.
// A goal so far: { swings, hits, before, now } since it was set. before is from the swings leading up to it.
export function goalProgress(goal, swings) {
  const fits = swings.filter((e) => goal.metric in e.values && !isPractice(e.club));
  const since = fits.filter((e) => e.at >= goal.since), prior = fits.filter((e) => e.at < goal.since).slice(-RECENT);
  const average = (list) => (list.length >= 3 ? mean(valuesOf(list, goal.metric)) : null);
  const judged = since.map((e) => inRange(goal.metric, e.values[goal.metric], e.club)).filter((v) => v != null);
  return { swings: since.length, judged: judged.length, hits: judged.filter(Boolean).length, before: average(prior), now: average(since.slice(-RECENT)) };
}
