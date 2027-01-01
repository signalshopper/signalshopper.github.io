// <signal-contracts provider="acme" symbol="SPY" type="call" strike="595" expiry="2026-12-11"></signal-contracts>
// Draws one contract from a provider's contracts feed: the market's price and the model's price over time,
// with the room between them shaded green where the model is above the market and red where it is below. The red also
// carries fine lines that fall to the right, so that the two can be told apart without their colours.
//   type, strike, expiry   the contract to open on. Without them the view opens on the contract whose newest
//                          gap is the largest. A contract the feed does not hold is said so, with the picker
//                          still there.
//   page-says              what the page's own head names for this view, set by the page before it points the view at a provider
//                          (src/app.js): "provider", "symbol", or both. The view's line then keeps those words out of sight,
//                          in their place, for a screen reader, and says the rest. Without it the view says all of it in sight.
// Where the feed holds more than one contract, three pickers (calls or puts, the expiry, the strike) choose
// among them. Choosing one fires "ss-pick", so a page can show the same contract on its heat map.
// Top to bottom the card is: its heading, the pickers, one line of numbers, the chart. The line reads the newest
// point: the day, each price beside its line's key, and the gap. Pointing, tapping or the arrow keys read one
// point in the same line. Under the chart are the shading's key and "More about this contract", closed: how often
// the model has been above the market, the widest gap, and the gap against the first point. The one sentence that
// reads the numbers (readContracts) is kept for a screen reader, out of sight, as on the Symbols page: everything
// it says is in the line and under "More". The model line ("Priced by") is not this card's to place: the one call
// of drawModelLine puts it where src/model-line.js puts every card's.
// A feed that says its newest point is on the heat map ("newest": "grid") is a file of past days, the same at
// every run of one day: the view reads the provider's grid feed for the symbol as well and puts each
// contract's cell at the end of its history (contractsWithGrid). The grid is the one the heat map on the
// same page has just read, so it is asked for once. A provider with no grid feed, or one that cannot be read,
// leaves the history at its last day, and the line over the view says so.
// A feed that says whose price the model's is ("modelName") has its line named so in the line of numbers, and one that
// says how the price was worked out ("method") has that written under it: a provider whose heat map is of one
// model and whose history is of another is read rightly that way.

import {
  loadContracts, loadGrid, contractsNewestOnGrid, contractsWithGrid, findContract, contractPoints, contractSummary, contractDefault, contractIntraday, contractModelName,
  CONTRACT_TYPES, refreshDelay, shortDate, formatAsOf, formatGap, formatPercent,
} from './feed.js';
import { drawModelLine } from './model-line.js';
import { resolveSource, pushed, RENEW_RETRY_MS } from './source.js';
import { BASE_CSS, el, errorBlock, refreshIssue, say, marked } from './styles.js';
import { kindName, kindWhat } from './kinds.js';
import { readContracts, contractPrice as price, contractName, contractWhen } from './readings.js';
import { plainText } from './emphasis.js';
import { svg, px, ticks, stamper } from './chart.js';

const CSS = `
${BASE_CSS}
/* The one mark of what a new feed can change, where it stands among words that never do: a quiet tinted box behind the
   value, the same on every card. It is no underline, takes no press and no focus, and tells a screen reader nothing new.
   The value is one box: where the line has no room for it, the whole of it goes to the next line, and it is never cut in two. */
.sub .v { color: var(--_text); background: var(--_soft); border-radius: 3px; padding: 0 3px; white-space: nowrap; }
.picks { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 14px; margin: 2px 0 10px; font-size: 13px; }
.picks label { display: inline-flex; align-items: center; gap: 6px; color: var(--_muted); }
.picks select {
  font: inherit; font-size: 13px; color: var(--_text); background: var(--_bg);
  border: 1px solid var(--_line); border-radius: 8px; padding: 3px 6px; max-width: 100%;
}
/* The line of numbers: the first thing read after the pickers, so a size up from the card's other words. */
.read { font-size: 15px; min-height: 22px; margin: 0 0 8px; font-variant-numeric: tabular-nums; }
.read b { font-weight: 600; }
.read .name { font-weight: 600; }
.read .part { display: inline-block; margin-right: 18px; }
.read .part:last-child { margin-right: 0; }
.read .pair { white-space: nowrap; }
.read .when { color: var(--_muted); }
.why { color: var(--_muted); }
.buy { color: var(--_buy); }
.sell { color: var(--_sell); }
.chart { border-radius: 6px; cursor: crosshair; touch-action: pan-y; }
.chart:focus-visible { outline: 2px solid var(--_focus); outline-offset: 2px; }
svg { display: block; width: 100%; height: auto; overflow: visible; font-variant-numeric: tabular-nums; }
.axis text { fill: var(--_muted); font-size: 11px; }
.axis line { stroke: var(--_line); }
.above { fill: rgba(var(--_buy-rgb), 0.22); }
.below { fill: rgba(var(--_sell-rgb), 0.22); }
/* The sign of "below" that needs no colour. They fall to the right: the heat map's lines for a gap of zero rise. */
.falling { fill: url(#falling) none; }
.falling-line { fill: rgba(var(--_sell-rgb), 0.85); }
.market { fill: none; stroke: var(--_muted); stroke-width: 1.5; stroke-linejoin: round; stroke-linecap: round; }
.model { fill: none; stroke: var(--_focus); stroke-width: 2; stroke-linejoin: round; stroke-linecap: round; }
.dot.market { fill: var(--_muted); stroke: none; }
.dot.model { fill: var(--_focus); stroke: none; }
.guide { stroke: var(--_text); stroke-width: 1; opacity: 0.5; }
.key { display: inline-block; width: 16px; height: 0; border-top: 2px solid var(--_muted); vertical-align: middle; margin-right: 6px; }
.key.model { border-top-color: var(--_focus); }
.swatch { display: inline-block; width: 10px; height: 10px; border-radius: 2px; vertical-align: -1px; margin-right: 6px; background: rgba(var(--_buy-rgb), 0.4); }
.swatch.below { background: repeating-linear-gradient(45deg, rgb(var(--_sell-rgb)) 0 1px, rgba(var(--_sell-rgb), 0.4) 1px 4px); }
.foot { margin-top: 8px; }
.more { margin: 8px 0 0; font-size: 13px; color: var(--_muted); }
.more summary { cursor: pointer; color: var(--_text); width: fit-content; }
.more summary:focus-visible { outline: 2px solid var(--_focus); outline-offset: 2px; border-radius: 4px; }
.more p { margin: 6px 0 0; }
.method { color: var(--_muted); font-size: 12px; margin: 8px 0 0; }
@media (max-width: 640px) {
  :host { padding: 12px 12px; }
}
`;

const TYPE_NAMES = { call: 'Calls', put: 'Puts' };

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
const axisPrice = (v) => `$${v.toLocaleString('en-US', { minimumFractionDigits: v < 10 && !Number.isInteger(v) ? 2 : 0, maximumFractionDigits: 2 })}`;
const tone = (n) => (n > 0 ? 'buy' : n < 0 ? 'sell' : '');
const nearest = (list, value) => list.reduce((best, one) => (Math.abs(one - value) < Math.abs(best - value) ? one : best), list[0]);
const isDay = (text) => /^\d{4}-\d{2}-\d{2}$/.test(text);

// One picker with its label, made once: a picker that stays in its place keeps the keyboard. Its list is written
// again only when it is another list, so one that is open stays open.
function picker(label) {
  const box = el('select', { 'aria-label': label });
  let list = '';
  let chosen;
  box.addEventListener('change', () => chosen(box.value));
  return {
    whole: el('label', {}, label, box),
    fill(options, value, then) {
      const next = JSON.stringify(options);
      if (next !== list) box.replaceChildren(...options.map(([key, text]) => Object.assign(document.createElement('option'), { value: String(key), textContent: text })));
      list = next;
      box.value = String(value ?? '');
      chosen = then;
    },
  };
}

export class SignalContracts extends HTMLElement {
  static observedAttributes = ['provider', 'providers', 'src', 'symbol', 'type', 'strike', 'expiry'];

  #root = this.attachShadow({ mode: 'open' });
  #note = el('span', { class: 'sub' });
  #picks = el('div', { class: 'picks' });
  #pickers = { type: picker('Type'), expiry: picker('Expiry'), strike: picker('Strike') };
  #says = el('p', { class: 'says' });
  #read = el('div', { class: 'read', 'aria-live': 'polite' });
  #chart = el('div', { class: 'chart', tabindex: '0' });
  #foot = el('div', { class: 'foot' });
  #more = el('details', { class: 'more' });
  #method = el('p', { class: 'method' });
  #body = el('div');
  #mismatch = el('div', { class: 'symbol-mismatch', role: 'status' });
  #feed = null;
  #providerName = '';
  #pending = null; // a symbol-bearing pick waiting for this feed
  #linked = false;
  #lastSymbol = ''; // retained across a full reload, even while the chart is empty
  #contract = null; // the contract on show, or null when the one asked for is not in the feed
  #points = [];
  #intraday = false;
  #scale = null;
  #cursor = null;
  #picked = null; // the index of the point being read
  #width = 0;
  #loadedKey = '';
  #request = 0;
  #queued = false;
  #timer = 0;
  #due = null; // the clock last asked for, [key, delay]: kept while the view is off the page, and set again when it is put back
  #outside = (event) => {
    if (event.pointerType === 'touch' && !event.composedPath().includes(this.#chart)) this.#show(null);
  };
  #sizes = new ResizeObserver(() => {
    const width = Math.round(this.#chart.clientWidth);
    if (this.#contract && width && width !== this.#width) this.#draw();
  });

  constructor() {
    super();
    this.#root.append(
      el('style', { text: CSS }),
      el('div', { class: 'head' }, el('h2', { class: 'title', text: kindName('contracts') }), el('span', { class: 'what', text: kindWhat('contracts') }), this.#note),
      this.#mismatch,
      this.#body,
    );
    // The sentence is read aloud and not shown: its numbers are in the line over the chart and under "More".
    this.#says.classList.add('sr');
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
    // Put back on the page with its feed in, this view keeps what it holds and does not load again. So the clock it
    // had when it was taken off, or was owed by a feed that came while it was off, is set again here: an open view
    // does not stop reading. A view whose address changed meanwhile loads afresh, and that load sets its own.
    if (this.#due) this.#again(...this.#due);
  }

  disconnectedCallback() {
    this.#sizes.disconnect();
    document.removeEventListener('pointerdown', this.#outside);
    clearTimeout(this.#timer);
  }

  attributeChangedCallback(name, before, after) {
    if (before !== after && ['provider', 'providers', 'src', 'symbol'].includes(name)) this.#pending = null;
    if (this.isConnected) this.#schedule();
  }

  /** Load again from the same feed. */
  refresh() {
    this.#loadedKey = '';
    this.#schedule();
  }

  /**
   * Load again and keep what is on screen until the new feed is in. Called when the provider shows a new
   * run (src/runs.js). A view with nothing on screen loads as it would at the start.
   */
  renew() {
    if (this.#feed && this.#loadedKey) this.#load(this.#loadedKey, RENEW_RETRY_MS);
    else this.refresh();
  }

  /**
   * Show one contract, for example { type: "call", strike: 595, expiry: "2026-12-11" }. A contract the feed
   * does not hold is said so. With nothing given, the view goes back to the contract with the largest gap.
   */
  show(target) {
    this.#pending = null;
    if (target?.symbol !== undefined) {
      if (target.symbol !== this.getAttribute('symbol')) return this.clearLinkedSelection();
      if (!this.#feed || this.#queued) {
        this.#pending = target;
        return;
      }
      if (target.symbol !== this.#feed.symbol) return this.clearLinkedSelection();
    }
    this.#read.setAttribute('aria-live', 'polite');
    this.#linked = target?.symbol !== undefined;
    for (const name of ['type', 'strike', 'expiry']) {
      const value = target?.[name];
      if (value === undefined || value === null) this.removeAttribute(name);
      else this.setAttribute(name, String(value));
    }
  }

  clearLinkedSelection() {
    this.#pending = null;
    if (!this.#linked) return;
    this.show(null);
    // The default history is not the answer to a pick on the other symbol's map.
    this.#read.removeAttribute('aria-live');
  }

  // A feed that gives "refreshSeconds" is read again after that long. The chart on screen stays up
  // while the new one loads, and stays if that fails; nothing is fetched while the page is hidden,
  // and nothing by the clock while the provider's new runs are pushed to the page (src/runs.js). A view that is
  // off the page sets no clock: a feed that was on the way when it was taken off asks for no more. The clock it
  // would have set is kept (#due), for the view may be put back.
  #again(key, delay) {
    clearTimeout(this.#timer);
    if (delay && this.isConnected) this.#timer = setTimeout(() => (document.hidden || pushed(this) ? this.#again(key, delay) : this.#load(key, delay)), delay);
    this.#due = delay ? [key, delay] : null;
  }

  #schedule() {
    if (this.#queued) return;
    this.#queued = true;
    queueMicrotask(() => {
      this.#queued = false;
      this.#update();
    });
  }

  // Changing only the contract redraws from the feed already loaded; anything else fetches again.
  #update() {
    const key = ['provider', 'providers', 'src', 'symbol'].map((name) => this.getAttribute(name) ?? '').join('|');
    if (key === this.#loadedKey && this.#feed) {
      if (this.#pending) this.show(this.#pending);
      this.#render();
    } else this.#load(key);
  }

  async #load(key, quiet = 0) {
    const request = ++this.#request;
    clearTimeout(this.#timer);
    this.#due = null; // a load is on the way, and sets the clock when it ends
    const symbol = this.getAttribute('symbol') || '';
    if (!quiet) {
      refreshIssue(this.#body);
      this.#mismatch.textContent = '';
      this.#feed = null;
      this.#contract = null;
      this.#note.textContent = symbol;
      this.#body.replaceChildren(el('div', { class: 'state', text: 'Loading…' }));
    }
    try {
      if (!symbol) throw new Error('No symbol chosen. Set a "symbol" on this element.');
      const source = await resolveSource(this, 'contracts', ['grid']);
      const sent = await loadContracts(source.template, symbol, source.base, source.live);
      if (request !== this.#request) return;
      // The newest point of a feed of past days is on the heat map's feed. Without it the history stands as sent.
      const grid = sent.symbol === symbol && contractsNewestOnGrid(sent) && source.also?.grid
        ? await loadGrid(source.also.grid, symbol, source.base, source.live).catch(() => null)
        : null;
      if (request !== this.#request) return;
      const feed = contractsWithGrid(sent, grid);
      this.#read.setAttribute('aria-live', 'polite');
      if (this.#lastSymbol && this.#lastSymbol !== feed.symbol) {
        // Never carry a local strike from one returned symbol into another.
        this.#linked = false;
        for (const name of ['type', 'strike', 'expiry']) this.removeAttribute(name);
      }
      this.#lastSymbol = feed.symbol;
      this.#feed = feed;
      if (feed.symbol !== symbol) this.clearLinkedSelection();
      else if (this.#pending) this.show(this.#pending);
      // This must remain visible even where the page hides the card heading.
      const message = feed.symbol === symbol ? ''
        : `You selected ${symbol}. Contract history returned ${feed.symbol}. Selections stay here. Symbols must match exactly, including case.`;
      if (this.#mismatch.textContent !== message) this.#mismatch.textContent = message;
      drawModelLine(this.#note, feed);
      this.#providerName = source.name;
      this.#loadedKey = key;
      sourceLine(this.#note, this, [
        { is: feed.symbol === this.getAttribute('symbol') && 'symbol', text: feed.symbol }, { is: 'provider', text: source.name }, { lead: 'as of ', value: feed.asOf ? formatAsOf(feed.asOf) : '' },
        { text: contractsNewestOnGrid(feed) ? 'to the last day that is over' : '' },
      ]);
      this.#render();
      refreshIssue(this.#body);
      this.dispatchEvent(new CustomEvent('ss-loaded', { detail: { kind: 'contracts', feeds: [feed] } }));
      this.#again(key, refreshDelay([feed]));
    } catch (error) {
      if (request !== this.#request) return;
      // A feed that is no longer there for this reader is taken down. Any other failure leaves the view as it is.
      if (quiet && error.gone && this.#feed) return this.#load(key);
      if (quiet) {
        refreshIssue(this.#body, [error]);
        return this.#again(key, quiet);
      }
      this.#loadedKey = '';
      this.#body.replaceChildren(errorBlock(error));
      this.#again(key, error.retry); // only a feed held in the database alone says when to look again
    }
  }

  // The contract asked for by the attributes, or null when they ask for none.
  #wanted() {
    const want = { type: this.getAttribute('type'), strike: this.getAttribute('strike'), expiry: this.getAttribute('expiry') };
    return want.type || want.strike || want.expiry ? want : null;
  }

  #name(contract) {
    return contractName(this.#feed, contract);
  }

  #render() {
    const feed = this.#feed;
    const want = this.#wanted();
    this.#contract = want ? findContract(feed, want) : contractDefault(feed);
    this.#fillPicks(this.#contract || want);
    if (!this.#contract) {
      this.#points = [];
      this.#scale = null;
      this.#put([this.#picks, el('div', { class: 'state', text: `This feed has no history for the ${this.#name(want)}.${feed.contracts.length > 1 ? ' Pick another contract above.' : ''}` })]);
      return;
    }
    this.#points = contractPoints(feed, this.#contract);
    this.#intraday = contractIntraday(this.#points);
    this.#method.hidden = !feed.method;
    this.#method.replaceChildren(...(feed.method ? marked(`How the model's price is worked out: ${feed.method}`) : []));
    // The sentence is for a screen reader, where it always was. In sight are the pickers, the line of numbers
    // and the chart; the rest is under "More about this contract".
    say(this.#says, readContracts(feed, this.#contract));
    const parts = [this.#says, this.#picks, this.#read, this.#chart, this.#foot, this.#more, this.#method];
    this.#put(parts);
    this.#fillMore();
    this.#draw();
  }

  // The card's parts, in their order. One that is there already is not taken out and put back: the picker or the chart
  // that a reader is on would lose the keyboard.
  #put(parts) {
    for (const old of [...this.#body.children]) if (!parts.includes(old)) old.remove();
    parts.forEach((part, i) => {
      const at = this.#body.children[i];
      if (!at) this.#body.append(part);
      else if (at !== part) at.before(part);
    });
  }

  // The pickers: calls or puts, then the expiries that kind has, then the strikes that expiry has. One stands empty
  // where the feed has not got what was asked for. Set on the nearest, it would not answer a reader who chose just that.
  #fillPicks(shown) {
    const contracts = this.#feed.contracts;
    this.#picks.hidden = contracts.length < 2;
    if (contracts.length < 2) return this.#picks.replaceChildren();
    const types = CONTRACT_TYPES.filter((type) => contracts.some((one) => one.type === type));
    const type = types.includes(shown?.type) ? shown.type : types[0];
    const expiries = [...new Set(contracts.filter((one) => one.type === type).map((one) => one.expiry))].sort();
    const expiry = expiries.includes(shown?.expiry) ? shown.expiry : expiries[0];
    const strikes = contracts.filter((one) => one.type === type && one.expiry === expiry).map((one) => one.strike).sort((a, b) => a - b);

    // A choice keeps what it can of the rest that was asked for: the same expiry if the new kind has it, the nearest strike.
    const go = (chosen) => {
      const next = { ...shown, type, ...chosen };
      const ofType = contracts.filter((one) => one.type === next.type);
      const days = [...new Set(ofType.map((one) => one.expiry))].sort();
      const day = days.includes(next.expiry) ? next.expiry : days[0];
      const levels = ofType.filter((one) => one.expiry === day).map((one) => one.strike);
      const target = { type: next.type, strike: nearest(levels, Number(next.strike)), expiry: day };
      this.show(target);
      this.dispatchEvent(new CustomEvent('ss-pick', {
        bubbles: true,
        composed: true,
        detail: { symbol: this.#feed.symbol, ...target, target: { symbol: this.#feed.symbol, panel: target.type, row: target.strike, column: target.expiry } },
      }));
    };
    const { type: kind, expiry: day, strike: level } = this.#pickers;
    const has = (list, one) => (list.includes(one) ? one : null);
    kind.fill(types.map((one) => [one, TYPE_NAMES[one]]), has(types, shown?.type), (value) => go({ type: value }));
    day.fill(expiries.map((one) => [one, shortDate(one)]), has(expiries, shown?.expiry), (value) => go({ expiry: value }));
    level.fill(strikes.map((one) => [one, String(one)]), has(strikes, Number(shown?.strike)), (value) => go({ strike: Number(value) }));
    if (!this.#picks.children.length) this.#picks.append(kind.whole, day.whole, level.whole);
  }

  #when(point, long = false) {
    return contractWhen(point, this.#intraday, long);
  }

  #gapWords(point) {
    const each = this.#feed.contractSize ? ' a contract' : '';
    if (point.money === null) return [el('span', { class: 'why', text: point.market === null ? 'no market price' : 'no model price' })];
    const side = point.money > 0 ? 'above' : point.money < 0 ? 'below' : 'level with';
    const size = point.gap === null ? '' : `${formatPercent(Math.abs(point.gap)).replace(/^[+-]/, '')} `;
    return [el('b', { class: tone(point.money), text: `model ${size}${side} the market` }), el('span', { class: 'why', text: ` (${formatGap(point.money)}${each})` })];
  }

  // One point in the line of numbers: the day, each price beside its line's key, then the gap. The marks
  // between the parts are for a screen reader, which hears "Dec 2: Market $1.77, Model $0.96, model 46% below…".
  #pointWords(point) {
    const heard = (text) => el('span', { class: 'sr', text });
    return [
      el('span', { class: 'part when' }, this.#when(point), heard(': ')),
      el('span', { class: 'part pair' }, el('span', { class: 'key' }), 'Market ', el('b', { text: price(point.market) }), heard(', ')),
      el('span', { class: 'part pair' }, el('span', { class: 'key model' }), `${contractModelName(this.#feed)} `, el('b', { text: price(point.model) }), heard(', ')),
      el('span', { class: 'part' }, ...this.#gapWords(point)),
    ];
  }

  // What the line above the chart says when nothing is pointed at: the contract's name, then the newest point.
  // The name is in sight where the pickers are hidden, as a feed of one contract has them. Where the pickers
  // show, they say it to the eye, and the name is kept for a screen reader: the line is a live region, so after
  // a pick, which can move the other two pickers, the reader hears which contract the numbers are for.
  #summary() {
    const sum = contractSummary(this.#points);
    const newest = sum.latest || this.#points[this.#points.length - 1];
    const name = el('span', { class: this.#picks.hidden ? 'part name' : 'name sr' }, this.#name(this.#contract), el('span', { class: 'sr', text: ', ' }));
    return [name, ...this.#pointWords(newest)];
  }

  // How often the model has been above the market, and the widest gap. Said under "More about this contract",
  // and to a screen reader in the chart's own words.
  #counts() {
    const sum = contractSummary(this.#points);
    if (sum.both < 2) return '';
    const each = this.#feed.contractSize ? ' a contract' : '';
    return `Model above the market at ${sum.above} of ${sum.both} points, below at ${sum.below}. Widest gap ${formatGap(sum.widest.money)}${each}, ${this.#when(sum.widest)}.`;
  }

  // Under "More about this contract": the counts, then what the sentence says after its newest point, which is
  // the gap against the first point. A contract with no point that has both prices gets the sentence whole.
  #fillMore() {
    const whole = plainText(readContracts(this.#feed, this.#contract));
    const cut = whole.lastIndexOf('; ');
    const sum = contractSummary(this.#points);
    // The sentence's "it is the only point with both prices" speaks of the day named in its first half, which
    // is not beside it here: the day is named in its place.
    const rest = cut < 0 ? whole
      : sum.both === 1 ? `${this.#when(sum.latest)} is the only point with both prices.`
        : whole.slice(cut + 2).replace(/^./, (letter) => letter.toUpperCase());
    this.#more.replaceChildren(
      el('summary', { text: 'More about this contract' }),
      ...[this.#counts(), rest].filter(Boolean).map((text) => el('p', { text })),
    );
  }

  #draw() {
    const points = this.#points;
    const width = Math.max(220, Math.round(this.#chart.clientWidth) || 640);
    this.#width = Math.round(this.#chart.clientWidth);
    const values = points.flatMap((point) => [point.market, point.model]).filter((value) => value !== null);
    let low = Math.min(...values);
    let high = Math.max(...values);
    const room = (high - low || Math.max(high, 1) * 0.1) * 0.08;
    low = Math.max(0, low - room);
    high += room;
    const left = Math.max(40, axisPrice(high).length * 6.6 + 12);
    const right = 12;
    const top = 8;
    const bottom = 20;
    const height = (width < 480 ? 170 : 220) + top + bottom;
    const floor = height - bottom;
    const slot = (width - left - right) / Math.max(1, points.length - 1);
    const x = (index) => (points.length === 1 ? (left + width - right) / 2 : left + slot * index);
    const y = (value) => top + ((high - value) / (high - low)) * (floor - top);

    const chart = svg('svg', { viewBox: `0 0 ${width} ${height}`, role: 'img', 'aria-label': this.#describe() });
    const axis = svg('g', { class: 'axis' });
    for (const tick of ticks(low, high, 4)) {
      axis.append(svg('line', { x1: left, x2: width - right, y1: px(y(tick)), y2: px(y(tick)) }));
      axis.append(svg('text', { x: left - 6, y: px(y(tick)) + 4, 'text-anchor': 'end' }, axisPrice(tick)));
    }
    // Along the bottom: the first and the last point, then about six more spread evenly between them. A label
    // that would run into one already written is left out.
    const stamp = stamper(axis, height - 5);
    const label = (point) => {
      if (isDay(point.time)) return shortDate(point.time);
      const options = this.#intraday ? { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' } : { month: 'short', day: 'numeric' };
      return new Date(point.at).toLocaleString('en-US', options);
    };
    stamp(x(0), label(points[0]), 'start');
    if (points.length > 1) stamp(x(points.length - 1), label(points[points.length - 1]), 'end');
    const every = Math.max(1, Math.ceil(points.length / 7));
    points.forEach((point, i) => {
      if (!i || i === points.length - 1 || i % every) return;
      if (stamp(x(i), label(point))) axis.append(svg('line', { x1: px(x(i)), x2: px(x(i)), y1: floor, y2: floor + 4 }));
    });

    // The room between the two prices, one shape for each stretch with the same line on top. A stretch ends where the
    // lines cross, inside a step or at a point, and where a price is not given. One for each step would show: a browser
    // leaves a hairline where two shapes meet.
    const marks = svg('g');
    const stretches = [];
    const shade = (gap, from, to) => { // from and to: how far along the points, the market's price, the model's
      const kind = gap >= 0 ? 'above' : 'below';
      const last = stretches.at(-1);
      if (last?.kind === kind && last.places.at(-1)[0] === from[0]) last.places.push(to);
      else stretches.push({ kind, places: [from, to] });
    };
    for (let i = 0; i < points.length - 1; i += 1) {
      const a = points[i];
      const b = points[i + 1];
      if (a.money === null || b.money === null) continue;
      const [from, to] = [a.model - a.market, b.model - b.market];
      const [start, end] = [[i, a.market, a.model], [i + 1, b.market, b.model]];
      if (from * to >= 0) {
        shade(from + to, start, end);
      } else {
        const part = from / (from - to); // how much of the step lies before the crossing
        const level = a.market + (b.market - a.market) * part;
        shade(from, start, [i + part, level, level]);
        shade(to, [i + part, level, level], end);
      }
    }
    // Along the market's prices, and back along the model's.
    const outline = ({ places }) => `M${[...places.map(([at, market]) => [at, market]), ...places.map(([at, , model]) => [at, model]).reverse()]
      .map(([at, value]) => `${px(x(at))} ${px(y(value))}`).join(' L')} Z`;
    for (const stretch of stretches) marks.append(svg('path', { class: stretch.kind, d: outline(stretch) }));
    const below = stretches.filter(({ kind }) => kind === 'below');
    if (below.length) {
      const tile = svg('pattern', { id: 'falling', width: 5, height: 5, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(-45)' });
      tile.append(svg('rect', { class: 'falling-line', width: 1, height: 5 }));
      marks.append(tile, svg('path', { class: 'falling', d: below.map(outline).join(' ') }));
    }
    const dots = points.length <= 60;
    for (const kind of ['market', 'model']) {
      let d = '';
      let pen = false;
      points.forEach((point, i) => {
        const value = point[kind];
        if (value === null) { pen = false; return; }
        d += `${pen ? 'L' : 'M'}${px(x(i))} ${px(y(value))} `;
        pen = true;
        if (dots) marks.append(svg('circle', { class: `dot ${kind}`, cx: px(x(i)), cy: px(y(value)), r: kind === 'model' ? 2.4 : 2 }));
      });
      if (d) marks.append(svg('path', { class: kind, d: d.trim() }));
    }

    this.#cursor = svg('g');
    chart.append(axis, marks, this.#cursor);
    this.#scale = { width, left, right, top, floor, slot, x, y };
    this.#chart.replaceChildren(chart);
    this.#chart.setAttribute('aria-label', `${this.#name(this.#contract)}: the market's price and the model's price over time. Use the left and right arrow keys to move between points.`);
    this.#picked = null;
    this.#read.style.minHeight = '';
    this.#read.replaceChildren(...this.#summary());
    const source = [this.#providerName, this.#feed.asOf ? `as of ${formatAsOf(this.#feed.asOf)}` : ''].filter(Boolean).join(' · ');
    // The two lines' keys are in the line of numbers, beside their prices. Here is the shading's key.
    this.#foot.replaceChildren(
      el('span', {}, el('span', { class: 'swatch' }), 'Model above market'),
      el('span', {}, el('span', { class: 'swatch below' }), 'Model below market'),
      el('span', { class: 'grow' }),
      // replaceChildren writes a null as the word "null", so on the Symbols page nothing at all is given here.
      // Under a page's own head the card's first line, in sight above, says whose these are and as of when: they are
      // not in sight a second time here, and a screen reader is still read them in this place.
      ...(this.hasAttribute('data-symbol-panel') ? [] : [el('span', { class: this.hasAttribute('page-says') ? 'sr' : null, text: source })]),
    );
  }

  // The chart in words, for a screen reader.
  #describe() {
    const sum = contractSummary(this.#points);
    const points = this.#points;
    const each = this.#feed.contractSize ? ' a contract' : '';
    return `History of the ${this.#name(this.#contract)}: ${points.length} ${points.length === 1 ? 'point' : 'points'} from ${this.#when(points[0], true)} to ${this.#when(points[points.length - 1], true)}. `
      + (sum.latest ? `At the newest the market's price is ${price(sum.latest.market)} and the model's ${price(sum.latest.model)}, a gap of ${formatGap(sum.latest.money)}${each}. ` : '')
      + (sum.both > 1 ? `The model was above the market at ${sum.above} of ${sum.both} points, below at ${sum.below}. The widest gap is ${formatGap(sum.widest.money)}${each}, ${this.#when(sum.widest, true)}.` : '')
      + (this.#feed.modelName ? ` The model's price is named ${contractModelName(this.#feed)}.` : '');
  }

  // Read one point, or go back to the summary (null).
  #show(index) {
    if (!this.#contract || !this.#scale) return;
    const { x, y, top, floor } = this.#scale;
    this.#cursor.replaceChildren();
    this.#picked = index;
    if (index === null) {
      this.#read.style.minHeight = '';
      this.#read.replaceChildren(...this.#summary());
      return;
    }
    if (!this.#read.style.minHeight) this.#read.style.minHeight = `${this.#read.offsetHeight}px`;
    this.#read.setAttribute('aria-live', 'polite');
    const point = this.#points[index];
    this.#cursor.append(svg('line', { class: 'guide', x1: px(x(index)), x2: px(x(index)), y1: top, y2: floor }));
    for (const kind of ['market', 'model']) {
      if (point[kind] !== null) this.#cursor.append(svg('circle', { class: `dot ${kind}`, cx: px(x(index)), cy: px(y(point[kind])), r: 4 }));
    }
    const words = this.#pointWords(point);
    if (this.#feed.symbol !== this.getAttribute('symbol')) {
      words.unshift(el('span', { class: 'sr', text: this.#feed.symbol + ', ' }));
    }
    this.#read.replaceChildren(...words);
  }

  #point(event) {
    if (!this.#scale) return;
    const box = this.#chart.getBoundingClientRect();
    const { width, left, slot } = this.#scale;
    const at = ((event.clientX - box.left) / box.width) * width;
    const last = this.#points.length - 1;
    this.#show(last < 1 ? 0 : Math.min(last, Math.max(0, Math.round((at - left) / slot))));
  }

  #key(event) {
    if (!this.#contract || !this.#scale) return;
    if (event.key === 'Escape') return this.#show(null);
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const last = this.#points.length - 1;
    this.#show(this.#picked === null ? last : Math.min(last, Math.max(0, this.#picked + step)));
  }
}

if (!customElements.get('signal-contracts')) customElements.define('signal-contracts', SignalContracts);
