// Does a drill help? One number before it and after it, and whether it changed by more than it does by itself.
// Only which swings came before is kept, in this browser. insights.js does the comparing.
import { METRICS, VIEWS, HEAD_FORWARD, clubName, drillFor, isPractice, withClub } from './advice.js';
import { drillResult } from './insights.js';
import { el } from './dom.js';

const KEY = 'drill', DAY = 864e5, LONGEST = 7 * DAY; // after a week, more has changed than the drill
const TODAY = DAY / 2, MOST = 5;
const clean = (c) => (c && Object.hasOwn(METRICS, c.metric) && Object.hasOwn(VIEWS, c.view) && VIEWS[c.view].metrics.includes(c.metric) && Array.isArray(c.before) && c.before.length && c.before.every((id) => typeof id === 'string') && !Number.isNaN(Date.parse(c.since))
  ? { metric: c.metric, view: c.view, before: c.before.slice(0, MOST), since: new Date(c.since).toISOString() } : null);

export function drill(now = Date.now()) {
  try { const c = clean(JSON.parse(localStorage.getItem(KEY))); return c && now - Date.parse(c.since) < LONGEST ? c : null; } catch { return null; }
}
export function dropDrill() { try { localStorage.removeItem(KEY); } catch { /* nothing to drop */ } }

// e: the swing it starts from. Others like it from the same day count as "before" too.
export function startDrill(metric, e, swings, now = new Date()) {
  const today = swings.filter((o) => o.view === e.view && o.club === e.club && metric in o.values && now - Date.parse(o.at) < TODAY).slice(-MOST);
  const check = clean({ metric, view: e.view, before: (today.some((o) => o.id === e.id) ? today : [e]).map((o) => o.id), since: now.toISOString() });
  try { localStorage.setItem(KEY, JSON.stringify(check)); } catch { /* not kept */ }
  return check;
}

const TITLES = { reached: 'Better, and now in the good range', better: 'Better', same: 'Too close to call', past: 'Too far the other way', worse: 'Not better this time', fine: 'Still in the good range' };
const swingsOf = (n) => `${n} ${n === 1 ? 'swing' : 'swings'}`;

// The card, or null when nothing is being checked. next goes to where another swing can be filmed, and is left out on that screen.
export function drillCard(swings, redraw, next) {
  const check = drill(), r = check && drillResult(check, swings);
  if (!r) return null;
  const { metric, view } = check, { name, format } = METRICS[metric], { before, now } = r;
  const [title, fix] = r.forward ? HEAD_FORWARD : drillFor(metric, before.value, r.range);
  const how = `from the ${view}${withClub(r.club) || ', with no club chosen'}`;
  const side = (label, v) => el('div', {}, el('small', { textContent: label }), el('span', { className: 'value', textContent: format(v.value) }), el('small', { textContent: swingsOf(v.count) }));
  const missed = { view: `The last swing wasn’t filmed from the ${view}, so it doesn’t count here.`, club: `The last swing has a different club, so it doesn’t count here. It has to be ${isPractice(r.club) ? 'a practice swing without one' : r.club ? `the ${clubName(r.club).toLowerCase()}` : 'left without a club'}, like before.`, unread: `${name} couldn’t be measured in the last swing, so it doesn’t count here.` }[r.missed];
  return el('section', { className: 'card drill' },
    el('p', { className: 'eyebrow', textContent: now ? `Drill check, ${name.toLowerCase()}` : 'Drill check' }),
    el('h2', { textContent: now ? TITLES[r.word] : title }),
    now ? el('div', { className: 'before-now' }, side('Before', before), side('After', now)) : null,
    el('p', { textContent: now ? `It changed by ${r.change}. Up to ${r.room} can happen by itself.${now.count < 3 ? ` Film ${3 - now.count} more for a surer answer.` : r.word === 'reached' || r.word === 'better' ? ' Check again another day to see if it lasts.' : ''}` : fix }),
    now ? el('p', { className: 'small', textContent: `The drill: ${fix}` })
      : el('p', {}, el('b', { textContent: `${name} before: ${format(before.value)}. ` }), `Do the drill for a few minutes. Then film 1 to 3 swings ${how}, from the same spot and at the same video speed.`),
    missed ? el('p', { className: 'small', textContent: missed }) : null,
    el('div', { className: 'row' },
      next ? el('button', { className: 'main', textContent: 'Next swing', onclick: next }) : null,
      el('button', { textContent: now ? 'Finish' : 'Stop', onclick: () => { dropDrill(); redraw(); } })));
}
