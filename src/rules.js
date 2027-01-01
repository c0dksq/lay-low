// The rules page. Numbers come from the same data the game uses, so they always match.

import { CARDS, HAND_LIMIT, QUESTIONS } from './cards.js';
import { ROUTES, STATIONS, TIMETABLE } from './island.js';
import { CATEGORIES } from './questions.js';
import { HIDING_MINUTES } from './clock.js';
import { MIN_BUSES } from './seeker.js';
import { canGoLive } from './live.js';
import { cardSummary, costText, gameText } from './ui.js';

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function runDays(runs) {
  if (runs.length === 7) return 'Every day';
  const isRun = runs.length > 2 && runs.at(-1) - runs[0] === runs.length - 1;
  return isRun ? `${DAYS[runs[0]]} to ${DAYS[runs.at(-1)]}` : runs.map((day) => DAYS[day]).join(', ');
}

const date = (text, options) => new Intl.DateTimeFormat('en-GB', options)
  .format(new Date(`${text.slice(0, 4)}-${text.slice(4, 6)}-${text.slice(6)}T12:00`));

const count = (kind) => CARDS.filter((card) => card.kind === kind).reduce((sum, card) => sum + card.count, 0);

const busRows = ROUTES.map(({ id, name, runs, days }) => `<tr>
  <th scope="row">${id}</th><td>${name}<small>${runDays(runs)}</small></td>
  ${days.map((day) => `<td>${day ? day[2] : 'None'}</td>`).join('')}</tr>`).join('');

const questionRows = QUESTIONS.map(({ id, name, draw, keep }) => {
  const category = CATEGORIES.find((c) => c.id === id);
  return `<tr><td><b>${name}</b>${category.rule}</td><td>Draw ${draw}, keep ${keep}</td></tr>`;
}).join('');

const minutesFor = (cat) => CATEGORIES.find(({ id }) => id === cat).minutes;

const cardList = (kind, size) => CARDS.filter((card) => card.kind === kind).map((card) => {
  const cost = costText(card, size);
  return `<li><b>${card.name}</b>${card.count > 1 ? ` (${card.count} cards)` : ''}. ${cardSummary(card, size)}${cost ? ` <i>To play:</i> ${cost}` : ''}</li>`;
}).join('');

const SECTIONS = [
  ['idea', 'The idea', () => `
    <p>One of you takes a bus or train somewhere on the Island and hides. Everyone else works together to find them, by asking questions and chasing them around the network.</p>
    <p>Each answer earns the hider cards, which buy time or cause trouble. When the hider is found, someone else hides. Whoever stays hidden longest in a single round wins.</p>`],
  ['before', 'Before you start', (size) => `
    <ul>
      <li>Everyone opens this site and sets the same game length and day. You can send the setup to the others from the first screen.</li>
      <li>Make a group chat with everyone in it. ${canGoLive ? 'You need it for photos, and for anything that won’t send another way.' : 'All the questions and answers go through it.'}</li>
      ${canGoLive ? `<li>One of you starts a live game and sends the invite to the chat. Questions, answers and curses then appear on everyone’s phone while the site is open. Without signal, they wait and go out when it’s back.</li>
      <li>Phones don’t buzz for live messages, so nudge the hider in the chat when you ask something.</li>` : ''}
      <li>Seekers turn on live location sharing, in WhatsApp or similar, so the hider can watch them coming. The hider’s stays off.</li>
      <li>Pick a finish time that gets everyone home. Check the last buses below before you choose it.</li>
      <li>Bring a coin, a pen, paper and a charged phone.</li>
    </ul>
    <h3>Tickets</h3>
    <p>Checked on 1 January 2027: a single bus fare is £2. A 24-hour Rover ticket covers every route here for £11.40 in the Southern Vectis app, or £11.70 from the driver. A group Rover for up to five people is £31.50 in the app. Trains need their own ticket.</p>`],
  ['round', 'Playing a round', (size) => `
    <ol>
      <li><b>Hide.</b> The hider gets ${HIDING_MINUTES[size]} minutes to travel anywhere on the network. The seekers wait where they started and don’t peek.</li>
      <li><b>Settle on a stop.</b> When the time is up, the hider must be at a bus stop or train station on the map. That’s their hiding stop, and they choose it in the app.</li>
      <li><b>Seek.</b> The hider’s clock starts. Seekers can ask questions and travel as they like.</li>
      <li><b>Close in.</b> Once the seekers get off inside the hiding zone, the hider has to stay put.</li>
      <li><b>Found.</b> The round ends when a seeker spots the hider and is close enough to touch them. The next hider starts from there, after a 10-minute break.</li>
    </ol>`],
  ['travel', 'Getting around', () => `
    <p>Everyone travels by Southern Vectis bus, Island Line train, or on foot. No cars, taxis, bikes or lifts.</p>
    <p>Two things to agree before you start: whether the Cowes Floating Bridge counts, and whether the steam railway does. If nobody mentions them, they don’t.</p>`],
  ['zone', 'Hiding stops and zones', () => `
    <ul>
      <li>The hiding zone is everywhere within ¼ mile of the hiding stop. The hider can move around inside it until the seekers arrive.</li>
      <li>A bus stop only counts if at least ${MIN_BUSES} public buses call there on the day you’re playing. The app only offers stops that do.</li>
      <li>The train stations are ${STATIONS.slice(0, -1).map(({ name }) => name).join(', ')} and ${STATIONS.at(-1).name}. Smallbrook Junction doesn’t count, because the only way out is by steam train.</li>
      <li>The final hiding spot has to be somewhere anyone can go for free, at the time you’re there. No homes, gardens, hotel rooms, toilets or ticketed attractions.</li>
    </ul>`],
  ['questions', 'Asking questions', () => `
    <p>Ask one at a time. The hider always tells the truth, and has ${minutesFor('radar')} minutes to answer, or ${minutesFor('photo')} for a photo.</p>
    <table class="kinds">
      <thead><tr><th scope="col">Question</th><th scope="col">Hider’s cards</th></tr></thead>
      <tbody>${questionRows}</tbody>
    </table>
    <ul>
      <li><b>Questions are about the hiding stop,</b> not the exact spot where the hider is standing. Photos can be taken anywhere in the zone.</li>
      <li>Answer late and the hider’s clock is paused until they do, and they draw no cards.</li>
      <li>Asking the same question again costs double: the hider draws for it twice. A third time costs triple.</li>
      <li>To ask about a bus route, the seekers have to be at a stop it serves.</li>
      <li>A thermometer starts where you mark it and ends where you ask it. The distance is a straight line between the two.</li>
      <li>If the hider can’t take a photo without leaving their final spot, they say so and still draw a card.</li>
      <li>Seekers can look things up online, but not on Street View.</li>
    </ul>`],
  ['cards', 'The hider’s cards', (size) => `
    <p>The deck has ${count('time')} time bonuses, ${count('power')} powerups and ${count('curse')} curses. The hider can hold ${HAND_LIMIT}. With a full hand, they have to play or discard something before drawing.</p>
    <p>Time bonuses count only if they’re still in the hider’s hand when they’re found.</p>
    <details><summary>All the powerups</summary><ul>${cardList('power', size)}</ul></details>
    <details><summary>All the curses</summary><ul>${cardList('curse', size)}</ul></details>
    <p>If a curse is impossible or unsafe where you are, tell the hider. They take the card back and play something else.</p>`],
  ['endgame', 'The endgame', () => `
    <p>It begins when the seekers are inside the hiding zone and off the bus or train. The hider must stop moving, in their final spot, until they’re found.</p>
    <p>Seekers can keep asking questions. The hider can keep playing cards, except Slip away.</p>`],
  ['score', 'Scoring', () => `
    <p>A hider’s score is the time on their clock plus any time bonuses in their hand. Hiding time, pauses and moves don’t count. If you hide more than once, only your best round counts.</p>`],
  ['safe', 'Staying safe', () => `
    <ul>
      <li>Keep back from cliff edges, and off the beach beneath them. The Island’s cliffs crumble, and some beaches are cut off at high tide.</li>
      <li>Stay off the railway line, private land and farmland away from footpaths.</li>
      <li>Many country roads have no pavement. Cross carefully, and don’t hide beside a fast road after dark.</li>
      <li>No game is worth running for a bus across a road.</li>
      <li>If anyone wants to stop, the game stops.</li>
    </ul>`],
  ['buses', 'Buses and trains', () => `
    <p>The times below are when the last bus of the day sets off from either end of the route. The last one going your way can be earlier. They’re from the timetable for ${date(TIMETABLE.from, { day: 'numeric', month: 'long' })} to ${date(TIMETABLE.to, { day: 'numeric', month: 'long', year: 'numeric' })}. Check <a href="https://www.islandbuses.info/services">Southern Vectis</a> on the day, as diversions are common.</p>
    <table class="buses">
      <thead><tr><th scope="col">Route</th><th scope="col">Where and when</th><th scope="col">Mon–Fri</th><th scope="col">Sat</th><th scope="col">Sun</th></tr></thead>
      <tbody>${busRows}</tbody>
    </table>
    <p>School buses, night buses and the summer Breezers aren’t part of the game.</p>
    <p>Island Line trains run between Ryde Pier Head and Shanklin. This site doesn’t hold train times, so check <a href="https://www.nationalrail.co.uk/">National Rail</a> before you set off.</p>`],
];

export function rulesPage({ size, day }) {
  return `<article class="rules">
    <h2 class="rules__title">How to play</h2>
    <p class="rules__lead">Hide and seek across the Isle of Wight, by bus and train. Times are shown for a ${gameText({ size, day }).toLowerCase().split(' on ')[0]}.</p>
    <nav class="rules__nav" aria-label="Rules sections">${SECTIONS.map(([id, title]) => `<button data-do="jump" data-id="${id}">${title}</button>`).join('')}</nav>
    ${SECTIONS.map(([id, title, body]) => `<section id="rules-${id}"><h2 tabindex="-1">${title}</h2>${body(size)}</section>`).join('')}
    <p class="rules__credit">Bus times and stops are from Southern Vectis and the Department for Transport, and the outline is from the Office for National Statistics. They contain public sector information licensed under the <a href="https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/">Open Government Licence v3.0</a>. Landmarks are from Wikidata.</p>
  </article>`;
}
