// The progress screen, in three parts: trends (a small chart per measurement), comparing two swings, and every swing.
import { CLUBS } from './swing.js';
import { METRICS, VIEWS, SHOTS, clubName, dayTime, isPractice } from './advice.js';
import * as history from './history.js';
import { compareTwo, pickSwing } from './compare.js';
import { consistency, goodShots, inRange, ENOUGH } from './insights.js';
import { swingRow } from './home.js';
import { bothCard } from './both.js';
import { reminder, saveBackup } from './backup.js';
import { el, svg, ring, choice } from './dom.js';

const SHOWN = 30; // most recent swings on a chart
const WORDS = { reached: 'Now in the good range', good: 'Staying in the good range', better: 'Getting closer to the good range', worse: 'Moving away from the good range', steady: 'About the same as before' };

const day = (at) => new Date(at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });

const W = 320, H = 116, PAD = { left: 8, right: 8, top: 10, bottom: 10 };

function chart(key, swings, good) {
  const { name, format } = METRICS[key], values = swings.map((e) => e.values[key]);
  let lo = Math.min(...values, ...(good ?? [])), hi = Math.max(...values, ...(good ?? []));
  const room = (hi - lo || 1) * 0.12;
  lo -= room; hi += room;
  const x = (i) => (swings.length === 1 ? W / 2 : PAD.left + (i / (swings.length - 1)) * (W - PAD.left - PAD.right));
  const y = (v) => PAD.top + ((hi - v) / (hi - lo)) * (H - PAD.top - PAD.bottom);

  const cross = svg('line', { class: 'cross', y1: 0, y2: H, visibility: 'hidden' });
  const spot = svg('circle', { class: 'dot', r: 5, visibility: 'hidden' });
  const dots = values.map((v, i) => (swings.length <= 15 || i === values.length - 1 ? svg('circle', { class: 'dot', r: 4, cx: x(i), cy: y(v) }) : null)).filter(Boolean);
  const plot = svg('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', tabindex: 0 },
    ...(good ? [svg('rect', { class: 'zone', x: 0, width: W, y: y(good[1]), height: Math.max(1, y(good[0]) - y(good[1])) })] : []),
    svg('polyline', { class: 'path', points: values.map((v, i) => `${x(i)},${y(v)}`).join(' ') }), cross, ...dots, spot);
  plot.setAttribute('aria-label', `${name}, last ${values.length} swings, from ${format(values[0])} to ${format(values.at(-1))}. Use the arrow keys to read each one.`);

  const tip = el('div', { className: 'tip', hidden: true });
  tip.setAttribute('role', 'status');
  let at = values.length - 1;
  const show = (i) => {
    at = Math.min(values.length - 1, Math.max(0, i));
    for (const [k, v] of [['x1', x(at)], ['x2', x(at)], ['visibility', 'visible']]) cross.setAttribute(k, v);
    for (const [k, v] of [['cx', x(at)], ['cy', y(values[at])], ['visibility', 'visible']]) spot.setAttribute(k, v);
    tip.replaceChildren(el('b', { textContent: format(values[at]) }), ` ${clubName(swings[at].club)}, ${dayTime(swings[at].at)}`);
    tip.hidden = false;
  };
  const hide = () => { tip.hidden = true; cross.setAttribute('visibility', 'hidden'); spot.setAttribute('visibility', 'hidden'); };
  const point = (e) => {
    const box = plot.getBoundingClientRect(), px = ((e.clientX - box.left) / box.width) * W;
    show(swings.length === 1 ? 0 : Math.round(((px - PAD.left) / (W - PAD.left - PAD.right)) * (swings.length - 1)));
  };
  plot.addEventListener('pointermove', point);
  plot.addEventListener('pointerdown', point);
  plot.addEventListener('pointerleave', hide);
  plot.addEventListener('focus', () => show(at));
  plot.addEventListener('blur', hide);
  plot.addEventListener('keydown', (e) => {
    const way = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (way) { e.preventDefault(); show(at + way); }
  });
  return [plot, tip];
}

function card(key, swings, club) {
  const with_ = swings.filter((e) => key in e.values), shown = with_.slice(-SHOWN);
  if (!shown.length) return null;
  const { name, format, good: goodFor } = METRICS[key], good = goodFor(club === 'all' ? '' : club);
  const move = history.trend(key, with_.map((e) => e.values[key]), good);
  const [plot, tip] = chart(key, shown, good);
  const goodText = good ? (good[0] === 0 ? `Good: up to ${format(good[1])}` : key === 'arm' ? `Good: ${format(good[0])} or more` : `Good: ${format(good[0])} – ${format(good[1])}`.replace(' to 1 –', ' –')) : isPractice(club) ? 'Not graded without a club' : 'Pick one club to see its good range';
  return el('section', { className: 'card chart' },
    el('div', { className: 'chart-top' }, el('h3', { textContent: name }), el('span', { className: 'value', textContent: format(shown.at(-1).values[key]) })),
    el('p', { className: 'small', textContent: goodText }),
    el('div', { className: 'plot' }, plot, tip),
    el('div', { className: 'ends small' }, el('span', { textContent: day(shown[0].at) }), shown.length > 1 ? el('span', { textContent: day(shown.at(-1).at) }) : null),
    move ? el('p', { className: 'move' }, el('b', { textContent: `${WORDS[move.word]}. ` }), `Your last ${move.count} average ${format(move.now)}, and the ${move.count} before averaged ${format(move.before)}.`) : null);
}

const PARTS = { trends: 'Trends', compare: 'Compare', swings: 'Swings' };
const LISTED = 30; // swings shown before 'Show older swings'
let picked = 'all', view = null, part = 'trends', opened = null, listed = LISTED;

// Which part to show next, and optionally the swing to open in the list.
export function showPart(name, id = null) {
  part = name;
  if (!id) return;
  const list = history.all(), e = list.find((x) => x.id === id);
  view = e.view; picked = 'all'; opened = id;
  listed = Math.max(LISTED, list.length - list.indexOf(e));
}

// box: where to draw. actions: { start } goes to the start screen, { golfers } to the ones to compare with.
export function drawProgress(box, { start, golfers }) {
  const again = () => drawProgress(box, { start, golfers });
  const swings = history.all();
  const load = el('input', { type: 'file', accept: '.json,application/json', hidden: true });
  const said = el('p', { className: 'notice', hidden: true });
  said.setAttribute('role', 'status');
  load.addEventListener('change', async () => {
    const f = load.files[0];
    if (!f) return;
    const told = await history.loadFile(f);
    again();
    const note = box.querySelector('.notice');
    note.textContent = told;
    note.hidden = false;
  });
  const loadButton = el('button', { textContent: 'Load a backup', onclick: () => load.click() });
  const head = el('h2', { textContent: 'Progress' });

  if (!swings.length) {
    box.replaceChildren(head, said,
      el('p', { className: 'lead', textContent: 'No swings yet. Every swing you check is added here, so you can see what’s changing.' }),
      el('div', { className: 'row' }, el('button', { className: 'main', textContent: 'Check a swing', onclick: start }), loadButton), load);
    return;
  }

  const views = Object.keys(VIEWS).filter((v) => swings.some((e) => e.view === v));
  if (!views.includes(view)) view = swings.at(-1).view;
  const inView = swings.filter((e) => e.view === view);
  const clubs = [...Object.keys(CLUBS), ''].filter((c) => inView.some((e) => e.club === c));
  const club = clubs.length === 1 ? clubs[0] : clubs.includes(picked) ? picked : 'all';
  const real = inView.filter((e) => !isPractice(e.club));
  // Practice swings without a club are listed with the rest, but aren't charted or averaged with them.
  const chosen = club !== 'all' ? inView.filter((e) => e.club === club) : part === 'trends' ? real : inView;

  const pickClub = el('select', { onchange: (e) => { picked = e.target.value; again(); } },
    ...(clubs.length > 1 ? [new Option('All clubs', 'all')] : []), ...clubs.map((c) => new Option(clubName(c), c)));
  pickClub.value = club;
  pickClub.setAttribute('aria-label', 'Club');
  const pickView = el('select', { onchange: (e) => { view = e.target.value; again(); } }, ...views.map((v) => new Option(VIEWS[v].name, v)));
  pickView.value = view;
  pickView.setAttribute('aria-label', 'Camera view');
  const go = (name) => { part = name; opened = null; listed = LISTED; again(); };

  box.replaceChildren(head, said, reminder(again) ?? '', choice('Part of your progress', PARTS, part, go),
    el('div', { className: 'filters' }, views.length > 1 ? pickView : null, clubs.length > 1 ? pickClub : null),
    part === 'compare' ? el('button', { className: 'wide', textContent: 'Add a golfer to compare with', onclick: golfers }) : '',
    part === 'compare' ? compareTwo(chosen, view) ?? el('p', { className: 'lead', textContent: 'There are no saved lines for these swings, so there’s nothing to compare yet.' })
      : part === 'swings' ? swingList(chosen, go, again, loadButton) : trends(chosen, club === 'all' ? real : inView, club), load);
  if (opened) document.getElementById('opened')?.scrollIntoView({ block: 'center' });
}

function trends(chosen, inView, club) {
  // These only make sense for one club, so with all clubs showing they use the newest swing's.
  const oneClub = club === 'all' ? inView.at(-1).club : club, alike = inView.filter((e) => e.club === oneClub);
  return el('div', {},
    el('div', { className: 'charts' }, consistencyCard(alike, view, oneClub), shotsCard(alike, view, oneClub), ...VIEWS[view].metrics.map((k) => card(k, chosen, club))),
    chosen.some((e) => 'olderTempo' in e) ? el('p', { className: 'small', textContent: 'Tempo is timed more exactly now, so tempos from before January 2027 aren’t charted. They’re still listed with each swing. Checking the same video again updates it.' }) : '',
    el('p', { className: 'small', textContent: chosen.length < 6 ? 'After 6 swings, each chart also says which way you’re heading.' : 'The shaded part of each chart is the good range. The newest swing is on the right.' }));
}

function swingList(chosen, go, again, loadButton) {
  const list = [...chosen].reverse();
  return el('div', {},
    el('div', { className: 'card list' }, ...list.slice(0, listed).map((e) => {
      const more = el('details', { open: e.id === opened, id: e.id === opened ? 'opened' : '' }, swingRow(e));
      const fill = () => {
        if (more.children.length > 1) return;
        more.append(el('div', { className: 'swing-more' },
          el('dl', {}, ...VIEWS[e.view].metrics.filter((k) => k in e.values).flatMap((k) => {
            const ok = inRange(k, e.values[k], e.club);
            return [el('dt', { textContent: METRICS[k].name }), el('dd', {}, METRICS[k].format(e.values[k]), ok == null ? null : el('span', { className: ok ? 'good' : 'work', textContent: ok ? 'In range' : 'Out of range' }))];
          }), ...('olderTempo' in e ? [el('dt', { textContent: 'Tempo, timed the old way' }), el('dd', { textContent: METRICS.tempo.format(e.olderTempo) })] : [])),
          el('label', { className: 'club' }, el('span', { textContent: 'Club' }), clubOf(e, again)),
          bothCard(e, history.all()),
          el('div', { className: 'row' },
            e.lines ? el('button', { textContent: 'Compare', onclick: () => { pickSwing(e.id); go('compare'); } }) : null,
            el('button', { textContent: 'Delete', onclick: () => { if (confirm(`Delete the swing from ${dayTime(e.at)}?`)) { history.remove(e.id); again(); } } }))));
      };
      if (more.open) fill();
      more.addEventListener('toggle', fill);
      return more;
    })),
    list.length > listed ? el('button', { className: 'wide', textContent: 'Show older swings', onclick: () => { listed += LISTED * 2; again(); } }) : null,
    el('details', { className: 'card extra' }, el('summary', { textContent: 'Back up or delete' }),
      el('p', { textContent: 'Your numbers and swing lines are saved only in this browser, and videos aren’t kept. On an iPhone, Safari can erase them if you don’t open Swing Check for about a week. Adding it to your Home Screen helps avoid that, and a backup protects you either way.' }),
      el('div', { className: 'row' }, el('button', { textContent: 'Save a backup', onclick: saveBackup }), loadButton),
      el('button', { className: 'wide', textContent: 'Delete all swings', onclick: () => { if (confirm('Delete every swing in your progress? This can’t be undone.')) { history.removeAll(); again(); } } })));
}

// Corrects the club a saved swing was made with.
function clubOf(e, again) {
  const box = el('select', { onchange: () => { history.setClub(e.id, box.value); opened = e.id; again(); } }, new Option('Not chosen', ''), ...Object.entries(CLUBS).map(([k, c]) => new Option(c.name, k)));
  box.value = e.club;
  return box;
}

// How repeatable the swing is, for one club.
function consistencyCard(swings, view, club) {
  const c = consistency(swings, view);
  return el('section', { className: 'card chart' },
    el('div', { className: 'chart-top' }, el('h3', { textContent: 'Consistency' }), ring(c?.score ?? null)),
    el('p', { className: 'small', textContent: c ? `Last ${c.count} swings, ${clubName(club).toLowerCase()}` : `Needs ${ENOUGH} swings with one club. You have ${swings.length} ${isPractice(club) ? 'without a club' : `with ${club ? clubName(club).toLowerCase() : 'no club chosen'}`}.` }),
    c && el('p', { className: 'move' }, el('b', { textContent: `${c.word}. ` }),
      `${c.before == null ? '' : Math.abs(c.score - c.before) < 10 ? `About the same as the 10 before (${c.before}). ` : `${c.score > c.before ? 'Up' : 'Down'} from ${c.before} for the 10 before. `}${c.loosest ? `${METRICS[c.loosest].name} changes the most. ` : ''}100 means your swings measured almost the same.`));
}

// What the golfer does differently on their good shots, for one club.
function shotsCard(swings, view, club) {
  if (isPractice(club)) return null; // there was no ball
  const { good, other, enough, found } = goodShots(swings, view), name = club ? ` with ${clubName(club).toLowerCase()}` : '';
  return el('section', { className: 'card chart' }, el('h3', { textContent: 'Your good shots' }),
    ...(!enough ? [el('p', { className: 'small', textContent: `Mark how each shot went, and this shows what’s different about your good ones. It needs ${ENOUGH} good and ${ENOUGH} others${name}. So far: ${good} good, ${other} others.` })]
      : [el('p', { className: 'small', textContent: `${good} good shots and ${other} others${name}` }),
        ...(found.length ? found.map((f) => el('p', { className: 'move' }, el('b', { textContent: `${METRICS[f.key].name}: ` }), `${METRICS[f.key].format(f.good)} on good shots, ${METRICS[f.key].format(f.other)} on the others.`))
          : [el('p', { className: 'move', textContent: 'No clear difference in these numbers yet. That can also mean the cause is something the app doesn’t measure, such as the clubface.' })])]));
}
