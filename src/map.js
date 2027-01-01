// A map of the Island that needs no map service, so it works with no signal.

import { OUTLINE, STATIONS, TOWNS } from './island.js';
import { MAP_HEIGHT, MAP_WIDTH, project, UNITS_PER_MILE } from './geo.js';

const MARGIN = 30;
const points = (places) => places.map((at) => project(at).map((n) => n.toFixed(1)).join(' ')).join('L');
// A line with no length and round ends draws as a dot that stays the same size at any zoom.
const dots = (stops) => stops.map((stop) => `M${project(stop.at).map((n) => n.toFixed(1)).join(' ')}h0`).join('');

const LAND = `M${points(OUTLINE)}Z`;
const RAIL = `M${points(STATIONS.map(({ at }) => at))}`;
// Which side of the town its name goes, where the usual spot above it would clash or run off the map.
const SIDES = { Cowes: 'left', 'East Cowes': 'right', Sandown: 'left', Shanklin: 'left', Ventnor: 'below', Freshwater: 'below' };
const LABELS = TOWNS.map(({ name, at }, i) => ({ name, at: project(at), side: SIDES[name], minor: i > 8 }));

function placeLabel({ at: [x, y], side }, unit) {
  if (side === 'below') return [x, y + 17 * unit, 'middle'];
  if (side === 'left') return [x - 9 * unit, y + 4 * unit, 'end'];
  if (side === 'right') return [x + 9 * unit, y + 4 * unit, 'start'];
  return [x, y - 8 * unit, 'middle'];
}

export class IslandMap {
  constructor(root, onPick) {
    root.innerHTML = `
      <svg class="map__svg" role="img" aria-label="Map of the Isle of Wight showing the stops the hider could be at">
        <path class="map__land" d="${LAND}"/><path class="map__rail" d="${RAIL}"/>
        <path class="map__out"/><path class="map__left"/><path class="map__trail"/><g class="map__labels"></g>
        <path class="map__halo"/><path class="map__me"/>
      </svg>
      <div class="map__buttons">
        <button type="button" data-zoom="in" aria-label="Zoom in">+</button>
        <button type="button" data-zoom="out" aria-label="Zoom out">−</button>
        <button type="button" data-zoom="fit">Fit</button>
      </div>`;
    this.svg = root.querySelector('svg');
    this.part = (name) => root.querySelector(`.map__${name}`);
    this.onPick = onPick;
    this.stops = [];
    this.left = [];
    this.touches = new Map();
    this.fitAll();
    root.querySelector('.map__buttons').addEventListener('click', ({ target }) => {
      const { zoom } = target.dataset;
      if (zoom === 'in') this.zoomBy(0.6);
      if (zoom === 'out') this.zoomBy(1 / 0.6);
      if (zoom === 'fit') this.fitLeft();
    });
    this.svg.addEventListener('pointerdown', (event) => this.down(event));
    this.svg.addEventListener('pointermove', (event) => this.drag(event));
    for (const type of ['pointerup', 'pointercancel']) this.svg.addEventListener(type, (event) => this.up(event));
    this.svg.addEventListener('wheel', (event) => {
      event.preventDefault();
      this.zoomBy(event.deltaY > 0 ? 1.2 : 1 / 1.2, this.toMap(event));
    }, { passive: false });
    new ResizeObserver(() => this.show()).observe(this.svg);
  }

  update({ left, out, me, from }) {
    this.left = left;
    this.stops = [...left, ...out];
    this.part('left').setAttribute('d', dots(left));
    this.part('out').setAttribute('d', dots(out));
    const here = me ? dots([me]) : '';
    this.part('me').setAttribute('d', here);
    this.part('halo').setAttribute('d', here);
    this.part('trail').setAttribute('d', me && from ? `M${points([from.at, me.at])}` : '');
  }

  // The view is a centre and a width; the height follows the shape of the element.
  ratio() {
    const { clientWidth, clientHeight } = this.svg;
    return clientWidth ? clientHeight / clientWidth : 0.7;
  }

  fullWidth() {
    return Math.max(MAP_WIDTH + 2 * MARGIN, (MAP_HEIGHT + 2 * MARGIN) / this.ratio());
  }

  fitAll() {
    this.view = { x: MAP_WIDTH / 2, y: MAP_HEIGHT / 2, w: Infinity };
    this.show();
  }

  fitLeft() {
    if (!this.left.length) return this.fitAll();
    const places = this.left.map(({ at }) => project(at));
    const [xs, ys] = [places.map(([x]) => x), places.map(([, y]) => y)];
    const [x1, x2, y1, y2] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const w = Math.max(x2 - x1, (y2 - y1) / this.ratio()) * 1.2 + UNITS_PER_MILE;
    this.view = { x: (x1 + x2) / 2, y: (y1 + y2) / 2, w };
    return this.show();
  }

  zoomBy(factor, [x, y] = [this.view.x, this.view.y]) {
    const before = Math.min(this.view.w, this.fullWidth());
    const w = Math.max(UNITS_PER_MILE, Math.min(this.fullWidth(), before * factor));
    const k = w / before;
    this.view = { x: x + (this.view.x - x) * k, y: y + (this.view.y - y) * k, w };
    this.show();
  }

  show() {
    const full = this.fullWidth();
    const w = Math.min(this.view.w, full);
    const h = w * this.ratio();
    // Keep the Island on screen, and centred once it all fits.
    const hold = (value, size, limit) => {
      const spare = (limit + 2 * MARGIN - size) / 2;
      return spare <= 0 ? limit / 2 : Math.max(limit / 2 - spare, Math.min(limit / 2 + spare, value));
    };
    this.view.x = hold(this.view.x, w, MAP_WIDTH);
    this.view.y = hold(this.view.y, h, MAP_HEIGHT);
    this.svg.setAttribute('viewBox', `${this.view.x - w / 2} ${this.view.y - h / 2} ${w} ${h}`);
    const unit = w / (this.svg.clientWidth || 340); // map units per screen pixel
    this.unit = unit;
    const zoomed = w < full * 0.55;
    this.part('labels').innerHTML = LABELS.filter(({ minor }) => zoomed || !minor).map((label) => {
      const [x, y, anchor] = placeLabel(label, unit);
      return `<text x="${x}" y="${y}" text-anchor="${anchor}" font-size="${13 * unit}" stroke-width="${3 * unit}">${label.name}</text>`;
    }).join('');
    // Dots grow as you zoom in, so they're easy to tell apart at every size.
    this.svg.style.setProperty('--dot', `${Math.min(11, 4 * Math.sqrt(full / w)).toFixed(1)}px`);
    // At full size a finger dragging up or down should scroll the page instead.
    this.svg.style.touchAction = w < full * 0.99 ? 'none' : 'pan-y';
  }

  toMap({ clientX, clientY }) {
    const box = this.svg.getBoundingClientRect();
    const w = Math.min(this.view.w, this.fullWidth());
    return [
      this.view.x + ((clientX - box.left) / box.width - 0.5) * w,
      this.view.y + ((clientY - box.top) / box.height - 0.5) * w * this.ratio(),
    ];
  }

  down(event) {
    this.svg.setPointerCapture(event.pointerId);
    if (!this.touches.size) this.moved = false;
    this.touches.set(event.pointerId, event);
  }

  drag(event) {
    const last = this.touches.get(event.pointerId);
    if (!last) return;
    const others = [...this.touches.values()].filter((touch) => touch.pointerId !== event.pointerId);
    if (!this.moved && Math.hypot(event.clientX - last.clientX, event.clientY - last.clientY) < 7) return;
    this.moved = true;
    this.touches.set(event.pointerId, event);
    if (others.length) {
      const gap = (touch) => Math.hypot(touch.clientX - others[0].clientX, touch.clientY - others[0].clientY) || 1;
      this.zoomBy(gap(last) / gap(event), this.toMap({
        clientX: (event.clientX + others[0].clientX) / 2, clientY: (event.clientY + others[0].clientY) / 2,
      }));
    } else {
      this.view.x -= (event.clientX - last.clientX) * this.unit;
      this.view.y -= (event.clientY - last.clientY) * this.unit;
      this.show();
    }
  }

  up(event) {
    const tap = this.touches.delete(event.pointerId) && !this.moved && event.type === 'pointerup' && !this.touches.size;
    if (!tap) return;
    const [x, y] = this.toMap(event);
    let best = null;
    let distance = 24 * this.unit;
    for (const stop of this.stops) {
      const [sx, sy] = project(stop.at);
      const d = Math.hypot(sx - x, sy - y);
      if (d < distance) [best, distance] = [stop, d];
    }
    if (best) this.onPick(best);
  }
}
