// The seekers' screens: the map, the questions, what they've learned and any curses.

import { CARDS, QUESTIONS, SIZES } from './cards.js';
import { cardInfo, fill } from './game.js';
import { countText } from './clock.js';
import { miles, milesText } from './geo.js';
import { IslandMap } from './map.js';
import { answersTo, answerText, askProblem, CATEGORIES, optionOf, questionText } from './questions.js';
import { askLink } from './links.js';
import * as seek from './seeker.js';
import {
  $, agoText, clockTime, dayText, escapeHtml, load, placeLabel, plural, save, stopBuses, stopLabel, whereText,
} from './ui.js';

const KEY = 'lay-low-seek';
const NEEDS_PLACE = (cat) => cat !== 'photo';

export function createSeek(app) {
  let state = load(KEY, seek.isValidSearch) ?? seek.newSearch();
  let map = null;

  const day = () => app.setup.day;

  function commit(next, { keepView = false } = {}) {
    state = next;
    if (!keepView) app.view = null;
    save(KEY, state);
    app.render();
  }

  const categoryName = (cat) => CATEGORIES.find(({ id }) => id === cat).name;

  // The page --------------------------------------------------------------

  function mount(root) {
    root.innerHTML = `<div class="layout layout--seek">
      <section class="envelope" aria-labelledby="left-title">
        <div class="envelope__window envelope__window--map">
          <div class="map" id="map"></div>
          <div class="map__caption" id="left"></div>
        </div>
      </section>
      <div class="notebook" id="notebook"></div>
    </div>`;
    map = new IslandMap($('map'), (stop) => app.open({ type: 'stop', key: seek.stopKey(stop) }));
  }

  function renderMap() {
    const open = seek.openStops(day());
    const left = seek.remaining(state, day());
    const inPlay = new Set(left);
    map.update({ left, out: open.filter((stop) => !inPlay.has(stop)), me: state.me, from: state.thermo });
    const names = left.length && left.length <= 6 ? `<ul>${left.map((stop) => `<li>${stopLabel(stop)}</li>`).join('')}</ul>` : '';
    $('left').innerHTML = `<h2 id="left-title">${left.length
      ? `${plural(left.length, 'stop')} left`
      : 'No stops left'}</h2>
      ${left.length ? names || `<p>Out of ${open.length} on a ${dayText(day())}. Tap a dot to see the stop.</p>`
        : '<p>One of your answers or crossed-off stops must be wrong. Remove one below.</p>'}`;
  }

  function whereHtml() {
    const { me } = state;
    return `<div class="where">
      <p>${me ? `<b>You’re ${me.label}</b><br>Updated ${agoText(me.time)}` : '<b>Where are you?</b><br>Questions are asked from where you are.'}</p>
      <button class="button" data-do="where">${me ? 'Update' : 'Set location'}</button></div>`;
  }

  function cursesHtml() {
    const active = state.curses.filter(({ done }) => !done);
    if (!active.length) return '';
    return `<section aria-labelledby="curses-title"><h2 id="curses-title">${active.length === 1 ? 'You’re cursed' : `You’ve got ${active.length} curses`}</h2>
      <ul class="tickets">${active.map((curse) => {
        const info = cardInfo(curse);
        const ends = info.lasts && curse.at + info.lasts[SIZES.indexOf(app.setup.size)] * 60000;
        return `<li class="ticket ink-curse">
          <span class="ticket__band tint"></span>
          <div class="ticket__text">
            <span class="ticket__kind">Since ${clockTime(curse.at)}${ends ? `, <span data-ends="${ends}"></span>` : ''}</span>
            <span class="ticket__name">${info.name}</span>
            <span class="ticket__rule">${fill(info.tell, app.setup.size)}</span>
            ${curse.note ? `<span class="ticket__cost"><b>${info.ask.replace('Your', 'Their')}:</b> ${escapeHtml(curse.note)}</span>` : ''}
            <button class="button" data-do="curse-done" data-at="${curse.at}">Done</button>
          </div></li>`;
      }).join('')}</ul></section>`;
  }

  function pendingHtml() {
    const { pending } = state;
    return `<section class="panel" aria-labelledby="pending-title">
      <h2 id="pending-title">Waiting for an answer</h2>
      <p class="envelope__question">${escapeHtml(questionText(pending))}</p>
      <p>Asked ${agoText(pending.askedAt)}. Tap the link in the hider’s reply, or put their answer in yourself.</p>
      <div class="row">${answersTo(pending).map(({ key, text }) =>
        `<button class="button button--main" data-do="answer" data-key="${key}">${escapeHtml(text)}</button>`).join('')}</div>
      <div class="row">
        <button class="button" data-do="answer" data-key="refused">No comment</button>
        ${pending.cat === 'thermometer' ? '' : '<button class="button" data-do="scrambled">Scrambled</button>'}
        <button class="button" data-do="resend">Send again</button>
        <button class="button" data-do="withdraw">Cancel</button>
      </div></section>`;
  }

  function askHtml() {
    const blocked = seek.blockers(state);
    const held = state.hold > Date.now();
    const { thermo, me } = state;
    return `<section aria-labelledby="ask-title"><h2 id="ask-title">Ask a question</h2>
      ${held ? `<p class="blocked">The hider is moving. Stay where you are, with no questions, until ${clockTime(state.hold)} (<span data-ends="${state.hold}"></span>).</p>` : ''}
      ${blocked.length ? `<p class="blocked">Finish ${blocked.map(({ id }) => cardInfo({ id }).name).join(' and ')} before you ask anything else.</p>` : ''}
      ${thermo ? `<div class="where"><p><b>Thermometer running</b><br>From ${thermo.label.replace('near ', '')}${me ? `, ${miles(thermo.at, me.at).toFixed(1)} miles so far` : ''}</p>
        <button class="button" data-do="thermo-stop">Cancel it</button></div>` : ''}
      <div class="questions">${QUESTIONS.map(({ id, name, draw, keep }) => `
        <button class="question" data-do="category" data-cat="${id}" ${held || blocked.length ? 'disabled' : ''}>
          <span class="question__name">${name}</span>
          <span class="question__deal">They draw ${draw}, keep ${keep}</span>
        </button>`).join('')}</div></section>`;
  }

  function cluesHtml() {
    if (!state.clues.length) return '';
    return `<section aria-labelledby="clues-title"><h2 id="clues-title">What you know</h2>
      <ul class="clues">${state.clues.map((clue) => `<li class="clue${clue.old ? ' clue--old' : ''}">
        <p><b>${escapeHtml(answerText(clue, clue.answer))}</b><br>${escapeHtml(clueText(clue))}</p>
        <button class="link" data-do="forget" data-id="${clue.id}" aria-label="Remove this answer">Remove</button></li>`).join('')}</ul></section>`;
  }

  function clueText(clue) {
    const option = optionOf(clue);
    const where = clue.cat === 'photo' ? '' : `, asked ${placeLabel(clue.at)}`;
    const name = clue.cat === 'radar' ? `Within ${milesText(Number(clue.opt))}` : option.name;
    return `${categoryName(clue.cat)}: ${name}${where}${clue.old ? '. From before they moved' : ''}`;
  }

  function renderNotebook() {
    $('notebook').innerHTML = `${whereHtml()}${cursesHtml()}${state.pending ? pendingHtml() : askHtml()}${cluesHtml()}
      <div class="row">
        <button class="button" data-do="paste">Paste a message</button>
        <button class="button" data-do="moved">They’ve moved</button>
        <button class="button" data-do="new">New round</button>
      </div>`;
    tick();
  }

  function tick() {
    if (state.hold && state.hold <= Date.now()) {
      commit({ ...state, hold: null }, { keepView: true });
      app.toast('The hider’s moving time is up. You can ask questions again.');
    }
    for (const label of document.querySelectorAll('[data-ends]')) {
      const left = Number(label.dataset.ends) - Date.now();
      label.textContent = left > 0 ? `${countText(left)} left` : 'time’s up';
    }
  }

  function render() {
    renderMap();
    renderNotebook();
  }

  // Sheets ----------------------------------------------------------------

  const draft = (cat, opt) => ({
    id: seek.newId(), cat, opt,
    at: state.me?.at ?? [50.6984, -1.2946],
    from: cat === 'thermometer' ? state.thermo?.at ?? state.me.at : null,
    times: Math.min(9, seek.timesAsked(state, cat, opt) + 1),
  });

  const views = {
    category({ cat }) {
      const category = CATEGORIES.find(({ id }) => id === cat);
      const from = NEEDS_PLACE(cat) ? `<div class="where"><p><b>You’re ${state.me.label}</b><br>Updated ${agoText(state.me.time)}</p>
        <button class="button" data-do="where" data-cat="${cat}">Update</button></div>` : '';
      if (cat === 'thermometer' && !state.thermo) {
        return {
          key: 'thermo',
          close: true,
          html: `<h2 id="sheet-title">Start a thermometer</h2>
            <p>Mark where you are now and travel. When you’ve gone far enough, come back here to ask if you’re hotter or colder.</p>
            ${from}<div class="sheet__actions"><button class="button button--main" data-do="thermo-start">Start from here</button>
            <button class="button" data-do="close">Back</button></div>`,
        };
      }
      const rows = category.options.map((option) => {
        const ask = draft(cat, option.id);
        const problem = askProblem(ask);
        if (option.route && problem) return '';
        const extra = problem ?? (ask.times > 1 ? `Asked before, so they draw ${ask.times} times` : option.detail ?? '');
        return `<li><button class="option" data-do="draft" data-cat="${cat}" data-opt="${option.id}" ${problem ? 'disabled' : ''}>
          <b>${option.name}</b>${extra ? `<span>${extra}</span>` : ''}</button></li>`;
      }).join('');
      return {
        key: `category ${cat} ${state.me?.time}`,
        close: true,
        html: `<h2 id="sheet-title">${category.name}</h2><p>${category.rule}</p>${from}
          <ul class="options">${rows}</ul>
          ${cat === 'matching' ? '<p>You can also ask about a bus route when you’re at one of its stops.</p>' : ''}
          <div class="sheet__actions"><button class="button" data-do="close">Back</button></div>`,
      };
    },
    confirm({ ask }) {
      const { draw, keep } = QUESTIONS.find(({ id }) => id === ask.cat);
      return {
        key: `confirm ${ask.id}`,
        close: true,
        html: `<h2 id="sheet-title">Send this question?</h2>
          <p class="message">${escapeHtml(questionText(ask))}</p>
          <p>The hider draws ${plural(draw, 'card')} and keeps ${keep}${ask.times > 1 ? `, ${ask.times} times over` : ''}.</p>
          <div class="sheet__actions"><button class="button button--main" data-do="send">Send question</button>
          <button class="button" data-do="category" data-cat="${ask.cat}">Back</button></div>`,
      };
    },
    stop({ key }) {
      const stop = seek.findStop(key);
      const crossed = state.crossed.includes(key);
      const against = state.clues.find((clue) => !seek.fits(clue, stop));
      const status = against ? `Ruled out. ${clueText(against)}: ${answerText(against, against.answer)}.`
        : crossed ? 'You crossed this off.' : 'The hider could be here.';
      return {
        key: `stop ${key} ${crossed}`,
        close: true,
        html: `<h2 id="sheet-title">${stop.name}</h2>
          <p>${stop.place && !stop.name.includes(stop.place) ? `${stop.place}. ` : ''}${stopBuses(stop, day())}.</p>
          <p><b>${escapeHtml(status)}</b></p>
          <div class="sheet__actions">
            <button class="button button--main" data-do="here" data-key="${escapeHtml(key)}">We’re here</button>
            ${against ? '' : `<button class="button" data-do="cross" data-key="${escapeHtml(key)}">${crossed ? 'Put it back' : 'Cross it off'}</button>`}
            <button class="button" data-do="close">Back to map</button>
          </div>`,
      };
    },
    moved: () => ({
      key: 'moved',
      close: true,
      html: `<h2 id="sheet-title">Has the hider moved?</h2>
        <p>Use this if they played Slip away and the link didn’t work. Your old answers stay on the list but stop counting.</p>
        <div class="sheet__actions"><button class="button button--main" data-do="confirm-moved">Yes, they’ve moved</button>
        <button class="button" data-do="close">Back</button></div>`,
    }),
    new: () => ({
      key: 'new',
      close: true,
      html: `<h2 id="sheet-title">Start a new round?</h2>
        <p>This clears your questions, answers and curses, and puts every stop back on the map.</p>
        <div class="sheet__actions"><button class="button button--main" data-do="restart">Start new round</button>
        <button class="button" data-do="close">Keep this one</button></div>`,
    }),
  };

  const sheet = () => (app.view && views[app.view.type] ? views[app.view.type](app.view) : null);

  // Actions ---------------------------------------------------------------

  function setPlace(at, then) {
    commit({ ...state, me: { at, label: placeLabel(at), time: Date.now() } }, { keepView: true });
    app.open(then ?? null);
  }

  function askWhere(cat) {
    const then = cat ? { type: 'category', cat } : null;
    app.open({
      type: 'stops', title: 'Where are you?', day: null,
      pick: (key) => setPlace(seek.findStop(key).at, then), at: (at) => setPlace(at, then),
    });
  }

  const questionMessage = (ask) => `${[questionText(ask), whereText(ask)].filter(Boolean).join('\n')}\n\nTap to answer: ${askLink(app.base, ask)}`;

  function send() {
    const { ask } = app.view;
    app.share(questionMessage(ask), () => commit(seek.ask(state, ask)));
  }

  function scrambled(random) {
    const next = seek.scramble(state, random);
    commit(next);
    app.toast(next.pending ? 'Here’s your new question. Send it to the hider.' : 'There’s nothing else to ask in that category.');
  }

  const actions = {
    where: ({ cat }) => askWhere(cat),
    here: ({ key }) => setPlace(seek.findStop(key).at),
    category: ({ cat }) => (NEEDS_PLACE(cat) && !state.me ? askWhere(cat) : app.open({ type: 'category', cat })),
    draft: ({ cat, opt }) => app.open({ type: 'confirm', ask: draft(cat, opt) }),
    send,
    resend: () => app.share(questionMessage(state.pending), () => {}),
    answer: ({ key }) => commit(seek.resolve(state, state.pending, key)),
    scrambled: () => scrambled(),
    withdraw: () => commit(seek.withdraw(state)),
    forget: ({ id }) => commit(seek.removeClue(state, id)),
    'curse-done': ({ at }) => commit(seek.finishCurse(state, Number(at))),
    'thermo-start': () => {
      commit({ ...state, thermo: { ...state.me, time: Date.now() } });
      app.toast('Thermometer started. Off you go.');
    },
    'thermo-stop': () => commit({ ...state, thermo: null }),
    cross: ({ key }) => commit(seek.toggleCrossed(state, key)),
    moved: () => app.open({ type: 'moved' }),
    'confirm-moved': () => commit(seek.hiderMoved(state)),
    new: () => app.open({ type: 'new' }),
    restart: () => {
      commit(seek.newSearch());
      map.fitAll();
    },
  };

  function receivePlay({ uid, id, note }) {
    if (state.seen.includes(uid)) return app.toast('You’ve already opened that one.');
    const seen = [...state.seen, uid].slice(-200);
    const info = CARDS.find((card) => card.id === id);
    if (info.kind === 'curse') {
      commit(seek.addCurse({ ...state, seen }, id, note));
      return app.toast(`You’ve been cursed: ${info.name}`);
    }
    if (info.moves) {
      const minutes = info.lasts[SIZES.indexOf(app.setup.size)];
      commit({ ...seek.hiderMoved(state), seen, hold: Date.now() + minutes * 60000 });
      return app.toast(`The hider is moving. Stay put for ${minutes} minutes.`);
    }
    if (!state.pending) return app.toast('That card answers a question, but you aren’t waiting on one.');
    state = { ...state, seen };
    if (id === 'scramble') return scrambled(seek.seeded(uid));
    commit(seek.resolve(state, state.pending, 'refused'));
    return app.toast('No comment from the hider.');
  }

  function receive(link) {
    if (link.type === 'play') return receivePlay(link);
    if (link.type === 'ask') {
      if (state.seen.includes(link.ask.id)) return app.toast('That question is already in your notes.');
      if (state.pending) return app.toast('You’re still waiting on another question. Answer or cancel it first.');
      commit(seek.ask(state, link.ask));
      return app.toast('Question added to your notes.');
    }
    const next = seek.resolve(state, link.ask, link.answer);
    if (next === state) return app.toast('You’ve already logged that answer.');
    const before = seek.remaining(state, day()).length;
    commit(next);
    const ruledOut = before - seek.remaining(state, day()).length;
    return app.toast(`${answerText(link.ask, link.answer)}. ${ruledOut ? `${plural(ruledOut, 'stop')} ruled out.` : 'Nothing new ruled out.'}`);
  }

  return { mount, render, sheet, tick, actions, receive, enter: () => {} };
}
