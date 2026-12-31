// <signal-zones provider="acme" symbol="SPY"></signal-zones>
// Draws a provider's zones feed: where the price is likely to be on each coming expiry. The daily prices
// run up to today on the left. To the right the chart fans out from the last price: each line is the price
// the market gives a set chance of ending above (15%, 30%, 50%...), green above even odds and red below.
// A provider's own model is drawn over it in blue, with the space between the two filled where they part.
// Above the chart the reader picks how much price history sits beside the fan (1, 3 or 6 months, where the feed
// has that much), whether the table lists every expiry or the one pointed at, and can open "Explain": a sheet
// over the page with this same chart, what each part of it is, and a question to try on it (the chance of
// ending above a price on an expiry, for the market and for the model). The two choices are kept in the browser.
// Each fact is in sight once where the card can hold it so. What a new feed can change (a price, a date, a share) is
// marked, by one rule (.slot); the words that never change are plain. The words in the chart and the cells of the
// tables have no mark.
//   compact   a small version for a card: no frame, no title, a shorter chart, no table and none of those controls.
//             Its one line over the chart gives the expiry's numbers, and the sentence is kept for a screen reader;
//             where the last price is outside the market's range the sentence stays on show.
//   page-says   what the page's own head names for this view, set by the page before it points the view at a provider
//               (src/app.js): "provider", "symbol", or both. The view's line then keeps those words out of sight,
//               in their place, for a screen reader, and says the rest. Without it the view says all of it in sight.

import { loadZones, zonesLast, evenLevel, zonesLargestGap, zonesChanceAbove, zonesRanges, zonesModelName, refreshDelay, shortDate, longDate, formatAsOf } from './feed.js';
import { drawModelLine } from './model-line.js';
import { resolveSource, pushed, RENEW_RETRY_MS } from './source.js';
import { BASE_CSS, el, errorBlock, refreshIssue, say } from './styles.js';
import { kindName, kindWhat } from './kinds.js';
import { readZones, zonesDefaultDate, zonesStrip, priceText, chanceText, gapText } from './readings.js';

const CSS = `
${BASE_CSS}
:host { --_model: var(--ss-model, #2b6fd6); --_model-rgb: var(--ss-model-rgb, 43, 111, 214); }
@media (prefers-color-scheme: dark) {
  :host(:not([theme="light"])) { --_model: var(--ss-model, #7fb0f5); --_model-rgb: var(--ss-model-rgb, 127, 176, 245); }
}
:host([theme="dark"]) { --_model: var(--ss-model, #7fb0f5); --_model-rgb: var(--ss-model-rgb, 127, 176, 245); }
/* The one mark of what a new feed can change: a quiet box behind it. A dotted line is this site's sign for "press me",
   so nothing here has one. The box is the same wherever it stands: it has no margin and is moved nowhere, so a date and
   the price after it are two boxes, with the card between them. A value stays on one line, so its box is never in
   two pieces. */
.slot { background: var(--_soft); border-radius: 3px; padding: 0 3px; white-space: nowrap; }
/* A comma, a colon or a bracket stands close to the value beside it: it goes over the room in the value's box, which stays.
   An opening bracket comes before its box, which would be drawn over it, so it has a place of its own on top. */
.stop { margin-left: -3px; }
.stop.open { margin: 0 -3px 0 0; position: relative; }
/* The one mark of what a new feed can change, where it stands among words that never do: a quiet tinted box behind the
   value, the same on every card. It is no underline, takes no press and no focus, and tells a screen reader nothing new.
   The value is one box: where the line has no room for it, the whole of it goes to the next line, and it is never cut in two. */
.sub .v { color: var(--_text); background: var(--_soft); border-radius: 3px; padding: 0 3px; white-space: nowrap; }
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
.now { stroke: var(--_muted); }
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
.widest text { fill: var(--_model); font-size: 11.5px; font-weight: 600; paint-order: stroke; stroke: var(--_bg); stroke-width: 3px; }
.widest circle { fill: var(--_model); stroke: var(--_bg); stroke-width: 1; }
.probe line { stroke: var(--_text); stroke-width: 1; stroke-dasharray: 5 3; }
.probe circle { fill: var(--_bg); stroke: var(--_text); stroke-width: 2; }
[data-part], .probe { transition: opacity 0.12s; }
.opts { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin: 0 0 6px; }
.opts .label { color: var(--_muted); font-size: 12px; }
.chip {
  font: inherit; font-size: 13px; color: var(--_text); background: transparent;
  border: 1px solid var(--_line); border-radius: 8px; padding: 3px 10px; cursor: pointer;
}
.chip:hover { background: var(--_soft); }
.chip[aria-pressed="true"] { border-color: var(--_focus); background: var(--_soft); font-weight: 600; }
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
thead .over { text-align: center; }
tr.theirs > * { border-top: 0; padding-top: 0; color: var(--_model); font-size: 12px; font-weight: 400; }
td.most { font-weight: 700; text-decoration: underline; text-underline-offset: 2px; }
tr.on > * { background: var(--_soft); }
.rowpick { font: inherit; font-weight: 600; color: inherit; background: none; border: 0; padding: 0; cursor: pointer; text-align: left; }
td.in { color: var(--_muted); }
dialog.sheet {
  font: inherit; color: var(--_text); background: var(--_bg); border: 1px solid var(--_line); border-radius: 12px; padding: 0;
  width: min(980px, calc(100vw - 24px)); max-height: calc(100dvh - 24px);
}
dialog.sheet::backdrop { background: rgba(0, 0, 0, 0.55); }
.sheet .in { padding: 14px 18px 18px; }
.sheet .head { align-items: center; }
.sheet .cols { display: grid; grid-template-columns: minmax(0, 1.25fr) minmax(0, 1fr); gap: 0 24px; }
.sheet h3 { font-size: 13px; font-weight: 600; margin: 14px 0 6px; }
.sheet h3 small { color: var(--_muted); font-weight: 400; margin-left: 6px; }
.sheet .cols > div > h3:first-child { margin-top: 4px; }
.x {
  font: inherit; font-size: 18px; line-height: 1; width: 30px; height: 30px; color: var(--_text); background: transparent;
  border: 1px solid var(--_line); border-radius: 8px; cursor: pointer;
}
.x:hover { background: var(--_soft); }
.sheet input[type="range"] { flex: 1; min-width: 120px; accent-color: var(--_focus); }
.tryread { font-size: 14px; margin: 8px 0 4px; font-variant-numeric: tabular-nums; }
.tryread .model { color: var(--_model); }
.tryread .why { color: var(--_muted); }
.small { font-size: 12px; color: var(--_muted); margin: 0; }
.parts { list-style: none; margin: 0; padding: 0; display: grid; gap: 2px; }
.part {
  display: grid; grid-template-columns: 26px minmax(0, 1fr); gap: 0 8px; width: 100%; text-align: left; font: inherit; color: inherit;
  background: transparent; border: 1px solid transparent; border-radius: 8px; padding: 5px 6px; cursor: pointer;
}
.part:hover, .part[aria-pressed="true"] { background: var(--_soft); }
.part[aria-pressed="true"] { border-color: var(--_focus); }
.part svg { width: 26px; height: 14px; grid-row: 1 / span 2; margin-top: 3px; cursor: inherit; }
.part .name { font-weight: 600; font-size: 13px; }
.part .text { grid-column: 2; color: var(--_muted); font-size: 12.5px; }
.controls { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 4px 12px; margin: 0; font-size: 12.5px; }
.controls dt { font-weight: 600; }
.controls dd { margin: 0; color: var(--_muted); }
.swatch { display: inline-block; width: 12px; height: 12px; border-radius: 3px; vertical-align: -2px; margin-right: 6px; }
.swatch.line { height: 0; border-radius: 0; border-top: 2px solid var(--_model); vertical-align: 3px; }
.foot { margin-top: 8px; }
/* On every card but a small one a strip for the expiry the sentence reads shows what the sentence says, which is kept for a
   screen reader. Each mark has a shape of its own, on the strip and in the key, and words in the key. */
.strip { margin: 0 0 10px; font-size: 12.5px; font-variant-numeric: tabular-nums; }
.strip[hidden] { display: none; }
.strip .verdict { margin: 0 0 4px; }
.strip .verdict .on { color: var(--_muted); }
.strip .verdict b { font-weight: 600; }
.strip .track { position: relative; height: 18px; margin: 0 7px; }
.strip .track::before { content: ""; position: absolute; left: 0; right: 0; top: 8px; height: 2px; background: var(--_line); }
.strip .range { position: absolute; top: 3px; height: 12px; box-sizing: border-box; border: 1px solid var(--_muted); border-radius: 3px; background: var(--_soft); }
/* Each of the two prices stands on its box, which is 3px wider each side than its price: the room between a price and
   the words is the box's own, so the three still stand on one line where they did. */
.strip .ends { display: flex; flex-wrap: wrap; gap: 0 2px; margin: 2px 7px 0; box-sizing: border-box; }
.strip .ends .what { flex: 1; text-align: center; color: var(--_muted); }
.strip .key { display: flex; flex-wrap: wrap; gap: 2px 14px; margin-top: 6px; }
.strip .key > span { white-space: nowrap; }
.mk { display: inline-block; vertical-align: -1px; margin-right: 5px; box-sizing: border-box; }
.track .mk { position: absolute; margin: 0; }
.mk.model { width: 11px; height: 11px; background: var(--_model); clip-path: polygon(50% 0, 100% 50%, 50% 100%, 0 50%); }
.track .mk.model { top: 3.5px; transform: translateX(-50%); z-index: 1; }
.mk.market { width: 10px; height: 10px; border: 2px solid var(--_text); border-radius: 50%; background: var(--_bg); }
.track .mk.market { top: 4px; transform: translateX(-50%); z-index: 1; }
.mk.last { width: 2px; height: 11px; background: repeating-linear-gradient(var(--_text) 0 4px, transparent 4px 7px); }
.track .mk.last { top: 0; height: 18px; transform: translateX(-1px); }
@media (max-width: 760px) {
  .sheet .cols { grid-template-columns: minmax(0, 1fr); }
  .sheet .in { padding: 12px; }
}
@media (max-width: 640px) {
  :host(:not([compact])) { padding: 12px 12px; }
  th, td { padding-left: 10px; }
  table.all { font-size: 11.5px; }
  table.all th, table.all td { padding-left: 7px; }
  table.all th:first-child { padding-left: 0; }
  table.all tr.theirs > * { font-size: 11px; }
}
:host([compact]) { border: 0; border-radius: 0; padding: 0; background: transparent; }
:host([compact]) .title, :host([compact]) .sub, :host([compact]) .head, :host([compact]) .tablewrap, :host([compact]) .opts { display: none; }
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
const tickText = (value) => value.toLocaleString('en-US', { maximumFractionDigits: 2 });
// A difference between two prices, without a sign: written to as many decimals as prices of that size are.
const sizeText = (value, price) => Math.abs(value).toLocaleString('en-US', price >= 10000 ? { maximumFractionDigits: 0 } : { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const diffText = (value, price) => `${value > 0 ? '+' : value < 0 ? '−' : ''}${sizeText(value, price)}`;
const capital = (text) => text.charAt(0).toUpperCase() + text.slice(1);

/** Something a new feed can change, marked as such. */
const slot = (text, more = '') => el('span', { class: more ? `slot ${more}` : 'slot', text });
/** The same, where the value is heavier than the words around it. */
/** A mark that stands right after a value: a comma, a colon, a closing bracket; or, `open`, the bracket right before one. */
const stop = (text, more = '') => el('span', { class: more ? `stop ${more}` : 'stop', text });
const slotB = (text, more = '') => el('b', { class: more ? `slot ${more}` : 'slot', text });
/** Words with each share in them marked: "Model 0.6% below market". */
const numbered = (text) => text.split(/(\d+(?:\.\d+)?%)/).filter(Boolean).map((part) => (/^\d/.test(part) ? slot(part) : part));

const PREFS_KEY = 'signalshopper.zones';

// What the reader chose here before: { range: "1m" | "3m" | "6m", all: true | false }. Kept in this browser only.
function readPrefs() {
  try {
    const saved = JSON.parse(localStorage.getItem(PREFS_KEY) || '{}');
    return saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : {};
  } catch {
    return {};
  }
}

function writePrefs(prefs) {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Private windows can refuse storage. The choice still holds until the page is closed.
  }
}

/** A chance in words: "about 62%", or "more than 85%" and "less than 15%" past the outer lines. */
function chanceWords(found) {
  const text = chanceText(found.chance);
  return found.edge === 'more' ? `more than ${text}` : found.edge === 'less' ? `less than ${text}` : `about ${text}`;
}

/** The small picture beside a part's name in the Explain sheet. */
function partPicture(key) {
  const picture = svg('svg', { viewBox: '0 0 26 14', 'aria-hidden': 'true' });
  const add = (tag, attrs, style) => {
    const node = svg(tag, attrs);
    Object.assign(node.style, style);
    picture.append(node);
  };
  if (key === 'candles') {
    add('rect', { x: 5, y: 1, width: 1, height: 12 }, { fill: 'var(--_buy)' });
    add('rect', { x: 3, y: 4, width: 5, height: 6 }, { fill: 'var(--_buy)' });
    add('rect', { x: 18, y: 1, width: 1, height: 12 }, { fill: 'var(--_sell)' });
    add('rect', { x: 16, y: 3, width: 5, height: 7 }, { fill: 'var(--_sell)' });
  } else if (key === 'today') {
    add('line', { x1: 18, x2: 18, y1: 0, y2: 14 }, { stroke: 'var(--_muted)' });
    add('line', { x1: 1, x2: 18, y1: 7, y2: 7 }, { stroke: 'var(--_text)', strokeDasharray: '2 3' });
  } else if (key === 'lines') {
    for (const [to, heavy] of [[2, false], [7, true], [12, false]]) {
      add('line', { x1: 1, x2: 25, y1: 7, y2: to }, { stroke: 'var(--_text)', strokeWidth: heavy ? 1.5 : 1, opacity: heavy ? 1 : 0.5 });
    }
  } else if (key === 'fan') {
    add('polygon', { points: '1,7 25,1 25,7' }, { fill: 'rgba(var(--_buy-rgb), 0.5)' });
    add('polygon', { points: '1,7 25,7 25,13' }, { fill: 'rgba(var(--_sell-rgb), 0.5)' });
  } else if (key === 'model') {
    add('polyline', { points: '1,9 10,5 18,6 25,3' }, { fill: 'none', stroke: 'var(--_model)', strokeWidth: 1.75 });
  } else if (key === 'gap') {
    add('polygon', { points: '1,8 25,2 25,11' }, { fill: 'rgba(var(--_model-rgb), 0.4)' });
  }
  return picture;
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

// The card's line of whose figures these are and as of when. A page whose own head names the provider or the symbol
// tells the card so ("page-says", src/app.js). What the head has said is then out of sight here and kept, in its
// place, for a screen reader: the line's words, read out, are the ones it had. The time is a value a new feed changes,
// and carries the cards' one mark for that. A card that stands alone, on another site or as a small card, is told
// nothing, and says all of it in sight. Each part is { is, text } or, for a value after fixed words, { lead, value }.
function sourceLine(node, host, parts) {
  const said = new Set((host.getAttribute('page-says') || '').split(/\s+/).filter(Boolean));
  const out = [];
  let kept = null; // the words now being kept for a screen reader alone
  let shown = 0;
  const keep = (text) => {
    if (!kept) out.push(kept = el('span', { class: 'sr' }));
    kept.textContent += text;
  };
  parts.filter((part) => part.text || part.value).forEach((part, index) => {
    const dot = index ? ' · ' : '';
    if (said.has(part.is)) return keep(dot + part.text);
    // A dot stands between two parts in sight, never before the first of them.
    if (dot && !shown) keep(dot);
    kept = null;
    shown += 1;
    if (part.value) out.push((shown > 1 ? dot : '') + part.lead, el('span', { class: 'v', text: part.value }));
    else out.push((shown > 1 ? dot : '') + part.text);
  });
  node.replaceChildren(...out);
  // With nothing of it left in sight the line takes no room, and is still read.
  const own = node.className.split(' ').filter((name) => name && name !== 'sr').join(' ');
  node.className = out.length && !shown ? `${own} sr` : own;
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
  #title = el('h2', { class: 'title', text: kindName('zones') });
  #note = el('span', { class: 'sub' });
  #opts = el('div', { class: 'opts' });
  #says = el('p', { class: 'says' });
  #strip = el('div', { class: 'strip', 'aria-hidden': 'true', hidden: '' }); // on every card but a small one, the sentence shown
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
  #prefs = readPrefs();
  #rows = null; // in the table of every expiry: date -> its rows and its button
  #sheet = null; // the Explain sheet while it is open: its parts and what is being tried on it
  #width = 0;
  #request = 0;
  #queued = false;
  #timer = 0;
  #sizes = new ResizeObserver(() => {
    const width = Math.round(this.#chart.clientWidth);
    if (this.#feed && width && width !== this.#width) this.#draw();
  });

  constructor() {
    super();
    this.#root.append(
      el('style', { text: CSS }),
      el('div', { class: 'head' }, this.#title, el('span', { class: 'what', text: kindWhat('zones') }), this.#note),
      this.#body,
    );
    this.#chart.addEventListener('pointermove', (event) => this.#point(event));
    this.#chart.addEventListener('pointerdown', (event) => this.#point(event));
    // A finger leaves as it lifts, and as the page takes its move for a scroll. The line over the chart is back at once
    // then: a tap or a scroll that starts on the chart must not leave an older reading on show.
    for (const type of ['pointerleave', 'pointercancel']) this.#chart.addEventListener(type, () => this.#show(null));
    this.#chart.addEventListener('blur', () => this.#show(null));
    this.#chart.addEventListener('keydown', (event) => this.#key(event));
  }

  connectedCallback() {
    this.#sizes.observe(this.#chart);
    this.#schedule();
  }

  disconnectedCallback() {
    this.#sizes.disconnect();
    clearTimeout(this.#timer);
    this.#sheet?.dialog.close();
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
  // and nothing by the clock while the provider's new runs are pushed to the page (src/runs.js). A view that is
  // off the page sets no clock: a feed that was on the way when it was taken off asks for no more.
  #again(delay) {
    clearTimeout(this.#timer);
    if (delay && this.isConnected) this.#timer = setTimeout(() => (document.hidden || pushed(this) ? this.#again(delay) : this.#load(delay)), delay);
  }

  #schedule() {
    if (this.#queued) return;
    this.#queued = true;
    queueMicrotask(() => {
      this.#queued = false;
      this.#load();
    });
  }

  // Keep attribution with the chart. A quiet refresh keeps both until a new feed wins.
  #setFeed(feed) {
    this.#feed = feed;
    drawModelLine(this.#note, feed);
  }

  async #load(quiet = 0) {
    const request = ++this.#request;
    clearTimeout(this.#timer);
    const symbol = this.getAttribute('symbol') || '';
    if (!quiet) {
      refreshIssue(this.#body);
      this.#setFeed(null);
      this.#note.className = 'sub'; // in sight again, if the line before had nothing in sight
      this.#note.textContent = symbol;
      this.#body.replaceChildren(el('div', { class: 'state', text: 'Loading…' }));
    }
    try {
      if (!symbol) throw new Error('No symbol chosen. Set a "symbol" on this element.');
      const source = await resolveSource(this, 'zones');
      const feed = await loadZones(source.template, symbol, source.base, source.live);
      if (request !== this.#request) return;
      this.#setFeed(feed);
      if (!feed.expiries.some((expiry) => expiry.date === this.#chosen)) this.#chosen = '';
      sourceLine(this.#note, this, [{ is: feed.symbol === this.getAttribute('symbol') && 'symbol', text: feed.symbol }, { is: 'provider', text: source.name }, { lead: 'as of ', value: feed.asOf ? formatAsOf(feed.asOf) : '' }]);
      say(this.#says, readZones(feed, { named: !this.hasAttribute('headed') }));
      this.#body.replaceChildren(this.#says, this.#strip, this.#opts, this.#read, this.#chart, this.#table, this.#foot);
      this.#draw();
      if (this.#sheet) this.#sheetFill();
      refreshIssue(this.#body);
      this.dispatchEvent(new CustomEvent('ss-loaded', { detail: { kind: 'zones', feeds: [feed] } }));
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

  // What the card calls the model: a feed of ours gives the words "Our model" and a code, and reads as the model's label.
  #modelName() {
    return zonesModelName(this.#feed);
  }

  // The model's levels on a date, or none.
  #modelAt(date) {
    return this.#feed.model?.expiries.find((expiry) => expiry.date === date)?.levels || [];
  }

  // The expiry the table opens on: the furthest one the model reaches, or the furthest of all.
  #defaultDate() {
    return zonesDefaultDate(this.#feed);
  }

  // On a small card: whether the line over the chart and the chart hold all that the sentence says, so that the
  // sentence can go from sight. They do where the expiry has a range and the last price is inside it. A last price
  // outside the market's range is said in words nowhere but in the sentence, so there the sentence stays on show.
  #lean() {
    const levels = this.#feed.expiries.find((expiry) => expiry.date === this.#defaultDate()).levels;
    if (levels.length < 2) return false;
    const last = zonesLast(this.#feed);
    return last === null || (last <= levels[0].price && last >= levels[levels.length - 1].price);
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
    // The whole card's sentence, over this line, has said all of that. Under it the line says only where the
    // model sits furthest from the market, anywhere on the chart, in the units of the price. A panel on the
    // Symbols page leaves that out too.
    if (!this.hasAttribute('compact')) {
      const widest = this.hasAttribute('data-symbol-panel') ? null : zonesLargestGap(feed);
      if (!widest || !widest.diff) return [];
      return [el('span', { class: 'why', text: 'Largest gap: ' }), slot(shortDate(widest.date)), el('span', { class: 'why' }, stop(','), ' '),
        slot(chanceText(widest.above)), el('span', { class: 'why', text: ' line, ' }),
        el('span', { class: 'model', text: `${this.#modelName()} ` }),
        el('b', {}, slot(sizeText(widest.diff, widest.market)), ` ${widest.diff > 0 ? 'above' : 'below'}`),
        el('span', { class: 'why' }, ' the market ', stop('(', 'open')), slot(`${Math.abs(widest.share * 100).toFixed(1)}%`), el('span', { class: 'why' }, stop(')'))];
    }
    // A small card. Where the sentence is out of sight this line and the chart are all a reader sees of it, so each of
    // its facts is here once: the symbol, where the sentence named it; the last price only where the chart does not
    // label it; and the market's range in the strip's own words. A screen reader has the sentence, and is given this
    // line as it always was: what is added for the eye is kept from it, and the last price is kept for it.
    const lean = this.#lean();
    const labelled = lean && last !== null && this.#scale?.bars.length > 0;
    const parts = [];
    if (lean && !this.hasAttribute('headed')) parts.push(el('span', { 'aria-hidden': 'true', text: `${feed.symbol} · ` }));
    if (last !== null && !this.hasAttribute('data-symbol-panel')) {
      parts.push(labelled ? el('span', { class: 'sr', text: `Last ${priceText(last)} · ` }) : el('span', {}, 'Last ', slot(priceText(last)), ' · '));
    }
    parts.push(...(even.above === 0.5 ? ['Even odds'] : [slot(chanceText(even.above)), ' above']), ' on ', slot(shortDate(date)), stop(':'), ' ', slotB(priceText(even.price)));
    if (model) {
      const gap = (model.price - even.price) / even.price;
      parts.push(' · ', el('span', { class: 'model', text: `${this.#modelName()} ` }), slotB(priceText(model.price)), ' ',
        slotB(gapText(gap), gap > 0 ? 'buy' : gap < 0 ? 'sell' : ''));
      const range = lean ? zonesStrip(feed)?.range : null;
      if (range) parts.push(el('span', { 'aria-hidden': 'true' }, ` · ${range.words} `, slot(range.low), ' to ', slot(range.high)));
    } else if (levels.length > 1) {
      const top = levels[0];
      const bottom = levels[levels.length - 1];
      parts.push(el('span', { class: 'why' }, ' · ', slot(chanceText(bottom.above - top.above)), ' chance between ', slot(priceText(bottom.price)), ' and ', slot(priceText(top.price))));
    }
    return parts;
  }

  // How much history the chart shows: the reader's choice where the feed has that much, or three months
  // (one on a narrow chart, so the fan keeps its room). Null when the feed has too little to offer a choice.
  #range() {
    const offered = zonesRanges((this.#feed.history || []).length);
    if (!offered.length) return null;
    const narrow = (Math.round(this.#chart.clientWidth) || 640) < 520;
    return offered.find((range) => range.key === this.#prefs.range) || offered[narrow ? 0 : 1];
  }

  // Start at the selected expiry on Symbols. An explicit preference wins on every page.
  #all() {
    return this.#prefs.all ?? !this.hasAttribute('data-symbol-panel');
  }

  #choose(change) {
    this.#prefs = { ...this.#prefs, ...change };
    writePrefs(this.#prefs);
    this.#draw();
  }

  // The controls above the chart: how much history, which table, and the Explain sheet.
  #options() {
    const feed = this.#feed;
    const offered = zonesRanges((feed.history || []).length);
    const now = this.#range();
    const chips = offered.map((range) => {
      const chip = el('button', { type: 'button', class: 'chip', text: range.label, 'aria-pressed': String(range === now),
        title: `Show about ${range.label.replace(' mo', range.bars > 21 ? ' months' : ' month')} of daily prices beside the zones` });
      chip.addEventListener('click', () => this.#choose({ range: range.key }));
      return chip;
    });
    const all = el('button', { type: 'button', class: 'chip', text: 'All expiries', 'aria-pressed': String(this.#all()),
      title: 'List every expiry under the chart. Off, the table shows the one expiry last pointed at' });
    all.addEventListener('click', () => this.#choose({ all: !this.#all() }));
    const explain = el('button', { type: 'button', class: 'chip', text: 'Explain', 'aria-haspopup': 'dialog',
      title: 'What am I looking at? Opens a walk-through of this chart that you can try things on' });
    explain.addEventListener('click', () => this.#explain());
    this.#opts.replaceChildren(...(chips.length ? [el('span', { class: 'label', text: 'History' }), ...chips] : []), all, explain);
  }

  /**
   * The chart at a width: its picture, the group a reading is drawn in and what is needed to place things on it.
   * Each part of the picture is a group named in "data-part", so the Explain sheet can leave one standing alone.
   * `range` is how much history to show (null: all that fits) and `tall` the height of the plot.
   */
  #plot(width, { compact = false, range = null, tall = compact ? 120 : 280 } = {}) {
    const feed = this.#feed;
    const expiries = feed.expiries;
    const model = feed.model?.expiries || [];
    const last = zonesLast(feed);

    const left = 52;
    const right = 14;
    const top = 8;
    const bottom = 22;
    const height = tall + top + bottom;
    const plot = width - left - right;

    // The daily bars take the left of the chart. With no range asked for they are four pixels or more each and
    // as many as fit; a range may draw them thinner, and six months takes more of the chart. The newest are
    // kept when there is less room than that.
    const all = feed.history || [];
    const wanted = range ? Math.min(all.length, range.bars) : all.length;
    const share = compact ? 0.38 : wanted > 63 ? 0.6 : 0.46;
    const room = Math.floor((plot * share) / (range ? 1.2 : 4));
    const bars = all.slice(all.length - Math.max(0, Math.min(wanted, room)));
    const past = bars.length ? Math.min(plot * share, bars.length * 9) : 0;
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

    // The zones. Each chance is a line from the last price out through every expiry; the bands are what lies between.
    const fan = svg('g', { 'data-part': 'fan' });
    const lines = svg('g', { 'data-part': 'lines' });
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
      fan.append(shape);
    }
    const even = evenLevel(expiries[0].levels);
    expiries[0].levels.forEach((level, k) => lines.append(svg('path', { class: level === even ? 'even' : 'edge', d: path(line(k)) })));

    // The model: its lines for the same chances, and the space between each and the market's line filled.
    const gaps = svg('g', { 'data-part': 'gap' });
    const theirs = svg('g', { 'data-part': 'model' });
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
        const own = [...start, ...model.map((expiry) => [xDate(expiry.date), y(expiry.levels[k].price)])];
        const market = model.map((expiry) => marketAt(expiry.date, level.above));
        if (market.every((price) => price !== null)) {
          const ours = [...start, ...model.map((expiry, i) => [xDate(expiry.date), y(market[i])])];
          gaps.append(svg('path', { class: 'gap', d: `${path(own)} ${path([...ours].reverse()).replace('M', 'L')} Z` }));
        }
        theirs.append(svg('path', { class: level === modelEven ? 'model main' : 'model', d: path(own) }));
      });
      // Where the model stops looking ahead, when that is before the options do.
      const end = xDate(model[model.length - 1].date);
      if (end < width - right - 2) theirs.append(svg('line', { class: 'stop', x1: px(end), x2: px(end), y1: top, y2: floor }));
      // The largest gap is named on the chart in the units of the price, on the side of the model's line away from the market's.
      const widest = compact ? null : zonesLargestGap(feed);
      if (widest && widest.diff) {
        const x = xDate(widest.date);
        const at = y(widest.model);
        const near = x > width - right - 64;
        const mark = svg('g', { class: 'widest' });
        mark.append(svg('circle', { cx: px(x), cy: px(at), r: 3 }),
          svg('text', { x: px(near ? x - 6 : x + 6), y: px(Math.min(floor - 4, Math.max(top + 10, at + (widest.diff > 0 ? -6 : 14)))), 'text-anchor': near ? 'end' : 'start' }, diffText(widest.diff, widest.market)));
        gaps.append(mark);
      }
    }

    // The daily bars: a thin line from low to high and a body from open to close.
    const candles = svg('g', { 'data-part': 'candles' });
    bars.forEach((bar, i) => {
      const group = svg('g', { class: bar.close < bar.open ? 'down' : 'up' });
      const body = Math.max(1, Math.min(9, slot * 0.68));
      group.append(svg('line', { x1: px(xBar(i)), x2: px(xBar(i)), y1: px(y(bar.high)), y2: px(y(bar.low)), 'stroke-width': 1 }));
      const from = y(Math.max(bar.open, bar.close));
      group.append(svg('rect', { x: px(xBar(i) - body / 2), y: px(from), width: px(body), height: px(Math.max(1, y(Math.min(bar.open, bar.close)) - from)), 'stroke-width': 0 }));
      candles.append(group);
    });
    // Today and the last price, where every line of the fan starts.
    const here = svg('g', { 'data-part': 'today' });
    if (bars.length) here.append(svg('line', { class: 'now', x1: px(now), x2: px(now), y1: top, y2: floor }));
    if (last !== null && bars.length) {
      const mark = svg('g', { class: 'last' });
      mark.append(svg('line', { x1: left, x2: px(now), y1: px(y(last)), y2: px(y(last)) }));
      mark.append(svg('text', { x: left + 4, y: px(y(last)) - 5 }, `Last ${priceText(last)}`));
      here.append(mark);
    }

    const cursor = svg('g');
    chart.append(axis, fan, lines, gaps, theirs, candles, here, cursor);
    return { chart, cursor, scale: { left, right, top, floor, width, height, now, slot, bars, xDate, xBar, y, high: high + pad, low: low - pad } };
  }

  #draw() {
    const feed = this.#feed;
    const compact = this.hasAttribute('compact');
    const width = Math.max(220, Math.round(this.#chart.clientWidth) || 640);
    this.#width = Math.round(this.#chart.clientWidth);
    // Every card but a small one shows the sentence as a strip. A small card shows it as its one line and its chart,
    // where they hold all of it. Either way the sentence is kept, out of sight, for a screen reader.
    this.#drawStrip(compact ? null : zonesStrip(feed), this.#says.textContent);
    if (compact && this.#lean()) this.#says.className = 'says sr';
    const { chart, cursor, scale } = this.#plot(width, { compact, range: compact ? null : this.#range() });
    this.#scale = scale;
    this.#cursor = cursor;
    this.#chart.replaceChildren(chart);
    this.#chart.setAttribute('aria-label', `${kindName('zones')} for ${feed.symbol}. Use the left and right arrow keys to move between expiries, and up and down between zones.`);
    this.#picked = null;
    this.#read.style.minHeight = '';
    this.#read.replaceChildren(...this.#summary());
    this.#options();
    this.#rows = null;
    this.#fillTable(this.#chosen || this.#defaultDate());

    const swatch = (rgb, label) => el('span', {}, el('span', { class: 'swatch', style: `background: rgba(var(${rgb}), 0.85)` }), label);
    this.#foot.replaceChildren(
      swatch('--_buy-rgb', 'Above even odds'), swatch('--_sell-rgb', 'Below even odds'),
      // replaceChildren writes a null as the word "null": a feed with no model gives nothing here.
      ...(feed.model?.expiries.length ? [el('span', {}, el('span', { class: 'swatch line' }), `${this.#modelName()}, shaded where it leaves the market`)] : []),
    );
    this.#foot.hidden = compact;
  }

  // How many days an expiry is from the newest daily bar, or from today when the feed gives no bars.
  #daysOut(date) {
    const history = this.#feed.history;
    return Math.round((day(date) - (history?.length ? day(history[history.length - 1].date) : day(new Date().toISOString().slice(0, 10)))) / DAY);
  }

  // Under the chart: every expiry, or the one pointed at, as the reader chose.
  #fillTable(date) {
    if (!this.#all()) return this.#fillOne(date);
    if (!this.#rows) this.#fillAll();
    for (const [key, { rows, pick }] of this.#rows) {
      for (const row of rows) row.classList.toggle('on', key === date);
      pick.setAttribute('aria-pressed', String(key === date));
    }
  }

  // Every expiry: the market's price at each chance, and under it how far the model's price is from it.
  #fillAll() {
    const feed = this.#feed;
    const widest = zonesLargestGap(feed);
    const name = this.#modelName();
    const chances = feed.expiries[0].levels;
    this.#rows = new Map();
    const body = el('tbody');
    feed.expiries.forEach((expiry, e) => {
      const days = this.#daysOut(expiry.date);
      const pick = el('button', { type: 'button', class: 'rowpick', text: shortDate(expiry.date), title: `${longDate(expiry.date)}: mark this expiry on the chart` });
      pick.addEventListener('click', () => {
        this.#picked = { e, k: chances.indexOf(evenLevel(chances)) };
        this.#show(this.#picked);
      });
      const rows = [el('tr', {}, el('th', { scope: 'row' }, pick), el('td', { class: 'in', text: days > 0 ? `${days}d` : '' }),
        ...expiry.levels.map((level) => el('td', { text: priceText(level.price) })))];
      const model = this.#modelAt(expiry.date);
      if (model.length) {
        rows.push(el('tr', { class: 'theirs' }, el('th', { scope: 'row', colspan: '2', text: `${name} vs market` }),
          ...expiry.levels.map((level) => {
            const own = model.find((entry) => entry.above === level.above);
            if (!own) return el('td', { text: '–' });
            const diff = own.price - level.price;
            const most = widest && widest.date === expiry.date && widest.above === level.above;
            return el('td', { class: most ? 'most' : null, text: diffText(diff, level.price),
              title: `${name} ${priceText(own.price)}, ${Math.abs((diff / level.price) * 100).toFixed(2)}% ${diff >= 0 ? 'above' : 'below'} the market's ${priceText(level.price)}${most ? '. The largest gap on the chart' : ''}` });
          })));
      }
      this.#rows.set(expiry.date, { rows, pick });
      body.append(...rows);
    });
    this.#table.replaceChildren(el('table', { class: 'all' },
      el('caption', { text: `Every expiry: the price with each chance of ending above it${feed.model ? `, and ${name}'s price less the market's under it` : ''}` }),
      el('thead', {},
        el('tr', {}, el('th', { colspan: '2' }), el('th', { class: 'over', scope: 'colgroup', colspan: String(chances.length), text: 'Chance of ending above' })),
        el('tr', {}, el('th', { scope: 'col', text: 'Expires' }), el('th', { scope: 'col', text: 'In' }), ...chances.map((level) => el('th', { scope: 'col', text: chanceText(level.above) })))),
      body));
  }

  // Under the chart: one expiry, level by level, the market's price against the model's.
  #fillOne(date) {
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
    const days = this.#daysOut(date);
    this.#table.replaceChildren(el('table', {},
      el('caption', { text: `${longDate(date)}${days > 0 ? ` · ${days} day${days === 1 ? '' : 's'} out` : ''}${has ? '' : feed.model ? ` · ${this.#modelName()} does not reach this date` : ''}` }),
      el('thead', {}, head), el('tbody', {}, ...rows)));
  }

  // What the Explain sheet says of each part of this feed's chart. A part the feed does not have is left out.
  #partsText() {
    const feed = this.#feed;
    const chances = feed.expiries[0].levels.map((level) => chanceText(level.above));
    const listed = chances.length > 1 ? `${chances.slice(0, -1).join(', ')} and ${chances[chances.length - 1]}` : chances[0];
    const name = this.#modelName();
    const model = feed.model?.expiries || [];
    const stops = model.length && model[model.length - 1].date < feed.expiries[feed.expiries.length - 1].date;
    const bars = (feed.history || []).length > 0;
    return [
      bars ? { key: 'candles', name: 'The price', text: 'One bar for each trading day: green closed higher than it opened, red lower.' } : null,
      bars ? { key: 'today', name: 'Today and the last price', text: 'The upright line is the newest trading day and the dotted line is the last price. Every line of the fan starts from that point.' } : null,
      { key: 'lines', name: 'The lines', text: `For each expiry, the prices the market gives a ${listed} chance of ending above. The heavier line is the one nearest even odds. Between expiries the lines are drawn straight.` },
      { key: 'fan', name: 'The zones', text: 'The space between the lines: green above even odds, red below. The colour is strongest next to even odds and fades away from it.' },
      model.length ? { key: 'model', name: `${name}'s lines`, text: `The same chances from ${name}'s own prices, in blue, for the expiries it prices.${stops ? ' The dashed blue line is where they stop.' : ''}` } : null,
      model.length ? { key: 'gap', name: 'The gap', text: `The blue fill is the distance between ${name}'s line and the market's. Where it is wide the two disagree. The largest gap is labelled with its size.` } : null,
    ].filter(Boolean);
  }

  // On every card but a small one: the expiry the sentence reads as one strip, in place of the sentence. The market's outer range
  // is a bar with its two ends, and a mark each stands for the model's and the market's even odds and the last price,
  // named in a key under it; a verdict of four words at most is over it. The sentence stays, out of sight, for a screen
  // reader, is the strip's title, and is said in full in the Explain sheet. With no strip the sentence is on show.
  #drawStrip(strip, sentence = '') {
    this.#says.className = strip ? 'says sr' : 'says';
    this.#strip.hidden = !strip;
    if (!strip) {
      this.#strip.replaceChildren();
      this.#strip.removeAttribute('title');
      return;
    }
    this.#strip.setAttribute('title', sentence);
    const share = (at) => `${(at * 100).toFixed(2)}%`;
    const range = el('i', { class: 'range' });
    range.style.left = share(strip.range.from);
    range.style.width = share(strip.range.to - strip.range.from);
    const mark = (one) => {
      const made = el('i', { class: `mk ${one.key}` });
      made.style.left = share(one.at);
      return made;
    };
    // The two ends' prices sit under the range's two ends.
    const ends = el('div', { class: 'ends' },
      el('span', {}, slot(strip.range.low)), el('span', { class: 'what', text: strip.range.words }), el('span', {}, slot(strip.range.high)));
    ends.style.paddingLeft = share(strip.range.from);
    ends.style.paddingRight = share(1 - strip.range.to);
    this.#strip.replaceChildren(
      el('div', { class: 'verdict' }, el('span', { class: 'on' }, slot(shortDate(strip.date)), strip.verdict ? ' · ' : null),
        strip.verdict ? el('b', {}, ...numbered(strip.verdict)) : null),
      el('div', { class: 'track' }, range, ...strip.marks.map(mark)),
      ends,
      el('div', { class: 'key' }, ...strip.marks.map((one) => el('span', {}, el('i', { class: `mk ${one.key}` }), `${one.words} `, slot(one.price)))));
  }

  // Open the Explain sheet: this chart again, what each part of it is, what the controls do, and a question to try.
  #explain() {
    if (this.#sheet || !this.#feed) return;
    const feed = this.#feed;
    const widest = zonesLargestGap(feed);
    const last = zonesLast(feed);
    const start = widest ? feed.expiries.findIndex((expiry) => expiry.date === widest.date) : Math.min(feed.expiries.length - 1, 2);
    const wrap = el('div', { class: 'chart' });
    const chips = el('div', { class: 'opts' });
    const slider = el('input', { type: 'range', 'aria-label': 'Price to try' });
    const value = el('b');
    const read = el('p', { class: 'tryread', 'aria-live': 'polite' });
    const list = el('ul', { class: 'parts' });
    const controls = el('dl', { class: 'controls' });
    const said = el('p', { class: 'small said', hidden: '' });
    const close = el('button', { type: 'button', class: 'x', title: 'Close', 'aria-label': 'Close', text: '×' });
    const dialog = el('dialog', { class: 'sheet', 'aria-label': `${kindName('zones')}, explained` }, el('div', { class: 'in' },
      el('div', { class: 'head' }, el('h2', { class: 'title', text: `${kindName('zones')}, explained` }),
        el('span', { class: 'sub', text: `${feed.symbol}, the chart on this page` }), el('span', { class: 'grow' }), close),
      said,
      el('div', { class: 'cols' },
        el('div', {}, wrap, el('h3', { text: 'Try it: the chance of ending above a price' }), chips,
          el('div', { class: 'opts' }, el('span', { class: 'label', text: 'Price' }), slider, value, el('span', { class: 'label', text: 'or click the chart' })),
          read,
          el('p', { class: 'small', text: 'Read off the straight line between the two lines around that price. Past the outer lines the chart can only say more than the highest chance or less than the lowest.' })),
        el('div', {}, el('h3', {}, 'What each part is', el('small', { text: 'point at one, or click to keep it' })), list,
          el('h3', { text: 'What the controls do' }), controls))));
    const sizes = new ResizeObserver(() => {
      const width = Math.round(wrap.clientWidth);
      if (this.#sheet && width && width !== this.#sheet.width) this.#sheetDraw();
    });
    this.#sheet = { dialog, said, wrap, chips, slider, value, read, list, controls, sizes, parts: new Map(), scale: null, width: 0,
      e: Math.max(0, start), price: Math.round((last ?? evenLevel(feed.expiries[Math.max(0, start)].levels).price) * 100) / 100, pointed: null, kept: null };

    close.addEventListener('click', () => dialog.close());
    // A click on the dark surround lands on the dialog itself; one inside the sheet lands on something in it.
    dialog.addEventListener('click', (event) => {
      if (event.target === dialog) dialog.close();
    });
    dialog.addEventListener('close', () => {
      sizes.disconnect();
      dialog.remove();
      this.#sheet = null;
    });
    slider.addEventListener('input', () => this.#try({ price: Number(slider.value) }));
    wrap.addEventListener('click', (event) => {
      const scale = this.#sheet?.scale;
      if (!scale) return;
      const box = wrap.getBoundingClientRect();
      const at = ((event.clientX - box.left) / box.width) * scale.width;
      const down = Math.min(scale.floor, Math.max(scale.top, ((event.clientY - box.top) / box.height) * scale.height));
      const price = scale.high - ((down - scale.top) / (scale.floor - scale.top)) * (scale.high - scale.low);
      const expiries = this.#feed.expiries;
      // Right of today the click also picks the nearest expiry.
      const e = at < scale.now ? this.#sheet.e
        : expiries.reduce((best, expiry, i) => (Math.abs(scale.xDate(expiry.date) - at) < Math.abs(scale.xDate(expiries[best].date) - at) ? i : best), 0);
      this.#try({ e, price: Math.round(price / scale.step) * scale.step });
    });

    this.#root.append(dialog);
    dialog.showModal();
    sizes.observe(wrap);
    this.#sheetFill();
  }

  // Change what is being tried on the Explain sheet: the expiry, the price, or both.
  #try(change) {
    Object.assign(this.#sheet, change);
    this.#sheetDraw();
    this.#sheetRead();
  }

  // Fill the Explain sheet from the feed on screen: the expiries to try, the parts and the controls, then the chart and the reading.
  #sheetFill() {
    const sheet = this.#sheet;
    const feed = this.#feed;
    const name = this.#modelName();
    // The card's sentence in full, where the card shows it as a strip. Anywhere else it is on show, and is not said twice.
    sheet.said.hidden = this.#strip.hidden;
    sheet.said.textContent = this.#strip.hidden ? '' : this.#says.textContent;
    sheet.e = Math.min(sheet.e, feed.expiries.length - 1);
    sheet.chips.replaceChildren(el('span', { class: 'label', text: 'On' }), ...feed.expiries.map((expiry, i) => {
      const chip = el('button', { type: 'button', class: 'chip', text: shortDate(expiry.date), title: longDate(expiry.date) });
      chip.addEventListener('click', () => this.#try({ e: i }));
      return chip;
    }));
    const point = (key) => {
      if (!this.#sheet) return;
      this.#sheet.pointed = key;
      this.#sheetFocus();
    };
    sheet.parts = new Map();
    sheet.list.replaceChildren(...this.#partsText().map((part) => {
      const button = el('button', { type: 'button', class: 'part', 'aria-pressed': 'false' }, partPicture(part.key),
        el('span', { class: 'name', text: part.name }), el('span', { class: 'text', text: part.text }));
      button.addEventListener('pointerenter', (event) => { if (event.pointerType !== 'touch') point(part.key); });
      button.addEventListener('pointerleave', () => point(null));
      button.addEventListener('focus', () => point(part.key));
      button.addEventListener('blur', () => point(null));
      button.addEventListener('click', () => {
        sheet.kept = sheet.kept === part.key ? null : part.key;
        this.#sheetFocus();
      });
      sheet.parts.set(part.key, button);
      return el('li', {}, button);
    }));
    if (!sheet.parts.has(sheet.kept)) sheet.kept = null;
    const offered = zonesRanges((feed.history || []).length);
    sheet.controls.replaceChildren(...[
      offered.length ? [offered.map((range) => range.label).join(' / '), 'How much price history sits beside the fan. Less history gives the fan more room.'] : null,
      ['All expiries', `Lists every expiry under the chart${feed.model ? `, with ${name}'s price less the market's under each` : ''}. Off, the table shows one expiry: the one last pointed at.`],
      ['Pointing', "Reads a day's open, high, low and close, or a zone's chance, in the line over the chart."],
      ['A date in the table', 'Marks that expiry on the chart.'],
      ['Arrow keys', 'With the chart in focus, left and right move between expiries, and up and down between zones.'],
    ].filter(Boolean).flatMap(([term, text]) => [el('dt', { text: term }), el('dd', { text })]));
    this.#sheetDraw();
    this.#sheetRead();
  }

  // The sheet's own chart: a month of history where there is a choice, and the price being tried marked on its expiry.
  #sheetDraw() {
    const sheet = this.#sheet;
    const feed = this.#feed;
    const width = Math.max(220, Math.round(sheet.wrap.clientWidth) || 560);
    sheet.width = Math.round(sheet.wrap.clientWidth);
    const { chart, scale } = this.#plot(width, { range: zonesRanges((feed.history || []).length)[0] || null, tall: Math.max(200, Math.min(300, Math.round(width * 0.5))) });
    // The slider moves in round steps, about 400 of them from the bottom of the chart to the top.
    const step = 10 ** Math.floor(Math.log10((scale.high - scale.low) / 400));
    const places = Math.max(0, -Math.floor(Math.log10(step)));
    sheet.scale = { ...scale, step };
    sheet.slider.min = (Math.ceil(scale.low / step) * step).toFixed(places);
    sheet.slider.max = (Math.floor(scale.high / step) * step).toFixed(places);
    sheet.slider.step = String(step);
    sheet.price = Math.min(scale.high, Math.max(scale.low, sheet.price));
    sheet.slider.value = String(sheet.price);
    const x = px(scale.xDate(feed.expiries[sheet.e].date));
    const at = px(scale.y(sheet.price));
    const probe = svg('g', { class: 'probe' });
    probe.append(svg('line', { x1: scale.left, x2: width - scale.right, y1: at, y2: at }), svg('line', { x1: x, x2: x, y1: scale.top, y2: scale.floor }),
      svg('circle', { cx: x, cy: at, r: 4.5 }));
    chart.append(probe);
    sheet.wrap.replaceChildren(chart);
    this.#sheetFocus();
  }

  // The sentence under the sheet's chart: the chance of ending above the price being tried, for the market and for the model.
  #sheetRead() {
    const sheet = this.#sheet;
    const feed = this.#feed;
    const expiry = feed.expiries[sheet.e];
    [...sheet.chips.querySelectorAll('.chip')].forEach((chip, i) => chip.setAttribute('aria-pressed', String(i === sheet.e)));
    sheet.value.textContent = priceText(sheet.price);
    const market = zonesChanceAbove(expiry.levels, sheet.price);
    if (!market) {
      sheet.read.replaceChildren(`${longDate(expiry.date)} gives one line, so there is nothing to read between.`);
      return;
    }
    const theirs = zonesChanceAbove(this.#modelAt(expiry.date), sheet.price);
    sheet.read.replaceChildren(el('b', { text: capital(chanceWords(market)) }), ` chance ${feed.symbol} ends above `, el('b', { text: priceText(sheet.price) }),
      ' on ', el('b', { text: longDate(expiry.date) }), market.edge ? '.' : `, about ${chanceText(1 - market.chance)} below.`,
      // As in the legend: with no model, nothing at all is given here.
      ...(theirs ? [el('span', { class: 'model', text: ` ${this.#modelName()}'s lines say ${chanceWords(theirs)}.` })]
        : feed.model ? [el('span', { class: 'why', text: ` ${this.#modelName()} does not reach this date.` })] : []));
  }

  // Leave one part standing on the sheet's chart: the one pointed at, or else the one kept by a click.
  #sheetFocus() {
    const sheet = this.#sheet;
    const focus = sheet.pointed || sheet.kept;
    for (const node of sheet.wrap.querySelectorAll('[data-part], .probe')) node.style.opacity = focus && node.dataset.part !== focus ? '0.12' : '';
    for (const [key, button] of sheet.parts) button.setAttribute('aria-pressed', String(sheet.kept === key));
  }

  // The chart in words, for a screen reader.
  #describe() {
    const feed = this.#feed;
    const last = zonesLast(feed);
    const parts = [`${kindName('zones')} for ${feed.symbol}.`];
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
      this.#read.replaceChildren(slot(shortDate(bar.date)), stop(':'), ' open ', slot(priceText(bar.open)), stop(','), ' high ', slot(priceText(bar.high)), stop(','), ' low ', slot(priceText(bar.low)), stop(','), ' close ',
        slotB(priceText(bar.close), move > 0 ? 'buy' : move < 0 ? 'sell' : ''));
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
      words = [slot(shortDate(expiry.date)), stop(':'), ' about a ', slotB(chanceText(band.lo), 'buy'), ` chance ${symbol} ends above `, slotB(priceText(band.bottom))];
    } else if (band.side < 0) {
      edge = expiry.levels[what.k - 1];
      words = [slot(shortDate(expiry.date)), stop(':'), ' about a ', slotB(chanceText(1 - band.up), 'sell'), ` chance ${symbol} ends below `, slotB(priceText(band.top))];
    } else {
      words = [slot(shortDate(expiry.date)), stop(':'), ' about a ', slotB(chanceText(band.lo - band.up)), ` chance ${symbol} ends between `, slot(priceText(band.bottom)), ' and ', slot(priceText(band.top))];
    }
    const theirs = edge ? this.#modelAt(expiry.date).find((level) => level.above === edge.above) : null;
    if (theirs) {
      const gap = (theirs.price - edge.price) / edge.price;
      words.push(el('span', { class: 'why', text: ' · ' }), el('span', { class: 'model', text: `${this.#modelName()} ${priceText(theirs.price)}` }), ' ',
        slotB(gapText(gap), gap > 0 ? 'buy' : gap < 0 ? 'sell' : ''));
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
