import { trackSwing, loadTracker } from './pose.js';
import { MOMENTS, POINT, CLUBS, measure, indexAt, blend } from './swing.js';
import { describe, PROBLEMS } from './advice.js';

const $ = (id) => document.getElementById(id);
const video = $('video'), draw = $('draw'), seek = $('seek');
const NAMES = { setup: 'Setup', top: 'Top', impact: 'Impact', finish: 'Finish' };
const MAX_CLIP = 60; // seconds that can be checked at once

let url = null, clip = null, swing = null, result = null, job = null, example = false;

function el(tag, props = {}, ...kids) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...kids.filter((k) => k != null));
  return node;
}

/* ---------- the club ---------- */

const saved = { // the last club used; private browsing can refuse to store it, which is fine
  get() { try { return localStorage.getItem('club') ?? ''; } catch { return ''; } },
  set(v) { try { localStorage.setItem('club', v); } catch { /* not kept */ } },
};
$('club').append(new Option('Choose a club', ''), ...Object.entries(CLUBS).map(([k, c]) => new Option(c.name, k)));
$('club').addEventListener('change', () => {
  if (!example) saved.set($('club').value);
  if (swing) refresh(swing.moments); // the tracking doesn't change, only how it's judged
});

/* ---------- choosing a video ---------- */

$('file').addEventListener('change', () => { const f = $('file').files[0]; $('file').value = ''; if (f) open(f); });
$('again').addEventListener('click', reset);

function reset() {
  job?.abort();
  video.pause(); video.removeAttribute('src'); video.load();
  if (url) URL.revokeObjectURL(url);
  url = clip = swing = result = null;
  example = false;
  $('work').hidden = $('again').hidden = true;
  $('pick').hidden = false;
}

// The example goes through exactly the same steps as anyone's own video.
$('example').addEventListener('click', async () => {
  const button = $('example');
  button.disabled = true; button.textContent = 'Loading the example…';
  try {
    const reply = await fetch('example/swing.mp4');
    if (!reply.ok) throw new Error('missing');
    const file = await reply.blob();
    if ($('pick').hidden) return; // they picked their own video while this was loading
    open(file);
    example = true;
    $('club').value = 'iron';
    scrollTo(0, 0);
    button.textContent = 'See an example';
  } catch {
    button.textContent = 'The example didn’t load. Try again';
  } finally { button.disabled = false; }
});

function open(file) {
  reset();
  url = URL.createObjectURL(file);
  $('pick').hidden = true;
  $('work').hidden = $('again').hidden = false;
  $('results').hidden = $('moments').hidden = $('speeds').hidden = true;
  $('trim').hidden = false;
  $('check').disabled = true;
  $('club').value = CLUBS[saved.get()] ? saved.get() : '';
  problem(null);
  $('trimText').textContent = '';
  video.playbackRate = 1;
  video.src = url;
  video.load();
  loadTracker().catch(() => {}); // get a head start; a failure shows up when checking
}

video.addEventListener('loadedmetadata', () => {
  if (!video.videoWidth || !Number.isFinite(video.duration)) return problem('format');
  clip = { from: 0, to: video.duration };
  seek.min = 0; seek.max = video.duration; seek.value = 0;
  $('check').disabled = false;
  video.currentTime = Math.min(0.05, video.duration / 2); // iPhones show a blank video until it has moved
  trimText();
  layout();
  if (example) $('check').click();
});
video.addEventListener('error', () => { if (video.getAttribute('src')) { problem('format'); $('check').disabled = true; } });

function problem(code) {
  $('problem').hidden = !code;
  if (code) $('problem').textContent = PROBLEMS[code] ?? PROBLEMS.other;
}

/* ---------- picking the part to check ---------- */

const secs = (t) => `${t.toFixed(1)}s`;
function trimText() {
  const whole = clip.from === 0 && clip.to === video.duration;
  const long = clip.to - clip.from > MAX_CLIP;
  $('trimText').textContent = long ? `Mark a part of ${MAX_CLIP} seconds or less.`
    : whole ? `Checking the whole video (${secs(video.duration)}).` : `Checking ${secs(clip.from)} to ${secs(clip.to)}.`;
  $('check').disabled = long;
}
$('setFrom').addEventListener('click', () => {
  clip.from = video.currentTime;
  if (clip.to - clip.from < 0.8) clip.to = video.duration;
  trimText();
});
$('setTo').addEventListener('click', () => {
  clip.to = video.currentTime;
  if (clip.to - clip.from < 0.8) clip.from = 0;
  trimText();
});

$('check').addEventListener('click', async () => {
  if (job) return;
  const mine = job = new AbortController();
  problem(null);
  video.pause();
  $('busy').hidden = false; $('side').inert = true;
  $('bar').removeAttribute('value');
  $('busyText').textContent = 'Getting ready…';
  const live = $('live'), ctx = live.getContext('2d');
  live.width = live.height = 0;
  try {
    const found = await trackSwing(video, clip, (stage, share, canvas, frame) => {
      if (stage === 'load') return;
      $('busyText').textContent = stage === 'scan' ? 'Finding your swing…' : 'Tracking your body…';
      $('bar').value = share;
      if (live.width !== canvas.width) { live.width = canvas.width; live.height = canvas.height; }
      ctx.drawImage(canvas, 0, 0);
      if (frame.p) skeleton(ctx, frame.p, live.height, true);
    }, mine.signal);
    mine.signal.throwIfAborted();
    const measured = measure(found.frames, found.moments, $('club').value);
    swing = found; result = measured;
    showResults();
    jump(example ? 0 : swing.moments.top);
    if (example && !matchMedia('(prefers-reduced-motion: reduce)').matches) video.play().catch(() => {});
  } catch (e) {
    if (mine.signal.aborted) return;
    if (!e.code) console.error(e);
    problem(typeof e.code === 'string' ? e.code : 'other');
  } finally {
    if (job === mine) { job = null; }
    $('busy').hidden = true; $('side').inert = false;
  }
});
$('cancel').addEventListener('click', () => { job?.abort(); });

/* ---------- playing the video ---------- */

$('play').addEventListener('click', () => {
  if (!video.paused) return video.pause();
  const [from, to] = bounds();
  if (video.currentTime >= to - 0.03 || video.currentTime < from) video.currentTime = from;
  video.play().catch(() => {});
});
const bounds = () => (swing ? [swing.frames[0].t, swing.frames.at(-1).t] : [0, video.duration || 0]);
video.addEventListener('play', () => { $('play').textContent = 'Pause'; requestAnimationFrame(tick); });
video.addEventListener('pause', () => { $('play').textContent = 'Play'; });
video.addEventListener('seeked', () => { if (!job) paint(video.currentTime); });
video.addEventListener('timeupdate', () => { if (!job && video.paused) seek.value = video.currentTime; });
seek.addEventListener('input', () => { video.pause(); video.currentTime = +seek.value; });

function tick() {
  if (video.paused || job) return;
  const [from, to] = bounds();
  if (swing && video.currentTime >= to) video.currentTime = from; // loop the swing
  seek.value = video.currentTime;
  if (!video.requestVideoFrameCallback) paint(video.currentTime);
  requestAnimationFrame(tick);
}
if (video.requestVideoFrameCallback) {
  const onFrame = (_, info) => { if (!job) paint(info.mediaTime); video.requestVideoFrameCallback(onFrame); };
  video.requestVideoFrameCallback(onFrame);
}

function nudge(way) {
  video.pause();
  const step = 1 / (swing?.fps ?? 30);
  video.currentTime = Math.min(video.duration, Math.max(0, video.currentTime + way * step));
}
$('back').addEventListener('click', () => nudge(-1));
$('next').addEventListener('click', () => nudge(1));
function jump(i) { video.pause(); video.currentTime = swing.frames[i].t; }

/* ---------- drawing the body ---------- */

const LEFT = [[POINT.leftShoulder, POINT.leftElbow], [POINT.leftElbow, POINT.leftWrist], [POINT.leftHip, POINT.leftKnee], [POINT.leftKnee, POINT.leftAnkle]];
const RIGHT = LEFT.map(([a, b]) => [a + 1, b + 1]); // right-side points come straight after left ones
const TRUNK = [[POINT.leftShoulder, POINT.rightShoulder], [POINT.leftHip, POINT.rightHip], [POINT.leftShoulder, POINT.leftHip], [POINT.rightShoulder, POINT.rightHip]];

function skeleton(ctx, p, h, leadIsLeft) {
  const line = (pairs, color) => {
    ctx.beginPath();
    for (const [a, b] of pairs) { ctx.moveTo(p[a].x * h, p[a].y * h); ctx.lineTo(p[b].x * h, p[b].y * h); }
    ctx.strokeStyle = 'rgb(0 0 0 / .45)'; ctx.lineWidth = h * 0.011; ctx.stroke();
    ctx.strokeStyle = color; ctx.lineWidth = h * 0.006; ctx.stroke();
  };
  ctx.lineCap = ctx.lineJoin = 'round';
  line(TRUNK, '#ffffff');
  line(leadIsLeft ? RIGHT : LEFT, '#5cc8ff');
  line(leadIsLeft ? LEFT : RIGHT, '#ff8a3d');
}

const headOf = (p) => ({ x: (p[POINT.leftEar].x + p[POINT.rightEar].x) / 2, y: (p[POINT.leftEar].y + p[POINT.rightEar].y) / 2 });

function layout() {
  const ratio = window.devicePixelRatio || 1;
  const box = video.getBoundingClientRect(), stage = $('stage').getBoundingClientRect();
  draw.style.left = `${box.left - stage.left}px`; draw.style.top = `${box.top - stage.top}px`;
  draw.style.width = `${box.width}px`; draw.style.height = `${box.height}px`;
  draw.width = Math.round(box.width * ratio); draw.height = Math.round(box.height * ratio);
  if (!job) paint(video.currentTime);
}
new ResizeObserver(layout).observe(video);

function paint(t) {
  const ctx = draw.getContext('2d'), h = draw.height;
  ctx.clearRect(0, 0, draw.width, h);
  if (!swing) return;
  const { frames, moments } = swing;
  if (t >= frames[0].t - 0.1 && t <= frames.at(-1).t + 0.1) {
    const i = indexAt(frames, t), j = Math.min(frames.length - 1, Math.max(0, i + (t > frames[i].t ? 1 : -1)));
    const gap = frames[j].t - frames[i].t;
    const p = i === j || !gap ? frames[i].p : blend(frames[i].p, frames[j].p, Math.min(1, Math.max(0, (t - frames[i].t) / gap)));
    skeleton(ctx, p, h, result.leadIsLeft);
    if (result.faceOn) { // dashed ring where the head started, solid ring where it is now
      const r = result.shoulders * 0.42 * h;
      ctx.lineWidth = h * 0.004; ctx.strokeStyle = '#ffffff';
      for (const [q, dash] of [[headOf(frames[moments.setup].p), [h * 0.012, h * 0.01]], [headOf(p), []]]) {
        ctx.setLineDash(dash); ctx.beginPath(); ctx.arc(q.x * h, q.y * h, r, 0, Math.PI * 2); ctx.stroke();
      }
      ctx.setLineDash([]);
    }
  }
  const at = indexAt(frames, t);
  for (const b of $('moments').children) b.setAttribute('aria-pressed', String(Math.abs(moments[b.dataset.moment] - at) <= 1));
}

/* ---------- results ---------- */

function showResults() {
  const { list, focus } = describe(result);
  const old = $('speeds').hidden ? 0 : $('speeds').querySelector('[aria-pressed="true"]')?.dataset.k;
  $('trim').hidden = true;
  $('moments').hidden = $('speeds').hidden = $('results').hidden = false;
  [seek.min, seek.max] = bounds();

  $('moments').replaceChildren(...MOMENTS.map((m) => {
    const b = el('button', { textContent: NAMES[m], onclick: () => jump(swing.moments[m]) });
    b.dataset.moment = m;
    return b;
  }));

  const rate = (k) => Math.min(8, Math.max(0.1, k * result.slowdown));
  const speeds = [['¼', 0.25], ['½', 0.5], ['Full', 1]];
  const pickSpeed = (k) => {
    video.playbackRate = rate(k);
    for (const b of $('speeds').children) b.setAttribute('aria-pressed', String(+b.dataset.k === k));
  };
  $('speeds').replaceChildren(...speeds.map(([name, k]) => {
    const b = el('button', { textContent: name, onclick: () => pickSpeed(k) });
    b.dataset.k = k; b.setAttribute('aria-label', k === 1 ? 'Full speed' : `${name} speed`);
    return b;
  }));
  pickSpeed(+old || 0.25);

  const where = { top: swing.moments.top, setup: swing.moments.setup, head: result.head.at, sway: result.sway.at, arm: result.arm.at };
  const measured = list.some((m) => !['angle', 'unsure', 'club'].includes(m.grade));
  const top = el('div', { className: 'focus' },
    el('h2', { textContent: focus ? focus.title : !result.faceOn ? 'Film from the front for a full check' : measured ? 'Nothing stands out' : 'Not enough to go on' }),
    el('p', { textContent: focus ? focus.fix : !result.faceOn ? 'Head movement, sway and lead arm need a view of the golfer’s front.' : measured ? 'All the numbers that could be measured are in a good range. Check a few more swings to see if it holds up.' : 'Try another video with the whole swing in view.' }));

  const cards = list.map((m) => el('div', { className: 'measure' },
    el('div', { className: 'top' }, el('h3', { textContent: m.name }), el('span', { className: 'value', textContent: m.value })),
    el('p', {}, el('span', { className: `verdict ${m.grade === 'club' ? 'club-needed' : m.grade}`, textContent: m.verdict + '. ' }), m.text),
    m.note ? el('p', { className: 'small', textContent: m.note }) : null,
    m.grade === 'angle' || m.grade === 'unsure' ? null : el('p', {}, el('button', { textContent: 'Show me', onclick: () => { jump(where[m.moment]); $('stage').scrollIntoView({ behavior: 'smooth', block: 'nearest' }); } }))));

  const { tempo, slowdown } = result;
  const fixer = el('details', {}, el('summary', { textContent: 'A moment is in the wrong place' }),
    el('p', { textContent: 'Move the video to the right frame, then say what it is. The numbers update.' }),
    el('div', { className: 'row' }, ...MOMENTS.map((m) => el('button', { textContent: `This is ${NAMES[m].toLowerCase()}`, onclick: () => correct(m) }))),
    el('p', { className: 'notice', id: 'fixProblem', hidden: true }));
  fixer.lastChild.setAttribute('role', 'alert');

  const about = el('details', {}, el('summary', { textContent: 'How accurate is this?' }),
    el('p', { textContent: 'Body points are estimated from the picture, so treat the numbers as a guide and compare several swings. Tempo is the least exact: the same swing can read 0.5 higher or lower. The target ranges come from common coaching advice, not from a study of your swing. The club and ball aren’t tracked.' }),
    tempo.grade === 'unsure' ? null : el('p', { textContent: `Backswing ${tempo.backswing.toFixed(2)}s, downswing ${tempo.downswing.toFixed(2)}s${slowdown > 1 ? `, assuming the video is slowed down ${slowdown} times` : ''}. Read as a ${result.leadIsLeft ? 'right' : 'left'}-handed swing.` }));

  const key = el('p', { className: 'small' }, el('span', { className: 'key lead' }), 'Lead arm and leg', el('span', { className: 'key trail' }), 'Trail arm and leg');
  const guide = example && el('div', { className: 'guide' },
    el('h2', { textContent: 'This is an example' }),
    el('ol', {},
      el('li', { textContent: 'The colored lines are the body points the app found in every frame.' }),
      el('li', { textContent: 'The dashed ring is where the head started and the solid ring is where it is now. The gap is head movement.' }),
      el('li', { textContent: 'Setup, Top, Impact and Finish were found from how the hands move. Tap one to jump to it.' }),
      el('li', { textContent: 'The results below come from those points. Tap “Show me” to see where a number came from.' })),
    el('button', { className: 'main', textContent: 'Check your own swing', onclick: () => $('file').click() }));
  $('results').replaceChildren(
    ...(guide ? [guide] : []),
    ...(result.faceOn ? [] : [el('p', { className: 'notice', textContent: 'This doesn’t look filmed from the front, so tempo is the only thing that can be measured. For the rest, stand facing the golfer’s chest.' })]),
    top, key, ...cards, fixer, about);
}

function correct(m) {
  const moments = { ...swing.moments, [m]: indexAt(swing.frames, video.currentTime) };
  if (m === 'setup') moments.setupFound = true;
  try {
    refresh(moments);
  } catch (e) {
    const box = $('fixProblem');
    box.textContent = PROBLEMS[e.code] ?? PROBLEMS.other; box.hidden = false;
    return;
  }
  $('results').querySelector('details').open = true;
}

// Works the numbers out again without tracking the video again.
function refresh(moments) {
  result = measure(swing.frames, moments, $('club').value);
  swing.moments = moments;
  showResults();
  paint(video.currentTime);
}
