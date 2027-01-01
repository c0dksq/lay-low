// The rules, with no DOM. Every function takes a state and returns a new one,
// so undo is just a matter of keeping the old states around.
//
// state.step      something the hider has to finish before anything else:
//                   { type: 'pick', cards, keep }   choose from drawn cards
//                   { type: 'pay', count, only }    discard to pay for a card
//                   { type: 'copy' }                choose a card to copy
//                   { type: 'free' }                told that no cards were earned
// state.pending   a question's draw that is waiting for room in the hand
// state.announce  a card the seekers still need to be told about
// state.incoming  a question that arrived by link and hasn't been answered yet

import { CARDS, EXTRA_DRAW_CARDS, HAND_LIMIT, QUESTIONS, SIZES } from './cards.js';

export const SAVE_VERSION = 2;

const byId = new Map(CARDS.map((card) => [card.id, card]));

export const cardInfo = (card) => byId.get(card.id);

export function fill(text, size) {
  const index = SIZES.indexOf(size);
  return text.replace(/\{([^{}|]*)\|([^{}|]*)\|([^{}|]*)\}/g, (_, ...options) => options[index]);
}

export function randomInt(max) {
  // Rejection sampling keeps the shuffle unbiased.
  const limit = Math.floor(2 ** 32 / max) * max;
  const buffer = new Uint32Array(1);
  do crypto.getRandomValues(buffer); while (buffer[0] >= limit);
  return buffer[0] % max;
}

export function shuffle(cards, random = randomInt) {
  const out = [...cards];
  for (let i = out.length - 1; i > 0; i--) {
    const j = random(i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export function newGame(size = 'medium', random = randomInt) {
  const deck = CARDS.flatMap(({ id, count }) =>
    Array.from({ length: count }, (_, i) => ({ id, uid: `${id}#${i + 1}` })));
  return {
    version: SAVE_VERSION,
    size,
    deck: shuffle(deck, random),
    hand: [],
    discards: [],
    log: [],
    handLimit: HAND_LIMIT,
    freeQuestions: 0,
    extraDraws: 0,
    copies: 0,
    pending: null,
    step: null,
    then: null,
    announce: null,
    incoming: null,
    answered: [], // ids of questions already dealt with
  };
}

export function newId(random = randomInt) {
  const letters = 'abcdefghjkmnpqrstuvwxyz23456789';
  return Array.from({ length: 6 }, () => letters[random(letters.length)]).join('');
}

// True when the hider can do things freely: open, play or discard cards.
export const canAct = (state) => !state.step && !state.announce;

// How many cards have to go before a waiting draw fits in the hand.
export function roomNeeded(state) {
  if (!state.pending) return 0;
  return Math.max(0, state.hand.length + state.pending.keep - state.handLimit);
}

export function timeInHand(state) {
  const index = SIZES.indexOf(state.size);
  return state.hand.reduce((sum, card) => sum + (cardInfo(card).minutes?.[index] ?? 0), 0);
}

function payable(state, card) {
  const { only } = cardInfo(card).cost ?? {};
  return state.hand.filter((other) =>
    other.uid !== card.uid && (!only || cardInfo(other).kind === only));
}

// Returns null when the card can be played, or the reason it can't.
export function blockedReason(state, card) {
  const info = cardInfo(card);
  if (info.kind === 'time') return 'Hold on to this. It adds to your time when you’re found.';
  const others = payable(state, card).length;
  const need = info.cost?.discard;
  if (typeof need === 'number' && others < need) {
    const what = { power: 'powerup', time: 'time bonus' }[info.cost.only] ?? 'card';
    const plural = need === 1 ? '' : what.endsWith('s') ? 'es' : 's';
    return `You need ${need} other ${what}${plural} in your hand to pay for this.`;
  }
  if (card.id === 'scramble' && state.incoming?.cat === 'thermometer') return 'You can’t scramble a thermometer.';
  if (info.then?.copy && others < 1) return 'You need another card in your hand to copy.';
  return null;
}

function startDraw(state, draw, keep, random) {
  let { deck, discards } = state;
  if (deck.length < draw && discards.length) {
    deck = [...deck, ...shuffle(discards, random)];
    discards = [];
  }
  const cards = deck.slice(0, draw);
  return {
    ...state,
    deck: deck.slice(cards.length),
    discards,
    step: { type: 'pick', cards, keep: Math.min(keep, cards.length) },
  };
}

// Moves a waiting question draw along once nothing else is in the way.
function settle(state, random) {
  if (!state.pending || !canAct(state) || roomNeeded(state) > 0) return state;
  const { draw, keep, times } = state.pending;
  const pending = times > 1 ? { ...state.pending, times: times - 1, extra: false } : null;
  return startDraw({ ...state, pending }, draw, keep, random);
}

// Applies what a card does once its cost has been paid.
function applyEffect(state, random) {
  const effect = state.then;
  if (!effect) return settle(state, random);
  const next = {
    ...state,
    then: null,
    handLimit: state.handLimit + (effect.handLimit ?? 0),
    freeQuestions: state.freeQuestions + (effect.freeQuestions ?? 0),
    extraDraws: state.extraDraws + (effect.extraDraws ?? 0),
  };
  if (effect.copy) return { ...next, step: { type: 'copy' } };
  if (effect.draw) return startDraw(next, effect.draw, effect.draw, random);
  return settle(next, random);
}

// Copies never go back into the deck, so the deck keeps its original make-up.
const toDiscards = (state, cards) => [...state.discards, ...cards.filter((card) => !card.copy)];

const without = (cards, uids) => cards.filter((card) => !uids.includes(card.uid));

// A question asked for the second time is drawn for twice, and so on.
export function answerQuestion(state, questionId, { times = 1, random = randomInt } = {}) {
  const question = QUESTIONS.find(({ id }) => id === questionId);
  if (!question || !canAct(state) || state.pending) return state;
  if (state.freeQuestions > 0) {
    return { ...state, freeQuestions: state.freeQuestions - 1, step: { type: 'free' } };
  }
  const extra = state.extraDraws > 0;
  return settle({
    ...state,
    extraDraws: state.extraDraws - (extra ? 1 : 0),
    pending: { draw: question.draw + (extra ? EXTRA_DRAW_CARDS : 0), keep: question.keep, extra, times },
  }, random);
}

export function receive(state, ask) {
  if (state.answered.includes(ask.id) || state.incoming?.id === ask.id) return state;
  return { ...state, incoming: ask };
}

// Clears the waiting question without drawing for it.
export function setAside(state) {
  if (!state.incoming) return state;
  return { ...state, incoming: null, answered: [...state.answered, state.incoming.id].slice(-200) };
}

export function answerIncoming(state, random = randomInt) {
  if (!state.incoming || !canAct(state) || state.pending) return state;
  const { cat, times } = state.incoming;
  return answerQuestion(setAside(state), cat, { times, random });
}

// Drops a waiting draw without touching cards already played to make room.
export function cancelDraw(state) {
  if (!state.pending || !canAct(state)) return state;
  return { ...state, pending: null, extraDraws: state.extraDraws + (state.pending.extra ? 1 : 0) };
}

export function keepCards(state, uids, random = randomInt) {
  if (state.step?.type !== 'pick') return state;
  const { cards, keep } = state.step;
  const kept = cards.filter((card) => uids.includes(card.uid));
  if (kept.length !== keep) return state;
  return settle({
    ...state,
    step: null,
    hand: [...state.hand, ...kept],
    discards: toDiscards(state, without(cards, uids)),
  }, random);
}

export function discardCard(state, uid, random = randomInt) {
  const card = state.hand.find((c) => c.uid === uid);
  if (!card || !canAct(state)) return state;
  return settle({
    ...state,
    hand: without(state.hand, [uid]),
    discards: toDiscards(state, [card]),
  }, random);
}

export function playCard(state, uid, { note = '', now = Date.now(), random = randomInt } = {}) {
  const card = state.hand.find((c) => c.uid === uid);
  if (!card || !canAct(state) || blockedReason(state, card)) return state;
  const info = cardInfo(card);
  const next = {
    ...(info.replaces ? setAside(state) : state),
    hand: without(state.hand, [uid]),
    discards: toDiscards(state, [card]),
    log: [{ id: card.id, at: now, note }, ...state.log],
    then: info.then ?? null,
    announce: info.tell ? { id: card.id, note, uid: newId() } : null,
  };
  const cost = info.cost?.discard;
  if (cost === 'hand') {
    return applyEffect({ ...next, hand: [], discards: toDiscards(next, next.hand) }, random);
  }
  if (cost) return { ...next, step: { type: 'pay', count: cost, only: info.cost.only ?? null } };
  return applyEffect(next, random);
}

export function payCards(state, uids, random = randomInt) {
  if (state.step?.type !== 'pay') return state;
  const { count, only } = state.step;
  const paid = state.hand.filter((card) =>
    uids.includes(card.uid) && (!only || cardInfo(card).kind === only));
  if (paid.length !== count) return state;
  return applyEffect({
    ...state,
    step: null,
    hand: without(state.hand, uids),
    discards: toDiscards(state, paid),
  }, random);
}

export function copyCard(state, uid, random = randomInt) {
  const card = state.hand.find((c) => c.uid === uid);
  if (state.step?.type !== 'copy' || !card) return state;
  const copies = state.copies + 1;
  return settle({
    ...state,
    step: null,
    copies,
    hand: [...state.hand, { id: card.id, uid: `${card.id}#copy${copies}`, copy: true }],
  }, random);
}

// Closes the "no cards this time" and "tell the seekers" screens.
export function dismiss(state, random = randomInt) {
  if (state.step?.type === 'free') return { ...state, step: null };
  if (!state.step && state.announce) return settle({ ...state, announce: null }, random);
  return state;
}

export function messageFor(state, { id, note }) {
  const info = byId.get(id);
  const title = info.kind === 'curse' ? `You’ve been cursed: ${info.name}` : `I played ${info.name}`;
  const label = info.ask?.startsWith('Your') ? `\n\n${info.ask.replace('Your', 'My')}: ` : ' ';
  const detail = info.ask && note ? `${label}${note}` : '';
  return `${title}\n\n${fill(info.tell, state.size)}${detail}`;
}

// A save is only usable if it came from this version and its cards still exist.
export function isValidSave(state) {
  if (state?.version !== SAVE_VERSION || !SIZES.includes(state.size)) return false;
  const piles = [state.deck, state.hand, state.discards, state.log, state.step?.cards ?? []];
  return piles.every((pile) => Array.isArray(pile) && pile.every((card) => byId.has(card?.id)))
    && (!state.announce || byId.has(state.announce.id));
}
