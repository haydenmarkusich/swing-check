// Keeps a copy of the app on the device. The app always runs from that copy, so every file is from the same
// version, and a new version is downloaded in the background.
// After changing any file listed here, run stamp.command, which updates the list. tests/ checks that it was done.
const FILES = {
  "index.html": "947d9e21efe6",
  "manifest.webmanifest": "40e76e439362",
  "icon.svg": "37d7e7f9a3ed",
  "icon.png": "6d43f3ff319b",
  "css/style.css": "98acf242e0a6",
  "example/front.jpg": "2d5de0e992dd",
  "example/result-side.jpg": "b6530c95bfd3",
  "example/result.jpg": "dd0803e0091c",
  "example/side.jpg": "54ef2cae7128",
  "js/advice.js": "f031d9d87b0e",
  "js/app.js": "02d37b9dc1ac",
  "js/boot.js": "87156abb3d7b",
  "js/compare.js": "21bb8585250f",
  "js/dom.js": "059bdbfe229d",
  "js/draw.js": "206b57aa7b47",
  "js/figure.js": "0f1efd68c703",
  "js/goal.js": "86f7af7a793e",
  "js/golfer-data.js": "1f3eb9b3257b",
  "js/golfers.js": "a775dea0a360",
  "js/history.js": "b2b37b8b9e4f",
  "js/home.js": "6d273a58ee7b",
  "js/insights.js": "5411c21b7c87",
  "js/level.js": "6e57f1c0f501",
  "js/lines.js": "4d6f60e80da1",
  "js/live.js": "f75bcf25603c",
  "js/offline.js": "311d65e33581",
  "js/pose.js": "09fe6a6d2f88",
  "js/practice.js": "64ef8ff34122",
  "js/pro-data.js": "6e4e4e261708",
  "js/progress.js": "fde2c89b5b96",
  "js/save.js": "7b5974bb5a13",
  "js/share.js": "9ff62a211afd",
  "js/steady.js": "585d9d448754",
  "js/swing.js": "24e018a6f601",
  "js/track-worker.js": "9e846c9dc37a",
  "js/tracker.js": "ebf7bc3f3876",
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
