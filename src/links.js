// How the phones talk without a server: each message carries a short link with
// everything the other app needs. Nothing in a link is trusted until it's checked.

import { CATEGORIES, answersTo } from './questions.js';
import { CARDS, SIZES } from './cards.js';
import { onIsland } from './geo.js';
import { isCode } from './live.js';

const number = (value) => String(Number(value.toFixed(5)));

const askFields = ({ id, cat, opt, at, from, times }) =>
  [id, cat, opt, ...at.map(number), ...(from ? from.map(number) : ['', '']), times].join(',');

export const askLink = (base, ask) => `${base}#ask=${askFields(ask)}`;
export const answerLink = (base, ask, answer) => `${base}#ans=${answer},${askFields(ask)}`;
// Chat apps drop punctuation from the end of a link, so every link ends in a letter or number.
const encodeNote = (note) => encodeURIComponent(note).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16)}`);
export const playLink = (base, play) => `${base}#play=${play.id},${encodeNote(play.note ?? '')},${play.uid}`;
export const setupLink = (base, { size, day }) => `${base}#setup=${size},${day}`;

export const gameLink = (base, code) => `${base}#game=${code}`;
// These three only travel in live games.
export const doneLink = (uid) => `#done=${uid}`; // a curse has been finished
export const dropLink = (id) => `#drop=${id}`; // a question won't be answered
export const roundLink = (id) => `#round=${id}`; // everyone starts again

const isId = (text) => /^[a-z0-9]{6}$/.test(text ?? '');

function position(lat, lon) {
  const number = /^-?\d{1,2}(\.\d{1,6})?$/;
  if (!number.test(lat) || !number.test(lon)) return null;
  const at = [Number(lat), Number(lon)];
  return onIsland(at) ? at : null;
}

function readAsk([id, cat, opt, lat, lon, lat2, lon2, times, ...rest]) {
  const option = CATEGORIES.find((category) => category.id === cat)?.options.find((o) => o.id === opt);
  const at = position(lat ?? '', lon ?? '');
  const from = cat === 'thermometer' ? position(lat2 ?? '', lon2 ?? '') : null;
  if (rest.length || !isId(id) || !option || !at || !/^[1-9]$/.test(times ?? '')) return null;
  if (cat === 'thermometer' && !from) return null;
  return { id, cat, opt, at, from, times: Number(times) };
}

const readers = {
  ask(fields) {
    const ask = readAsk(fields);
    return ask && { type: 'ask', ask };
  },
  ans([answer, ...fields]) {
    const ask = readAsk(fields);
    const known = answer === 'refused' || (ask && answersTo(ask).some(({ key }) => key === answer));
    return ask && known ? { type: 'ans', ask, answer } : null;
  },
  play([id, note = '', uid, ...rest]) {
    const card = CARDS.find((c) => c.id === id && c.tell);
    if (rest.length || !isId(uid) || !card) return null;
    try {
      return { type: 'play', uid, id, note: decodeURIComponent(note).slice(0, 40) };
    } catch {
      return null;
    }
  },
  setup([size, day, ...rest]) {
    if (rest.length || !SIZES.includes(size) || !/^[012]$/.test(day ?? '')) return null;
    return { type: 'setup', size, day: Number(day) };
  },
  game: ([code, ...rest]) => (rest.length || !isCode(code) ? null : { type: 'game', code }),
};

const liveReaders = {
  ...readers,
  done: ([uid, ...rest]) => (rest.length || !isId(uid) ? null : { type: 'done', uid }),
  drop: ([id, ...rest]) => (rest.length || !isId(id) ? null : { type: 'drop', id }),
  round: ([id, ...rest]) => (rest.length || !isId(id) ? null : { type: 'round', id }),
};

// Reads the body of one live message.
export function readMessage(body) {
  const [, type, fields] = /^#([a-z]+)=([^\s#]+)$/.exec(body) ?? [];
  return Object.hasOwn(liveReaders, type ?? '') ? liveReaders[type](fields.split(',')) : null;
}

// Finds the first usable link in any text: an address bar, or a whole pasted message.
export function readLink(text) {
  for (const [, type, body] of String(text).matchAll(/#(ask|ans|play|setup|game)=([^\s#]+)/g)) {
    const found = readers[type](body.split(','));
    if (found) return found;
  }
  return null;
}
