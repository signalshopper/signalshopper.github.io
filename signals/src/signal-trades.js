// <signal-trades provider="acme" symbol="SPY"></signal-trades>
// Draws a provider's trades feed: the record of every trade its signal would have made on one symbol.
// Each trade's return is its profit divided by what it cost to enter, and the chart is those returns
// added up as the trades close (the "normalized profit" of the old THF view), green while the total is
// above zero and red while it is below. Under it: the totals by kind of trade and by side, and every trade.
// A trade can carry a note, a few words of the provider's on that one trade: "thin market at close: one quote,
// four contracts", say. It is written where the trade is read: on a line of its own under
// the trade in the list of every trade, at the end of the trade's reading over the chart, and in the CSV file. The
// list's name says how many trades carry one. A note every trade carries, word for word, is said once over the list
// and left off its rows, as the top 10 does. A feed where no trade has a note is drawn as it was before the view drew notes.
// Each fact is in sight once. What a new feed can change (a count, a sum, a share, a day) stands on a quiet box (.slot);
// words that never change are plain. How the trades were chosen, and what a return is, are folded away under the
// first of them; that past trades do not say what comes next stays in sight. A small card keeps its sentence for a
// screen reader only: the line over its chart says the same, and where the running total stands.
//   by="month"   open on the month-by-month bars and not on the running total
//   compact      a small version for a card: no frame, no title, a shorter chart, no tables
//   page-says   what the page's own head names for this view, set by the page before it points the view at a provider
//               (src/app.js): "provider", "symbol", or both. The view's line then keeps those words out of sight,
//               in their place, for a screen reader, and says the rest. Without it the view says all of it in sight.

import { loadTrades, tradeReturn, tradesRunning, tradesByMonth, tradesSummary, tradeNotes, refreshDelay, shortDate, longDate, formatAsOf } from './feed.js';
import { drawModelLine } from './model-line.js';
import { resolveSource, pushed, RENEW_RETRY_MS } from './source.js';
import { BASE_CSS, el, errorBlock, refreshIssue, say, marked } from './styles.js';
import { kindName, kindWhat } from './kinds.js';
import { readTrades, sumText, gainText, priceText, plural } from './readings.js';
import { FIGURES_CSS, tradesFigures, drawFigures } from './figures.js';
import { svg, px, day, DAY, ticks, monthsBetween, monthText, stamper, dateRoom, csvCell } from './chart.js';

const CSS = `
${BASE_CSS}
${FIGURES_CSS}
/* The one mark of what a new feed can change: a quiet box behind it. A dotted line is this site's sign for "press me", so
   nothing here has one. The words in a chart have no mark, and a table is its values already. The box is the same
   wherever it stands: it has no margin and is moved nowhere. A value stays on one line, so its box is never in two
   pieces. */
.slot { background: var(--_soft); border-radius: 3px; padding: 0 3px; white-space: nowrap; }
/* A comma, a colon or a bracket stands close to the value beside it: it goes over the room in the value's box, which stays. */
.stop { margin-left: -3px; }
.figures .v { background: var(--_soft); border-radius: 3px; padding: 0 3px; }
/* A value that is words around its numbers: the numbers have the box, the words do not. */
.figures .v.worded { background: none; border-radius: 0; padding: 0; }
/* The one mark of what a new feed can change, where it stands among words that never do: a quiet tinted box behind the
   value, the same on every card. It is no underline, takes no press and no focus, and tells a screen reader nothing new.
   The value is one box: where the line has no room for it, the whole of it goes to the next line, and it is never cut in two. */
.sub .v { color: var(--_text); background: var(--_soft); border-radius: 3px; padding: 0 3px; white-space: nowrap; }
.read { font-size: 13px; min-height: 20px; margin: 0 0 4px; font-variant-numeric: tabular-nums; }
.read b { font-weight: 600; }
.buy { color: var(--_buy); }
.sell { color: var(--_sell); }
.why { color: var(--_muted); }
.chart { border-radius: 6px; }
.chart:focus-visible { outline: 2px solid var(--_focus); outline-offset: 2px; }
svg { display: block; width: 100%; height: auto; overflow: visible; touch-action: pan-y; font-variant-numeric: tabular-nums; cursor: crosshair; }
.axis text { fill: var(--_muted); font-size: 11px; }
.axis line { stroke: var(--_line); }
.axis .zero { stroke: var(--_muted); }
.area.up { fill: rgba(var(--_buy-rgb), 0.3); }
.area.down { fill: rgba(var(--_sell-rgb), 0.3); }
.run { fill: none; stroke-width: 2; stroke-linejoin: round; }
.run.up { stroke: var(--_buy); }
.run.down { stroke: var(--_sell); }
.bar.up { fill: rgba(var(--_buy-rgb), 0.85); }
.bar.down { fill: rgba(var(--_sell-rgb), 0.85); }
.guide { stroke: var(--_focus); stroke-width: 1; }
.dot { fill: var(--_bg); stroke: var(--_text); stroke-width: 1.5; }
.pick { fill: none; stroke: var(--_text); stroke-width: 2; }
.tablewrap { margin-top: 10px; overflow-x: auto; }
table { border-collapse: collapse; font-size: 13px; font-variant-numeric: tabular-nums; min-width: 100%; }
caption { text-align: left; color: var(--_muted); font-size: 12px; padding-bottom: 4px; }
th, td { text-align: right; padding: 3px 0 3px 16px; border-top: 1px solid var(--_line); white-space: nowrap; }
th:first-child, td:first-child { text-align: left; padding-left: 0; }
thead th { border-top: 0; color: var(--_muted); font-weight: 500; font-size: 12px; }
tr.all th, tr.all td { font-weight: 600; }
td.buy { color: var(--_buy); }
td.sell { color: var(--_sell); }
td.text { text-align: left; }
details { margin-top: 10px; }
summary { cursor: pointer; font-size: 13px; color: var(--_text); width: fit-content; border-radius: 4px; }
summary:focus-visible { outline: 2px solid var(--_focus); outline-offset: 2px; }
.every { max-height: 420px; overflow: auto; margin-top: 6px; padding-right: 14px; }
.every th, .every td { padding-left: 12px; }
.every thead th { position: sticky; top: 0; background: var(--_bg); }
/* A trade's note, on a line of its own under its trade. On a phone the list is wider than its frame and scrolls
   sideways inside it, so the note is held at the frame's left edge and wraps in the frame's own width: it is read
   whole wherever the list has been scrolled to. Only a list that has notes is measured for it. */
.every.noted { container-type: inline-size; }
.every tr.note td { border-top: 0; padding: 0 0 5px 12px; text-align: left; white-space: normal; color: var(--_muted); font-size: 12px; }
.every tr.note span { display: block; position: sticky; left: 12px; width: fit-content; max-width: calc(100cqi - 12px); }
/* The note every trade carries, said once over the list. It is a paragraph, so it wraps in the room the view has. */
.shared { margin: 6px 0 0; font-size: 12px; color: var(--_muted); }
.tools { margin-top: 8px; }
.tools button {
  font: inherit; font-size: 13px; color: var(--_text); background: transparent;
  border: 1px solid var(--_line); border-radius: 8px; padding: 3px 12px; cursor: pointer;
}
.tools button:hover { background: var(--_soft); }
.foot { margin-top: 8px; display: block; }
.foot p { margin: 0 0 4px; }
/* How the trades were chosen, folded away. 44 pixels to tap, and all 44 answer: the room over its words is the foot's
   own, the room under them is its own, and nothing is drawn over any of it. */
.foot .how { margin: -8px 0 0; }
.how summary { min-height: 44px; box-sizing: border-box; line-height: 18px; padding: 13px 8px 13px 4px; margin-left: -4px; color: var(--_muted); }
.how summary:focus-visible { outline-offset: -2px; } /* its room reaches over the line above: the ring stays inside it, clear of the triangle */
.how p { max-width: 78ch; }
@media (max-width: 640px) {
  :host(:not([compact])) { padding: 12px 12px; }
  th, td { padding-left: 10px; }
}
/* On a phone the totals keep their three sums and drop the two counts, which the line above the chart gives. */
@media (max-width: 480px) {
  .tablewrap .count { display: none; }
}
:host([compact]) { border: 0; border-radius: 0; padding: 0; background: transparent; }
:host([compact]) .head, :host([compact]) .tablewrap, :host([compact]) details, :host([compact]) .foot { display: none; }
:host([compact]) .read { font-size: 12px; line-height: 1.4; min-height: 34px; }
`;

const TYPE_NAMES = { call: 'Calls', put: 'Puts', stock: 'Stock', future: 'Futures' };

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

const tone = (value) => (value > 0 ? 'buy' : value < 0 ? 'sell' : '');
/** Something a new feed can change, marked as such. A sum keeps the colour of its sign. */
const slot = (text, more = '') => el('span', { class: more ? `slot ${more}` : 'slot', text });
/** A mark that stands right after a value: a comma, a colon, a closing bracket. */
const stop = (text) => el('span', { class: 'stop', text });
const signed = (value, text) => el('b', { class: `slot ${tone(value)}`.trim(), text });
// Where the running total stands, as the card's sentence and its figure word it (readTrades, tradesFigures).
const BELOW = ' below its high of ';
/** Those words with their numbers marked: "5.24 below its high of +16.89", or the words alone ("at its highest"). */
function standing(words) {
  const [gap, high, ...more] = words.split(BELOW);
  return high === undefined || more.length ? [slot(words)] : [slot(gap), BELOW, slot(high)];
}
const typeName = (type) => TYPE_NAMES[type.toLowerCase()] || `${type.charAt(0).toUpperCase()}${type.slice(1)}`;

export class SignalTrades extends HTMLElement {
  static observedAttributes = ['provider', 'providers', 'src', 'symbol', 'compact', 'by'];

  #root = this.attachShadow({ mode: 'open' });
  #title = el('h2', { class: 'title', text: kindName('trades') });
  #note = el('span', { class: 'sub' });
  #modes = el('div', { class: 'seg', role: 'group', 'aria-label': 'How to add the trades up' });
  #says = el('p', { class: 'says' });
  #figures = el('div', { class: 'figures', 'aria-hidden': 'true', hidden: '' }); // the sentence, drawn as labelled figures
  #read = el('div', { class: 'read', 'aria-live': 'polite' });
  #chart = el('div', { class: 'chart', tabindex: '0' });
  #table = el('div', { class: 'tablewrap' });
  #every = el('details');
  // How the trades were chosen, and what a return is: fixed words, folded away under the first of them. The nodes are kept
  // from one drawing to the next, so the fold stays as the reader left it and the keyboard stays on it.
  #method = el('p');
  #whatReturn = el('p', { text: 'A return is a trade\'s profit over what it cost to enter, so 1.00 is one trade\'s stake. Normalized profit adds the returns up.' });
  #how = el('details', { class: 'how' }, el('summary', { text: 'How the trades were chosen' }), this.#method);
  #past = el('p', {}, ...marked('__Past trades__, real or worked out afterwards, __do not say__ what comes next.'));
  #foot = el('div', { class: 'foot' });
  #body = el('div');
  #feed = null;
  #returns = []; // each trade's return, in feed order
  #running = []; // the total after each trade
  #months = []; // every month from the first close to the last, with its total
  #scale = null;
  #cursor = null;
  #picked = null; // the trade or month being read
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
    for (const [value, label] of [['trade', 'By trade'], ['month', 'By month']]) {
      const button = el('button', { type: 'button', 'data-by': value, text: label });
      button.addEventListener('click', () => this.setAttribute('by', value));
      this.#modes.append(button);
    }
    this.#root.append(
      el('style', { text: CSS }),
      el('div', { class: 'head' }, this.#title, el('span', { class: 'what', text: kindWhat('trades') }), this.#note, el('span', { class: 'grow' }), this.#modes),
      this.#body,
    );
    this.#chart.addEventListener('pointermove', (event) => this.#point(event));
    this.#chart.addEventListener('pointerdown', (event) => this.#point(event));
    // A finger leaves as it lifts, and as the page takes its move for a scroll. The line over the chart is the record's
    // own again at once then: a tap or a scroll that starts on the chart must not leave one trade's reading on show.
    for (const type of ['pointerleave', 'pointercancel']) this.#chart.addEventListener(type, () => this.#show(null));
    this.#chart.addEventListener('blur', () => this.#show(null));
    this.#chart.addEventListener('keydown', (event) => this.#key(event));
    // The list of every trade can be long, so it is only built when it is opened.
    this.#every.addEventListener('toggle', () => {
      if (this.#every.open && this.#feed && !this.#every.querySelector('table')) this.#fillEvery();
    });
  }

  connectedCallback() {
    this.#sizes.observe(this.#chart);
    this.#schedule();
  }

  disconnectedCallback() {
    this.#sizes.disconnect();
    clearTimeout(this.#timer);
  }

  attributeChangedCallback(name) {
    if (!this.isConnected) return;
    if (name === 'compact' || name === 'by') {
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

  get #by() { return this.getAttribute('by') === 'month' ? 'month' : 'trade'; }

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

  async #load(quiet = 0) {
    const request = ++this.#request;
    clearTimeout(this.#timer);
    const symbol = this.getAttribute('symbol') || '';
    if (!quiet) {
      refreshIssue(this.#body);
      this.#feed = null;
      this.#note.className = 'sub'; // in sight again, if the line before had nothing in sight
      this.#note.textContent = symbol;
      this.#modes.hidden = true;
      this.#body.replaceChildren(el('div', { class: 'state', text: 'Loading…' }));
    }
    try {
      if (!symbol) throw new Error('No symbol chosen. Set a "symbol" on this element.');
      const source = await resolveSource(this, 'trades');
      const feed = await loadTrades(source.template, symbol, source.base, source.live);
      if (request !== this.#request) return;
      this.#feed = feed;
      drawModelLine(this.#note, feed);
      this.#returns = feed.trades.map((trade) => tradeReturn(trade) ?? 0);
      this.#running = tradesRunning(feed.trades);
      const sums = new Map(tradesByMonth(feed.trades).map((sum) => [sum.month, sum]));
      const closed = feed.trades.map((trade) => trade.exited.slice(0, 7));
      this.#months = monthsBetween(closed[0], closed[closed.length - 1]).map((month) => sums.get(month) || { month, total: 0, count: 0 });
      sourceLine(this.#note, this, [{ is: feed.symbol === this.getAttribute('symbol') && 'symbol', text: feed.symbol }, { is: 'provider', text: source.name }, { lead: 'as of ', value: feed.asOf ? formatAsOf(feed.asOf) : '' }]);
      this.#modes.hidden = false;
      const wasOpen = this.#every.open;
      // The list is shut until it is asked for, so its name says when there are notes to read in it.
      const noted = tradeNotes(feed.trades).count;
      this.#every.replaceChildren(el('summary', { text: `Every trade (${feed.trades.length.toLocaleString('en-US')})${noted ? ` · ${noted.toLocaleString('en-US')} with a note` : ''}` }));
      say(this.#says, readTrades(feed, { named: !this.hasAttribute('headed') }));
      // On every card but a small one the sentence is drawn as figures, and kept whole for a screen reader.
      drawFigures(this.#figures, this.hasAttribute('compact') ? null : tradesFigures(feed), this.#says);
      this.#mark(feed);
      // The parts are put in only when they are not already there: taking out a part that holds the keyboard, the fold
      // or the chart, drops the keyboard's place, even when the part is put straight back.
      const parts = [this.#says, this.#figures, this.#read, this.#chart, this.#table, this.#every, this.#foot];
      const body = this.#body.children;
      if (body.length !== parts.length || parts.some((part, at) => body[at] !== part)) this.#body.replaceChildren(...parts);
      this.#draw();
      this.#fillSummary();
      if (wasOpen) this.#fillEvery();
      refreshIssue(this.#body);
      this.dispatchEvent(new CustomEvent('ss-loaded', { detail: { kind: 'trades', feeds: [feed] } }));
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

  // What the line above the chart says when nothing is pointed at.
  #summary() {
    const all = tradesSummary(this.#feed.trades);
    // The figures over this line give the count, the total and the share that gained.
    // Under them the line says only what they do not: the average trade.
    if (!this.hasAttribute('compact')) return ['Average ', signed(all.average, gainText(all.average)), ' a trade'];
    // A small card has no figures: this line is where its numbers are. Where the running total stands was said by the
    // card's sentence alone, which a small card now keeps for a screen reader only, so it is said here, for the eye.
    const [count, ...word] = plural(all.count, 'trade').split(' ');
    const told = tradesFigures(this.#feed);
    const stands = (told || []).find((one) => one.label === 'Running total');
    const high = stands?.value === 'at its highest';
    // Whose record it is was said by the sentence too: so the line names the symbol, unless the page has (headed).
    const named = told && !this.hasAttribute('headed') ? el('span', { class: 'named', 'aria-hidden': 'true', text: `${this.#feed.symbol} · ` }) : null;
    return [named, slot(count), ` ${word.join(' ')} · `, slot(`${Math.round((all.won / all.count) * 100)}%`), ' gained · ',
      'normalized profit ', signed(all.total, sumText(all.total)),
      stands ? el('span', { class: 'stands', 'aria-hidden': 'true' }, high ? ' · running total ' : ' · ', ...standing(stands.value),
        ...(stands.note ? [stop(','), ' ', slot(stands.note)] : [])) : null].filter(Boolean);
  }

  // The marks of what can change, on the figures and on the small card's sentence. The figures are drawn by the piece
  // every card shares (src/figures.js), which marks nothing: the tiles' values have the box by this card's own style,
  // and here the two days under the first tile get it, and the numbers of a value that is words around them.
  #mark(feed) {
    const figures = this.hasAttribute('compact') ? null : tradesFigures(feed);
    // A small card whose sentence would be drawn as figures on any other card says it in the line over its chart.
    if (this.hasAttribute('compact')) this.#says.className = tradesFigures(feed) ? 'says sr' : 'says';
    if (!figures) return;
    const drawn = this.#figures.querySelectorAll('.fig');
    const first = longDate(feed.trades[0].entered);
    const end = longDate(feed.trades[feed.trades.length - 1].exited);
    figures.forEach((one, at) => {
      const value = drawn[at]?.querySelector('.v');
      const note = drawn[at]?.querySelector('.n');
      if (value && one.value?.includes(BELOW) && value.textContent === one.value) {
        value.classList.add('worded');
        value.replaceChildren(...standing(one.value));
      }
      if (!note || note.textContent !== one.note) return;
      if (one.note === `${first} to ${end}`) note.replaceChildren(slot(first), ' to ', slot(end));
      else if (one.label === 'Running total') note.replaceChildren(slot(one.note));
    });
  }

  #draw() {
    const feed = this.#feed;
    const compact = this.hasAttribute('compact');
    const by = this.#by;
    const width = Math.max(220, Math.round(this.#chart.clientWidth) || 640);
    this.#width = Math.round(this.#chart.clientWidth);
    for (const button of this.#modes.children) button.setAttribute('aria-pressed', String(button.dataset.by === by));

    const left = 46;
    const right = 14;
    const top = 8;
    const bottom = 22;
    const height = (compact ? 120 : 260) + top + bottom;
    const floor = height - bottom;
    const values = by === 'month' ? this.#months.map((sum) => sum.total) : this.#running;
    const high = Math.max(0, ...values);
    const low = Math.min(0, ...values);
    const pad = (high - low || 1) * 0.06;
    const y = (value) => top + ((high + pad - value) / (high - low + pad * 2)) * (floor - top);
    const zero = y(0);

    const chart = svg('svg', { viewBox: `0 0 ${width} ${height}`, role: 'img', 'aria-label': this.#describe() });
    const axis = svg('g', { class: 'axis' });
    for (const tick of ticks(low, high, compact ? 3 : 5)) {
      axis.append(svg('line', { class: tick === 0 ? 'zero' : undefined, x1: left, x2: width - right, y1: px(y(tick)), y2: px(y(tick)) }));
      axis.append(svg('text', { x: left - 6, y: px(y(tick)) + 4, 'text-anchor': 'end' }, `${tick > 0 ? '+' : ''}${tick.toLocaleString('en-US', { maximumFractionDigits: 2 })}`));
    }
    const stamp = stamper(axis, height - 6);
    const marks = svg('g');

    if (by === 'month') {
      // One bar a month: the returns of the trades that closed in it, added up.
      const months = this.#months;
      const slot = (width - left - right) / months.length;
      const x = (i) => left + slot * (i + 0.5);
      const body = Math.max(2, Math.min(46, slot * 0.7));
      months.forEach((sum, i) => {
        if (!sum.count) return;
        const from = Math.min(zero, y(sum.total));
        marks.append(svg('rect', { class: `bar ${sum.total < 0 ? 'down' : 'up'}`, x: px(x(i) - body / 2), y: px(from), width: px(body), height: px(Math.max(1, Math.abs(y(sum.total) - zero))), rx: 1.5 }));
      });
      stamp(x(0), monthText(months[0].month, true), slot < 70 ? 'start' : 'middle');
      months.forEach((sum, i) => { if (i) stamp(x(i), monthText(sum.month, sum.month.endsWith('-01'))); });
      this.#scale = { by, width, left, right, top, floor, y, x, slot, body, zero };
    } else {
      // The running total: flat between closes, stepping on each day that trades closed.
      const trades = feed.trades;
      const start = Math.min(...trades.map((trade) => day(trade.entered)));
      const end = day(trades[trades.length - 1].exited);
      // A little room after the last close, so the level the record ended on shows as a line and not only as a corner.
      const span = (end - start || DAY) * 1.03;
      const x = (time) => left + ((time - start) / span) * (width - left - right);
      // Trades that closed on the same day move the line once, to where the day ended.
      let d = `M${px(x(day(trades[0].exited)))} ${px(zero)}`;
      trades.forEach((trade, i) => {
        if (trades[i + 1]?.exited !== trade.exited) d += ` H${px(x(day(trade.exited)))} V${px(y(this.#running[i]))}`;
      });
      d += ` H${px(width - right)}`;
      const clips = svg('defs');
      const above = svg('clipPath', { id: 'above' });
      above.append(svg('rect', { x: 0, y: 0, width, height: px(zero) }));
      const below = svg('clipPath', { id: 'below' });
      below.append(svg('rect', { x: 0, y: px(zero), width, height: px(height - zero) }));
      clips.append(above, below);
      const area = `${d} V${px(zero)} Z`;
      marks.append(clips,
        svg('path', { class: 'area up', d: area, 'clip-path': 'url(#above)' }),
        svg('path', { class: 'area down', d: area, 'clip-path': 'url(#below)' }),
        svg('path', { class: 'run up', d, 'clip-path': 'url(#above)' }),
        svg('path', { class: 'run down', d, 'clip-path': 'url(#below)' }));
      // Month names along the bottom, at the first day of each month.
      const first = new Date(start).toISOString().slice(0, 7);
      const last = trades[trades.length - 1].exited.slice(0, 7);
      const starts = monthsBetween(first, last).filter((month) => day(`${month}-01`) >= start);
      const room = dateRoom(starts.map((month) => x(day(`${month}-01`))));
      stamp(left, shortDate(new Date(start).toISOString().slice(0, 10)), 'start', room);
      stamp(x(end), shortDate(trades[trades.length - 1].exited), 'end', room);
      for (const month of starts) {
        const at = x(day(`${month}-01`));
        axis.append(svg('line', { x1: px(at), x2: px(at), y1: floor, y2: floor + 4 }));
        stamp(at, monthText(month, month.endsWith('-01')));
      }
      this.#scale = { by, width, left, right, top, floor, y, x, zero };
    }

    this.#cursor = svg('g');
    chart.append(axis, marks, this.#cursor);
    this.#chart.replaceChildren(chart);
    this.#chart.setAttribute('aria-label', `${kindName('trades')} for ${feed.symbol}. Use the left and right arrow keys to move between ${by === 'month' ? 'months' : 'trades'}.`);
    this.#picked = null;
    this.#read.style.minHeight = '';
    this.#read.replaceChildren(...this.#summary());

    // Under everything: how the trades were chosen and what a return is, folded under the first of them, and what
    // past trades do not say, in sight. A feed with no method has no name for a fold, so what a return is stays in
    // sight for it, as it was, and nothing is written in the method's place.
    this.#method.replaceChildren(...marked(feed.method || ''));
    if (feed.method && this.#whatReturn.parentNode !== this.#how) this.#how.append(this.#whatReturn);
    const foot = feed.method ? [this.#how, this.#past] : [this.#whatReturn, this.#past];
    const now = this.#foot.children;
    if (now.length !== foot.length || foot.some((part, at) => now[at] !== part)) this.#foot.replaceChildren(...foot);
  }

  // Under the chart: the totals by kind of trade and by side.
  #fillSummary() {
    const sum = tradesSummary(this.#feed.trades);
    const cell = (value) => el('td', { class: tone(value), text: sumText(value) });
    const row = (label, part, all) => el('tr', { class: all ? 'all' : undefined },
      el('th', { scope: 'row', text: label }), el('td', { class: 'count', text: part.count.toLocaleString('en-US') }),
      el('td', { class: 'count', text: `${Math.round((part.won / part.count) * 100)}%` }), cell(part.buy), cell(part.sell), cell(part.total));
    const named = sum.types.filter((part) => part.type);
    const rows = named.length > 1 || (named.length === 1 && named[0].count < sum.count)
      ? sum.types.map((part) => row(part.type ? typeName(part.type) : 'Other', part)) : [];
    rows.push(row('All trades', sum, true));
    const head = ['', 'Trades', 'Gained', 'Bought', 'Sold', 'Total'].map((text, i) => el('th', { scope: 'col', class: i === 1 || i === 2 ? 'count' : undefined, text }));
    const trades = this.#feed.trades;
    this.#table.replaceChildren(el('table', {},
      // The days are under the first figure and at the two ends of the chart: here they are for a screen reader. It is
      // given the table's name in one piece: a piece kept for it alone is read with a space before it, and that stood
      // before the comma.
      el('caption', {}, el('span', { 'aria-hidden': 'true', text: 'Normalized profit' }), el('span', { class: 'sr', text: `Normalized profit, ${longDate(trades[0].entered)} to ${longDate(trades[trades.length - 1].exited)}` })),
      el('thead', {}, el('tr', {}, ...head)), el('tbody', {}, ...rows)));
  }

  // Every trade, newest first, and a way to take the list away as a file.
  #fillEvery() {
    const feed = this.#feed;
    const has = (key) => feed.trades.some((trade) => trade[key] !== undefined);
    const columns = [
      ['Entered', (trade) => trade.entered, 'text'],
      ['Closed', (trade) => trade.exited, 'text'],
      has('contract') ? ['Contract', (trade) => trade.contract || '', 'text'] : null,
      ['Side', (trade) => (trade.side === 'buy' ? 'Bought' : 'Sold'), 'text'],
      has('underlyingEntry') ? [`${feed.symbol} at entry`, (trade) => trade.underlyingEntry] : null,
      has('entry') ? ['Entry price', (trade) => trade.entry] : null,
      has('modelEntry') ? ['Model at entry', (trade) => trade.modelEntry] : null,
      has('underlyingExit') ? [`${feed.symbol} at close`, (trade) => trade.underlyingExit] : null,
      has('exit') ? ['Closing price', (trade) => trade.exit] : null,
      has('modelExit') ? ['Model at close', (trade) => trade.modelExit] : null,
    ].filter(Boolean);
    // A note every trade carries is said once, over the list. Any other note has a line under its own trade.
    const notes = tradeNotes(feed.trades);
    const said = notes.shared !== null;
    const rows = feed.trades.map((trade, i) => {
      const gain = this.#returns[i];
      const row = el('tr', {},
        ...columns.map(([, value, kind]) => {
          const got = value(trade);
          return el('td', { class: kind, text: typeof got === 'number' ? priceText(got) : got ?? '–' });
        }),
        el('td', { class: tone(gain), text: gainText(gain) }));
      return trade.note && !said ? [row, el('tr', { class: 'note' }, el('td', { colspan: String(columns.length + 1) }, el('span', { text: trade.note })))] : [row];
    }).reverse().flat();
    const head = [...columns.map(([label, , kind]) => el('th', { scope: 'col', class: kind === 'text' ? 'text' : undefined, text: label })), el('th', { scope: 'col', text: 'Return' })];
    const save = el('button', { type: 'button', text: 'Download as CSV' });
    save.addEventListener('click', () => {
      // The file has a Note column when a trade has a note, and each trade's own note in it, said once or not.
      const noted = notes.count > 0;
      const lines = [[...columns.map(([label]) => label), 'Return', ...(noted ? ['Note'] : [])].map(csvCell).join(',')];
      feed.trades.forEach((trade, i) => lines.push([...columns.map(([, value]) => csvCell(value(trade))), this.#returns[i].toFixed(4), ...(noted ? [csvCell(trade.note)] : [])].join(',')));
      const link = el('a', { href: URL.createObjectURL(new Blob([`${lines.join('\n')}\n`], { type: 'text/csv' })), download: `${feed.symbol} trades.csv` });
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    });
    this.#every.replaceChildren(...[this.#every.firstElementChild,
      said ? el('p', { class: 'shared', text: `Every trade: ${notes.shared}` }) : null,
      el('div', { class: notes.count && !said ? 'every noted' : 'every' }, el('table', {}, el('thead', {}, el('tr', {}, ...head)), el('tbody', {}, ...rows))),
      el('div', { class: 'tools' }, save)].filter(Boolean));
  }

  // The chart in words, for a screen reader.
  #describe() {
    const feed = this.#feed;
    const sum = tradesSummary(feed.trades);
    const worst = Math.min(...this.#running);
    const best = Math.max(...this.#running);
    return `${kindName('trades')} for ${feed.symbol}: ${plural(sum.count, 'trade')} from ${longDate(feed.trades[0].entered)} to ${longDate(feed.trades[feed.trades.length - 1].exited)}. `
      + `${Math.round((sum.won / sum.count) * 100)}% gained. The running total ended at ${sumText(sum.total)}, after a high of ${sumText(best)} and a low of ${sumText(worst)}.`;
  }

  // Show one trade or one month (by its index), or go back to the summary (null).
  #show(index) {
    if (!this.#feed || !this.#scale) return;
    const { by, x, y, top, floor, zero, body } = this.#scale;
    this.#cursor.replaceChildren();
    this.#picked = index;
    if (index === null) {
      this.#read.style.minHeight = '';
      this.#read.replaceChildren(...this.#summary());
      return;
    }
    // Hold the line's height so the chart does not shift under the pointer when a longer reading wraps.
    if (!this.#read.style.minHeight) this.#read.style.minHeight = `${this.#read.offsetHeight}px`;
    if (by === 'month') {
      const sum = this.#months[index];
      const at = px(x(index));
      this.#cursor.append(svg('line', { class: 'guide', x1: at, x2: at, y1: top, y2: floor }));
      if (sum.count) {
        const from = Math.min(zero, y(sum.total));
        this.#cursor.append(svg('rect', { class: 'pick', x: px(at - body / 2), y: px(from), width: px(body), height: px(Math.max(1, Math.abs(y(sum.total) - zero))), rx: 1.5 }));
      }
      this.#read.replaceChildren(`${monthText(sum.month, true)}: ${sum.count ? `${plural(sum.count, 'trade')} closed · ` : 'no trades closed'}`,
        sum.count ? signed(sum.total, sumText(sum.total)) : '');
      return;
    }
    const trade = this.#feed.trades[index];
    const gain = this.#returns[index];
    const at = px(x(day(trade.exited)));
    this.#cursor.append(svg('line', { class: 'guide', x1: at, x2: at, y1: top, y2: floor }),
      svg('circle', { class: 'dot', cx: at, cy: px(y(this.#running[index])), r: 3.5 }));
    const what = trade.contract || this.#feed.symbol;
    const prices = trade.entry !== undefined
      ? ` at ${priceText(trade.entry)} on ${shortDate(trade.entered)}, closed at ${priceText(trade.exit)}` : `, held from ${shortDate(trade.entered)}`;
    // The trade's note ends its reading. The card has no room for it: there the reading stays as short as it was.
    const note = trade.note && !this.hasAttribute('compact') ? trade.note : '';
    this.#read.replaceChildren(...[`${shortDate(trade.exited)}: ${trade.side === 'buy' ? 'bought' : 'sold'} ${what}${prices} · `,
      signed(gain, gainText(gain)), el('span', { class: 'why', text: ' · total ' }),
      signed(this.#running[index], sumText(this.#running[index])),
      note ? el('span', { class: 'why', text: ` · ${note}` }) : null].filter(Boolean));
    // A reading with a note can take a line more. The room it took is kept while the chart is pointed at, so the
    // chart does not move up and down under the pointer between a trade with a note and one without.
    if (note) this.#read.style.minHeight = `${Math.max(parseFloat(this.#read.style.minHeight) || 0, this.#read.offsetHeight)}px`;
  }

  #point(event) {
    if (!this.#scale) return;
    const box = this.#chart.getBoundingClientRect();
    const { by, width, left, slot, x, y } = this.#scale;
    const height = this.#chart.firstElementChild.viewBox.baseVal.height;
    const at = ((event.clientX - box.left) / box.width) * width;
    const down = ((event.clientY - box.top) / box.height) * height;
    if (by === 'month') return this.#show(Math.min(this.#months.length - 1, Math.max(0, Math.floor((at - left) / slot))));
    // The trade that closed nearest the pointer. Trades that closed the same day are told apart by height.
    const trades = this.#feed.trades;
    let best = 0;
    let gap = Infinity;
    trades.forEach((trade, i) => {
      const away = Math.abs(x(day(trade.exited)) - at) * 4 + Math.abs(y(this.#running[i]) - down) * 0.05;
      if (away < gap) { gap = away; best = i; }
    });
    this.#show(best);
  }

  #key(event) {
    if (!this.#feed) return;
    if (event.key === 'Escape') return this.#show(null);
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const last = (this.#by === 'month' ? this.#months.length : this.#feed.trades.length) - 1;
    this.#show(this.#picked === null ? last : Math.min(last, Math.max(0, this.#picked + step)));
  }
}

if (!customElements.get('signal-trades')) customElements.define('signal-trades', SignalTrades);
