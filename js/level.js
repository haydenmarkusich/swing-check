// Tells whether the phone is leaning, from its motion sensor. From the side the picture can't show it:
// a leaning phone looks the same as a golfer who bends more. Nothing is kept or sent.
const SETTLE = 0.4; // seconds of smoothing, so a tap on the phone doesn't count as leaning

// How many degrees the phone is turned from upright or from lying on its long edge, whichever is
// closer. x and y are gravity across and along the phone, z is through the screen. Phones disagree
// on which way is positive, so only the size is given. Returns null when it lies too flat to tell.
export function leaning(x, y, z) {
  if (![x, y, z].every(Number.isFinite)) return null;
  const across = Math.hypot(x, y), all = Math.hypot(across, z);
  if (!all || across < all * 0.5) return null;
  const turned = Math.atan2(x, y) * 180 / Math.PI;
  return Math.abs(turned - 90 * Math.round(turned / 90));
}

// iPhones ask before sharing the sensor, and only during a tap, so call this first thing in one.
// Returns null where there's nothing to ask.
export function askLevel() {
  try { return window.DeviceMotionEvent?.requestPermission?.().catch(() => 'denied') ?? null; } catch { return null; }
}

// Returns { lean, stop }. lean() gives degrees, or null without a sensor or permission.
export function watchLevel() {
  let held = null, last = 0;
  const read = ({ accelerationIncludingGravity: g }) => {
    if (!g || ![g.x, g.y, g.z].every(Number.isFinite)) return;
    const now = performance.now() / 1000, part = held ? 1 - Math.exp(-(now - last) / SETTLE) : 1;
    held = [g.x, g.y, g.z].map((v, i) => (held ? held[i] + (v - held[i]) * part : v));
    last = now;
  };
  addEventListener('devicemotion', read);
  return { lean: () => held && leaning(...held), stop: () => removeEventListener('devicemotion', read) };
}
