// Saving a backup, and a reminder to do it. Swings are only kept in this browser, which can lose them.
import { all, backup } from './history.js';
import { giveFile } from './save.js';
import { el } from './dom.js';

const KEY = 'backedUp', EVERY = 10; // new swings before the reminder shows, and again after "Later"
const read = () => { try { const d = JSON.parse(localStorage.getItem(KEY)); return { at: typeof d?.at === 'string' ? d.at : '', later: Number(d?.later) || 0 }; } catch { return { at: '', later: 0 }; } };
const write = (d) => { try { localStorage.setItem(KEY, JSON.stringify(d)); } catch { /* not kept */ } };

// How many swings were checked since the last backup, or 0 while it's too soon to mention it.
export function unsaved(swings = all()) {
  const { at, later } = read(), count = swings.filter((e) => e.at > at).length;
  return count >= later + EVERY ? count : 0;
}
export const notNow = (swings = all()) => { const { at } = read(); write({ at, later: swings.filter((e) => e.at > at).length }); };

// Returns whether a file was handed over. Closing the share sheet doesn't count.
export async function saveBackup() {
  const at = new Date().toISOString(), file = new File([backup()], `swing-check-${at.slice(0, 10)}.json`, { type: 'application/json' });
  const saved = await giveFile(file);
  if (saved) write({ at, later: 0 });
  return saved;
}

// The reminder, or null when there's nothing to say. done runs when it's been dealt with.
export function reminder(done) {
  const count = unsaved();
  return count ? el('section', { className: 'notice backup' },
    el('b', { textContent: `${count} swings aren’t backed up` }),
    el('p', { textContent: 'They’re only saved in this browser, and phones sometimes clear that. A backup is a small file you can load again later.' }),
    el('div', { className: 'row' },
      el('button', { className: 'main', textContent: 'Save a backup', onclick: async () => { if (await saveBackup()) done(); } }),
      el('button', { textContent: 'Later', onclick: () => { notNow(); done(); } }))) : null;
}
