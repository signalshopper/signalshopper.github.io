// <signal-health provider="acme" symbol="SPY"></signal-health>
// Draws a provider's health feed: how well its model is holding up on one symbol. The top line has one badge, whether
// every measure is inside its healthy range now, and the day the readings are of. Each measure (the model's pricing
// error, say) is one row: its newest value, the range the provider calls healthy, how many of its readings were inside
// it, and its own small chart over time, with that range shaded and the line turning red where it leaves it. Each fact
// is there once. What can change with a new feed (a value, a count, a day, a status) is marked, by one rule (.v); words
// that never change are plain, and what the measures mean is folded away under them. The charts share one time axis, so
// pointing at a day puts every measure's value of that day in its row. A feed can also carry single readings of its own
// moment ("facts": how tonight's fit went, say), listed under the charts, and a notice, a sentence a reader should know
// before trusting the measures, shown over them. A measure can be a check, in range or out of range on each day: it is
// drawn as a strip of days in the two colours and as words, with no number and no scale.
//   compact   a small version for a card: no frame, no title, shorter charts, no explanations and no facts
//   page-says   what the page's own head names for this view, set by the page before it points the view at a provider
//               (src/app.js): "provider", "symbol", or both. The view's line then keeps those words out of sight,
//               in their place, for a screen reader, and says the rest. Without it the view says all of it in sight.

import { loadHealth, measureHealthy, measureLatest, healthNow, isCheck, refreshDelay, shortDate, longDate, formatAsOf } from './feed.js';
import { drawModelLine } from './model-line.js';
import { resolveSource, pushed, RENEW_RETRY_MS } from './source.js';
import { BASE_CSS, el, errorBlock, refreshIssue } from './styles.js';
import { kindName, kindWhat } from './kinds.js';
import { measureText as valueText, measureWords, rangeText } from './readings.js';
import { svg, px, day, ticks, monthsBetween, monthText, stamper, dateRoom } from './chart.js';

const CSS = `
${BASE_CSS}
/* The one mark of what a new feed can change: a quiet box behind it. A dotted line is this site's sign for "press me", so
   nothing here has one. The words in a chart have no mark, and a badge is a box already. */
.v { color: var(--_text); background: var(--_soft); border-radius: 3px; padding: 0 3px; }
.now { display: inline-flex; min-height: 21px; align-items: baseline; gap: 4px 6px; flex-wrap: wrap; margin-left: auto; font-size: 13px; font-variant-numeric: tabular-nums; }
.when { color: var(--_muted); }
.past :is(.badge, .newest) { visibility: hidden; }
:host(:is([compact], [headed])) .now { margin-left: 0; }
:host([headed]) .now { margin-bottom: 8px; }
.kept { visibility: hidden; }
.buy { color: var(--_buy); }
.sell { color: var(--_sell); }
.why { color: var(--_muted); }
.charts { border-radius: 6px; cursor: crosshair; touch-action: pan-y; }
.charts:focus-visible { outline: 2px solid var(--_focus); outline-offset: 2px; }
.measure + .measure { margin-top: 10px; padding-top: 10px; border-top: 1px solid var(--_line); }
.name, .told { display: flex; align-items: baseline; justify-content: space-between; gap: 0 12px; flex-wrap: wrap; font-size: 13px; font-variant-numeric: tabular-nums; }
.name h3 { font-size: 14px; font-weight: 600; margin: 0; }
.value { display: inline-flex; align-items: baseline; gap: 4px 10px; flex-wrap: wrap; margin-left: auto; }
.value b { font-size: 17px; line-height: 1.3; font-weight: 600; }
.told { color: var(--_muted); font-size: 12px; gap: 0 4px; margin-bottom: 4px; }
.told > :last-child:not(:first-child) { margin-left: auto; }
/* What is said in a place changes with the day that is read. Each thing that can be said there keeps its room, one over
   the other, so no line wraps for one day and not for the next, and no chart moves. */
.means, .stack { display: inline-grid; justify-items: start; }
.means { display: grid; }
.num { justify-items: end; }
:is(.means, .stack) > * { grid-area: 1 / 1; }
.chip { font-size: 12px; font-weight: 600; border-radius: 999px; padding: 1px 9px; }
.chip .v { color: inherit; background: none; padding: 0; }
.chip.buy { background: rgba(var(--_buy-rgb), 0.16); }
.chip.sell { background: rgba(var(--_sell-rgb), 0.16); }
svg { display: block; width: 100%; height: auto; overflow: visible; font-variant-numeric: tabular-nums; }
.axis text { fill: var(--_muted); font-size: 11px; }
.axis line { stroke: var(--_line); }
.band { fill: rgba(var(--_buy-rgb), 0.11); }
.limit { stroke: var(--_muted); stroke-width: 1; stroke-dasharray: 5 4; }
.axis .limit-text { fill: var(--_text); font-weight: 600; }
.line { fill: none; stroke-width: 1.75; stroke-linejoin: round; stroke-linecap: round; }
.line.ok { stroke: var(--_buy); }
.line.out { stroke: var(--_sell); }
.line.plain { stroke: var(--_text); }
.end.ok { fill: var(--_buy); }
.end.out { fill: var(--_sell); }
.end.plain { fill: var(--_text); }
.strip.ok { fill: var(--_buy); }
.strip.out { fill: var(--_sell); }
.guide { stroke: var(--_focus); stroke-width: 1; }
.dot { fill: var(--_bg); stroke: var(--_text); stroke-width: 1.5; }
table { border-collapse: collapse; font-size: 13px; font-variant-numeric: tabular-nums; min-width: 100%; }
caption { text-align: left; color: var(--_muted); font-size: 12px; padding-bottom: 4px; }
th, td { text-align: right; padding: 3px 0 3px 16px; border-top: 1px solid var(--_line); white-space: nowrap; }
th:first-child, td:first-child { text-align: left; padding-left: 0; white-space: normal; }
.swatch { display: inline-block; width: 12px; height: 0; vertical-align: 3px; margin-right: 6px; border-top: 2px solid var(--_buy); }
.swatch.out { border-top-color: var(--_sell); }
.swatch.dash { border-top: 1px dashed var(--_muted); }
.mean { margin-top: 2px; font-size: 13px; }
/* 44 pixels to tap. The room it takes over and under the words is the card's own, so the card is no taller for it. */
.mean summary { width: fit-content; min-height: 44px; box-sizing: border-box; line-height: 18px; color: var(--_muted); cursor: pointer; padding: 13px 8px 13px 0; }
.mean:not([open]) summary { margin-bottom: -10px; }
.mean summary:focus-visible { outline: 2px solid var(--_focus); outline-offset: 2px; border-radius: 4px; }
.mean p { margin: 6px 0 0; max-width: 78ch; }
.mean .what { display: block; margin-top: 6px; }
.mean .foot { margin-top: 8px; }
:host([headed]) .mean .what, :host([headed]) .mean .exact { display: none; }
.notice { margin: 0 0 8px; padding: 8px 10px; border-left: 3px solid var(--_sell); border-radius: 4px; background: var(--_soft); color: var(--_text); font-size: 12.5px; line-height: 1.45; max-width: 90ch; }
.notice[hidden], .facts[hidden] { display: none; }
.facts { margin-top: 14px; overflow-x: auto; }
.facts h3 { font-size: 13px; font-weight: 600; margin: 0; }
.facts table { margin-top: 4px; }
.facts tbody th { font-weight: 500; }
.facts .about { display: block; color: var(--_muted); font-size: 12px; font-weight: 400; max-width: 78ch; }
.facts td { vertical-align: top; font-weight: 600; }
@media (max-width: 640px) {
  :host(:not([compact])) { padding: 12px 12px; }
  th, td { padding-left: 10px; }
}
:host([compact]) { border: 0; border-radius: 0; padding: 0; background: transparent; }
:host([compact]) .title, :host([compact]) .source-name, :host([compact]) .mean, :host([compact]) .facts { display: none; }
:host([compact]) .notice { font-size: 12px; padding: 6px 8px; margin-bottom: 6px; }
:host([compact]) .now, :host([compact]) .name h3 { font-size: 12px; }
:host([compact]) :is(.name, .value) { column-gap: 5px; }
:host([compact]) .told { font-size: 11px; margin-bottom: 2px; }
:host([compact]) .chip { font-size: 11px; }
:host([compact]) .value b { font-size: 14px; }
:host([compact]) .measure + .measure { margin-top: 6px; padding-top: 6px; }
`;

// A check says how it went in its value. This is what being in range means for the model's own check of its range: a check
// of anything else is left at its value.
const RANGE_CHECK = 'range';
const CHECK_SAYS = { true: 'behaving as the model expects', false: 'not as the model expects' };
const NO_RANGE = 'the provider gives no healthy range';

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

/** Something a new feed can change, marked as such. */
const v = (text) => el('span', { class: 'v', text });
/** A sentence's parts, with each of these pieces of it marked: they stand in it in this order. */
function marked(text, pieces) {
  const parts = [];
  let rest = text;
  for (const piece of pieces) {
    const at = rest.indexOf(piece);
    parts.push(rest.slice(0, at), v(piece));
    rest = rest.slice(at + piece.length);
  }
  return [...parts, rest].filter((part) => part !== '');
}
/** A value with each digit as 0. Every digit is as wide as another here, so two values of one shape take the same room. */
const shapeOf = (text) => text.replace(/\d/g, '0');
const tone = (state) => (state === null ? '' : state ? 'buy' : 'sell');

export class SignalHealth extends HTMLElement {
  static observedAttributes = ['provider', 'providers', 'src', 'symbol', 'compact'];

  #root = this.attachShadow({ mode: 'open' });
  #title = el('h2', { class: 'title', text: kindName('health') });
  #note = el('span', { class: 'sub' });
  #now = el('span', { class: 'now', hidden: '' }); // the badge, and the day the values in the rows are of
  #when = el('span', { class: 'when kept' }); // the day that is pointed at, in the place of the words it stands for
  #read = el('div', { class: 'read sr', 'aria-live': 'polite' }); // the day pointed at, for a screen reader: the rows show it
  #saying = []; // and the words under a check's value, which are of the same day as it is
  #rows = []; // each measure's value in its row, to put a day's own there while it is pointed at
  #rooms = []; // and what that place has to have room for, on whichever day
  #notice = el('p', { class: 'notice', role: 'note', hidden: '' }); // the feed's own warning about itself, over the charts
  #facts = el('section', { class: 'facts', hidden: '' }); // single readings of the feed's own moment, under the charts
  #charts = el('div', { class: 'charts', tabindex: '0' });
  #foot = el('div', { class: 'foot' });
  #what = el('span', { class: 'what', text: kindWhat('health') });
  #means = el('div');
  #exact = el('p', { class: 'exact why' });
  #mean = el('details', { class: 'mean' }, el('summary', { text: 'What these measures mean' }), this.#what, this.#means, this.#foot, this.#exact);
  #body = el('div');
  #feed = null;
  #dates = []; // every date any measure has a reading on, oldest first
  #scale = null;
  #cursors = [];
  #picked = null; // an index into #dates while a day is being read
  #width = 0;
  #request = 0;
  #queued = false;
  #timer = 0;
  #sizes = new ResizeObserver(() => {
    const width = Math.round(this.#charts.clientWidth);
    if (this.#feed && width && width !== this.#width) this.#draw();
  });

  constructor() {
    super();
    this.#root.append(
      el('style', { text: CSS }),
      el('div', { class: 'head' }, this.#title, this.#note, this.#now),
      this.#body,
    );
    this.#charts.addEventListener('pointermove', (event) => this.#point(event));
    this.#charts.addEventListener('pointerdown', (event) => this.#point(event));
    // A finger leaves as it lifts, and as the page takes its move for a scroll. The newest readings and the badge are back
    // at once then: a scroll that starts on the card must not leave an older day on show.
    for (const type of ['pointerleave', 'pointercancel']) this.#charts.addEventListener(type, () => this.#show(null));
    this.#charts.addEventListener('blur', () => this.#show(null));
    this.#charts.addEventListener('keydown', (event) => this.#key(event));
  }

  connectedCallback() {
    this.#sizes.observe(this.#charts);
    this.#schedule();
  }

  disconnectedCallback() {
    this.#sizes.disconnect();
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

  // A feed that gives "refreshSeconds" is read again after that long. The charts on screen stay up
  // while the new ones load, and stay if that fails; nothing is fetched while the page is hidden,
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
      this.#now.hidden = true;
      this.#body.replaceChildren(el('div', { class: 'state', text: 'Loading…' }));
    }
    try {
      if (!symbol) throw new Error('No symbol chosen. Set a "symbol" on this element.');
      const source = await resolveSource(this, 'health');
      const feed = await loadHealth(source.template, symbol, source.base, source.live);
      if (request !== this.#request) return;
      this.#feed = feed;
      drawModelLine(this.#note, feed);
      this.#dates = [...new Set(feed.measures.flatMap((measure) => measure.points.map((point) => point.date)))].sort();
      // A small card has no title and no source, and still says which symbol it is of.
      // Under a page's head that says both, neither is in sight here; the day is beside the badge.
      if (this.hasAttribute('page-says')) sourceLine(this.#note, this, [{ is: feed.symbol === this.getAttribute('symbol') && 'symbol', text: feed.symbol }, { is: 'provider', text: source.name }]);
      else this.#note.replaceChildren(feed.symbol, el('span', { class: 'source-name', text: source.name ? ` · ${source.name}` : '' }));
      this.#body.replaceChildren(this.#notice, this.#read, this.#charts, this.#facts, this.#mean);
      this.#draw();
      refreshIssue(this.#body);
      this.dispatchEvent(new CustomEvent('ss-loaded', { detail: { kind: 'health', feeds: [feed] } }));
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

  // The top line: one badge for all the measures the provider gives a range for, and the day of the newest reading.
  #fillNow() {
    const { judged, healthy } = healthNow(this.#feed);
    const well = healthy === judged;
    // Where the provider gives a range for some of the measures alone, the badge names those it speaks for.
    const { measures } = this.#feed;
    const ranged = measures.filter((measure) => measureHealthy(measure, measureLatest(measure).value) !== null).map((measure) => measure.label);
    const some = ranged.length < measures.length;
    const badge = well ? [some ? `Healthy: ${ranged.join(', ')}` : 'Healthy']
      : judged === 1 ? [some ? `${ranged[0]} outside its range` : 'Outside its range']
        : [`${judged - healthy} of ${judged} outside`, ' the healthy range'];
    // On the small card there is room for the count alone. A screen reader is given the rest.
    if (badge[1] && this.hasAttribute('compact')) badge[1] = el('span', { class: 'sr', text: badge[1] });
    const chip = judged ? el('span', { class: `chip badge ${tone(well)}` }, el('span', { class: 'v' }, ...badge)) : null;
    // A page that heads the card itself says when the feed is of, so the newest day is said here only where it is another.
    // The day that is pointed at stands where the newest day does, or where the badge does when the newest is not said.
    const newest = this.#dates[this.#dates.length - 1];
    const { asOf } = this.#feed;
    const exact = asOf ? formatAsOf(asOf) : '';
    const same = exact.startsWith(`${longDate(newest)},`);
    const over = (one) => el('span', { class: 'stack' }, one, this.#when);
    this.#now.replaceChildren(...(chip && same && this.hasAttribute('headed') ? [over(chip)]
      : [chip, over(el('span', { class: 'when newest' }, el('span', { 'aria-hidden': 'true' }, 'as of ', v(shortDate(newest))),
        el('span', { class: 'sr', text: `as of ${same ? exact : longDate(newest)}` })))].filter(Boolean)));
    this.#now.hidden = false;
    this.#dated(null);
  }

  // The day the values in the rows are of, when it is one that is pointed at. The badge and the newest day are not shown then.
  #dated(date) {
    this.#now.classList.toggle('past', date !== null);
    this.#when.classList.toggle('kept', date === null);
    this.#when.replaceChildren(...(date === null ? [] : ['on ', v(shortDate(date))]));
  }

  // A measure's value in its row: its newest, or the one it had on the day that is pointed at.
  #fillValue(m, date = null) {
    const measure = this.#feed.measures[m];
    const latest = measureLatest(measure);
    const value = date === null ? latest.value : this.#scale.scales[m].values.get(date) ?? null;
    const state = measureHealthy(measure, value);
    const early = latest.date !== this.#dates[this.#dates.length - 1];
    // What is said of the newest reading only keeps its room while a day is pointed at, so that no chart moves.
    const kept = date === null ? '' : ' kept';
    // A check says so in its value. A number outside its range on that day says it in words too, and not by its colour
    // alone: here, or in the badge when it is the only measure there is and its newest reading is the one shown.
    const alone = this.#feed.measures.length === 1;
    const said = !isCheck(measure) && state === false && !(alone && date === null);
    const { outside, shapes } = this.#rooms[m];
    const text = valueText(measure, value);
    if (isCheck(measure) && measure.key === RANGE_CHECK) this.#say(m, state);
    this.#rows[m].replaceChildren(...[
      early ? el('span', { class: `why${kept}` }, 'on ', v(shortDate(latest.date))) : null,
      said || outside ? el('span', { class: `chip sell${said ? '' : ' kept'}` }, v('Outside its range')) : null,
      el('span', { class: 'stack num' }, el('b', { class: `v ${tone(state)}`.trim(), text }),
        ...shapes.filter((shape) => shape !== shapeOf(text)).map((shape) => el('b', { class: 'v kept', 'aria-hidden': 'true', text: shape }))),
    ].filter(Boolean));
  }

  // What a row's place for its value has to have room for: the words for a number outside its range, if it ever was, and
  // each length its values are written in, a day with no reading among them.
  #roomOf(measure) {
    const texts = [...measure.points.map((point) => point.value), ...(measure.points.length < this.#dates.length ? [null] : [])].map((value) => valueText(measure, value));
    return { outside: !isCheck(measure) && measure.points.some((point) => measureHealthy(measure, point.value) === false), shapes: [...new Set(texts.map(shapeOf))] };
  }

  // What a check's value of the day that is read means. The other way of saying it is there unseen, and keeps its room.
  #say(m, state) {
    this.#saying[m].className = 'means';
    this.#saying[m].replaceChildren(...[true, false].map((one) => {
      const words = v(CHECK_SAYS[one]);
      if (one !== state) { words.classList.add('kept'); words.setAttribute('aria-hidden', 'true'); }
      return words;
    }));
  }

  // The quieter line of a row: the range the provider calls healthy, and how many of the readings were inside it.
  #told(measure, m) {
    const state = measureHealthy(measure, measureLatest(measure).value);
    const limits = [measure.healthyAbove, measure.healthyBelow].filter((limit) => limit !== undefined).map((limit) => valueText(measure, limit));
    const inside = measure.points.filter((point) => measureHealthy(measure, point.value)).length;
    const left = isCheck(measure) ? []
      : limits.length ? marked(`healthy ${rangeText(measure)}`, limits) : [NO_RANGE];
    this.#saying[m] = el('span', {}, ...left);
    return el('div', { class: 'told' }, this.#saying[m],
      state === null ? null : el('span', {}, v(`${inside} of ${measure.points.length}`), ' ',
        // The small card has no room for the word, and a screen reader is given it.
        el('span', { class: this.hasAttribute('compact') ? 'sr' : null, text: 'readings ' }), 'inside'));
  }

  #draw() {
    const feed = this.#feed;
    const compact = this.hasAttribute('compact');
    const width = Math.max(220, Math.round(this.#charts.clientWidth) || 640);
    this.#width = Math.round(this.#charts.clientWidth);
    const left = 46;
    // The provider's limits are named at the right end of their lines, so they have room there.
    const right = feed.measures.some((measure) => rangeText(measure)) ? 46 : 14;
    const top = 6;
    const dates = this.#dates;
    const start = day(dates[0]);
    const span = day(dates[dates.length - 1]) - start || 1;
    const x = (date) => left + ((day(date) - start) / span) * (width - left - right);
    const months = monthsBetween(dates[0].slice(0, 7), dates[dates.length - 1].slice(0, 7)).filter((month) => day(`${month}-01`) >= start);

    this.#cursors = [];
    this.#rows = feed.measures.map(() => el('span', { class: 'value' }));
    this.#rooms = feed.measures.map((measure) => this.#roomOf(measure));
    const scales = [];
    const blocks = feed.measures.map((measure, m) => {
      const lastOne = m === feed.measures.length - 1;
      const bottom = lastOne ? 20 : 6;
      const check = isCheck(measure);
      const height = (check ? (compact ? 14 : 22) : compact ? 54 : 104) + top + bottom;
      const floor = height - bottom;
      const below = measure.healthyBelow;
      const above = measure.healthyAbove;
      const ranged = below !== undefined || above !== undefined;
      const values = [...measure.points.map((point) => point.value), ...[below, above].filter((limit) => limit !== undefined)];
      const high = Math.max(...values);
      const low = Math.min(...values);
      const pad = (high - low || Math.abs(high) || 1) * 0.1;
      // A check has no scale: every day sits on one line, half way down.
      const y = check ? () => (top + floor) / 2 : (value) => top + ((high + pad - value) / (high - low + pad * 2)) * (floor - top);
      scales.push({ y, top, floor, values: new Map(measure.points.map((point) => [point.date, point.value])) });

      const latest = measureLatest(measure);
      const state = measureHealthy(measure, latest.value);
      const chart = svg('svg', { viewBox: `0 0 ${width} ${height}`, role: 'img', 'aria-label': this.#describe(measure) });
      const axis = svg('g', { class: 'axis' });
      // The provider's limits are named at the right end of their lines. Two that lie close keep a line's height apart.
      const limits = [below, above].filter((limit) => limit !== undefined);
      for (const tick of check ? [] : ticks(low, high, compact ? 2 : 3)) {
        if (limits.some((limit) => Math.abs(y(limit) - y(tick)) < 1)) continue; // said once, at the line's other end
        axis.append(svg('line', { x1: left, x2: width - right, y1: px(y(tick)), y2: px(y(tick)) }));
        axis.append(svg('text', { x: left - 6, y: px(y(tick)) + 4, 'text-anchor': 'end' }, valueText({ valueFormat: measure.valueFormat }, tick)));
      }
      const close = limits.length === 2 ? Math.max(0, 13 - (y(above) - y(below))) / 2 : 0;
      for (const limit of limits) {
        const at = y(limit) + (limit === below ? -close : close);
        axis.append(svg('text', { class: 'limit-text', x: width - right + 6, y: px(at) + 4 }, valueText({ valueFormat: measure.valueFormat }, limit)));
      }
      for (const month of months) axis.append(svg('line', { x1: px(x(`${month}-01`)), x2: px(x(`${month}-01`)), y1: floor, y2: floor + 4 }));
      if (lastOne) {
        const stamp = stamper(axis, height - 5);
        const room = dateRoom(months.map((month) => x(`${month}-01`)));
        stamp(left, shortDate(dates[0]), 'start', room);
        stamp(width - right, shortDate(dates[dates.length - 1]), 'end', room);
        for (const month of months) stamp(x(`${month}-01`), monthText(month, month.endsWith('-01')));
      }

      // The healthy range, shaded, with the provider's limits drawn across it.
      const marks = svg('g');
      const d = measure.points.map((point, i) => `${i ? 'L' : 'M'}${px(x(point.date))} ${px(y(point.value))}`).join(' ');
      if (check) {
        // Each day colours the strip from half way to the day before it to half way to the day after.
        const at = measure.points.map((point) => x(point.date));
        measure.points.forEach((point, i) => {
          const from = i ? (at[i - 1] + at[i]) / 2 : at[i];
          const to = i < at.length - 1 ? (at[i] + at[i + 1]) / 2 : at[i];
          marks.append(svg('rect', { class: `strip ${point.value === 1 ? 'ok' : 'out'}`, x: px(from), y: px(y() - 3), width: px(Math.max(2, to - from)), height: 6 }));
        });
      } else if (ranged) {
        const bandTop = below === undefined ? top : y(below);
        const bandFloor = above === undefined ? floor : y(above);
        marks.append(svg('rect', { class: 'band', x: left, y: px(bandTop), width: px(width - left - right), height: px(Math.max(0, bandFloor - bandTop)) }));
        const inside = svg('clipPath', { id: `in-${m}` });
        inside.append(svg('rect', { x: 0, y: px(bandTop), width, height: px(Math.max(0, bandFloor - bandTop)) }));
        const outside = svg('clipPath', { id: `out-${m}` });
        outside.append(svg('rect', { x: 0, y: -20, width, height: px(bandTop + 20) }), svg('rect', { x: 0, y: px(bandFloor), width, height: px(height - bandFloor + 20) }));
        const defs = svg('defs');
        defs.append(inside, outside);
        marks.append(defs);
        for (const limit of limits) {
          marks.append(svg('line', { class: 'limit', x1: left, x2: width - right, y1: px(y(limit)), y2: px(y(limit)) }));
        }
        marks.append(svg('path', { class: 'line ok', d, 'clip-path': `url(#in-${m})` }), svg('path', { class: 'line out', d, 'clip-path': `url(#out-${m})` }));
      } else {
        marks.append(svg('path', { class: 'line plain', d }));
      }
      marks.append(svg('circle', { class: `end ${state === null ? 'plain' : state ? 'ok' : 'out'}`, cx: px(x(latest.date)), cy: px(y(latest.value)), r: 3 }));

      const cursor = svg('g');
      this.#cursors.push(cursor);
      chart.append(axis, marks, cursor);
      return el('div', { class: 'measure' },
        el('div', { class: 'name' }, el('h3', { text: measure.label }), this.#rows[m]),
        this.#told(measure, m),
        chart);
    });
    this.#scale = { width, left, right, x, scales };
    this.#charts.replaceChildren(...blocks);
    this.#charts.setAttribute('aria-label', `${kindName('health')} for ${feed.symbol}: how the model is holding up. Use the left and right arrow keys to move between days.`);
    this.#picked = null;
    this.#read.replaceChildren();
    feed.measures.forEach((_, m) => this.#fillValue(m));
    this.#fillNow();
    // What the provider says a reader should know before trusting these measures. It is shown on the small card too.
    this.#notice.textContent = feed.notice || '';
    this.#notice.hidden = !feed.notice;
    this.#fillFacts();

    const ranged = feed.measures.some((measure) => rangeText(measure));
    this.#foot.replaceChildren(...(ranged ? [
      el('span', {}, el('span', { class: 'swatch' }), 'Inside the healthy range'),
      el('span', {}, el('span', { class: 'swatch out' }), 'Outside'),
      el('span', {}, el('span', { class: 'swatch dash' }), 'The provider’s limit'),
    ] : []));
    this.#foot.hidden = !ranged;
    // What never changes is folded away: each measure's meaning, and the key. The exact time is with them.
    const meant = feed.measures.filter((measure) => measure.meaning);
    this.#means.replaceChildren(...meant.map((measure) => el('p', {}, el('b', { text: measure.label }), ` ${measure.meaning}`)));
    this.#exact.replaceChildren(...(feed.asOf ? ['as of ', v(formatAsOf(feed.asOf))] : []));
    this.#mean.hidden = !meant.length && !ranged;
  }

  // Under the charts: the feed's single readings of its own moment, each with its value and what it is. They are
  // not judged and have no chart: a reading with a healthy range, or a past, is a measure.
  #fillFacts() {
    const facts = this.#feed.facts;
    this.#facts.hidden = !facts;
    if (!facts) return this.#facts.replaceChildren();
    const rows = facts.items.map((fact) => el('tr', {},
      el('th', { scope: 'row' }, fact.label, fact.meaning ? el('span', { class: 'about', text: fact.meaning }) : null),
      el('td', {}, v(valueText(fact, fact.value)))));
    this.#facts.setAttribute('aria-label', facts.title);
    this.#facts.replaceChildren(el('h3', { text: facts.title }),
      el('table', {}, facts.meaning ? el('caption', { text: facts.meaning }) : null, el('tbody', {}, ...rows)));
  }

  // One measure's chart in words, for a screen reader.
  #describe(measure) {
    const latest = measureLatest(measure);
    const state = measureHealthy(measure, latest.value);
    const values = measure.points.map((point) => point.value);
    const range = rangeText(measure);
    if (isCheck(measure)) {
      const inside = values.filter((value) => value === 1).length;
      return `${measure.label} for ${this.#feed.symbol}: ${measureWords(measure, latest.value)} on ${longDate(latest.date)}. `
        + `${valueText(measure, 1)} on ${inside} of ${values.length} readings since ${longDate(measure.points[0].date)}.`;
    }
    return `${measure.label} for ${this.#feed.symbol}: ${valueText(measure, latest.value)} on ${longDate(latest.date)}`
      + `${state === null ? '' : state ? `, inside its healthy range (${range})` : `, outside its healthy range (${range})`}. `
      + `Between ${valueText(measure, Math.min(...values))} and ${valueText(measure, Math.max(...values))} since ${longDate(measure.points[0].date)}.`;
  }

  // Read every measure on one day (an index into the dates), or go back to the newest (null).
  #show(index) {
    if (!this.#feed || !this.#scale) return;
    const { x, scales } = this.#scale;
    for (const cursor of this.#cursors) cursor.replaceChildren();
    this.#picked = index;
    this.#feed.measures.forEach((_, m) => this.#fillValue(m, index === null ? null : this.#dates[index]));
    this.#dated(index === null ? null : this.#dates[index]);
    if (index === null) return this.#read.replaceChildren();
    const date = this.#dates[index];
    const at = px(x(date));
    const words = [`${shortDate(date)}: `];
    this.#feed.measures.forEach((measure, m) => {
      const { y, top, floor, values } = scales[m];
      this.#cursors[m].append(svg('line', { class: 'guide', x1: at, x2: at, y1: top, y2: floor }));
      if (!values.has(date)) return;
      const value = values.get(date);
      this.#cursors[m].append(svg('circle', { class: 'dot', cx: at, cy: px(y(value)), r: 3.5 }));
      if (words.length > 1) words.push(el('span', { class: 'why', text: ' · ' }));
      words.push(`${measure.label} `, el('b', { class: tone(measureHealthy(measure, value)), text: valueText(measure, value) }));
    });
    this.#read.replaceChildren(...words);
  }

  #point(event) {
    if (!this.#scale) return;
    const box = this.#charts.getBoundingClientRect();
    const { width, x } = this.#scale;
    const at = ((event.clientX - box.left) / box.width) * width;
    const dates = this.#dates;
    this.#show(dates.reduce((best, date, i) => (Math.abs(x(date) - at) < Math.abs(x(dates[best]) - at) ? i : best), 0));
  }

  #key(event) {
    if (!this.#feed) return;
    if (event.key === 'Escape') return this.#show(null);
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const last = this.#dates.length - 1;
    this.#show(this.#picked === null ? last : Math.min(last, Math.max(0, this.#picked + step)));
  }
}

if (!customElements.get('signal-health')) customElements.define('signal-health', SignalHealth);
