// Keeps the numbers and body lines from past swings in this browser. No video is stored.
import { added, restoreGolfers } from './golfers.js';
import { CLUBS } from './swing.js';
import { METRICS, VIEWS, SHOTS, offBy } from './advice.js';
import { isPacked } from './lines.js';
import { goal, keepGoal } from './goal.js';

const KEY = 'swings', MOST = 1000;
const TIMING = 2; // goes up when tempo starts being timed differently, so older ones aren't compared with new ones
const WITH_LINES = 300; // the newest swings that also keep their lines, about 1.3 MB of the 5 MB browsers allow

// Only keeps what a real entry can contain, so a damaged or edited backup can't break anything.
function clean(e) {
  if (!e || typeof e.id !== 'string' || !Object.hasOwn(VIEWS, e.view) || !e.values || typeof e.values !== 'object') return null;
  const at = new Date(e.at);
  if (Number.isNaN(at.getTime())) return null;
  const values = {};
  for (const k of VIEWS[e.view].metrics) if (Number.isFinite(e.values[k])) values[k] = Math.round(e.values[k] * 100) / 100;
  // A tempo that was timed the old way is kept to look at, but it isn't charted, averaged or compared.
  const older = e.timing === TIMING ? undefined : values.tempo ?? e.olderTempo;
  if (older !== undefined) delete values.tempo;
  if (!Object.keys(values).length && older === undefined) return null;
  const entry = { id: e.id.slice(0, 200), at: at.toISOString(), club: Object.hasOwn(CLUBS, e.club) ? e.club : '', view: e.view, values, timing: TIMING };
  if (Number.isFinite(older ?? e.olderTempo) && !('tempo' in values)) entry.olderTempo = Math.round((older ?? e.olderTempo) * 100) / 100;
  // How far off each reading can be, which depends on the video. See drill.js.
  const off = Object.fromEntries(Object.keys(values).filter((k) => Number.isFinite(e.off?.[k]) && e.off[k] >= 0).map((k) => [k, Math.round(e.off[k] * 100) / 100]));
  if (Object.keys(off).length) entry.off = off;
  if (isPacked(e.lines)) entry.lines = e.lines;
  if (Object.hasOwn(SHOTS, e.shot)) entry.shot = e.shot;
  return entry;
}

const tidy = (list) => {
  const byId = new Map();
  for (const e of list.map(clean)) if (e) byId.set(e.id, { ...byId.get(e.id), ...e });
  return [...byId.values()].sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0)).slice(-MOST);
};

export function all() { // oldest first
  try { const list = JSON.parse(localStorage.getItem(KEY) ?? '[]'); return Array.isArray(list) ? tidy(list) : []; } catch { return []; }
}
function write(list) {
  const swings = tidy(list);
  for (const most of [WITH_LINES, 50, 0]) { // if storage is full, the numbers matter more than old lines
    let room = most;
    for (const e of [...swings].reverse()) if (e.lines && room-- <= 0) delete e.lines;
    try { localStorage.setItem(KEY, JSON.stringify(swings)); return true; } catch { /* try with fewer */ }
  }
  return false;
}

// Adds a swing, or updates it if it's already there (after changing the club, for example).
// Returns whether it was kept.
export function keep(id, result, lines) {
  const values = {}, off = {};
  for (const k of VIEWS[result.view]?.metrics ?? []) {
    const m = result[k];
    if (m && Number.isFinite(m.value) && !['angle', 'unsure'].includes(m.grade)) { values[k] = m.value; off[k] = offBy(k, result); }
  }
  const list = all(), old = list.find((e) => e.id === id);
  const entry = clean({ id, at: old?.at ?? new Date().toISOString(), club: result.club ?? '', view: result.view, values, off, timing: TIMING, lines, shot: old?.shot });
  if (!entry) return false;
  return write([...list.filter((e) => e.id !== id), entry]);
}
// How the ball flew: a key of SHOTS, or nothing to clear it.
export const setShot = (id, shot) => write(all().map((e) => (e.id === id ? { ...e, shot } : e)));
export const setClub = (id, club) => write(all().map((e) => (e.id === id ? { ...e, club } : e)));
export const shotOf = (id) => all().find((e) => e.id === id)?.shot;
export const remove = (id) => write(all().filter((e) => e.id !== id));
export const removeAll = () => write([]);

// Loads a backup file and returns what to tell the person.
export async function loadFile(file) {
  const got = file.size < 5e6 ? restore(await file.text()) : null;
  if (!got) return 'That file isn’t from Swing Check, so nothing was changed.';
  const count = (n, word) => (n ? `${n} ${word}${n === 1 ? '' : 's'}` : '');
  const news = [count(got.swings, 'swing'), count(got.golfers, 'golfer swing')].filter(Boolean).join(' and ');
  return news ? `Added ${news}.` : 'Everything in that file was already here, or there’s no room for it.';
}

export const backup = () => JSON.stringify({ app: 'swing-check', version: 1, swings: all(), goal: goal(), golfers: added() }, null, 1);
// Adds the swings and golfers from a backup to the ones already here. Returns how many of each are new,
// or null if it isn't a backup.
export function restore(text) {
  let data;
  try { data = JSON.parse(text); } catch { return null; }
  if (data?.app !== 'swing-check' || !Array.isArray(data.swings)) return null;
  if (!goal()) keepGoal(data.goal);
  const golfers = restoreGolfers(data.golfers), before = all();
  write([...data.swings, ...before]);
  return { swings: all().length - before.length, golfers };
}

const mean = (list) => list.reduce((a, b) => a + b, 0) / list.length;

// The average of the last few earlier swings with the same club and view, or null if there are under 3.
export function usual(id, result, key) {
  const past = all().filter((e) => e.id !== id && e.view === result.view && e.club === (result.club ?? '') && key in e.values).slice(-5);
  return past.length >= 3 ? { value: mean(past.map((e) => e.values[key])), count: past.length } : null;
}

// Compares the latest values with the same number before them: 3 and 3 at first, up to 5 and 5.
// good is [low, high] or null.
export function trend(key, values, good) {
  if (values.length < 6) return null;
  const count = Math.min(5, Math.floor(values.length / 2));
  const now = mean(values.slice(-count)), before = mean(values.slice(-2 * count, -count));
  const change = now - before, real = Math.abs(change) > METRICS[key].noise;
  let word = 'steady';
  if (good) {
    const miss = (v) => Math.max(0, good[0] - v, v - good[1]);
    const gain = miss(before) - miss(now);
    if (miss(now) === 0 && miss(before) === 0) word = 'good';
    else if (real && gain > 0) word = miss(now) === 0 ? 'reached' : 'better';
    else if (real && gain < 0) word = 'worse';
  }
  return { now, before, word, count };
}
