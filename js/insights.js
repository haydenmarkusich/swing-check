// What a group of past swings says together. Every list is for one view and one club, oldest first:
// a driver and a wedge swing are meant to differ, so mixing them would say nothing.
import { METRICS, VIEWS } from './advice.js';

const mean = (list) => list.reduce((a, b) => a + b, 0) / list.length;
const spread = (list) => { const m = mean(list); return Math.sqrt(list.reduce((s, v) => s + (v - m) ** 2, 0) / (list.length - 1)); };
const valuesOf = (swings, key) => swings.filter((e) => key in e.values).map((e) => e.values[key]);

export const ENOUGH = 5; // swings needed before saying anything
const RECENT = 10;

// Whether a value is in the good range, judged on the number people see. null without a range.
export function inRange(key, value, club) {
  const good = METRICS[key].good(club);
  if (!good) return null;
  const shown = key === 'tempo' || key === 'stance' ? Number(value.toFixed(1)) : Math.round(value);
  return shown >= good[0] && shown <= good[1];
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

// A goal so far: { swings, hits, before, now } since it was set. before is from the swings leading up to it.
export function goalProgress(goal, swings) {
  const fits = swings.filter((e) => goal.metric in e.values);
  const since = fits.filter((e) => e.at >= goal.since), prior = fits.filter((e) => e.at < goal.since).slice(-RECENT);
  const average = (list) => (list.length >= 3 ? mean(valuesOf(list, goal.metric)) : null);
  const judged = since.map((e) => inRange(goal.metric, e.values[goal.metric], e.club)).filter((v) => v != null);
  return { swings: since.length, judged: judged.length, hits: judged.filter(Boolean).length, before: average(prior), now: average(since.slice(-RECENT)) };
}
