// The practice screen: start a session, the goal, and what the last session's swings had in common.
import { METRICS, VIEWS, SHOTS, PROBLEMS, clubName, isPractice } from './advice.js';
import { all, setShot } from './history.js';
import { consistency, inRange, ENOUGH } from './insights.js';
import { goal, goalCard } from './goal.js';
import { drillCard } from './drill.js';
import { el, choice, icon } from './dom.js';

const VIDEOS = 20; // newest swings whose video stays open for replay, so the phone doesn't run out of memory
const many = (n, word) => `${n} ${n === 1 ? word : `${word}s`}`;

export const newSession = (club) => ({ club, began: Date.now(), swings: [] });

// club: the one being used now. It can change during a session, and every swing keeps its own.
// swing: { id, club, blob, clip, found, summary, headline, advice }. They're also in the progress history under the same id.
export function addSwing(session, swing) {
  session.swings.push({ ...swing, number: session.swings.length + 1, at: Date.now() });
  const old = session.swings.at(-1 - VIDEOS);
  if (old) old.blob = old.found = null;
  return session.swings.at(-1);
}

// session: the current or last one, or null. actions: { watch(swing), start(), more() }. clubBox: the club picker.
export function drawPractice(box, session, clubBox, actions) {
  const again = () => drawPractice(box, session, clubBox, actions);
  const some = session?.swings.length;
  box.replaceChildren(...[
    el('h2', { textContent: 'Practice' }),
    session?.trouble && el('p', { className: 'notice', textContent: PROBLEMS[session.trouble] }),
    el('section', { className: 'hero practice' },
      el('h3', { textContent: some ? 'Keep going?' : 'Set the phone down and hit balls' }),
      el('p', { textContent: some ? 'New swings are added to this session.' : 'Every swing is checked, shown in big numbers and read out loud. Then it gets ready for the next one.' }),
      clubBox,
      el('div', { className: 'actions' },
        el('button', { className: 'main', id: 'startPractice', onclick: some ? actions.more : actions.start }, icon('session'), some ? 'Hit more' : 'Start session'),
        some ? el('button', { textContent: 'New session', onclick: actions.start }) : null)),
    some && summary(session, actions, again),
    drillCard(all(), again),
    goalCard(all(), again),
  ].filter(Boolean));
}

let shown = null; // the club whose averages are showing, when a session had more than one

function summary(session, actions, again) {
  const kept = new Map(all().map((e) => [e.id, e]));
  const swings = session.swings.map((s) => ({ ...s, entry: kept.get(s.id) }));
  const entries = swings.map((s) => s.entry).filter(Boolean);
  const most = (list, key) => [...new Set(list.map((e) => e[key]))].sort((a, b) => list.filter((e) => e[key] === b).length - list.filter((e) => e[key] === a).length);
  const clubs = most(entries, 'club'), club = clubs.includes(shown) ? shown : clubs[0];
  const mine = entries.filter((e) => e.club === club), view = most(mine, 'view')[0] ?? 'front';
  const same = mine.filter((e) => e.view === view);
  const minutes = Math.max(1, Math.round((session.swings.at(-1).at - session.began) / 60000));
  const aim = goal()?.metric, keys = [...VIEWS[view].metrics].sort((a, b) => (b === aim) - (a === aim));

  const rows = keys.map((key) => {
    const values = same.filter((e) => key in e.values).map((e) => e.values[key]);
    if (!values.length) return null;
    const judged = values.map((v) => inRange(key, v, club));
    return el('tr', {}, el('td', { textContent: METRICS[key].name + (key === aim ? ' (your goal)' : '') }),
      el('td', { textContent: METRICS[key].format(values.reduce((a, b) => a + b, 0) / values.length) }),
      el('td', { textContent: judged[0] == null ? '–' : `${judged.filter(Boolean).length} of ${values.length}` }));
  }).filter(Boolean);
  const heading = (t) => { const th = el('th', { textContent: t }); th.scope = 'col'; return th; };
  const steady = consistency(same, view);
  const marks = Object.entries(SHOTS).map(([k, name]) => [name.toLowerCase(), entries.filter((e) => e.shot === k).length]).filter(([, n]) => n);

  return el('section', { className: 'session-grid' },
    el('div', {},
      el('h3', { textContent: 'This session' }),
      el('p', { className: 'small', textContent: `${many(swings.length, 'swing')} in ${many(minutes, 'minute')}.${marks.length ? ` Shots: ${marks.map(([name, n]) => `${n} ${name}`).join(', ')}.` : ''}` }),
      clubs.length > 1 ? choice('Club', Object.fromEntries(clubs.map((c) => [c, clubName(c)])), club, (c) => { shown = c; again(); }) : null,
      rows.length ? el('div', { className: 'card' }, el('h4', { textContent: `Averages, ${clubName(club).toLowerCase()}, ${VIEWS[view].name.toLowerCase()}` }),
        el('div', { className: 'scroll' }, el('table', {}, el('thead', {}, el('tr', {}, heading(''), heading('Average'), heading('In range'))), el('tbody', {}, ...rows))),
        el('p', { className: 'small', textContent: steady ? `Consistency ${steady.score} of 100. ${steady.word}.${steady.loosest ? ` ${METRICS[steady.loosest].name} changed the most.` : ''}` : `Hit ${ENOUGH} or more with one club to see how consistent you are.` })) : null),
    el('div', {},
      el('div', { className: 'card list' }, ...[...swings].reverse().map((s) => el('div', { className: 'session-swing' },
        el('div', {}, el('b', { textContent: `Swing ${s.number}` }), el('p', { className: 'small', textContent: s.summary })),
        s.blob ? el('button', { textContent: 'Watch', onclick: () => actions.watch(s) }) : null,
        s.entry && !isPractice(s.entry.club) ? choice(`How did shot ${s.number} go?`, SHOTS, s.entry.shot, (v) => { setShot(s.id, s.entry.shot === v ? undefined : v); again(); }) : null))),
      el('p', { className: 'small', textContent: `Numbers and lines are saved. Videos of the newest ${VIDEOS} swings stay until you close the app or start a new session, so save any you want to keep.` })));
}
