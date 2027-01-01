// Starts the game, switches between the three screens and handles everything they share.

import { SIZES } from './cards.js';
import { createHide } from './hide.js';
import { createSeek } from './seek.js';
import { HIDING_MINUTES } from './clock.js';
import { miles, onIsland } from './geo.js';
import { STOPS } from './island.js';
import { gameLink, readLink, readMessage, setupLink } from './links.js';
import { canGoLive, createLive, isCode, isValidGame, showCode, tidyCode } from './live.js';
import { newId } from './game.js';
import { rulesPage } from './rules.js';
import { openStops, stopKey } from './seeker.js';
import { $, DAY_NAMES, escapeHtml, gameText, load, locate, save, SIZE_NAMES, stopBuses, stopLabel } from './ui.js';

const SETUP_KEY = 'lay-low-setup';
const LIVE_KEY = 'lay-low-live';
const PAGES = ['hide', 'seek', 'rules'];

const today = () => ({ 0: 2, 6: 1 }[new Date().getDay()] ?? 0);
const validSetup = (s) => SIZES.includes(s?.size) && [0, 1, 2].includes(s.day) && (s.side === null || PAGES.includes(s.side));

const page = $('page');
const sheet = $('sheet');
const toastBox = $('toast');

let shownPage = '';
let shownSheet = '';
let current = null; // the page on screen: start, hide, seek or rules
let waiting = null; // a link opened before the player has picked a side

const live = createLive({
  load: () => (canGoLive ? load(LIVE_KEY, isValidGame) : null),
  save: (game) => save(LIVE_KEY, game),
  onMessages: takeMessages,
  onStatus: () => { renderBar(); renderSheet(); },
});

const app = {
  live,
  setup: load(SETUP_KEY, validSetup) ?? { side: null, size: 'medium', day: today() },
  base: `${location.origin}${location.pathname}`,
  view: null,
  sheet,
  render,
  toast,
  share,
  // Sends a whole message: straight to everyone in a live game, or through the chat.
  send(id, text, then) {
    if (!live.on()) return share(text, then);
    then();
    return app.post(id, text.slice(text.lastIndexOf('#')), text);
  },
  // Sends something only live games need. `text` is the chat version, if it has one.
  async post(id, body, text) {
    if (!live.on()) return;
    await live.send(id, body, text);
    if (live.status() === 'offline') toast('No signal. It’ll send by itself when you’re back.');
  },
  open(view) {
    app.view = view;
    renderSheet();
  },
};
const sides = { hide: createHide(app), seek: createSeek(app) };
const side = () => sides[current];

// Pages ---------------------------------------------------------------------

const pick = (name, options, chosen) => `<select id="${name}">${options.map(([value, text]) =>
  `<option value="${value}" ${String(value) === String(chosen) ? 'selected' : ''}>${text}</option>`).join('')}</select>`;

const setupFields = () => `<div class="setup">
  <label class="field">Game length ${pick('size', SIZES.map((s) => [s, `${SIZE_NAMES[s]}, ${HIDING_MINUTES[s]} minutes to hide`]), app.setup.size)}</label>
  <label class="field">Day you’re playing ${pick('day', DAY_NAMES.map((name, i) => [i, name]), app.setup.day)}</label>
</div>`;

const STATUS = {
  live: 'Live', connecting: 'Connecting', offline: 'No signal', over: 'Live game ended',
};
const statusWords = {
  live: 'You’re connected. Messages arrive by themselves while this page is open.',
  connecting: 'Connecting to the others.',
  offline: 'There’s no signal. Anything you send waits here and goes out when you’re back.',
  over: 'This game is over or full. Messages go through your group chat again.',
};

function liveBlock() {
  if (!canGoLive) return '';
  if (live.game()) {
    return `<div class="where"><p><b>Live game ${showCode(live.game().code)}</b><br>${statusWords[live.status()] ?? ''}</p>
      <button class="button" data-do="live">Open</button></div>`;
  }
  return `<div class="golive"><h3>Play live</h3>
    <p>Questions, answers and curses appear on everyone’s phone by themselves.</p>
    <div class="row"><button class="button" data-do="live-start">Start a live game</button>
    <button class="button" data-do="live-code">Enter a code</button></div></div>`;
}

function renderStart() {
  page.innerHTML = `<section class="envelope start" aria-labelledby="start-title"><div class="envelope__window">
    <h2 id="start-title">Who are you this round?</h2>
    ${waiting ? '<p class="envelope__note">Pick a side to open your message.</p>' : ''}
    <div class="sides">
      <button class="side" data-do="go" data-page="hide"><b>I’m hiding</b><span>Draw cards, answer questions, run the clock</span></button>
      <button class="side" data-do="go" data-page="seek"><b>We’re seeking</b><span>Ask questions and narrow down the map</span></button>
    </div>
    ${setupFields()}
    ${liveBlock()}
    <div class="row">${live.on() ? '' : '<button class="button" data-do="send-setup">Send setup to the others</button>'}
    <button class="button" data-do="go" data-page="rules">How to play</button></div>
  </div></section>`;
}

function renderBar() {
  $('setup').hidden = !side();
  $('setup').querySelector('span').textContent = gameText(app.setup);
  $('live').hidden = !live.game();
  $('live').dataset.status = live.status();
  const waiting = live.waiting().length;
  $('live').textContent = `${STATUS[live.status()] ?? ''}${waiting && live.status() === 'offline' ? `, ${waiting} to send` : ''}`;
}

function render() {
  const next = current ?? 'start';
  if (next !== shownPage) {
    shownPage = next;
    if (sides[next]) sides[next].mount(page);
    window.scrollTo(0, 0);
  }
  for (const link of document.querySelectorAll('.top__nav button')) {
    if (link.dataset.page === next) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  renderBar();
  if (next === 'start') renderStart();
  else if (next === 'rules') page.innerHTML = rulesPage(app.setup);
  else sides[next].render();
  renderSheet();
}

function go(target) {
  current = target;
  app.view = null;
  if (target !== 'rules') {
    app.setup = { ...app.setup, side: target };
    save(SETUP_KEY, app.setup);
  }
  if (target === 'hide' && live.on()) sides.hide.offer(sides.seek.question());
  render();
  if (waiting && sides[target]) {
    const link = waiting;
    waiting = null;
    sides[target].receive(link);
  }
}

// Sheets --------------------------------------------------------------------

function stopRows(search, near) {
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  let list = app.view.day === null ? STOPS : openStops(app.view.day);
  list = list.filter((stop) => words.every((word) => `${stop.name} ${stop.place}`.toLowerCase().includes(word)));
  if (near) list = [...list].sort((a, b) => miles(a.at, near) - miles(b.at, near));
  const rows = list.slice(0, 25).map((stop) => `<li><button class="option" data-do="pick-stop" data-key="${escapeHtml(stopKey(stop))}">
    <b>${stopLabel(stop)}</b><span>${near ? `${miles(stop.at, near).toFixed(1)} miles away. ` : ''}${stopBuses(stop, app.view.day ?? app.setup.day)}</span></button></li>`);
  if (!rows.length) return '<li>No stops match that. Try the village or the road name.</li>';
  return rows.join('') + (list.length > 25 ? `<li>${list.length - 25} more. Keep typing to narrow it down.</li>` : '');
}

const shared = {
  stops: ({ title }) => ({
    key: `stops ${title}`,
    close: true,
    html: `<h2 id="sheet-title">${title}</h2>
      <div class="row"><button class="button button--main" data-do="locate">Use my location</button></div>
      <label class="field">Or search for a stop <input id="search" type="search" autocomplete="off" placeholder="Stop, village or station"></label>
      <ul class="options" id="results">${stopRows('', null)}</ul>
      <div class="sheet__actions"><button class="button" data-do="close">Back</button></div>`,
  }),
  paste: () => ({
    key: 'paste',
    close: true,
    html: `<h2 id="sheet-title">Paste a message</h2>
      <label class="field">Copy the whole message from your group chat <textarea id="pasted" rows="5"></textarea></label>
      <div class="sheet__actions"><button class="button button--main" data-do="read-paste">Open message</button>
      <button class="button" data-do="close">Back</button></div>`,
  }),
  copy: ({ text }) => ({
    key: 'copy',
    close: true,
    html: `<h2 id="sheet-title">Copy this message</h2>
      <p>Select it all, copy it, and paste it into your group chat.</p>
      <p class="message message--all">${escapeHtml(text)}</p>
      <div class="sheet__actions"><button class="button button--main" data-do="copied">I’ve sent it</button>
      <button class="button" data-do="close">Back</button></div>`,
  }),
  setup: () => ({
    key: `setup ${live.game()?.code} ${live.status()}`,
    close: true,
    html: `<h2 id="sheet-title">Game setup</h2><p>Everyone has to choose the same, or your maps won’t match.${live.on() ? ' Changes here reach everyone in your live game.' : ''}</p>${setupFields()}${liveBlock()}
      <div class="sheet__actions"><button class="button button--main" data-do="close">Done</button>
      ${live.on() ? '' : '<button class="button" data-do="send-setup">Send setup to the others</button>'}</div>`,
  }),
  live() {
    const game = live.game();
    if (!game) return null;
    const unsent = live.waiting().length;
    return {
      key: `live ${game.code} ${live.status()} ${unsent}`,
      close: true,
      html: `<h2 id="sheet-title">Your live game</h2>
        <p class="code">${showCode(game.code)}</p>
        <p>${statusWords[live.status()] ?? ''}</p>
        ${unsent ? `<p class="blocked">${unsent === 1 ? '1 message is' : `${unsent} messages are`} waiting to send.</p>` : ''}
        <div class="sheet__actions">
          ${live.on() ? '<button class="button button--main" data-do="invite">Invite the others</button>' : ''}
          ${unsent ? '<button class="button" data-do="send-waiting">Send by chat or text instead</button>' : ''}
          <button class="button" data-do="live-leave">Leave this game</button>
          <button class="button" data-do="close">Back</button>
        </div>`,
    };
  },
  code: () => ({
    key: 'code',
    close: true,
    html: `<h2 id="sheet-title">Enter a game code</h2>
      <label class="field">The 8 letters and numbers in your invite
        <input id="code" autocomplete="off" autocapitalize="none" spellcheck="false" maxlength="12" placeholder="abcd-efgh"></label>
      <div class="sheet__actions"><button class="button button--main" data-do="read-code">Continue</button>
      <button class="button" data-do="close">Back</button></div>`,
  }),
  join: ({ code }) => ({
    key: `join ${code}`,
    close: true,
    html: `<h2 id="sheet-title">Join this live game?</h2>
      <p class="code">${showCode(code)}</p>
      ${live.game() ? '<p>You’ll leave the live game you’re in now.</p>' : ''}
      ${sides.seek.hasNotes() ? '<p>The seekers’ questions and answers saved on this phone will be replaced by the ones in the game. A hider’s cards and clock stay as they are.</p>' : ''}
      <div class="sheet__actions"><button class="button button--main" data-do="live-join" data-code="${code}">Join game</button>
      <button class="button" data-do="close">Back</button></div>`,
  }),
};

function renderSheet() {
  const type = app.view?.type;
  const content = (type === 'copy' && shared.copy(app.view)) || side()?.sheet() || (shared[type] && shared[type](app.view)) || null;
  if (!content) {
    app.view = null;
    shownSheet = '';
    if (sheet.open) sheet.close();
    return;
  }
  sheet.dataset.close = content.close ? 'yes' : '';
  if (content.key !== shownSheet) {
    sheet.innerHTML = content.html;
    sheet.scrollTop = 0;
    shownSheet = content.key;
  }
  if (!sheet.open) sheet.showModal();
  content.after?.();
}

// Messages ------------------------------------------------------------------

let toastTimer;
function toast(text) {
  // A modal dialog covers the page, so the toast has to live inside it.
  (sheet.open ? sheet : document.body).append(toastBox);
  toastBox.textContent = text;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toastBox.textContent = ''; }, 4500);
}

const shortGame = (setup) => gameText(setup).replace(/^./, (c) => c.toLowerCase());

// Hands a message to the phone's share menu, or the clipboard. `then` runs once it has gone.
async function share(text, then) {
  try {
    if (navigator.share) await navigator.share({ text });
    else {
      await navigator.clipboard.writeText(text);
      toast('Copied. Paste it into your group chat.');
    }
  } catch (error) {
    if (error.name !== 'AbortError') app.open({ type: 'copy', text, then });
    return;
  }
  then();
}

// Live messages, oldest first. The seekers' notes are kept on every phone, so the
// hider's knows which question is open, and a player can change sides.
function takeMessages(messages) {
  let news = '';
  const hiding = app.setup.side === 'hide';
  for (const { body, at, mine } of messages) {
    const link = readMessage(body);
    if (!link) continue;
    let text = '';
    if (link.type === 'setup') {
      if (link.size !== app.setup.size || link.day !== app.setup.day) text = `The game is now a ${shortGame(link)}.`;
      app.setup = { ...app.setup, size: link.size, day: link.day };
      save(SETUP_KEY, app.setup);
    } else {
      text = sides.seek.take(link, { at, mine });
      if (hiding) {
        if (link.type === 'drop') text = sides.hide.callOff(link.id) ? 'The seekers took that question back.' : '';
        else if (link.type === 'round') sides.hide.callOff(null);
        else if (link.type !== 'done') text = '';
      }
    }
    if (!mine) news = text || news;
  }
  if (hiding && sides.hide.offer(sides.seek.question())) {
    news = 'The seekers have asked you a question.';
    navigator.vibrate?.(200);
  }
  if (current !== 'rules') render();
  if (news) toast(news);
}

async function startLive() {
  toast('Starting a live game…');
  try {
    const code = await live.create();
    if (await enterGame(code)) {
      await app.post(`setup:${newId()}`, setupLink('', app.setup));
      app.open({ type: 'live' });
    }
  } catch {
    toast('Couldn’t reach the live server. Try again, or play with chat links.');
  }
}

async function enterGame(code) {
  const found = await live.join(code, () => sides.seek.clear());
  if (!found) toast('There’s no live game with that code. Check it and try again.');
  else toast('You’re in. Everyone’s phones will keep up with each other.');
  render();
  return found;
}

async function joinLive(code) {
  toast('Joining…');
  try {
    if (await enterGame(code)) app.open(null);
  } catch {
    toast('Couldn’t reach the live server. Try again when you have signal.');
  }
}

function offerGame(code) {
  if (!canGoLive) toast('Live games aren’t set up on this site yet.');
  else if (live.on() && live.game().code === code) toast('You’re already in that game.');
  else app.open({ type: 'join', code });
}

function receive(link) {
  if (link.type === 'game') offerGame(link.code);
  else if (link.type === 'setup') {
    changeSetup({ size: link.size, day: link.day });
    toast(`Set up for a ${shortGame(app.setup)}.`);
  } else if (side()) side().receive(link);
  else if (app.setup.side) {
    current = app.setup.side;
    render();
    side().receive(link);
  } else {
    waiting = link;
    render();
  }
}

function changeSetup(changes) {
  app.setup = { ...app.setup, ...changes };
  save(SETUP_KEY, app.setup);
  render();
}

function readAddress() {
  const { hash } = location;
  const link = readLink(hash);
  // Clear it so a refresh or the back button doesn't open the same message twice.
  if (location.hash) window.history.replaceState(null, '', location.pathname + location.search);
  if (link) receive(link);
  else if (/^#(ask|ans|play|setup|game)=/.test(hash)) toast('That link got cut short. Copy the whole message and paste it here instead.');
}

async function useLocation() {
  const { view } = app;
  toast('Finding you…');
  try {
    const at = await locate();
    if (app.view !== view) return;
    if (!onIsland(at)) throw new Error('You don’t seem to be on the Island. Choose a stop instead.');
    toast('Found you.');
    if (view.at) view.at(at);
    else {
      view.near = at;
      $('results').innerHTML = stopRows($('search').value, at);
    }
  } catch (error) {
    toast(error.message);
  }
}

function readCode() {
  const code = tidyCode($('code').value);
  if (isCode(code)) offerGame(code);
  else toast('That code doesn’t look right. It has 8 letters and numbers.');
}

function chooseSetup(changes) {
  changeSetup(changes);
  app.post(`setup:${newId()}`, setupLink('', app.setup));
}

// Events --------------------------------------------------------------------

const actions = {
  go: ({ page: target }) => go(target),
  close: () => app.open(null),
  setup: () => app.open({ type: 'setup' }),
  paste: () => app.open({ type: 'paste' }),
  'send-setup': () => share(`We’re playing Lay Low. ${gameText(app.setup)}. Tap to set up your phone: ${setupLink(app.base, app.setup)}`, () => {}),
  'read-paste': () => {
    const link = readLink($('pasted').value);
    if (!link) {
      toast('There’s no Lay Low link in that. Copy the whole message, including the link.');
      return;
    }
    app.open(null);
    toast('');
    receive(link);
  },
  live: () => app.open({ type: 'live' }),
  'live-start': startLive,
  'live-code': () => app.open({ type: 'code' }),
  'read-code': readCode,
  'live-join': ({ code }) => joinLive(code),
  'live-leave': () => {
    live.leave();
    app.view = null;
    render();
    toast('You’ve left. Messages go through your group chat again.');
  },
  invite: () => share(`Join our live game of Lay Low: ${gameLink(app.base, live.game().code)}\nOr open the site and enter the code ${showCode(live.game().code)}.`, () => {}),
  'send-waiting': () => share(live.waiting().filter(({ text, body }) => text !== body).map(({ text }) => text).join('\n\n') || live.waiting().map(({ body }) => app.base + body).join('\n'), () => {}),
  copied: () => {
    const { then } = app.view;
    app.open(null);
    then();
  },
  locate: useLocation,
  'pick-stop': ({ key }) => app.view.pick(key),
  jump: ({ id }) => {
    const heading = document.querySelector(`#rules-${id} h2`);
    heading.scrollIntoView();
    heading.focus({ preventScroll: true });
  },
};

document.addEventListener('click', (event) => {
  const button = event.target.closest('[data-do]');
  if (button) (side()?.actions[button.dataset.do] ?? actions[button.dataset.do])(button.dataset);
  else if (event.target === sheet && sheet.dataset.close) app.open(null);
});

document.addEventListener('change', ({ target }) => {
  if (target.id === 'size') chooseSetup({ size: target.value });
  if (target.id === 'day') chooseSetup({ day: Number(target.value) });
});

sheet.addEventListener('input', ({ target }) => {
  if (target.id === 'search') $('results').innerHTML = stopRows(target.value, app.view.near);
});

sheet.addEventListener('keydown', (event) => {
  // Chrome lets a second Escape close any dialog, so stop it at the key press.
  if (event.key === 'Escape') {
    event.preventDefault();
    if (sheet.dataset.close) app.open(null);
  } else if (event.key === 'Enter' && event.target.tagName === 'INPUT') {
    if (event.target.id === 'code') readCode();
    else side()?.enter(event.target);
  }
});

sheet.addEventListener('cancel', (event) => {
  event.preventDefault();
  if (sheet.dataset.close) app.open(null);
});

window.addEventListener('hashchange', readAddress);
window.addEventListener('online', () => live.sync());
document.addEventListener('visibilitychange', () => { if (!document.hidden) live.sync(); });

// A chat link opens a second tab. This keeps the first one from falling behind.
window.addEventListener('storage', ({ key }) => {
  if (key === LIVE_KEY) live.reload();
  else if (key === SETUP_KEY) app.setup = { ...(load(SETUP_KEY, validSetup) ?? app.setup), side: app.setup.side };
  else if (key?.startsWith('lay-low')) Object.values(sides).forEach((one) => one.reload());
  else return;
  if (current !== 'rules') render();
});
setInterval(() => side()?.tick(), 1000);

current = app.setup.side;
render();
readAddress();
if (live.on()) live.sync();

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => { /* still works online */ });
