// <signal-heatmap provider="acme" symbol="SPY" panel="all"></signal-heatmap>
// Shows a provider's grid feed as a heat map: rows by columns (strike by expiry for options),
// green where the value is positive and red where it is negative.
//   panel="all"    every panel next to each other (calls beside puts), rows lined up
//   panel="call"   one panel with a switch; without the attribute the first panel shows
//   fill           stretch the rows to the height the page gives the element
//   float          on a narrow or touch screen, pin the detail of the chosen cell to the top of the window,
//                  and let a finger slide across the cells to read them one after another
//   compact        a small version for a card: no frame, no title, short rows
//
// The detail of the cell under the pointer (or of the selected cell) is shown in the title line.

import { loadGrid, refreshDelay, shortDate, longDate, formatMoney, formatValue, formatAsOf } from './feed.js';
import { resolveSource } from './source.js';
import { BASE_CSS, el, errorBlock } from './styles.js';

const CSS = `
${BASE_CSS}
.head { flex-wrap: nowrap; min-height: 22px; }
.head .title, .head .sub { flex: none; }
.read { flex: 1; min-width: 0; font-size: 13px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.read.idle { color: var(--_muted); }
.d-name { font-weight: 600; }
.d-tone.buy { color: var(--_buy); }
.d-tone.sell { color: var(--_sell); }
.d-part + .d-part::before { content: " · "; color: var(--_muted); font-weight: 400; }
.body { min-height: 0; }
.panels { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 260px), 1fr)); gap: 12px 28px; }
.panel { min-width: 0; display: flex; flex-direction: column; }
.panel h3 { margin: 0 0 2px; font-size: 13px; font-weight: 600; }
.wrap { overflow: auto; padding: 2px; }
.grid { display: grid; gap: 2px; font-size: 12px; font-variant-numeric: tabular-nums; min-width: min-content; grid-auto-rows: 20px; }
.lab { color: var(--_muted); white-space: nowrap; display: flex; align-items: center; padding-right: 4px; }
.col { justify-content: center; padding: 0 2px; }
.col.last { justify-content: flex-end; padding-right: 0; }
.corner { font-size: 11px; }
.cell { min-width: 26px; border: 0; padding: 0; border-radius: 3px; cursor: pointer; background: var(--_soft); font: inherit; }
.cell.none { background: transparent; border: 1px dashed var(--_line); cursor: default; }
.cell[aria-pressed="true"] { outline: 2px solid var(--_text); outline-offset: 0; }
.cell.hot { outline: 2px solid var(--_focus); outline-offset: 0; }
.swatch { display: inline-block; width: 12px; height: 12px; border-radius: 3px; vertical-align: -2px; margin-right: 6px; }
.foot { margin-top: 6px; }

.float {
  position: fixed; top: 0; left: 0; right: 0; z-index: 1000;
  display: none; align-items: flex-start; gap: 8px;
  padding: calc(8px + env(safe-area-inset-top, 0px)) 12px 8px;
  background: var(--_bg); color: var(--_text);
  border-bottom: 1px solid var(--_line); box-shadow: 0 4px 14px rgba(0, 0, 0, 0.3);
  font-size: 13px; line-height: 1.35;
}
.float .f-text { flex: 1; min-width: 0; }
.float .d-name { display: block; font-size: 14px; }
.float .d-name + .d-part::before { content: none; }
.float button { flex: none; font: inherit; font-size: 20px; line-height: 1; color: var(--_muted); background: transparent; border: 0; padding: 2px 8px; cursor: pointer; }
/* The pinned bar is for screens that scroll under a finger: narrow ones, and phones held sideways. */
@media (max-width: 700px), (hover: none) and (pointer: coarse) {
  :host([float]) .float.on { display: flex; }
  :host([float]) .grid { touch-action: pan-y; }
}
@media (max-width: 700px) {
  :host(:not([compact])) { padding: 12px 12px; }
  .head { flex-wrap: wrap; }
  .read { flex-basis: 100%; white-space: normal; min-height: 2.7em; }
  .col { font-size: 10px; }
  /* Rows a finger can hit, at their own height: a phone page scrolls, so there is no height to fill. */
  :host(:not([compact])) .grid, :host([fill]:not([compact])) .grid { height: auto; grid-auto-rows: 24px; }
  :host([fill]) .panels { grid-auto-rows: auto; }
}

:host([fill]) { display: flex; flex-direction: column; min-height: 0; }
:host([fill]) .body { flex: 1; display: flex; flex-direction: column; }
:host([fill]) .panels { flex: 1; min-height: 0; grid-auto-rows: minmax(0, 1fr); }
:host([fill]) .panel { min-height: 0; }
:host([fill]) .wrap { flex: 1; min-height: 0; }
:host([fill]) .grid { height: 100%; grid-auto-rows: minmax(12px, 1fr); }

:host([compact]) { border: 0; border-radius: 0; padding: 0; background: transparent; }
:host([compact]) .title, :host([compact]) .sub, :host([compact]) .source { display: none; }
:host([compact]) .head { flex-wrap: wrap; min-height: 36px; align-items: flex-start; margin-bottom: 4px; }
:host([compact]) .read { flex-basis: 100%; white-space: normal; font-size: 12px; line-height: 1.4; }
:host([compact]) .panels { grid-template-columns: repeat(auto-fit, minmax(min(100%, 130px), 1fr)); gap: 8px 10px; }
:host([compact]) .panel h3 { font-size: 12px; }
:host([compact]) .grid { grid-auto-rows: 11px; font-size: 10px; gap: 1px; }
:host([compact]) .cell { min-width: 12px; border-radius: 2px; }
:host([compact]) .foot { font-size: 11px; gap: 4px 10px; }
`;

const DEFAULT_LEGEND = { positive: 'Model above market', negative: 'Model below market' };
const sameRow = (a, b) => String(a) === String(b);
const canHover = () => typeof matchMedia !== 'function' || matchMedia('(hover: hover)').matches;
const prompt = () => (canHover() ? 'Hover or select a cell for the detail' : 'Tap a cell for the detail');

export class SignalHeatmap extends HTMLElement {
  static observedAttributes = ['provider', 'providers', 'src', 'symbol', 'panel'];

  #root = this.attachShadow({ mode: 'open' });
  #seg = el('span', { class: 'seg', role: 'group', 'aria-label': 'Panel' });
  #symbol = el('span', { class: 'sub' });
  #read = el('span', { class: 'read idle', 'aria-live': 'polite', text: prompt() });
  #body = el('div', { class: 'body' });
  #foot = el('div', { class: 'foot' });
  #floatText = el('div', { class: 'f-text' });
  #float = el('div', { class: 'float', role: 'status' });
  #info = new WeakMap(); // cell -> { panel, r, c, value, detail }
  #feed = null;
  #providerName = '';
  #selected = null; // { key, r, c }: panel key and indexes into that panel's rows and the feed's columns
  #pending = null;
  #hot = null; // the cell a sliding finger is on
  #slidAt = 0;
  #loadedKey = '';
  #request = 0;
  #queued = false;
  #timer = 0;

  constructor() {
    super();
    const close = el('button', { type: 'button', 'aria-label': 'Close detail' }, el('span', { 'aria-hidden': 'true', text: '×' }));
    close.addEventListener('click', () => this.#clear());
    this.#float.append(this.#floatText, close);
    this.#root.append(
      el('style', { text: CSS }),
      el('div', { class: 'head' },
        el('h2', { class: 'title', text: 'Heat map' }),
        this.#symbol,
        this.#read,
        this.#seg),
      this.#body,
      this.#foot,
      this.#float,
    );
  }

  connectedCallback() { this.#schedule(); }
  disconnectedCallback() { clearTimeout(this.#timer); }
  attributeChangedCallback() { if (this.isConnected) this.#schedule(); }

  // A feed that gives "refreshSeconds" is read again after that long. The grid on screen stays up
  // while the new one loads, and stays if the new one fails; nothing is fetched while the page is hidden.
  #again(key, delay) {
    clearTimeout(this.#timer);
    if (delay) this.#timer = setTimeout(() => (document.hidden ? this.#again(key, delay) : this.#load(key, delay)), delay);
  }

  /** Load again from the same feed. */
  refresh() {
    this.#loadedKey = '';
    this.#schedule();
  }

  /**
   * Select the cell for a panel, row and column, for example { panel: "call", row: 390, column: "2023-01-05" }.
   * Without a panel the first one is used. If the feed is still loading, the cell is selected when it
   * arrives. An unknown cell is ignored.
   */
  highlight(target) {
    this.#pending = target;
    if (this.#feed && !this.#queued) this.#applyPending(true);
  }

  #schedule() {
    if (this.#queued) return;
    this.#queued = true;
    queueMicrotask(() => {
      this.#queued = false;
      this.#update();
    });
  }

  // Changing only the panel redraws from the feed already loaded; anything else fetches again.
  #update() {
    const key = ['provider', 'providers', 'src', 'symbol'].map((name) => this.getAttribute(name) ?? '').join('|');
    if (key === this.#loadedKey && this.#feed) {
      this.#applyPending(false);
      this.#render();
    } else {
      this.#load(key);
    }
  }

  async #load(key, quiet = 0) {
    const request = ++this.#request;
    clearTimeout(this.#timer);
    const symbol = this.getAttribute('symbol') || '';
    if (!quiet) {
      this.#feed = null;
      this.#selected = null;
      this.#symbol.textContent = symbol;
      this.#seg.replaceChildren();
      this.#foot.replaceChildren();
      this.#show(null);
      this.#body.replaceChildren(el('div', { class: 'state', text: 'Loading…' }));
    }
    try {
      if (!symbol) throw Object.assign(new Error('No symbol chosen. Set a "symbol" on this element.'), { details: [] });
      const source = await resolveSource(this, 'grid');
      const feed = await loadGrid(source.template, symbol, source.base);
      if (request !== this.#request) return;
      // A quiet reload keeps the selected cell, found again by its labels in case rows or columns moved.
      const old = this.#feed;
      const held = this.#selected && old?.panels.find((p) => p.key === this.#selected.key);
      let kept = null;
      if (held) {
        const panel = feed.panels.find((p) => p.key === held.key);
        const r = panel ? panel.rows.findIndex((row) => sameRow(row, held.rows[this.#selected.r])) : -1;
        const c = feed.columns.indexOf(old.columns[this.#selected.c]);
        if (r >= 0 && c >= 0) kept = { key: panel.key, r, c };
      }
      this.#selected = kept;
      this.#feed = feed;
      this.#providerName = source.name;
      this.#loadedKey = key;
      this.#applyPending(false);
      this.#render();
      this.dispatchEvent(new CustomEvent('ss-loaded', { detail: { kind: 'grid', feed } }));
      this.#again(key, refreshDelay([feed]));
    } catch (error) {
      if (request !== this.#request) return;
      if (quiet) return this.#again(key, quiet);
      this.#loadedKey = '';
      this.#body.replaceChildren(errorBlock(error));
    }
  }

  #applyPending(redraw) {
    const target = this.#pending;
    if (!target || !this.#feed) return;
    this.#pending = null;
    const panels = this.#feed.panels;
    const panel = target.panel === undefined || target.panel === null ? panels[0] : panels.find((p) => p.key === target.panel);
    const r = panel ? panel.rows.findIndex((row) => sameRow(row, target.row)) : -1;
    const c = this.#feed.columns.indexOf(target.column);
    if (r < 0 || c < 0) return;
    this.#selected = { key: panel.key, r, c };
    if (this.getAttribute('panel') !== 'all' && this.#shown()[0] !== panel) {
      this.setAttribute('panel', panel.key); // triggers its own redraw
    } else if (redraw) {
      this.#render();
    }
  }

  #shown() {
    const wanted = this.getAttribute('panel');
    if (wanted === 'all') return this.#feed.panels;
    return [this.#feed.panels.find((p) => p.key === wanted) || this.#feed.panels[0]];
  }

  #render() {
    const feed = this.#feed;
    const shown = this.#shown();
    const all = this.getAttribute('panel') === 'all';
    const legend = feed.legend || DEFAULT_LEGEND;
    this.#symbol.textContent = feed.symbol;

    // Panel switch (Calls / Puts). Not needed when every panel is on screen or there is only one.
    this.#seg.replaceChildren();
    this.#seg.hidden = all || feed.panels.length < 2;
    for (const p of feed.panels) {
      const button = el('button', { type: 'button', text: p.label, 'aria-pressed': String(p === shown[0]) });
      button.addEventListener('click', () => this.setAttribute('panel', p.key));
      this.#seg.append(button);
    }

    // Numeric rows (strikes) read highest at the top, like an option chain. When several panels are
    // shown they share one list of rows, so the same strike sits on the same line in each.
    const numeric = shown.every((p) => p.rows.every((row) => typeof row === 'number'));
    const shared = numeric ? [...new Set(shown.flatMap((p) => p.rows))].sort((a, b) => b - a) : null;

    const allCells = [];
    const blocks = shown.map((panel) => {
      const grid = this.#grid(panel, shared || panel.rows, allCells);
      const block = el('div', { class: 'panel' });
      if (shown.length > 1) block.append(el('h3', { text: panel.label }));
      block.append(el('div', { class: 'wrap' }, grid));
      return block;
    });

    const start = allCells.find((cell) => cell.getAttribute('aria-pressed') === 'true') || allCells.find((cell) => !cell.classList.contains('none'));
    if (start) start.tabIndex = 0;
    const panels = el('div', { class: 'panels' }, ...blocks);
    panels.addEventListener('mouseleave', () => this.#show(this.#selectedDetail()));
    panels.addEventListener('pointermove', (event) => this.#slide(event));
    panels.addEventListener('pointerup', (event) => this.#slideEnd(event));
    panels.addEventListener('pointercancel', () => this.#cool());
    this.#body.replaceChildren(panels);
    this.#show(this.#selectedDetail());

    const swatch = (rgb, label) => el('span', {},
      el('span', { class: 'swatch', style: `background: rgba(var(${rgb}), 0.85)` }), label);
    const source = [this.#providerName, feed.asOf ? `as of ${formatAsOf(feed.asOf)}` : ''].filter(Boolean).join(' · ');
    this.#foot.replaceChildren(
      swatch('--_buy-rgb', legend.positive), swatch('--_sell-rgb', legend.negative),
      el('span', { class: 'grow' }), el('span', { class: 'source', text: source }));
  }

  #grid(panel, labels, allCells) {
    const feed = this.#feed;
    const compact = this.hasAttribute('compact');
    // Each sign is scaled against the panel's own largest value, so a panel that is mostly one colour still shows detail.
    let maxPos = 0;
    let maxNeg = 0;
    for (const line of panel.values) {
      for (const v of line) {
        if (v > 0) maxPos = Math.max(maxPos, v);
        if (v < 0) maxNeg = Math.max(maxNeg, -v);
      }
    }

    const every = compact ? Math.ceil(feed.columns.length / 7) : 1;
    const grid = el('div', { class: 'grid', role: 'grid', 'aria-label': `${feed.symbol} ${panel.label}` });
    grid.style.gridTemplateColumns = `max-content repeat(${feed.columns.length}, minmax(${compact ? 12 : 26}px, 1fr))`;
    grid.append(el('div', { role: 'row', style: 'display: contents' },
      el('div', { class: 'lab corner', role: 'columnheader', text: feed.rowLabel || '' }),
      // In a card there is no room for a label over every narrow column, so only every second or third is written out.
      ...feed.columns.map((c, i) => el('div', {
        class: every > 1 && i === feed.columns.length - 1 ? 'lab col last' : 'lab col', role: 'columnheader', title: longDate(c), 'aria-label': longDate(c), text: i % every === 0 ? shortDate(c) : '',
      }))));

    const cells = [];
    labels.forEach((label, line) => {
      const r = panel.rows.findIndex((row) => sameRow(row, label));
      const row = el('div', { role: 'row', style: 'display: contents' }, el('div', { class: 'lab', role: 'rowheader', text: String(label) }));
      cells.push([]);
      feed.columns.forEach((column, c) => {
        const value = r < 0 ? null : panel.values[r][c];
        const detail = this.#detail(panel, label, r, c);
        const cell = el('button', { type: 'button', class: 'cell', role: 'gridcell', 'aria-label': detail.text, tabindex: '-1' });
        if (value === null) {
          cell.classList.add('none');
        } else if (value > 0) {
          cell.style.background = `rgba(var(--_buy-rgb), ${(0.12 + 0.88 * (value / maxPos)).toFixed(2)})`;
        } else if (value < 0) {
          cell.style.background = `rgba(var(--_sell-rgb), ${(0.12 + 0.88 * (-value / maxNeg)).toFixed(2)})`;
        }
        const selected = this.#selected;
        cell.setAttribute('aria-pressed', String(Boolean(selected && selected.key === panel.key && selected.r === r && selected.c === c)));
        this.#info.set(cell, { panel, r, c, value, detail });
        cell.addEventListener('mouseenter', () => this.#show(detail));
        cell.addEventListener('focus', () => this.#show(detail));
        cell.addEventListener('click', () => {
          if (value !== null && performance.now() - this.#slidAt > 400) this.#select(panel, r, c, cell);
        });
        cell.addEventListener('keydown', (event) => this.#move(event, cells, line, c));
        cells[line].push(cell);
        allCells.push(cell);
        row.append(cell);
      });
      grid.append(row);
    });
    return grid;
  }

  /**
   * The detail for one cell, in parts, so it can be laid out in the title line and in the floating bar:
   *   name    "SPY 390 call, Jan 5"
   *   tone    "buy" or "sell" (the colour of the cell), or "" for none
   *   label   what that colour means, from the feed's legend
   *   value   "gap -98%"
   *   prices  "market $0.26, model $0.01", when the feed gives them
   *   text    all of it on one line
   */
  #detail(panel, rowLabel, r, c) {
    const feed = this.#feed;
    const kind = feed.panels.length > 1 ? ` ${panel.label.toLowerCase().replace(/s$/, '')}` : '';
    const subject = typeof rowLabel === 'number' ? `${feed.symbol} ${rowLabel}${kind}` : `${rowLabel}${kind}`;
    const detail = { name: `${subject}, ${shortDate(feed.columns[c])}`, tone: '', label: '', value: '', prices: '' };
    const value = r < 0 ? null : panel.values[r][c];
    if (value === null) {
      detail.label = 'No value';
    } else {
      const legend = feed.legend || DEFAULT_LEGEND;
      detail.tone = value > 0 ? 'buy' : value < 0 ? 'sell' : '';
      detail.label = value > 0 ? legend.positive : value < 0 ? legend.negative : 'Neutral';
      detail.value = `${feed.valueName || 'gap'} ${formatValue(value, feed.valueFormat, feed.valueUnit)}`;
      const market = panel.market?.[r]?.[c];
      const model = panel.model?.[r]?.[c];
      if (typeof market === 'number' && typeof model === 'number') detail.prices = `market ${formatMoney(market)}, model ${formatMoney(model)}`;
    }
    detail.text = [detail.name, detail.label, detail.value, detail.prices].filter(Boolean).join(' · ');
    return detail;
  }

  // Put a detail in the title line and in the bar that a narrow screen pins to the top of the window.
  #show(detail) {
    const parts = (d) => [
      el('span', { class: 'd-part d-name', text: d.name }),
      el('span', { class: `d-part d-tone ${d.tone}`, text: d.label }),
      d.value ? el('span', { class: 'd-part', text: d.value }) : null,
      d.prices ? el('span', { class: 'd-part', text: d.prices }) : null,
    ].filter(Boolean);
    this.#read.classList.toggle('idle', !detail);
    if (detail) {
      this.#read.replaceChildren(...parts(detail));
      this.#read.title = detail.text;
      this.#floatText.replaceChildren(...parts(detail));
    } else {
      this.#read.textContent = prompt();
      this.#read.removeAttribute('title');
    }
    this.#float.classList.toggle('on', Boolean(detail));
  }

  #selectedDetail() {
    const selected = this.#selected;
    const panel = selected && this.#feed?.panels.find((p) => p.key === selected.key);
    return panel ? this.#detail(panel, panel.rows[selected.r], selected.r, selected.c) : null;
  }

  #select(panel, r, c, cell) {
    const feed = this.#feed;
    const selected = this.#selected;
    const again = selected && selected.key === panel.key && selected.r === r && selected.c === c;
    this.#root.querySelectorAll('.cell[aria-pressed="true"]').forEach((other) => other.setAttribute('aria-pressed', 'false'));
    this.#selected = again ? null : { key: panel.key, r, c };
    cell.setAttribute('aria-pressed', String(!again));
    // Choosing the selected cell again lets go of it. With a mouse the pointer is still on it, so its detail stays.
    this.#show(again && !canHover() ? null : this.#detail(panel, panel.rows[r], r, c));
    if (again) return;
    this.dispatchEvent(new CustomEvent('ss-select', {
      bubbles: true,
      composed: true,
      detail: {
        symbol: feed.symbol, panel: panel.key, row: panel.rows[r], column: feed.columns[c],
        value: panel.values[r][c], market: panel.market?.[r]?.[c] ?? null, model: panel.model?.[r]?.[c] ?? null,
      },
    }));
  }

  #clear() {
    this.#selected = null;
    this.#root.querySelectorAll('.cell[aria-pressed="true"]').forEach((cell) => cell.setAttribute('aria-pressed', 'false'));
    this.#show(null);
  }

  // A finger sliding across the cells shows each one's detail as it passes, and selects the cell it lifts from.
  #slide(event) {
    if (event.pointerType !== 'touch') return;
    const cell = this.#root.elementFromPoint(event.clientX, event.clientY);
    const info = this.#info.get(cell);
    if (!info || cell === this.#hot) return;
    this.#cool();
    this.#hot = cell;
    cell.classList.add('hot');
    this.#show(info.detail);
  }

  #slideEnd(event) {
    const cell = this.#hot;
    this.#cool();
    if (event.pointerType !== 'touch' || !cell) return;
    const info = this.#info.get(cell);
    this.#slidAt = performance.now(); // the tap that may follow belongs to this slide
    if (info.value === null) {
      this.#show(this.#selectedDetail());
    } else if (cell.getAttribute('aria-pressed') !== 'true') {
      this.#select(info.panel, info.r, info.c, cell);
    }
  }

  #cool() {
    this.#hot?.classList.remove('hot');
    this.#hot = null;
  }

  // Arrow keys move between cells; only one cell is in the tab order at a time.
  #move(event, cells, line, c) {
    const step = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[event.key];
    if (!step) return;
    const next = cells[line + step[0]]?.[c + step[1]];
    if (!next) return;
    event.preventDefault();
    cells[line][c].tabIndex = -1;
    next.tabIndex = 0;
    next.focus();
  }
}

if (!customElements.get('signal-heatmap')) customElements.define('signal-heatmap', SignalHeatmap);
