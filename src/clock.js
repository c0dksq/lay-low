// The hider's clock. Times are milliseconds, so it keeps running with the page closed.

export const HIDING_MINUTES = { small: 45, medium: 60, large: 90 };

const MINUTE = 60000;

export const newClock = () => ({ hideUntil: null, pausedAt: null, pausedMs: 0, movingUntil: null, foundAt: null });

export const startClock = (size, now) => ({ ...newClock(), hideUntil: now + HIDING_MINUTES[size] * MINUTE });

export function phase(clock, now) {
  if (clock.hideUntil === null) return 'idle';
  if (clock.foundAt !== null) return 'found';
  if (now < clock.hideUntil) return 'hiding';
  if (clock.pausedAt !== null) return 'paused';
  if (clock.movingUntil !== null && now < clock.movingUntil) return 'moving';
  return 'hidden';
}

// How long the hider has survived, leaving out hiding time, pauses and moves.
export function elapsed(clock, now) {
  if (clock.hideUntil === null) return 0;
  let end = clock.foundAt ?? clock.pausedAt ?? now;
  if (clock.movingUntil !== null) end = Math.max(end, clock.movingUntil);
  return Math.max(0, end - clock.hideUntil - clock.pausedMs);
}

export const pause = (clock, now) => (phase(clock, now) === 'hidden' ? { ...clock, pausedAt: now } : clock);

export const resume = (clock, now) => (clock.pausedAt === null ? clock
  : { ...clock, pausedAt: null, pausedMs: clock.pausedMs + now - clock.pausedAt });

// Freezes the clock for a fixed time while the hider changes stops.
export function move(clock, minutes, now) {
  if (clock.hideUntil === null) return clock;
  const from = Math.max(now, clock.hideUntil);
  const running = resume(clock, now);
  return { ...running, movingUntil: from + minutes * MINUTE, pausedMs: running.pausedMs + minutes * MINUTE };
}

// Being found while the clock is stopped counts the time up to when it stopped.
export function found(clock, now) {
  if (clock.hideUntil === null || clock.foundAt !== null) return clock;
  return { ...clock, foundAt: clock.pausedAt ?? now };
}

const pad = (n) => String(n).padStart(2, '0');

export function countText(ms) {
  const seconds = Math.ceil(Math.max(0, ms) / 1000);
  const [h, m, s] = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60];
  return h ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

export function spokenText(ms) {
  const minutes = Math.floor(ms / MINUTE);
  const h = Math.floor(minutes / 60);
  return h ? `${h}h ${minutes % 60}m` : `${minutes} min`;
}
