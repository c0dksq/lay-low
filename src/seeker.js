// The seekers' notebook: what they've asked, what they know and what's holding
// them up. No DOM, and every function returns a new state.

import { answerFor, answersTo, askProblem, CATEGORIES } from './questions.js';
import { CARDS } from './cards.js';
import { STOPS } from './island.js';
import { newId, randomInt } from './game.js';

export { newId };

export const SEEK_VERSION = 1;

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
  pending: null, // an ask, plus askedAt
  clues: [], // answered asks, newest first: { ...ask, answer, answeredAt, old }
  curses: [], // { id, note, at, done }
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

export function addCurse(state, id, note = '', now = Date.now()) {
  if (cards.get(id)?.kind !== 'curse') return state;
  return { ...state, curses: [{ id, note, at: now, done: false }, ...state.curses] };
}

export function finishCurse(state, at) {
  return { ...state, curses: state.curses.map((curse) => (curse.at === at ? { ...curse, done: true } : curse)) };
}

// The hider has changed stops, so nothing learned so far says where they are.
export function hiderMoved(state) {
  return { ...state, pending: null, crossed: [], clues: state.clues.map((clue) => ({ ...clue, old: true })) };
}

export function toggleCrossed(state, key) {
  const crossed = state.crossed.includes(key) ? state.crossed.filter((k) => k !== key) : [...state.crossed, key];
  return { ...state, crossed };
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
