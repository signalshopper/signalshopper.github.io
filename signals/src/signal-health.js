// <signal-health provider="acme" symbol="SPY"></signal-health>
// Draws a provider's health feed: how well its model is holding up on one symbol. Each measure (the model's
// pricing error, say) gets its own small chart over time, with the range the provider calls healthy shaded
// and the line turning red where it leaves that range. The charts share one time axis, so pointing at a
// day reads every measure on that day. A feed can also carry single readings of its own moment ("facts": how
// tonight's fit went, say), listed under the charts, and a notice, a sentence a reader should know before
// trusting the measures, shown over them. A measure can be a check, in range or out of range on each day: it is
// drawn as a strip of days in the two colours and as words, with no number and no scale.
//   compact   a small version for a card: no frame, no title, shorter charts, no table and no facts

import { loadHealth, measureHealthy, measureLatest, healthNow, isCheck, refreshDelay, shortDate, longDate, formatAsOf } from './feed.js';
import { drawModelLine } from './model-line.js';
import { resolveSource, pushed, RENEW_RETRY_MS } from './source.js';
import { BASE_CSS, el, errorBlock, refreshIssue, say } from './styles.js';
import { kindName, kindWhat } from './kinds.js';
import { readHealth, measureText as valueText, measureWords, rangeText } from './readings.js';
import { svg, px, day, ticks, monthsBetween, monthText, stamper, dateRoom } from './chart.js';

const CSS = `
${BASE_CSS}
.read { font-size: 13px; min-height: 20px; margin: 0 0 6px; font-variant-numeric: tabular-nums; }
.read b { font-weight: 600; }
.buy { color: var(--_buy); }
.sell { color: var(--_sell); }
.why { color: var(--_muted); }
.charts { border-radius: 6px; cursor: crosshair; touch-action: pan-y; }
.charts:focus-visible { outline: 2px solid var(--_focus); outline-offset: 2px; }
.measure + .measure { margin-top: 12px; }
.name { display: flex; align-items: baseline; gap: 4px 10px; flex-wrap: wrap; font-size: 13px; font-variant-numeric: tabular-nums; }
.name h3 { font-size: 13px; font-weight: 600; margin: 0; }
.chip { font-size: 12px; font-weight: 600; border-radius: 999px; padding: 0 8px; }
.chip.buy { background: rgba(var(--_buy-rgb), 0.16); }
.chip.sell { background: rgba(var(--_sell-rgb), 0.16); }
.meaning { color: var(--_muted); font-size: 12px; margin: 1px 0 2px; max-width: 78ch; }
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
.tablewrap { margin-top: 12px; overflow-x: auto; }
table { border-collapse: collapse; font-size: 13px; font-variant-numeric: tabular-nums; min-width: 100%; }
caption { text-align: left; color: var(--_muted); font-size: 12px; padding-bottom: 4px; }
th, td { text-align: right; padding: 3px 0 3px 16px; border-top: 1px solid var(--_line); white-space: nowrap; }
th:first-child, td:first-child { text-align: left; padding-left: 0; white-space: normal; }
.tablewrap th:last-child, .tablewrap td:last-child { white-space: normal; }
thead th { border-top: 0; color: var(--_muted); font-weight: 500; font-size: 12px; }
td.buy { color: var(--_buy); }
td.sell { color: var(--_sell); }
.swatch { display: inline-block; width: 12px; height: 0; vertical-align: 3px; margin-right: 6px; border-top: 2px solid var(--_buy); }
.swatch.out { border-top-color: var(--_sell); }
.swatch.dash { border-top: 1px dashed var(--_muted); }
.foot { margin-top: 8px; }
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
:host([compact]) .head, :host([compact]) .tablewrap, :host([compact]) .foot, :host([compact]) .meaning, :host([compact]) .chip, :host([compact]) .facts { display: none; }
:host([compact]) .notice { font-size: 12px; padding: 6px 8px; margin-bottom: 6px; }
:host([compact]) .read { font-size: 12px; line-height: 1.4; min-height: 34px; margin-bottom: 2px; }
:host([compact]) .name, :host([compact]) .name h3 { font-size: 12px; }
:host([compact]) .name .why { font-size: 11px; }
:host([compact]) .measure + .measure { margin-top: 6px; }
`;

const tone = (state) => (state === null ? '' : state ? 'buy' : 'sell');

export class SignalHealth extends HTMLElement {
  static observedAttributes = ['provider', 'providers', 'src', 'symbol', 'compact'];

  #root = this.attachShadow({ mode: 'open' });
  #title = el('h2', { class: 'title', text: kindName('health') });
  #note = el('span', { class: 'sub' });
  #says = el('p', { class: 'says' });
  #read = el('div', { class: 'read', 'aria-live': 'polite' });
  #notice = el('p', { class: 'notice', role: 'note', hidden: '' }); // the feed's own warning about itself, over the charts
  #facts = el('section', { class: 'facts', hidden: '' }); // single readings of the feed's own moment, under the charts
  #charts = el('div', { class: 'charts', tabindex: '0' });
  #table = el('div', { class: 'tablewrap' });
  #foot = el('div', { class: 'foot' });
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
  #outside = (event) => {
    if (event.pointerType === 'touch' && !event.composedPath().includes(this.#charts)) this.#show(null);
  };
  #sizes = new ResizeObserver(() => {
    const width = Math.round(this.#charts.clientWidth);
    if (this.#feed && width && width !== this.#width) this.#draw();
  });

  constructor() {
    super();
    this.#root.append(
      el('style', { text: CSS }),
      el('div', { class: 'head' }, this.#title, el('span', { class: 'what', text: kindWhat('health') }), this.#note),
      this.#body,
    );
    this.#charts.addEventListener('pointermove', (event) => this.#point(event));
    this.#charts.addEventListener('pointerdown', (event) => this.#point(event));
    // A finger leaves as soon as it lifts, so a tapped reading stays until the next tap elsewhere.
    this.#charts.addEventListener('pointerleave', (event) => {
      if (event.pointerType !== 'touch') this.#show(null);
    });
    this.#charts.addEventListener('blur', () => this.#show(null));
    this.#charts.addEventListener('keydown', (event) => this.#key(event));
  }

  connectedCallback() {
    this.#sizes.observe(this.#charts);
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

  // A feed that gives "refreshSeconds" is read again after that long. The charts on screen stay up
  // while the new ones load, and stay if that fails; nothing is fetched while the page is hidden,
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
      const source = await resolveSource(this, 'health');
      const feed = await loadHealth(source.template, symbol, source.base, source.live);
      if (request !== this.#request) return;
      this.#feed = feed;
      drawModelLine(this.#note, feed);
      this.#dates = [...new Set(feed.measures.flatMap((measure) => measure.points.map((point) => point.date)))].sort();
      this.#note.textContent = [feed.symbol, source.name, feed.asOf ? `as of ${formatAsOf(feed.asOf)}` : ''].filter(Boolean).join(' · ');
      say(this.#says, readHealth(feed, { named: !this.hasAttribute('headed') }));
      this.#body.replaceChildren(this.#says, this.#notice, this.#read, this.#charts, this.#facts, this.#table, this.#foot);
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

  // What the line above the charts says when nothing is pointed at: whether the model is inside its healthy ranges now.
  #summary() {
    const feed = this.#feed;
    // The whole card's sentence, over this line, says which measures are inside their ranges and which are
    // not. The line is then left for the day that is pointed at.
    if (!this.hasAttribute('compact')) return [];
    const { judged, healthy } = healthNow(feed);
    const newest = this.#dates[this.#dates.length - 1];
    if (!judged) return [`${feed.measures.length} measure${feed.measures.length === 1 ? '' : 's'}, newest reading ${shortDate(newest)}`];
    if (healthy === judged) {
      const which = judged === 1 ? 'the measure is' : judged === 2 ? 'both measures are' : `all ${judged} measures are`;
      return [el('b', { class: 'buy', text: 'Healthy' }), ` · ${which} inside the healthy range on ${shortDate(newest)}`];
    }
    const out = feed.measures.filter((measure) => measureHealthy(measure, measureLatest(measure).value) === false);
    return [el('b', { class: 'sell', text: `${out.length} of ${judged} outside the healthy range` }),
      ` · ${out.map((measure) => `${measure.label} ${measureWords(measure, measureLatest(measure).value)}${rangeText(measure) ? `, healthy ${rangeText(measure)}` : ''}`).join(' · ')}`];
  }

  #draw() {
    const feed = this.#feed;
    const compact = this.hasAttribute('compact');
    const width = Math.max(220, Math.round(this.#charts.clientWidth) || 640);
    this.#width = Math.round(this.#charts.clientWidth);
    const left = 46;
    const right = 14;
    const top = 6;
    const dates = this.#dates;
    const start = day(dates[0]);
    const span = day(dates[dates.length - 1]) - start || 1;
    const x = (date) => left + ((day(date) - start) / span) * (width - left - right);
    const months = monthsBetween(dates[0].slice(0, 7), dates[dates.length - 1].slice(0, 7)).filter((month) => day(`${month}-01`) >= start);

    this.#cursors = [];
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
      // The provider's limits are named on the axis, and a round value that would sit on top of one is left out.
      const limits = [below, above].filter((limit) => limit !== undefined);
      for (const tick of check ? [] : ticks(low, high, compact ? 2 : 3)) {
        axis.append(svg('line', { x1: left, x2: width - right, y1: px(y(tick)), y2: px(y(tick)) }));
        if (limits.some((limit) => Math.abs(y(limit) - y(tick)) < 13)) continue;
        axis.append(svg('text', { x: left - 6, y: px(y(tick)) + 4, 'text-anchor': 'end' }, valueText({ valueFormat: measure.valueFormat }, tick)));
      }
      for (const limit of limits) axis.append(svg('text', { class: 'limit-text', x: left - 6, y: px(y(limit)) + 4, 'text-anchor': 'end' }, valueText({ valueFormat: measure.valueFormat }, limit)));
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
        el('div', { class: 'name' }, el('h3', { text: measure.label }), el('b', { class: tone(state), text: valueText(measure, latest.value) }),
          state === null || check ? null : el('span', { class: `chip ${tone(state)}`, text: state ? 'Healthy' : 'Outside its range' }),
          ranged ? el('span', { class: 'why', text: `healthy ${rangeText(measure)}` }) : null),
        measure.meaning ? el('p', { class: 'meaning', text: measure.meaning }) : null,
        chart);
    });
    this.#scale = { width, left, right, x, scales };
    this.#charts.replaceChildren(...blocks);
    this.#charts.setAttribute('aria-label', `${kindName('health')} for ${feed.symbol}: how the model is holding up. Use the left and right arrow keys to move between days.`);
    this.#picked = null;
    this.#read.style.minHeight = '';
    this.#read.replaceChildren(...this.#summary());
    // What the provider says a reader should know before trusting these measures. It is shown on the small card too.
    this.#notice.textContent = feed.notice || '';
    this.#notice.hidden = !feed.notice;
    this.#fillFacts();
    this.#fillTable();

    const ranged = feed.measures.some((measure) => rangeText(measure));
    this.#foot.replaceChildren(...(ranged ? [
      el('span', {}, el('span', { class: 'swatch' }), 'Inside the healthy range'),
      el('span', {}, el('span', { class: 'swatch out' }), 'Outside'),
      el('span', {}, el('span', { class: 'swatch dash' }), 'The provider’s limit'),
    ] : []));
    this.#foot.hidden = compact || !ranged;
  }

  // Under the charts: the feed's single readings of its own moment, each with its value and what it is. They are
  // not judged and have no chart: a reading with a healthy range, or a past, is a measure.
  #fillFacts() {
    const facts = this.#feed.facts;
    this.#facts.hidden = !facts;
    if (!facts) return this.#facts.replaceChildren();
    const rows = facts.items.map((fact) => el('tr', {},
      el('th', { scope: 'row' }, fact.label, fact.meaning ? el('span', { class: 'about', text: fact.meaning }) : null),
      el('td', { text: valueText(fact, fact.value) })));
    this.#facts.setAttribute('aria-label', facts.title);
    this.#facts.replaceChildren(el('h3', { text: facts.title }),
      el('table', {}, facts.meaning ? el('caption', { text: facts.meaning }) : null, el('tbody', {}, ...rows)));
  }

  // Under the facts: each measure's newest reading, its healthy range, and how often it has been inside it.
  #fillTable() {
    const feed = this.#feed;
    const rows = feed.measures.map((measure) => {
      const latest = measureLatest(measure);
      const state = measureHealthy(measure, latest.value);
      const inside = measure.points.filter((point) => measureHealthy(measure, point.value)).length;
      return el('tr', {}, el('th', { scope: 'row', text: measure.label }),
        el('td', { class: tone(state), text: valueText(measure, latest.value) }),
        el('td', { text: rangeText(measure) || '–' }),
        el('td', { text: state === null ? '–' : `${inside} of ${measure.points.length} readings` }));
    });
    const head = ['Measure', 'Newest', 'Healthy', 'Inside the range'].map((text) => el('th', { scope: 'col', text }));
    this.#table.replaceChildren(el('table', {},
      el('caption', { text: `${longDate(this.#dates[0])} to ${longDate(this.#dates[this.#dates.length - 1])}` }),
      el('thead', {}, el('tr', {}, ...head)), el('tbody', {}, ...rows)));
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

  // Read every measure on one day (an index into the dates), or go back to the summary (null).
  #show(index) {
    if (!this.#feed || !this.#scale) return;
    const { x, scales } = this.#scale;
    for (const cursor of this.#cursors) cursor.replaceChildren();
    this.#picked = index;
    if (index === null) {
      this.#read.style.minHeight = '';
      this.#read.replaceChildren(...this.#summary());
      return;
    }
    if (!this.#read.style.minHeight) this.#read.style.minHeight = `${this.#read.offsetHeight}px`;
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
