// One thing to practice for a week or two: kept in this browser, shown on the start and progress screens.
import { METRICS, VIEWS, drillFor } from './advice.js';
import { goalProgress } from './insights.js';
import { el } from './dom.js';

const KEY = 'goal', DAY = 864e5;
const clean = (g) => (g && Object.hasOwn(METRICS, g.metric) && [7, 14].includes(g.days) && !Number.isNaN(Date.parse(g.since)) ? { metric: g.metric, days: g.days, since: new Date(g.since).toISOString() } : null);

export function goal() { try { return clean(JSON.parse(localStorage.getItem(KEY))); } catch { return null; } }
export function setGoal(metric, days = 7) { keepGoal({ metric, days, since: new Date().toISOString() }); }
export function keepGoal(g) { try { if (clean(g)) localStorage.setItem(KEY, JSON.stringify(clean(g))); } catch { /* not kept */ } }
export function dropGoal() { try { localStorage.removeItem(KEY); } catch { /* nothing to drop */ } }

const daysLeft = (g) => Math.ceil((Date.parse(g.since) + g.days * DAY - Date.now()) / DAY);
const ofSwings = (p) => (p.judged ? `${p.hits} of ${p.judged} ${p.judged === 1 ? 'swing' : 'swings'} in the good range` : p.swings ? `${p.swings} ${p.swings === 1 ? 'swing' : 'swings'} so far. Choose a club to see how many are in the good range` : 'No swings yet');

// One line for the start screen, or null.
export function goalLine(swings) {
  const g = goal();
  return g && `Your goal: ${METRICS[g.metric].name.toLowerCase()}. ${ofSwings(goalProgress(g, swings))}.`;
}

// The card on the progress screen. redraw runs after a change.
export function goalCard(swings, redraw) {
  const g = goal();
  if (!g) {
    const what = el('select', {}, ...Object.values(VIEWS).map((v) => { const o = el('optgroup', {}, ...v.metrics.map((k) => new Option(METRICS[k].name, k))); o.label = v.name; return o; }));
    const time = el('select', {}, new Option('1 week', 7), new Option('2 weeks', 14));
    what.setAttribute('aria-label', 'What to work on'); time.setAttribute('aria-label', 'For how long');
    return el('details', { className: 'extra goal' }, el('summary', { textContent: 'Set a practice goal' }),
      el('p', { textContent: 'Pick one thing to work on. You get a drill for it, and it’s tracked from today.' }),
      el('div', { className: 'row club' }, what, time),
      el('button', { className: 'main', textContent: 'Start', onclick: () => { setGoal(what.value, +time.value); redraw(); } }));
  }
  const p = goalProgress(g, swings), { name, format, good } = METRICS[g.metric];
  const last = swings.findLast((e) => g.metric in e.values), left = daysLeft(g);
  const range = good(last?.club ?? '');
  const [title, fix] = drillFor(g.metric, last?.values[g.metric], range);
  const view = VIEWS.front.metrics.includes(g.metric) ? (VIEWS.side.metrics.includes(g.metric) ? 'the front or side' : 'the front') : 'the side';
  return el('section', { className: 'focus goal' },
    el('p', { className: 'small', textContent: `Your goal${left > 0 ? `, ${left} ${left === 1 ? 'day' : 'days'} left` : ' is finished'}` }),
    el('h2', { textContent: name }),
    el('p', {}, el('b', { textContent: `${ofSwings(p)}.` }), p.now != null && p.before != null ? ` You average ${format(p.now)} now, and ${format(p.before)} before you started.` : p.now != null ? ` You average ${format(p.now)}.` : ''),
    left > 0 ? el('p', {}, el('b', { textContent: `${title}. ` }), `${fix} Film from ${view} to measure it.`) : el('p', { textContent: 'Keep going with this one, or pick something new.' }),
    el('div', { className: 'row' },
      left > 0 ? null : el('button', { className: 'main', textContent: 'Another week', onclick: () => { setGoal(g.metric); redraw(); } }),
      el('button', { textContent: left > 0 ? 'Change goal' : 'Pick a new goal', onclick: () => { dropGoal(); redraw(); } })));
}
