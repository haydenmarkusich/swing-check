// Runs the body tracker away from the page, so buttons and video stay smooth while it works.
// Started by tracker.js. This is an old-style worker (not a module) because the tracker's own loader needs that.

// The page's Content-Security-Policy already covers this worker. This is a second lock on the same door:
// the tracker may only ever load files from this site.
const near = (url) => new URL(url, self.origin).origin === self.origin;
const realFetch = self.fetch.bind(self);
self.fetch = (what, options) => (near(what.url ?? what) ? realFetch(what, options) : Promise.reject(new TypeError('blocked')));
self.XMLHttpRequest = self.WebSocket = self.EventSource = undefined;

let tracker = null;

self.onmessage = async ({ data }) => {
  const { id, picture, times } = data;
  try {
    if (data.files) {
      const { FilesetResolver, PoseLandmarker } = await import(data.files + 'vision_bundle.js');
      tracker = await PoseLandmarker.createFromOptions(await FilesetResolver.forVisionTasks(data.files + 'wasm'), data.options);
      return self.postMessage({ id });
    }
    let points;
    for (const time of times) points = tracker.detectForVideo(picture, time).landmarks[0];
    self.postMessage({ id, points });
  } catch (e) {
    self.postMessage({ id, error: String(e?.message ?? e) });
  } finally { picture?.close(); }
};
