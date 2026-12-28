// The progress screen: one small chart per measurement, and a table of every swing.
import { CLUBS } from './swing.js';
import { METRICS, VIEWS } from './advice.js';
import * as history from './history.js';

const SHOWN = 30; // most recent swings on a chart
const WORDS = { reached: 'Now in the good range', good: 'Staying in the good range', better: 'Getting closer to the good range', worse: 'Moving away from the good range', steady: 'About the same as before' };

const SVG = 'http://www.w3.org/2000/svg';
const svg = (tag, attrs, ...kids) => {
  const n = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  n.append(...kids);
  return n;
};
function el(tag, props = {}, ...kids) {
  const n = Object.assign(document.createElement(tag), props);
  n.append(...kids.filter((k) => k != null && k !== false));
  return n;
}
const day = (at) => new Date(at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
const dayTime = (at) => new Date(at).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const clubName = (club) => CLUBS[club]?.name ?? 'No club';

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
  const goodText = good ? (good[0] === 0 ? `Good: up to ${format(good[1])}` : key === 'arm' ? `Good: ${format(good[0])} or more` : `Good: ${format(good[0])} – ${format(good[1])}`.replace(' to 1 –', ' –')) : 'Pick one club to see its good range';
  return el('section', { className: 'chart' },
    el('div', { className: 'chart-top' }, el('h3', { textContent: name }), el('span', { className: 'value', textContent: format(shown.at(-1).values[key]) })),
    el('p', { className: 'small', textContent: goodText }),
    el('div', { className: 'plot' }, plot, tip),
    el('div', { className: 'ends small' }, el('span', { textContent: day(shown[0].at) }), shown.length > 1 ? el('span', { textContent: day(shown.at(-1).at) }) : null),
    move ? el('p', { className: 'move' }, el('b', { textContent: `${WORDS[move.word]}. ` }), `Your last ${move.count} average ${format(move.now)}, and the ${move.count} before averaged ${format(move.before)}.`) : null);
}

let picked = 'all', view = null;

// box: where to draw. actions: { start } goes to the start screen.
export function drawProgress(box, { start }) {
  const again = () => drawProgress(box, { start });
  const swings = history.all();
  const load = el('input', { type: 'file', accept: '.json,application/json', hidden: true });
  const said = el('p', { className: 'notice', hidden: true });
  said.setAttribute('role', 'status');
  load.addEventListener('change', async () => {
    const f = load.files[0];
    if (!f) return;
    const added = f.size < 5e6 ? history.restore(await f.text()) : -1;
    again();
    const note = box.querySelector('.notice');
    note.textContent = added < 0 ? 'That file isn’t a Swing Check backup, so nothing was changed.' : added === 0 ? 'Those swings were already here.' : `Added ${added} ${added === 1 ? 'swing' : 'swings'}.`;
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
  const chosen = club === 'all' ? inView : inView.filter((e) => e.club === club);

  const pickView = views.length > 1 && el('div', { className: 'segmented' }, ...views.map((v) => {
    const b = el('button', { textContent: VIEWS[v].name, onclick: () => { view = v; again(); } });
    b.setAttribute('aria-pressed', String(v === view));
    return b;
  }));
  const pickClub = el('select', { onchange: (e) => { picked = e.target.value; again(); } },
    ...(clubs.length > 1 ? [new Option('All clubs', 'all')] : []), ...clubs.map((c) => new Option(clubName(c), c)));
  pickClub.value = club;
  pickClub.setAttribute('aria-label', 'Club');

  const keys = VIEWS[view].metrics;
  const table = el('table', {},
    el('thead', {}, el('tr', {}, ...['When', 'Club', ...keys.map((k) => METRICS[k].name), ''].map((t) => el('th', { textContent: t, scope: 'col' })))),
    el('tbody', {}, ...[...chosen].reverse().map((e) => {
      const drop = el('button', { textContent: 'Delete', onclick: () => { if (confirm(`Delete the swing from ${dayTime(e.at)}?`)) { history.remove(e.id); again(); } } });
      drop.setAttribute('aria-label', `Delete the swing from ${dayTime(e.at)}`);
      return el('tr', {}, el('td', { textContent: dayTime(e.at) }), el('td', { textContent: clubName(e.club) }),
        ...keys.map((k) => el('td', { textContent: k in e.values ? METRICS[k].format(e.values[k]) : '–' })), el('td', {}, drop));
    })));

  box.replaceChildren(...[head, said,
    el('p', { className: 'lead', textContent: `${chosen.length} ${chosen.length === 1 ? 'swing' : 'swings'}${club === 'all' ? '' : `, ${clubName(club).toLowerCase()}`}. The shaded part of each chart is the good range, and the newest swing is on the right.` }),
    el('div', { className: 'filters' }, pickView, el('div', { className: 'club' }, pickClub)),
    el('div', { className: 'charts' }, ...keys.map((k) => card(k, chosen, club)).filter(Boolean)),
    chosen.length < 6 && el('p', { className: 'small', textContent: 'After 6 swings, each chart also says which way you’re heading.' }),
    el('details', { className: 'extra' }, el('summary', { textContent: 'Every swing' }), el('div', { className: 'scroll' }, table)),
    el('details', { className: 'extra' }, el('summary', { textContent: 'Back up or delete' }),
      el('p', { textContent: 'Your numbers are saved only in this browser, and videos aren’t kept. On an iPhone, Safari can erase them if you don’t open Swing Check for about a week. Adding it to your Home Screen helps avoid that, and a backup protects you either way.' }),
      el('div', { className: 'row' }, el('button', { textContent: 'Save a backup', onclick: saveBackup }), loadButton),
      el('button', { textContent: 'Delete all swings', onclick: () => { if (confirm('Delete every swing in your progress? This can’t be undone.')) { history.removeAll(); again(); } } }), load),
  ].filter(Boolean));
}

async function saveBackup() {
  const name = `swing-check-${new Date().toISOString().slice(0, 10)}.json`;
  const file = new File([history.backup()], name, { type: 'application/json' });
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  const url = URL.createObjectURL(file);
  el('a', { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
