import assert from 'node:assert/strict';
import test from 'node:test';
import { CARDS, QUESTIONS } from '../src/cards.js';
import * as game from '../src/game.js';

const card = (id, n = 1) => ({ id, uid: `${id}#${n}` });
const withHand = (...ids) => ({ ...game.newGame('medium'), hand: ids.map((id, i) => card(id, `h${i}`)) });
const play = (state, id) => game.playCard(state, state.hand.find((c) => c.id === id).uid);
const uids = (cards) => cards.map((c) => c.uid);

test('the deck has 100 cards with unique ids', () => {
  const { deck } = game.newGame();
  assert.equal(deck.length, 100);
  assert.equal(new Set(uids(deck)).size, 100);
  assert.equal(new Set(CARDS.map((c) => c.id)).size, CARDS.length);
});

test('every card is complete and has no unfilled size text', () => {
  for (const info of CARDS) {
    assert.ok(info.minutes || info.text || info.tell, info.id);
    if (info.lasts) assert.equal(info.lasts.length, 3, info.id);
    for (const text of [info.text, info.tell, info.cost?.task].filter(Boolean)) {
      for (const size of ['small', 'medium', 'large']) {
        assert.doesNotMatch(game.fill(text, size), /[{}|]|undefined/, info.id);
      }
    }
  }
});

test('fill picks the value for the game size', () => {
  assert.equal(game.fill('wait {1|2|3} of {a|b|c}', 'large'), 'wait 3 of c');
});

for (const question of QUESTIONS) {
  test(`${question.name} draws ${question.draw} and keeps ${question.keep}`, () => {
    let state = game.answerQuestion(game.newGame(), question.id);
    assert.equal(state.step.cards.length, question.draw);
    assert.equal(state.step.keep, question.keep);
    const chosen = uids(state.step.cards).slice(0, question.keep);
    assert.equal(game.keepCards(state, []), state, 'keeping too few is refused');
    state = game.keepCards(state, chosen);
    assert.deepEqual(uids(state.hand), chosen);
    assert.equal(state.discards.length, question.draw - question.keep);
    assert.equal(state.step, null);
  });
}

test('a full hand has to make room before the draw happens', () => {
  let state = withHand('time-1', 'time-1', 'time-1', 'time-1', 'time-1', 'time-1');
  state = game.answerQuestion(state, 'tentacles');
  assert.equal(state.step, null);
  assert.equal(game.roomNeeded(state), 2);
  assert.equal(game.answerQuestion(state, 'radar'), state, 'no second question while waiting');
  state = game.discardCard(state, state.hand[0].uid);
  assert.equal(game.roomNeeded(state), 1);
  state = game.discardCard(state, state.hand[0].uid);
  assert.equal(state.step.type, 'pick');
  assert.equal(state.step.cards.length, 4);
});

test('cancelling a draw keeps what was played and gives back the open tab', () => {
  let state = { ...withHand('tennyson', 'time-1', 'time-1', 'time-1', 'time-1', 'time-1'), extraDraws: 2 };
  state = game.answerQuestion(state, 'tentacles');
  assert.equal(state.extraDraws, 1);
  state = game.cancelDraw(game.dismiss(play(state, 'tennyson')));
  assert.equal(state.pending, null);
  assert.equal(state.extraDraws, 2);
  assert.equal(state.hand.length, 5);
  assert.equal(game.cancelDraw(state), state);
});

test('raising the hand limit makes room too', () => {
  let state = withHand('deep-pockets', 'time-1', 'time-1', 'time-1', 'time-1', 'time-1');
  state = play(game.answerQuestion(state, 'photo'), 'deep-pockets');
  assert.equal(state.handLimit, 7);
  state = game.keepCards(state, uids(state.step.cards));
  assert.equal(state.hand.length, 6);
  assert.equal(state.step.type, 'pick', 'the question draw follows');
  state = game.keepCards(state, uids(state.step.cards));
  assert.equal(state.hand.length, 7);
});

test('a curse played to make room is announced before the draw', () => {
  let state = withHand('tennyson', 'time-1', 'time-1', 'time-1', 'time-1', 'time-1');
  state = play(game.answerQuestion(state, 'photo'), 'tennyson');
  assert.equal(state.step, null);
  assert.equal(state.announce.id, 'tennyson');
  state = game.dismiss(state);
  assert.equal(state.announce, null);
  assert.equal(state.step.type, 'pick');
});

test('swaps discard first, then draw and keep everything', () => {
  let state = play(withHand('big-swap', 'time-1', 'time-2', 'time-3'), 'big-swap');
  assert.deepEqual(state.step, { type: 'pay', count: 2, only: null });
  state = game.payCards(state, [state.hand[0].uid, state.hand[1].uid]);
  assert.equal(state.step.cards.length, 3);
  assert.equal(state.step.keep, 3);
  state = game.keepCards(state, uids(state.step.cards));
  assert.equal(state.hand.length, 4);
  assert.equal(state.announce, null, 'swaps stay secret');
});

test('costs limited to one kind only accept that kind', () => {
  let state = withHand('round-trip', 'quick-swap', 'time-1');
  assert.equal(game.blockedReason(state, state.hand[0]), null);
  state = play(state, 'round-trip');
  const [swap, time] = state.hand;
  assert.equal(game.payCards(state, [swap.uid]), state);
  state = game.payCards(state, [time.uid]);
  assert.deepEqual(state.hand, [swap]);
  assert.equal(state.announce.id, 'round-trip');
});

test('every discard cost is blocked when the hand cannot pay it', () => {
  for (const info of CARDS.filter((c) => typeof c.cost?.discard === 'number')) {
    const state = withHand(info.id);
    assert.match(game.blockedReason(state, state.hand[0]), /^You need/, info.id);
    assert.equal(play(state, info.id), state, info.id);
  }
});

test('discarding the whole hand works even when nothing else is held', () => {
  let state = play(withHand('cold-trail', 'time-1', 'scramble'), 'cold-trail');
  assert.equal(state.hand.length, 0);
  assert.equal(state.discards.length, 3);
  state = play(withHand('cold-trail'), 'cold-trail');
  assert.equal(state.hand.length, 0);
  assert.equal(state.step, null);
});

test('copies join the hand but never the discard pile', () => {
  let state = play(withHand('carbon-copy', 'scramble'), 'carbon-copy');
  state = game.copyCard(state, state.hand[0].uid);
  assert.deepEqual(state.hand.map((c) => c.id), ['scramble', 'scramble']);
  assert.notEqual(state.hand[0].uid, state.hand[1].uid);
  state = game.discardCard(state, state.hand[1].uid);
  assert.deepEqual(state.discards.map((c) => c.id), ['carbon-copy']);
});

test('local knowledge makes exactly one question earn nothing', () => {
  let state = game.dismiss(play(withHand('local-knowledge'), 'local-knowledge'));
  state = game.answerQuestion(state, 'radar');
  assert.equal(state.step.type, 'free');
  state = game.answerQuestion(game.dismiss(state), 'radar');
  assert.equal(state.step.type, 'pick');
});

test('open tab adds two cards to exactly two questions', () => {
  let state = play(withHand('open-tab', 'time-1'), 'open-tab');
  state = game.dismiss(game.payCards(state, uids(state.hand)));
  const drawn = [];
  for (let i = 0; i < 3; i++) {
    state = game.answerQuestion(state, 'radar');
    drawn.push(state.step.cards.length);
    state = game.keepCards(state, [state.step.cards[0].uid]);
  }
  assert.deepEqual(drawn, [4, 4, 2]);
});

test('asking again costs a second, separate draw', () => {
  let state = game.answerQuestion(game.newGame(), 'matching', { times: 2 });
  state = game.keepCards(state, [state.step.cards[0].uid]);
  assert.equal(state.step.cards.length, 3, 'the second draw follows the first');
  state = game.keepCards(state, [state.step.cards[0].uid]);
  assert.equal(state.step, null);
  assert.equal(state.hand.length, 2);
});

test('a question by link can be answered once, or refused for no cards', () => {
  const ask = { id: 'abcdef', cat: 'radar', opt: '5', at: [50.7, -1.3], from: null, times: 1 };
  let state = game.receive(withHand('no-comment'), ask);
  const answered = game.answerIncoming(state);
  assert.equal(answered.step.cards.length, 2);
  assert.equal(game.receive({ ...answered, step: null }, ask).incoming, null);
  state = play(state, 'no-comment');
  assert.equal(state.incoming, null);
  assert.equal(state.step, null);
  assert.match(state.announce.uid, /^[a-z0-9]{6}$/);
  assert.equal(game.receive(state, ask).incoming, null);
});

test('a thermometer cannot be scrambled', () => {
  const ask = { id: 'abcdef', cat: 'thermometer', opt: '2', at: [50.7, -1.3], from: [50.7, -1.2], times: 1 };
  const state = game.receive(withHand('scramble'), ask);
  assert.equal(play(state, 'scramble'), state);
});

test('time bonuses cannot be played and add up by game size', () => {
  const state = withHand('time-1', 'time-5');
  assert.equal(play(state, 'time-1'), state);
  assert.equal(game.timeInHand({ ...state, size: 'small' }), 14);
  assert.equal(game.timeInHand({ ...state, size: 'large' }), 35);
});

test('discards are shuffled back in when the deck runs short', () => {
  const state = { ...game.newGame(), deck: [card('time-1')], discards: [card('time-2'), card('time-3')] };
  const next = game.answerQuestion(state, 'matching');
  assert.equal(next.step.cards.length, 3);
  assert.equal(next.step.cards[0].id, 'time-1');
  assert.equal(next.discards.length, 0);
});

test('an empty deck never strands the game', () => {
  let state = { ...game.newGame(), deck: [], discards: [] };
  state = game.answerQuestion(state, 'matching');
  assert.deepEqual(state.step, { type: 'pick', cards: [], keep: 0 });
  assert.equal(game.keepCards(state, []).step, null);
});

test('messages include the size and the typed detail', () => {
  const message = game.messageFor(game.newGame('large'), { id: 'street-spelling', note: 'PLANET' });
  assert.match(message, /^You’ve been cursed: Street spelling/);
  assert.match(message, /6 different signs/);
  assert.match(message, /My word: PLANET$/);
});

test('saves survive JSON and bad ones are rejected', () => {
  const state = game.answerQuestion(game.newGame(), 'matching');
  assert.ok(game.isValidSave(JSON.parse(JSON.stringify(state))));
  assert.ok(!game.isValidSave(null));
  assert.ok(!game.isValidSave({ ...state, version: 0 }));
  assert.ok(!game.isValidSave({ ...state, hand: [{ id: 'gone', uid: 'x' }] }));
});

test('a thousand random moves never lose or invent a card', () => {
  const pick = (list) => list[game.randomInt(list.length)];
  let state = game.newGame();
  for (let i = 0; i < 1000; i++) {
    const { step } = state;
    if (step?.type === 'pick') state = game.keepCards(state, uids(step.cards).slice(0, step.keep));
    else if (step?.type === 'pay') {
      const options = state.hand.filter((c) => !step.only || game.cardInfo(c).kind === step.only);
      state = game.payCards(state, uids(options).slice(0, step.count));
    } else if (step?.type === 'copy') state = game.copyCard(state, pick(state.hand).uid);
    else if (!game.canAct(state)) state = game.dismiss(state);
    else if (state.pending) state = game.discardCard(state, pick(state.hand).uid);
    else {
      const playable = state.hand.filter((c) => !game.blockedReason(state, c));
      if (playable.length && game.randomInt(2)) state = game.playCard(state, pick(playable).uid);
      else state = game.answerQuestion(state, pick(QUESTIONS).id);
    }
    const all = [...state.deck, ...state.hand, ...state.discards, ...(state.step?.cards ?? [])];
    assert.equal(all.filter((c) => !c.copy).length, 100, `move ${i}`);
    assert.equal(new Set(uids(all)).size, all.length, `move ${i}`);
    assert.ok(state.hand.length <= state.handLimit, `move ${i}`);
    assert.ok(game.isValidSave(state), `move ${i}`);
  }
});
