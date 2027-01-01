// Live games: the same messages as the chat links, passed through Supabase so
// they arrive by themselves. Anything sent without signal waits in an outbox.
// The database side is in supabase/setup.sql.

import { SUPABASE_KEY, SUPABASE_URL } from './config.js';

export const canGoLive = Boolean(SUPABASE_URL && SUPABASE_KEY);

const BEAT = 4000; // ms between checks while the page is on screen
const SLOWEST = 30000; // ms between checks once the signal has gone
const PATIENCE = 8000;
const AT_ONCE = 20; // messages the database takes in one go

export const isCode = (text) => /^[a-hjkmnp-z2-9]{8}$/.test(text);
export const tidyCode = (text) => text.toLowerCase().replace(/[^a-z0-9]/g, '');
export const showCode = (code) => `${code.slice(0, 4)}-${code.slice(4)}`;

export const isValidGame = (game) =>
  isCode(game?.code) && Number.isInteger(game.last) && Array.isArray(game.outbox) && Array.isArray(game.mine);

async function callSupabase(name, args) {
  const response = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers: { apikey: SUPABASE_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify(args),
    signal: AbortSignal.timeout(PATIENCE),
    keepalive: true, // finishes sending even if the player switches to their chat app
  });
  const reply = await response.json();
  if (!response.ok) throw new Error(reply?.message ?? `The live server said ${response.status}`);
  return reply;
}

// Only one tab at a time should be talking for this phone.
const alone = (task) => (globalThis.navigator?.locks
  ? navigator.locks.request('lay-low-live', { ifAvailable: true }, (lock) => lock && task())
  : task());

// load and save keep the game between visits. onMessages gets new messages in
// order, and onStatus is told when the connection changes.
export function createLive({ load, save, onMessages, onStatus, call = callSupabase, hidden = () => document.hidden }) {
  let game = load(); // { code, last, outbox: [{ id, body, text }], mine: [ids], over }
  let status = game ? 'connecting' : 'off';
  let busy = null;
  let again = false;
  let delay = BEAT;
  let timer;

  const on = () => Boolean(game && !game.over);

  function keep(next) {
    game = next;
    save(game);
  }

  function setStatus(next) {
    if (next === status) return;
    status = next;
    onStatus();
  }

  async function exchange() {
    game = load(); // another tab may have moved things along
    if (!on()) return;
    const { code, last, outbox } = game;
    const batch = outbox.slice(0, AT_ONCE);
    try {
      const reply = await call('lay_low_sync', { game: code, since: last, outbox: batch.map(({ id, body }) => ({ id, body })) });
      game = load(); // another tab may have sent something, or left
      if (game?.code !== code) return;
      if (reply === null) {
        keep({ ...game, over: true });
        setStatus('over');
        return;
      }
      const fresh = reply.messages.filter(({ n }) => n > game.last);
      if (fresh.length) {
        onMessages(fresh.map((message) => ({
          ...message,
          at: Date.now() - reply.now + message.at, // this phone's clock may be out
          mine: game.mine.includes(message.id),
        })));
      }
      game = load() ?? game;
      const sent = new Set(batch.map(({ id }) => id));
      keep({ ...game, last: fresh.at(-1)?.n ?? game.last, outbox: game.outbox.filter(({ id }) => !sent.has(id)) });
      delay = BEAT;
      setStatus('live');
      if (game.outbox.length) again = true;
    } catch (error) {
      if (game?.code !== code) return;
      if (/full/.test(error.message)) {
        keep({ ...game, over: true });
        setStatus('over');
        return;
      }
      delay = Math.min(SLOWEST, delay * 1.6);
      setStatus('offline');
    }
  }

  // Checks in now, or straight after the check that's already running.
  function sync() {
    if (busy) {
      again = true;
      return busy;
    }
    clearTimeout(timer);
    again = false;
    busy = Promise.resolve(alone(exchange)).finally(() => {
      busy = null;
      if (!on()) return;
      if (again && status !== 'offline') sync();
      else if (!hidden() || game.outbox.length) timer = setTimeout(sync, delay);
    });
    return busy;
  }

  return {
    on,
    sync,
    game: () => game,
    status: () => status,
    waiting: () => game?.outbox ?? [],
    reload() {
      game = load();
      if (!game) setStatus('off');
    },
    // `text` is the whole chat message, kept in case it has to go that way instead.
    send(id, body, text = body) {
      game = load();
      if (!on()) return Promise.resolve();
      if (!game.mine.includes(id)) {
        keep({ ...game, outbox: [...game.outbox, { id, body, text }], mine: [...game.mine, id].slice(-200) });
      }
      again = true;
      return sync();
    },
    create: () => call('lay_low_create', {}),
    // Resolves to false if there's no such game. `ready` runs before the first messages arrive.
    async join(code, ready) {
      if (await call('lay_low_sync', { game: code, since: 0, outbox: [] }) === null) return false;
      ready();
      keep({ code, last: 0, outbox: [], mine: [], over: false });
      delay = BEAT;
      setStatus('connecting');
      await sync();
      return true;
    },
    leave() {
      clearTimeout(timer);
      keep(null);
      setStatus('off');
    },
  };
}
