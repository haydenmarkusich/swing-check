import { loadTracker, warmUp } from './tracker.js';
import { trackSwing, readRecording, clipLength, LONG_SIDE } from './pose.js';
import { canFollow, followClub } from './club.js';
import { MOMENTS, CLUBS, measure, indexAt, blend, turned } from './swing.js';
import { openCamera, recordSwing } from './live.js';
import { askLevel, watchLevel } from './level.js';
import { skeleton, headRings, setupLines, handTrail, clubLine, ballLine, head, ghost, grid } from './draw.js';
import { describe, spoken, summed, PROBLEMS, LIVE, METRICS, VIEWS, SHOTS, isPractice, swingLabel } from './advice.js';
import { keep, usual, all, setShot, shotOf, loadFile } from './history.js';
import { drawProgress, showPart } from './progress.js';
import { drawHome } from './home.js';
import { stopFigure } from './figure.js';
import { biggest } from './differ.js';
import { advise, bothCard } from './both.js';
import { fitted, sized, timeOf, standing, linesOf, pack, unpack } from './lines.js';
import { newSession, addSwing, drawPractice } from './practice.js';
import { goal, setGoal } from './goal.js';
import { drill, drillCard, startDrill } from './drill.js';
import { drawReport, trouble } from './report.js';
import { rivals, addGolfer, drawGolfers } from './golfers.js';
import { speak, wakeVoice, voiceOn, setVoice, canSpeak } from './voice.js';
import { videoWithLines } from './share.js';
import { giveFile, swingFile } from './save.js';
import { keepOffline } from './offline.js';
import { el, choice, action } from './dom.js';

const $ = (id) => document.getElementById(id);
const video = $('video'), draw = $('draw'), seek = $('seek');
const NAMES = { setup: 'Setup', top: 'Top', impact: 'Impact', finish: 'Finish' };
const MAX_CLIP = 60; // seconds that can be checked at once
const SMALL = 150;   // pixels from ankles to shoulders that the tracker needs to follow someone well

let url = null, file = null, clip = null, swing = null, result = null, job = null;
let source = 'upload'; // 'upload', 'example', 'golfer', 'live' or 'session'
let golfer = null;     // who's being added to compare with: { id, name, club }
let entry = null;      // this swing's id in the progress history
let planned = 0;       // for a live recording: how many seconds at the end hold the swing
let bare = false;      // only the lines, on black
let rival = '';        // the pro or past swing to compare with. Both choices stay on for the next swing.
let against = null;    // that swing itself: { label, values, frames }
let known = null;      // a swing from a practice session that's been checked already
let made = null;       // the video with lines, once it's been made
let session = null;    // the current or last practice session
let place = null;      // where this golfer stands and how big they are, to fit the pro's lines to them

const failed = (e) => { console.error(e); trouble(e); }; // and a problem report can include it
const icon = (button, name) => button.querySelector('use').setAttribute('href', `#i-${name}`);

/* ---------- the club ---------- */

const saved = { // the last club used; private browsing can refuse to store it, which is fine
  // Practice swings without a club are only remembered for the day, so the next real swing isn't taken for one.
  get() { try { return Date.now() < Number(localStorage.getItem('practiceUntil')) ? 'practice' : localStorage.getItem('club') ?? ''; } catch { return ''; } },
  set(v) { try { if (isPractice(v)) localStorage.setItem('practiceUntil', Date.now() + 12 * 36e5); else { localStorage.removeItem('practiceUntil'); localStorage.setItem('club', v); } } catch { /* not kept */ } },
};
const savedClub = () => (CLUBS[saved.get()] ? saved.get() : '');
$('club').append(new Option('Choose a club', ''), ...Object.entries(CLUBS).map(([k, c]) => new Option(c.name, k)));
$('club').value = savedClub();
$('club').addEventListener('change', () => {
  if (golfer) golfer.club = $('club').value;
  else if (source !== 'example') saved.set($('club').value);
  if (live && session) session.club = $('club').value; // from the next swing on
  if (swing) refresh(swing.moments); // the tracking doesn't change, only how it's judged
});

/* ---------- choosing a video ---------- */

$('file').addEventListener('change', () => { const f = $('file').files[0]; $('file').value = ''; if (f) open(f); });

/* ---------- moving between screens ---------- */

const TAB = { pick: 'check', film: 'check', golfers: 'check', report: 'check', practice: 'practice', progress: 'progress' };
const START = { check: 'pick', practice: 'practice', progress: 'progress' };
const workTab = () => (source === 'session' ? 'practice' : 'check'); // where the open swing belongs
let tab = 'check';

function show(name) {
  for (const id of ['pick', 'film', 'golfers', 'report', 'work', 'practice', 'progress']) $(id).hidden = id !== name;
  tab = name === 'report' && url ? workTab() : TAB[name] ?? workTab();
  for (const b of $('tabs').children) { if (b.dataset.tab === tab) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); }
  $('again').hidden = !['work', 'film', 'golfers', 'report'].includes(name);
  document.body.dataset.screen = name;
  stopFigure();
  if (name === 'pick') {
    $('clubHome').append($('clubBox'));
    drawHome(all(), { practice: () => go('practice'), trends: () => { showPart('trends'); go('progress'); }, swing: (id) => { showPart('swings', id); go('progress', false); } });
  }
  if (name === 'practice') drawPractice($('practice'), session, $('clubBox'), { watch, start: () => goLive('session'), more: () => goLive('more') });
  if (name === 'progress') drawProgress($('progress'), { start: () => go('pick'), golfers: () => go('golfers') });
  if (name === 'golfers') drawGolfers($('golfers'), (who, f) => {
    open(f, 'golfer');
    golfer = { ...who, id: `golfer|${Date.now()}` };
    $('club').value = who.club;
  }, loadFile);
  if (name === 'report') drawReport($('report'), aboutSwing());
  if (name === 'work') { $('clubWork').append($('clubBox')); layout(); }
}
function go(name, top = true) { show(name); if (top) scrollTo(0, 0); }

// Tapping a tab goes back to the swing that was open there. Tapping it again closes that swing.
$('tabs').addEventListener('click', (e) => {
  const to = e.target.closest('button')?.dataset.tab;
  if (!to) return;
  video.pause();
  const open = url && workTab() === to;
  if (open && $('work').hidden) { go('work'); if (swing) showResults(); return; } // a shot or the goal may have changed
  if (open) clear();
  go(START[to]);
});
$('again').addEventListener('click', () => {
  if (!$('report').hidden && url) { go('work'); if (swing) showResults(); return; }
  if ($('work').hidden) return go('pick');
  const back = golfer ? 'golfers' : START[workTab()];
  clear(); go(back);
});
$('toFilm').addEventListener('click', () => go('film'));
$('toGolfers').addEventListener('click', () => go('golfers'));
for (const id of ['toReport', 'reportProblem']) $(id).addEventListener('click', report);
function report() { video.pause(); go('report'); }

// What a problem report says about the open swing. Not the file's name, and never the video.
function aboutSwing() {
  if (!url) return [];
  const where = { upload: 'Uploaded video', example: 'Example', golfer: 'A golfer to compare with', live: 'Live recording', session: 'Practice session' }[source];
  const lines = [`${where}${video.videoWidth ? `: ${video.videoWidth} × ${video.videoHeight}` : ''}${clip ? `, ${clip.length.toFixed(1)}s long, checked ${clip.from.toFixed(1)}s to ${clip.to.toFixed(1)}s` : ''}`];
  if (!$('problem').hidden) lines.push(`It said: ${$('problem').textContent}`);
  if (!swing) return lines;
  const { moments, frames, fps } = swing, { list } = describe(result, source === 'live' || source === 'session');
  return [...lines, `View ${result.view}, ${result.club ?? 'no club'}, ${result.leadIsLeft ? 'right' : 'left'}-handed, ${result.slowdown > 1 ? `slowed ${result.slowdown} times` : 'normal speed'}${fps ? `, ${Math.round(fps)} pictures a second` : ''}${swing.lean ? `, straightened ${swing.lean}°` : ''}`,
    `Moments: ${MOMENTS.map((m) => `${m} ${(moments.times?.[m] ?? frames[moments[m]].t).toFixed(2)}s`).join(', ')}`,
    ...list.filter((m) => m.grade !== 'angle').map((m) => `${m.name}: ${m.value} (${m.verdict})`)];
}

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
      if (($('pick').hidden && $('film').hidden) || !$('record').hidden) return; // they started something else while this was loading
      open(blob, 'example');
      shown = pro;
    } catch { text.textContent = 'Try again'; } finally { button.disabled = false; }
  });
}
example('example', 'example/swing.mp4', 'pro-front-iron');
example('exampleSide', 'example/swing-side.mp4', 'pro-side-iron');

// Lets go of the open swing. What to show next is up to the caller.
function clear() {
  job?.abort();
  video.pause(); video.removeAttribute('src'); video.load();
  if (url) URL.revokeObjectURL(url);
  url = file = clip = swing = result = null;
  planned = 0;
  shown = '';
  known = made = null;
  source = 'upload';
  entry = golfer = null;
  $('layers').hidden = $('proNote').hidden = $('differ').hidden = $('fix').hidden = $('level').hidden = true;
  lean();
  $('stage').classList.remove('bare');
  $('club').value = savedClub();
  startProblem(null);
}

function open(blob, from = 'upload', last = 0, checked = null) {
  clear();
  known = checked;
  source = from; planned = last; file = blob;
  if (from === 'example') $('club').value = 'iron';
  url = URL.createObjectURL(blob);
  show('work');
  $('results').hidden = $('moments').hidden = true;
  $('trim').hidden = false;
  $('check').disabled = true;
  problem(null);
  $('trimText').textContent = '';
  idle();
  if (!known) busy('Getting ready…');
  $('speed').value = '0.25';
  video.playbackRate = 1;
  video.src = url;
  video.load();
  scrollTo(0, 0);
  loadTracker().catch(() => {}); // get a head start; a failure shows up when checking
}

video.addEventListener('loadedmetadata', async () => {
  const mine = url;
  const length = known ? known.clip.length : video.videoWidth ? await clipLength(video) : 0;
  if (mine !== url) return;
  if (!length || length > 1e6) { idle(); return problem('format'); }
  clip = { from: 0, to: length, length };
  if (planned) clip.from = Math.max(0, length - planned);
  seek.min = 0; seek.max = length; seek.value = 0;
  $('check').disabled = false;
  video.currentTime = Math.min(clip.from + 0.05, length / 2); // iPhones show a blank video until it has moved
  trimText();
  layout();
  if (known) {
    clip = known.clip; swing = known.found; entry = known.id;
    $('club').value = all().find((e) => e.id === entry)?.club ?? known.club; // the one it was hit with, not the one chosen since
    refresh(swing.moments);
    replay();
  } else if (length <= MAX_CLIP) check(); // the swing is found by itself
  else idle(); // too long, so they mark the part to check
});
video.addEventListener('error', () => { if (video.getAttribute('src')) { idle(); problem('format'); $('check').disabled = true; } });

function say(box, code) {
  box.hidden = !code;
  if (code) box.textContent = PROBLEMS[code] ?? PROBLEMS.other;
}
const problem = (code) => { say($('problem'), code); $('reportProblem').hidden = !code; };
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

// mode: 'one' records a single swing and shows it. 'session' keeps recording and checking swings until
// it's ended, and 'more' carries on with the last session.
async function goLive(mode = 'one') {
  if (live) return;
  const allowed = askLevel();
  wakeVoice();
  try { sound ??= new AudioContext(); sound.resume(); } catch { sound = null; }
  clear();
  if (mode === 'session') session = newSession($('club').value);
  const going = mode === 'one' ? null : session;
  if (going) going.club = $('club').value;
  $('clubLive').append($('clubBox'));
  stopFigure();
  $('record').hidden = false;
  document.body.classList.add('recording');
  $('liveCancel').textContent = going ? 'End session' : 'Cancel';
  $('liveStop').textContent = going ? 'Check now' : 'Stop and check';
  lastSwing(null);
  voiceButton();
  $('liveCancel').focus();
  let clipped = null, trouble = null;
  const level = watchLevel();
  do {
    const mine = live = { cancel: new AbortController(), stop: new AbortController(), again: false };
    $('cameraBox').classList.toggle('mirror', facing === 'user');
    let camera = null;
    trouble = null;
    try {
      liveStatus(allowed ? 'asking' : 'loading');
      // One question at a time: this one, then the camera.
      if (allowed) await Promise.race([allowed, new Promise((r) => mine.cancel.signal.addEventListener('abort', r))]);
      mine.cancel.signal.throwIfAborted();
      liveStatus('loading');
      camera = await openCamera(facing);
      do {
        mine.stop = new AbortController();
        clipped = await recordSwing({
          stream: camera.stream, video: $('camera'), canvas: $('cameraDraw'), onStatus: liveStatus,
          cancel: mine.cancel.signal, stop: mine.stop.signal, lean: level.lean,
        });
        if (going) { const last = clipped; clipped = null; await sessionSwing(going, last, mine.cancel.signal); }
      } while (going);
    } catch (e) {
      if (!mine.cancel.signal.aborted) { trouble = typeof e.code === 'string' ? e.code : 'other'; if (trouble === 'other') failed(e); }
    } finally {
      camera?.close();
      $('camera').srcObject = null;
    }
    if (!mine.again) break;
  } while (!clipped);
  level.stop();
  live = null;
  $('record').hidden = true;
  document.body.classList.remove('recording');
  if (clipped) return open(clipped.blob, 'live', clipped.last);
  if (going) { going.trouble = trouble; go('practice'); $('startPractice').focus(); } else { go('pick'); startProblem(trouble); $('live').focus(); }
}

// Checks one swing of a practice session while the golfer gets the next ball, then says how it went.
async function sessionSwing(going, { blob, last }, cancel) {
  liveStatus('checking');
  const club = going.club; // it can be changed for the next swing while this one is checked
  const replay = $('replay'), at = URL.createObjectURL(blob);
  try {
    replay.hidden = false; // browsers may not play a video that can't be seen
    await new Promise((resolve, reject) => {
      replay.onloadedmetadata = resolve;
      replay.onerror = () => reject(Object.assign(new Error('video'), { code: 'format' }));
      replay.src = at; replay.load();
    });
    const length = await clipLength(replay), clip = { from: Math.max(0, length - last), to: length, length, fps: going.fps };
    if (clip.to - clip.from > MAX_CLIP) clip.from = clip.to - MAX_CLIP;
    const found = await readRecording(replay, clip, () => {}, cancel);
    cancel.throwIfAborted();
    going.fps = found.fps; // the same camera, so this doesn't have to be worked out again
    const measured = measure(found.frames, found.moments, club, 1), aim = goal()?.metric;
    const id = `live|${Date.now()}`;
    store(id, measured, found);
    const told = toldOf(id, measured, true);
    lastSwing(addSwing(going, { id, club, blob, clip, found, summary: summed(told, aim),
      advice: told.focus ? `${told.focus.title}.` : 'Nothing big stands out.',
      headline: told.list.find((m) => m.id === aim && m.value !== '–') ?? told.list.find((m) => m.id === 'tempo') }));
    speak(spoken(told, aim));
  } catch (e) {
    cancel.throwIfAborted();
    if (!e.code) failed(e);
    liveStatus('missed');
    speak('Couldn’t read that one.');
    await new Promise((r) => setTimeout(r, 1500));
  } finally {
    replay.onloadedmetadata = replay.onerror = null;
    replay.hidden = true;
    replay.removeAttribute('src'); replay.load();
    URL.revokeObjectURL(at);
  }
}

// The last swing of a session, along the bottom of the camera picture.
function lastSwing(s) {
  $('liveLast').hidden = !s;
  if (!s) return;
  const draw = () => $('liveLast').replaceChildren(
    el('p', { className: 'live-name', textContent: `Swing ${s.number}, ${s.headline.name.toLowerCase()}` }),
    el('p', { className: `live-value ${s.headline.grade}`, textContent: s.headline.value }),
    el('p', { textContent: s.advice }),
    isPractice(s.club) || !all().some((e) => e.id === s.id) ? '' : choice(`How did shot ${s.number} go?`, SHOTS, shotOf(s.id), (v) => { setShot(s.id, shotOf(s.id) === v ? undefined : v); draw(); }));
  draw();
}

function voiceButton() {
  $('liveVoice').hidden = !canSpeak;
  $('liveVoice').setAttribute('aria-pressed', String(voiceOn()));
  icon($('liveVoice'), voiceOn() ? 'voice' : 'quiet');
}
$('liveVoice').addEventListener('click', () => { setVoice(!voiceOn()); voiceButton(); if (voiceOn()) speak('Voice on.'); });

// Opens a swing from a session that has been checked already.
function watch(s) { open(s.blob, 'session', 0, s); }

function liveStatus(status) {
  const [title, help] = LIVE[status];
  $('liveTitle').textContent = title; $('liveHelp').textContent = help;
  const ready = status.startsWith('ready'), was = $('liveStatus').className === 'ready';
  $('liveStatus').className = ready || status === 'swing' ? 'ready' : '';
  $('liveStop').disabled = ['asking', 'loading', 'checking', 'missed', 'swing'].includes(status);
  $('liveFlip').disabled = status === 'checking';
  if (ready && !was) beep(880);
  if (status === 'swing') beep(660, 990);
}
$('live').addEventListener('click', () => goLive());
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
  const long = clip.to - clip.from > MAX_CLIP + 0.01;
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
  $('tabs').inert = true;
}
function idle() { $('busy').hidden = true; $('side').inert = $('player').inert = $('tabs').inert = false; }

$('check').addEventListener('click', check);
$('cancel').addEventListener('click', () => { if (job) job.abort(); else { clear(); go('pick'); } });

async function check() {
  if (job) return;
  const mine = job = new AbortController();
  const fromCamera = source === 'live';
  problem(null);
  video.pause();
  busy('Getting ready…');
  const slow = setTimeout(() => { if ($('busyText').textContent === 'Getting ready…') $('busyText').textContent = 'Setting up. The first time can take a minute.'; }, 4000);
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
    const found = await (fromCamera ? readRecording : trackSwing)(video, clip, report, mine.signal);
    mine.signal.throwIfAborted();
    // The same part of the same file is the same swing, so checking it again doesn't add it twice.
    entry = source === 'example' || source === 'golfer' ? null : source === 'live' ? `live|${Date.now()}`
      : sameSwing(`${file.name}|${file.size}|${file.lastModified}|`, found.frames[found.moments.impact].t);
    let measured = measure(found.frames, found.moments, $('club').value, found.slowdown);
    if (!fromCamera && !isPractice($('club').value) && canFollow(found, measured.view)) {
      const track = (share, canvas, frame) => { report('club', share, canvas, frame); $('busyText').textContent = 'Following the club…'; };
      found.club = await followClub(video, found, measured, track, mine.signal).catch((e) => { mine.signal.throwIfAborted(); failed(e); }); // the rest still counts
      measured = measure(found.frames, found.moments, $('club').value, found.slowdown, found.club);
    }
    swing = found; result = measured;
    showResults();
    replay();
    if (fromCamera) speak(spoken(toldOf(entry, result, true), goal()?.metric));
  } catch (e) {
    if (mine.signal.aborted) return;
    if (!e.code) failed(e);
    if (fromCamera) trimText();
    problem(typeof e.code === 'string' ? e.code : 'other');
  } finally {
    clearTimeout(slow);
    if (job === mine) { job = null; idle(); }
  }
}

// What to say about a swing, with the one thing to work on taken from the last few like it when there are enough.
function toldOf(id, result, recorded) {
  const told = describe(result, recorded), swings = id ? all() : [], group = advise(swings.find((e) => e.id === id), swings);
  return { ...told, single: told.focus, group, focus: group ? group.focus : told.focus };
}

// The id of the swing with its impact at this time in this file: the one it was saved under before, or a new one.
function sameSwing(name, t) {
  return all().find((e) => e.id.startsWith(name) && Math.abs(e.id.slice(name.length) - t) < 1)?.id ?? name + t.toFixed(0);
}

function replay() {
  jump(0);
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) video.play().catch(() => {});
}

// Adds a swing and its lines to the progress history. Returns whether it was kept.
function store(id, result, { calm, moments }) {
  const view = result.view === 'front' || result.view === 'side';
  return keep(id, result, view && pack(linesOf(calm, moments, result)));
}

/* ---------- playing the video ---------- */

$('play').addEventListener('click', playPause);
$('stage').addEventListener('click', () => { if (!job && $('busy').hidden && url) playPause(); });
function playPause() {
  if (!video.paused) return video.pause();
  const [from, to] = bounds();
  if (video.currentTime >= to - 0.03 || video.currentTime < from) video.currentTime = from;
  video.play().catch(() => {});
}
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
  const box = { left: video.offsetLeft, top: video.offsetTop, width: video.offsetWidth, height: video.offsetHeight }; // where it is before a leaning one is turned
  draw.style.left = `${box.left}px`; draw.style.top = `${box.top}px`;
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
  if ($('level').hidden) drawLines(ctx, draw.width, h, t);
  else { grid(ctx, draw.width, h); skeleton(ctx, swing.calm[indexAt(swing.calm, t)].p, h, result.leadIsLeft); }
  const at = indexAt(swing.frames, t);
  for (const b of $('moments').children) b.setAttribute('aria-pressed', String(Math.abs(swing.moments[b.dataset.moment] - at) <= 1));
}

// Everything that's drawn over the picture (or instead of it) at time t, on any canvas.
function drawLines(ctx, w, h, t) {
  ctx.save();
  if (bare) { ctx.fillStyle = '#000'; ctx.fillRect(0, 0, w, h); closeUp(ctx, w, h); }
  const { calm: frames, moments } = swing;
  if (t >= frames[0].t - 0.1 && t <= frames.at(-1).t + 0.1) {
    const i = indexAt(frames, t), j = Math.min(frames.length - 1, Math.max(0, i + (t > frames[i].t ? 1 : -1)));
    const gap = frames[j].t - frames[i].t;
    const p = i === j || !gap ? frames[i].p : blend(frames[i].p, frames[j].p, Math.min(1, Math.max(0, (t - frames[i].t) / gap)));
    const r = place.size * 0.085;
    if (against) ghost(ctx, fitted(against.frames, swing, result, place, t), r, h);
    if (result.path) handTrail(ctx, result.path.trail, i, h);
    skeleton(ctx, p, h, result.leadIsLeft);
    if (clubSeen()) {
      if (!against && result.plane?.ball && i > moments.top && i < moments.impact) ballLine(ctx, swing.club, result.plane.ball, t, h);
      clubLine(ctx, swing.club, t, h);
    }
    if (against || (bare && result.view !== 'front')) head(ctx, p, r, h);
    if (against) { /* the setup marks would be too much on top of a second body */ }
    else if (result.view === 'front') headRings(ctx, frames[moments.setup].p, p, result.shoulders, h);
    else if (result.view === 'side') setupLines(ctx, frames[moments.setup].p, h);
  }
  ctx.restore();
}

/* ---------- lines only, and comparing with a pro or a past swing ---------- */

// With no picture to line up with, the body can fill the space. The view stays put for the whole swing.
function closeUp(ctx, w, h) {
  const { left, right, top, bottom } = place.box;
  const zoom = Math.min(2.5, w / ((right - left) * h), 1 / (bottom - top));
  ctx.translate(w / 2, h / 2);
  ctx.scale(zoom, zoom);
  ctx.translate(-(left + right) / 2 * h, -(top + bottom) / 2 * h);
}

function layers() {
  const other = (p) => p.club !== result.club; // swings with the same club are listed first
  const pros = rivals(result.view).filter((p) => p.id !== shown && p.id !== golfer?.id).sort((a, b) => other(a) - other(b));
  const own = all().filter((e) => e.view === result.view && e.lines && e.id !== entry).reverse();
  const old = own.find((e) => e.id === rival);
  against = pros.find((p) => p.id === rival) ?? (old ? { label: swingLabel(old), values: old.values, frames: unpack(old.lines), own: true } : null);
  let stands = null;
  if (against) {
    const mine = linesOf(swing.calm, swing.moments, result);
    against = { ...against, frames: sized(against.frames, mine) };
    stands = !['example', 'golfer'].includes(source) && biggest(mine, against.frames, result.view, against.own ? { own: `your swing from ${against.label}` } : { name: against.named ? against.name : 'the pro' });
  }
  $('differ').hidden = !against || ['example', 'golfer'].includes(source);
  $('differText').textContent = stands ? stands.text : 'No big difference shows up before impact.';
  $('differShow').hidden = !stands;
  $('differShow').onclick = () => { video.pause(); video.currentTime = timeOf(stands.at, swing); };
  const group = (label, options) => { const g = el('optgroup', {}, ...options); g.label = label; return g; };
  $('layers').hidden = false;
  $('bare').setAttribute('aria-pressed', String(bare));
  $('stage').classList.toggle('bare', bare);
  $('pro').hidden = !pros.length && !own.length;
  $('pro').replaceChildren(new Option(against ? 'Stop comparing' : 'Compare', ''), ...[
    pros.length && group('Golfers', pros.map((p) => new Option(p.label, p.id))),
    own.length && group('Your swings', own.map((e) => new Option(swingLabel(e), e.id)))].filter(Boolean));
  $('pro').value = against ? rival : '';
  $('proNote').hidden = !against;
  $('proNote').textContent = against?.own
    ? `Purple is your swing from ${against.label}, laid over this one at the same size and timed to match. It’s fairest if you filmed both from the same spot.`
    : `Purple is ${against?.named ? against.name : 'the pro'}, matched to your size and laid over your swing. It’s a guide, not a target: bodies, clubs and camera angles differ.`;
}
/* ---------- a video that was filmed leaning ---------- */

// Turns the picture to match the swing's readings. They're kept as they were read, so turning it back is exact.
function lean() { video.style.transform = swing?.lean ? `rotate(${swing.lean}deg)` : ''; }
function leanText() { $('leanText').textContent = `${Math.abs(+$('lean').value)}°`; }
function straighten() {
  $('fix').hidden = true; $('level').hidden = false;
  $('lean').value = swing.lean ?? 0; leanText();
  if (bare) { bare = false; layers(); }
  video.pause(); paint(video.currentTime);
  $('viewer').scrollIntoView({ behavior: 'smooth', block: 'start' });
}
$('lean').addEventListener('input', () => {
  const aspect = video.videoWidth / video.videoHeight;
  swing.read ??= { frames: swing.frames, calm: swing.calm, club: swing.club };
  swing.lean = +$('lean').value;
  swing.frames = turned(swing.read.frames, swing.lean, aspect); swing.calm = turned(swing.read.calm, swing.lean, aspect); swing.club = swing.read.club && turned(swing.read.club, swing.lean, aspect);
  leanText(); lean(); paint(video.currentTime);
});
$('leanDone').addEventListener('click', () => { $('level').hidden = true; refresh(swing.moments); });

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

const clubSeen = () => swing.club && result.plane && result.plane.grade !== 'unsure'; // a club that was only seen here and there isn't drawn
const rate = (k) => Math.min(8, Math.max(0.1, k * result.slowdown)); // playback speed for a share of real speed
const speed = () => +$('speed').value;
const setSpeed = () => { if (result) video.playbackRate = rate(speed()); };
$('speed').addEventListener('change', setSpeed);

function showResults() {
  place = standing(swing.calm, swing.moments.setup);
  const fromCamera = source === 'live' || source === 'session';
  const kept = entry && store(entry, result, swing);
  const ready = golfer && (result.view === 'front' || result.view === 'side') && addGolfer({ ...golfer, view: result.view, lines: pack(linesOf(swing.calm, swing.moments, result)),
    values: Object.fromEntries(VIEWS[result.view].metrics.filter((k) => !['angle', 'unsure'].includes(result[k]?.grade)).map((k) => [k, result[k]?.value])) });
  lean(); layers();
  const here = kept && all().find((e) => e.id === entry), checking = here && drill(), card = checking && drillCard(all(), showResults, () => { const back = START[workTab()]; clear(); go(back); });
  const { list, focus, single, group } = toldOf(kept && entry, result, fromCamera);
  const opened = new Set([...$('results').querySelectorAll('details[open]')].map((d) => d.dataset.id));
  $('trim').hidden = true;
  $('moments').hidden = $('results').hidden = false;
  [seek.min, seek.max] = bounds();

  $('moments').replaceChildren(...MOMENTS.map((m) => {
    const b = el('button', { textContent: NAMES[m], onclick: () => jump(swing.moments[m]) });
    b.dataset.moment = m;
    return b;
  }));

  setSpeed();

  const fold = (id, className, summary, ...kids) => {
    const d = el('details', { className, open: opened.has(id) }, summary, ...kids);
    d.dataset.id = id;
    return d;
  };

  const guide = source === 'example' && el('div', { className: 'card' },
    el('h3', { textContent: 'This is an example' }),
    el('p', { textContent: `An LPGA Tour pro, checked the same way as your own swing. ${result.view === 'side' ? 'The dashed lines are the body’s tilt and hip position at setup. Staying close to them means keeping your posture. The green line is where the hands go back, and the pink line is where they come down.' : 'The dashed ring is where the head started, and the solid ring is where it is now.'} Tap any number to read more.` }),
    el('button', { className: 'main', textContent: 'Check your own swing', onclick: () => { clear(); go('pick'); } }));

  const measured = list.some((m) => !['angle', 'unsure', 'club'].includes(m.grade));
  const who = golfer && el('div', { className: 'card finding' },
    el('p', { className: 'eyebrow', textContent: golfer.name }),
    el('h2', { textContent: ready ? 'Ready to compare' : 'This one can’t be used' }),
    el('p', { textContent: ready ? `Play it through first. If the lines follow the body well, it’s good to go: open one of your ${VIEWS[result.view].name.toLowerCase()} swings and tap Compare. If they don’t, remove it and try a clearer video.`
      : result.view === 'front' || result.view === 'side' ? 'There’s no room left to save it on this device. Remove a golfer you don’t need, then try again.'
      : 'It needs to be filmed straight from the front or the side. Try another video.' }),
    el('button', { textContent: 'Back to golfers', onclick: () => { clear(); go('golfers'); } }));
  const top = el('div', { className: `card finding ${focus ? '' : 'fine'}` },
    el('p', { className: 'eyebrow', textContent: focus ? 'Work on this first' : source === 'example' ? 'What it found' : 'Your swing' }),
    el('h2', { textContent: focus ? focus.title : result.view !== 'front' && result.view !== 'side' ? 'Film from the front or side for a full check' : measured ? 'Nothing big stands out' : 'Not enough to go on' }),
    el('p', { textContent: focus ? focus.fix : result.view !== 'front' && result.view !== 'side' ? 'From the front, the golfer’s chest faces the camera. From the side, the camera is behind the hands, looking toward the target.' : group ? (single ? `${single.name} was off in this one, but not in most of ${group.name}, so there’s nothing to change yet.` : `Looking at ${group.name} together, no number needs fixing first.`) : measured ? 'No single number needs fixing first. Check a few more swings to see if that holds up.' : 'Try another video with the whole swing in view.' }),
    focus && kept && el('p', { className: 'small', textContent: group ? group.why : isPractice($('club').value) ? 'From this swing only. After 3 without a club, it goes by your last few together.' : $('club').value ? 'From this swing only. After 3 with the same club, it goes by your last few together.' : 'From this swing only. Choose a club, and after 3 swings it goes by your last few together.' }),
    focus && kept && here.values[focus.id] !== undefined && checking?.metric !== focus.id ? el('button', { className: 'main', textContent: 'Check if the drill helps', onclick: () => { startDrill(focus.id, here, all()); showResults(); $('results').querySelector('.drill')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); } }) : null,
    focus && entry && goal()?.metric !== focus.id ? el('button', { textContent: 'Make this my goal', onclick: () => { setGoal(focus.id); showResults(); } }) : null);
  const aim = entry && list.find((m) => m.id === goal()?.metric && m.value !== '–');
  const aimed = aim && el('p', { className: 'notice', textContent: `Your goal, ${aim.name.toLowerCase()}: ${aim.value}. ${aim.verdict}.` });

  const where = { top: swing.moments.top, setup: swing.moments.setup, head: result.head.at, sway: result.sway.at, arm: result.arm.at, path: result.path?.at, plane: result.plane?.at, balance: result.balance.at, impact: swing.moments.impact };
  const average = (m) => { // how this compares with the golfer's own recent swings
    const past = entry && m.value !== '–' && usual(entry, result, m.id);
    return past ? el('p', { textContent: `Your average over the last ${past.count} is ${METRICS[m.id].format(past.value)}.` }) : null;
  };
  const rows = el('div', { className: 'metrics' }, ...list.map((m) => fold(m.id, 'metric',
    el('summary', {},
      el('h3', { textContent: m.name }),
      el('span', { className: `verdict ${m.grade === 'club' ? 'club-needed' : m.grade}`, textContent: m.verdict }),
      el('span', { className: 'value', textContent: m.shown ?? m.value }),
      m.scale ? scaleBar(m.scale) : null),
    el('div', { className: 'more' },
      el('p', { textContent: m.text }),
      m.edge ? el('p', { className: 'small', textContent: 'It’s right at the edge of the good range, so it could be on either side of it.' }) : null,
      m.note ? el('p', { className: 'small', textContent: m.note }) : null,
      average(m),
      against && m.value !== '–' && m.id in against.values ? el('p', { textContent: `${against.label}: ${METRICS[m.id].format(against.values[m.id])}.` }) : null,
      m.id === 'bend' ? el('p', { className: 'small', textContent: 'If trees, walls or the horizon lean in your video, this is off by the same amount. Use “Straighten the video” below.' }) : null,
      m.value === '–' ? null : el('button', { textContent: 'Show in video', onclick: () => { jump(where[m.moment]); $('viewer').scrollIntoView({ behavior: 'smooth', block: 'nearest' }); } })))));

  const key = el('p', { className: 'small key' }, el('span', { className: 'good-key', textContent: 'Good range' }), el('span', { className: 'lead-key', textContent: 'Lead arm and leg' }), el('span', { className: 'trail-key', textContent: 'Trail arm and leg' }),
    ...(result.path ? [el('span', { className: 'back-key', textContent: 'Hands going back' }), el('span', { className: 'down-key', textContent: 'Hands coming down' })] : []), ...(clubSeen() ? [el('span', { className: 'club-key', textContent: 'Club' })] : []));

  const { tempo, slowdown } = result;
  const about = fold('about', 'card extra', el('summary', { textContent: 'How accurate is this?' }),
    el('p', { textContent: 'Body points are estimated from the picture, so treat the numbers as a guide and compare several swings. Tempo is most exact in slow motion. The ranges show how much a number can change when the same swing is read again. They don’t cover a camera in the wrong place, so film from the same spot each time. What counts as good comes from common coaching advice and the built-in golfers, not from a study of your swing. The ball isn’t tracked, and the club only in slow motion from the side.' }),
    tempo.grade === 'unsure' ? null : el('p', { textContent: `Backswing ${tempo.backswing.toFixed(2)}s, downswing ${tempo.downswing.toFixed(2)}s${slowdown > 1 ? `, assuming the video is slowed down ${slowdown} times` : ''}. Read as a ${result.leadIsLeft ? 'right' : 'left'}-handed swing.` }));

  const again = source === 'live' && el('button', { className: 'main', textContent: 'Record another', onclick: () => goLive() });
  const actions = el('div', { className: 'card list' },
    action('share', 'Save or share with lines', makeVideo),
    fromCamera ? action('save', 'Save the plain video', () => giveFile(swingFile(file))) : null,
    source === 'upload' || golfer ? action('cut', 'Check another swing in this video', pickPart) : null,
    action('level', 'Straighten the video', straighten),
    action('adjust', 'Fix a moment in the wrong place', () => { if (!$('level').hidden) $('leanDone').click(); $('fix').hidden = false; video.pause(); $('viewer').scrollIntoView({ behavior: 'smooth', block: 'start' }); }),
    action('report', 'Report a problem', report));
  const videoNote = el('div', { id: 'videoNote' });
  const shot = kept && !isPractice(here.club) && el('div', { className: 'shot' }, el('h3', { textContent: 'How did the shot go?' }),
    choice('How did the shot go?', SHOTS, shotOf(entry), (v) => { setShot(entry, shotOf(entry) === v ? undefined : v); showResults(); }));

  const together = here && bothCard(here, all());

  // How many pixels tall the golfer is, from ankles to shoulders, in the picture the tracker gets.
  const pixels = place.size * video.videoHeight * Math.min(1, LONG_SIDE / Math.max(video.videoWidth, video.videoHeight));
  $('results').replaceChildren(...[
    pixels < SMALL && el('p', { className: 'notice', textContent: `${golfer ? 'The golfer looks' : 'You look'} small in this video, so the numbers and lines are rough. Film closer, with the whole body just fitting in the picture.` }),
    !golfer && result.tempo.grade !== 'unsure' && result.view !== 'front' && result.view !== 'side' && el('p', { className: 'notice', textContent: result.view === 'behind' ? 'This looks filmed from behind the golfer’s back, so tempo is the only thing that can be measured.' : 'This looks filmed from halfway between the front and the side, so tempo is the only thing that can be measured.' }),
    result.leaning ? el('div', { className: 'notice' }, el('p', { textContent: `This video may be leaning by about ${Math.abs(result.leaning)}°, which throws off the numbers.` }), el('button', { textContent: 'Straighten it', onclick: straighten })) : null,
    ...(card && here.at > checking.since ? [card, who || top] : [who || top, card]), aimed, shot, rows, key, together, again, videoNote, actions, guide, about, kept && el('p', { className: 'small', textContent: 'Saved to your progress.' })].filter(Boolean));
  videoReady();
}

// Goes back to marking a part of the video. The swing that was checked stays in the progress history.
function pickPart() {
  video.pause();
  swing = result = null;
  lean();
  $('results').hidden = $('moments').hidden = $('layers').hidden = $('proNote').hidden = $('differ').hidden = $('fix').hidden = $('level').hidden = true;
  $('trim').hidden = false;
  $('stage').classList.remove('bare');
  video.playbackRate = 1;
  seek.min = 0; seek.max = clip.length;
  trimText();
  paint(video.currentTime);
  scrollTo(0, 0);
}

$('fixMoments').append(...MOMENTS.map((m) => el('button', { textContent: `This is ${NAMES[m].toLowerCase()}`, onclick: () => correct(m) })));
$('fixDone').addEventListener('click', () => { $('fix').hidden = true; });

// Draws whatever is showing (lines, black background, comparison) into a new video at the chosen speed.
async function makeVideo() {
  if (job) return;
  const mine = job = new AbortController();
  video.pause();
  made = null; videoReady();
  busy('Making your video…');
  const scan = $('scan'), ctx = scan.getContext('2d'), [from, to] = bounds();
  let trouble = null;
  try {
    const blob = await videoWithLines({
      video, lean: swing.lean, from, to, rate: rate(speed()), paint: drawLines, signal: mine.signal,
      report(share, canvas) {
        $('bar').value = share;
        if (scan.width !== canvas.width) { scan.width = canvas.width; scan.height = canvas.height; }
        ctx.drawImage(canvas, 0, 0);
      },
    });
    mine.signal.throwIfAborted();
    made = swingFile(blob, 'swing-lines');
  } catch (e) {
    if (mine.signal.aborted) return;
    if (!e.code) failed(e);
    trouble = PROBLEMS[e.code] ?? PROBLEMS.other;
  } finally {
    if (job === mine) { job = null; idle(); jump(swing.moments.setup); videoReady(trouble); }
  }
}
// Phones only open the share sheet from a tap, so the finished video waits for one.
function videoReady(trouble) {
  const note = $('videoNote');
  if (!note) return;
  note.replaceChildren(...(made ? [el('div', { className: 'notice made' }, el('b', { textContent: 'Your video is ready' }), el('button', { className: 'main', textContent: 'Save or share', onclick: () => giveFile(made) }))]
    : trouble ? [el('p', { className: 'notice', textContent: trouble })] : []));
}

function correct(m) {
  const moments = { ...swing.moments, [m]: indexAt(swing.frames, video.currentTime), times: { ...swing.moments.times, [m]: undefined } };
  if (m === 'setup') moments.setupFound = true;
  try { refresh(moments); $('fixProblem').hidden = true; } catch (e) {
    $('fixProblem').textContent = PROBLEMS[e.code] ?? PROBLEMS.other; $('fixProblem').hidden = false;
  }
}

// Works the numbers out again without tracking the video again.
function refresh(moments) {
  result = measure(swing.frames, moments, $('club').value, swing.slowdown, swing.club);
  swing.moments = moments;
  showResults();
  paint(video.currentTime);
}

/* ---------- ready ---------- */

// These start switched off in the page, so a tap can't be lost while this code is still loading.
show('pick');
for (const b of [$('live'), $('example'), $('exampleSide'), ...$('tabs').children]) b.disabled = false;
// A video may already have been chosen by then too.
document.body.dataset.ready = 'yes'; // see boot.js
const early = $('file').files[0];
if (early) { $('file').value = ''; open(early); }

// Once the page has settled, get the tracker ready for the first swing.
const warm = new Promise((done) => {
  if (navigator.connection?.saveData) return done();
  setTimeout(() => warmUp().catch(() => {}).then(done), 800);
});
keepOffline(warm, (update) => {
  $('toast').hidden = false;
  $('update').onclick = update;
});
