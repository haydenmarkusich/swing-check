// Hands a file to the golfer: the share sheet on phones (which offers Save to Photos), a download elsewhere.
// Returns false if they closed the share sheet.
import { el } from './dom.js';

export async function giveFile(file) {
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return true; } catch (e) { if (e.name === 'AbortError') return false; }
  }
  const url = URL.createObjectURL(file);
  el('a', { href: url, download: file.name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  return true;
}

export function swingFile(blob, kind = 'swing') {
  const type = blob.type.split(';')[0];
  return new File([blob], `${kind}-${new Date().toISOString().slice(0, 10)}.${type.includes('mp4') ? 'mp4' : 'webm'}`, { type });
}
