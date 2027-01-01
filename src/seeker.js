// The seekers' notebook: what they've asked, what they know and what's holding
// them up. No DOM, and every function returns a new state.

import { answerFor, answersTo, answerText, askProblem, CATEGORIES } from './questions.js';
import { CARDS, SIZES } from './cards.js';
import { STOPS } from './island.js';
import { newId, randomInt } from './game.js';

export { newId };

export const SEEK_VERSION = 2;

// A stop needs this many buses on game day to count, roughly two each way.
export const MIN_BUSES = 4;
export const stopKey = (stop) => `${stop.name}|${stop.place}`;
export const isOpen = (stop, day) => !stop.buses || stop.buses[day] >= MIN_BUSES;
export const openStops = (day) => STOPS.filter((stop) => isOpen(stop, day));

const stopsByKey = new Map(STOPS.map((stop) => [stopKey(stop), stop]));
export const findStop = (key) => stopsByKey.get(key) ?? null;

const cards = new Map(CARDS.map((card) => [card.id, card]));

export const newSearch = () => ({
  version: SEEK_VERSION,
  me: null, // { at, label, time }
  thermo: null, // { at, label, time }
  pending: null, // an ask, plus askedAt, and sent once a live game has it
  clues: [], // answered asks, newest first: { ...ask, answer, answeredAt, old }
  curses: [], // { uid, id, note, at, done }
  hold: null, // no questions until this time, while the hider changes stops
  crossed: [], // stop keys ruled out by hand
  seen: [], // ids of links already used
});

export const timesAsked = (state, cat, opt) =>
  state.clues.filter((clue) => clue.cat === cat && clue.opt === opt).length;

export const blockers = (state) => state.curses.filter((curse) => !curse.done && cards.get(curse.id).blocks);

// Records a question, whether it was asked on this phone or a teammate's.
export function ask(state, question, now = Date.now()) {
  if (state.pending || state.seen.includes(question.id)) return state;
  return {
    ...state,
    pending: { ...question, askedAt: now },
    seen: [...state.seen, question.id].slice(-200),
    thermo: question.cat === 'thermometer' ? null : state.thermo,
  };
}

export function withdraw(state) {
  return state.pending ? { ...state, pending: null } : state;
}

// Logs an answer. The question comes with it, so a teammate's phone that never
// saw the question still ends up with the full clue.
export function resolve(state, question, answer, now = Date.now()) {
  const known = answer === 'refused' || answersTo(question).some(({ key }) => key === answer);
  if (!known || state.clues.some(({ id }) => id === question.id)) return state;
  const { askedAt, ...rest } = { askedAt: now, ...question };
  return {
    ...state,
    pending: state.pending?.id === question.id ? null : state.pending,
    seen: state.seen.includes(question.id) ? state.seen : [...state.seen, question.id].slice(-200),
    clues: [{ ...rest, answer, answeredAt: now, old: false }, ...state.clues],
  };
}

// Random numbers that come out the same on every phone that opened the same message.
export function seeded(text) {
  let n = [...text].reduce((hash, c) => (Math.imul(hash, 31) + c.charCodeAt(0)) >>> 0, 7);
  return (max) => {
    n = (Math.imul(n, 1664525) + 1013904223) >>> 0;
    return Math.floor((n / 2 ** 32) * max);
  };
}

// Swaps the waiting question for a random one from the same category. It gets a
// new id, because the hider has already dealt with the old one.
export function scramble(state, random = randomInt) {
  const { pending } = state;
  if (!pending) return state;
  const { options } = CATEGORIES.find(({ id }) => id === pending.cat);
  const fresh = options
    .filter(({ id }) => id !== pending.opt && !timesAsked(state, pending.cat, id))
    .map(({ id }) => ({ ...pending, opt: id, times: 1 }))
    .filter((question) => !askProblem(question));
  if (!fresh.length) return { ...state, pending: null };
  const id = newId(random);
  return { ...state, pending: { ...fresh[random(fresh.length)], id }, seen: [...state.seen, id].slice(-200) };
}

export function removeClue(state, id) {
  return { ...state, clues: state.clues.filter((clue) => clue.id !== id) };
}

export function addCurse(state, id, note = '', now = Date.now(), uid = newId()) {
  if (cards.get(id)?.kind !== 'curse') return state;
  return { ...state, curses: [{ uid, id, note, at: now, done: false }, ...state.curses] };
}

export function finishCurse(state, uid) {
  return { ...state, curses: state.curses.map((curse) => (curse.uid === uid ? { ...curse, done: true } : curse)) };
}

// The hider has changed stops, so nothing learned so far says where they are.
export function hiderMoved(state) {
  return { ...state, pending: null, crossed: [], clues: state.clues.map((clue) => ({ ...clue, old: true })) };
}

export function toggleCrossed(state, key) {
  const crossed = state.crossed.includes(key) ? state.crossed.filter((k) => k !== key) : [...state.crossed, key];
  return { ...state, crossed };
}

// Messages ------------------------------------------------------------------

const see = (state, id) => (state.seen.includes(id) ? state : { ...state, seen: [...state.seen, id].slice(-200) });

// In a live game every phone gets the same messages in the same order, and the
// first question sent while none is open is the one that counts. To keep them
// agreeing, a phone shows its own question early but never closes one early:
// answers and cancellations wait until they come back from the server.
function takeLiveAsk(state, question, { at, mine }) {
  const { pending } = state;
  const accept = (from) => ({ ...see(from, question.id), pending: { ...question, askedAt: at, sent: true } });
  if (pending?.id === question.id) return { state: accept(state) };
  if (state.seen.includes(question.id)) return { state };
  if (pending?.sent) return { state: see(state, question.id) };
  if (!pending) return { state: accept(state), text: mine ? '' : 'A teammate has asked a question.' };
  // The question on this phone hadn't gone out yet, and a teammate's got there first.
  const without = { ...state, seen: state.seen.filter((id) => id !== pending.id) };
  return { state: accept(without), text: 'A teammate’s question got there first. Ask yours again after this one.' };
}

function takePlay(state, { uid, id, note }, { at, size, live }) {
  if (state.seen.includes(uid)) return { state, text: 'You’ve already opened that one.' };
  const info = cards.get(id);
  const next = see(state, uid);
  // In a live game, a question still on its way out isn't the one the hider means.
  const open = live && !state.pending?.sent ? null : state.pending;
  if (info.kind === 'curse') return { state: addCurse(next, id, note, at, uid), text: `You’ve been cursed: ${info.name}` };
  if (info.moves) {
    const minutes = info.lasts[SIZES.indexOf(size)];
    const unsent = open ? null : state.pending;
    return { state: { ...hiderMoved(next), pending: unsent, hold: at + minutes * 60000 }, text: `The hider is moving. Stay put for ${minutes} minutes.` };
  }
  if (!open) return { state: live ? next : state, text: live ? '' : 'That card answers a question, but you aren’t waiting on one.' };
  if (id !== 'scramble') return { state: resolve(next, open, 'refused', at), text: 'No comment from the hider.' };
  const scrambled = scramble(next, seeded(uid));
  if (!scrambled.pending) return { state: scrambled, text: 'Your question was scrambled, and there’s nothing else to ask in that category.' };
  scrambled.pending = { ...scrambled.pending, askedAt: at, sent: false };
  return {
    state: scrambled,
    text: live ? 'The hider scrambled your question for another one.' : 'Here’s your new question. Send it to the hider.',
    post: scrambled.pending, // any phone can send it on, as they all make the same one
  };
}

// Applies a message from a chat link or a live game. Returns the new state,
// words for the seekers, and a question to send on if there is one.
export function take(state, link, { size, day, at = Date.now(), live = false, mine = false }) {
  if (link.type === 'play') return takePlay(state, link, { at, size, live });
  if (link.type === 'ask') {
    if (live) return takeLiveAsk(state, link.ask, { at, mine });
    if (state.seen.includes(link.ask.id)) return { state, text: 'That question is already in your notes.' };
    if (state.pending) return { state, text: 'You’re still waiting on another question. Answer or cancel it first.' };
    return { state: ask(state, link.ask, at), text: 'Question added to your notes.' };
  }
  if (link.type === 'ans') {
    const next = resolve(state, link.ask, link.answer, at);
    if (next === state) return { state, text: live ? '' : 'You’ve already logged that answer.' };
    const ruledOut = remaining(state, day).length - remaining(next, day).length;
    const count = ruledOut ? `${ruledOut} ${ruledOut === 1 ? 'stop' : 'stops'} ruled out.` : 'Nothing new ruled out.';
    return { state: next, text: `${answerText(link.ask, link.answer)}. ${count}` };
  }
  if (link.type === 'done') {
    const curse = state.curses.find(({ uid, done }) => uid === link.uid && !done);
    return { state: finishCurse(state, link.uid), text: curse ? `${cards.get(curse.id).name} is done.` : '' };
  }
  if (link.type === 'drop') {
    const open = state.pending?.id === link.id;
    return { state: see(open ? withdraw(state) : state, link.id), text: open ? 'That question was cancelled.' : '' };
  }
  if (link.type === 'round') return { state: { ...newSearch(), me: state.me }, text: 'A new round has started.' };
  return { state };
}

export const fits = (clue, stop) =>
  clue.old || clue.cat === 'photo' || clue.answer === 'refused' || answerFor(clue, stop) === clue.answer;

export function remaining(state, day) {
  return openStops(day).filter((stop) =>
    !state.crossed.includes(stopKey(stop)) && state.clues.every((clue) => fits(clue, stop)));
}

export function isValidSearch(state) {
  const known = (q) => CATEGORIES.some(({ id, options }) => id === q?.cat && options.some((o) => o.id === q.opt));
  return state?.version === SEEK_VERSION
    && [state.clues, state.curses, state.crossed, state.seen].every(Array.isArray)
    && state.clues.every(known) && (!state.pending || known(state.pending))
    && state.curses.every(({ id }) => cards.has(id));
}
