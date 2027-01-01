// Small helpers shared by every screen.

import { SIZES } from './cards.js';
import { fill } from './game.js';
import { nearest } from './geo.js';
import { STOPS } from './island.js';

export const $ = (id) => document.getElementById(id);

export const escapeHtml = (text) => String(text).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
export const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

export const SIZE_NAMES = { small: 'Half day', medium: 'Full day', large: 'Two days' };
export const DAY_NAMES = ['Weekday', 'Saturday', 'Sunday'];
export const dayText = (day) => (day ? DAY_NAMES[day] : 'weekday');

const GAME_NAMES = { small: 'Half-day', medium: 'Full-day', large: 'Two-day' };
export const gameText = ({ size, day }) => `${GAME_NAMES[size]} game on a ${dayText(day)}`;

export const KIND_NAMES = { time: 'Time bonus', power: 'Powerup', curse: 'Curse' };
const COST_NAMES = { power: 'powerup', time: 'time bonus' };
export const costName = (only) => COST_NAMES[only] ?? 'card';

export const minutesOn = (info, size) => info.minutes[SIZES.indexOf(size)];
export const cardTitle = (info, size) => (info.minutes ? `+${minutesOn(info, size)} min` : info.name);

export function cardSummary(info, size) {
  if (info.minutes) return `Adds ${minutesOn(info, size)} minutes to your time if you’re holding it when you’re found.`;
  return fill(info.text ?? info.tell, size);
}

export function costText({ cost }, size) {
  if (!cost) return '';
  const parts = [];
  if (cost.discard === 'hand') parts.push('Discard the rest of your hand.');
  else if (cost.discard === 1) parts.push(`Discard 1 other ${costName(cost.only)}.`);
  else if (cost.discard) parts.push(`Discard ${cost.discard} other cards.`);
  if (cost.task) parts.push(fill(cost.task, size));
  return parts.join(' ');
}

export const clockTime = (at) =>
  new Intl.DateTimeFormat('en-GB', { hour: 'numeric', minute: '2-digit' }).format(at);

export function agoText(at, now = Date.now()) {
  const minutes = Math.floor((now - at) / 60000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  return `at ${clockTime(at)}`;
}

export const stopLabel = (stop) => (stop.place && !stop.name.includes(stop.place) ? `${stop.name}, ${stop.place}` : stop.name);

export const placeLabel = (at) => `near ${stopLabel(nearest(STOPS, at))}`;

// Where the seekers were when they asked, for anyone reading the message without the app.
export function whereText({ cat, at, from }) {
  if (cat === 'photo') return '';
  return from ? `We started ${placeLabel(from)} and we’re now ${placeLabel(at)}.` : `We’re ${placeLabel(at)}.`;
}

export function stopBuses(stop, day) {
  if (!stop.buses) return 'Island Line trains';
  const routes = `${stop.routes.length === 1 ? 'Route' : 'Routes'} ${stop.routes.join(', ')}`;
  const count = stop.buses[day];
  if (!count) return `${routes}. ${day ? `No buses on a ${dayText(day)}` : 'Doesn’t run every weekday'}`;
  return `${routes}. ${count === 1 ? '1 bus' : `${count} buses`} a day`;
}

// Saving, which quietly does nothing if the browser won't allow it.
export function load(key, isValid) {
  try {
    const saved = JSON.parse(localStorage.getItem(key));
    return isValid(saved) ? saved : null;
  } catch {
    return null;
  }
}

export function save(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch { /* storage is full or blocked: the game still works until the tab closes */ }
}

export function locate() {
  return new Promise((done, fail) => {
    if (!navigator.geolocation) fail(new Error('This phone can’t share its location here. Choose a stop instead.'));
    else {
      navigator.geolocation.getCurrentPosition(
        ({ coords }) => done([Number(coords.latitude.toFixed(5)), Number(coords.longitude.toFixed(5))]),
        ({ code }) => fail(new Error(code === 1
          ? 'Location is turned off for this site. Choose a stop instead.'
          : 'Couldn’t find your location. Try again, or choose a stop instead.')),
        { enableHighAccuracy: true, timeout: 12000, maximumAge: 20000 },
      );
    }
  });
}
