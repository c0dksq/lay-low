import assert from 'node:assert/strict';
import test from 'node:test';
import { LANDMARKS, OUTLINE, ROUTES, STATIONS, STOPS, TOWNS } from '../src/island.js';
import { miles, milesToShore, onIsland } from '../src/geo.js';
import { answerFor, answersTo, askProblem, CATEGORIES, questionText, routesNear } from '../src/questions.js';
import * as links from '../src/links.js';
import * as seek from '../src/seeker.js';
import * as clock from '../src/clock.js';

const NEWPORT = [50.6984, -1.2946];
const RYDE = [50.7326, -1.159];
const make = (cat, opt, at = NEWPORT, from = null) => ({ id: seek.newId(), cat, opt, at, from, times: 1 });
const stop = (name) => STOPS.find((s) => s.name === name);
const everyAsk = (at, from) => CATEGORIES.flatMap(({ id, options }) =>
  options.map((o) => make(id, o.id, at, id === 'thermometer' ? from : null)));

test('the island data is complete and in the right place', () => {
  assert.ok(STOPS.length > 500);
  assert.equal(STATIONS.length, 7);
  assert.equal(new Set(STOPS.map(seek.stopKey)).size, STOPS.length);
  for (const place of [...STOPS, ...STATIONS, ...TOWNS, ...LANDMARKS]) assert.ok(onIsland(place.at), place.name);
  for (const s of STOPS) assert.ok(s.routes.length, s.name);
  for (const r of ROUTES) assert.ok(r.runs.length, r.id);
  assert.ok(OUTLINE.length > 500);
});

test('distances match known ones', () => {
  assert.ok(Math.abs(miles(NEWPORT, RYDE) - 6.4) < 0.1);
  assert.ok(milesToShore(RYDE) < 0.15);
  assert.ok(milesToShore([50.6666, -1.2636]) > 2);
});

test('answers are right for places we know', () => {
  const sandown = stop('Sandown station');
  const shanklin = stop('Shanklin station');
  assert.equal(answerFor(make('radar', '8', NEWPORT), sandown), 'yes');
  assert.equal(answerFor(make('radar', '3', NEWPORT), sandown), 'no');
  assert.equal(answerFor(make('matching', 'station', sandown.at), shanklin), 'no');
  assert.equal(answerFor(make('matching', 'station', sandown.at), sandown), 'yes');
  assert.equal(answerFor(make('matching', 'half', NEWPORT), sandown), 'yes');
  assert.equal(answerFor(make('matching', 'half', [50.68, -1.5]), sandown), 'no');
  assert.equal(answerFor(make('measuring', 'station', NEWPORT), sandown), 'closer');
  assert.equal(answerFor(make('measuring', 'needles', NEWPORT), sandown), 'further');
  assert.equal(answerFor(make('thermometer', '5', RYDE, NEWPORT), stop('Ryde Esplanade station')), 'hotter');
  assert.equal(answerFor(make('thermometer', '5', NEWPORT, RYDE), stop('Ryde Esplanade station')), 'colder');
  const pier = answersTo(make('tentacles', 'landmark', RYDE)).find(({ text }) => text === 'Ryde Pier').key;
  assert.equal(answerFor(make('tentacles', 'landmark', RYDE), stop('Ryde Esplanade station')), pier);
  assert.equal(answerFor(make('tentacles', 'landmark', RYDE), stop('Chale Green') ?? { at: [50.6, -1.32], routes: [] }), 'none');
});

test('every question has words, and every answer is one the seekers can record', () => {
  const sample = STOPS.filter((_, i) => i % 9 === 0);
  for (const at of [NEWPORT, RYDE, [50.68, -1.52], [50.59, -1.29]]) {
    for (const question of everyAsk(at, [50.65, -1.2])) {
      assert.doesNotMatch(questionText(question), /undefined|null|NaN/);
      const keys = answersTo(question).map(({ key }) => key);
      for (const s of sample) assert.ok(keys.includes(answerFor(question, s)), `${question.cat} ${question.opt}`);
    }
  }
});

test('the hider’s true stop is never ruled out', () => {
  const open = seek.openStops(1);
  for (let round = 0; round < 25; round++) {
    const hidden = open[(round * 37) % open.length];
    let state = seek.newSearch();
    for (const question of everyAsk(open[(round * 101 + 7) % open.length].at, NEWPORT)) {
      state = seek.resolve(seek.ask(state, question), question, answerFor(question, hidden));
    }
    assert.ok(seek.remaining(state, 1).includes(hidden), hidden.name);
  }
});

test('clues narrow the map, and removing one opens it up again', () => {
  const question = make('radar', '3');
  let state = seek.resolve(seek.ask(seek.newSearch(), question), question, 'yes');
  const left = seek.remaining(state, 0);
  assert.ok(left.length > 20 && left.length < 200);
  assert.ok(left.every((s) => miles(s.at, NEWPORT) <= 3));
  state = seek.removeClue(state, question.id);
  assert.equal(seek.remaining(state, 0).length, seek.openStops(0).length);
});

test('only one question at a time, and a link works once', () => {
  const [a, b] = [make('radar', '3'), make('radar', '5')];
  let state = seek.ask(seek.newSearch(), a);
  assert.equal(seek.ask(state, b), state);
  state = seek.resolve(state, a, 'yes');
  assert.equal(state.pending, null);
  assert.equal(seek.resolve(state, a, 'no'), state);
  assert.equal(seek.ask(state, a), state);
  assert.equal(seek.resolve(state, b, 'hotter'), state, 'answers have to suit the question');
  assert.equal(seek.timesAsked(state, 'radar', '3'), 1);
});

test('a teammate can log an answer without having seen the question', () => {
  const question = make('measuring', 'shore');
  const state = seek.resolve(seek.newSearch(), question, 'closer');
  assert.equal(state.clues[0].answer, 'closer');
});

test('scrambling picks another question of the same kind that can be asked', () => {
  const question = make('matching', 'station', [50.59, -1.29]);
  for (let i = 0; i < 40; i++) {
    const asked = seek.ask(seek.newSearch(), question);
    const uid = seek.newId();
    const { pending } = seek.scramble(asked, seek.seeded(uid));
    assert.notEqual(pending.id, question.id, 'the hider has already set the first one aside');
    assert.deepEqual(seek.scramble(asked, seek.seeded(uid)).pending, pending, 'every phone gets the same one');
    assert.equal(pending.cat, 'matching');
    assert.notEqual(pending.opt, 'station');
    assert.equal(askProblem(pending), null);
  }
});

test('bus route questions need the seekers to be near that route', () => {
  assert.ok(routesNear(NEWPORT).includes('9'));
  assert.equal(askProblem(make('matching', 'bus-9')), null);
  assert.match(askProblem(make('matching', 'bus-24')), /at a stop/);
});

test('moving retires the old clues', () => {
  const question = make('radar', '0.25');
  let state = seek.resolve(seek.newSearch(), question, 'yes');
  state = seek.hiderMoved(seek.toggleCrossed(state, seek.stopKey(STOPS[0])));
  assert.equal(seek.remaining(state, 0).length, seek.openStops(0).length);
});

test('curses block questions until they’re done', () => {
  let state = seek.addCurse(seek.newSearch(), 'tennyson', '', 1, 'aaaaaa');
  state = seek.addCurse(state, 'island-time', '', 2);
  assert.deepEqual(seek.blockers(state).map(({ id }) => id), ['tennyson']);
  assert.equal(seek.blockers(seek.finishCurse(state, 'aaaaaa')).length, 0);
  assert.equal(seek.addCurse(state, 'scramble'), state);
});

test('links survive the trip through a chat message', () => {
  const base = 'https://example.com/lay-low/';
  for (const question of everyAsk(RYDE, NEWPORT)) {
    assert.deepEqual(links.readLink(`Hi!\n${links.askLink(base, question)}\nbye`), { type: 'ask', ask: question });
    const { key } = answersTo(question).at(-1);
    assert.deepEqual(links.readLink(links.answerLink(base, question, key)), { type: 'ans', ask: question, answer: key });
  }
  const play = { uid: 'abc234', id: 'street-spelling', note: 'sea, sand & #1 (it’s here!)' };
  assert.match(links.playLink(base, { ...play, note: '' }), /[a-z0-9]$/, 'chat apps drop trailing punctuation');
  assert.deepEqual(links.readLink(links.playLink(base, play)), { type: 'play', ...play });
  assert.deepEqual(links.readLink(links.setupLink(base, { size: 'large', day: 2 })), { type: 'setup', size: 'large', day: 2 });
});

test('broken or hostile links are ignored', () => {
  const good = links.askLink('', make('radar', '3'));
  for (const bad of [
    '', null, 'hello', '#ask=', '#ask=abcdef,radar', good.replace('radar', 'sonar'), good.replace(',3,', ',4,'),
    good.replace('50.6984', '51.5'), good.replace('50.6984', '1e1'), good.replace('50.6984', '<b>'), `${good},x`,
    good.replace(/1$/, '99'), '#ans=yes,abcdef', '#play=nope,,abc234', '#play=time-1,,abc234', '#play=tennyson,%E0%A4%A,abc234', '#play=tennyson,', '#play=tennyson,,abc234,x',
    '#setup=huge,1', '#setup=small,7', good.replace('radar', 'thermometer').replace(',3,', ',2,'),
  ]) assert.equal(links.readLink(bad), null, String(bad));
  assert.equal(links.readLink(`#play=tennyson,${'x'.repeat(500)},abc234`).note.length, 40);
});

test('searches survive JSON and bad ones are rejected', () => {
  const question = make('tentacles', 'town');
  const state = seek.addCurse(seek.ask(seek.newSearch(), question), 'tennyson');
  assert.ok(seek.isValidSearch(JSON.parse(JSON.stringify(state))));
  assert.ok(!seek.isValidSearch(null));
  assert.ok(!seek.isValidSearch({ ...state, clues: [{ cat: 'sonar' }] }));
});

test('the clock leaves out hiding time, pauses and moves', () => {
  const min = 60000;
  let c = clock.startClock('medium', 0);
  assert.equal(clock.phase(c, 59 * min), 'hiding');
  assert.equal(clock.elapsed(c, 59 * min), 0);
  assert.equal(clock.elapsed(c, 90 * min), 30 * min);
  c = clock.pause(c, 90 * min);
  assert.equal(clock.elapsed(c, 100 * min), 30 * min);
  c = clock.resume(c, 100 * min);
  assert.equal(clock.elapsed(c, 110 * min), 40 * min);
  c = clock.move(c, 45, 110 * min);
  assert.equal(clock.phase(c, 120 * min), 'moving');
  assert.equal(clock.elapsed(c, 120 * min), 40 * min);
  assert.equal(clock.elapsed(c, 155 * min), 40 * min);
  assert.equal(clock.elapsed(c, 165 * min), 50 * min);
  c = clock.found(c, 165 * min);
  assert.equal(clock.phase(c, 999 * min), 'found');
  assert.equal(clock.elapsed(c, 999 * min), 50 * min);
  assert.equal(clock.countText(3725000), '1:02:05');
  assert.equal(clock.spokenText(3725000), '1h 2m');
});

test('the offline copy includes every file the game needs', async () => {
  const { readdirSync, readFileSync } = await import('node:fs');
  const worker = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
  for (const folder of ['src', 'patterns']) {
    for (const file of readdirSync(new URL(`../${folder}`, import.meta.url))) {
      assert.ok(worker.includes(`'${folder}/${file}'`), `sw.js is missing ${folder}/${file}`);
    }
  }
});
