import { trackSwing, loadTracker } from './pose.js';
import { MOMENTS, CLUBS, measure, indexAt, blend } from './swing.js';
import { recordSwing } from './live.js';
import { skeleton, headRings, setupLines, head, ghost } from './draw.js';
import { describe, PROBLEMS, LIVE, METRICS, swingLabel } from './advice.js';
import { keep, usual, all } from './history.js';
import { drawProgress } from './progress.js';
import { PROS, fitted, standing, linesOf, pack, unpack } from './lines.js';

const $ = (id) => document.getElementById(id);
const video = $('video'), draw = $('draw'), seek = $('seek');
const NAMES = { setup: 'Setup', top: 'Top', impact: 'Impact', finish: 'Finish' };
const MAX_CLIP = 60; // seconds that can be checked at once

let url = null, file = null, clip = null, swing = null, result = null, job = null;
let source = 'upload'; // 'upload', 'example' or 'live'
let entry = null;      // this swing's id in the progress history
let planned = 0;       // for a live recording: how many seconds at the end hold the swing
let bare = false;      // only the lines, on black
let rival = '';        // the pro or past swing to compare with. Both choices stay on for the next swing.
let against = null;    // that swing itself: { label, values, frames }
let place = null;      // where this golfer stands and how big they are, to fit the pro's lines to them

function el(tag, props = {}, ...kids) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...kids.filter((k) => k != null));
  return node;
}
const icon = (button, name) => button.querySelector('use').setAttribute('href', `#i-${name}`);

/* ---------- the club ---------- */

const saved = { // the last club used; private browsing can refuse to store it, which is fine
  get() { try { return localStorage.getItem('club') ?? ''; } catch { return ''; } },
  set(v) { try { localStorage.setItem('club', v); } catch { /* not kept */ } },
};
const savedClub = () => (CLUBS[saved.get()] ? saved.get() : '');
$('club').append(new Option('Choose a club', ''), ...Object.entries(CLUBS).map(([k, c]) => new Option(c.name, k)));
$('club').value = savedClub();
$('club').addEventListener('change', () => {
  if (source !== 'example') saved.set($('club').value);
  if (swing) refresh(swing.moments); // the tracking doesn't change, only how it's judged
});

/* ---------- choosing a video ---------- */

$('file').addEventListener('change', () => { const f = $('file').files[0]; $('file').value = ''; if (f) open(f); });
$('again').addEventListener('click', () => { reset(); scrollTo(0, 0); });

/* ---------- the progress screen ---------- */

$('toProgress').addEventListener('click', () => {
  if ($('progress').hidden) {
    video.pause();
    $('pick').hidden = $('work').hidden = true;
    $('progress').hidden = false;
    drawProgress($('progress'), { start: () => { reset(); scrollTo(0, 0); } });
  } else {
    $('progress').hidden = true;
    $('work').hidden = !url; $('pick').hidden = !!url;
    if (url) layout();
  }
  $('again').hidden = !url && $('progress').hidden;
  progressButton();
  scrollTo(0, 0);
});
function progressButton() { $('toProgress').textContent = $('progress').hidden ? 'Progress' : 'Back'; }

let shown = ''; // which pro swing an example is, so it isn't compared with itself
// The examples go through exactly the same steps as anyone's own video.
function example(id, path, pro) {
  const button = $(id), text = button.querySelector('.say'), name = text.textContent;
  button.addEventListener('click', async () => {
    button.disabled = true; text.textContent = 'Loading…';
    try {
      const reply = await fetch(path);
      if (!reply.ok) throw new Error('missing');
      const blob = await reply.blob();
      text.textContent = name;
      if ($('pick').hidden || !$('record').hidden) return; // they started something else while this was loading
      open(blob, 'example');
      shown = pro;
    } catch { text.textContent = 'Try again'; } finally { button.disabled = false; }
  });
}
example('example', 'example/swing.mp4', 'pro-front-iron');
example('exampleSide', 'example/swing-side.mp4', 'pro-side-iron');

function reset() {
  job?.abort();
  video.pause(); video.removeAttribute('src'); video.load();
  if (url) URL.revokeObjectURL(url);
  url = file = clip = swing = result = null;
  planned = 0;
  shown = '';
  source = 'upload';
  entry = null;
  $('work').hidden = $('again').hidden = $('progress').hidden = true;
  $('layers').hidden = $('proNote').hidden = true;
  $('stage').classList.remove('bare');
  $('pick').hidden = false;
  progressButton();
  $('clubHome').append($('clubBox'));
  $('club').value = savedClub();
  startProblem(null);
}

function open(blob, from = 'upload', last = 0) {
  reset();
  source = from; planned = last; file = blob;
  if (from === 'example') $('club').value = 'iron';
  url = URL.createObjectURL(blob);
  $('pick').hidden = true;
  $('work').hidden = $('again').hidden = false;
  $('results').hidden = $('moments').hidden = $('speeds').hidden = true;
  $('trim').hidden = false;
  $('clubWork').append($('clubBox'));
  $('check').disabled = true;
  problem(null);
  $('trimText').textContent = '';
  idle();
  if (from !== 'upload') busy('Getting ready…'); // these are checked straight away
  video.playbackRate = 1;
  video.src = url;
  video.load();
  scrollTo(0, 0);
  loadTracker().catch(() => {}); // get a head start; a failure shows up when checking
}

// Fresh recordings often don't say how long they are until the end has been visited.
async function clipLength() {
  if (Number.isFinite(video.duration) && video.duration > 0) return video.duration;
  await new Promise((resolve) => {
    const timer = setTimeout(resolve, 4000);
    const look = () => { if (Number.isFinite(video.duration) && video.duration > 0) { clearTimeout(timer); video.removeEventListener('durationchange', look); resolve(); } };
    video.addEventListener('durationchange', look);
    video.addEventListener('seeked', () => setTimeout(look, 50), { once: true });
    video.currentTime = 1e7;
  });
  return Number.isFinite(video.duration) && video.duration > 0 ? video.duration : video.currentTime;
}

video.addEventListener('loadedmetadata', async () => {
  const mine = url;
  const length = video.videoWidth ? await clipLength() : 0;
  if (mine !== url) return;
  if (!length || length > 1e6) { idle(); return problem('format'); }
  clip = { from: 0, to: length, length };
  if (planned) clip.from = Math.max(0, length - planned);
  seek.min = 0; seek.max = length; seek.value = 0;
  $('check').disabled = false;
  video.currentTime = Math.min(clip.from + 0.05, length / 2); // iPhones show a blank video until it has moved
  trimText();
  layout();
  if (source !== 'upload') check();
});
video.addEventListener('error', () => { if (video.getAttribute('src')) { idle(); problem('format'); $('check').disabled = true; } });

function say(box, code) {
  box.hidden = !code;
  if (code) box.textContent = PROBLEMS[code] ?? PROBLEMS.other;
}
const problem = (code) => say($('problem'), code);
const startProblem = (code) => say($('startProblem'), code);

/* ---------- live recording ---------- */

let live = null, facing = 'environment', sound = null;

function beep(...notes) { // the golfer is too far away to read the phone, so key moments make a sound
  if (!sound) return;
  notes.forEach((pitch, i) => {
    const at = sound.currentTime + i * 0.16, tone = sound.createOscillator(), level = sound.createGain();
    tone.frequency.value = pitch;
    level.gain.setValueAtTime(0.0001, at);
    level.gain.exponentialRampToValueAtTime(0.35, at + 0.02);
    level.gain.exponentialRampToValueAtTime(0.0001, at + 0.14);
    tone.connect(level).connect(sound.destination);
    tone.start(at); tone.stop(at + 0.15);
  });
}

async function goLive() {
  if (live) return;
  try { sound ??= new AudioContext(); sound.resume(); } catch { sound = null; }
  reset();
  $('record').hidden = false;
  document.body.classList.add('recording');
  $('liveCancel').focus();
  let clipped = null, trouble = null;
  do {
    const mine = live = { cancel: new AbortController(), stop: new AbortController(), again: false };
    $('cameraBox').classList.toggle('mirror', facing === 'user');
    try {
      clipped = await recordSwing({
        video: $('camera'), canvas: $('cameraDraw'), facing, onStatus: liveStatus,
        cancel: mine.cancel.signal, stop: mine.stop.signal,
      });
    } catch (e) {
      if (!mine.cancel.signal.aborted) { trouble = typeof e.code === 'string' ? e.code : 'other'; if (trouble === 'other') console.error(e); }
    }
    if (!mine.again) break;
  } while (!clipped);
  live = null;
  $('record').hidden = true;
  document.body.classList.remove('recording');
  if (clipped) open(clipped.blob, 'live', clipped.last);
  else { startProblem(trouble); $('live').focus(); }
}

function liveStatus(status) {
  const [title, help] = LIVE[status];
  $('liveTitle').textContent = title; $('liveHelp').textContent = help;
  const ready = status.startsWith('ready'), was = $('liveStatus').className === 'ready';
  $('liveStatus').className = ready || status === 'swing' ? 'ready' : '';
  $('liveStop').disabled = status === 'loading';
  if (ready && !was) beep(880);
  if (status === 'swing') beep(660, 990);
}
$('live').addEventListener('click', goLive);
$('liveCancel').addEventListener('click', () => live?.cancel.abort());
$('liveStop').addEventListener('click', () => live?.stop.abort());
$('liveFlip').addEventListener('click', () => {
  if (!live) return;
  facing = facing === 'user' ? 'environment' : 'user';
  live.again = true; live.cancel.abort();
});
addEventListener('keydown', (e) => { if (e.key === 'Escape') live?.cancel.abort(); });

/* ---------- picking the part to check ---------- */

const secs = (t) => `${t.toFixed(1)}s`;
function trimText() {
  const whole = clip.from === 0 && clip.to === clip.length;
  const long = clip.to - clip.from > MAX_CLIP;
  $('trimText').textContent = long ? `Mark a part of ${MAX_CLIP} seconds or less.`
    : whole ? `Checking the whole video (${secs(clip.length)}).` : `Checking ${secs(clip.from)} to ${secs(clip.to)}.`;
  $('check').disabled = long;
}
$('setFrom').addEventListener('click', () => {
  clip.from = video.currentTime;
  if (clip.to - clip.from < 0.8) clip.to = clip.length;
  trimText();
});
$('setTo').addEventListener('click', () => {
  clip.to = video.currentTime;
  if (clip.to - clip.from < 0.8) clip.from = 0;
  trimText();
});

function busy(text) {
  $('busy').hidden = false; $('side').inert = $('player').inert = true;
  $('bar').removeAttribute('value');
  $('busyText').textContent = text;
  $('scan').width = $('scan').height = 0;
  $('toProgress').disabled = true;
}
function idle() { $('busy').hidden = true; $('side').inert = $('player').inert = $('toProgress').disabled = false; }

$('check').addEventListener('click', check);
$('cancel').addEventListener('click', () => { if (job) job.abort(); else reset(); });

async function check() {
  if (job) return;
  const mine = job = new AbortController();
  const fromCamera = source === 'live';
  problem(null);
  video.pause();
  busy('Getting ready…');
  const scan = $('scan'), ctx = scan.getContext('2d');
  try {
    const report = (stage, share, canvas, frame) => {
      if (stage === 'load') return;
      $('busyText').textContent = stage === 'scan' ? 'Finding your swing…' : 'Tracking your body…';
      $('bar').value = share;
      if (scan.width !== canvas.width) { scan.width = canvas.width; scan.height = canvas.height; }
      ctx.drawImage(canvas, 0, 0);
      if (frame.p) skeleton(ctx, frame.p, scan.height, true);
    };
    const track = () => trackSwing(video, clip, report, mine.signal, { edited: !fromCamera });
    const found = await track().catch((e) => {
      if (!fromCamera || !e.code || mine.signal.aborted || clip.from === 0) throw e;
      clip.from = 0; // not where it was expected, so look through the whole recording
      trimText();
      return track();
    });
    mine.signal.throwIfAborted();
    found.slowdown = fromCamera ? 1 : undefined;
    // The same part of the same file is the same swing, so checking it again doesn't add it twice.
    entry = source === 'example' ? null : source === 'live' ? `live|${Date.now()}`
      : `${file.name}|${file.size}|${file.lastModified}|${found.frames[found.moments.impact].t.toFixed(0)}`;
    const measured = measure(found.frames, found.moments, $('club').value, found.slowdown);
    swing = found; result = measured;
    showResults();
    if (source === 'upload') jump(swing.moments.top);
    else { // straight into the replay
      jump(0);
      if (!matchMedia('(prefers-reduced-motion: reduce)').matches) video.play().catch(() => {});
    }
  } catch (e) {
    if (mine.signal.aborted) return;
    if (!e.code) console.error(e);
    problem(typeof e.code === 'string' ? e.code : 'other');
  } finally {
    if (job === mine) { job = null; idle(); }
  }
}

/* ---------- playing the video ---------- */

$('play').addEventListener('click', () => {
  if (!video.paused) return video.pause();
  const [from, to] = bounds();
  if (video.currentTime >= to - 0.03 || video.currentTime < from) video.currentTime = from;
  video.play().catch(() => {});
});
const bounds = () => (swing ? [swing.frames[0].t, swing.frames.at(-1).t] : [0, clip?.length ?? 0]);
function playButton() {
  const on = !video.paused && !job;
  icon($('play'), on ? 'pause' : 'play'); $('play').setAttribute('aria-label', on ? 'Pause' : 'Play');
}
video.addEventListener('play', () => { playButton(); requestAnimationFrame(tick); });
video.addEventListener('pause', playButton);
video.addEventListener('seeked', () => { if (!job) paint(video.currentTime); });
video.addEventListener('timeupdate', () => { if (!job && video.paused) seek.value = video.currentTime; });
seek.addEventListener('input', () => { video.pause(); video.currentTime = +seek.value; });

function tick() {
  if (video.paused || job) return;
  const [from, to] = bounds();
  if (swing && (video.currentTime >= to || video.ended)) video.currentTime = from; // loop the swing
  seek.value = video.currentTime;
  if (!video.requestVideoFrameCallback) paint(video.currentTime);
  requestAnimationFrame(tick);
}
video.addEventListener('ended', () => { // the swing runs to the very end of the clip
  if (swing && !job) { video.currentTime = bounds()[0]; video.play().catch(() => {}); }
});
if (video.requestVideoFrameCallback) {
  const onFrame = (_, info) => { if (!job) paint(info.mediaTime); video.requestVideoFrameCallback(onFrame); };
  video.requestVideoFrameCallback(onFrame);
}

function nudge(way) {
  video.pause();
  const step = 1 / (swing?.fps ?? 30);
  video.currentTime = Math.min(clip?.length ?? 0, Math.max(0, video.currentTime + way * step));
}
$('back').addEventListener('click', () => nudge(-1));
$('next').addEventListener('click', () => nudge(1));
function jump(i) { video.pause(); video.currentTime = swing.frames[i].t; }

/* ---------- drawing over the video ---------- */

function layout() {
  const ratio = window.devicePixelRatio || 1;
  const box = video.getBoundingClientRect(), stage = $('stage').getBoundingClientRect();
  draw.style.left = `${box.left - stage.left}px`; draw.style.top = `${box.top - stage.top}px`;
  draw.style.width = `${box.width}px`; draw.style.height = `${box.height}px`;
  draw.width = Math.round(box.width * ratio); draw.height = Math.round(box.height * ratio);
  if (!job) paint(video.currentTime);
}
new ResizeObserver(layout).observe(video);
new ResizeObserver(layout).observe($('stage'));

function paint(t) {
  const ctx = draw.getContext('2d'), h = draw.height;
  ctx.clearRect(0, 0, draw.width, h);
  if (!swing) return;
  ctx.save();
  if (bare) { ctx.fillStyle = '#000'; ctx.fillRect(0, 0, draw.width, h); closeUp(ctx, h); }
  const { calm: frames, moments } = swing;
  if (t >= frames[0].t - 0.1 && t <= frames.at(-1).t + 0.1) {
    const i = indexAt(frames, t), j = Math.min(frames.length - 1, Math.max(0, i + (t > frames[i].t ? 1 : -1)));
    const gap = frames[j].t - frames[i].t;
    const p = i === j || !gap ? frames[i].p : blend(frames[i].p, frames[j].p, Math.min(1, Math.max(0, (t - frames[i].t) / gap)));
    const r = place.size * 0.085;
    if (against) ghost(ctx, fitted(against.frames, swing, result, place, t), r, h);
    skeleton(ctx, p, h, result.leadIsLeft);
    if (against || (bare && result.view !== 'front')) head(ctx, p, r, h);
    if (against) { /* the setup marks would be too much on top of a second body */ }
    else if (result.view === 'front') headRings(ctx, frames[moments.setup].p, p, result.shoulders, h);
    else if (result.view === 'side') setupLines(ctx, frames[moments.setup].p, h);
  }
  ctx.restore();
  const at = indexAt(frames, t);
  for (const b of $('moments').children) b.setAttribute('aria-pressed', String(Math.abs(moments[b.dataset.moment] - at) <= 1));
}

/* ---------- lines only, and comparing with a pro or a past swing ---------- */

// With no picture to line up with, the body can fill the space. The view stays put for the whole swing.
function closeUp(ctx, h) {
  const { left, right, top, bottom } = place.box;
  const zoom = Math.min(2.5, draw.width / ((right - left) * h), 1 / (bottom - top));
  ctx.translate(draw.width / 2, h / 2);
  ctx.scale(zoom, zoom);
  ctx.translate(-(left + right) / 2 * h, -(top + bottom) / 2 * h);
}

function layers() {
  const pros = PROS.filter((p) => p.view === result.view && p.id !== shown);
  const own = all().filter((e) => e.view === result.view && e.lines && e.id !== entry).reverse();
  const old = own.find((e) => e.id === rival);
  against = pros.find((p) => p.id === rival) ?? (old ? { label: swingLabel(old), values: old.values, frames: unpack(old.lines), own: true } : null);
  const group = (label, options) => { const g = el('optgroup', {}, ...options); g.label = label; return g; };
  $('layers').hidden = false;
  $('bare').setAttribute('aria-pressed', String(bare));
  $('stage').classList.toggle('bare', bare);
  $('pro').hidden = !pros.length && !own.length;
  $('pro').replaceChildren(new Option(against ? 'Stop comparing' : 'Compare with…', ''), ...[
    pros.length && group('A pro', pros.map((p) => new Option(p.label, p.id))),
    own.length && group('Your swings', own.map((e) => new Option(swingLabel(e), e.id)))].filter(Boolean));
  $('pro').value = against ? rival : '';
  $('proNote').hidden = !against;
  $('proNote').textContent = against?.own
    ? `Purple is your swing from ${against.label}, fitted to this video and timed to this swing. It’s fairest if you filmed both from the same spot.`
    : 'Purple is the pro, fitted to your size and timed to your swing. It’s a guide, not a target: bodies, clubs and camera angles differ.';
}
$('bare').addEventListener('click', () => { bare = !bare; layers(); paint(video.currentTime); });
$('pro').addEventListener('change', () => { rival = $('pro').value; showResults(); paint(video.currentTime); });

/* ---------- results ---------- */

function scaleBar({ min, max, value, good, close }) {
  const at = (v) => `${(Math.min(max, Math.max(min, v)) - min) / (max - min) * 100}%`;
  const zone = ([a, b], name) => {
    const z = el('i', { className: name });
    z.style.left = at(a); z.style.right = `${100 - parseFloat(at(b))}%`;
    return z;
  };
  const mark = el('i', { className: 'mark' });
  mark.style.left = at(value);
  const box = el('div', { className: 'scale' }, zone(close, 'z-close'), zone(good, 'z-good'), mark);
  box.setAttribute('aria-hidden', 'true'); // the verdict and text say the same thing
  return box;
}

function showResults() {
  place = standing(swing.calm, swing.moments.setup);
  const view = result.view === 'front' || result.view === 'side';
  const kept = entry && keep(entry, result, view && pack(linesOf(swing.calm, swing.moments, result)));
  layers();
  const { list, focus } = describe(result, source === 'live');
  const oldSpeed = $('speeds').hidden ? 0 : $('speeds').querySelector('[aria-pressed="true"]')?.dataset.k;
  const opened = new Set([...$('results').querySelectorAll('details[open]')].map((d) => d.dataset.id));
  $('trim').hidden = true;
  $('moments').hidden = $('speeds').hidden = $('results').hidden = false;
  [seek.min, seek.max] = bounds();

  $('moments').replaceChildren(...MOMENTS.map((m) => {
    const b = el('button', { textContent: NAMES[m], onclick: () => jump(swing.moments[m]) });
    b.dataset.moment = m;
    return b;
  }));

  const rate = (k) => Math.min(8, Math.max(0.1, k * result.slowdown));
  const pickSpeed = (k) => {
    video.playbackRate = rate(k);
    for (const b of $('speeds').children) b.setAttribute('aria-pressed', String(+b.dataset.k === k));
  };
  $('speeds').replaceChildren(...[['¼×', 0.25], ['½×', 0.5], ['1×', 1]].map(([name, k]) => {
    const b = el('button', { textContent: name, onclick: () => pickSpeed(k) });
    b.dataset.k = k; b.setAttribute('aria-label', { 0.25: 'Quarter speed', 0.5: 'Half speed', 1: 'Full speed' }[k]);
    return b;
  }));
  pickSpeed(+oldSpeed || 0.25);

  const fold = (id, className, summary, ...kids) => {
    const d = el('details', { className, open: opened.has(id) }, summary, ...kids);
    d.dataset.id = id;
    return d;
  };

  const guide = source === 'example' && el('div', { className: 'guide' },
    el('h2', { textContent: 'This is an example' }),
    el('ol', {},
      el('li', { textContent: 'The colored lines are the body points found in every frame.' }),
      el('li', { textContent: result.view === 'side' ? 'The dashed yellow lines are the body’s tilt and hip position at setup. Staying close to them means keeping your posture.' : 'The dashed ring is where the head started and the solid ring is where it is now. The gap is head movement.' }),
      el('li', { textContent: 'Setup, Top, Impact and Finish were found from how the hands move. Tap one to jump to it.' }),
      el('li', { textContent: 'This golfer is an LPGA Tour pro. On your own swing, use Compare with to see their lines over yours.' }),
      el('li', { textContent: 'Each result has a bar. The mark is this swing and the green part is the good range. Tap a result to read more.' })),
    el('button', { className: 'main', textContent: 'Check your own swing', onclick: () => $('again').click() }));

  const measured = list.some((m) => !['angle', 'unsure', 'club'].includes(m.grade));
  const top = el('div', { className: 'focus' },
    focus ? el('p', { className: 'small', textContent: 'Work on this first' }) : null,
    el('h2', { textContent: focus ? focus.title : result.view !== 'front' && result.view !== 'side' ? 'Film from the front or side for a full check' : measured ? 'Nothing big stands out' : 'Not enough to go on' }),
    el('p', { textContent: focus ? focus.fix : result.view !== 'front' && result.view !== 'side' ? 'From the front, the golfer’s chest faces the camera. From the side, the camera is behind the hands, looking toward the target.' : measured ? 'No single number needs fixing first. Check a few more swings to see if that holds up.' : 'Try another video with the whole swing in view.' }));

  const where = { top: swing.moments.top, setup: swing.moments.setup, head: result.head.at, sway: result.sway.at, arm: result.arm.at, impact: swing.moments.impact };
  const average = (m) => { // how this compares with the golfer's own recent swings
    const past = entry && m.value !== '–' && usual(entry, result, m.id);
    return past ? el('p', { textContent: `Your average over the last ${past.count} is ${METRICS[m.id].format(past.value)}.` }) : null;
  };
  const rows = el('div', { className: 'metrics' }, ...list.map((m) => fold(m.id, 'metric',
    el('summary', {},
      el('h3', { textContent: m.name }),
      el('span', { className: `verdict ${m.grade === 'club' ? 'club-needed' : m.grade}`, textContent: m.verdict }),
      el('span', { className: 'value', textContent: (m.note && m.value !== '–' ? '~' : '') + m.value }),
      m.scale ? scaleBar(m.scale) : null),
    el('div', { className: 'more' },
      el('p', { textContent: m.text }),
      m.note ? el('p', { className: 'small', textContent: m.note }) : null,
      average(m),
      against && m.value !== '–' && m.id in against.values ? el('p', { textContent: `${against.label}: ${METRICS[m.id].format(against.values[m.id])}.` }) : null,
      m.value === '–' ? null : el('button', { textContent: 'Show in video', onclick: () => { jump(where[m.moment]); $('viewer').scrollIntoView({ behavior: 'smooth', block: 'nearest' }); } })))));

  const key = el('p', { className: 'small key' }, el('span', { className: 'good-key', textContent: 'Good range' }), el('span', { className: 'lead-key', textContent: 'Lead arm and leg' }), el('span', { className: 'trail-key', textContent: 'Trail arm and leg' }));

  const { tempo, slowdown } = result;
  const fixProblem = el('p', { className: 'notice', id: 'fixProblem', hidden: true });
  fixProblem.setAttribute('role', 'alert');
  const fixer = fold('fix', 'extra', el('summary', { textContent: 'Fix a moment that’s in the wrong place' }),
    el('p', { textContent: 'Move the video to the right frame, then say what it is. The numbers update.' }),
    el('div', { className: 'row' }, ...MOMENTS.map((m) => el('button', { textContent: `This is ${NAMES[m].toLowerCase()}`, onclick: () => correct(m) }))),
    fixProblem);
  const about = fold('about', 'extra', el('summary', { textContent: 'How accurate is this?' }),
    el('p', { textContent: 'Body points are estimated from the picture, so treat the numbers as a guide and compare several swings. Tempo is the least exact: the same swing can read 0.5 higher or lower. The target ranges come from common coaching advice, not from a study of your swing. The club and ball aren’t tracked.' }),
    tempo.grade === 'unsure' ? null : el('p', { textContent: `Backswing ${tempo.backswing.toFixed(2)}s, downswing ${tempo.downswing.toFixed(2)}s${slowdown > 1 ? `, assuming the video is slowed down ${slowdown} times` : ''}. Read as a ${result.leadIsLeft ? 'right' : 'left'}-handed swing.` }));

  const fromCamera = source === 'live' && el('div', { className: 'row' },
    el('button', { className: 'main', textContent: 'Record another', onclick: goLive }),
    el('button', { textContent: 'Save this video', onclick: saveVideo }));

  $('results').replaceChildren(...[
    fromCamera, guide,
    result.view !== 'front' && result.view !== 'side' && el('p', { className: 'notice', textContent: result.view === 'behind' ? 'This looks filmed from behind the golfer’s back, so tempo is the only thing that can be measured.' : 'This looks filmed from halfway between the front and the side, so tempo is the only thing that can be measured.' }),
    top, rows, key, kept && el('p', { className: 'small', textContent: 'Added to your progress.' }), fixer, about].filter(Boolean));
}

async function saveVideo() {
  const type = file.type.split(';')[0], name = `swing-${new Date().toISOString().slice(0, 10)}.${type.includes('mp4') ? 'mp4' : 'webm'}`;
  const out = new File([file], name, { type });
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [out] })) { // on phones this offers Save to Photos
    try { await navigator.share({ files: [out] }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  el('a', { href: url, download: name }).click();
}

function correct(m) {
  const moments = { ...swing.moments, [m]: indexAt(swing.frames, video.currentTime) };
  if (m === 'setup') moments.setupFound = true;
  try { refresh(moments); } catch (e) {
    $('fixProblem').textContent = PROBLEMS[e.code] ?? PROBLEMS.other; $('fixProblem').hidden = false;
  }
}

// Works the numbers out again without tracking the video again.
function refresh(moments) {
  result = measure(swing.frames, moments, $('club').value, swing.slowdown);
  swing.moments = moments;
  showResults();
  paint(video.currentTime);
}

/* ---------- ready ---------- */

// These start switched off in the page, so a tap can't be lost while this code is still loading.
for (const id of ['toProgress', 'live', 'example', 'exampleSide']) $(id).disabled = false;
// A video may already have been chosen by then too.
document.body.dataset.ready = 'yes'; // see boot.js
const early = $('file').files[0];
if (early) { $('file').value = ''; open(early); }
