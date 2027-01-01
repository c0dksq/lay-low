// The whole deck lives here. Change a count, rewrite a curse or add a new one,
// then start a new game to play with it.
//
// Numbers that depend on game size are written {small|medium|large}.
//
// Every card has:
//   id      unique, never shown
//   kind    'time' | 'power' | 'curse'
//   count   how many copies are in the deck
//   name    the title on the card
//
// Time cards:   minutes  [small, medium, large]
// Other cards:
//   text    what the card does, as the hider reads it (optional for curses)
//   tell    the message the seekers receive; leave it out to keep the play secret
//   cost    what the hider pays to play it, any of:
//             { discard: 1 }                     discard that many cards
//             { discard: 1, only: 'power' }      ...of one kind
//             { discard: 'hand' }                discard everything left
//             { task: 'Flip a coin...' }         something to do in real life
//   then    what happens in the app afterwards, any of:
//             { draw: 2 }          draw and keep that many cards
//             { handLimit: 1 }     raise the hand limit
//             { copy: true }       copy a card in hand
//             { freeQuestions: 1 } the next questions earn no cards
//             { extraDraws: 2 }    the next questions draw 2 more cards each
//   ask     label for a detail the hider types in before sending

export const SIZES = ['small', 'medium', 'large'];

export const HAND_LIMIT = 6;

// How many bonus cards each question draws while an extraDraws effect is active.
export const EXTRA_DRAW_CARDS = 2;

export const QUESTIONS = [
  { id: 'matching', name: 'Matching', draw: 3, keep: 1 },
  { id: 'measuring', name: 'Measuring', draw: 3, keep: 1 },
  { id: 'radar', name: 'Radar', draw: 2, keep: 1 },
  { id: 'thermometer', name: 'Thermometer', draw: 2, keep: 1 },
  { id: 'tentacles', name: 'Tentacles', draw: 4, keep: 2 },
  { id: 'photo', name: 'Photo', draw: 1, keep: 1 },
];

export const CARDS = [
  // Time bonuses ------------------------------------------------------------
  { id: 'time-1', kind: 'time', count: 25, name: 'Time bonus', minutes: [2, 3, 5] },
  { id: 'time-2', kind: 'time', count: 15, name: 'Time bonus', minutes: [4, 6, 10] },
  { id: 'time-3', kind: 'time', count: 10, name: 'Time bonus', minutes: [6, 9, 15] },
  { id: 'time-4', kind: 'time', count: 3, name: 'Time bonus', minutes: [8, 12, 20] },
  { id: 'time-5', kind: 'time', count: 2, name: 'Time bonus', minutes: [12, 18, 30] },

  // Powerups ----------------------------------------------------------------
  {
    id: 'quick-swap', kind: 'power', count: 4, name: 'Quick swap',
    text: 'Trade 1 other card for 2 new ones.',
    cost: { discard: 1 }, then: { draw: 2 },
  },
  {
    id: 'big-swap', kind: 'power', count: 4, name: 'Big swap',
    text: 'Trade 2 other cards for 3 new ones.',
    cost: { discard: 2 }, then: { draw: 3 },
  },
  {
    id: 'deep-pockets', kind: 'power', count: 2, name: 'Deep pockets',
    text: 'Draw 1 card, and hold one more card than usual for the rest of this run.',
    then: { draw: 1, handLimit: 1 },
  },
  {
    id: 'carbon-copy', kind: 'power', count: 2, name: 'Carbon copy',
    text: 'Make a copy of any other card in your hand.',
    then: { copy: true },
  },
  {
    id: 'slip-away', kind: 'power', count: 1, name: 'Slip away',
    text: 'Leave your hiding spot and find a new one. You can’t play this once the seekers have reached your zone.',
    tell: 'I’m on the move, and I’ve sent you the station I’m leaving. Stay where you are and hold your questions for {10|20|60} minutes while I find a new spot. My clock is paused until then.',
    cost: { discard: 'hand', task: 'Send the seekers your current station.' },
  },
  {
    id: 'scramble', kind: 'power', count: 4, name: 'Scramble',
    text: 'Swap the question you were just asked for a random one from the same category.',
    tell: 'I’m scrambling that question. Pick a different one from the same category at random and I’ll answer that instead. The original still counts as unasked.',
  },
  {
    id: 'no-comment', kind: 'power', count: 4, name: 'No comment',
    text: 'Refuse to answer the question you were just asked. You draw no cards for it.',
    tell: 'No comment. I’m not answering that question, and it still counts as asked.',
  },

  // Curses ------------------------------------------------------------------
  {
    id: 'say-cheese', kind: 'curse', count: 1, name: 'Say cheese',
    tell: 'Before your next question, get a photo of your whole team taken by someone you’ve never met, and send it to me. No selfies.',
    cost: { task: 'Send the seekers a selfie first. Check what’s behind you.' },
  },
  {
    id: 'quiet-car', kind: 'curse', count: 1, name: 'Quiet car',
    tell: 'For the next {15|30|45} minutes, no talking to each other on board any vehicle. Notes and gestures are fine. Every slip adds 2 minutes.',
    cost: { discard: 1 },
  },
  {
    id: 'street-spelling', kind: 'curse', count: 1, name: 'Street spelling',
    tell: 'Before your next question, spell my word using the first letters of {4|5|6} different signs. Photograph them in order.',
    cost: { task: 'Choose a real word with exactly {4|5|6} letters.' },
    ask: 'Your word',
  },
  {
    id: 'slow-lane', kind: 'curse', count: 1, name: 'Slow lane',
    tell: 'No running for the next {20|40|60} minutes, not even for a closing door. If anyone runs, everyone stands still for 3 minutes.',
    cost: { task: 'The seekers must be on foot right now.' },
  },
  {
    id: 'prime-address', kind: 'curse', count: 1, name: 'Prime address',
    tell: 'Before your next question, send me a photo of a building number that is a prime above 100.',
    cost: { task: 'Name the first three primes above 100 without looking them up.' },
  },
  {
    id: 'color-coded', kind: 'curse', count: 1, name: 'Color coded',
    tell: 'Before your next question, every one of you must be wearing or holding something in my color. Send a photo to prove it.',
    cost: { discard: 1 },
    ask: 'Your color',
  },
  {
    id: 'long-haul', kind: 'curse', count: 1, name: 'Long haul',
    tell: 'The next vehicle you board, you must stay on for at least {2|3|5} stops.',
    cost: { discard: 2 },
  },
  {
    id: 'missed-connection', kind: 'curse', count: 1, name: 'Missed connection',
    tell: 'Let the next vehicle you want to board leave without you. You can take the one after it.',
    cost: { discard: 1, only: 'power' },
  },
  {
    id: 'paper-trail', kind: 'curse', count: 1, name: 'Paper trail',
    tell: 'Before your next question, find a piece of paper with today’s date printed on it and send me a photo. Receipts and tickets count.',
    cost: { task: 'Have a ticket or receipt from today on you.' },
  },
  {
    id: 'weather-report', kind: 'curse', count: 1, name: 'Weather report',
    tell: 'Before your next question, film a 20-second weather forecast for where you’re standing. If the presenter laughs, start over.',
    cost: { task: 'Send the seekers a 10-second forecast of your own.' },
  },
  {
    id: 'courtroom-sketch', kind: 'curse', count: 1, name: 'Courtroom sketch',
    tell: 'Before your next question, draw something you can see and send me the sketch. I get one guess a minute. You’re free when I get it right, or after {5|10|15} minutes.',
    cost: { task: 'Be ready to guess. Miss a minute and the curse ends.' },
  },
  {
    id: 'arms-reach', kind: 'curse', count: 1, name: 'Arm’s reach',
    tell: 'For the next {20|40|60} minutes, stay within arm’s reach of a teammate whenever you’re on foot. If you drift apart, stop for 2 minutes.',
    cost: { discard: 1 },
  },
  {
    id: 'lights-out', kind: 'curse', count: 1, name: 'Lights out',
    tell: 'No map apps for the next {10|20|30} minutes. Street signs, posted maps and asking for directions are all fine.',
    cost: { discard: 2 },
  },
  {
    id: 'bad-poetry', kind: 'curse', count: 1, name: 'Bad poetry',
    tell: 'Before your next question, send me a rhyming four-line poem that names the last station you used.',
    cost: { task: 'Announce this curse in a rhyme.' },
  },
  {
    id: 'bench-tour', kind: 'curse', count: 1, name: 'Bench tour',
    tell: 'Before your next question, sit on {3|4|5} different benches and send me the view from each one.',
    cost: { task: 'Be sitting down when you play this.' },
  },
  {
    id: 'higher-ground', kind: 'curse', count: 1, name: 'Higher ground',
    tell: 'Ask your next question from a spot that is higher up than where you are now. Any public place counts.',
    cost: { task: 'The seekers must be at street level or below.' },
  },
  {
    id: 'cold-trail', kind: 'curse', count: 1, name: 'Cold trail',
    tell: 'Stop where you are. Nobody goes anywhere for {5|10|20} minutes. If you’re on a vehicle, this starts when you get off at the next stop.',
    cost: { discard: 'hand' },
  },
  {
    id: 'living-statue', kind: 'curse', count: 1, name: 'Living statue',
    tell: 'Before your next question, find a statue, mural or poster of a person and send me a photo of one of you copying the pose.',
    cost: { task: 'Hold a pose of your own for 30 seconds.' },
  },
  {
    id: 'heads-or-wait', kind: 'curse', count: 1, name: 'Heads or wait',
    tell: 'Flip a coin before every question. On tails, wait 5 minutes before you can ask it. The curse ends after {1|2|3} tails.',
    cost: { task: 'Flip a coin. On tails, this card does nothing.' },
  },
  {
    id: 'round-trip', kind: 'curse', count: 1, name: 'Round trip',
    tell: 'Before your next question, go back to the last station or stop you used.',
    cost: { discard: 1, only: 'time' },
  },
  {
    id: 'open-tab', kind: 'curse', count: 1, name: 'Open tab',
    tell: 'I draw 2 extra cards for each of your next 2 questions.',
    cost: { discard: 1 }, then: { extraDraws: 2 },
  },
  {
    id: 'local-knowledge', kind: 'curse', count: 1, name: 'Local knowledge',
    tell: 'Before your next question, find a plaque or information board and send me one fact from it that none of you knew. I won’t draw any cards for that question.',
    cost: { task: 'You won’t draw any cards for their next question.' },
    then: { freeQuestions: 1 },
  },
  {
    id: 'seven-words', kind: 'curse', count: 1, name: 'Seven words',
    tell: 'For the next {20|40|60} minutes, every message you send me must be exactly seven words long. I’ll ignore any that aren’t.',
    cost: { task: 'Reply in seven words too while this lasts.' },
  },
  {
    id: 'stair-tax', kind: 'curse', count: 1, name: 'Stair tax',
    tell: 'For the next {30|60|90} minutes, take the stairs wherever there are stairs. Anyone who needs step-free access is exempt.',
    cost: { discard: 2 },
  },
];
