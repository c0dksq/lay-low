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
//   blocks  true if the seekers can't ask again until they've done it
//   lasts   minutes it runs for  [small, medium, large]
//   replaces  true if it's played instead of answering a question
//   moves   true if the hider changes stops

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
    text: 'Leave your hiding stop for a new one. Your clock stops for {30|45|60} minutes while you travel. You can’t play this once the seekers have reached your zone.',
    tell: 'I’m on the move. Stay where you are and hold your questions for {30|45|60} minutes while I travel to a new stop. My clock is stopped until then. I’m leaving:',
    cost: { discard: 'hand' }, lasts: [30, 45, 60], moves: true,
    ask: 'The stop you’re leaving',
  },
  {
    id: 'scramble', kind: 'power', count: 4, name: 'Scramble',
    text: 'Swap the question you were just asked for a random one from the same category. You can’t scramble a thermometer.',
    tell: 'I’m scrambling that question. Ask me a different one from the same category, chosen at random. The original still counts as unasked.',
    replaces: true,
  },
  {
    id: 'no-comment', kind: 'power', count: 4, name: 'No comment',
    text: 'Refuse to answer the question you were just asked. You draw no cards for it.',
    tell: 'No comment. I’m not answering that question, and it still counts as asked.',
    replaces: true,
  },

  // Curses ------------------------------------------------------------------
  {
    id: 'say-cheese', kind: 'curse', count: 1, name: 'Say cheese', blocks: true,
    tell: 'Before your next question, get a photo of your whole team taken by someone you’ve never met, and send it to me. No selfies.',
    cost: { task: 'Send the seekers a selfie first. Check what’s behind you.' },
  },
  {
    id: 'quiet-top-deck', kind: 'curse', count: 1, name: 'Quiet top deck', lasts: [15, 30, 45],
    tell: 'For the next {15|30|45} minutes, no talking to each other on any bus or train. Notes and gestures are fine. You can still thank the driver.',
    cost: { discard: 1 },
  },
  {
    id: 'street-spelling', kind: 'curse', count: 1, name: 'Street spelling', blocks: true,
    tell: 'Before your next question, spell my word using the first letters of {4|5|6} different signs. Photograph them in order.',
    cost: { task: 'Choose a real word with exactly {4|5|6} letters.' },
    ask: 'Your word',
  },
  {
    id: 'island-time', kind: 'curse', count: 1, name: 'Island time', lasts: [20, 40, 60],
    tell: 'You’re on Island time. No running for the next {20|40|60} minutes, not even for a bus. If anyone runs, everyone stands still for 3 minutes.',
    cost: { task: 'The seekers must be on foot right now.' },
  },
  {
    id: 'fingerpost', kind: 'curse', count: 1, name: 'Fingerpost', blocks: true,
    tell: 'Before your next question, find a public footpath signpost and send me a photo with the path number showing.',
    cost: { task: 'Send the seekers a photo of any sign, with its words covered.' },
  },
  {
    id: 'colour-coded', kind: 'curse', count: 1, name: 'Colour coded', blocks: true,
    tell: 'Before your next question, every one of you must be wearing or holding something in my colour. Send a photo to prove it.',
    cost: { discard: 1 },
    ask: 'Your colour',
  },
  {
    id: 'scenic-route', kind: 'curse', count: 1, name: 'Scenic route',
    tell: 'Stay on the next bus or train you board for at least {3|5|8} stops. If it reaches the end of the line first, you’re free.',
    cost: { discard: 2 },
  },
  {
    id: 'missed-connection', kind: 'curse', count: 1, name: 'Missed connection',
    tell: 'Let the next bus or train you want to catch leave without you. If there isn’t another within 30 minutes, catch it, but stay put for 5 minutes when you get off.',
    cost: { discard: 1, only: 'power' },
  },
  {
    id: 'paper-trail', kind: 'curse', count: 1, name: 'Paper trail', blocks: true,
    tell: 'Before your next question, find a piece of paper with today’s date printed on it and send me a photo. Receipts and bus tickets count.',
    cost: { task: 'Have a ticket or receipt from today on you.' },
  },
  {
    id: 'shipping-forecast', kind: 'curse', count: 1, name: 'Shipping forecast', blocks: true,
    tell: 'Before your next question, record a 20-second shipping forecast for sea area Wight, based on the weather around you. If the reader laughs, start again.',
    cost: { task: 'Send the seekers a 10-second forecast of your own.' },
  },
  {
    id: 'courtroom-sketch', kind: 'curse', count: 1, name: 'Courtroom sketch', blocks: true, lasts: [5, 10, 15],
    tell: 'Before your next question, draw something you can see and send me the sketch. I get one guess a minute. You’re free when I get it right, or after {5|10|15} minutes.',
    cost: { task: 'Be ready to guess. Miss a minute and the curse ends.' },
  },
  {
    id: 'arms-reach', kind: 'curse', count: 1, name: 'Arm’s reach', lasts: [20, 40, 60],
    tell: 'For the next {20|40|60} minutes, stay within arm’s reach of a teammate whenever you’re on foot. If you drift apart, stop for 2 minutes.',
    cost: { discard: 1 },
  },
  {
    id: 'no-signal', kind: 'curse', count: 1, name: 'No signal', lasts: [10, 20, 30],
    tell: 'No looking at any map on a phone for the next {10|20|30} minutes, including the one in this app. Bus stop maps, road signs and asking for directions are all fine.',
    cost: { discard: 2 },
  },
  {
    id: 'tennyson', kind: 'curse', count: 1, name: 'Tennyson’s revenge', blocks: true,
    tell: 'Before your next question, send me a rhyming four-line poem that names the last stop you got off at.',
    cost: { task: 'Announce this curse in a rhyme.' },
  },
  {
    id: 'bench-tour', kind: 'curse', count: 1, name: 'Bench tour', blocks: true,
    tell: 'Before your next question, sit on {2|3|4} different benches and send me the view from each one.',
    cost: { task: 'Be sitting down when you play this.' },
  },
  {
    id: 'sea-view', kind: 'curse', count: 1, name: 'Sea view', blocks: true,
    tell: 'Your next question has to be asked with the sea in sight. Send me a photo to prove it.',
    cost: { task: 'The seekers must be within 2 miles of the sea.' },
  },
  {
    id: 'cold-trail', kind: 'curse', count: 1, name: 'Cold trail', lasts: [5, 10, 20],
    tell: 'Stop where you are. Nobody goes anywhere for {5|10|20} minutes. If you’re on a bus or train, this starts when you get off.',
    cost: { discard: 'hand' },
  },
  {
    id: 'dinosaur-island', kind: 'curse', count: 1, name: 'Dinosaur island', blocks: true,
    tell: 'Before your next question, film all of you walking like dinosaurs for 10 seconds. Everyone has to be a different one.',
    cost: { task: 'Send the seekers your best roar.' },
  },
  {
    id: 'heads-or-wait', kind: 'curse', count: 1, name: 'Heads or wait',
    tell: 'Flip a coin before every question. On tails, wait 5 minutes before you can ask it. The curse ends after {1|2|3} tails.',
    cost: { task: 'Flip a coin. On tails, this card does nothing.' },
  },
  {
    id: 'round-trip', kind: 'curse', count: 1, name: 'Round trip', blocks: true,
    tell: 'Before your next question, go back to the last stop or station you got off at.',
    cost: { discard: 1, only: 'time' },
  },
  {
    id: 'open-tab', kind: 'curse', count: 1, name: 'Open tab',
    tell: 'I draw 2 extra cards for each of your next 2 questions.',
    cost: { discard: 1 }, then: { extraDraws: 2 },
  },
  {
    id: 'local-knowledge', kind: 'curse', count: 1, name: 'Local knowledge', blocks: true,
    tell: 'Before your next question, find a plaque or information board and send me one fact from it that none of you knew. I won’t draw any cards for that question.',
    cost: { task: 'You won’t draw any cards for their next question.' },
    then: { freeQuestions: 1 },
  },
  {
    id: 'squirrel-watch', kind: 'curse', count: 1, name: 'Squirrel watch', blocks: true, lasts: [15, 20, 30],
    tell: 'Before your next question, find a squirrel and send me a photo. Real, printed, carved and cuddly all count. You can give up after {15|20|30} minutes.',
    cost: { task: 'Do your own squirrel impression on a voice note.' },
  },
  {
    id: 'caulkhead', kind: 'curse', count: 1, name: 'Caulkhead', blocks: true,
    tell: 'Before your next question, ask someone who lives on the Island for their favourite spot here, and tell me what they said.',
    cost: { task: 'Know what a caulkhead is: someone born on the Island.' },
  },
];
