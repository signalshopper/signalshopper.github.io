// <signal-top10 provider="acme" side="both"></signal-top10>
// Shows the first ten entries of a provider's ranked feed.
//   side="both"   buys and sells next to each other, for scanning
//   side="buy"    one list with a Buys / Sells switch (the default)
//   side="sell"   the same, starting on sells
//   limit="5"     how many entries to show (10 unless set)
//   fixed         no Buys / Sells switch: the list stays on the side given
//   compact       a small version for a card: no frame, no title, no price columns
//   page-says     what the page's own head names for this view, set by the page before it points the view at a provider
//                 (src/app.js): "provider", "symbol", or both. The view's line then keeps those words out of sight,
//                 in their place, for a screen reader, and says the rest. Without it the view says all of it in sight.
//
// A feed can rename its lists ("Long gamma" in place of "Buys") and say what its values are,
// so the same element shows signals that are not a price gap.
// Every bar is drawn against the largest value on show, across both lists, so a bar's length means the
// same thing on either side (a percent stops at 100%). Entries that give their own time ("asOf") get an Age column: how long before
// the list's time each was calculated.
// A list's table is kept inside the list at any width. When its lines are too long for the room, the heading of the
// values wraps first, by as much as is wanted and at most down to the width of the bars, and after that each
// contract's note wraps under its contract.
// A note that every entry of a list carries, word for word, is said once, in a line of its own under the list's
// name, and left off the rows: one sentence on how tonight's fit went was the same words on twenty
// rows. A list where an entry has no note, or another one, keeps each note on its row.
// What the provider puts first is said once in sight: by the first line of each list. The card's sentence, which
// says it too, is out of sight and kept whole for a screen reader. It is on show only where no first line says it.

import { loadRanked, itemEdge, itemAge, rankedLargest, sharedNote, barShare, refreshDelay, shortDate, longDate, formatMoney, formatValue, formatAge, formatAsOf, valueHeading } from './feed.js';
import { drawModelLine } from './model-line.js';
import { resolveSource, pushed, RENEW_RETRY_MS } from './source.js';
import { BASE_CSS, el, errorBlock, refreshIssue, clearRefreshIssue, heldFocus, putFocusBack, say } from './styles.js';
import { topName, kindWhat } from './kinds.js';
import { readRanked } from './readings.js';

const CSS = `
${BASE_CSS}
.head > .seg button:focus-visible { outline-offset: -2px; }
table:focus-visible { outline: 2px solid var(--_focus); outline-offset: -2px; }
.lists { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 330px), 1fr)); gap: 10px 28px; }
.list { min-width: 0; overflow-x: auto; container: list / inline-size; }
.list h3 { margin: 0 0 2px; font-size: 13px; font-weight: 600; display: flex; gap: 8px; align-items: baseline; }
.list h3 small { font-weight: 400; font-size: 12px; color: var(--_muted); }
/* The note every entry of the list carries, said once. It is a paragraph, so it wraps in the room the list has. */
.list .shared { margin: 0 0 3px; font-size: 12px; color: var(--_muted); }
table { width: 100%; border-collapse: collapse; font-size: 13px; font-variant-numeric: tabular-nums; }
th { font-weight: 400; font-size: 12px; color: var(--_muted); text-align: right; padding: 2px 6px; border-bottom: 1px solid var(--_line); white-space: nowrap; }
td { text-align: right; padding: 2px 6px; border-bottom: 1px solid var(--_line); white-space: nowrap; line-height: 17px; }
th:first-child, td:first-child { text-align: left; padding-left: 0; }
th:nth-child(2), td:nth-child(2) { text-align: left; }
tr:last-child td { border-bottom: 0; }
.rank { color: var(--_muted); display: inline-block; min-width: 20px; font-size: 12px; }
.sym { font-weight: 600; }
.muted { color: var(--_muted); }
.buy { color: var(--_buy); }
.sell { color: var(--_sell); }
table { --_bars: 78px; } /* how wide the column of values is, as far as its bars and figures go */
td.gap { position: relative; width: var(--_bars); padding-right: 4px; font-weight: 600; }
td.gap .bar { position: absolute; right: 0; top: 2px; bottom: 2px; border-radius: 3px; }
td.gap.buy .bar { background: rgba(var(--_buy-rgb), 0.2); }
td.gap.sell .bar { background: rgba(var(--_sell-rgb), 0.2); }
td.gap .num { position: relative; }
td.age { color: var(--_muted); font-size: 12px; }
/* A table too wide for its list. A provider can name its value at length ("gap to the forecast's price") and put a
   note on every contract: kept on one line they push the figures out of sight. The element measures each list and
   marks it, in three steps, on a phone and in a small card as on a wide screen.
   "tight": the heading of the values wraps, in lines of about one length, and gives up only the room that was
   missing. Its column is as wide as the heading still wants, and never narrower than the bars. */
.list.tight th.value { white-space: normal; text-wrap: balance; }
.list.tight td.gap { width: auto; }
.list.tight td.gap .num { display: inline-block; min-width: calc(var(--_bars) - 10px); }
/* "close", when that was not enough: a narrow list gives up the wider gaps below. "tighter", when that was not either:
   the column of values is as wide as its bars and no wider, and the notes wrap in the room that leaves. */
.list.tighter td.gap { width: var(--_bars); }
.list.tighter td.contract { white-space: normal; }
/* A list adapts to the room it is given, not to the screen: the same rules serve a phone, a card and half a tablet. */
@container list (max-width: 380px) {
  table { --_bars: 58px; font-size: 12.5px; }
  th, td { padding-left: 3px; padding-right: 3px; }
  /* A heading that wraps takes all the room there is, and the columns would read as one run: 8px stand between two of
     them, and before the longest bar. */
  .list.tight:not(.close) :is(th, td) { padding-left: 0; padding-right: 8px; }
  .list.tight:not(.close) :is(th.value, td.gap) { padding-right: 4px; }
  .rank { min-width: 22px; } /* the two figures of a 10, and room before its symbol */
  .age { display: none; }
}
@container list (max-width: 290px) {
  .price { display: none; }
}
@media (max-width: 480px) {
  :host(:not([compact])) { padding: 12px 12px; }
}
/* The one mark of what a new feed can change, where it stands among words that never do: a quiet tinted box behind the
   value, the same on every card. It is no underline, takes no press and no focus, and tells a screen reader nothing new.
   The value is one box: where the line has no room for it, the whole of it goes to the next line, and it is never cut in two. */
.sub .v { color: var(--_text); background: var(--_soft); border-radius: 3px; padding: 0 3px; white-space: nowrap; }
tr.link { cursor: pointer; }
tr.link:hover td, tr.link:focus-visible td { background: var(--_soft); }
tr.link:focus-visible { outline: 2px solid var(--_focus); outline-offset: -2px; }

:host([compact]) { border: 0; border-radius: 0; padding: 0; background: transparent; }
:host([compact]) .title, :host([compact]) .sub, :host([compact]) .grow { display: none; }
:host([compact]) .head { margin-bottom: 4px; }
:host([compact]) .list h3 small { display: none; }
:host([compact]) table { --_bars: 64px; font-size: 12px; }
:host([compact]) th, :host([compact]) td { padding-left: 3px; padding-right: 3px; }
`;

const SIDES = { buy: ['Buys', 'model above market'], sell: ['Sells', 'model below market'] };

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

const capital = (text) => text.charAt(0).toUpperCase() + text.slice(1);
const hasContract = (item) => item.strike !== undefined || Boolean(item.type) || Boolean(item.expiry);
const hasPrices = (item) => item.market !== undefined && item.model !== undefined;

// "155 put · Jan 6", followed by the item's note when it has one and the list has not said it for every entry.
function contractText(item, noteSaid = false) {
  const parts = [];
  if (item.strike !== undefined) parts.push(String(item.strike));
  if (item.type) parts.push(item.type);
  let text = parts.join(' ');
  if (item.expiry) text += `${text ? ' · ' : ''}${shortDate(item.expiry)}`;
  if (item.note && !noteSaid) text += `${text ? ' · ' : ''}${item.note}`;
  return text ? capital(text) : '–';
}

// Where an item sits on its provider's heat map: its own "grid" pointer, or its contract.
function gridTarget(item) {
  if (item.grid) return item.grid;
  if (item.strike === undefined || !item.expiry) return null;
  return { symbol: item.symbol, panel: item.type, row: item.strike, column: item.expiry };
}

// Whether the first line of each list on show says what the card's sentence says (readRanked in src/readings.js):
// there is a list that loaded, and every list that loaded has a first line. The sentence then names those entries and
// their values and nothing else but how many the feed lists. With a list that is empty the sentence says so, and stays.
function firstLinesSay(feeds) {
  const lists = (feeds || []).filter(Boolean);
  return lists.length > 0 && lists.length <= 2 && lists.every((feed) => feed.items.length > 0);
}

export class SignalTop10 extends HTMLElement {
  static observedAttributes = ['provider', 'providers', 'src', 'side', 'limit', 'fixed'];

  #root = this.attachShadow({ mode: 'open' });
  #note = el('span', { class: 'sub' });
  #seg = el('span', { class: 'seg', role: 'group', 'aria-label': 'Side' });
  #title = el('h2', { class: 'title', text: topName() });
  #body = el('div');
  #buttons = new Map();
  #links = new Set();
  #charts = new Set();
  #feeds = [];
  #request = 0;
  #queued = false;
  #timer = 0;
  #measured = ''; // how wide the room and the columns were when the lists were last measured
  #watch = typeof ResizeObserver === 'function' ? new ResizeObserver(() => this.#sized()) : null;

  constructor() {
    super();
    for (const [key, [label]] of Object.entries(SIDES)) {
      const button = el('button', { type: 'button', text: label });
      button.addEventListener('click', () => this.setAttribute('side', key));
      this.#buttons.set(key, button);
      this.#seg.append(button);
    }
    this.#root.append(
      el('style', { text: CSS }),
      el('div', { class: 'head' },
        this.#title,
        el('span', { class: 'what', text: kindWhat('ranked') }),
        this.#note,
        el('span', { class: 'grow' }),
        this.#seg),
      this.#body,
    );
  }

  /** "both", "buy" or "sell". */
  get side() {
    const side = this.getAttribute('side');
    return side === 'both' || side === 'sell' ? side : 'buy';
  }

  /** How many entries each list shows. */
  get limit() {
    const limit = Number.parseInt(this.getAttribute('limit'), 10);
    return Number.isInteger(limit) && limit > 0 ? Math.min(limit, 100) : 10;
  }

  /**
   * Heat map symbols whose rows can be picked. Picking a row fires "ss-pick" with the item and its
   * place on the heat map ({ symbol, panel, row, column }), so a page can show it there.
   */
  set linkSymbols(symbols) {
    this.#links = new Set(symbols || []);
    if (this.#feeds.length) this.#render();
  }

  /**
   * Symbols a chart on the page can show (a profile or probability zones). A row for one of them that has no
   * place on a heat map can be picked too, and fires "ss-pick" with that symbol and no target.
   */
  set chartSymbols(symbols) {
    this.#charts = new Set(symbols || []);
    if (this.#feeds.length) this.#render();
  }

  connectedCallback() {
    this.#schedule();
  }

  disconnectedCallback() {
    this.#watch?.disconnect();
    clearTimeout(this.#timer);
  }
  attributeChangedCallback() { if (this.isConnected) this.#schedule(); }

  /** Load again from the same feed. */
  refresh() { this.#schedule(); }

  /**
   * Load again and keep what is on screen until the new feed is in. Called when the provider shows a new
   * run (src/runs.js). A view with nothing on screen loads as it would at the start.
   */
  renew() {
    if (this.#feeds.length) this.#load(RENEW_RETRY_MS);
    else this.#schedule();
  }

  // A feed that gives "refreshSeconds" is read again after that long. The list on screen stays up
  // while the new one loads, and stays if the new one fails; nothing is fetched while the page is hidden,
  // and nothing by the clock while the provider's new runs are pushed to the page (src/runs.js). A view that is
  // off the page sets no clock: a feed that was on the way when it was taken off asks for no more.
  #again(delay) {
    clearTimeout(this.#timer);
    if (delay && this.isConnected) this.#timer = setTimeout(() => (document.hidden || pushed(this) ? this.#again(delay) : this.#load(delay)), delay);
  }

  // Several attributes often change together; wait a tick so they cause one load, not one each.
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
    const mode = this.side;
    const sides = mode === 'both' ? ['buy', 'sell'] : [mode];
    this.#seg.hidden = mode === 'both' || this.hasAttribute('fixed');
    this.#title.textContent = topName(this.limit);
    for (const [key, button] of this.#buttons) button.setAttribute('aria-pressed', String(key === mode));
    if (!quiet) {
      refreshIssue(this.#body);
      this.#feeds = [];
      this.#note.textContent = '';
      this.#body.replaceChildren(el('div', { class: 'state', text: 'Loading…' }));
    }
    try {
      const source = await resolveSource(this, 'ranked');
      const results = await Promise.allSettled(sides.map((side) => loadRanked(source.template, side, source.base, source.live)));
      if (request !== this.#request) return;
      // A provider held in the database alone that cannot be shown is one state for the whole view, not one a list.
      const held = results.find((result) => result.status === 'rejected' && result.reason?.held);
      if (held) throw held.reason;
      const failed = results.flatMap((result, i) => result.status === 'rejected' ? [{ side: sides[i], error: result.reason }] : []);
      if (quiet && failed.length) {
        refreshIssue(this.#body, failed.map((one) => one.error), failed.map((one) => one.side).join(' + '));
        return this.#again(quiet);
      }
      this.#feeds = results.map((result, i) => ({
        side: sides[i],
        feed: result.status === 'fulfilled' ? result.value : null,
        error: result.status === 'rejected' ? result.reason : null,
      }));
      const asOf = this.#feeds.map((f) => f.feed?.asOf).filter(Boolean).sort().pop();
      sourceLine(this.#note, this, [{ is: 'provider', text: source.name }, { lead: 'as of ', value: asOf ? formatAsOf(asOf) : '' }]);
      drawModelLine(this.#note, this.#feeds.map((one) => one.feed));
      this.#render();
      // With one list on show and a feed that names its side, ask the other side for its name too,
      // so the switch doesn't offer "Sells" for a signal that has no sells.
      if (!this.#seg.hidden && sides.length === 1 && this.#feeds[0].feed?.label) {
        const other = mode === 'buy' ? 'sell' : 'buy';
        loadRanked(source.template, other, source.base, source.live).then((feed) => {
          if (request === this.#request && feed.label) this.#buttons.get(other).textContent = feed.label;
        }).catch(() => {});
      }
      clearRefreshIssue(this.#body, this.#seg, 'table');
      this.dispatchEvent(new CustomEvent('ss-loaded', { detail: { kind: 'ranked', feeds: this.#feeds.map((f) => f.feed) } }));
      this.#again(refreshDelay(this.#feeds.map((f) => f.feed)));
    } catch (error) {
      if (request !== this.#request) return;
      // Lists that are no longer there for this reader are taken down. Any other failure leaves the view as it is.
      if (quiet && error.gone && this.#feeds.length) return this.#load();
      if (quiet) {
        refreshIssue(this.#body, [error]);
        return this.#again(quiet);
      }
      this.#body.replaceChildren(errorBlock(error));
      this.#again(error.retry); // only a feed held in the database alone says when to look again
    }
  }

  #render() {
    // Focus on a line that links to a chart or the heat map goes back to the same line after the redraw.
    const held = heldFocus(this.#root);
    // One scale for every bar on show, so the lists can be compared with each other.
    const largest = rankedLargest(this.#feeds.map((entry) => entry.feed), this.limit);
    const lists = this.#feeds.map(({ side, feed, error }) => {
      const label = feed?.label || SIDES[side][0];
      const meaning = feed?.meaning || (feed?.label ? '' : SIDES[side][1]);
      const heading = el('h3', {}, el('span', { class: side, text: label }), meaning ? el('small', { text: meaning }) : null);
      if (error) return el('div', { class: 'list' }, heading, errorBlock(error));
      const items = feed.items.slice(0, this.limit);
      if (!items.length) return el('div', { class: 'list' }, heading, el('div', { class: 'state', text: `Nothing under ${label.toLowerCase()} right now.` }));
      // The note every entry on show carries is said here, once, and the rows leave it out.
      const shared = sharedNote(items);
      return el('div', { class: 'list' }, heading,
        shared ? el('p', { class: 'shared', text: `Every entry: ${shared}` }) : null,
        this.#table(items, side, feed, label, largest, shared !== null));
    });
    // The sentence reads the lists that loaded. A list that failed says so in its own place.
    const says = el('p', { class: 'says' });
    say(says, readRanked(this.#feeds.map((entry) => entry.feed)));
    // What the sentence says, the first line of each list says right under it: what the provider puts first, and
    // with what. So the sentence is out of sight, on a small card too, and kept whole for a screen reader, in its
    // place before the lists. It stays on show where no first line says it: a list that is empty.
    if (firstLinesSay(this.#feeds.map((entry) => entry.feed))) says.className = 'says sr';
    this.#body.replaceChildren(says, el('div', { class: 'lists' }, ...lists));
    putFocusBack(this.#root, held);
    // The switch carries the feeds' own names for the two sides once they are known.
    for (const [key, button] of this.#buttons) {
      if (!this.#feeds.some((entry) => entry.side !== key && entry.feed?.label)) button.textContent = SIDES[key][0];
    }
    for (const { side, feed } of this.#feeds) {
      if (feed?.label) this.#buttons.get(side).textContent = feed.label;
    }
    this.#look();
    this.#fit();
  }

  // Each list is measured with its lines whole, and marked "tight" when its table is wider than the list: the
  // heading of the values may then wrap. Measured again, a table still too wide makes it "close": a narrow list then
  // gives up its wider gaps. And once more, "tighter": the notes may wrap as well. The rules are in the styles above.
  #fit() {
    for (const list of this.#body.querySelectorAll('.list')) {
      list.classList.remove('tight', 'close', 'tighter');
      const table = list.querySelector('table');
      if (!table) continue;
      for (const mark of ['tight', 'close', 'tighter']) {
        if (table.offsetWidth <= list.clientWidth) break;
        list.classList.add(mark);
      }
    }
    this.#measured = this.#widths();
  }

  // What the browser is asked to report a new size of: the room, and the cells of each heading. A column is as wide as
  // its words, so the cells tell when a web font of the page comes in after the lists are drawn, with wider words.
  #look() {
    this.#watch?.disconnect();
    if (!this.isConnected) return;
    this.#watch?.observe(this.#body);
    for (const cell of this.#body.querySelectorAll('th')) this.#watch?.observe(cell);
  }

  #widths() {
    const cells = [...this.#body.querySelectorAll('th')];
    return [this.#body.clientWidth, ...cells.map((cell) => cell.getBoundingClientRect().width)].join(' ');
  }

  // The room changed, or the words in it did: measure again. Only a change of width matters, and the measuring waits for
  // the next frame, so that a mark which makes the lists taller is not set while the browser is still reporting sizes.
  #sized() {
    if (this.#widths() === this.#measured) return;
    requestAnimationFrame(() => this.#fit());
  }

  #table(items, side, feed, label, largest, noteSaid = false) {
    const prices = !this.hasAttribute('compact') && items.some(hasPrices);
    // Entries that say when they were calculated get a column for how old each is.
    const aged = !this.hasAttribute('compact') && items.some((item) => itemAge(item, feed) !== null);
    const against = feed.asOf ? "before the list's time" : 'ago';
    const heads = [['Symbol'], [items.some(hasContract) ? 'Contract' : 'Detail'], ...(prices ? [['Market', 'price'], ['Model', 'price']] : []), [valueHeading(feed), 'value']];
    const head = el('tr', {}, ...heads.map(([text, name]) => el('th', { scope: 'col', text, class: name || null })),
      aged ? el('th', { scope: 'col', class: 'age', text: 'Age', title: `How long ${against} each entry was calculated` }) : null);
    const rows = items.map((item, index) => {
      const value = itemEdge(item);
      const tone = value === null || value === 0 ? '' : value > 0 ? 'buy' : 'sell';
      const share = barShare(value, largest);
      const age = aged ? itemAge(item, feed) : null;
      const row = el('tr', {},
        el('td', {}, el('span', { class: 'rank', text: String(index + 1) }), el('span', { class: 'sym', text: item.symbol })),
        el('td', { class: 'muted contract', text: contractText(item, noteSaid), title: item.expiry ? longDate(item.expiry) : null }),
        prices ? el('td', { class: 'price', text: formatMoney(item.market) }) : null,
        prices ? el('td', { class: 'price', text: formatMoney(item.model) }) : null,
        el('td', { class: `gap ${tone}` },
          el('span', { class: 'bar', style: `width: ${Math.round(share * 100)}%` }),
          el('span', { class: 'num', text: formatValue(value, feed.valueFormat) })),
        aged ? el('td', { class: 'age', text: age === null ? '' : formatAge(age), title: age === null ? null : `Calculated ${formatAsOf(item.asOf)}` }) : null);
      const place = gridTarget(item);
      const target = place && this.#links.has(place.symbol) ? place : null;
      if (target || this.#charts.has(item.symbol)) {
        row.classList.add('link');
        row.tabIndex = 0;
        // The same entry in the next list has the same key; its place is its line in this side's list.
        row.setAttribute('data-focus', JSON.stringify([side, item.symbol, item.type ?? null, item.expiry ?? null, item.strike ?? null]));
        row.setAttribute('data-focus-near', JSON.stringify([side, index]));
        row.title = target ? 'Show on the heat map' : `Show ${item.symbol} on the chart`;
        const detail = { item, side, target, symbol: target ? target.symbol : item.symbol };
        const pick = () => this.dispatchEvent(new CustomEvent('ss-pick', { bubbles: true, composed: true, detail }));
        row.addEventListener('click', pick);
        row.addEventListener('keydown', (event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            pick();
          }
        });
      }
      return row;
    });
    return el('table', {},
      el('caption', { class: 'sr', text: `${topName(items.length)}: ${label}` }),
      el('thead', {}, head),
      el('tbody', {}, ...rows));
  }
}

if (!customElements.get('signal-top10')) customElements.define('signal-top10', SignalTop10);
