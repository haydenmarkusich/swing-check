// Two kept swings on black, moving together. Part of the progress screen, so no video is needed.
import { METRICS, VIEWS, swingLabel } from './advice.js';
import { skeleton, head, ghost } from './draw.js';
import { el } from './dom.js';
import { rivals } from './golfers.js';
import { biggest } from './differ.js';
import { MARKS, LAST, poseAt, sized, unpack } from './lines.js';

const NAMES = ['Setup', 'Top', 'Impact', 'Finish'];
const PLACE = { x: 0.36, y: 0.93, size: 0.62 }; // in canvas heights: middle, feet near the bottom
const WIDTH = 720, HEIGHT = 960;
const DOWN = 1.1; // seconds the downswing takes here, about a quarter of real speed

let picked = [null, null], latest = null, keep = false; // choices stay when the screen is redrawn, until there's a newer swing

// Puts one swing first, against whichever fits best.
export function pickSwing(id) { picked = [id, null]; keep = true; }

// swings: the ones shown on the progress screen, oldest first. Returns the section, or null.
export function compareTwo(swings, view) {
  const own = swings.filter((e) => e.lines).reverse().map((e) => ({ id: e.id, label: swingLabel(e), values: e.values, club: e.club, lines: e.lines }));
  if (!own.length) return null;
  if (latest !== own[0].id) { latest = own[0].id; if (!keep) picked = [null, null]; }
  keep = false;
  const pros = rivals(view);
  const find = (id) => own.find((e) => e.id === id) ?? pros.find((p) => p.id === id);
  // To start with: the newest swing against the oldest one with the same club, or a pro if it's the only one.
  const newest = own.find((e) => e.id === picked[0]) ?? own[0];
  const oldest = own.findLast((e) => e !== newest && e.club === newest.club) ?? own.findLast((e) => e !== newest);
  let pair = [newest, picked[1] !== newest.id && find(picked[1]) || oldest || pros.find((p) => p.club === newest.club) || pros[0]];
  const frames = (s) => s.frames ?? unpack(s.lines);
  const both = () => { const [a, b] = pair.map(frames); return [a, sized(b, a)]; }; // the second one laid over the first
  let kept = both(), at = 0, playing = false, before = 0;

  const canvas = el('canvas', { width: WIDTH, height: HEIGHT });
  canvas.setAttribute('role', 'img');
  const ctx = canvas.getContext('2d');
  const seek = el('input', { type: 'range', min: 0, max: LAST, step: 'any', value: 0, oninput: () => { stop(); show(+seek.value); } });
  seek.setAttribute('aria-label', 'Position in swing');
  const moments = el('div', { className: 'segmented' }, ...NAMES.map((name, k) => el('button', { textContent: name, onclick: () => { stop(); show(MARKS[k]); } })));
  const play = el('button', { textContent: 'Play', onclick: () => (playing ? stop() : start()) });
  const numbers = el('div', { className: 'scroll' }), differs = el('p', { className: 'differs' }), show1 = el('button', { textContent: 'Show me' });
  differs.setAttribute('role', 'status');

  function show(next) {
    at = next; seek.value = at;
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, WIDTH, HEIGHT);
    const [a, b] = kept.map((k) => poseAt(k, at, PLACE)), r = PLACE.size * 0.085;
    ghost(ctx, b, r, HEIGHT);
    skeleton(ctx, a, HEIGHT, true);
    head(ctx, a, r, HEIGHT);
    [...moments.children].forEach((m, k) => m.setAttribute('aria-pressed', String(Math.abs(at - MARKS[k]) < 0.5)));
  }
  // Both swings reach every moment together, so the pace comes from the first one's tempo.
  const lengths = () => { const back = Math.min(6, Math.max(1, pair[0].values.tempo ?? 3)); return [back * DOWN, DOWN, DOWN, DOWN * 1.5]; };
  function step(now) {
    if (!playing) return;
    if (!canvas.offsetParent) return stop(); // the screen was closed or redrawn
    const k = MARKS.findLastIndex((m) => at >= m), poses = (MARKS[k + 1] ?? LAST) - MARKS[k];
    const next = at + Math.min(0.1, (now - before) / 1000) * poses / lengths()[k];
    before = now;
    show(next >= LAST ? 0 : next);
    requestAnimationFrame(step);
  }
  function start() { playing = true; play.textContent = 'Pause'; before = performance.now(); requestAnimationFrame(step); }
  function stop() { playing = false; play.textContent = 'Play'; }

  const choose = (n, name, withPros) => {
    const group = (label, list) => { const g = el('optgroup', {}, ...list.map((s) => new Option(s.label, s.id))); g.label = label; return g; };
    const select = el('select', { onchange: () => {
      pair[n] = find(select.value); picked = pair.map((s) => s.id); kept = both();
      describe(); show(at);
    } }, group('Your swings', own), withPros && pros.length ? group('Golfers', pros) : null);
    select.value = pair[n].id;
    return el('label', { className: `club ${n ? 'second' : 'first'}` }, el('span', { textContent: name }), select);
  };
  function describe() {
    canvas.setAttribute('aria-label', `The body lines of two swings: ${pair[0].label}, and in purple ${pair[1].label}.`);
    const found = pair[0].id !== pair[1].id && biggest(...kept, view, pros.includes(pair[1]) ? { name: pair[1].named ? pair[1].name : 'the pro' } : { own: `your swing from ${pair[1].label}` });
    differs.textContent = found ? found.text : 'No big difference shows up before impact.';
    show1.hidden = !found;
    show1.onclick = () => { stop(); show(found.at); canvas.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); };
    const cell = (s, k) => el('td', { textContent: k in s.values ? METRICS[k].format(s.values[k]) : '–' });
    const top = (t) => { const th = el('th', { textContent: t }); th.scope = 'col'; return th; };
    numbers.replaceChildren(el('table', {},
      el('thead', {}, el('tr', {}, top(''), top('First'), top('Purple'))),
      el('tbody', {}, ...VIEWS[view].metrics.map((k) => el('tr', {}, el('td', { textContent: METRICS[k].name }), cell(pair[0], k), cell(pair[1], k))))));
  }
  describe(); show(0);

  return el('section', { className: 'compare' },
    el('div', { className: 'compare-grid' },
      el('div', { className: 'player' }, canvas, seek, moments, play),
      el('div', {}, choose(0, 'First swing', false), choose(1, 'Compare with, in purple', true), el('div', { className: 'card differ' }, differs, show1), numbers,
        el('p', { className: 'small', textContent: 'The purple one is laid over the first with the same body size, and both reach each moment together, so what’s left is the difference in the swing. It’s fairest if you filmed both from the same spot.' }))));
}
