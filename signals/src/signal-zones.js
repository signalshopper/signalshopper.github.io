// <signal-zones provider="acme" symbol="SPY"></signal-zones>
// Draws a provider's zones feed: where the price is likely to be on each coming expiry. The daily prices
// run up to today on the left. To the right the chart fans out from the last price: each line is the price
// the market gives a set chance of ending above (15%, 30%, 50%...), green above even odds and red below.
// A provider's own model is drawn over it in blue, with the space between the two filled where they part.
//   compact   a small version for a card: no frame, no title, a shorter chart, no table

import { loadZones, zonesLast, evenLevel, refreshDelay, shortDate, longDate, formatAsOf } from './feed.js';
import { resolveSource } from './source.js';
import { BASE_CSS, el, errorBlock } from './styles.js';

const CSS = `
${BASE_CSS}
:host { --_model: var(--ss-model, #2b6fd6); --_model-rgb: var(--ss-model-rgb, 43, 111, 214); }
@media (prefers-color-scheme: dark) {
  :host(:not([theme="light"])) { --_model: var(--ss-model, #7fb0f5); --_model-rgb: var(--ss-model-rgb, 127, 176, 245); }
}
:host([theme="dark"]) { --_model: var(--ss-model, #7fb0f5); --_model-rgb: var(--ss-model-rgb, 127, 176, 245); }
.read { font-size: 13px; min-height: 20px; margin: 0 0 4px; font-variant-numeric: tabular-nums; }
.read b { font-weight: 600; }
.read .buy { color: var(--_buy); }
.read .sell { color: var(--_sell); }
.read .model { color: var(--_model); }
.read .why { color: var(--_muted); }
.chart { border-radius: 6px; }
.chart:focus-visible { outline: 2px solid var(--_focus); outline-offset: 2px; }
svg { display: block; width: 100%; height: auto; overflow: visible; touch-action: pan-y; font-variant-numeric: tabular-nums; cursor: crosshair; }
.axis text { fill: var(--_muted); font-size: 11px; }
.axis line { stroke: var(--_line); }
.axis .now { stroke: var(--_muted); }
.up { fill: var(--_buy); stroke: var(--_buy); }
.down { fill: var(--_sell); stroke: var(--_sell); }
.edge { fill: none; stroke: var(--_bg); stroke-width: 1; stroke-opacity: 0.55; }
.even { fill: none; stroke: var(--_text); stroke-width: 1.5; stroke-linejoin: round; }
.last line { stroke: var(--_text); stroke-width: 1; stroke-dasharray: 2 4; }
.last text { fill: var(--_text); font-size: 11.5px; font-weight: 600; paint-order: stroke; stroke: var(--_bg); stroke-width: 3px; }
.gap { fill: rgba(var(--_model-rgb), 0.24); }
.model { fill: none; stroke: var(--_model); stroke-width: 1.5; stroke-linejoin: round; }
.model.main { stroke-width: 2.25; }
.stop { stroke: var(--_model); stroke-width: 1; stroke-dasharray: 5 5; }
.guide { stroke: var(--_focus); stroke-width: 1; }
.pick { fill: none; stroke: var(--_text); stroke-width: 2; }
.dot { fill: var(--_bg); stroke: var(--_text); stroke-width: 1.5; }
.dot.m { stroke: var(--_model); }
.tablewrap { margin-top: 10px; overflow-x: auto; }
table { border-collapse: collapse; font-size: 13px; font-variant-numeric: tabular-nums; min-width: 100%; }
caption { text-align: left; color: var(--_muted); font-size: 12px; padding-bottom: 4px; }
th, td { text-align: right; padding: 3px 0 3px 16px; border-top: 1px solid var(--_line); white-space: nowrap; }
th:first-child, td:first-child { text-align: left; padding-left: 0; white-space: normal; }
thead th { border-top: 0; color: var(--_muted); font-weight: 500; font-size: 12px; }
td.buy { color: var(--_buy); }
td.sell { color: var(--_sell); }
.swatch { display: inline-block; width: 12px; height: 12px; border-radius: 3px; vertical-align: -2px; margin-right: 6px; }
.swatch.line { height: 0; border-radius: 0; border-top: 2px solid var(--_model); vertical-align: 3px; }
.foot { margin-top: 8px; }
@media (max-width: 640px) {
  :host(:not([compact])) { padding: 12px 12px; }
  th, td { padding-left: 10px; }
}
:host([compact]) { border: 0; border-radius: 0; padding: 0; background: transparent; }
:host([compact]) .title, :host([compact]) .sub, :host([compact]) .head, :host([compact]) .tablewrap { display: none; }
:host([compact]) .read { font-size: 12px; line-height: 1.4; min-height: 34px; }
:host([compact]) .foot { font-size: 11px; gap: 4px 10px; margin-top: 4px; }
`;

const SVG = 'http://www.w3.org/2000/svg';
const DAY = 86400000;

function svg(tag, attrs = {}, text) {
  const node = document.createElementNS(SVG, tag);
  for (const [key, value] of Object.entries(attrs)) if (value !== undefined && value !== null) node.setAttribute(key, value);
  if (text !== undefined) node.textContent = text;
  return node;
}

const px = (value) => Math.round(value * 10) / 10;
const day = (date) => Date.parse(`${date}T00:00:00Z`);
const priceText = (value) => value.toLocaleString('en-US', value >= 10000 ? { maximumFractionDigits: 0 } : { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const tickText = (value) => value.toLocaleString('en-US', { maximumFractionDigits: 2 });
const chanceText = (value) => `${Math.round(value * 100)}%`;
const gapText = (value) => `${value > 0 ? '+' : ''}${(value * 100).toFixed(1)}%`;

/** Round axis values: a step of 1, 2 or 5 times a power of ten that gives at most `most` ticks. */
function ticks(low, high, most) {
  const rough = (high - low) / Math.max(1, most);
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 5, 10].map((n) => n * power).find((size) => size >= rough);
  const out = [];
  for (let tick = Math.ceil(low / step) * step; tick <= high + step * 1e-9; tick += step) out.push(Math.round(tick / step) * step);
  return out;
}

/**
 * The bands an expiry's levels cut the price axis into, from the top down. Each has the chance of ending
 * above its upper and lower edge (0 at the top of the chart, 1 at the bottom) and the side of even odds it is on.
 */
function bandsOf(levels) {
  return [...levels, null].map((level, k) => {
    const up = k === 0 ? 0 : levels[k - 1].above;
    const lo = level ? level.above : 1;
    const side = lo <= 0.5 ? 1 : up >= 0.5 ? -1 : 0;
    const away = side > 0 ? 0.5 - lo : side < 0 ? up - 0.5 : 0;
    return { k, up, lo, side, away, top: k === 0 ? null : levels[k - 1].price, bottom: level ? level.price : null };
  });
}

export class SignalZones extends HTMLElement {
  static observedAttributes = ['provider', 'providers', 'src', 'symbol', 'compact'];

  #root = this.attachShadow({ mode: 'open' });
  #title = el('h2', { class: 'title', text: 'Probability zones' });
  #note = el('span', { class: 'sub' });
  #read = el('div', { class: 'read', 'aria-live': 'polite' });
  #chart = el('div', { class: 'chart', tabindex: '0' });
  #table = el('div', { class: 'tablewrap' });
  #foot = el('div', { class: 'foot' });
  #body = el('div');
  #feed = null;
  #scale = null;
  #cursor = null;
  #picked = null; // { e, k } while a zone is being read with the keyboard
  #chosen = ''; // the expiry the table is showing
  #width = 0;
  #request = 0;
  #queued = false;
  #timer = 0;
  #outside = (event) => {
    if (event.pointerType === 'touch' && !event.composedPath().includes(this.#chart)) this.#show(null);
  };
  #sizes = new ResizeObserver(() => {
    const width = Math.round(this.#chart.clientWidth);
    if (this.#feed && width && width !== this.#width) this.#draw();
  });

  constructor() {
    super();
    this.#root.append(
      el('style', { text: CSS }),
      el('div', { class: 'head' }, this.#title, this.#note),
      this.#body,
    );
    this.#chart.addEventListener('pointermove', (event) => this.#point(event));
    this.#chart.addEventListener('pointerdown', (event) => this.#point(event));
    // A finger leaves as soon as it lifts, so a tapped reading stays until the next tap elsewhere.
    this.#chart.addEventListener('pointerleave', (event) => {
      if (event.pointerType !== 'touch') this.#show(null);
    });
    this.#chart.addEventListener('blur', () => this.#show(null));
    this.#chart.addEventListener('keydown', (event) => this.#key(event));
  }

  connectedCallback() {
    this.#sizes.observe(this.#chart);
    document.addEventListener('pointerdown', this.#outside);
    this.#schedule();
  }

  disconnectedCallback() {
    this.#sizes.disconnect();
    document.removeEventListener('pointerdown', this.#outside);
    clearTimeout(this.#timer);
  }

  attributeChangedCallback(name) {
    if (!this.isConnected) return;
    if (name === 'compact') {
      if (this.#feed) this.#draw();
    } else this.#schedule();
  }

  /** Load again from the same feed. */
  refresh() { this.#schedule(); }

  // A feed that gives "refreshSeconds" is read again after that long. The chart on screen stays up
  // while the new one loads, and stays if the new one fails; nothing is fetched while the page is hidden.
  #again(delay) {
    clearTimeout(this.#timer);
    if (delay) this.#timer = setTimeout(() => (document.hidden ? this.#again(delay) : this.#load(delay)), delay);
  }

  #schedule() {
    if (this.#queued) return;
    this.#queued = true;
    queueMicrotask(() => {
      this.#queued = false;
      this.#load();
    });
  }

  async #load(quiet = 0) {
    const request = ++this.#request;
    clearTimeout(this.#timer);
    const symbol = this.getAttribute('symbol') || '';
    if (!quiet) {
      this.#feed = null;
      this.#note.textContent = symbol;
      this.#body.replaceChildren(el('div', { class: 'state', text: 'Loading…' }));
    }
    try {
      if (!symbol) throw new Error('No symbol chosen. Set a "symbol" on this element.');
      const source = await resolveSource(this, 'zones');
      const feed = await loadZones(source.template, symbol, source.base);
      if (request !== this.#request) return;
      this.#feed = feed;
      if (!feed.expiries.some((expiry) => expiry.date === this.#chosen)) this.#chosen = '';
      this.#note.textContent = [feed.symbol, source.name, feed.asOf ? `as of ${formatAsOf(feed.asOf)}` : ''].filter(Boolean).join(' · ');
      this.#body.replaceChildren(this.#read, this.#chart, this.#table, this.#foot);
      this.#draw();
      this.dispatchEvent(new CustomEvent('ss-loaded', { detail: { kind: 'zones', feeds: [feed] } }));
      this.#again(refreshDelay([feed]));
    } catch (error) {
      if (request !== this.#request) return;
      if (quiet) return this.#again(quiet);
      this.#body.replaceChildren(errorBlock(error));
    }
  }

  #modelName() {
    return this.#feed.model?.name || 'Model';
  }

  // The model's levels on a date, or none.
  #modelAt(date) {
    return this.#feed.model?.expiries.find((expiry) => expiry.date === date)?.levels || [];
  }

  // The expiry the table opens on: the furthest one the model reaches, or the furthest of all.
  #defaultDate() {
    const feed = this.#feed;
    const dates = new Set(feed.expiries.map((expiry) => expiry.date));
    const shared = (feed.model?.expiries || []).map((expiry) => expiry.date).filter((date) => dates.has(date));
    return shared.length ? shared[shared.length - 1] : feed.expiries[feed.expiries.length - 1].date;
  }

  // What the line above the chart says when nothing is pointed at: even odds on the default expiry,
  // the market's price against the model's, or the market's middle range when there is no model.
  #summary() {
    const feed = this.#feed;
    const date = this.#defaultDate();
    const levels = feed.expiries.find((expiry) => expiry.date === date).levels;
    const even = evenLevel(levels);
    const model = this.#modelAt(date).find((level) => level.above === even.above);
    const last = zonesLast(feed);
    const parts = [];
    if (last !== null) parts.push(`Last ${priceText(last)} · `);
    parts.push(`${even.above === 0.5 ? 'Even odds' : `${chanceText(even.above)} above`} on ${shortDate(date)}: `, el('b', { text: priceText(even.price) }));
    if (model) {
      const gap = (model.price - even.price) / even.price;
      parts.push(' · ', el('span', { class: 'model', text: `${this.#modelName()} ` }), el('b', { text: priceText(model.price) }),
        el('b', { class: gap > 0 ? 'buy' : gap < 0 ? 'sell' : '', text: ` ${gapText(gap)}` }));
    } else if (levels.length > 1) {
      const top = levels[0];
      const bottom = levels[levels.length - 1];
      parts.push(el('span', { class: 'why', text: ` · ${chanceText(bottom.above - top.above)} chance between ${priceText(bottom.price)} and ${priceText(top.price)}` }));
    }
    return parts;
  }

  #draw() {
    const feed = this.#feed;
    const compact = this.hasAttribute('compact');
    const width = Math.max(220, Math.round(this.#chart.clientWidth) || 640);
    this.#width = Math.round(this.#chart.clientWidth);
    const expiries = feed.expiries;
    const model = feed.model?.expiries || [];
    const last = zonesLast(feed);

    const left = 52;
    const right = 14;
    const top = 8;
    const bottom = 22;
    const height = (compact ? 120 : 280) + top + bottom;
    const plot = width - left - right;

    // The daily bars take the left of the chart, at four pixels or more each; the newest are kept when there is less room.
    const all = feed.history || [];
    const room = Math.floor((plot * (compact ? 0.38 : 0.46)) / 4);
    const bars = all.slice(-Math.max(0, Math.min(all.length, room)));
    const past = bars.length ? Math.min(plot * (compact ? 0.38 : 0.46), bars.length * 9) : 0;
    const slot = bars.length ? past / bars.length : 0;
    const now = left + past;

    // Today is the newest bar's date, or the feed's own date, or the reader's.
    const today = all.length ? day(all[all.length - 1].date) : day(new Date(feed.asOf ? Date.parse(feed.asOf) : Date.now()).toISOString().slice(0, 10));
    const ahead = (date) => Math.max(0.5, (day(date) - today) / DAY);
    const furthest = ahead(expiries[expiries.length - 1].date);
    const xDate = (date) => now + (ahead(date) / furthest) * (width - right - now);
    const xBar = (i) => left + slot * (i + 0.5);

    const prices = [
      ...expiries.flatMap((expiry) => expiry.levels.map((level) => level.price)),
      ...model.flatMap((expiry) => expiry.levels.map((level) => level.price)),
      ...bars.flatMap((bar) => [bar.high, bar.low]),
      ...(last === null ? [] : [last]),
    ];
    const high = Math.max(...prices);
    const low = Math.min(...prices);
    const pad = (high - low || high * 0.02) * 0.05;
    const y = (price) => top + ((high + pad - price) / (high - low + pad * 2)) * (height - top - bottom);
    const floor = height - bottom;
    this.#scale = { left, right, top, floor, width, now, slot, bars, xDate, xBar, y, high: high + pad, low: low - pad };

    const chart = svg('svg', { viewBox: `0 0 ${width} ${height}`, role: 'img', 'aria-label': this.#describe() });

    // Axes: prices up the side, dates along the bottom.
    const axis = svg('g', { class: 'axis' });
    for (const tick of ticks(low, high, compact ? 3 : 5)) {
      axis.append(svg('line', { x1: left, x2: width - right, y1: px(y(tick)), y2: px(y(tick)) }));
      axis.append(svg('text', { x: left - 6, y: px(y(tick)) + 4, 'text-anchor': 'end' }, tickText(tick)));
    }
    const dated = [];
    const stamp = (x, text, anchor = 'middle') => {
      const size = text.length * 6.2;
      const from = anchor === 'middle' ? x - size / 2 : anchor === 'end' ? x - size : x;
      if (dated.some((other) => from < other.to + 8 && from + size > other.from - 8)) return;
      dated.push({ from, to: from + size });
      axis.append(svg('text', { x: px(x), y: height - 6, 'text-anchor': anchor }, text));
    };
    // The furthest expiry and today are named first, so they are the ones kept when the dates crowd.
    stamp(width - right, shortDate(expiries[expiries.length - 1].date), 'end');
    if (bars.length) stamp(now, 'Today');
    if (bars.length) stamp(left, shortDate(bars[0].date), 'start');
    for (const expiry of expiries.slice(0, -1)) stamp(xDate(expiry.date), shortDate(expiry.date));
    for (const expiry of expiries) axis.append(svg('line', { x1: px(xDate(expiry.date)), x2: px(xDate(expiry.date)), y1: floor, y2: floor + 4 }));
    if (bars.length) axis.append(svg('line', { class: 'now', x1: px(now), x2: px(now), y1: top, y2: floor }));

    // The zones. Each chance is a line from the last price out through every expiry; the bands are what lies between.
    const zones = svg('g');
    const count = expiries[0].levels.length;
    const start = last === null ? [] : [[now, y(last)]];
    const line = (k) => (k < 0 ? [[start.length ? now : xDate(expiries[0].date), top], [width - right, top]]
      : k >= count ? [[start.length ? now : xDate(expiries[0].date), floor], [width - right, floor]]
        : [...start, ...expiries.map((expiry) => [xDate(expiry.date), y(expiry.levels[k].price)])]);
    const path = (points) => points.map(([x, at], i) => `${i ? 'L' : 'M'}${px(x)} ${px(at)}`).join(' ');
    for (const band of bandsOf(expiries[0].levels)) {
      const upper = line(band.k - 1);
      const lower = line(band.k);
      const rgb = band.side > 0 ? 'var(--_buy-rgb)' : band.side < 0 ? 'var(--_sell-rgb)' : '128, 128, 128';
      const shape = svg('path', { d: `${path(upper)} ${path([...lower].reverse()).replace('M', 'L')} Z` });
      shape.style.fill = `rgba(${rgb}, ${(0.5 - band.away * 0.8).toFixed(2)})`;
      zones.append(shape);
    }
    const even = evenLevel(expiries[0].levels);
    expiries[0].levels.forEach((level, k) => zones.append(svg('path', { class: level === even ? 'even' : 'edge', d: path(line(k)) })));

    // The model: its lines for the same chances, and the space between each and the market's line filled.
    const over = svg('g');
    if (model.length) {
      const marketAt = (date, above) => {
        const exact = expiries.find((expiry) => expiry.date === date)?.levels.find((level) => level.above === above);
        if (exact) return exact.price;
        // A model date between two expiries is read off the straight line between them.
        const k = expiries[0].levels.findIndex((level) => level.above === above);
        if (k < 0) return null;
        const after = expiries.findIndex((expiry) => expiry.date > date);
        if (after < 0) return null;
        const b = { x: ahead(expiries[after].date), price: expiries[after].levels[k].price };
        const a = after > 0 ? { x: ahead(expiries[after - 1].date), price: expiries[after - 1].levels[k].price } : last === null ? null : { x: 0, price: last };
        return a ? a.price + ((b.price - a.price) * (ahead(date) - a.x)) / (b.x - a.x) : null;
      };
      const modelEven = evenLevel(model[0].levels);
      model[0].levels.forEach((level, k) => {
        const theirs = [...start, ...model.map((expiry) => [xDate(expiry.date), y(expiry.levels[k].price)])];
        const market = model.map((expiry) => marketAt(expiry.date, level.above));
        if (market.every((price) => price !== null)) {
          const ours = [...start, ...model.map((expiry, i) => [xDate(expiry.date), y(market[i])])];
          over.append(svg('path', { class: 'gap', d: `${path(theirs)} ${path([...ours].reverse()).replace('M', 'L')} Z` }));
        }
        over.append(svg('path', { class: level === modelEven ? 'model main' : 'model', d: path(theirs) }));
      });
      // Where the model stops looking ahead, when that is before the options do.
      const end = xDate(model[model.length - 1].date);
      if (end < width - right - 2) over.append(svg('line', { class: 'stop', x1: px(end), x2: px(end), y1: top, y2: floor }));
    }

    // The daily bars: a thin line from low to high and a body from open to close.
    const candles = svg('g');
    bars.forEach((bar, i) => {
      const group = svg('g', { class: bar.close < bar.open ? 'down' : 'up' });
      const body = Math.max(1.5, Math.min(9, slot * 0.68));
      group.append(svg('line', { x1: px(xBar(i)), x2: px(xBar(i)), y1: px(y(bar.high)), y2: px(y(bar.low)), 'stroke-width': 1 }));
      const from = y(Math.max(bar.open, bar.close));
      group.append(svg('rect', { x: px(xBar(i) - body / 2), y: px(from), width: px(body), height: px(Math.max(1, y(Math.min(bar.open, bar.close)) - from)), 'stroke-width': 0 }));
      candles.append(group);
    });
    const mark = svg('g', { class: 'last' });
    if (last !== null && bars.length) {
      mark.append(svg('line', { x1: left, x2: px(now), y1: px(y(last)), y2: px(y(last)) }));
      mark.append(svg('text', { x: left + 4, y: px(y(last)) - 5 }, `Last ${priceText(last)}`));
    }

    this.#cursor = svg('g');
    chart.append(axis, zones, over, candles, mark, this.#cursor);
    this.#chart.replaceChildren(chart);
    this.#chart.setAttribute('aria-label', `Probability zones for ${feed.symbol}. Use the left and right arrow keys to move between expiries, and up and down between zones.`);
    this.#picked = null;
    this.#read.style.minHeight = '';
    this.#read.replaceChildren(...this.#summary());
    this.#fillTable(this.#chosen || this.#defaultDate());

    const swatch = (rgb, label) => el('span', {}, el('span', { class: 'swatch', style: `background: rgba(var(${rgb}), 0.85)` }), label);
    this.#foot.replaceChildren(
      swatch('--_buy-rgb', 'Above even odds'), swatch('--_sell-rgb', 'Below even odds'),
      model.length ? el('span', {}, el('span', { class: 'swatch line' }), `${this.#modelName()}, shaded where it parts from the market`) : null,
    );
    this.#foot.hidden = compact;
  }

  // Under the chart: one expiry, level by level, the market's price against the model's.
  #fillTable(date) {
    const feed = this.#feed;
    const expiry = feed.expiries.find((entry) => entry.date === date);
    if (!expiry) return;
    const model = this.#modelAt(date);
    const has = model.length > 0;
    const head = el('tr', {}, el('th', { scope: 'col', text: 'Chance of ending above' }), el('th', { scope: 'col', text: 'Market' }),
      has ? el('th', { scope: 'col', text: this.#modelName() }) : null, has ? el('th', { scope: 'col', text: 'Gap' }) : null);
    const rows = expiry.levels.map((level) => {
      const theirs = model.find((entry) => entry.above === level.above);
      const gap = theirs ? (theirs.price - level.price) / level.price : null;
      return el('tr', {}, el('th', { scope: 'row', text: chanceText(level.above) }), el('td', { text: priceText(level.price) }),
        has ? el('td', { text: theirs ? priceText(theirs.price) : '–' }) : null,
        has ? el('td', { class: gap > 0 ? 'buy' : gap < 0 ? 'sell' : '', text: gap === null ? '–' : gapText(gap) }) : null);
    });
    const days = Math.round((day(date) - (feed.history?.length ? day(feed.history[feed.history.length - 1].date) : day(new Date().toISOString().slice(0, 10)))) / DAY);
    this.#table.replaceChildren(el('table', {},
      el('caption', { text: `${longDate(date)}${days > 0 ? ` · ${days} day${days === 1 ? '' : 's'} out` : ''}${has ? '' : feed.model ? ` · ${this.#modelName()} does not reach this date` : ''}` }),
      el('thead', {}, head), el('tbody', {}, ...rows)));
  }

  // The chart in words, for a screen reader.
  #describe() {
    const feed = this.#feed;
    const last = zonesLast(feed);
    const parts = [`Probability zones for ${feed.symbol}.`];
    if (last !== null) parts.push(`Last price ${priceText(last)}.`);
    for (const expiry of feed.expiries) {
      const even = evenLevel(expiry.levels);
      parts.push(`${longDate(expiry.date)}: ${chanceText(even.above)} chance of ending above ${priceText(even.price)}.`);
    }
    return parts.join(' ');
  }

  // Show one zone of one expiry ({ e, k }), one daily bar ({ bar }), or (with null) go back to the summary.
  #show(what) {
    if (!this.#feed || !this.#scale) return;
    const { xDate, xBar, y, top, floor, bars } = this.#scale;
    this.#cursor.replaceChildren();
    if (!what) {
      this.#picked = null;
      this.#read.style.minHeight = '';
      this.#read.replaceChildren(...this.#summary());
      return;
    }
    // Hold the line's height so the chart does not shift under the pointer when a shorter reading replaces the summary.
    if (!this.#read.style.minHeight) this.#read.style.minHeight = `${this.#read.offsetHeight}px`;
    if (what.bar !== undefined) {
      const bar = bars[what.bar];
      const x = px(xBar(what.bar));
      this.#cursor.append(svg('line', { class: 'guide', x1: x, x2: x, y1: top, y2: floor }));
      const move = bar.close - bar.open;
      this.#read.replaceChildren(`${shortDate(bar.date)}: open ${priceText(bar.open)}, high ${priceText(bar.high)}, low ${priceText(bar.low)}, close `,
        el('b', { class: move > 0 ? 'buy' : move < 0 ? 'sell' : '', text: priceText(bar.close) }));
      return;
    }
    const expiry = this.#feed.expiries[what.e];
    const band = bandsOf(expiry.levels)[what.k];
    const x = px(xDate(expiry.date));
    const from = band.top === null ? top : y(band.top);
    const to = band.bottom === null ? floor : y(band.bottom);
    this.#cursor.append(svg('line', { class: 'guide', x1: x, x2: x, y1: top, y2: floor }),
      svg('line', { class: 'pick', x1: x, x2: x, y1: px(from), y2: px(to) }));
    for (const level of expiry.levels) this.#cursor.append(svg('circle', { class: 'dot', cx: x, cy: px(y(level.price)), r: 3 }));
    for (const level of this.#modelAt(expiry.date)) this.#cursor.append(svg('circle', { class: 'dot m', cx: x, cy: px(y(level.price)), r: 3 }));

    // The sentence reads from the edge of the zone that faces even odds, as the old view did.
    const symbol = this.#feed.symbol;
    let edge = null;
    let words;
    if (band.side > 0) {
      edge = expiry.levels[what.k];
      words = [`${shortDate(expiry.date)}: about a `, el('b', { class: 'buy', text: chanceText(band.lo) }), ` chance ${symbol} ends above `, el('b', { text: priceText(band.bottom) })];
    } else if (band.side < 0) {
      edge = expiry.levels[what.k - 1];
      words = [`${shortDate(expiry.date)}: about a `, el('b', { class: 'sell', text: chanceText(1 - band.up) }), ` chance ${symbol} ends below `, el('b', { text: priceText(band.top) })];
    } else {
      words = [`${shortDate(expiry.date)}: about a `, el('b', { text: chanceText(band.lo - band.up) }), ` chance ${symbol} ends between ${priceText(band.bottom)} and ${priceText(band.top)}`];
    }
    const theirs = edge ? this.#modelAt(expiry.date).find((level) => level.above === edge.above) : null;
    if (theirs) {
      const gap = (theirs.price - edge.price) / edge.price;
      words.push(el('span', { class: 'why', text: ' · ' }), el('span', { class: 'model', text: `${this.#modelName()} ${priceText(theirs.price)}` }),
        el('b', { class: gap > 0 ? 'buy' : gap < 0 ? 'sell' : '', text: ` ${gapText(gap)}` }));
    }
    this.#read.replaceChildren(...words);
    if (this.#chosen !== expiry.date) {
      this.#chosen = expiry.date;
      this.#fillTable(expiry.date);
    }
  }

  #point(event) {
    if (!this.#scale) return;
    const box = this.#chart.getBoundingClientRect();
    const { width, now, slot, bars, left, xDate, y, top, floor } = this.#scale;
    const height = this.#chart.firstElementChild.viewBox.baseVal.height;
    const at = ((event.clientX - box.left) / box.width) * width;
    const down = ((event.clientY - box.top) / box.height) * height;
    const expiries = this.#feed.expiries;
    // Left of today is the daily bars; right of it, the nearest expiry.
    if (bars.length && at < now - slot / 2) {
      this.#picked = null;
      return this.#show({ bar: Math.min(bars.length - 1, Math.max(0, Math.floor((at - left) / slot))) });
    }
    const e = expiries.reduce((best, expiry, i) => (Math.abs(xDate(expiry.date) - at) < Math.abs(xDate(expiries[best].date) - at) ? i : best), 0);
    const inside = Math.min(floor, Math.max(top, down));
    const k = expiries[e].levels.filter((level) => y(level.price) < inside).length;
    this.#picked = { e, k };
    this.#show(this.#picked);
  }

  #key(event) {
    if (!this.#feed) return;
    if (event.key === 'Escape') return this.#show(null);
    const across = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    const along = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0;
    if (!across && !along) return;
    event.preventDefault();
    const expiries = this.#feed.expiries;
    if (!this.#picked) {
      // Start on the expiry the table shows, in the zone just above even odds.
      const date = this.#chosen || this.#defaultDate();
      const levels = expiries[0].levels;
      this.#picked = { e: Math.max(0, expiries.findIndex((expiry) => expiry.date === date)), k: levels.indexOf(evenLevel(levels)) };
    } else {
      this.#picked = {
        e: Math.min(expiries.length - 1, Math.max(0, this.#picked.e + across)),
        k: Math.min(expiries[0].levels.length, Math.max(0, this.#picked.k + along)),
      };
    }
    this.#show(this.#picked);
  }
}

if (!customElements.get('signal-zones')) customElements.define('signal-zones', SignalZones);
