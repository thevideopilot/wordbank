// Pronunciation with the phone's built-in voices, preferring a British one.
// Written around iPhone quirks: voices load late (and iOS never fires voiceschanged),
// cancel() straight before speak() can swallow the new utterance, the engine can get
// stuck paused after the app was in the background, and an utterance with no reference
// left can be garbage-collected before it plays.
const PREFERRED = ['Daniel', 'Serena', 'Kate', 'Arthur', 'Martha', 'Google UK English Female', 'Google UK English Male'];
let voice = null;
let current = null;             // keeps the playing utterance alive

export const canSpeak = () => 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;

function pickVoice() {
  const voices = speechSynthesis.getVoices();
  const british = voices.filter((v) => v.lang?.replace('_', '-').startsWith('en-GB'));
  voice = PREFERRED.map((n) => british.find((v) => v.name.includes(n))).find(Boolean) || british[0] || null;
}

if (canSpeak()) {
  pickVoice();
  speechSynthesis.addEventListener?.('voiceschanged', pickVoice);
  // Let speech play with the ring/silent switch on, where the browser supports it.
  try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch { /* not supported */ }
}

function say(text, withVoice) {
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'en-GB';
  if (withVoice && voice) u.voice = voice;
  u.rate = 0.9;
  u.volume = 1;
  current = u;
  speechSynthesis.speak(u);
  return u;
}

export function speak(text) {
  if (!canSpeak()) return;
  if (!voice) pickVoice();
  if (speechSynthesis.speaking || speechSynthesis.pending) speechSynthesis.cancel();
  speechSynthesis.resume();
  const u = say(text, true);
  // If nothing starts within a second, try again with the default voice for en-GB.
  let started = false;
  u.onstart = () => { started = true; };
  setTimeout(() => {
    if (started || current !== u) return;
    speechSynthesis.cancel();
    speechSynthesis.resume();
    say(text, false);
  }, 1000);
}
