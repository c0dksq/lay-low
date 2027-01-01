# Lay Low

Hide and seek across the Isle of Wight, by bus and train. One person hides at a bus stop or station, and everyone else tracks them down by asking questions. It runs in a phone's browser, with no accounts, server or database.

**Hide** has the clock, a hiding stop picker, the answer to each question and a 100-card deck of time bonuses, powerups and curses.

**Seek** has a map of every stop the hider could be at. Each answer rules some out.

**Rules** has the whole game on one page, with the routes and their last buses.

## How the phones talk

Messages go through your own group chat. Each one carries a link that holds the whole question, answer or curse:

1. The seekers choose a question and send it to the chat.
2. The hider taps the link. The app works out the true answer for their stop, sends it back and deals their cards.
3. Every seeker who taps the answer sees the same stops ruled out.

If a link won't open, either side can paste the message in or enter the answer by hand. After the first visit the site also works with no signal, though sending a message still needs some.

Each phone keeps its own game in the browser's storage. Clearing the browser's data ends the game on that phone.

## Run it

There is nothing to install or build. With [Node.js](https://nodejs.org) 20 or newer:

```
npm start
```

Then open http://localhost:4173.

To play on real phones, put the files on any static host that uses HTTPS. Phones only share their location, and only save the site for offline use, over HTTPS.

## Change the game

| File | What it does |
| --- | --- |
| `src/cards.js` | The cards, with the options explained at the top |
| `src/questions.js` | The questions, and how each is answered |
| `src/rules.js` | The rules page |
| `src/clock.js` | Hiding times and the hider's clock |
| `src/game.js` | The deck and hand, with no page code |
| `src/seeker.js` | Answers, curses and which stops are left, with no page code |
| `src/links.js` | The links inside messages |
| `src/island.js` | Stops, routes and the coastline (generated) |
| `src/app.js`, `src/hide.js`, `src/seek.js`, `src/map.js`, `src/ui.js` | The screens |
| `styles.css`, `patterns/` | The look |
| `sw.js` | The offline copy. Add any new file to its list |

Run `npm test` after a change. The tests expect 100 cards, so update that number if you change the size of the deck.

## Update the timetable

The bus data covers 3 January to 29 May 2027. To replace it, follow the steps at the top of [`tools/build_island.py`](tools/build_island.py). It needs Python 3.12 and three free downloads.

Train times aren't included.

## Credits

Lay Low is an unofficial fan project. It is not affiliated with or endorsed by Jet Lag: The Game, Nebula, Wendover Productions, Southern Vectis or Island Line. The idea of a phone deck for the hider came from [lifack.ch](https://www.lifack.ch/your_deck/). The code, card art, curses and all the wording here are original. The question types, draw amounts, time bonus values and powerup effects follow the home game.

Contains public sector information licensed under the [Open Government Licence v3.0](https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/): Southern Vectis network data, Department for Transport NaPTAN stops and Office for National Statistics boundaries. Landmarks are from Wikidata (CC0).
