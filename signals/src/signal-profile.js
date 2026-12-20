// <signal-profile provider="acme" symbol="SPY"></signal-profile>
// Draws a provider's profile feed: one value at each level of a price axis, as a curve around zero,
// with the provider's marked levels drawn on it. Dealer gamma is the usual case: the gamma
// dealers would hold if the price were at each level, with the last price and the level where that
// total turns from negative to positive.
// The full view adds what a reader acts on: the largest value each side of zero, marked as levels to watch;
// the coming session's expected move, as a band around the last price; how much of the value at the last
// price sits in the nearest expiry; and how the values were worked out. The last three show when the feed gives them.
// A feed that gives the provider's own forecast of the move as well gets two bands: the market's filled, the
// model's outlined, each named as the market's or the model's, with the first marked level counted in each.
//   compact   a small version for a card: no frame, no title, a shorter chart, and none of those additions
//   headed    the page has said what this is, whose it is and which symbol: the view says none of them again.
//             Set it before the view is put on the page.

import { loadProfile, profileValueAt, profilePeaks, profileMoves, profileReach, profileRollOff, refreshDelay, formatValue, formatAsOf, shortDate } from './feed.js';
import { resolveSource, pushed, RENEW_RETRY_MS } from './source.js';
import { BASE_CSS, el, errorBlock, refreshIssue, say, marked } from './styles.js';
import { plainText, mark } from './emphasis.js';
import { kindName, kindWords, kindWhat, profileName } from './kinds.js';
import { readProfile, levelText } from './readings.js';
import { FIGURES_CSS, profileFigures, drawFigures } from './figures.js';
import { labelSpot } from './chart.js';

const CSS = `
${BASE_CSS}
${FIGURES_CSS}
.read { font-size: 13px; min-height: 20px; margin: 0 0 4px; font-variant-numeric: tabular-nums; }
.read b { font-weight: 600; }
.read .buy { color: var(--_buy); }
.read .sell { color: var(--_sell); }
.read .why { color: var(--_muted); }
.facts { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 8px; margin: 6px 0 10px; font-variant-numeric: tabular-nums; }
.fact { border: 1px solid var(--_line); border-radius: 8px; padding: 8px 10px; }
.fact .k { font-size: 12px; color: var(--_muted); }
.fact .v { font-size: 15px; font-weight: 600; margin-top: 2px; }
.fact .s { font-size: 12.5px; color: var(--_muted); }
.chart { border-radius: 6px; }
.chart:focus-visible { outline: 2px solid var(--_focus); outline-offset: 2px; }
svg { display: block; width: 100%; height: auto; overflow: visible; touch-action: pan-y; font-variant-numeric: tabular-nums; cursor: crosshair; }
.axis text { fill: var(--_muted); font-size: 11px; }
.axis line { stroke: var(--_line); }
.axis .zero { stroke: var(--_muted); }
.pos { fill: rgba(var(--_buy-rgb), 0.3); }
.neg { fill: rgba(var(--_sell-rgb), 0.3); }
.curve { fill: none; stroke: var(--_text); stroke-width: 2; stroke-linejoin: round; stroke-linecap: round; }
.mark line { stroke: var(--_muted); stroke-width: 1.5; stroke-dasharray: 5 4; }
.mark.last line { stroke: var(--_text); stroke-dasharray: none; }
.mark.peak line { stroke-dasharray: 1 4; }
.mark text { fill: var(--_text); font-size: 11.5px; font-weight: 600; }
.band { fill: var(--_focus); opacity: 0.13; }
.bandedge { stroke: var(--_focus); stroke-width: 1; opacity: 0.6; }
.forecast { fill: none; stroke: var(--_focus); stroke-width: 1.5; stroke-dasharray: 4 3; }
.guide { stroke: var(--_focus); stroke-width: 1; }
.dot { fill: var(--_focus); stroke: var(--_bg); stroke-width: 1.5; }
.levels { display: flex; flex-wrap: wrap; gap: 4px 18px; font-size: 13px; margin-top: 6px; font-variant-numeric: tabular-nums; }
.levels b { font-weight: 600; }
.levels small { color: var(--_muted); font-size: 12px; }
.method { font-size: 12.5px; color: var(--_muted); background: var(--_soft); border-radius: 8px; padding: 8px 10px; margin: 10px 0 0; }
.swatch { display: inline-block; width: 12px; height: 12px; border-radius: 3px; vertical-align: -2px; margin-right: 6px; }
.swatch.move { background: var(--_focus); opacity: 0.45; }
.swatch.dot { width: 9px; height: 9px; border-radius: 50%; vertical-align: 0; background: var(--_muted); }
.swatch.dot.buy { background: var(--_buy); }
.swatch.dot.sell { background: var(--_sell); }
.swatch.forecast { box-sizing: border-box; border: 1.5px dashed var(--_focus); }
.foot { margin-top: 8px; }
@media (max-width: 640px) {
  :host(:not([compact])) { padding: 12px 12px; }
}
:host([compact]) { border: 0; border-radius: 0; padding: 0; background: transparent; }
:host([compact]) .title, :host([compact]) .sub, :host([compact]) .head { display: none; }
:host([compact]) .read { font-size: 12px; line-height: 1.4; min-height: 34px; }
:host([compact]) .levels { font-size: 12px; gap: 2px 12px; margin-top: 4px; }
:host([compact]) .foot { font-size: 11px; gap: 4px 10px; margin-top: 4px; }
`;

const SVG = 'http://www.w3.org/2000/svg';

function svg(tag, attrs = {}, text) {
  const node = document.createElementNS(SVG, tag);
  for (const [key, value] of Object.entries(attrs)) if (value !== undefined && value !== null) node.setAttribute(key, value);
  if (text !== undefined) node.textContent = text;
  return node;
}

const capital = (text) => text.charAt(0).toUpperCase() + text.slice(1);
const px = (value) => Math.round(value * 10) / 10;

/**
 * What each move is called and counted in. A feed with one expected move keeps the plain name; with the
 * provider's own forecast beside it, each says whose it is.
 */
function titled(moves) {
  return moves.map((move) => (move.source === 'model'
    ? { ...move, name: "Model's forecast", against: "Against the model's forecast", unit: 'forecast' }
    : moves.length > 1
      ? { ...move, name: "Market's expected move", against: "Against the market's expected move", unit: 'expected' }
      : { ...move, name: kindName('moves'), against: `Against the ${kindWords('moves')}`, unit: 'expected' }));
}

/** Round axis values: a step of 1, 2 or 5 times a power of ten that gives at most `most` ticks. */
function ticks(low, high, most) {
  const rough = (high - low) / Math.max(1, most);
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 5, 10].map((n) => n * power).find((size) => size >= rough);
  const out = [];
  for (let tick = Math.ceil(low / step) * step; tick <= high + step * 1e-9; tick += step) out.push(Math.round(tick / step) * step);
  return out;
}

/** The points with one added wherever the curve crosses zero, so each side of zero can be filled on its own. */
function withCrossings(points) {
  const out = [];
  points.forEach((point, i) => {
    const before = points[i - 1];
    if (before && before.value * point.value < 0) {
      const share = before.value / (before.value - point.value);
      out.push({ level: before.level + (point.level - before.level) * share, value: 0 });
    }
    out.push(point);
  });
  return out;
}

export class SignalProfile extends HTMLElement {
  static observedAttributes = ['provider', 'providers', 'src', 'symbol', 'compact'];

  #root = this.attachShadow({ mode: 'open' });
  #title = el('h2', { class: 'title', text: kindName('profile') });
  #note = el('span', { class: 'sub' });
  #says = el('p', { class: 'says' });
  #figures = el('div', { class: 'figures', 'aria-hidden': 'true', hidden: '' }); // the sentence, drawn as labelled figures
  #read = el('div', { class: 'read', 'aria-live': 'polite' });
  #facts = el('div', { class: 'facts' });
  #chart = el('div', { class: 'chart', tabindex: '0' });
  #levels = el('div', { class: 'levels' });
  #method = el('p', { class: 'method' });
  #foot = el('div', { class: 'foot' });
  #body = el('div');
  #feed = null;
  #scale = null;
  #cursor = null;
  #picked = -1;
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
      el('div', { class: 'head' }, this.#title, el('span', { class: 'what', text: kindWhat('profile') }), this.#note),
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

  /**
   * Load again and keep what is on screen until the new feed is in. Called when the provider shows a new
   * run (src/runs.js). A view with nothing on screen loads as it would at the start.
   */
  renew() {
    if (this.#feed) this.#load(RENEW_RETRY_MS);
    else this.#schedule();
  }

  // A feed that gives "refreshSeconds" is read again after that long. The chart on screen stays up
  // while the new one loads, and stays if the new one fails; nothing is fetched while the page is hidden,
  // and nothing by the clock while the provider's new runs are pushed to the page (src/runs.js).
  #again(delay) {
    clearTimeout(this.#timer);
    if (delay) this.#timer = setTimeout(() => (document.hidden || pushed(this) ? this.#again(delay) : this.#load(delay)), delay);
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
      refreshIssue(this.#body);
      this.#feed = null;
      this.#note.textContent = symbol;
      this.#body.replaceChildren(el('div', { class: 'state', text: 'Loading…' }));
    }
    try {
      if (!symbol) throw new Error('No symbol chosen. Set a "symbol" on this element.');
      const source = await resolveSource(this, 'profile');
      const feed = await loadProfile(source.template, symbol, source.base, source.live);
      if (request !== this.#request) return;
      this.#feed = feed;
      this.#title.textContent = profileName(feed.valueName);
      this.#note.textContent = [feed.symbol, source.name, feed.asOf ? `as of ${formatAsOf(feed.asOf)}` : ''].filter(Boolean).join(' · ');
      say(this.#says, readProfile(feed, { named: !this.hasAttribute('headed') }));
      // On every card but a small one the sentence is drawn as figures, and kept whole for a screen reader.
      drawFigures(this.#figures, this.hasAttribute('compact') ? null : profileFigures(feed), this.#says);
      this.#body.replaceChildren(this.#says, this.#figures, this.#read, this.#facts, this.#chart, this.#levels, this.#method, this.#foot);
      this.#draw();
      refreshIssue(this.#body);
      this.dispatchEvent(new CustomEvent('ss-loaded', { detail: { kind: 'profile', feeds: [feed] } }));
      this.#again(refreshDelay([feed]));
    } catch (error) {
      if (request !== this.#request) return;
      // A feed that is no longer there for this reader is taken down. Any other failure leaves the view as it is.
      if (quiet && error.gone && this.#feed) return this.#load();
      if (quiet) {
        refreshIssue(this.#body, [error]);
        return this.#again(quiet);
      }
      this.#body.replaceChildren(errorBlock(error));
      this.#again(error.retry); // only a feed held in the database alone says when to look again
    }
  }

  #value(value) {
    return formatValue(value, this.#feed.valueFormat, this.#feed.valueUnit);
  }

  #last() {
    return (this.#feed.markers || []).find((marker) => marker.kind === 'last') || null;
  }

  // What the line above the chart says when nothing is pointed at: what the sign of the value at the last
  // price means, in the provider's own words, underlined where the provider marked them. The value itself is
  // in the sentence over this line. A feed that says nothing of its signs gets the value here, as before.
  #summary() {
    const feed = this.#feed;
    const last = this.#last();
    const value = last ? profileValueAt(feed.points, last.level) : null;
    if (value === null) return [el('span', { class: 'why', text: 'Point at the chart for the value at a level.' })];
    const tone = value > 0 ? 'buy' : value < 0 ? 'sell' : '';
    const meaning = value > 0 ? feed.legend?.positive : value < 0 ? feed.legend?.negative : '';
    if (meaning) return [el('span', { class: `swatch dot ${tone}` }), ...marked(meaning)];
    return [`${last.label} ${levelText(last.level)}: `, el('b', { class: tone, text: this.#value(value) })];
  }

  #draw() {
    const feed = this.#feed;
    const compact = this.hasAttribute('compact');
    const points = feed.points;
    const markers = (feed.markers || []).filter((marker) => marker.level >= points[0].level && marker.level <= points[points.length - 1].level);
    const last = this.#last();
    const width = Math.max(220, Math.round(this.#chart.clientWidth) || 640);
    this.#width = Math.round(this.#chart.clientWidth);

    // The levels to watch: the largest value each side of zero, marked like the provider's own levels.
    // One the provider already marks is left to the provider's name for it.
    const peaks = compact ? {} : profilePeaks(points);
    const found = [['Largest +', 'Largest positive', peaks.positive], ['Largest −', 'Largest negative', peaks.negative]]
      .filter(([, , point]) => point && !markers.some((marker) => marker.level === point.level))
      .map(([label, name, point]) => ({ level: point.level, label, name, value: point.value, kind: 'peak' }));
    const drawn = [...markers, ...found];
    const moves = compact ? [] : titled(profileMoves(feed));
    const roll = compact ? null : profileRollOff(feed);

    // Marker labels sit in rows above the plot.
    const named = compact ? markers.filter((marker, i) => marker.kind === 'last' || i === markers.findIndex((m) => m.kind !== 'last')) : drawn;
    const left = 44;
    const right = 12;
    const lowLevel = points[0].level;
    const highLevel = points[points.length - 1].level;
    const x = (level) => left + ((level - lowLevel) / (highLevel - lowLevel)) * (width - left - right);
    // The last price is labelled over its own line; the others are labelled on the side away from it.
    // A label takes the next row down when it would run into another label or sit across another marker's line.
    const placed = [];
    const labels = named
      .map((marker) => ({ marker, text: `${marker.label} ${levelText(marker.level)}` }))
      .sort((a, b) => (b.marker.kind === 'last') - (a.marker.kind === 'last'))
      .map(({ marker, text }) => {
        const size = text.length * 6.7 + 4;
        const line = x(marker.level);
        let side = !last || marker.kind === 'last' ? 0 : marker.level < last.level ? -1 : 1;
        if (side < 0 && line - 5 - size < 2) side = 1;
        if (side > 0 && line + 5 + size > width - 2) side = -1;
        const spot = (way) => {
          const from = way === 0 ? Math.min(width - 2 - size, Math.max(2, line - size / 2)) : way < 0 ? line - 5 - size : line + 5;
          return { way, from, to: from + size };
        };
        // On a narrow chart a label can sit across another marker's line whichever row it takes.
        // It is then tried on its other side, where that fits, and last over its own line.
        const spots = side === 0 ? [spot(0)] : [spot(side), spot(-side), spot(0)].filter((one, i) => i !== 1 || (one.from >= 2 && one.to <= width - 2));
        const { spot: { way, from, to }, row } = labelSpot(placed, spots, line);
        placed.push({ from, to, row, line });
        return { marker, text, row, at: way === 0 ? (from + to) / 2 : way < 0 ? to : from, anchor: way === 0 ? 'middle' : way < 0 ? 'end' : 'start' };
      });
    const rows = { length: Math.max(0, ...labels.map((label) => label.row + 1)) };
    const top = 8 + rows.length * 15;
    const bottom = 22;
    const height = (compact ? 96 : 210) + top + bottom;

    const values = points.map((point) => point.value);
    const high = Math.max(0, ...values);
    const low = Math.min(0, ...values);
    const span = high - low || 1;
    const y = (value) => top + ((high + span * 0.06 - value) / (span * 1.12)) * (height - top - bottom);
    this.#scale = { x, y, left, right, width, lowLevel, highLevel, top, bottom: height - bottom };

    const chart = svg('svg', { viewBox: `0 0 ${width} ${height}`, role: 'img', 'aria-label': this.#describe(found, moves) });

    const axis = svg('g', { class: 'axis' });
    for (const value of new Set([high, 0, low])) {
      if (value !== 0) axis.append(svg('line', { x1: left, x2: width - right, y1: px(y(value)), y2: px(y(value)) }));
      axis.append(svg('text', { x: left - 6, y: px(y(value)) + 4, 'text-anchor': 'end' }, formatValue(value, feed.valueFormat)));
    }
    for (const tick of ticks(lowLevel, highLevel, width < 420 ? 4 : 7)) {
      axis.append(svg('line', { x1: px(x(tick)), x2: px(x(tick)), y1: height - bottom, y2: height - bottom + 4 }));
      axis.append(svg('text', { x: px(x(tick)), y: height - 5, 'text-anchor': 'middle' }, levelText(tick)));
    }
    axis.append(svg('line', { class: 'zero', x1: left, x2: width - right, y1: px(y(0)), y2: px(y(0)) }));

    const full = withCrossings(points);
    const area = (clamp) => `M${px(x(lowLevel))} ${px(y(0))} ${full.map((p) => `L${px(x(p.level))} ${px(y(clamp(p.value)))}`).join(' ')} L${px(x(highLevel))} ${px(y(0))} Z`;
    const curve = points.map((p, i) => `${i ? 'L' : 'M'}${px(x(p.level))} ${px(y(p.value))}`).join(' ');

    // Each move: a band either side of the last price, as much of it as the axis covers.
    // The market's is filled. The model's own forecast is an outline, so the two read apart where they overlap.
    const band = svg('g');
    for (const move of moves) {
      if (!(move.low < highLevel && move.high > lowLevel)) continue;
      const from = x(Math.max(move.low, lowLevel));
      const to = x(Math.min(move.high, highLevel));
      const edges = [[move.low, from], [move.high, to]].filter(([edge]) => edge >= lowLevel && edge <= highLevel);
      if (move.source === 'model') {
        const lines = [top + 1, height - bottom - 1].map((at) => `M${px(from)} ${at} H${px(to)}`);
        for (const [, at] of edges) lines.push(`M${px(at)} ${top + 1} V${height - bottom - 1}`);
        band.append(svg('path', { class: 'forecast', d: lines.join(' ') }));
      } else {
        band.append(svg('rect', { class: 'band', x: px(from), y: top, width: px(to - from), height: height - bottom - top }));
        for (const [, at] of edges) band.append(svg('line', { class: 'bandedge', x1: px(at), x2: px(at), y1: top, y2: height - bottom }));
      }
    }

    const marks = svg('g');
    for (const marker of drawn) {
      const label = labels.find((entry) => entry.marker === marker);
      const group = svg('g', { class: marker.kind ? `mark ${marker.kind}` : 'mark' });
      const from = label ? 8 + label.row * 15 + (label.anchor === 'middle' ? 12 : 0) : top;
      group.append(svg('line', { x1: px(x(marker.level)), x2: px(x(marker.level)), y1: from, y2: height - bottom }));
      if (label) group.append(svg('text', { x: px(label.at), y: 8 + label.row * 15 + 9, 'text-anchor': label.anchor }, label.text));
      marks.append(group);
    }

    this.#cursor = svg('g');
    this.#cursor.style.display = 'none';
    this.#cursor.append(svg('line', { class: 'guide', y1: top, y2: height - bottom }), svg('circle', { class: 'dot', r: 4 }));

    chart.append(axis, band, svg('path', { class: 'pos', d: area((v) => Math.max(v, 0)) }), svg('path', { class: 'neg', d: area((v) => Math.min(v, 0)) }),
      svg('path', { class: 'curve', d: curve }), marks, this.#cursor);
    this.#chart.replaceChildren(chart);
    this.#chart.setAttribute('aria-label', `${capital(feed.valueName || 'value')} by ${(feed.levelLabel || 'level').toLowerCase()}. Use the left and right arrow keys to read each level.`);
    this.#picked = -1;
    this.#read.style.minHeight = '';
    this.#read.replaceChildren(...this.#summary().filter(Boolean));

    // Under the chart: each marked level, and how far it is from the last price. A level to watch gives its value too.
    this.#levels.replaceChildren(...drawn.filter((marker) => marker.kind !== 'last').map((marker) => {
      const away = last && last.level ? (marker.level - last.level) / last.level : null;
      const where = away === null ? '' : away === 0 ? `at ${last.label.toLowerCase()}`
        : `${Math.abs(away * 100).toFixed(1)}% ${away > 0 ? 'above' : 'below'} ${last.label.toLowerCase()}`;
      const said = [marker.kind === 'peak' ? this.#value(marker.value) : '', where].filter(Boolean).join(' · ');
      return el('span', {}, `${marker.name || marker.label} `, el('b', { text: levelText(marker.level) }), said ? el('small', { text: ` ${said}` }) : null);
    }));
    this.#levels.hidden = !this.#levels.childElementCount;

    // Above the chart: what each move and the nearest expiry say about today.
    this.#facts.replaceChildren(...[...moves.map((move) => this.#moveFact(move)), this.#rollFact(roll)].filter(Boolean));
    this.#facts.hidden = !this.#facts.childElementCount;

    this.#method.replaceChildren(...(feed.method ? marked(`How it is estimated: ${feed.method}`) : []));
    this.#method.hidden = !feed.method || compact;

    const swatch = (rgb, label) => el('span', {}, el('span', { class: 'swatch', style: `background: rgba(var(${rgb}), 0.85)` }), label);
    this.#foot.replaceChildren(
      ...(feed.legend ? [swatch('--_buy-rgb', plainText(feed.legend.positive)), swatch('--_sell-rgb', plainText(feed.legend.negative))] : []),
      ...moves.map((move) => el('span', {}, el('span', { class: move.source === 'model' ? 'swatch forecast' : 'swatch move' }),
        `${move.name}, ${levelText(move.low)} to ${levelText(move.high)}`)),
    );
    this.#foot.hidden = !this.#foot.childElementCount || compact;
  }

  // One of the facts above the chart: what it is about, what it says, and the detail under that.
  #fact(about, says, detail) {
    return el('div', { class: 'fact' }, el('div', { class: 'k', text: about }), el('div', { class: 'v' }, ...marked(says)), el('div', { class: 's', text: detail }));
  }

  // The provider's first marked level, measured in one of the moves from the last price: is it in reach this session?
  #moveFact(move) {
    const range = `±${levelText(move.expected)}, ${levelText(move.low)} to ${levelText(move.high)}`;
    const marker = (this.#feed.markers || []).find((entry) => entry.kind !== 'last');
    if (!marker) return this.#fact(move.name, `±${levelText(move.expected)}`, `${levelText(move.low)} to ${levelText(move.high)} for the coming session`);
    const reach = profileReach(move, marker.level);
    const size = reach.moves.toFixed(1);
    const says = size === '0.0' ? `${marker.label} is at the last price`
      : `${marker.label} is ${size} ${move.unit} ${size === '1.0' ? 'move' : 'moves'} ${reach.side}`;
    return this.#fact(move.against, says, `${reach.inside ? 'Inside' : 'Outside'} the coming session's ${range}`);
  }

  // How much of the value at the last price goes when the nearest expiry does.
  #rollFact(roll) {
    if (!roll) return null;
    const name = this.#feed.valueName || 'value';
    const rest = roll.count === 1 ? 'the only expiry' : `the nearest of ${roll.count} expiries`;
    return this.#fact('Rolling off', `${mark(`${Math.round(roll.share * 100)}%`)} ${mark(`expires ${shortDate(roll.date)}`)}`, `of the ${name} at the last price, ${rest}`);
  }

  // The chart in words, for a screen reader.
  #describe(found = [], moves = []) {
    const feed = this.#feed;
    const points = feed.points;
    const parts = [`${capital(feed.valueName || 'value')} for ${feed.symbol} by ${(feed.levelLabel || 'level').toLowerCase()}, from ${levelText(points[0].level)} to ${levelText(points[points.length - 1].level)}.`];
    for (const marker of feed.markers || []) parts.push(`${marker.label}: ${levelText(marker.level)}.`);
    for (const marker of found) parts.push(`${marker.name}: ${levelText(marker.level)}.`);
    for (const move of moves) parts.push(`${move.name}: ${levelText(move.low)} to ${levelText(move.high)}.`);
    return parts.join(' ');
  }

  // Show the value at a level, or (with null) go back to the summary.
  #show(level) {
    if (!this.#feed || !this.#scale) return;
    const value = level === null ? null : profileValueAt(this.#feed.points, level);
    if (value === null) {
      this.#cursor.style.display = 'none';
      this.#picked = -1;
      this.#read.style.minHeight = '';
      this.#read.replaceChildren(...this.#summary().filter(Boolean));
      return;
    }
    const { x, y } = this.#scale;
    const [guide, dot] = this.#cursor.children;
    guide.setAttribute('x1', px(x(level)));
    guide.setAttribute('x2', px(x(level)));
    dot.setAttribute('cx', px(x(level)));
    dot.setAttribute('cy', px(y(value)));
    this.#cursor.style.display = '';
    const tone = value > 0 ? 'buy' : value < 0 ? 'sell' : '';
    // Hold the line's height so the chart does not shift under the pointer when a shorter reading replaces the summary.
    if (!this.#read.style.minHeight) this.#read.style.minHeight = `${this.#read.offsetHeight}px`;
    this.#read.replaceChildren(`${this.#feed.levelLabel || 'Level'} ${levelText(level)}: `, el('b', { class: tone, text: this.#value(value) }));
  }

  #point(event) {
    if (!this.#scale) return;
    const box = this.#chart.getBoundingClientRect();
    const { left, right, width, lowLevel, highLevel } = this.#scale;
    const at = ((event.clientX - box.left) / box.width) * width;
    const share = Math.min(1, Math.max(0, (at - left) / (width - left - right)));
    const raw = lowLevel + share * (highLevel - lowLevel);
    // Snap to a published level when the pointer is close to one, so its exact value can be read.
    const points = this.#feed.points;
    const near = points.reduce((best, point) => (Math.abs(point.level - raw) < Math.abs(best.level - raw) ? point : best), points[0]);
    const snap = (Math.abs(near.level - raw) / (highLevel - lowLevel)) * (width - left - right) < 6;
    this.#show(snap ? near.level : raw);
  }

  #key(event) {
    if (!this.#feed) return;
    const points = this.#feed.points;
    if (event.key === 'Escape') return this.#show(null);
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    if (this.#picked < 0) {
      // Start from the level nearest the last price.
      const last = this.#last();
      const from = last ? last.level : points[Math.floor(points.length / 2)].level;
      this.#picked = points.reduce((best, point, i) => (Math.abs(point.level - from) < Math.abs(points[best].level - from) ? i : best), 0);
    } else {
      this.#picked = Math.min(points.length - 1, Math.max(0, this.#picked + step));
    }
    this.#show(points[this.#picked].level);
  }
}

if (!customElements.get('signal-profile')) customElements.define('signal-profile', SignalProfile);
