// Golfers someone adds to compare with. Each is made from a video they choose, and only the body lines
// and numbers are kept, in this browser. Nothing here comes with the app: see README.md for why.
import { METRICS, VIEWS, clubName } from './advice.js';
import { CLUBS } from './swing.js';
import { PROS, isPacked, unpack } from './lines.js';
import { thumb } from './figure.js';
import { el } from './dom.js';

const KEY = 'golfers', MOST = 60, LONGEST = 40;
const IDEAS = ['Rory McIlroy', 'Nelly Korda', 'Scottie Scheffler', 'Tiger Woods, 2000'];

function clean(g) {
  if (!g || typeof g.id !== 'string' || typeof g.name !== 'string' || !g.name.trim() || !Object.hasOwn(VIEWS, g.view) || !isPacked(g.lines)) return null;
  const values = Object.fromEntries(VIEWS[g.view].metrics.filter((k) => Number.isFinite(g.values?.[k])).map((k) => [k, Math.round(g.values[k] * 100) / 100]));
  return { id: g.id.slice(0, 60), name: g.name.trim().slice(0, LONGEST), club: Object.hasOwn(CLUBS, g.club) ? g.club : '', view: g.view, values, lines: g.lines };
}
export function added() {
  try { const list = JSON.parse(localStorage.getItem(KEY) ?? '[]'); return Array.isArray(list) ? list.map(clean).filter(Boolean) : []; } catch { return []; }
}
const write = (list) => { try { localStorage.setItem(KEY, JSON.stringify(list.slice(-MOST))); return true; } catch { return false; } };

// Adds a golfer, or replaces the one with the same id. Returns whether it was kept.
export function addGolfer(golfer) {
  const g = clean(golfer);
  if (!g) return false;
  const others = added().filter((x) => x.id !== g.id);
  return others.length < MOST && write([...others, g]);
}
export const removeGolfer = (id) => write(added().filter((g) => g.id !== id));
// From a backup or a file of golfers. Ones that are already here stay as they are. Returns how many are new.
export function restoreGolfers(list) {
  if (!Array.isArray(list)) return 0;
  const have = added(), ids = new Set(have.map((g) => g.id)), fresh = [];
  for (const g of list.map(clean)) if (g && !ids.has(g.id)) { ids.add(g.id); fresh.push(g); }
  const fits = fresh.slice(0, Math.max(0, MOST - have.length));
  return fits.length && write([...fits, ...have]) ? fits.length : 0;
}

// Everyone there is to compare with in a view, the added ones first: { id, label, club, view, values, frames }.
export const rivals = (view) => [...added().reverse().filter((g) => g.view === view).map((g) => ({ ...g, label: `${g.name}${g.club ? `, ${clubName(g.club).toLowerCase()}` : ''}`, frames: unpack(g.lines), mine: true })),
  ...PROS.filter((p) => p.view === view)];

// The screen for adding and removing them. pick({ name, club }, file) checks a video, and load(file) reads
// a file of golfers and returns what to say about it.
export function drawGolfers(box, pick, load, told = '') {
  const again = (note) => drawGolfers(box, pick, load, note), list = added().reverse();
  const name = el('input', { type: 'text', id: 'golferName', maxLength: LONGEST, placeholder: 'Name', autocomplete: 'off' });
  name.setAttribute('aria-label', 'Golfer’s name');
  const ideas = el('div', { className: 'ideas' }, ...IDEAS.map((n) => el('button', { type: 'button', textContent: n, onclick: () => { name.value = n; said.hidden = true; } })));
  const club = el('select', { id: 'golferClub' }, new Option('Which club?', ''), ...Object.entries(CLUBS).map(([k, c]) => new Option(c.name, k)));
  club.setAttribute('aria-label', 'Club in the video');
  const said = el('p', { className: 'notice', hidden: true });
  said.setAttribute('role', 'alert');
  const file = el('input', { type: 'file', accept: 'video/*', hidden: true, id: 'golferFile' });
  file.addEventListener('change', () => { const f = file.files[0]; file.value = ''; if (f) pick({ name: name.value.trim(), club: club.value }, f); });
  const go = el('button', { className: 'main', textContent: 'Choose a video', onclick: () => {
    const missing = list.length >= MOST ? `You have ${MOST} golfers, which is the most it can keep. Remove one first.` : !name.value.trim() ? 'Type or tap a name first.' : !club.value ? 'Choose the club in the video first.' : '';
    said.textContent = missing; said.hidden = !missing;
    if (!missing) file.click();
  } });

  const many = el('input', { type: 'file', accept: '.json,application/json', hidden: true, id: 'golfersFile' });
  many.addEventListener('change', async () => { const f = many.files[0]; if (f) { again(await load(f)); box.querySelector('.notice').focus(); } });
  const loaded = el('p', { className: 'notice', textContent: told, hidden: !told, tabIndex: -1 });
  loaded.setAttribute('role', 'status');

  box.replaceChildren(el('h2', { textContent: 'Golfers to compare with' }), loaded,
    el('div', { className: 'film-grid' },
      el('section', { className: 'card' }, el('h3', { textContent: 'Add a golfer' }),
        el('p', { textContent: 'Choose a video of a swing you admire. It becomes lines you can put over your own swing. Everything stays on this device.' }),
        ideas, el('div', { className: 'row' }, name, club), said, go, file,
        el('button', { className: 'wide', textContent: 'Load golfers from a file', onclick: () => many.click() }), many),
      el('ul', { className: 'tips' },
        el('li', {}, el('b', { textContent: 'Use slow motion' }), 'At normal speed the hands blur, and the lines are less exact.'),
        el('li', {}, el('b', { textContent: 'One still camera' }), 'No zooming, no cuts, and the whole body in view from setup to finish.'),
        el('li', {}, el('b', { textContent: 'Straight from the front or the side' }), 'It’s compared with your swings from the same view. Add one of each to cover both.'))),
    list.length ? el('div', { className: 'card list' }, ...list.map((g) => el('div', { className: 'golfer' }, thumb(unpack(g.lines)),
      el('span', { className: 'swing-name' }, el('b', { textContent: g.name }), el('small', { textContent: `${clubName(g.club)}, ${VIEWS[g.view].name.toLowerCase()}${'tempo' in g.values ? `, ${METRICS.tempo.format(g.values.tempo)}` : ''}` })),
      (() => { const b = el('button', { textContent: 'Remove', onclick: () => { if (confirm(`Remove ${g.name}?`)) { removeGolfer(g.id); again(); } } }); b.setAttribute('aria-label', `Remove ${g.name}`); return b; })()))) : '',
    el('p', { className: 'small', textContent: 'An LPGA pro is already included. To compare, open a swing you’ve checked and tap Compare, or go to Progress, then Compare.' }));
}
