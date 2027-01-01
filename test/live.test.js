import assert from 'node:assert/strict';
import test from 'node:test';
import { createLive, isCode, isValidGame, showCode, tidyCode } from '../src/live.js';
import * as links from '../src/links.js';
import * as seek from '../src/seeker.js';
import { answerFor, askProblem, CATEGORIES } from '../src/questions.js';

// The same promises as supabase/setup.sql: one order, no repeats, null for no game.
function server() {
  const games = new Map();
  return {
    games,
    up: true,
    async call(name, { game, since, outbox } = {}) {
      await new Promise((done) => { setTimeout(done, 0); });
      if (!this.up) throw new TypeError('Failed to fetch');
      if (name === 'lay_low_create') {
        const code = `abcdefg${'hjkmnpqrstuvwxyz'[games.size]}`;
        games.set(code, []);
        return code;
      }
      const list = games.get(game);
      if (!list) return null;
      for (const { id, body } of outbox) if (!list.some((m) => m.id === id)) list.push({ n: list.length + 1, id, body, at: 5000 });
      return { now: 5000, messages: list.filter(({ n }) => n > since) };
    },
  };
}

function phone(host) {
  const device = { got: [], saved: null };
  device.live = createLive({
    load: () => (device.saved ? JSON.parse(device.saved) : null),
    save: (game) => { device.saved = JSON.stringify(game); },
    onMessages: (list) => device.got.push(...list),
    onStatus: () => {},
    call: (...args) => host.call(...args),
    hidden: () => true,
  });
  return device;
}

test('game codes can be typed in any sensible way', () => {
  assert.ok(isCode(tidyCode(' ABCD-efgh ')));
  assert.equal(showCode('abcdefgh'), 'abcd-efgh');
  for (const bad of ['', 'abc', 'abcdefghi', 'abcdefg1', 'abcdefgo']) assert.ok(!isCode(bad), bad);
  assert.ok(!isValidGame(null));
});

test('messages reach the other phone once, in order, marked with who sent them', async () => {
  const host = server();
  const [a, b] = [phone(host), phone(host)];
  const code = await a.live.create();
  assert.ok(await a.live.join(code, () => {}));
  assert.ok(await b.live.join(code, () => {}));
  await a.live.send('ask:aaaaaa', '#ask=1');
  await a.live.send('ask:aaaaaa', '#ask=1');
  await b.live.sync();
  await b.live.send('ans:aaaaaa', '#ans=1');
  await a.live.sync();
  for (const { got } of [a, b]) assert.deepEqual(got.map(({ body }) => body), ['#ask=1', '#ans=1']);
  assert.deepEqual(a.got.map(({ mine }) => mine), [true, false]);
  assert.deepEqual(b.got.map(({ mine }) => mine), [false, true]);
  assert.ok(Math.abs(a.got[0].at - Date.now()) < 1000, 'times are moved onto this phone’s clock');
  a.live.leave();
  b.live.leave();
});

test('messages sent without signal go out when it comes back', async () => {
  const host = server();
  const [a, b] = [phone(host), phone(host)];
  const code = await a.live.create();
  await a.live.join(code, () => {});
  await b.live.join(code, () => {});
  host.up = false;
  await a.live.send('ask:aaaaaa', '#ask=1', 'the whole message');
  assert.equal(a.live.status(), 'offline');
  assert.deepEqual(a.live.waiting().map(({ text }) => text), ['the whole message']);
  host.up = true;
  await a.live.sync();
  assert.equal(a.live.status(), 'live');
  assert.equal(a.live.waiting().length, 0);
  await b.live.sync();
  assert.equal(b.got.length, 1);
  a.live.leave();
  b.live.leave();
});

test('a message sent from a second tab isn’t lost while the first is checking in', async () => {
  const host = server();
  const first = phone(host);
  const second = createLive({
    load: () => JSON.parse(first.saved),
    save: (game) => { first.saved = JSON.stringify(game); },
    onMessages: () => {},
    onStatus: () => {},
    call: () => new Promise(() => {}), // this tab never gets its turn
    hidden: () => true,
  });
  const code = await first.live.create();
  await first.live.join(code, () => {});
  second.reload();
  const checking = first.live.sync();
  second.send('ask:aaaaaa', '#ask=1');
  await checking;
  assert.equal(JSON.parse(first.saved).outbox.length, 1);
  await first.live.sync();
  assert.equal(host.games.get(code).length, 1);
  first.live.leave();
});

test('a wrong code is refused, and a deleted game falls back to chat links', async () => {
  const host = server();
  const a = phone(host);
  assert.equal(await a.live.join('abcdefgh', () => assert.fail('nothing should be cleared')), false);
  assert.equal(a.live.on(), false);
  const code = await a.live.create();
  await a.live.join(code, () => {});
  host.games.clear();
  await a.live.sync();
  assert.equal(a.live.status(), 'over');
  assert.equal(a.live.on(), false);
});

test('live-only messages are read, and can’t be slipped into a chat link', () => {
  assert.deepEqual(links.readMessage(links.doneLink('abc234')), { type: 'done', uid: 'abc234' });
  assert.deepEqual(links.readMessage(links.dropLink('abc234')), { type: 'drop', id: 'abc234' });
  assert.deepEqual(links.readMessage(links.roundLink('abc234')), { type: 'round', id: 'abc234' });
  for (const bad of ['#round=abc234', '#drop=abc234', '#done=abc234', '#game=nope']) assert.equal(links.readLink(bad), null);
  for (const bad of ['', '#', '#constructor=a', '#toString=a', '#round=ABC', 'x #round=abc234', '#drop=abc234,1']) assert.equal(links.readMessage(bad), null, bad);
  assert.deepEqual(links.readLink(`Join: ${links.gameLink('https://x.test/', 'abcdefgh')}\nOr type it`), { type: 'game', code: 'abcdefgh' });
});

// Several seekers act at random with messages in flight, and everyone has to end up agreeing.
test('every phone ends up with the same notebook, whatever order things happen in', () => {
  const open = seek.openStops(0);
  for (let run = 0; run < 60; run++) {
    const random = seek.seeded(`run ${run}`);
    const hidden = open[random(open.length)];
    const settings = { size: 'medium', day: 0, live: true };
    const stream = [];
    const phones = Array.from({ length: 3 }, () => ({ state: seek.newSearch(), read: 0, outbox: [], mine: new Set() }));
    const hider = { state: seek.newSearch(), read: 0, outbox: [], mine: new Set(), answered: new Set() };
    const all = [...phones, hider];
    const post = (who, id, body) => { who.outbox.push({ id, body }); who.mine.add(id); };
    const flush = (who) => {
      for (const message of who.outbox.splice(0)) if (!stream.some(({ id }) => id === message.id)) stream.push(message);
    };
    const catchUp = (who, limit = Infinity) => {
      for (let i = 0; i < limit && who.read < stream.length; i++) {
        const { id, body } = stream[who.read++];
        const result = seek.take(who.state, links.readMessage(body), { ...settings, at: who.read, mine: who.mine.has(id) });
        who.state = result.state;
        if (result.post) post(who, `ask:${result.post.id}`, links.askLink('', result.post));
      }
    };
    for (let turn = 0; turn < 120; turn++) {
      const who = phones[random(3)];
      const act = random(9);
      if (act < 3) catchUp(who, 1 + random(3));
      else if (act < 5) flush(all[random(4)]);
      else if (act === 5 && !who.state.pending) {
        const { id: cat, options } = CATEGORIES[random(CATEGORIES.length)];
        const question = { id: seek.newId(random), cat, opt: options[random(options.length)].id, at: open[random(open.length)].at, from: cat === 'thermometer' ? open[random(open.length)].at : null, times: 1 };
        if (!askProblem(question)) {
          who.state = seek.ask(who.state, question, 0);
          post(who, `ask:${question.id}`, links.askLink('', question));
        }
      } else if (act === 6 && random(4) === 0 && who.state.pending) {
        post(who, `drop:${who.state.pending.id}`, links.dropLink(who.state.pending.id));
      } else if (act === 7 && random(25) === 0) {
        const id = seek.newId(random);
        post(who, `round:${id}`, links.roundLink(id));
      } else {
        catchUp(hider);
        const { pending } = hider.state;
        if (pending?.sent && !hider.answered.has(pending.id)) {
          hider.answered.add(pending.id);
          const uid = seek.newId(random);
          const choice = random(6);
          if (choice === 0) post(hider, `play:${uid}`, links.playLink('', { uid, id: 'no-comment' }));
          else if (choice === 1 && pending.cat !== 'thermometer') post(hider, `play:${uid}`, links.playLink('', { uid, id: 'scramble' }));
          else post(hider, `ans:${pending.id}`, links.answerLink('', pending, answerFor(pending, hidden)));
        } else if (random(6) === 0) {
          const uid = seek.newId(random);
          post(hider, `play:${uid}`, links.playLink('', { uid, id: random(4) ? 'tennyson' : 'slip-away' }));
        }
      }
    }
    for (let i = 0; i < 6; i++) for (const who of all) { flush(who); catchUp(who); }
    const late = { state: seek.newSearch(), read: 0, outbox: [], mine: new Set() };
    catchUp(late);
    assert.ok(late.outbox.every(({ id }) => stream.some((m) => m.id === id)), 'joining late sends nothing new');
    for (const who of [...phones, late]) {
      const { pending, clues, curses, hold } = who.state;
      const wanted = hider.state;
      assert.deepEqual({ pending, clues, curses, hold }, { pending: wanted.pending, clues: wanted.clues, curses: wanted.curses, hold: wanted.hold }, `run ${run}`);
    }
    const current = { ...hider.state, clues: hider.state.clues.filter(({ old }) => !old) };
    assert.ok(seek.remaining(current, 0).includes(hidden), 'the true stop is never ruled out');
  }
});

test('a phone that reads the same messages twice is none the worse', () => {
  const at = [50.6984, -1.2946];
  const first = { id: 'aaaaaa', cat: 'radar', opt: '5', at, from: null, times: 1 };
  const second = { ...first, id: 'bbbbbb', opt: '3' };
  const bodies = [
    links.askLink('', first), links.askLink('', second), links.answerLink('', first, 'yes'),
    links.playLink('', { uid: 'cccccc', id: 'tennyson' }), links.doneLink('cccccc'),
  ];
  const read = (state) => bodies.reduce((s, body, i) => seek.take(s, links.readMessage(body), { size: 'medium', day: 0, live: true, at: i }).state, state);
  const once = read(seek.newSearch());
  assert.equal(once.pending, null, 'the second question was asked while the first was open');
  assert.equal(once.clues.length, 1);
  assert.ok(once.curses[0].done);
  assert.deepEqual(read(once), once);
});
