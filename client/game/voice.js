// Recorded voice lines. tools/voice-lines.mjs writes assets/voice/manifest.json (which file is which line);
// when a character says a line that has a recording, it plays from where they're standing, instead of the synth chirp.
import { playSample, preloadSample, at } from './audio.js';

let byVoice = null;          // voice key ('pilot', 'boarder', ...) -> [{ text, re?, url }]
const busy = new Map();      // speaker id -> still talking
let talking = 0;
fetch('assets/voice/manifest.json').then((r) => (r.ok ? r.json() : null)).then((m) => {
  byVoice = {};
  for (const L of Object.values(m?.lines || {})) {
    // lines with a {name} or {monster} in them match whatever got filled in
    const re = /\{[a-z]+\}/.test(L.text) ? new RegExp('^' + L.text.replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace(/\\?\{[a-z]+\\?\}/g, '.+?') + '$') : null;
    (byVoice[L.voice] ||= []).push({ text: L.text, re, url: L.url });
  }
}).catch(() => { byVoice = {}; });

const find = (key, text) => byVoice?.[key]?.find((L) => (L.re ? L.re.test(text) : L.text === text));
/** Does this voice have any recordings (say, so the synth death yell can step aside)? */
export const hasVoice = (key) => !!byVoice?.[key]?.length;
/** Load a voice's recordings ahead of time (once the audio is up). */
const warm = new Set();
export function warmVoice(key) {
  if (!byVoice || warm.has(key)) return;
  const list = byVoice[key] || [];
  if (list.length && !preloadSample(list[0].url)) return;   // (the audio isn't up yet: try again later)
  warm.add(key);
  for (const L of list) preloadSample(L.url);
}
/**
 * Someone said something: play it if it's recorded. key: the voice ('pilot'... or 'boarder'...). Returns true if
 * a recording is playing (so the caller skips the chirp). One line at a time per speaker, a few at once at most.
 */
export function speak(key, speakerId, text, x, y, { muffle = false } = {}) {
  const L = find(key, text);
  if (!L) return false;
  if (busy.get(speakerId) || talking >= 3) return true;
  busy.set(speakerId, true); talking++;
  const done = () => { busy.delete(speakerId); talking = Math.max(0, talking - 1); };
  at(x, y);
  const ok = playSample(L.url, 1, { voice: true, onEnd: done, muffle });
  at(null);
  if (!ok) done();
  return ok;
}
