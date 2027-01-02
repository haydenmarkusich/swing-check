// A front and a side swing with the same club, put together: what to work on first out of everything that was measured.
import { METRICS, VIEWS, VERDICT, HEAD_FORWARD, clubName, drillFor, swingLabel } from './advice.js';
import { judged } from './insights.js';
import { thumb } from './figure.js';
import { MARKS, middle, unpack } from './lines.js';
import { POINT } from './swing.js';
import { el } from './dom.js';

const OFFERED = 8; // how many of the newest swings from the other side can be picked
const picked = new Map(); // which one was chosen for a swing, until the app is closed

// The swings from the other view that fit this one: same club, closest in time first.
export function partners(e, swings) {
  const gap = (o) => Math.abs(Date.parse(o.at) - Date.parse(e.at));
  return swings.filter((o) => o.view !== e.view && o.club === e.club).sort((a, b) => gap(a) - gap(b)).slice(0, OFFERED);
}

// Which way a saved swing's head moved the most before impact, from its lines: above 0 is toward the target.
function headWent(e) {
  if (!e.lines) return 0;
  const out = unpack(e.lines).slice(0, MARKS[2] + 1).map((pose) => middle(pose, POINT.leftEar).x - middle(pose, POINT.leftAnkle).x);
  return out.map((x) => x - out[0]).reduce((a, b) => (Math.abs(b) > Math.abs(a) ? b : a), 0);
}

// The one thing to work on from two swings. Tempo and hand path only count when they're clearly off, because
// a saved number doesn't say whether it was a rough reading.
export function firstThing(pair) {
  const rank = { work: 2, close: 1 };
  const all = pair.flatMap((e) => VIEWS[e.view].metrics.filter((k) => k in e.values).map((k) => ({ key: k, view: e.view, value: e.values[k], ...judged(k, e.values[k], e.club) })));
  const found = all.filter((m) => rank[m.grade] && !(m.grade === 'close' && ['tempo', 'path'].includes(m.key))).sort((a, b) => rank[b.grade] - rank[a.grade] || b.off - a.off)[0];
  if (!found) return null;
  const forward = found.key === 'head' && headWent(pair.find((e) => e.view === 'front')) > 0;
  const [title, fix] = forward ? HEAD_FORWARD : drillFor(found.key, found.value, METRICS[found.key].good(found.club));
  return { ...found, title, fix };
}

// The card for a saved swing. redraw runs after another partner is picked.
export function bothCard(e, swings) {
  const fits = partners(e, swings), other = VIEWS[e.view === 'front' ? 'side' : 'front'];
  const head = el('p', { className: 'eyebrow', textContent: 'Front and side together' });
  if (!fits.length) {
    return el('section', { className: 'card both' }, head,
      el('p', { textContent: `Film a swing from the ${e.view === 'front' ? 'side' : 'front'} ${e.club ? `with your ${clubName(e.club).toLowerCase()} ` : ''}too, and you’ll see both here with one thing to work on.` }));
  }
  const box = el('section', { className: 'card both' });
  const draw = () => {
    const mate = fits.find((o) => o.id === picked.get(e.id)) ?? fits[0], pair = e.view === 'front' ? [e, mate] : [mate, e], first = firstThing(pair);
    const choose = el('select', { onchange: () => { picked.set(e.id, choose.value); draw(); } }, ...fits.map((o) => new Option(swingLabel(o), o.id)));
    choose.value = mate.id;
    box.replaceChildren(head,
      el('h2', { textContent: first ? first.title : 'Nothing big stands out' }),
      el('p', { textContent: first ? `${first.fix} It’s the biggest thing in your two swings, and it shows from the ${first.view}.` : 'Everything that was measured clearly looks fine from both sides.' }),
      el('div', { className: 'both-views' }, ...pair.map((s) => el('div', {},
        el('div', { className: 'both-top' }, thumb(s.lines && unpack(s.lines)), el('b', { textContent: VIEWS[s.view].name })),
        el('dl', {}, ...VIEWS[s.view].metrics.filter((k) => k in s.values).flatMap((k) => {
          const { grade } = judged(k, s.values[k], s.club);
          return [el('dt', { textContent: METRICS[k].name }), el('dd', {}, METRICS[k].format(s.values[k]), grade ? el('span', { className: grade, textContent: VERDICT[grade] }) : null)];
        }))))),
      fits.length > 1 ? el('label', { className: 'club' }, el('span', { textContent: `${other.name} swing` }), choose) : el('p', { className: 'small', textContent: `With your ${other.name.toLowerCase()} swing from ${swingLabel(mate)}. They’re two different swings, so check a few of each.` }));
  };
  draw();
  return box;
}
