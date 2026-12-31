// <signal-moves provider="acme" symbol="SPY"></signal-moves>
// Draws a provider's moves feed: its one-day expected move for one symbol, set against what the price did.
// The line above the chart gives the coming session: the expected move, the range it makes around the last
// price, and how often the close has stayed inside it. The chart is one bar a day for what the price did,
// over the band that was expected for that day: grey where the close stayed inside, red where it broke out.
// Each fact is in sight once. Where the record is in line, the tile of the record gives its count, its bar and its
// share, and leaves the comparison to the table under the chart, which says it in a word; where it runs narrow or
// wide the tile keeps its line, which says so near the top. What a new feed can change (a number, a day, a count, a
// verdict) stands on a quiet box, by one rule (.slot); words that never change are plain. How to read the card, which
// never changes, is put away under the small (i) the card has, with what an expected move is: shut at first, and read
// once, by the eye and by a screen reader alike, when it is opened. What the range is and what the benchmark assumes
// is a caution: it stays in sight under the table.
//   compact   a small version for a card: no frame, no title, a shorter chart, no table
//   page-says   what the page's own head names for this view, set by the page before it points the view at a provider
//               (src/app.js): "provider", "symbol", or both. The view's line then keeps those words out of sight,
//               in their place, for a screen reader, and says the rest. Without it the view says all of it in sight.

import { loadMoves, movesDays, movesRecord, movesNext, movesVerdict, ONE_SIGMA_SHARE, yearlyRate, realizedVolatility, refreshDelay, shortDate, longDate, formatAsOf } from './feed.js';
import { drawModelLine } from './model-line.js';
import { resolveSource, pushed, RENEW_RETRY_MS } from './source.js';
import { BASE_CSS, el, errorBlock, refreshIssue, say, marked } from './styles.js';
import { kindName, kindWhat } from './kinds.js';
import { readMoves, amount, share } from './readings.js';
import { FIGURES_CSS, movesFigures, drawFigures } from './figures.js';
import { svg, px, ticks, monthText, stamper, dateRoom } from './chart.js';

const CSS = `
${BASE_CSS}
${FIGURES_CSS}
/* The one mark of what a new feed can change: a quiet box behind it. A dotted line is this site's sign for "press me", so
   nothing here has one. The words in the chart have no mark, and a table's cells are values by their place. The box is
   the same wherever it stands: it has no margin and is moved nowhere. A value stays on one line, so its box is
   never in two pieces. */
.slot { background: var(--_soft); border-radius: 3px; padding: 0 3px; white-space: nowrap; }
/* A comma, a colon or a bracket stands close to the value beside it: it goes over the room in the value's box, which stays.
   An opening bracket comes before its box, which would be drawn over it, so it has a place of its own on top. */
.stop { margin-left: -3px; }
.stop.open { margin: 0 -3px 0 0; position: relative; }
.figures .v { background: var(--_soft); border-radius: 3px; padding: 0 3px; }
/* A tile's value that holds fixed words too has the box behind its number alone. */
.figures .v.worded { background: none; border-radius: 0; padding: 0; }
.figures .n .slot, caption .slot, .why .slot { color: var(--_text); }
/* 44 pixels to press, by 44, measured from inside the button's line: the room is over the tile's own label and value,
   and over no other control. */
.figures .i::after { inset: -9px -15px -21px; }
.figures .info-line .more { display: block; margin-top: 4px; }
/* The one mark of what a new feed can change, where it stands among words that never do: a quiet tinted box behind the
   value, the same on every card. It is no underline, takes no press and no focus, and tells a screen reader nothing new.
   The value is one box: where the line has no room for it, the whole of it goes to the next line, and it is never cut in two. */
.sub .v { color: var(--_text); background: var(--_soft); border-radius: 3px; padding: 0 3px; white-space: nowrap; }
.read { font-size: 13px; min-height: 20px; margin: 0 0 6px; font-variant-numeric: tabular-nums; }
.read b { font-weight: 600; }
.read .big { font-size: 17px; font-weight: 650; }
.out, .why .slot.out { color: var(--_sell); }
.why { color: var(--_muted); }
.chart { border-radius: 6px; cursor: crosshair; touch-action: pan-y; }
.chart:focus-visible { outline: 2px solid var(--_focus); outline-offset: 2px; }
svg { display: block; width: 100%; height: auto; overflow: visible; font-variant-numeric: tabular-nums; }
.axis text { fill: var(--_muted); font-size: 11px; }
.axis line { stroke: var(--_line); }
.axis .zero { stroke: var(--_muted); }
.band { fill: rgba(var(--_buy-rgb), 0.13); }
.edge { fill: none; stroke: var(--_muted); stroke-width: 1; stroke-dasharray: 4 3; }
.next { fill: rgba(var(--_buy-rgb), 0.13); stroke: var(--_focus); stroke-width: 1.5; }
.axis .next-text { fill: var(--_text); font-weight: 600; }
.bar.in { fill: var(--_muted); opacity: 0.75; }
.bar.out { fill: var(--_sell); }
.bar.plain { fill: var(--_muted); opacity: 0.4; }
.guide { stroke: var(--_focus); stroke-width: 1; }
.tablewrap { margin-top: 12px; overflow-x: auto; }
table { border-collapse: collapse; font-size: 13px; font-variant-numeric: tabular-nums; width: 100%; max-width: 520px; }
caption { text-align: left; color: var(--_muted); font-size: 12px; padding-bottom: 4px; }
th, td { text-align: right; padding: 3px 0 3px 16px; border-top: 1px solid var(--_line); white-space: nowrap; }
th:first-child, td:first-child { text-align: left; padding-left: 0; }
tbody th { font-weight: 500; }
thead th { border-top: 0; color: var(--_muted); font-weight: 500; font-size: 12px; white-space: normal; vertical-align: bottom; }
.meaning { color: var(--_muted); font-size: 12px; margin: 10px 0 0; max-width: 78ch; }
.swatch { display: inline-block; width: 10px; height: 10px; border-radius: 2px; vertical-align: -1px; margin-right: 6px; background: var(--_muted); opacity: 0.75; }
.swatch.out { background: var(--_sell); opacity: 1; }
.swatch.band { background: rgba(var(--_buy-rgb), 0.3); opacity: 1; outline: 1px dashed var(--_muted); }
.foot { margin-top: 8px; }
@media (max-width: 640px) {
  :host(:not([compact])) { padding: 12px 12px; }
  th, td { padding-left: 10px; }
}
:host([compact]) { border: 0; border-radius: 0; padding: 0; background: transparent; }
:host([compact]) .head, :host([compact]) .tablewrap, :host([compact]) .foot, :host([compact]) .meaning { display: none; }
:host([compact]) .read { font-size: 12px; line-height: 1.4; min-height: 34px; margin-bottom: 2px; }
:host([compact]) .read .big { font-size: 14px; }
`;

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

const signed = (value) => `${value > 0 ? '+' : value < 0 ? '-' : ''}${amount(value)}`;
// An axis value: whole numbers are written without decimals.
const tickText = (value) => (value === 0 ? '0' : Number.isInteger(value) ? `${value > 0 ? '+' : '-'}${Math.abs(value).toLocaleString('en-US')}` : signed(value));
// A record against one standard deviation, in a few words, and the same in one word for the table.
const VERDICT = {
  'in line': ['in line with one standard deviation', 'In line'],
  narrow: ['runs narrow for one standard deviation', 'Narrow'],
  wide: ['runs wide for one standard deviation', 'Wide'],
};
const SHOULD = `${Math.round(ONE_SIGMA_SHARE * 100)}%`;
const mean = (values) => (values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null);
// How to read the card: the same for every provider and every day. With figures on show it is under their (i).
const HOW_TO_READ = 'Compare the next session’s expected range with how often past closes fell outside it.';
// What the range is and what the benchmark assumes: a caution on how far to trust the comparison. It is never folded.
const CAUTION = `The range is one standard deviation of the close-to-close move. The ${SHOULD} benchmark assumes a normal distribution.`;
/** Something a new feed can change, marked as such. */
const slot = (text, more = '') => el('span', { class: more ? `slot ${more}` : 'slot', text });
/** The same, where the value is heavier than the words about it. */
const strong = (text, more = '') => el('b', { class: more ? `slot ${more}` : 'slot', text });
/** A mark that stands right after a value: a comma, a colon, a closing bracket; or, `open`, the bracket right before one. */
const stop = (text, more = '') => el('span', { class: more ? `stop ${more}` : 'stop', text });
const quiet = (text) => el('span', { class: 'why', text });

export class SignalMoves extends HTMLElement {
  static observedAttributes = ['provider', 'providers', 'src', 'symbol', 'compact'];

  #root = this.attachShadow({ mode: 'open' });
  #title = el('h2', { class: 'title', text: kindName('moves') });
  #note = el('span', { class: 'sub' });
  #says = el('p', { class: 'says' });
  #figures = el('div', { class: 'figures', 'aria-hidden': 'true', hidden: '' }); // the sentence, drawn as labelled figures
  #read = el('div', { class: 'read', 'aria-live': 'polite' });
  #chart = el('div', { class: 'chart', tabindex: '0' });
  #table = el('div', { class: 'tablewrap' });
  #meaning = el('p', { class: 'meaning' });
  #foot = el('div', { class: 'foot' });
  #body = el('div');
  #feed = null;
  #days = []; // every day after the first, with its move and whether it stayed inside
  #next = null;
  #folded = false; // how to read the card is under the (i), and so not under the table
  #scale = null;
  #cursor = null;
  #picked = null; // a slot while it is being read: an index into the days, or one past them for the coming session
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
      el('div', { class: 'head' }, this.#title, el('span', { class: 'what', text: kindWhat('moves') }), this.#note),
      this.#body,
    );
    this.#chart.addEventListener('pointermove', (event) => this.#point(event));
    this.#chart.addEventListener('pointerdown', (event) => this.#point(event));
    // A finger leaves as it lifts, and as the page takes its move for a scroll. The line of the coming session is back
    // at once then: a tap or a scroll that starts on the chart must not leave an older day's numbers on show.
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
  // while the new one loads, and stays if that fails; nothing is fetched while the page is hidden,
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
      this.#body.replaceChildren(el('div', { class: 'state', text: 'Loading…' }));
    }
    try {
      if (!symbol) throw new Error('No symbol chosen. Set a "symbol" on this element.');
      const source = await resolveSource(this, 'moves');
      const feed = await loadMoves(source.template, symbol, source.base, source.live);
      if (request !== this.#request) return;
      this.#feed = feed;
      drawModelLine(this.#note, feed);
      this.#days = movesDays(feed);
      this.#next = movesNext(feed);
      sourceLine(this.#note, this, [{ is: feed.symbol === this.getAttribute('symbol') && 'symbol', text: feed.symbol }, { is: 'provider', text: source.name }, { lead: 'as of ', value: feed.asOf ? formatAsOf(feed.asOf) : '' }]);
      say(this.#says, readMoves(feed, { named: !this.hasAttribute('headed') }));
      // On every card but a small one the sentence is drawn as figures, and kept whole for a screen reader.
      drawFigures(this.#figures, this.hasAttribute('compact') ? null : this.#tiles(feed), this.#says);
      this.#mark();
      // The parts are put in only when they are not already there: taking out a part that holds the keyboard, the
      // (i) or the chart, drops the keyboard's place, even when the part is put straight back.
      const parts = [this.#says, this.#figures, this.#read, this.#chart, this.#table, this.#meaning, this.#foot];
      const body = this.#body.children;
      if (body.length !== parts.length || parts.some((part, at) => body[at] !== part)) this.#body.replaceChildren(...parts);
      this.#draw();
      refreshIssue(this.#body);
      this.dispatchEvent(new CustomEvent('ss-loaded', { detail: { kind: 'moves', feeds: [feed] } }));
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

  // The sentence's figures (movesFigures), each fact once: where the record is in line with one standard deviation, the
  // table under the chart says so, in a word, and the tile's bar shows it. The tile then keeps its count, its bar and
  // its share, and not the line that said the comparison again. Where the record runs narrow or wide, something is
  // wrong, and the tile keeps its line: it says so in words near the top of the card, where the bar alone would not.
  // With too few days to compare, the table has a dash there, and the tile keeps its line: it is the only place that
  // says so.
  #tiles(feed) {
    const figures = movesFigures(feed);
    const inLine = movesVerdict(movesRecord(movesDays(feed)))?.verdict === 'in line';
    return figures && figures.map((one) => (one.meter && inLine ? { ...one, note: undefined } : one));
  }

  // The figures as drawn, marked: the day the move is for and the count of days each stand on a box of their own, apart
  // from the fixed words beside them, and how to read the card is put under the (i), after what an expected move is.
  // It is there once: shut, nobody is given it, and open, the eye and a screen reader are given it alike. No copy of
  // it is kept out of sight. The figures are drawn anew with each feed, so this is done anew with each.
  // On a small card there are no figures: its sentence goes from sight where its one line says all of it, which is
  // where the record can be compared. With too few days, or none, the sentence says what the line does not, and stays.
  #mark() {
    const shown = !this.#figures.hidden;
    this.#folded = false;
    if (!shown) {
      const told = this.hasAttribute('compact') && movesVerdict(movesRecord(this.#days)) !== null;
      this.#says.className = told ? 'says sr' : 'says';
      return;
    }
    const split = (node, pattern) => {
      const found = node?.textContent.match(pattern);
      if (found) node.replaceChildren(...[found[1], slot(found[2]), found[3]].filter(Boolean));
      return Boolean(found);
    };
    for (const note of this.#figures.querySelectorAll('.n')) split(note, /^(for )(?!the coming session$)(.+)()$/);
    for (const value of this.#figures.querySelectorAll('.v')) {
      if (split(value, /^()(\d[\d,]* of \d[\d,]*)( past days?)$/)) value.classList.add('worded');
    }
    const line = this.#figures.querySelector('.info-line');
    const button = this.#figures.querySelector('button.i');
    if (!line || !button) return;
    line.append(el('span', { class: 'more', text: HOW_TO_READ }));
    this.#folded = true;
  }

  // What the line above the chart says when nothing is pointed at: the coming session, then the record.
  #summary() {
    const next = this.#next;
    const compact = this.hasAttribute('compact');
    const record = movesRecord(this.#days);
    // The whole card's sentence, over this line, gives the move, its range and its record. Under it the line
    // says only how large the move is: against the last price, and as a yearly rate beside what was realized.
    if (!compact) {
      const realized = realizedVolatility(this.#feed.days.map((one) => one.close));
      const rate = next ? yearlyRate(next.expected, next.last) : null;
      const size = next ? [strong(share(next.share)), ' of the last price, ', slot(amount(next.last))] : [];
      if (rate === null || realized === null) return size;
      return [...size, quiet(' · '), strong(share(rate, 1)), ' as a yearly rate',
        quiet(' · '), 'the last 20 days realized ', strong(share(realized, 1))];
    }
    // The small card: one line, which is all it has. Its sentence named the symbol, and is out of sight where this
    // line says the rest of it: so the line names the symbol too, unless the page has (headed). A screen reader is
    // given the sentence, whole, and so not the symbol a second time.
    const words = this.#says.classList.contains('sr') && !this.hasAttribute('headed')
      ? [el('span', { 'aria-hidden': 'true' }, this.#feed.symbol, quiet(' · '))] : [];
    if (next) {
      words.push(strong(`±${amount(next.expected)}`, 'big'),
        ...(next.date ? [' expected on ', slot(shortDate(next.date))] : [' expected in the coming session']),
        quiet(' · '), slot(amount(next.low)), ' to ', slot(amount(next.high)));
    } else {
      words.push(quiet('No expected move given for the coming session'));
    }
    if (record.judged) {
      words.push(quiet(' · '), 'inside on ',
        el('b', {}, slot(`${record.inside} of ${record.judged}`), ' days'), el('span', { class: 'why' }, ' ', stop('(', 'open'), slot(share(record.inside / record.judged, 0)), stop(')')));
      const judged = movesVerdict(record);
      if (judged) {
        words.push(quiet(' · '),
          strong(VERDICT[judged.verdict][1].toLowerCase(), judged.verdict === 'narrow' ? 'out' : ''),
          quiet(` against ${SHOULD}`));
      }
    }
    return words;
  }

  #draw() {
    const feed = this.#feed;
    const days = this.#days;
    const next = this.#next;
    const compact = this.hasAttribute('compact');
    const width = Math.max(220, Math.round(this.#chart.clientWidth) || 640);
    this.#width = Math.round(this.#chart.clientWidth);
    const left = 46;
    const right = 10;
    const top = 8;
    const bottom = 20;
    const height = (compact ? 84 : 190) + top + bottom;
    const floor = height - bottom;
    const slots = days.length + (next ? 1 : 0);
    // The coming session gets the room of three days, so that it can be found at a glance.
    const wide = next ? 3 : 0;
    const slot = (width - left - right) / Math.max(1, days.length + wide);
    const span = (index) => (next && index >= days.length ? slot * wide : slot);
    const x = (index) => left + slot * Math.min(index, days.length) + span(index) / 2;
    const sizes = [...days.flatMap((one) => [Math.abs(one.move), one.expected ?? 0]), next ? next.expected : 0];
    const reach = (Math.max(...sizes) || 1) * 1.08;
    const y = (value) => top + ((reach - value) / (reach * 2)) * (floor - top);

    const chart = svg('svg', { viewBox: `0 0 ${width} ${height}`, role: 'img', 'aria-label': this.#describe() });
    const axis = svg('g', { class: 'axis' });
    for (const tick of ticks(-reach, reach, compact ? 2 : 4)) {
      axis.append(svg('line', { class: tick === 0 ? 'zero' : null, x1: left, x2: width - right, y1: px(y(tick)), y2: px(y(tick)) }));
      axis.append(svg('text', { x: left - 6, y: px(y(tick)) + 4, 'text-anchor': 'end' }, tickText(tick)));
    }
    const stamp = stamper(axis, height - 5);
    if (next) {
      stamp(width - right, 'Next', 'end');
      axis.lastChild.setAttribute('class', 'next-text');
    }
    if (days.length) {
      // Each month begins at the left edge of its first day that has a move.
      const months = days.flatMap(({ date }, i) => (i && date.slice(0, 7) !== days[i - 1].date.slice(0, 7) ? [{ month: date.slice(0, 7), at: x(i) - slot / 2 }] : []));
      stamp(left, shortDate(days[0].date), 'start', dateRoom(months.map(({ at }) => at)));
      for (const { month, at } of months) {
        axis.append(svg('line', { x1: px(at), x2: px(at), y1: floor, y2: floor + 4 }));
        stamp(at, monthText(month, month.endsWith('-01')));
      }
    }

    // The band that was expected for each day: a step up and a step down around zero, wherever one was given.
    const marks = svg('g');
    let run = [];
    const flush = () => {
      if (!run.length) return;
      const upper = run.map(({ i, expected }) => `${px(x(i) - slot / 2)} ${px(y(expected))} L${px(x(i) + slot / 2)} ${px(y(expected))}`);
      const lower = [...run].reverse().map(({ i, expected }) => `${px(x(i) + slot / 2)} ${px(y(-expected))} L${px(x(i) - slot / 2)} ${px(y(-expected))}`);
      marks.append(svg('path', { class: 'band', d: `M${upper.join(' L')} L${lower.join(' L')} Z` }));
      marks.append(svg('path', { class: 'edge', d: `M${upper.join(' L')}` }), svg('path', { class: 'edge', d: `M${[...lower].reverse().map((part) => part.split(' L').reverse().join(' L')).join(' L')}` }));
      run = [];
    };
    days.forEach((one, i) => {
      if (one.expected === null) flush();
      else run.push({ i, expected: one.expected });
    });
    flush();
    if (next) {
      const from = x(days.length) - span(days.length) / 2 + 2;
      marks.append(svg('rect', { class: 'next', x: px(from), y: px(y(next.expected)), width: px(Math.max(2, span(days.length) - 3)), height: px(y(-next.expected) - y(next.expected)), rx: 2 }));
    }
    const bar = Math.max(1, Math.min(slot * 0.62, 9));
    days.forEach((one, i) => {
      const tone = one.inside === null ? 'plain' : one.inside ? 'in' : 'out';
      const from = Math.min(y(one.move), y(0));
      marks.append(svg('rect', { class: `bar ${tone}`, x: px(x(i) - bar / 2), y: px(from), width: px(bar), height: px(Math.max(1, Math.abs(y(one.move) - y(0)))) }));
    });

    this.#cursor = svg('g');
    chart.append(axis, marks, this.#cursor);
    this.#scale = { width, left, right, top, floor, slot, slots, x, span };
    this.#chart.replaceChildren(chart);
    this.#chart.setAttribute('aria-label', `${kindName('moves')} on ${feed.symbol} against what the price did. Use the left and right arrow keys to move between days.`);
    this.#picked = null;
    this.#read.style.minHeight = '';
    this.#read.replaceChildren(...this.#summary());
    this.#fillTable();
    // How to read the card, the same for every provider, then what the range is and what the benchmark assumes, then
    // the provider's own words on how it gets its number. Where the card has figures, how to read it is under their
    // (i). The caution is in sight on every card, as it was: it is never under the (i).
    const said = [this.#folded ? '' : HOW_TO_READ, CAUTION, feed.meaning || ''].filter(Boolean).join(' ');
    this.#meaning.replaceChildren(...marked(said));
    this.#foot.replaceChildren(
      el('span', {}, el('span', { class: 'swatch band' }), kindName('moves')),
      el('span', {}, el('span', { class: 'swatch' }), 'Closed inside'),
      el('span', {}, el('span', { class: 'swatch out' }), 'Closed outside'),
    );
  }

  // Under the chart: the record over the newest 20 days, the newest 60 and all of them.
  #fillTable() {
    const days = this.#days;
    const closes = this.#feed.days.map((one) => one.close);
    const judged = days.filter((one) => one.inside !== null);
    if (!judged.length) return this.#table.replaceChildren();
    const windows = [20, 60].filter((count) => count < judged.length).map((count) => [`Last ${count} days`, count]);
    windows.push([`All ${judged.length} days`, judged.length]);
    // One column for each stretch of days and one line for each measure, so the table fits a
    // phone and the yearly rates read one above the other.
    const columns = windows.map(([, count]) => {
      const taken = judged.slice(-count);
      const record = movesRecord(days, count);
      const realized = realizedVolatility(closes, count);
      return [
        `${record.inside} of ${record.judged}`,
        share(record.inside / record.judged, 0),
        movesVerdict(record) ? VERDICT[movesVerdict(record).verdict][1] : '–',
        `±${amount(mean(taken.map((one) => one.expected)))}`,
        amount(mean(taken.map((one) => Math.abs(one.move)))),
        share(mean(taken.map((one) => yearlyRate(one.expected, one.previous))), 1),
        realized === null ? '–' : share(realized, 1),
      ];
    });
    const measures = ['Closed inside', 'Share of days', `Against ${SHOULD}`, 'Average expected', 'Average move', 'Expected, yearly', 'Realized, yearly'];
    const rows = measures.map((text, index) => el('tr', {}, el('th', { scope: 'row', text }),
      ...columns.map((column) => el('td', { text: column[index] }))));
    const head = ['', ...windows.map(([label]) => label)].map((text) => el('th', { scope: 'col', text }));
    this.#table.replaceChildren(el('table', {},
      el('caption', {}, slot(longDate(judged[0].date)), ' to ', slot(longDate(judged[judged.length - 1].date))),
      el('thead', {}, el('tr', {}, ...head)), el('tbody', {}, ...rows)));
  }

  // The chart in words, for a screen reader.
  #describe() {
    const feed = this.#feed;
    const next = this.#next;
    const record = movesRecord(this.#days);
    return `${kindName('moves')} for ${feed.symbol}. `
      + (next ? `Plus or minus ${amount(next.expected)} ${next.date ? `on ${longDate(next.date)}` : 'in the coming session'}, from ${amount(next.low)} to ${amount(next.high)}. ` : '')
      + (record.judged ? `The close stayed inside the expected move on ${record.inside} of ${record.judged} days.` : '');
  }

  // Read one slot (a day, or the coming session after the last of them), or go back to the summary (null).
  #show(index) {
    if (!this.#feed || !this.#scale) return;
    const { x, top, floor, span } = this.#scale;
    this.#cursor.replaceChildren();
    this.#picked = index;
    if (index === null) {
      this.#read.style.minHeight = '';
      this.#read.replaceChildren(...this.#summary());
      return;
    }
    if (!this.#read.style.minHeight) this.#read.style.minHeight = `${this.#read.offsetHeight}px`;
    this.#cursor.append(svg('rect', { class: 'guide', fill: 'none', x: px(x(index) - span(index) / 2), y: top, width: px(Math.max(1, span(index))), height: floor - top }));
    if (index >= this.#days.length) {
      const next = this.#next;
      this.#read.replaceChildren(...(next.date ? [slot(shortDate(next.date)), stop(','), ' the'] : ['The']), ' coming session: expected ', strong(`±${amount(next.expected)}`),
        el('span', { class: 'why' }, ' · ', slot(share(next.share)), ' of ', slot(amount(next.last)), ' · '), slot(amount(next.low)), ' to ', slot(amount(next.high)));
      return;
    }
    const one = this.#days[index];
    const words = [slot(shortDate(one.date)), stop(':'), ' closed ', slot(amount(one.close)), stop(','), ' moved ', strong(signed(one.move)),
      el('span', { class: 'why' }, ' ', stop('(', 'open'), slot(`${one.move > 0 ? '+' : one.move < 0 ? '-' : ''}${share(Math.abs(one.move) / one.previous)}`), stop(')'))];
    if (one.expected === null) words.push(quiet(' · no expected move given'));
    else {
      words.push(quiet(' · '), 'expected ', slot(`±${amount(one.expected)}`), quiet(' · '),
        strong(one.inside ? 'inside' : 'outside', one.inside ? '' : 'out'));
    }
    this.#read.replaceChildren(...words);
  }

  #point(event) {
    if (!this.#scale) return;
    const box = this.#chart.getBoundingClientRect();
    const { width, left, slot, slots } = this.#scale;
    const at = ((event.clientX - box.left) / box.width) * width;
    this.#show(Math.min(slots - 1, Math.max(0, Math.floor((at - left) / slot))));
  }

  #key(event) {
    if (!this.#feed || !this.#scale) return;
    if (event.key === 'Escape') return this.#show(null);
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const last = this.#scale.slots - 1;
    this.#show(this.#picked === null ? last : Math.min(last, Math.max(0, this.#picked + step)));
  }
}

if (!customElements.get('signal-moves')) customElements.define('signal-moves', SignalMoves);
