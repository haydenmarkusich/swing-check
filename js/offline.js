// Keeps the app on the device, so it opens quickly and works without signal. The work is in sw.js.
// first: something to wait for before saving the tracker, so it isn't downloaded twice at once.
// ready(update) is called when a newer version has been downloaded. update() switches to it.
export async function keepOffline(first, ready) {
  const here = /^(localhost|127\.)/.test(location.hostname); // while working on the app, always use the newest files
  if (!('serviceWorker' in navigator) || (here && !new URLSearchParams(location.search).has('offline'))) return;
  const workers = navigator.serviceWorker;
  try {
    const mine = await workers.register('sw.js', { updateViaCache: 'none' });
    const offer = (worker) => ready(() => {
      workers.addEventListener('controllerchange', () => location.reload(), { once: true });
      worker.postMessage('switch');
    });
    const watch = (worker) => worker?.addEventListener('statechange', () => { if (worker.state === 'installed' && workers.controller) offer(worker); });
    if (mine.waiting && workers.controller) offer(mine.waiting);
    watch(mine.installing);
    mine.addEventListener('updatefound', () => watch(mine.installing));
    navigator.storage?.persist?.().catch(() => {}); // asks the browser not to clear the saved swings
    await first;
    if (!navigator.connection?.saveData) (await workers.ready).active.postMessage('tracker');
  } catch { /* the app still works, just not without signal */ }
}
