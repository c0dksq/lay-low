// Starts the game, switches between the three screens and handles everything they share.

import { SIZES } from './cards.js';
import { createHide } from './hide.js';
import { createSeek } from './seek.js';
import { HIDING_MINUTES } from './clock.js';
import { miles, onIsland } from './geo.js';
import { STOPS } from './island.js';
import { readLink, setupLink } from './links.js';
import { rulesPage } from './rules.js';
import { openStops, stopKey } from './seeker.js';
import { $, DAY_NAMES, escapeHtml, gameText, load, locate, save, SIZE_NAMES, stopBuses, stopLabel } from './ui.js';

const SETUP_KEY = 'lay-low-setup';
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

const app = {
  setup: load(SETUP_KEY, validSetup) ?? { side: null, size: 'medium', day: today() },
  base: `${location.origin}${location.pathname}`,
  view: null,
  sheet,
  render,
  toast,
  share,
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

function renderStart() {
  page.innerHTML = `<section class="envelope start" aria-labelledby="start-title"><div class="envelope__window">
    <h2 id="start-title">Who are you this round?</h2>
    ${waiting ? '<p class="envelope__note">Pick a side to open your message.</p>' : ''}
    <div class="sides">
      <button class="side" data-do="go" data-page="hide"><b>I’m hiding</b><span>Draw cards, answer questions, run the clock</span></button>
      <button class="side" data-do="go" data-page="seek"><b>We’re seeking</b><span>Ask questions and narrow down the map</span></button>
    </div>
    ${setupFields()}
    <div class="row"><button class="button" data-do="send-setup">Send setup to the others</button>
    <button class="button" data-do="go" data-page="rules">How to play</button></div>
  </div></section>`;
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
  $('setup').hidden = !sides[next];
  $('setup').querySelector('span').textContent = gameText(app.setup);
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
    key: 'setup',
    close: true,
    html: `<h2 id="sheet-title">Game setup</h2><p>Everyone has to choose the same, or your maps won’t match.</p>${setupFields()}
      <div class="sheet__actions"><button class="button button--main" data-do="close">Done</button>
      <button class="button" data-do="send-setup">Send setup to the others</button></div>`,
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

function receive(link) {
  if (link.type === 'setup') {
    changeSetup({ size: link.size, day: link.day });
    toast(`Set up for a ${gameText(app.setup).replace(/^./, (c) => c.toLowerCase())}.`);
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
  else if (/^#(ask|ans|play|setup)=/.test(hash)) toast('That link got cut short. Copy the whole message and paste it here instead.');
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
  if (target.id === 'size') changeSetup({ size: target.value });
  if (target.id === 'day') changeSetup({ day: Number(target.value) });
});

sheet.addEventListener('input', ({ target }) => {
  if (target.id === 'search') $('results').innerHTML = stopRows(target.value, app.view.near);
});

sheet.addEventListener('keydown', (event) => {
  // Chrome lets a second Escape close any dialog, so stop it at the key press.
  if (event.key === 'Escape') {
    event.preventDefault();
    if (sheet.dataset.close) app.open(null);
  } else if (event.key === 'Enter' && event.target.tagName === 'INPUT') side()?.enter(event.target);
});

sheet.addEventListener('cancel', (event) => {
  event.preventDefault();
  if (sheet.dataset.close) app.open(null);
});

window.addEventListener('hashchange', readAddress);
setInterval(() => side()?.tick(), 1000);

current = app.setup.side;
render();
readAddress();

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => { /* still works online */ });
