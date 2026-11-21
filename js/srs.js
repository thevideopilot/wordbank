// How a word moves through the four stages, and how a learning deck is chosen.
import { progressOf, setProgress, today, iso } from './store.js';

export const STAGES = ['New', 'Learning', 'Remembered', 'Applied'];
export const STAGE_KEYS = ['new', 'learning', 'remembered', 'applied'];
const RECALLS_TO_REMEMBER = 2;
export const PRACTICE_TO_APPLY = 3;
// Days until each check-up once a word is Applied; after the last one, every LATER days.
const CHECK_DAYS = [3, 7, 21];
const LATER = 45;
// Days between practice answers as they build up, so a word isn't asked every day.
const PRACTICE_DAYS = [2, 3, 3];
// A miss doesn't cost progress; the word just comes back in a couple of days.
const RETRY_DAYS = 2;

const addDays = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return iso(d); };

// Result of tapping "I knew it" (knew = true) or "Still learning" on a card.
export function markLearn(id, knew) {
  const p = { ...progressOf(id) };
  p.seen = (p.seen || 0) + 1;
  p.last = today();
  p.recall = knew ? (p.recall || 0) + 1 : 0;
  if (p.stage === 0) p.stage = 1;
  if (p.stage === 1 && p.recall >= RECALLS_TO_REMEMBER) p.stage = 2;
  // Either way the card waits until tomorrow: a missed card gets one more look later in the
  // same session, and then you're tested on it fresh next time.
  p.due = addDays(1);
  setProgress(id, p);
  return p;
}

// Result of a fill-the-gap or pick-the-word question. For a Remembered word this counts
// towards Apply; for an Applied word it is a check-up.
export function markPractice(id, correct) {
  const p = { ...progressOf(id) };
  p.last = today();
  p.qn = (p.qn || 0) + 1;       // questions asked so far, used to vary the sentence
  if (p.stage === 3) {
    if (correct) { p.checks = (p.checks || 0) + 1; p.due = addDays(CHECK_DAYS[p.checks] ?? LATER); }
    else { p.checks = Math.max(0, (p.checks || 0) - 1); p.due = addDays(RETRY_DAYS); }
  } else if (correct) {
    p.prac = (p.prac || 0) + 1;
    p.due = addDays(PRACTICE_DAYS[p.prac - 1] ?? RETRY_DAYS);
  } else {
    p.due = addDays(RETRY_DAYS);
  }
  setProgress(id, p);
  return p;
}

// Result of a rewrite, marked against the model answer. "Got it" makes the word Applied.
export function markApply(id, gotIt) {
  const p = { ...progressOf(id) };
  p.last = today();
  if (gotIt && p.stage === 2) {
    p.stage = 3;
    p.checks = 0;
    p.due = addDays(CHECK_DAYS[0]);
  } else {
    p.due = addDays(RETRY_DAYS);
  }
  setProgress(id, p);
  return p;
}

// Due, and not already seen today (so a word never turns up again in a second session that day).
const isDue = (p, t) => (p.due || t) <= t && p.last !== t;

// Remembered words still building up correct answers, plus Applied words due a check-up.
export function practicePool(words) {
  const t = today();
  const checkups = [], practice = [];
  for (const w of words) {
    const p = progressOf(w.id);
    if (p.stage === 3 && isDue(p, t)) checkups.push(w);
    else if (p.stage === 2 && (p.prac || 0) < PRACTICE_TO_APPLY && isDue(p, t)) practice.push(w);
  }
  return { checkups: oldestFirst(checkups), practice: oldestFirst(practice) };
}

// Remembered words with enough correct answers to try in your own sentence.
export const applyPool = (words) => {
  const t = today();
  return oldestFirst(words.filter((w) => { const p = progressOf(w.id); return p.stage === 2 && (p.prac || 0) >= PRACTICE_TO_APPLY && isDue(p, t); }));
};

// Three wrong options for pick-the-word: same topic and part of speech where possible, then same topic.
export function distractors(words, w, n = 3) {
  const others = words.filter((o) => o.id !== w.id && o.answer.toLowerCase() !== w.answer.toLowerCase());
  const close = shuffle(others.filter((o) => o.tag === w.tag && o.pos === w.pos && o.level === w.level));
  const topic = shuffle(others.filter((o) => o.tag === w.tag && o.pos === w.pos));
  const any = shuffle(others.filter((o) => o.tag === w.tag));
  const picked = [];
  for (const o of [...close, ...topic, ...any, ...shuffle(others)]) {
    if (picked.length === n) break;
    if (!picked.some((x) => x.answer.toLowerCase() === o.answer.toLowerCase())) picked.push(o);
  }
  return picked.map((o) => o.answer);
}

export function matchesFocus(w, { level, tags }) {
  return (level === 'all' || w.level === level) && (!tags.length || tags.includes(w.tag));
}

// Learning cards due a review, whatever level or topic you're on now.
export function dueLearning(words) {
  const t = today();
  return shuffle(words.filter((w) => { const p = progressOf(w.id); return p.stage === 1 && isDue(p, t); }));
}

// Words you haven't started, in your chosen level and topics, in a stable mixed order.
export const freshWords = (words, focus) =>
  words.filter((w) => matchesFocus(w, focus) && progressOf(w.id).stage === 0).sort((a, b) => hash(a.id) - hash(b.id));

export function deckCounts(words, focus) {
  const t = today();
  let due = 0, fresh = 0;
  for (const w of words) {
    if (!matchesFocus(w, focus)) continue;
    const p = progressOf(w.id);
    if (p.stage === 0) fresh++;
    else if (p.stage === 1 && isDue(p, t)) due++;
  }
  return { due, fresh };
}

export { shuffle };

// Longest-waiting first (earliest due, then least recently seen), random among ties,
// so every eligible word gets its turn instead of the same few.
function oldestFirst(list) {
  const key = (w) => { const p = progressOf(w.id); return `${p.due || ''}|${p.last || ''}`; };
  return shuffle(list).sort((a, b) => (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0));
}

export function stageCounts(words) {
  const c = [0, 0, 0, 0];
  for (const w of words) c[progressOf(w.id).stage]++;
  return c;
}

// Stable mixed order for new words, so tags and topics are interleaved.
function hash(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

function shuffle(a) {
  const r = a.slice();
  for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [r[i], r[j]] = [r[j], r[i]]; }
  return r;
}
