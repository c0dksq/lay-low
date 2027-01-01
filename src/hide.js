// The hider's screens: clock, hiding stop, incoming questions and the deck.

import { QUESTIONS, SIZES } from './cards.js';
import * as game from './game.js';
import * as clock from './clock.js';
import { answerFor, answerText, measureNote, questionText } from './questions.js';
import { answerLink, dropLink, playLink, roundLink } from './links.js';
import { findStop, isOpen } from './seeker.js';
import {
  $, cardSummary, cardTitle, clockTime, costName, costText, escapeHtml, KIND_NAMES, load, minutesOn, plural, save,
  stopBuses, stopLabel, whereText,
} from './ui.js';

const DECK_KEY = 'lay-low';
const RUN_KEY = 'lay-low-run';
const UNDO_LIMIT = 30;

export function createHide(app) {
  const saved = load(DECK_KEY, (value) => game.isValidSave(value?.state));
  let state = saved?.state ?? game.newGame(app.setup.size);
  let history = (saved?.history ?? []).filter(game.isValidSave);
  // run.before remembers the stop and clock from just before Slip away, for undo.
  let run = load(RUN_KEY, (value) => value && 'clock' in value) ?? { stop: null, clock: clock.newClock(), before: null };
  let selected = []; // uids chosen in the open sheet, oldest first
  let shownPhase = '';

  const size = () => app.setup.size;
  const stop = () => findStop(run.stop);

  function store() {
    save(DECK_KEY, { state, history });
    save(RUN_KEY, run);
  }

  function commit(next) {
    if (next === state) return;
    history = [...history, state].slice(-UNDO_LIMIT);
    state = next;
    app.view = null;
    store();
    app.render();
  }

  // In a live game, a sent message can't be taken back, so Undo stops there.
  function sentNow() {
    if (!app.live.on()) return;
    history = [];
    store();
    app.render();
  }

  // A question arriving or being cancelled isn't something Undo should reverse.
  function everywhere(change) {
    state = change(state);
    history = history.map(change);
    store();
  }

  function setRun(changes) {
    run = { ...run, ...changes };
    app.view = null;
    store();
    app.render();
  }

  function undo() {
    if (!history.length) return;
    const previous = { ...history.at(-1), size: size() };
    if (state.log[0]?.id === 'slip-away' && previous.log.length < state.log.length && run.before) {
      run = { ...run.before, before: null };
    }
    state = previous;
    history = history.slice(0, -1);
    app.view = null;
    store();
    app.render();
  }

  // Cards -----------------------------------------------------------------

  function smallCard(card) {
    const info = game.cardInfo(card);
    const face = info.minutes
      ? `<span class="card__minutes">${minutesOn(info, size())}</span><span class="card__unit">min</span>`
      : `<span class="card__name">${info.name}</span>`;
    return `<li><button class="card ink-${info.kind}" data-do="open" data-uid="${card.uid}">
      <span class="card__band tint"></span>
      <span class="card__face">${face}</span>
      <span class="card__kind">${KIND_NAMES[info.kind]}</span>
    </button></li>`;
  }

  function ticketBody(info) {
    const cost = costText(info, size());
    return `<span class="ticket__band tint"></span>
      <span class="ticket__text">
        <span class="ticket__kind">${KIND_NAMES[info.kind]}</span>
        <span class="ticket__name">${cardTitle(info, size())}</span>
        <span class="ticket__rule">${cardSummary(info, size())}</span>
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

  // The page --------------------------------------------------------------

  function mount(root) {
    root.innerHTML = `<div class="layout">
      <div class="column">
        <section class="status" id="status" aria-labelledby="status-title"></section>
        <section class="envelope" aria-labelledby="ask-title"><div class="envelope__window" id="ask"></div></section>
      </div>
      <section class="hand" id="hand" aria-labelledby="hand-title"></section>
    </div>`;
  }

  const bonus = () => game.timeInHand({ ...state, size: size() });

  function renderStatus() {
    const now = Date.now();
    shownPhase = clock.phase(run.clock, now);
    const big = (label) => `<p class="status__clock"><b id="tick"></b> <span>${label}</span></p>`;
    const button = (action, text, main) => `<button class="button${main ? ' button--main' : ''}" data-do="${action}">${text}</button>`;
    const total = clock.elapsed(run.clock, now);
    const body = {
      idle: () => `<h2 id="status-title">Ready to hide?</h2>
        <p>You get ${clock.HIDING_MINUTES[size()]} minutes to reach a bus stop or station. Then your clock starts.</p>
        <div class="row">${button('start-clock', 'Start hiding time', true)}</div>`,
      hiding: () => `<h2 id="status-title">Go and hide</h2>${big('left to reach your stop')}`,
      hidden: () => `<h2 id="status-title">You’re hidden</h2>${big('on your clock')}
        <div class="row">${button('found', 'I’ve been found')}${button('pause', 'Pause clock')}</div>`,
      paused: () => `<h2 id="status-title">Clock paused</h2>${big('on your clock')}
        <div class="row">${button('resume', 'Restart clock', true)}${button('found', 'I’ve been found')}</div>`,
      moving: () => `<h2 id="status-title">On the move</h2>${big('left to reach your new stop')}
        <div class="row">${button('found', 'I’ve been found')}</div>`,
      found: () => `<h2 id="status-title">Found after ${clock.spokenText(total + bonus() * 60000)}</h2>
        <p>${clock.spokenText(total)} on your clock${bonus() ? `, plus ${bonus()} minutes of time bonuses` : ''}.</p>
        <div class="row">${button('result', 'Send result', true)}${button('new', 'New round')}</div>`,
    }[shownPhase]();
    const here = stop();
    const place = shownPhase === 'found' ? '' : `<div class="status__stop">
      <p>${here
        ? `<b>${stopLabel(here)}</b><br>${isOpen(here, app.setup.day) ? stopBuses(here, app.setup.day) : 'Not enough buses stop here that day. Choose another.'}`
        : '<b>No hiding stop yet</b><br>Choose it once you’re there.'}</p>
      <button class="button" data-do="choose-stop">${here ? 'Change' : 'Choose stop'}</button></div>`;
    $('status').innerHTML = body + place;
    tick();
  }

  function tick() {
    const now = Date.now();
    const current = clock.phase(run.clock, now);
    if (current !== shownPhase) return renderStatus();
    const target = { hiding: run.clock.hideUntil, moving: run.clock.movingUntil }[current];
    const text = clock.countText(target ? target - now : Math.floor(clock.elapsed(run.clock, now) / 1000) * 1000);
    if ($('tick')) $('tick').textContent = text;
    return undefined;
  }

  function incomingHtml(ask) {
    const here = stop();
    const isPhoto = ask.cat === 'photo';
    const question = QUESTIONS.find(({ id }) => id === ask.cat);
    const note = measureNote(ask);
    let action;
    if (isPhoto) {
      action = `<p class="envelope__note">Send the photo in your group chat, then draw your cards.</p>
        <div class="row"><button class="button button--main" data-do="answered">I’ve sent the photo</button></div>`;
    } else if (!here) {
      action = `<p class="envelope__note">Choose your hiding stop and the app will work out the answer.</p>
        <div class="row"><button class="button button--main" data-do="choose-stop">Choose stop</button></div>`;
    } else {
      action = `<p class="answer"><span>Your answer</span> <b>${escapeHtml(answerText(ask, answerFor(ask, here)))}</b></p>
        <div class="row"><button class="button button--main" data-do="send-answer">Send answer and draw</button>
        ${app.live.on() ? '' : '<button class="button" data-do="answered">I’ve told them already</button>'}</div>`;
    }
    return `<h2 id="ask-title">${question.name} question</h2>
      <p class="envelope__question">${escapeHtml(questionText(ask))}</p>
      ${[whereText(ask), note].filter(Boolean).map((text) => `<p>${text}</p>`).join('')}
      ${ask.times > 1 ? `<p class="envelope__note">They’ve asked this ${ask.times} times, so you draw for it ${ask.times} times.</p>` : ''}
      ${action}
      <p class="envelope__count">You could play Scramble or No comment instead. <button class="link" data-do="set-aside">Ignore this question</button></p>`;
  }

  function renderAsk() {
    const room = game.roomNeeded(state);
    if (room > 0) {
      $('ask').innerHTML = `<h2 id="ask-title">Make room first</h2>
        <p class="envelope__note">Your hand is too full for this draw. Play or discard ${plural(room, 'card')} to continue.</p>
        <div class="row"><button class="button" data-do="cancel">Cancel draw</button></div>`;
      return;
    }
    if (state.incoming) {
      $('ask').innerHTML = incomingHtml(state.incoming);
      return;
    }
    const notes = [];
    if (state.freeQuestions) notes.push('Local knowledge is active: their next question earns you no cards.');
    if (state.extraDraws) notes.push(`Open tab is active: 2 extra cards for the next ${plural(state.extraDraws, 'question')}.`);
    $('ask').innerHTML = `<h2 id="ask-title">Waiting for a question</h2>
      <p>${app.live.on()
        ? 'The seekers’ questions appear here while this page is open. Your phone won’t buzz, so look in now and then.'
        : 'Tap the link in the seekers’ message and it opens here. If that doesn’t work, paste the message.'}</p>
      <div class="row"><button class="button" data-do="paste">Paste a message</button></div>
      ${notes.map((note) => `<p class="envelope__note">${note}</p>`).join('')}
      <h3 class="envelope__sub">Answered one in person? Draw for it:</h3>
      <div class="questions">
        ${QUESTIONS.map(({ id, name, draw, keep }) => `<button class="question" data-do="answer" data-id="${id}">
          <span class="question__name">${name}</span>
          <span class="question__deal">Draw ${draw}, keep ${keep}</span>
        </button>`).join('')}
      </div>
      <p class="envelope__count">${plural(state.deck.length, 'card')} left in the deck</p>`;
  }

  function renderHand() {
    const { hand, handLimit } = state;
    const time = bonus();
    $('hand').innerHTML = `<div class="hand__head">
        <h2 id="hand-title">Your hand</h2>
        <p>${hand.length} of ${handLimit} cards${time ? `, worth <b>${time} minutes</b>` : ''}</p>
      </div>
      <ul class="cards">
        ${hand.map(smallCard).join('')}
        ${'<li class="slot tint" aria-hidden="true"></li>'.repeat(Math.max(0, handLimit - hand.length))}
      </ul>
      <div class="row row--even">
        <button class="button" data-do="undo" ${history.length ? '' : 'disabled'}>Undo</button>
        <button class="button" data-do="log">Played cards</button>
        <button class="button" data-do="new">New round</button>
      </div>`;
  }

  function render() {
    if (state.size !== size()) state = { ...state, size: size() };
    renderStatus();
    renderAsk();
    renderHand();
  }

  // Sheets ----------------------------------------------------------------

  const message = (played) => `${game.messageFor(state, played)}\n\n${playLink(app.base, played)}`;

  const stepSheets = {
    pick({ cards, keep }) {
      if (!cards.length) {
        return {
          key: 'empty',
          html: `<h2 id="sheet-title">The deck is empty</h2>
            <p>Every card is in your hand, so there’s nothing left to draw.</p>
            <div class="sheet__actions"><button class="button button--main" data-do="keep">Close</button></div>`,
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
    },
    pay({ count, only }) {
      const options = state.hand.filter((card) => !only || game.cardInfo(card).kind === only);
      return {
        key: `pay ${state.log.length}`,
        html: `<h2 id="sheet-title">Discard ${plural(count, costName(only))} to play this</h2>
          ${choices(options)}
          <div class="sheet__actions">
            <button class="button button--main" data-do="pay" data-need="${count}" data-verb="Discard"></button>
            <button class="button" data-do="undo">Take it back</button>
          </div>`,
      };
    },
    copy: () => ({
      key: `copy ${state.copies}`,
      html: `<h2 id="sheet-title">Choose a card to copy</h2>
        ${choices(state.hand)}
        <div class="sheet__actions">
          <button class="button button--main" data-do="copy" data-need="1" data-verb="Copy"></button>
          <button class="button" data-do="undo">Take it back</button>
        </div>`,
    }),
    free: () => ({
      key: 'free',
      html: `<h2 id="sheet-title">No cards for this question</h2>
        <p>That was the price of playing Local knowledge. Their next question earns cards as usual.</p>
        <div class="sheet__actions">
          <button class="button button--main" data-do="dismiss">Continue</button>
          <button class="button" data-do="undo">Undo</button>
        </div>`,
    }),
  };

  const tellSheet = (played) => ({
    key: `tell ${state.log.length} ${app.live.on()}`,
    html: `<h2 id="sheet-title">Tell the seekers</h2>
      <p class="message">${escapeHtml(game.messageFor(state, played))}</p>
      <div class="sheet__actions">
        <button class="button button--main" data-do="tell">${app.live.on() ? 'Send to seekers' : 'Send message'}</button>
        ${app.live.on() ? '' : '<button class="button" data-do="dismiss">Done</button>'}
        <button class="button" data-do="undo">Take it back</button>
      </div>`,
  });

  const views = {
    card({ uid }) {
      const card = state.hand.find((c) => c.uid === uid);
      if (!card) return null;
      const info = game.cardInfo(card);
      const blocked = game.blockedReason(state, card);
      const cost = costText(info, size());
      const preset = info.moves && stop() ? stopLabel(stop()) : '';
      return {
        key: `card ${uid}`,
        close: true,
        html: `<div class="big ink-${info.kind}">
            <div class="big__band tint"></div>
            <div class="big__text">
              <p class="big__kind">${KIND_NAMES[info.kind]}</p>
              <h2 id="sheet-title">${cardTitle(info, size())}</h2>
              <p>${cardSummary(info, size())}</p>
              ${cost ? `<p class="big__cost"><b>To play:</b> ${cost}</p>` : ''}
            </div>
          </div>
          ${info.ask && !blocked ? `<label class="field">${info.ask}
            <input id="note" maxlength="40" autocomplete="off" value="${escapeHtml(preset.slice(0, 40))}"></label>` : ''}
          ${blocked && info.kind !== 'time' ? `<p class="blocked">${blocked}</p>` : ''}
          <div class="sheet__actions">
            ${info.kind === 'time' ? '' : `<button class="button button--main" data-do="play" data-uid="${uid}"
              ${blocked ? 'disabled' : ''}>Play card</button>`}
            <button class="button" data-do="discard" data-uid="${uid}">Discard</button>
            <button class="button" data-do="close">Back to hand</button>
          </div>`,
      };
    },
    log() {
      const items = state.log.map((entry) => {
        const info = game.cardInfo(entry);
        return `<li class="ticket ink-${info.kind}">
          <span class="ticket__band tint"></span>
          <span class="ticket__text">
            <span class="ticket__kind">Played at ${clockTime(entry.at)}</span>
            <span class="ticket__name">${info.name}</span>
            <span class="ticket__rule">${cardSummary(info, size())}</span>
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
    },
    new: () => ({
      key: 'new',
      close: true,
      html: `<h2 id="sheet-title">Start a new round?</h2>
        <p>This resets your clock, empties your hand and shuffles a full deck.${app.live.on() ? ' It also clears every seeker’s map and answers.' : ''}</p>
        <div class="sheet__actions">
          <button class="button button--main" data-do="restart">Start new round</button>
          <button class="button" data-do="close">Keep this one</button>
        </div>`,
    }),
    found: () => ({
      key: 'found',
      close: true,
      html: `<h2 id="sheet-title">Have they found you?</h2>
        <p>This stops your clock for good and adds the time bonuses in your hand.</p>
        <div class="sheet__actions">
          <button class="button button--main" data-do="confirm-found">Yes, stop the clock</button>
          <button class="button" data-do="close">Not yet</button>
        </div>`,
    }),
  };

  function sheet() {
    selected = [];
    let current = null;
    if (state.step) current = stepSheets[state.step.type](state.step);
    else if (state.announce) current = tellSheet(state.announce);
    else if (app.view && views[app.view.type]) current = views[app.view.type](app.view);
    return current && { ...current, after: renderSelection };
  }

  // Updated in place so choosing a card doesn't replay the reveal or lose focus.
  function renderSelection() {
    for (const ticket of app.sheet.querySelectorAll('[data-do="choose"]')) {
      ticket.setAttribute('aria-pressed', selected.includes(ticket.dataset.uid));
    }
    const button = app.sheet.querySelector('[data-need]');
    if (!button) return;
    const need = Number(button.dataset.need);
    const missing = need - selected.length;
    button.disabled = missing > 0;
    button.textContent = missing > 0
      ? `Choose ${missing}${selected.length ? ' more' : ''}`
      : `${button.dataset.verb} ${plural(need, 'card')}`;
  }

  // Actions ---------------------------------------------------------------

  function choose(uid) {
    const need = Number(app.sheet.querySelector('[data-need]').dataset.need);
    if (selected.includes(uid)) selected = selected.filter((other) => other !== uid);
    else selected = [...selected, uid].slice(-need);
    renderSelection();
  }

  function play(uid) {
    const input = $('note');
    const note = input?.value.trim() ?? '';
    if (input && !note) {
      input.focus();
      app.toast(`Type ${input.closest('label').firstChild.textContent.trim().toLowerCase()} first`);
      return;
    }
    const info = game.cardInfo(state.hand.find((card) => card.uid === uid));
    const next = game.playCard(state, uid, { note });
    if (next !== state && info.moves) {
      const minutes = info.lasts[SIZES.indexOf(size())];
      run = { stop: null, clock: clock.move(run.clock, minutes, Date.now()), before: { stop: run.stop, clock: run.clock } };
    }
    commit(next);
  }

  function sendAnswer() {
    const ask = state.incoming;
    const answer = answerFor(ask, stop());
    const text = `${questionText(ask)}\n\nMy answer: ${answerText(ask, answer)}\n\n${answerLink(app.base, ask, answer)}`;
    app.send(`ans:${ask.id}`, text, () => {
      commit(game.answerIncoming(state));
      sentNow();
    });
  }

  function answered() {
    const ask = state.incoming;
    commit(game.answerIncoming(state));
    if (ask.cat !== 'photo' || !app.live.on()) return;
    app.post(`ans:${ask.id}`, answerLink('', ask, 'sent'));
    sentNow();
  }

  function ignore() {
    const { id } = state.incoming;
    commit(game.setAside(state));
    app.post(`drop:${id}`, dropLink(id));
    sentNow();
  }

  function sendResult() {
    const time = clock.elapsed(run.clock, Date.now());
    const where = stop() ? ` at ${stopLabel(stop())}` : '';
    app.share(`I stayed hidden${where} for ${clock.spokenText(time + bonus() * 60000)}: ${clock.spokenText(time)} on the clock and ${bonus()} minutes of time bonuses.`, () => {});
  }

  const actions = {
    'start-clock': () => setRun({ clock: clock.startClock(size(), Date.now()) }),
    pause: () => setRun({ clock: clock.pause(run.clock, Date.now()) }),
    resume: () => setRun({ clock: clock.resume(run.clock, Date.now()) }),
    found: () => app.open({ type: 'found' }),
    'confirm-found': () => setRun({ clock: clock.found(run.clock, Date.now()) }),
    result: sendResult,
    'choose-stop': () => app.open({
      type: 'stops', title: 'Choose your hiding stop', day: app.setup.day, pick: (key) => setRun({ stop: key }),
    }),
    'send-answer': sendAnswer,
    answered,
    'set-aside': ignore,
    answer: ({ id }) => commit(game.answerQuestion(state, id)),
    cancel: () => commit(game.cancelDraw(state)),
    open: ({ uid }) => app.open({ type: 'card', uid }),
    log: () => app.open({ type: 'log' }),
    new: () => app.open({ type: 'new' }),
    choose: ({ uid }) => choose(uid),
    keep: () => commit(game.keepCards(state, selected)),
    pay: () => commit(game.payCards(state, selected)),
    copy: () => commit(game.copyCard(state, selected[0])),
    play: ({ uid }) => play(uid),
    discard: ({ uid }) => commit(game.discardCard(state, uid)),
    dismiss: () => commit(game.dismiss(state)),
    tell: () => app.send(`play:${state.announce.uid}`, message(state.announce), () => {
      commit(game.dismiss(state));
      sentNow();
    }),
    restart: () => {
      run = { stop: null, clock: clock.newClock(), before: null };
      history = [];
      state = game.newGame(size());
      app.view = null;
      store();
      app.render();
      const id = game.newId();
      app.post(`round:${id}`, roundLink(id));
    },
    undo,
  };

  function receive(link) {
    if (link.type !== 'ask') {
      app.toast('That message is for the seekers. You’re hiding.');
      return;
    }
    const next = game.receive(state, link.ask);
    if (next === state) app.toast('You’ve already dealt with that question.');
    else {
      commit(next);
      $('ask').scrollIntoView({ block: 'center' });
    }
  }

  return {
    mount, render, sheet, tick, actions, receive,
    // Shows the open question in a live game. True if the hider hasn't seen it before.
    offer(ask) {
      if (!ask || state.incoming || state.answered.includes(ask.id)) return false;
      everywhere((s) => game.receive(s, ask));
      return true;
    },
    // True if the question that was called off is the one on screen.
    callOff(id) {
      if (!state.incoming || (id && state.incoming.id !== id)) return false;
      everywhere(game.setAside);
      return true;
    },
    reload() {
      const fresh = load(DECK_KEY, (value) => game.isValidSave(value?.state));
      if (fresh) [state, history] = [fresh.state, (fresh.history ?? []).filter(game.isValidSave)];
      run = load(RUN_KEY, (value) => value && 'clock' in value) ?? run;
    },
    enter: (input) => { if (input.id === 'note') play(app.view.uid); },
  };
}
