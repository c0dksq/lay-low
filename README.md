# Lay Low

A hider's card deck for transit hide-and-seek, made for a phone. Tap the question you just answered, keep the cards you want, and play them on the seekers.

- 100 cards: 55 time bonuses, 21 powerups and 24 curses
- Small, medium and large games, with every number on the cards adjusted to match
- Costs, hand limits and lasting effects are handled for you
- Curses turn into a message you can send to the seekers
- Undo, a log of what you played and when, and a game that survives closing the tab

## Run it

There is nothing to install or build. With [Node.js](https://nodejs.org) 20 or newer:

```
npm start
```

Then open http://localhost:4173. Any static file host works too.

## Make the deck your own

Every card is in [`src/cards.js`](src/cards.js), with the options explained at the top of the file. Edit it, run `npm test` to check the deck, then start a new game. The tests expect 100 cards, so update that number if you change the size of the deck.

| File | What it does |
| --- | --- |
| `src/cards.js` | The cards, questions and hand limit |
| `src/game.js` | The rules, with no page code |
| `src/app.js` | The screens |
| `styles.css`, `patterns/` | The look |

## Credits

Lay Low is an unofficial fan project. It is not affiliated with or endorsed by Jet Lag: The Game, Nebula or Wendover Productions. The idea of a phone deck for the hider came from [lifack.ch](https://www.lifack.ch/your_deck/). The code, card art, curses and all the wording here are original. The question types, draw amounts, time bonus values and powerup effects follow the home game, so the two play the same way.
