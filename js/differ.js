// The biggest difference between two kept swings up to impact, in a sentence. The second one should be laid over
// the first (sized in lines.js), so that the golfers' builds don't count. No browser code.
import { POINT } from './swing.js';
import { MARKS, spot, middle } from './lines.js';

const [SETUP, TOP, IMPACT] = MARKS;
const hands = (pose) => middle(pose, POINT.leftWrist), chest = (pose) => middle(pose, POINT.leftShoulder), hips = (pose) => middle(pose, POINT.leftHip);
const head = (pose) => middle(pose, POINT.leftEar), feet = (pose) => middle(pose, POINT.leftAnkle);
const degrees = (rise, run) => Math.atan2(rise, run) * 180 / Math.PI;
const tilt = (pose) => degrees(chest(pose).x - hips(pose).x, hips(pose).y - chest(pose).y);
const moved = (of, at) => (kept) => of(kept[at]).x - of(kept[SETUP]).x;
const knee = (pose, s) => {
  const [a, b, c] = [POINT.leftHip, POINT.leftKnee, POINT.leftAnkle].map((j) => spot(pose, j + s));
  const deg = Math.abs(degrees(a.y - b.y, a.x - b.x) - degrees(c.y - b.y, c.x - b.x));
  return deg > 180 ? 360 - deg : deg;
};
// The pose in the downswing where the hands have come a third of the way down.
function partway(kept) {
  const high = hands(kept[TOP]).y, level = high + (hands(kept[SETUP]).y - high) * 0.35;
  for (let i = TOP; i < IMPACT; i++) if (hands(kept[i]).y >= level) return i;
  return TOP + 10;
}
// The pose in the backswing where the hands were at that same height.
function goingBack(kept) {
  const level = hands(kept[partway(kept)]).y;
  for (let i = TOP; i > SETUP; i--) if (hands(kept[i]).y >= level) return i;
  return SETUP + 14;
}

// In kept swings x grows toward the target from the front and toward the ball from the side, y grows downward, and
// 1000 is a body's length. usual: how much good players differ from each other, so smaller gaps aren't worth saying.
// low and high: what to say when the first golfer's number is the lower or the higher one. # is the other golfer, #s is theirs,
// and ~ is where “much” goes.
const LOOKS = {
  front: [
    { id: 'feet', at: SETUP, usual: 140, of: (k) => Math.abs(spot(k[SETUP], POINT.leftAnkle).x - spot(k[SETUP], POINT.rightAnkle).x), low: 'your feet are ~closer together than #s', high: 'your feet are ~wider apart than #s' },
    { id: 'height', at: TOP, usual: 125, of: (k) => chest(k[TOP]).y - hands(k[TOP]).y, low: 'your hands are ~lower than #s', high: 'your hands are ~higher than #s' },
    { id: 'headBack', at: TOP, usual: 60, of: moved(head, TOP), low: 'your head has moved ~farther from the target than #s', high: 'your head has moved ~closer to the target than #s' },
    { id: 'hipsBack', at: TOP, usual: 30, of: moved(hips, TOP), low: 'your hips have moved ~farther from the target than #s', high: 'your hips have moved ~closer to the target than #s' },
    { id: 'hipsThrough', at: IMPACT, usual: 55, of: moved(hips, IMPACT), low: 'your hips have moved ~less toward the target than #s', high: 'your hips have moved ~farther toward the target than #s' },
    { id: 'headThrough', at: IMPACT, usual: 80, of: moved(head, IMPACT), low: 'your head is ~farther behind the ball than #s', high: 'your head is ~farther forward than #s' },
  ],
  side: [
    { id: 'tilt', at: SETUP, usual: 7, of: (k) => tilt(k[SETUP]), low: 'your upper body is ~more upright than #s', high: 'your upper body is ~more bent over than #s' },
    { id: 'knees', at: SETUP, usual: 10, of: (k) => (knee(k[SETUP], 0) + knee(k[SETUP], 1)) / 2, low: 'your knees are ~more bent than #s', high: 'your knees are ~straighter than #s' },
    { id: 'height', at: TOP, usual: 95, of: (k) => chest(k[TOP]).y - hands(k[TOP]).y, low: 'your hands are ~lower than #s', high: 'your hands are ~higher than #s' },
    { id: 'depth', at: TOP, usual: 70, of: (k) => hands(k[TOP]).x - chest(k[TOP]).x, low: 'your hands are ~farther behind you than #s', high: 'your hands are ~closer to the ball than #s' },
    { id: 'down', at: partway, usual: 60, of: (k) => hands(k[partway(k)]).x - hands(k[goingBack(k)]).x, low: 'your hands come down ~farther inside the line they went back on than #s', high: 'your hands come down ~farther outside the line they went back on than #s' },
    { id: 'risen', at: IMPACT, usual: 7, of: (k) => tilt(k[SETUP]) - tilt(k[IMPACT]), low: 'you’ve kept your tilt ~better than #', high: 'you’ve stood up ~more than #' },
    { id: 'hipsThrough', at: IMPACT, usual: 35, of: moved(hips, IMPACT), low: 'your hips have stayed ~farther back than #s', high: 'your hips have moved ~closer to the ball than #s' },
  ],
};
export const looks = (kept, view) => LOOKS[view].map(({ id, of }) => ({ id, value: of(kept) }));

const WHEN = { [SETUP]: 'At setup', [TOP]: 'At the top', [IMPACT]: 'At impact' };
// mine and theirs: kept swings. Returns { at, text }: the pose to look at, and what's different there. null if nothing stands out.
// name: who the other golfer is, or own: which of the golfer's own swings it is.
export function biggest(mine, theirs, view, { name, own }) {
  const gaps = LOOKS[view].map((l) => ({ ...l, gap: (l.of(mine) - l.of(theirs)) / l.usual })).filter((l) => Number.isFinite(l.gap));
  const top = gaps.sort((a, b) => Math.abs(b.gap) - Math.abs(a.gap))[0];
  if (!top || Math.abs(top.gap) < 1) return null;
  const at = typeof top.at === 'function' ? top.at(mine) : top.at;
  const text = (top.gap < 0 ? top.low : top.high).replace('~', Math.abs(top.gap) >= 2 ? 'much ' : '')
    .replace('#s', own ? `in ${own}` : `${name}’s`).replace('#', own ? `in ${own}` : name);
  return { at, text: `${WHEN[at] ?? 'Early in the downswing'}, ${text}.` };
}
