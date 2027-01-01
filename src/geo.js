// Distances and directions on the Island. Positions are [latitude, longitude].

import { OUTLINE } from './island.js';

const METRES_PER_MILE = 1609.344;
const METRES_PER_DEGREE = 111195;
// The Island is small enough to treat as flat, which keeps this fast.
const SQUASH = Math.cos((50.67 * Math.PI) / 180);

const flat = ([lat, lon]) => [lon * SQUASH * METRES_PER_DEGREE, lat * METRES_PER_DEGREE];

export function miles(a, b) {
  const [ax, ay] = flat(a);
  const [bx, by] = flat(b);
  return Math.hypot(ax - bx, ay - by) / METRES_PER_MILE;
}

export function nearest(places, at) {
  let best = null;
  let distance = Infinity;
  for (const place of places) {
    const d = miles(place.at, at);
    if (d < distance) [best, distance] = [place, d];
  }
  return best;
}

export const milesToNearest = (places, at) => miles(nearest(places, at).at, at);

const shore = OUTLINE.map(flat);

export function milesToShore(at) {
  const [px, py] = flat(at);
  let best = Infinity;
  for (let i = 1; i < shore.length; i++) {
    const [ax, ay] = shore[i - 1];
    const [bx, by] = shore[i];
    const length = (bx - ax) ** 2 + (by - ay) ** 2;
    const t = length ? Math.max(0, Math.min(1, ((px - ax) * (bx - ax) + (py - ay) * (by - ay)) / length)) : 0;
    best = Math.min(best, Math.hypot(px - ax - t * (bx - ax), py - ay - t * (by - ay)));
  }
  return best / METRES_PER_MILE;
}

// A generous box around the Island, used to reject positions that can't be right.
export const onIsland = ([lat, lon]) => lat > 50.55 && lat < 50.79 && lon > -1.62 && lon < -1.03;

// Map drawing: the Island fits a box 1000 units wide.
const lats = OUTLINE.map(([lat]) => lat);
const lons = OUTLINE.map(([, lon]) => lon);
const WEST = Math.min(...lons);
const NORTH = Math.max(...lats);
const SCALE = 1000 / ((Math.max(...lons) - WEST) * SQUASH);

export const project = ([lat, lon]) => [(lon - WEST) * SQUASH * SCALE, (NORTH - lat) * SCALE];
export const MAP_WIDTH = 1000;
export const MAP_HEIGHT = (NORTH - Math.min(...lats)) * SCALE;
export const UNITS_PER_MILE = (METRES_PER_MILE / METRES_PER_DEGREE) * SCALE;

export function milesText(value) {
  const fractions = { 0.25: '¼', 0.5: '½' };
  if (fractions[value]) return `${fractions[value]} mile`;
  return `${value} mile${value === 1 ? '' : 's'}`;
}
