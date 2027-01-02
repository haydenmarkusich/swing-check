// A front and a side swing with the same club, put together: what to work on first out of everything that was measured.
import { METRICS, VIEWS, VERDICT, HEAD_FORWARD, clubName, drillFor, isPractice, swingLabel, withClub } from './advice.js';
import { TOGETHER, biggestIssue, judged, lately } from './insights.js';
import { thumb } from './figure.js';
import { unpack } from './lines.js';
import { el } from './dom.js';

const OFFERED = 8; // how many of the newest swings from the other side can be picked
const picked = new Map(); // which one was chosen for a swing, until the app is closed

// The swings from the other view that fit this one: same club, closest in time first.
export function partners(e, swings) {
  const gap = (o) => Math.abs(Date.parse(o.at) - Date.parse(e.at));
  return swings.filter((o) => o.view !== e.view && o.club === e.club).sort((a, b) => gap(a) - gap(b)).slice(0, OFFERED);
}

// Adds what to do about it. The head needs a different drill when it goes toward the target.
export function firstThing(groups) {
  const found = biggestIssue(groups);
  if (!found) return null;
  const [title, fix] = found.forward ? HEAD_FORWARD : drillFor(found.key, found.value, METRICS[found.key].good(found.club));
  return { ...found, id: found.key, title, fix };
}

// What to work on after this swing, from the last few like it: { count, focus, why }, or null while there are too few.
export function advise(e, swings) {
  const list = e?.club ? lately(e, swings) : [];
  if (list.length < TOGETHER) return null;
  const focus = firstThing([list]), name = `your last ${list.length} ${isPractice(e.club) ? 'practice' : clubName(e.club).toLowerCase()} swings`;
  return { count: list.length, focus, name, why: focus && `From ${name}: ${METRICS[focus.key].name.toLowerCase()} was outside the good range in ${focus.out} of ${focus.count}, and ${METRICS[focus.key].format(focus.value)} is the middle one.` };
}

// The card for a saved swing. redraw runs after another partner is picked.
export function bothCard(e, swings) {
  const fits = partners(e, swings), other = VIEWS[e.view === 'front' ? 'side' : 'front'];
  const head = el('p', { className: 'eyebrow', textContent: 'Front and side together' });
  if (!fits.length) {
    return el('section', { className: 'card both' }, head,
      el('p', { textContent: `Film a swing from the ${e.view === 'front' ? 'side' : 'front'}${withClub(e.club)} too, and you’ll see both here with one thing to work on.` }));
  }
  const box = el('section', { className: 'card both' });
  const draw = () => {
    const mate = fits.find((o) => o.id === picked.get(e.id)) ?? fits[0], pair = e.view === 'front' ? [e, mate] : [mate, e], groups = pair.map((s) => lately(s, swings)), first = firstThing(groups);
    const choose = el('select', { onchange: () => { picked.set(e.id, choose.value); draw(); } }, ...fits.map((o) => new Option(swingLabel(o), o.id)));
    choose.value = mate.id;
    box.replaceChildren(head,
      el('h2', { textContent: first ? first.title : 'Nothing big stands out' }),
      el('p', { textContent: first ? `${first.fix} ${first.count < TOGETHER ? `It’s the biggest thing in your two swings, and it shows from the ${first.view}.` : `It’s the biggest thing in your latest swings. From the ${first.view}, ${METRICS[first.key].name.toLowerCase()} was outside the good range in ${first.out} of ${first.count}.`}` : 'Everything that was measured clearly looks fine from both sides.' }),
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
