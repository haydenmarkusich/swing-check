// Keeps a copy of the app on the device. The app always runs from that copy, so every file is from the same
// version, and a new version is downloaded in the background.
// After changing any file listed here, run stamp.command, which updates the list. tests/ checks that it was done.
const FILES = {
  "index.html": "0a476a9bb370",
  "manifest.webmanifest": "40e76e439362",
  "icon.svg": "37d7e7f9a3ed",
  "icon.png": "6d43f3ff319b",
  "css/style.css": "94910998f2c9",
  "example/front.jpg": "2d5de0e992dd",
  "example/result-side.jpg": "b6530c95bfd3",
  "example/result.jpg": "dd0803e0091c",
  "example/side.jpg": "54ef2cae7128",
  "js/advice.js": "2c0c8b4c6454",
  "js/app.js": "dcaf6a245539",
  "js/backup.js": "1e668144c201",
  "js/boot.js": "87156abb3d7b",
  "js/both.js": "44d617a6413a",
  "js/club.js": "31d388e0371f",
  "js/compare.js": "581bb1bd2177",
  "js/differ.js": "d41e367972e8",
  "js/dom.js": "059bdbfe229d",
  "js/draw.js": "ca5ab71cf928",
  "js/drill.js": "5afd9ea0429c",
  "js/figure.js": "0f1efd68c703",
  "js/goal.js": "86f7af7a793e",
  "js/golfer-data.js": "b9901dd09d2f",
  "js/golfers.js": "a775dea0a360",
  "js/history.js": "b7c5f4667d3a",
  "js/home.js": "85a813a27ab3",
  "js/insights.js": "098d71e2531b",
  "js/level.js": "6e57f1c0f501",
  "js/lines.js": "ca63b430f6cc",
  "js/live.js": "f75bcf25603c",
  "js/offline.js": "311d65e33581",
  "js/pose.js": "85af9d6095ba",
  "js/practice.js": "174d3ea8919f",
  "js/pro-data.js": "19bc32bfba2a",
  "js/progress.js": "fba1ee33dbbb",
  "js/report.js": "f96eaebbd5ca",
  "js/save.js": "026278e2c930",
  "js/share.js": "21670b1f87fd",
  "js/steady.js": "eceda0556715",
  "js/swing.js": "47ef08d61bbb",
  "js/track-worker.js": "9e846c9dc37a",
  "js/tracker.js": "ebf7bc3f3876",
  "js/version.js": "903e94c67bd7",
  "js/voice.js": "81a7494ea585"
};
const APP = `app-${Object.values(FILES).join('').replace(/(.{4}).{8}/g, '$1')}`;
// The body tracker is about 12 MB and rarely changes, so it's kept apart. Change this name when it does.
const BIG = 'big-1.5.0', TRACKER = ['vision_bundle.js', 'wasm/vision_wasm_internal.js', 'wasm/vision_wasm_internal.wasm', 'pose_landmarker_full.task'].map((f) => `vendor/mediapipe/${f}`);
const full = (path) => new URL(path, self.registration.scope).href;

const hash = async (data) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', data))].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 12);

self.addEventListener('install', (e) => e.waitUntil((async () => {
  const got = await Promise.all(Object.entries(FILES).map(async ([path, want]) => {
    const reply = await fetch(full(path), { cache: 'reload' });
    // While a new version is being published, some files can still be old. Then this waits for the next visit.
    if (!reply.ok || await hash(await reply.clone().arrayBuffer()) !== want) throw new Error(`${path} isn’t ready`);
    return [path, reply];
  }));
  const app = await caches.open(APP);
  await Promise.all(got.map(([path, reply]) => app.put(full(path), reply)));
})()));

self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const name of await caches.keys()) if (name !== APP && name !== BIG) await caches.delete(name);
  await self.clients.claim();
})()));

async function big(url) {
  const kept = await caches.open(BIG), have = await kept.match(url);
  if (have) return have;
  const reply = await fetch(url);
  if (reply.status === 200) kept.put(url, reply.clone()).catch(() => {}); // no room is fine
  return reply;
}

self.addEventListener('message', (e) => {
  if (e.data === 'switch') self.skipWaiting();
  if (e.data === 'tracker') e.waitUntil(Promise.all(TRACKER.map((f) => big(full(f)))).catch(() => {}));
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (url.origin !== self.location.origin) return e.respondWith(Response.error()); // nothing here needs another site
  if (e.request.method !== 'GET') return;
  const path = url.href.split(/[?#]/)[0], name = path.slice(self.registration.scope.length) || 'index.html';
  if (TRACKER.includes(name) || name.startsWith('example/') && name.endsWith('.mp4')) {
    if (!e.request.headers.has('range')) e.respondWith(big(path));
  } else if (Object.hasOwn(FILES, name)) {
    e.respondWith(caches.open(APP).then((app) => app.match(full(name))).then((kept) => kept ?? fetch(e.request)));
  }
});
