// What the seekers can ask, and how each answer is worked out.
//
// Every question is answered for the hider's stop, not for where they happen to
// be standing. That means one function can do both jobs: tell the hider the
// truthful answer, and tell the seekers which stops that answer rules out.
//
// An ask is { id, cat, opt, at, from, times }:
//   at     where the seekers are
//   from   where a thermometer started (thermometers only)
//   times  how many times this question has now been asked, which sets its price

import { LANDMARKS, PORTS, ROUTES, STATIONS, STOPS, TOWNS } from './island.js';
import { miles, milesText, milesToNearest, milesToShore, nearest } from './geo.js';

const NEWPORT = { name: 'Newport Bus Station', at: [50.6984, -1.2946] };
const SUMMIT = { name: 'St Boniface Down', at: [50.60350, -1.19873] };
const NEEDLES = LANDMARKS.find(({ name }) => name === 'The Needles');

const PLACES = {
  station: { one: 'railway station', list: STATIONS },
  port: { one: 'ferry terminal', list: PORTS },
  town: { one: 'town or big village', list: TOWNS },
  landmark: { one: 'landmark', list: LANDMARKS },
};

const MEASURES = {
  shore: { name: 'the shoreline', note: 'The Medina up to Newport Harbour counts, and so do the tidal creeks.', miles: milesToShore },
  station: { name: 'a railway station', miles: (at) => milesToNearest(STATIONS, at) },
  port: { name: 'a ferry terminal', miles: (at) => milesToNearest(PORTS, at) },
  landmark: { name: 'a landmark on the list', miles: (at) => milesToNearest(LANDMARKS, at) },
  newport: { name: 'Newport Bus Station', miles: (at) => miles(NEWPORT.at, at) },
  needles: { name: 'The Needles', miles: (at) => miles(NEEDLES.at, at) },
  summit: { name: 'St Boniface Down, the Island’s highest point', miles: (at) => miles(SUMMIT.at, at) },
};

const PHOTOS = {
  sky: 'The sky, with nothing else in the shot',
  tree: 'A whole tree',
  you: 'Yourself, arm’s length, no zoom',
  flag: 'Your bus stop or station sign, with the name covered',
  street: 'The widest road in your zone, from the pavement',
  building: 'The tallest building you can see from your stop',
  sea: 'The sea, or the highest ground you can see if there’s no sea',
  worship: 'A church, chapel or other place of worship',
  bench: 'The view from the nearest bench',
  fingerpost: 'A footpath signpost, with the path number covered',
  shop: 'A shop or pub front, with the name covered',
  wall: 'The nearest stone wall, close up',
};

const fromEntries = (object, name) => Object.entries(object).map(([id, value]) => ({ id, name: name(value) }));

export const CATEGORIES = [
  {
    id: 'matching', name: 'Matching', minutes: 5, rule: 'Is yours the same as ours?',
    options: [
      ...fromEntries(PLACES, ({ one }) => `Nearest ${one}`),
      { id: 'half', name: 'Half of the Island, split at Newport Bus Station' },
      ...ROUTES.map(({ id, name }) => ({ id: `bus-${id}`, name: `Bus route ${id}`, detail: name, route: id })),
    ],
  },
  {
    id: 'measuring', name: 'Measuring', minutes: 5, rule: 'Are you closer to it than we are?',
    options: fromEntries(MEASURES, ({ name }) => name[0].toUpperCase() + name.slice(1)),
  },
  {
    id: 'radar', name: 'Radar', minutes: 5, rule: 'Are you within this distance of us?',
    options: [0.25, 0.5, 1, 2, 3, 5, 8, 12].map((d) => ({ id: String(d), name: milesText(d) })),
  },
  {
    id: 'thermometer', name: 'Thermometer', minutes: 5, rule: 'We’ve travelled this far. Are we hotter or colder?',
    options: [0.5, 2, 5, 10].map((d) => ({ id: String(d), name: `At least ${milesText(d)}` })),
  },
  {
    id: 'tentacles', name: 'Tentacles', minutes: 5, rule: 'Of these places near us, which are you closest to?',
    options: [
      { id: 'landmark', name: 'Landmarks within 5 miles', places: 'landmark', miles: 5 },
      { id: 'town', name: 'Towns and big villages within 5 miles', places: 'town', miles: 5 },
      { id: 'station', name: 'Railway stations within 3 miles', places: 'station', miles: 3 },
    ],
  },
  {
    id: 'photo', name: 'Photo', minutes: 10, rule: 'Send us a photo of this.',
    options: fromEntries(PHOTOS, (name) => name),
  },
];

const categories = new Map(CATEGORIES.map((category) => [category.id, category]));
export const categoryOf = (ask) => categories.get(ask.cat);
export const optionOf = (ask) => categoryOf(ask)?.options.find(({ id }) => id === ask.opt);

const isWest = (at) => at[1] < NEWPORT.at[1];

// The places a tentacles question is about, in the order they appear in island.js.
function inReach(ask) {
  const option = optionOf(ask);
  return PLACES[option.places].list
    .map((place, index) => ({ key: `p${index}`, ...place }))
    .filter((place) => miles(place.at, ask.at) <= option.miles);
}

// The bus routes that call within a short walk of the seekers.
export function routesNear(at, distance = 0.25) {
  const near = new Set(STOPS.filter((stop) => miles(stop.at, at) <= distance).flatMap((stop) => stop.routes));
  return ROUTES.map(({ id }) => id).filter((id) => near.has(id));
}

const yesNo = (value) => (value ? 'yes' : 'no');

// The truthful answer for someone whose hiding stop is `stop`.
export function answerFor(ask, stop) {
  const { cat, opt, at, from } = ask;
  if (cat === 'matching') {
    const option = optionOf(ask);
    if (option.route) return yesNo(stop.routes.includes(option.route));
    if (opt === 'half') return yesNo(isWest(stop.at) === isWest(at));
    const { list } = PLACES[opt];
    return yesNo(nearest(list, stop.at) === nearest(list, at));
  }
  if (cat === 'measuring') return MEASURES[opt].miles(stop.at) < MEASURES[opt].miles(at) ? 'closer' : 'further';
  if (cat === 'radar') return yesNo(miles(stop.at, at) <= Number(opt));
  if (cat === 'thermometer') return miles(stop.at, at) < miles(stop.at, from) ? 'hotter' : 'colder';
  if (cat === 'tentacles') {
    if (miles(stop.at, at) > optionOf(ask).miles) return 'none';
    return nearest(inReach(ask), stop.at)?.key ?? 'none';
  }
  return 'sent';
}

// Every answer the seekers could get back, with the words for each.
export function answersTo(ask) {
  const option = optionOf(ask);
  switch (ask.cat) {
    case 'matching': return [{ key: 'yes', text: 'Yes' }, { key: 'no', text: 'No' }];
    case 'measuring': return [{ key: 'closer', text: 'Closer' }, { key: 'further', text: 'Further' }];
    case 'radar': return [{ key: 'yes', text: 'Yes' }, { key: 'no', text: 'No' }];
    case 'thermometer': return [{ key: 'hotter', text: 'Hotter' }, { key: 'colder', text: 'Colder' }];
    case 'tentacles': return [
      ...inReach(ask).map(({ key, name }) => ({ key, text: name })),
      { key: 'none', text: `None, I’m more than ${milesText(option.miles)} from you` },
    ];
    default: return [{ key: 'sent', text: 'Photo sent' }];
  }
}

export const answerText = (ask, key) =>
  (key === 'refused' ? 'No comment' : answersTo(ask).find((answer) => answer.key === key)?.text ?? '');

// The question in words, as the hider reads it.
export function questionText(ask) {
  const { cat, opt, at } = ask;
  const option = optionOf(ask);
  if (cat === 'matching') {
    if (option.route) return `Does bus route ${option.route} stop at your stop?`;
    if (opt === 'half') return `Is your stop ${isWest(at) ? 'west' : 'east'} of Newport Bus Station, like us?`;
    const { one, list } = PLACES[opt];
    return `Is ${nearest(list, at).name} your nearest ${one}? It’s ours.`;
  }
  if (cat === 'measuring') return `Is your stop closer to ${MEASURES[opt].name} than we are, or further?`;
  if (cat === 'radar') return `Is your stop within ${milesText(Number(opt))} of us?`;
  if (cat === 'thermometer') return `We’ve just travelled at least ${milesText(Number(opt))}. Are we hotter or colder?`;
  if (cat === 'tentacles') {
    return `We’re within ${milesText(option.miles)} of these. Which is your stop closest to? ${inReach(ask).map(({ name }) => name).join(', ')}.`;
  }
  return `Send us a photo: ${option.name[0].toLowerCase()}${option.name.slice(1)}.`;
}

export const measureNote = (ask) => (ask.cat === 'measuring' && MEASURES[ask.opt].note) || '';

// Why a question can't be asked from here, or null if it can.
export function askProblem(ask) {
  if (ask.cat === 'thermometer' && miles(ask.from, ask.at) < Number(ask.opt)) return 'You haven’t travelled that far yet.';
  if (ask.cat === 'tentacles' && inReach(ask).length < 2) return 'There aren’t two of these near enough to you.';
  const route = ask.cat === 'matching' && optionOf(ask).route;
  if (route && !routesNear(ask.at).includes(route)) return 'You have to be at a stop on this route.';
  return null;
}
