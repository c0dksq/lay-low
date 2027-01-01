// Draws the game state and turns taps into calls to game.js.

import { QUESTIONS, SIZES } from './cards.js';
import * as game from './game.js';

const SAVE_KEY = 'lay-low';
const UNDO_LIMIT = 30;

const $ = (id) => document.getElementById(id);
const sheet = $('sheet');
const toastBox = $('toast');

let { state, history } = load();
let view = null; // a sheet the hider opened: { type: 'card', uid } | { type: 'log' } | { type: 'new' }
let selected = []; // uids chosen in the open sheet, oldest first
let shownSheet = ''; // which sheet is on screen, so it only animates when it changes

// Saving ------------------------------------------------------------------

function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(SAVE_KEY));
    if (game.isValidSave(saved?.state)) {
      return { state: saved.state, history: (saved.history ?? []).filter(game.isValidSave) };
    }
  } catch { /* unreadable save: start fresh */ }
  return { state: game.newGame(), history: [] };
}

function save() {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify({ state, history }));
  } catch { /* storage is full or blocked: the game still works until the tab closes */ }
}

function commit(next, { undoable = true } = {}) {
  if (next === state) return;
  if (undoable) history = [...history, state].slice(-UNDO_LIMIT);
  state = next;
  view = null;
  save();
  render();
}

function undo() {
  if (!history.length) return;
  state = { ...history.at(-1), size: state.size };
  history = history.slice(0, -1);
  view = null;
  save();
  render();
}

// Pieces ------------------------------------------------------------------

const escapeHtml = (text) => String(text).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const fill = (text) => game.fill(text, state.size);
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const KIND_NAMES = { time: 'Time bonus', power: 'Powerup', curse: 'Curse' };
const COST_NAMES = { power: 'powerup', time: 'time bonus' };

const minutes = (info) => info.minutes[SIZES.indexOf(state.size)];
const title = (info) => (info.minutes ? `+${minutes(info)} min` : info.name);

function summary(info) {
  if (info.minutes) return `Adds ${minutes(info)} minutes to your time if you’re holding it when you’re found.`;
  return fill(info.text ?? info.tell);
}

function costText({ cost }) {
  if (!cost) return '';
  const parts = [];
  if (cost.discard === 'hand') parts.push('Discard the rest of your hand.');
  else if (cost.discard === 1) parts.push(`Discard 1 other ${COST_NAMES[cost.only] ?? 'card'}.`);
  else if (cost.discard) parts.push(`Discard ${cost.discard} other cards.`);
  if (cost.task) parts.push(fill(cost.task));
  return parts.join(' ');
}

function smallCard(card) {
  const info = game.cardInfo(card);
  const face = info.minutes
    ? `<span class="card__minutes">${minutes(info)}</span><span class="card__unit">min</span>`
    : `<span class="card__name">${info.name}</span>`;
  return `<li><button class="card ink-${info.kind}" data-do="open" data-uid="${card.uid}">
    <span class="card__band tint"></span>
    <span class="card__face">${face}</span>
    <span class="card__kind">${KIND_NAMES[info.kind]}</span>
  </button></li>`;
}

function ticketBody(info) {
  const cost = costText(info);
  return `<span class="ticket__band tint"></span>
    <span class="ticket__text">
      <span class="ticket__kind">${KIND_NAMES[info.kind]}</span>
      <span class="ticket__name">${title(info)}</span>
      <span class="ticket__rule">${summary(info)}</span>
      ${cost ? `<span class="ticket__cost"><b>To play:</b> ${cost}</span>` : ''}
    </span>`;
}

function choices(cards, { locked = false, reveal = false } = {}) {
  const items = cards.map((card, i) => {
    const info = game.cardInfo(card);
    const body = ticketBody(info);
    const ticket = locked
      ? `<div class="ticket ink-${info.kind}">${body}</div>`
      : `<button class="ticket ink-${info.kind}" data-do="choose" data-uid="${card.uid}" aria-pressed="false">${body}</button>`;
    return `<li class="${reveal ? 'reveal' : ''}" style="--i:${i}">${ticket}</li>`;
  });
  return `<ul class="tickets">${items.join('')}</ul>`;
}

// The page ----------------------------------------------------------------

function renderAsk() {
  const room = game.roomNeeded(state);
  if (room > 0) {
    $('ask').innerHTML = `
      <h2 id="ask-title">Make room first</h2>
      <p class="envelope__note">Your hand is too full for this draw. Play or discard ${plural(room, 'card')} to continue.</p>
      <div class="row"><button class="button" data-do="cancel">Cancel draw</button></div>`;
    return;
  }
  const notes = [];
  if (state.freeQuestions) notes.push('Local knowledge is active: their next question earns you no cards.');
  if (state.extraDraws) notes.push(`Open tab is active: 2 extra cards for the next ${plural(state.extraDraws, 'question')}.`);
  $('ask').innerHTML = `
    <h2 id="ask-title">Which question did you answer?</h2>
    ${notes.map((note) => `<p class="envelope__note">${note}</p>`).join('')}
    <div class="questions">
      ${QUESTIONS.map(({ id, name, draw, keep }) => `
        <button class="question" data-do="answer" data-id="${id}">
          <span class="question__name">${name}</span>
          <span class="question__deal">Draw ${draw}, keep ${keep}</span>
        </button>`).join('')}
    </div>
    <p class="envelope__count">${plural(state.deck.length, 'card')} left in the deck</p>`;
}

function renderHand() {
  const { hand, handLimit } = state;
  const time = game.timeInHand(state);
  const empty = Math.max(0, handLimit - hand.length);
  $('hand').innerHTML = `
    <div class="hand__head">
      <h2 id="hand-title">Your hand</h2>
      <p>${hand.length} of ${handLimit} cards${time ? `, worth <b>${time} minutes</b>` : ''}</p>
    </div>
    <ul class="cards">
      ${hand.map(smallCard).join('')}
      ${'<li class="slot tint" aria-hidden="true"></li>'.repeat(empty)}
    </ul>
    <div class="row row--even">
      <button class="button" data-do="undo" ${history.length ? '' : 'disabled'}>Undo</button>
      <button class="button" data-do="log">Played cards</button>
      <button class="button" data-do="new">New game</button>
    </div>`;
}

// Sheets ------------------------------------------------------------------

// Each returns { key, html, close }, where close says if it can be dismissed.

function pickSheet({ cards, keep }) {
  if (!cards.length) {
    return {
      key: 'empty',
      html: `<h2 id="sheet-title">The deck is empty</h2>
        <p>Every card is in your hand, so there’s nothing left to draw.</p>
        <button class="button button--main" data-do="keep">Close</button>`,
    };
  }
  const locked = cards.length === keep;
  selected = locked ? cards.map((card) => card.uid) : [];
  return {
    key: `pick ${cards.map((card) => card.uid)}`,
    html: `<h2 id="sheet-title">${locked ? 'You drew' : `Keep ${plural(keep, 'card')}`}</h2>
      ${choices(cards, { locked, reveal: true })}
      <div class="sheet__actions">
        <button class="button button--main" data-do="keep" data-need="${keep}" data-verb="Keep"></button>
      </div>`,
  };
}

function paySheet({ count, only }) {
  const options = state.hand.filter((card) => !only || game.cardInfo(card).kind === only);
  return {
    key: `pay ${state.log.length}`,
    html: `<h2 id="sheet-title">Discard ${plural(count, COST_NAMES[only] ?? 'card')} to play this</h2>
      ${choices(options)}
      <div class="sheet__actions">
        <button class="button button--main" data-do="pay" data-need="${count}" data-verb="Discard"></button>
        <button class="button" data-do="undo">Take it back</button>
      </div>`,
  };
}

const copySheet = () => ({
  key: `copy ${state.copies}`,
  html: `<h2 id="sheet-title">Choose a card to copy</h2>
    ${choices(state.hand)}
    <div class="sheet__actions">
      <button class="button button--main" data-do="copy" data-need="1" data-verb="Copy"></button>
      <button class="button" data-do="undo">Take it back</button>
    </div>`,
});

const freeSheet = () => ({
  key: 'free',
  html: `<h2 id="sheet-title">No cards for this question</h2>
    <p>That was the price of playing Local knowledge. Their next question earns cards as usual.</p>
    <div class="sheet__actions">
      <button class="button button--main" data-do="dismiss">Continue</button>
      <button class="button" data-do="undo">Undo</button>
    </div>`,
});

const tellSheet = (played) => ({
  key: `tell ${state.log.length}`,
  html: `<h2 id="sheet-title">Tell the seekers</h2>
    <p class="message">${escapeHtml(game.messageFor(state, played))}</p>
    <div class="sheet__actions">
      <button class="button button--main" data-do="share">${navigator.share ? 'Send message' : 'Copy message'}</button>
      <button class="button" data-do="dismiss">Done</button>
      <button class="button" data-do="undo">Take it back</button>
    </div>`,
});

function cardSheet({ uid }) {
  const card = state.hand.find((c) => c.uid === uid);
  const info = game.cardInfo(card);
  const blocked = game.blockedReason(state, card);
  const cost = costText(info);
  return {
    key: `card ${uid}`,
    close: true,
    html: `<div class="big ink-${info.kind}">
        <div class="big__band tint"></div>
        <div class="big__text">
          <p class="big__kind">${KIND_NAMES[info.kind]}</p>
          <h2 id="sheet-title">${title(info)}</h2>
          <p>${summary(info)}</p>
          ${cost ? `<p class="big__cost"><b>To play:</b> ${cost}</p>` : ''}
        </div>
      </div>
      ${info.ask && !blocked ? `<label class="field">${info.ask}
        <input id="note" maxlength="40" autocomplete="off"></label>` : ''}
      ${blocked && info.kind !== 'time' ? `<p class="blocked">${blocked}</p>` : ''}
      <div class="sheet__actions">
        ${info.kind === 'time' ? '' : `<button class="button button--main" data-do="play" data-uid="${uid}"
          ${blocked ? 'disabled' : ''}>Play card</button>`}
        <button class="button" data-do="discard" data-uid="${uid}">Discard</button>
        <button class="button" data-do="close">Back to hand</button>
      </div>`,
  };
}

function logSheet() {
  const time = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });
  const items = state.log.map((entry) => {
    const info = game.cardInfo(entry);
    return `<li class="ticket ink-${info.kind}">
      <span class="ticket__band tint"></span>
      <span class="ticket__text">
        <span class="ticket__kind">Played at ${time.format(entry.at)}</span>
        <span class="ticket__name">${info.name}</span>
        <span class="ticket__rule">${summary(info)}</span>
        ${entry.note ? `<span class="ticket__cost"><b>${info.ask}:</b> ${escapeHtml(entry.note)}</span>` : ''}
      </span></li>`;
  });
  return {
    key: 'log',
    close: true,
    html: `<h2 id="sheet-title">Played cards</h2>
      ${items.length ? `<ul class="tickets">${items.join('')}</ul>` : '<p>Cards you play will be listed here with the time you played them.</p>'}
      <div class="sheet__actions"><button class="button button--main" data-do="close">Back to hand</button></div>`,
  };
}

const newSheet = () => ({
  key: 'new',
  close: true,
  html: `<h2 id="sheet-title">Start a new game?</h2>
    <p>This empties your hand, clears your played cards and shuffles a full deck.</p>
    <div class="sheet__actions">
      <button class="button button--main" data-do="restart">Start new game</button>
      <button class="button" data-do="close">Keep playing</button>
    </div>`,
});

function currentSheet() {
  const { step, announce } = state;
  if (step) return { pick: pickSheet, pay: paySheet, copy: copySheet, free: freeSheet }[step.type](step);
  if (announce) return tellSheet(announce);
  if (view) return { card: cardSheet, log: logSheet, new: newSheet }[view.type](view);
  return null;
}

function renderSheet() {
  selected = [];
  const current = currentSheet();
  if (!current) {
    shownSheet = '';
    if (sheet.open) sheet.close();
    return;
  }
  sheet.dataset.close = current.close ? 'yes' : '';
  if (current.key !== shownSheet) {
    sheet.innerHTML = current.html;
    sheet.scrollTop = 0;
    shownSheet = current.key;
  }
  if (!sheet.open) sheet.showModal();
  renderSelection();
}

// Updated in place so choosing a card doesn't replay the reveal or lose focus.
function renderSelection() {
  for (const ticket of sheet.querySelectorAll('[data-do="choose"]')) {
    ticket.setAttribute('aria-pressed', selected.includes(ticket.dataset.uid));
  }
  const button = sheet.querySelector('[data-need]');
  if (!button) return;
  const need = Number(button.dataset.need);
  const missing = need - selected.length;
  button.disabled = missing > 0;
  button.textContent = missing > 0
    ? `Choose ${missing}${selected.length ? ' more' : ''}`
    : `${button.dataset.verb} ${plural(need, 'card')}`;
}

function render() {
  $('size').value = state.size;
  renderAsk();
  renderHand();
  renderSheet();
}

// Actions -----------------------------------------------------------------

function choose(uid) {
  const need = Number(sheet.querySelector('[data-need]').dataset.need);
  if (selected.includes(uid)) selected = selected.filter((other) => other !== uid);
  else selected = [...selected, uid].slice(-need);
  renderSelection();
}

function play(uid) {
  const input = $('note');
  const note = input?.value.trim() ?? '';
  if (input && !note) {
    input.focus();
    toast(`Type ${input.closest('label').firstChild.textContent.trim().toLowerCase()} first`);
    return;
  }
  commit(game.playCard(state, uid, { note }));
}

async function share() {
  const text = game.messageFor(state, state.announce);
  try {
    if (navigator.share) await navigator.share({ text });
    else {
      await navigator.clipboard.writeText(text);
      toast('Message copied');
    }
  } catch (error) {
    if (error.name !== 'AbortError') toast('That didn’t work. Select the message and copy it instead.');
  }
}

let toastTimer;
function toast(text) {
  // A modal dialog covers the page, so the toast has to live inside it.
  (sheet.open ? sheet : document.body).append(toastBox);
  toastBox.textContent = text;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toastBox.textContent = ''; }, 3000);
}

function openView(next) {
  view = next;
  renderSheet();
}

const actions = {
  answer: ({ id }) => commit(game.answerQuestion(state, id)),
  cancel: () => commit(game.cancelDraw(state)),
  open: ({ uid }) => openView({ type: 'card', uid }),
  log: () => openView({ type: 'log' }),
  new: () => openView({ type: 'new' }),
  close: () => openView(null),
  choose: ({ uid }) => choose(uid),
  keep: () => commit(game.keepCards(state, selected)),
  pay: () => commit(game.payCards(state, selected)),
  copy: () => commit(game.copyCard(state, selected[0])),
  play: ({ uid }) => play(uid),
  discard: ({ uid }) => commit(game.discardCard(state, uid)),
  dismiss: () => commit(game.dismiss(state)),
  restart: () => commit(game.newGame(state.size)),
  undo,
  share,
};

document.addEventListener('click', (event) => {
  const button = event.target.closest('[data-do]');
  if (button) actions[button.dataset.do](button.dataset);
  else if (event.target === sheet && sheet.dataset.close) openView(null);
});

sheet.addEventListener('keydown', (event) => {
  // Chrome lets a second Escape close any dialog, so stop it at the key press.
  if (event.key === 'Escape') {
    event.preventDefault();
    if (sheet.dataset.close) openView(null);
  } else if (event.key === 'Enter' && event.target.id === 'note') {
    play(view.uid);
  }
});

sheet.addEventListener('cancel', (event) => {
  event.preventDefault();
  if (sheet.dataset.close) openView(null);
});

$('size').addEventListener('change', (event) => {
  commit({ ...state, size: event.target.value }, { undoable: false });
});

// Keep two open tabs from overwriting each other's game.
window.addEventListener('storage', (event) => {
  if (event.key !== SAVE_KEY) return;
  ({ state, history } = load());
  view = null;
  render();
});

save();
render();
