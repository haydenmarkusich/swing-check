// The words shown for each measurement.
import { RANGES, CLUBS } from './swing.js';

const VERDICT = { good: 'Good', close: 'Close', work: 'Needs work', unsure: 'Not sure', angle: 'Not measured', club: 'Pick a club' };
const THIS = { driver: 'a driver', wood: 'a fairway wood or hybrid', iron: 'an iron', wedge: 'a wedge' };
const pct = (n) => `${Math.round(n)}%`;
const ANGLE = 'This can only be measured from the front.';

// recorded: true for a live recording, which has fewer frames of the swing than slow motion.
export function describe(r, recorded = false) {
  const { tempo, stance, head, sway, arm } = r;
  const list = [];
  // Where each number sits on its bar: the ends of the bar, then the good and close zones.
  const bar = (min, max, value, { good, close }) => ({ min, max, value, good, close });
  const upTo = (good, close) => ({ good: [0, good], close: [0, close] });

  const t = {
    scale: bar(1, 6.5, tempo.value, RANGES.tempo),
    id: 'tempo', moment: 'top', name: 'Tempo', grade: tempo.grade, value: `${tempo.value.toFixed(1)} to 1`,
    text: `Your backswing took ${tempo.value.toFixed(1)} times as long as your downswing. Good players are usually around 3 or 4 with any club, and ${RANGES.tempo.good[0]} to ${RANGES.tempo.good[1]} is fine.`,
    title: tempo.quick ? 'Slow down your backswing' : 'Make your backswing less slow',
    fix: tempo.quick
      ? 'Count “one, two, three” from the start to the top, then “four” as you hit. Start with half-speed swings.'
      : 'A very slow backswing or a long pause at the top makes it hard to keep a rhythm. Swing back in one smooth move and go straight into the downswing.',
    off: 1 + (tempo.quick ? RANGES.tempo.good[0] - tempo.value : tempo.value - RANGES.tempo.good[1]) / 0.5,
  };
  if (tempo.grade === 'unsure') { t.value = '–'; t.text = 'The video starts after your swing does, so the backswing can’t be timed. Leave a second of stillness before you start.'; }
  else if (tempo.frames < 12) t.note = Number.isFinite(tempo.high)
    ? `Rough reading: the downswing is only ${tempo.frames} frames long, so the real number could be anywhere from ${tempo.low.toFixed(1)} to ${tempo.high.toFixed(1)}. An uploaded slow-motion video is more exact.`
    : 'Rough reading: the downswing is too few frames to time well. An uploaded slow-motion video is more exact.';
  else if (recorded) t.note = 'Rough reading: live video has few frames of the downswing. An uploaded slow-motion video is more exact.';
  else if (!r.faceOn) t.note = 'Tempo is less exact from this angle.';
  list.push(t);

  const range = CLUBS[r.club]?.stance.good;
  const wide = range && stance.value > range[1];
  const st = {
    scale: r.club && bar(0.5, 2.1, stance.value, CLUBS[r.club].stance),
    id: 'stance', moment: 'setup', name: 'Stance width', grade: stance.grade, value: `${stance.value.toFixed(1)}×`,
    text: stance.grade === 'angle' ? ANGLE : stance.grade === 'unsure' ? 'Your feet weren’t clear enough to measure.'
      : `Your feet are ${stance.value.toFixed(1)} times as far apart as your shoulders. ${range
        ? `For ${THIS[r.club]}, about ${range[0].toFixed(1)} to ${range[1].toFixed(1)} is fine.`
        : 'The right width depends on the club, so choose it above.'}`,
    title: wide ? 'Stand a little narrower' : 'Stand a little wider',
    fix: wide
      ? `For ${THIS[r.club]}, bring your feet closer together. Too wide makes it hard to turn your hips and move onto your front foot.`
      : `For ${THIS[r.club]}, move your back foot a few inches away from the target. A wider base makes it easier to stay balanced.`,
    off: range ? 1 + (wide ? stance.value - range[1] : range[0] - stance.value) / 0.15 : 0,
  };
  if (stance.grade === 'unsure') st.value = '–';
  list.push(st);

  list.push({
    scale: bar(0, 60, head.value, upTo(head.limit, head.limit + RANGES.head.close - RANGES.head.good)),
    id: 'head', moment: 'head', name: 'Head movement', grade: head.grade, value: pct(head.value),
    text: head.grade === 'angle' ? ANGLE
      : `At most, your head moved ${pct(head.value)} of your shoulder width ${head.towardTarget ? 'toward' : 'away from'} the target, ${head.inBackswing ? 'in the backswing' : 'in the downswing'}. Under ${head.limit}% is ${head.limit > RANGES.head.good ? 'fine with a driver, where the head usually stays farther back' : 'steady'}.`,
    title: 'Keep your head steadier',
    fix: head.towardTarget
      ? 'Try to feel your head stay behind the ball until after you’ve hit it. Swing slowly and watch the spot where the ball was after it’s gone.'
      : 'Without a club, rest your forehead lightly against a wall and turn your shoulders back and through. Then copy that feeling with slow swings.',
    off: head.value / head.limit,
  });

  list.push({
    scale: bar(0, 60, sway.value, upTo(RANGES.sway.good, RANGES.sway.close)),
    id: 'sway', moment: 'sway', name: 'Sway', grade: sway.grade, value: pct(sway.value),
    text: sway.grade === 'angle' ? ANGLE
      : `Your hips slid ${pct(sway.value)} of your shoulder width away from the target in the backswing. Under ${RANGES.sway.good}% means you’re turning, not sliding.`,
    title: 'Turn your hips instead of sliding',
    fix: 'Stand with the outside of your trail hip almost touching a wall or your golf bag. Make a backswing without bumping into it.',
    off: sway.value / RANGES.sway.good,
  });

  const a = {
    scale: bar(90, 180, arm.value, { good: [RANGES.arm.good, 180], close: [RANGES.arm.close, 180] }),
    id: 'arm', moment: 'arm', name: 'Lead arm', grade: arm.grade, value: `${Math.round(arm.value)}°`,
    text: arm.grade === 'angle' ? ANGLE
      : `Your ${r.leadIsLeft ? 'left' : 'right'} arm is ${arm.grade === 'good' ? 'fairly straight' : arm.grade === 'close' ? 'a little bent' : 'quite bent'} when it’s level with the ground in the backswing. ${RANGES.arm.good}° or more is fine. At the very top it’s hidden from the camera, so check that yourself with the Top button.`,
    title: 'Keep your lead arm straighter',
    fix: 'Shorten your backswing and stop as soon as your lead arm starts to bend. A shorter swing with a firm arm is easier to repeat.',
    off: 1 + (RANGES.arm.good - arm.value) / 20,
  };
  if (arm.grade === 'unsure') { a.value = '–'; a.text = 'Your lead arm wasn’t clear enough in the backswing to measure.'; }
  if (arm.grade === 'angle') a.value = '–';
  list.push(a);
  for (const m of list) {
    m.verdict = VERDICT[m.grade];
    if (m.grade === 'angle') m.value = '–';
    if (m.value === '–') m.scale = null;
  }

  const rank = { work: 2, close: 1 };
  // A borderline tempo from a rough reading isn't solid enough to tell someone to work on it.
  const focus = list.filter((m) => rank[m.grade] && !(m.id === 'tempo' && m.note && m.grade === 'close')).sort((x, y) => rank[y.grade] - rank[x.grade] || y.off - x.off)[0] ?? null;
  return { list, focus };
}

export const PROBLEMS = {
  'no-person': 'I couldn’t see one person clearly through the whole clip. Try a brighter video with the whole body in view, or mark a tighter start and end.',
  'no-swing': 'I couldn’t find a full swing in this clip. It needs the whole swing, from standing over the ball to the finish, with the hands in view.',
  'no-hands': 'I couldn’t follow your hands well enough. Try a brighter video, filmed from the front, with your hands in view the whole time.',
  order: 'Those moments are out of order. They need to go setup, top, impact, finish.',
  format: 'This browser can’t play that video. On a computer, try Safari, or save the video as an MP4 first.',
  'camera-blocked': 'The camera is blocked. Allow camera access for this site in your browser’s settings, then try again.',
  'camera-busy': 'The camera stopped or is being used by another app. Close other camera apps and try again.',
  'no-camera': 'I couldn’t find a camera this browser can record from. You can still upload a video.',
  other: 'Something went wrong while reading the video. Try again, or try a shorter clip.',
};

// What the live screen says. The first part is large enough to read from the ball.
export const LIVE = {
  loading: ['Getting ready…', 'The first time takes longer.'],
  nobody: ['Step into view', 'Face the camera with your whole body showing.'],
  feet: ['Show your feet', 'Step back or tilt the camera down.'],
  head: ['Leave room above', 'Step back so your raised hands will fit.'],
  far: ['Come closer', 'You look small in the picture.'],
  side: ['Move to the middle', 'You’re too close to the edge.'],
  turn: ['Face the camera', 'Your chest should point at it, with the ball in between.'],
  ready: ['Ready to swing', 'It stops by itself. Any full swing counts, even a practice one.'],
  swing: ['Got it', 'Checking your swing.'],
};
