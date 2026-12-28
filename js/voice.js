// Reads results out loud, so the golfer doesn't have to walk back to the phone.
const KEY = 'voice';
let on = true;
try { on = localStorage.getItem(KEY) !== 'off'; } catch { /* stays on */ }

export const canSpeak = 'speechSynthesis' in window;
export const voiceOn = () => canSpeak && on;
export function setVoice(value) {
  on = value;
  if (!on && canSpeak) speechSynthesis.cancel();
  try { localStorage.setItem(KEY, on ? 'on' : 'off'); } catch { /* not kept */ }
}

export function speak(text, volume = 1) {
  if (!voiceOn()) return;
  const voices = speechSynthesis.getVoices(), english = voices.filter((v) => v.lang.startsWith('en') && v.localService);
  if (voices.length && !english.length) return; // only online voices, and those would send the text away
  const words = new SpeechSynthesisUtterance(text);
  words.lang = 'en-US'; words.volume = volume;
  const voice = english.find((v) => v.default) ?? english[0];
  if (voice) { words.voice = voice; words.lang = voice.lang; }
  speechSynthesis.cancel();
  speechSynthesis.speak(words);
}
// Phones only allow speech that starts with a tap, so say nothing, quietly, during one.
export const wakeVoice = () => speak(' ', 0);
if (canSpeak) speechSynthesis.getVoices(); // the list loads in the background
