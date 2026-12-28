// The summary after a practice session: what the swings had in common, and each one to look at again.
import { METRICS, VIEWS, SHOTS, PROBLEMS, clubName } from './advice.js';
import { all, setShot } from './history.js';
import { consistency, inRange, ENOUGH } from './insights.js';
import { goal } from './goal.js';
import { el, choice } from './dom.js';

const VIDEOS = 20; // newest swings whose video stays open for replay, so the phone doesn't run out of memory
const many = (n, word) => `${n} ${n === 1 ? word : `${word}s`}`;

export const newSession = (club) => ({ club, began: Date.now(), swings: [] });

// swing: { id, blob, clip, found, summary }. They're also in the progress history under the same id.
export function addSwing(session, swing) {
  session.swings.push({ ...swing, number: session.swings.length + 1, at: Date.now() });
  const old = session.swings.at(-1 - VIDEOS);
  if (old) old.blob = old.found = null;
  return session.swings.at(-1);
}

// actions: { watch(swing), more(), done() }
export function drawSession(box, session, actions) {
  const again = () => drawSession(box, session, actions);
  const kept = new Map(all().map((e) => [e.id, e]));
  const swings = session.swings.map((s) => ({ ...s, entry: kept.get(s.id) }));
  const entries = swings.map((s) => s.entry).filter(Boolean);
  const view = Object.keys(VIEWS).sort((a, b) => entries.filter((e) => e.view === b).length - entries.filter((e) => e.view === a).length)[0];
  const same = entries.filter((e) => e.view === view && e.club === session.club);
  const minutes = Math.max(1, Math.round((Date.now() - session.began) / 60000));
  const aim = goal()?.metric, keys = [...VIEWS[view].metrics].sort((a, b) => (b === aim) - (a === aim));

  const rows = keys.map((key) => {
    const values = same.filter((e) => key in e.values).map((e) => e.values[key]);
    if (!values.length) return null;
    const judged = values.map((v) => inRange(key, v, session.club));
    return el('tr', {}, el('td', { textContent: METRICS[key].name + (key === aim ? ' (your goal)' : '') }),
      el('td', { textContent: METRICS[key].format(values.reduce((a, b) => a + b, 0) / values.length) }),
      el('td', { textContent: judged[0] == null ? '–' : `${judged.filter(Boolean).length} of ${values.length}` }));
  }).filter(Boolean);
  const heading = (t) => { const th = el('th', { textContent: t }); th.scope = 'col'; return th; };
  const steady = consistency(same, view);
  const marks = Object.entries(SHOTS).map(([k, name]) => [name.toLowerCase(), entries.filter((e) => e.shot === k).length]).filter(([, n]) => n);

  box.replaceChildren(...[
    el('h2', { textContent: 'Practice session' }),
    session.trouble && el('p', { className: 'notice', textContent: PROBLEMS[session.trouble] }),
    el('p', { className: 'lead', textContent: `${many(swings.length, 'swing')}${session.club ? `, ${clubName(session.club).toLowerCase()}` : ''}, in ${many(minutes, 'minute')}.${marks.length ? ` Shots: ${marks.map(([name, n]) => `${n} ${name}`).join(', ')}.` : ''}` }),
    el('div', { className: 'session-grid' },
      el('div', {},
        rows.length && el('div', { className: 'chart' }, el('h3', { textContent: `Averages, ${VIEWS[view].name.toLowerCase()}` }),
          el('div', { className: 'scroll' }, el('table', {}, el('thead', {}, el('tr', {}, heading(''), heading('Average'), heading('In range'))), el('tbody', {}, ...rows)))),
        steady ? el('div', { className: 'chart' },
          el('div', { className: 'chart-top' }, el('h3', { textContent: 'Consistency' }), el('span', { className: 'value', textContent: `${steady.score}` })),
          el('p', { className: 'small', textContent: `${steady.word}.${steady.loosest ? ` ${METRICS[steady.loosest].name} changed the most.` : ''}` }))
          : el('p', { className: 'small', textContent: `Hit ${ENOUGH} or more with one club to see how consistent you are.` })),
      el('div', { className: 'metrics' }, ...[...swings].reverse().map((s) => el('div', { className: 'session-swing' },
        el('div', {}, el('h3', { textContent: `Swing ${s.number}` }), el('p', { className: 'small', textContent: s.summary })),
        s.blob ? el('button', { textContent: 'Watch', onclick: () => actions.watch(s) }) : null,
        s.entry ? choice(`How did shot ${s.number} go?`, SHOTS, s.entry.shot, (v) => { setShot(s.id, s.entry.shot === v ? undefined : v); again(); }) : null)))),
    el('p', { className: 'small', textContent: `Your numbers and lines are saved in Progress. The videos of the newest ${VIDEOS} swings can be watched until you close this page or start something new, so save any you want to keep.` }),
    el('div', { className: 'row' }, el('button', { className: 'main', textContent: 'Hit more', onclick: actions.more }), el('button', { textContent: 'Done', onclick: actions.done })),
  ].filter(Boolean));
}
