// The start screen: the last swing as moving lines, how things are going, and the newest swings.
import { METRICS, VIEWS, SHOTS, clubName, dayTime, isPractice } from './advice.js';
import { consistency, inRange, goalProgress, ENOUGH } from './insights.js';
import { goal } from './goal.js';
import { play, thumb } from './figure.js';
import { PROS, unpack } from './lines.js';
import { reminder } from './backup.js';
import { drillCard } from './drill.js';
import { el, ring, icon } from './dom.js';

const $ = (id) => document.getElementById(id);
const day = (at) => new Date(at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });

// What the last swing's numbers say, in a line.
function verdict(e) {
  const out = VIEWS[e.view].metrics.filter((k) => k in e.values && inRange(k, e.values[k], e.club) === false).map((k) => METRICS[k].name.toLowerCase());
  return out.length ? `Outside the good range: ${out.join(', ')}.` : 'Everything measured was in the good range.';
}

// A swing in a list. more: what opens underneath, or an action when it's tapped.
export function swingRow(e, tap) {
  const row = el(tap ? 'button' : 'summary', { className: 'swing-row' },
    thumb(e.lines && unpack(e.lines)),
    el('span', { className: 'swing-name' }, el('b', { textContent: clubName(e.club) }), el('small', { textContent: `${dayTime(e.at)}${e.view === 'side' ? ', side' : ''}` })),
    e.shot ? el('span', { className: `tag ${e.shot === 'good' ? 'yes' : ''}`, textContent: SHOTS[e.shot] }) : null,
    'tempo' in e.values ? el('span', { className: 'swing-value' }, el('span', { className: 'value', textContent: e.values.tempo.toFixed(1) }), el('small', { textContent: 'tempo' })) : null);
  if (tap) row.onclick = tap;
  return row;
}

// actions: { practice(), trends(), swing(id) }
export function drawHome(swings, actions) {
  const last = swings.at(-1), kept = swings.findLast((e) => e.lines);
  $('heroLabel').textContent = last ? `Last swing, ${day(last.at)}` : 'Swing Check';
  $('heroTitle').textContent = !last ? 'See what your swing is doing' : 'tempo' in last.values && !isPractice(last.club) ? `${METRICS.tempo.format(last.values.tempo)} tempo` : 'Ready for another?';
  $('heroText').textContent = last ? verdict(last) : 'Film it from the front or side. You get your numbers and one thing to work on.';
  play($('heroFigure'), last?.lines ? unpack(last.lines) : last && kept ? unpack(kept.lines) : PROS[0].frames);

  $('examples').hidden = false;
  (last ? $('filmExamples') : $('homeExamples')).append($('examples'));

  const safe = () => { const note = reminder(safe); $('keepSafe').replaceChildren(...(note ? [note] : [])); $('keepSafe').hidden = !note; };
  safe();
  const checking = () => { const card = drillCard(swings, checking); $('drillHome').replaceChildren(...(card ? [card] : [])); $('drillHome').hidden = !card; };
  checking();
  const tiles = $('tiles');
  tiles.hidden = !last;
  if (last) {
    const alike = swings.filter((e) => e.view === last.view && e.club === last.club), steady = consistency(alike, last.view);
    const g = goal(), p = g && goalProgress(g, swings), left = ENOUGH - alike.length;
    tiles.replaceChildren(
      el('button', { className: 'tile', onclick: actions.trends }, ring(steady?.score ?? null), el('b', { textContent: 'Consistency' }),
        el('small', { textContent: steady ? `${clubName(last.club)}, last ${steady.count}` : left > 0 ? `${left} more ${left === 1 ? 'swing' : 'swings'} ${isPractice(last.club) ? 'without a club' : `with ${last.club ? clubName(last.club).toLowerCase() : 'one club'}`}` : 'Not enough numbers yet' })),
      g ? el('button', { className: 'tile', onclick: actions.practice }, ring(p.judged ? Math.round(p.hits / p.judged * 100) : null, p.judged ? `${p.hits}/${p.judged}` : '–'), el('b', { textContent: METRICS[g.metric].name }), el('small', { textContent: p.judged ? 'Your goal, swings in range' : 'Your goal, no swings yet' }))
        : el('button', { className: 'tile', onclick: actions.practice }, el('span', { className: 'tile-icon' }, icon('target')), el('b', { textContent: 'Set a goal' }), el('small', { textContent: 'One thing to practice' })));
  }
  $('recent').hidden = !last;
  if (last) $('recentList').replaceChildren(...swings.slice(-3).reverse().map((e) => swingRow(e, () => actions.swing(e.id))));
}
