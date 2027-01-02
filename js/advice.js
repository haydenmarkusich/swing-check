// The words shown for each measurement.
import { RANGES, CLUBS } from './swing.js';

export const isPractice = (club) => Boolean(CLUBS[club]?.practice); // a swing without a club

// Every measurement: its name, how it's written, its good range, and how much it can wander
// from swing to swing without meaning anything (used when comparing swings over time). close is the range just outside good.
export const METRICS = {
  tempo: { name: 'Tempo', format: (v) => `${v.toFixed(1)} to 1`, good: (club) => (isPractice(club) ? null : RANGES.tempo.good), close: (club) => (isPractice(club) ? null : RANGES.tempo.close), noise: 0.4 },
  stance: { name: 'Stance width', format: (v) => `${v.toFixed(1)}×`, good: (club) => CLUBS[club]?.stance?.good ?? null, close: (club) => CLUBS[club]?.stance?.close ?? null, noise: 0.1 },
  head: { name: 'Head movement', format: (v) => `${Math.round(v)}%`, good: (club) => [0, RANGES.head.good + (CLUBS[club]?.headBack ?? 0)], close: (club) => [0, RANGES.head.close + (CLUBS[club]?.headBack ?? 0)], noise: 4 },
  sway: { name: 'Sway', format: (v) => `${Math.round(v)}%`, good: () => [0, RANGES.sway.good], close: () => [0, RANGES.sway.close], noise: 4 },
  arm: { name: 'Lead arm', format: (v) => `${Math.round(v)}°`, good: () => [RANGES.arm.good, 180], close: () => [RANGES.arm.close, 180], noise: 6 },
  bend: { name: 'Body tilt at setup', format: (v) => `${Math.round(v)}°`, good: () => RANGES.bend.good, close: () => RANGES.bend.close, noise: 3 },
  knees: { name: 'Knee bend at setup', format: (v) => `${Math.round(v)}°`, good: () => RANGES.knees.good, close: () => RANGES.knees.close, noise: 5 },
  posture: { name: 'Posture lost', format: (v) => `${Math.round(v)}°`, good: () => [0, RANGES.posture.good], close: () => [0, RANGES.posture.close], noise: 3 },
  hips: { name: 'Hips toward the ball', format: (v) => `${Math.round(v)}%`, good: () => [0, RANGES.hips.good], close: () => [0, RANGES.hips.close], noise: 5 },
  path: { name: 'Hand path', format: (v) => (Math.round(v) === 0 ? 'On line' : `${Math.abs(Math.round(v))}% ${v > 0 ? 'outside' : 'inside'}`), good: () => RANGES.path.good, close: () => RANGES.path.close, noise: 6 },
};
Object.assign(METRICS, {
  weight: { name: 'Weight shift', format: (v) => `${Math.round(v)}%`, good: () => RANGES.weight.good, close: () => RANGES.weight.close, noise: 6 },
  balance: { name: 'Finish balance', format: (v) => `${Math.round(v)}% moved`, good: () => [0, RANGES.balance.good], close: () => [0, RANGES.balance.close], noise: 6 },
  plane: { name: 'Club line', format: (v) => (Math.round(v) === 0 ? 'On line' : `${Math.abs(Math.round(v))}° ${v > 0 ? 'flat' : 'steep'}`), good: () => RANGES.plane.good, close: () => RANGES.plane.close, noise: 4 },
});

// How far a reading can be off either way: about how much it moves when the same swing is read again, or filmed with fewer
// pictures. Measured on 24 slow-motion swings. For slow motion, 60 pictures a second, and 30. Tempo's is a share of it, and a very slow
// start is hard to place, which makes the number read high.
const OFF_BY = {
  tempo: [0.05, 0.08, 0.15], stance: [0.03, 0.03, 0.03], head: [2, 2, 3], sway: [2, 2, 2], weight: [2, 2, 3], balance: [2, 3, 4], arm: [4, 5, 6],
  path: [6, 7, 10], plane: [2, 2, 2], bend: [1, 1, 1], knees: [1, 1, 2], posture: [1, 2, 3], hips: [1, 2, 4],
};
const amount = (key, value, k) => (key === 'tempo' ? OFF_BY.tempo[k] * value : OFF_BY[key][k]);
export const unsureBy = (key, value) => amount(key, value, 2); // for a saved swing that doesn't say: as if it was at normal speed
export function offBy(key, r) {
  const k = r.tempo.frames >= 30 ? 0 : r.tempo.frames >= 12 ? 1 : 2;
  return key === 'path' && r.path.rough === 'angle' ? OFF_BY.path[2] : Math.max(amount(key, r[key].value, k), key === 'plane' ? r.plane.spread : 0);
}
// The lowest and highest a measurement could really be.
export function sureOf(key, r) {
  const { value } = r[key], by = offBy(key, r);
  const signed = key === 'path' || key === 'plane' || key === 'weight';
  const under = key === 'tempo' && value > 4.5 ? Math.max(by, value * 0.15) : by;
  return [signed ? value - by : Math.max(0, value - under), key === 'arm' || key === 'knees' ? Math.min(180, value + by) : value + by];
}
// Those two as people read them, such as “33–43% outside”.
export function span(key, [low, high]) {
  const { format } = METRICS[key], whole = key !== 'tempo' && key !== 'stance', shown = (v) => (whole ? String(Math.abs(Math.round(v))) : v.toFixed(1));
  const a = format(low), b = format(high);
  if (a === b) return a;
  if (!whole) return `${shown(low)}–${b}`;
  if (key !== 'path' && key !== 'plane') return `${Math.round(low)}–${b}`.replace(/^-/, '−');
  const [lo, hi] = [Math.round(low), Math.round(high)];
  if (lo >= 0) return `${lo}–${b}`;
  return hi <= 0 ? `${-hi}–${a}` : key === 'path' ? `${-lo}% in to ${hi}% out` : `${a} to ${b}`;
}
export const clubName = (club) => CLUBS[club]?.short ?? CLUBS[club]?.name ?? 'No club';
// As part of a sentence, such as “ with your iron”. Nothing when no club was chosen.
export const withClub = (club) => (isPractice(club) ? ' without a club' : club ? ` with your ${clubName(club).toLowerCase()}` : '');
export const dayTime = (at) => new Date(at).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
export const swingLabel = (e) => `${dayTime(e.at)}${e.club ? `, ${clubName(e.club).toLowerCase()}` : ''}`;
export const VIEWS = {
  front: { name: 'Front view', metrics: ['tempo', 'stance', 'head', 'sway', 'weight', 'arm', 'balance'] },
  side: { name: 'Side view', metrics: ['tempo', 'path', 'plane', 'bend', 'knees', 'posture', 'hips', 'balance'] },
};

// How each shot can be marked.
export const SHOTS = { good: 'Good', left: 'Left', right: 'Right', mishit: 'Mishit' };

// What to do when a number is too low or too high: a title and a drill.
const DRILLS = {
  tempo: {
    low: ['Slow down your backswing', 'Count “one, two, three” from the start to the top, then “four” as you hit. Start with half-speed swings.'],
    high: ['Make your backswing less slow', 'A very slow backswing or a long pause at the top makes it hard to keep a rhythm. Swing back in one smooth move and go straight into the downswing.'],
  },
  stance: {
    low: ['Stand a little wider', 'Move your back foot a few inches away from the target. A wider base makes it easier to stay balanced.'],
    high: ['Stand a little narrower', 'Bring your feet closer together. Too wide makes it hard to turn your hips and move onto your front foot.'],
  },
  head: { high: ['Keep your head steadier', 'Without a club, rest your forehead lightly against a wall and turn your shoulders back and through. Then copy that feeling with slow swings.'] },
  sway: { high: ['Turn your hips instead of sliding', 'Stand with the outside of your trail hip almost touching a wall or your golf bag. Make a backswing without bumping into it.'] },
  weight: {
    low: ['Move onto your front foot', 'Make slow swings and finish with your chest facing the target and your back heel off the ground. You should be able to lift your back foot without falling.'],
    high: ['Turn through instead of sliding', 'Stand with your front hip a few inches from a wall. Swing through slowly, so your hip turns and only just touches it.'],
  },
  balance: { high: ['Hold your finish', 'Swing at three-quarter speed and stay in your finish while you count to three. If you have to step, slow down until you don’t.'] },
  plane: {
    low: ['Let the club drop behind you', 'Make slow downswings and stop when your lead arm is level with the ground. The end of the grip should point at the ball, not at your feet.'],
    high: ['Keep the club more in front of you', 'Make slow downswings and stop when your lead arm is level with the ground. The end of the grip should point at the ball, not past it.'],
  },
  arm: { low: ['Keep your lead arm straighter', 'Shorten your backswing and stop as soon as your lead arm starts to bend. A shorter swing with a firm arm is easier to repeat.'] },
  bend: {
    low: ['Tilt forward more at setup', 'Hold a club across the front of your hips and push your hips back until your arms hang freely. Tilt from the hips, not the waist.'],
    high: ['Stand a little taller at setup', 'Bring your chest up until your arms hang straight down from your shoulders and your weight is over the middle of your feet.'],
  },
  knees: {
    low: ['Bend your knees less', 'Too much knee bend feels like sitting down. Straighten up a little and get the tilt from your hips instead.'],
    high: ['Soften your knees', 'Stand tall, tilt from your hips, then unlock your knees until you feel your weight in the middle of your feet.'],
  },
  posture: { high: ['Stay tilted through the ball', 'Make slow swings with your backside touching a wall or chair. Keep it touching until after you’d hit the ball.'] },
  path: {
    low: ['Bring your hands down in front of you', 'Your hands drop a long way behind the line they went back on, which can leave the club stuck. Make slow swings and feel your hands and chest come down together.'],
    high: ['Let your hands drop first', 'Stop for a second at the top. Then start down by feeling your hands fall toward your back pocket while your chest still faces away from the target. Begin with slow half swings.'],
  },
  hips: { high: ['Keep your hips back', 'Put a chair just behind you so you touch it at setup. In the downswing, feel your front hip turn back into the chair.'] },
};
export const HEAD_FORWARD = [DRILLS.head.high[0], 'Try to feel your head stay behind the ball until after you’ve hit it. Swing slowly and watch the spot where the ball was after it’s gone.'];
export function drillFor(key, value, good) {
  const { low, high } = DRILLS[key];
  return (good && value > good[1] ? high : low) ?? low ?? high;
}

export const VERDICT = { good: 'Good', close: 'Close', work: 'Needs work', unsure: 'Not sure', angle: 'Not measured', club: 'Pick a club', practice: 'Not graded' };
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
    scale: tempo.grade === 'practice' ? null : bar(1, 6.5, tempo.value, RANGES.tempo),
    id: 'tempo', moment: 'top', name: 'Tempo', grade: tempo.grade, value: `${tempo.value.toFixed(1)} to 1`,
    text: `Your backswing took ${tempo.value.toFixed(1)} times as long as your downswing. ${tempo.grade === 'practice' ? 'It isn’t graded, because without a club’s weight the downswing is much faster, which makes the number high.' : `Good players are usually around 3 or 4 with any club, and ${RANGES.tempo.good[0]} to ${RANGES.tempo.good[1]} is fine.`}`,
    drill: DRILLS.tempo[tempo.quick ? 'low' : 'high'],
    off: 1 + (tempo.quick ? RANGES.tempo.good[0] - tempo.value : tempo.value - RANGES.tempo.good[1]) / 0.5,
  };
  if (tempo.grade === 'unsure') { t.value = '–'; t.text = tempo.odd ? 'The timing doesn’t add up, so there’s no tempo for this one. Either the video changes speed partway through the swing, or the swing was hard to follow. If your phone slowed down only part of it, edit the video so the whole swing is slow.'
    : 'The video starts after your swing does, so the backswing can’t be timed. Leave a second of stillness before you start.'; }
  else if (tempo.partly) t.note = 'This may be wrong. It’s what a video looks like when only part of the swing is slowed down. In your phone’s photo editor, slow down the whole swing, then check it again.';
  else if (tempo.frames < 12) t.note = Number.isFinite(tempo.high)
    ? `Rough reading: the downswing is only ${tempo.frames} pictures long. An uploaded slow-motion video is more exact.`
    : 'Rough reading: the downswing is too few frames to time well. An uploaded slow-motion video is more exact.';
  else if (recorded) t.note = 'Rough reading: live video has few frames of the downswing. An uploaded slow-motion video is more exact.';
  else if (r.view !== 'front' && r.view !== 'side') t.note = 'Tempo is less exact from this angle.';
  list.push(t);

  const range = CLUBS[r.club]?.stance?.good;
  const wide = range && stance.value > range[1];
  const st = {
    scale: range ? bar(0.5, 2.1, stance.value, CLUBS[r.club].stance) : null,
    id: 'stance', moment: 'setup', name: 'Stance width', grade: stance.grade, value: `${stance.value.toFixed(1)}×`,
    text: stance.grade === 'angle' ? ANGLE : stance.grade === 'unsure' ? 'Your feet weren’t clear enough to measure.'
      : `Your feet are ${stance.value.toFixed(1)} times as far apart as your shoulders. ${range
        ? `For ${THIS[r.club]}, about ${range[0].toFixed(1)} to ${range[1].toFixed(1)} is fine.`
        : stance.grade === 'practice' ? 'The right width depends on the club, so it isn’t graded without one.' : 'The right width depends on the club, so choose it above.'}`,
    drill: DRILLS.stance[wide ? 'high' : 'low'],
    off: range ? 1 + (wide ? stance.value - range[1] : range[0] - stance.value) / 0.15 : 0,
  };
  if (stance.grade === 'unsure') st.value = '–';
  list.push(st);

  list.push({
    scale: bar(0, 60, head.value, upTo(head.limit, head.limit + RANGES.head.close - RANGES.head.good)),
    id: 'head', moment: 'head', name: 'Head movement', grade: head.grade, value: pct(head.value),
    text: head.grade === 'angle' ? ANGLE
      : `At most, your head moved ${pct(head.value)} of your shoulder width ${head.towardTarget ? 'toward' : 'away from'} the target, ${head.inBackswing ? 'in the backswing' : 'in the downswing'}. Under ${head.limit}% is ${head.limit > RANGES.head.good ? 'fine with a driver, where the head usually stays farther back' : 'steady'}.`,
    drill: head.towardTarget
      ? HEAD_FORWARD
      : DRILLS.head.high,
    off: head.value / head.limit,
  });

  list.push({
    scale: bar(0, 60, sway.value, upTo(RANGES.sway.good, RANGES.sway.close)),
    id: 'sway', moment: 'sway', name: 'Sway', grade: sway.grade, value: pct(sway.value),
    text: sway.grade === 'angle' ? ANGLE
      : `Your hips slid ${pct(sway.value)} of your shoulder width away from the target in the backswing. Under ${RANGES.sway.good}% means you’re turning, not sliding.`,
    drill: DRILLS.sway.high,
    off: sway.value / RANGES.sway.good,
  });

  const { weight } = r, moved = Math.round(weight.value), behind = weight.value - weight.head, [least, most] = RANGES.weight.good;
  list.push({
    scale: bar(-10, 80, weight.value, RANGES.weight),
    id: 'weight', moment: 'impact', name: METRICS.weight.name, grade: weight.grade, value: METRICS.weight.format(weight.value),
    text: weight.grade === 'angle' ? ANGLE
      : `${moved < 1 ? 'Your hips hadn’t moved toward the target by impact.' : `By impact, your hips had moved ${moved}% of your shoulder width toward the target.`} ${least}% to ${most}% is usual.${
        behind >= 20 ? ' Your head stayed behind them, which is what good players do.'
          : weight.head < 15 ? ''
            : weight.value >= least ? ` Your head went along (${pct(weight.head)}), so your whole body slid forward. Good players’ hips move and their head stays back.`
              : ` Your head moved forward by itself (${pct(weight.head)}), so your upper body may be leaning over the ball.`}`,
    drill: DRILLS.weight[weight.value > most ? 'high' : 'low'],
    off: 1 + (weight.value > most ? weight.value - most : least - weight.value) / 12,
  });

  const a = {
    scale: bar(90, 180, arm.value, { good: [RANGES.arm.good, 180], close: [RANGES.arm.close, 180] }),
    id: 'arm', moment: 'arm', name: 'Lead arm', grade: arm.grade, value: `${Math.round(arm.value)}°`,
    text: arm.grade === 'angle' ? ANGLE
      : `Your ${r.leadIsLeft ? 'left' : 'right'} arm is ${arm.grade === 'good' ? 'fairly straight' : arm.grade === 'close' ? 'a little bent' : 'quite bent'} when it’s level with the ground in the backswing. ${RANGES.arm.good}° or more is fine. At the very top it’s hidden from the camera, so check that yourself with the Top button.`,
    drill: DRILLS.arm.low,
    off: 1 + (RANGES.arm.good - arm.value) / 20,
  };
  if (arm.grade === 'unsure') { a.value = '–'; a.text = 'Your lead arm wasn’t clear enough in the backswing to measure.'; }
  if (arm.grade === 'angle') a.value = '–';
  list.push(a);
  if (r.view === 'side') {
    list.length = 1; // only tempo is shared with the front view
    list.push(...describeSide(r, bar, upTo));
  }
  if (r.view === 'front' || r.view === 'side') {
    const { balance } = r, share = Math.round(balance.value), what = balance.foot ? 'back foot' : 'hips';
    list.push({
      scale: bar(0, 60, balance.value, upTo(RANGES.balance.good, RANGES.balance.close)),
      id: 'balance', moment: 'balance', name: METRICS.balance.name, grade: balance.grade, value: balance.grade === 'unsure' ? '–' : METRICS.balance.format(balance.value),
      text: balance.grade === 'unsure' ? 'The video ends too soon after your finish. Hold your finish and keep filming for 2 seconds.'
        : balance.grade === 'good' ? `You held your finish. In the second after it, your feet and hips moved ${share}% of your upper body length, and under ${RANGES.balance.good}% is steady.`
          : `Your ${what} moved ${share}% of your upper body length in the second after your finish${balance.when == null ? '' : `, starting about ${Math.max(0.1, balance.when).toFixed(1)}s in`}. Under ${RANGES.balance.good}% is steady.`,
      drill: DRILLS.balance.high,
      off: balance.value / RANGES.balance.good / 1.5, // a step at the end matters less than what led to it
    });
  }
  for (const m of list) {
    m.verdict = VERDICT[m.grade];
    [m.title, m.fix] = m.drill;
    if (m.grade === 'angle') m.value = '–';
    if (m.value === '–') { m.scale = null; continue; }
    if (m.grade === 'club' && !Number.isFinite(r[m.id].value)) continue;
    const ends = sureOf(m.id, r), good = METRICS[m.id].good(r.club);
    m.shown = span(m.id, ends);
    m.edge = Boolean(good) && ['good', 'close'].includes(m.grade) && ends.some((v) => inside(m.id, v, good) !== (m.grade === 'good'));
  }

  const rank = { work: 2, close: 1 };
  // A borderline tempo or hand path from a rough reading isn't solid enough to tell someone to work on it.
  const focus = list.filter((m) => rank[m.grade] && !(m.note && (m.grade === 'close' || (m.id === 'tempo' && tempo.partly)))).sort((x, y) => rank[y.grade] - rank[x.grade] || y.off - x.off)[0] ?? null;
  return { list, focus };
}

// Whether a number is in a range, judged the way it's shown.
export function inside(key, value, [low, high]) {
  const shown = key === 'tempo' || key === 'stance' ? Number(value.toFixed(1)) : Math.round(value);
  return shown >= low && shown <= high;
}

// The result in a sentence or two. goal: the measurement being practiced, if any.
export const spoken = (told, goal) => summed(told, goal, (value) => value.replace('.0 to', ' to').replace('%', ' percent').replace('°', ' degrees').replace('×', ' times your shoulders'));
export function summed({ list, focus }, goal, say = (value) => value) {
  const words = (m) => `${m.name} ${say(m.value)}`;
  const told = (id) => list.find((m) => m.id === id && m.value !== '–');
  const aim = told(goal), tempo = told('tempo');
  return [
    aim && `${words(aim)}, ${aim.verdict.toLowerCase()}`,
    tempo && tempo !== aim && words(tempo),
    focus ? focus !== aim && focus.title : !aim && 'Nothing big stands out',
  ].filter(Boolean).map((s) => `${s}.`).join(' ');
}

function describeSide({ path, plane, bend, knees, posture, hips }, bar, upTo) {
  const outside = (v, [lo, hi]) => (v < lo ? lo - v : Math.max(0, v - hi));
  const low = bend.value < RANGES.bend.good[0], straight = knees.value > RANGES.knees.good[1];
  const make = (id, moment, m, rest) => ({ id, moment, name: METRICS[id].name, grade: m.grade, value: METRICS[id].format(m.value), ...rest });
  const gap = Math.round(path.value), [inside, outside_] = RANGES.path.good, followed = plane && plane.grade !== 'unsure',
    clue = followed ? ' “Club line” below is about the club itself.' : ' This is a clue from your hands, not your club’s exact path. In a slow-motion video, the app follows the club too.';
  const route = make('path', 'path', path, {
    scale: bar(-55, 55, path.value, RANGES.path),
    text: path.grade === 'unsure' ? 'Your hands weren’t clear enough to follow up and down.'
      : (gap > outside_ ? `Early in the downswing, your hands were ${gap}% of your upper body length farther out toward the ball than on the way back. ${path.grade === 'work' ? 'That’s what coming over the top looks like.' : 'That leans toward coming over the top.'} Up to ${outside_}% is fine.`
        : gap < inside ? `Early in the downswing, your hands were ${-gap}% of your upper body length behind the line they went back on. Up to ${-inside}% is fine.`
          : gap < -2 ? 'Your hands came down a little inside the line they went back on, so you’re not coming over the top.'
            : 'Your hands came down close to the line they went back on, so you’re not coming over the top.') + clue,
    drill: DRILLS.path[gap < inside ? 'low' : 'high'],
    off: gap > outside_ ? gap / outside_ : 1 + (inside - gap) / 10,
  });
  if (path.grade === 'unsure') route.value = '–';
  else if (path.rough) route.note = path.rough === 'few' ? 'Rough reading: at normal speed there are only a few pictures of the downswing, so this can be off by about 10. Slow motion is more exact.'
    : 'Rough reading: the camera was a little off to the side. Put it straight behind your hands, looking at the target.';
  const tilt = plane && Math.round(plane.value), [steepest, flattest] = RANGES.plane.good;
  return [
    route,
    ...(plane ? [make('plane', 'plane', plane, {
      ...(followed ? {} : { value: '–' }),
      scale: bar(-32, 32, plane.value, RANGES.plane),
      text: !followed ? 'The club couldn’t be followed clearly on the way down. A plain background, good light and the slowest slow motion help.'
        : `Halfway down, your club pointed ${Math.abs(tilt) < 3 ? 'right at the ball, which is what you want.' : `${Math.abs(tilt)}° ${tilt > 0 ? 'flatter than a line to the ball, so it pointed past it.' : 'steeper than a line to the ball, so it pointed between the ball and your feet.'}`} Within ${flattest}° is fine. The camera’s position changes this, so film from straight behind your hands.`,
      drill: DRILLS.plane[plane.value < steepest ? 'low' : 'high'],
      off: 1 + outside(plane.value, RANGES.plane.good) / 7,
    })] : []),
    make('bend', 'setup', bend, {
      scale: bar(5, 65, bend.value, RANGES.bend),
      text: `Your upper body tilts forward ${Math.round(bend.value)}° over the ball. About ${RANGES.bend.good[0]}° to ${RANGES.bend.good[1]}° is fine.`,
      drill: DRILLS.bend[low ? 'low' : 'high'],
      off: 1 + outside(bend.value, RANGES.bend.good) / 7,
    }),
    make('knees', 'setup', knees, {
      scale: bar(110, 180, knees.value, RANGES.knees),
      text: `Your knees are at ${Math.round(knees.value)}° at setup, where 180° is straight. About ${RANGES.knees.good[0]}° to ${RANGES.knees.good[1]}° is fine, which is a soft bend.`,
      drill: DRILLS.knees[straight ? 'high' : 'low'],
      off: 1 + outside(knees.value, RANGES.knees.good) / 10,
    }),
    make('posture', 'impact', posture, {
      scale: bar(0, 25, posture.value, upTo(RANGES.posture.good, RANGES.posture.close)),
      text: posture.value < 1 ? 'You kept your forward tilt all the way to the ball.'
        : `You stood up by ${Math.round(posture.value)}° between setup and impact. Up to ${RANGES.posture.good}° is fine.`,
      drill: DRILLS.posture.high,
      off: posture.value / RANGES.posture.good,
    }),
    make('hips', 'impact', hips, {
      scale: bar(0, 40, hips.value, upTo(RANGES.hips.good, RANGES.hips.close)),
      text: hips.value < 1 ? 'Your hips didn’t move toward the ball in the downswing.'
        : `Your hips moved toward the ball by ${Math.round(hips.value)}% of your upper body length by impact. Up to ${RANGES.hips.good}% is fine.`,
      drill: DRILLS.hips.high,
      off: hips.value / RANGES.hips.good,
    }),
  ];
}

export const PROBLEMS = {
  'no-person': 'I couldn’t see one person clearly through the whole clip. Try a brighter video with the whole body in view, or mark a tighter start and end.',
  'no-swing': 'I couldn’t find a full swing in this clip. It needs the whole swing, from standing over the ball to the finish, with the hands in view.',
  'no-hands': 'I couldn’t follow your hands well enough. Try a brighter video with your hands in view the whole time.',
  order: 'Those moments are out of order. They need to go setup, top, impact, finish.',
  format: 'This browser can’t play that video. On a computer, try Safari, or save the video as an MP4 first.',
  'camera-blocked': 'The camera is blocked. Allow camera access for this site in your browser’s settings, then try again.',
  'camera-busy': 'The camera stopped or is being used by another app. Close other camera apps and try again.',
  'no-camera': 'I couldn’t find a camera this browser can record from. You can still upload a video.',
  'no-export': 'This browser can’t make that video. Try Safari or Chrome.',
  other: 'Something went wrong while reading the video. Try again, or try a shorter clip.',
};

// What the live screen says. The first part is large enough to read from the ball.
export const LIVE = {
  asking: ['Allow the motion sensor', 'It’s only used to check that the phone is level.'],
  loading: ['Getting ready…', 'The first time can take a minute.'],
  nobody: ['Step into view', 'Show your whole body, from the front or side-on.'],
  feet: ['Show your feet', 'Step back or tilt the camera down.'],
  head: ['Leave room above', 'Step back so your raised hands will fit.'],
  far: ['Come closer', 'You look small in the picture.'],
  side: ['Move to the middle', 'You’re too close to the edge.'],
  turn: ['Move the phone', 'It’s at an in-between angle. Film straight from the front or the side.'],
  tilt: ['Straighten the phone', 'The picture is leaning, which throws off the numbers.'],
  'tilt-side': ['Straighten the phone', 'It’s leaning, which throws off your body tilt.'],
  ready: ['Ready to swing', 'Front view. It stops by itself after any full swing.'],
  'ready-side': ['Ready to swing', 'Side view. It stops by itself after any full swing.'],
  swing: ['Got it', 'Checking your swing.'],
  checking: ['Checking…', 'Get your next ball. It starts again by itself.'],
  missed: ['Couldn’t read that one', 'Get ready and swing again.'],
};
