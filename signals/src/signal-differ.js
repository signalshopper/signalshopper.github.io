// <signal-differ symbol="QQQ"></signal-differ>
// Where two models differ: the panel on the Symbols page that lists the contracts two heat maps' models price
// furthest apart (src/differ.js). It asks for nothing: the page hands it the heat maps it has already loaded, as
// the "sides" property, [{ name, feed }] in the page's order. With fewer than two it says plainly that it has
// nothing to show. The page also says how many more heat maps are on it and not in, as the "waiting" property:
// while one is, the panel says that instead.
//   symbol   the symbol on show
//   theme    "light" or "dark", for a page with one fixed look
// It says how far apart, never which is right. It has no colour of its own: elsewhere the cards' green and red,
// and the Heat map's blue and vermilion, mean buy and sell, so nothing here takes either pair.

import { BASE_CSS, el } from './styles.js';
import { differWords } from './differ.js';

const CSS = `
${BASE_CSS}
.says { margin: 0 0 6px; }
.scroll { overflow-x: auto; margin: 4px 0 2px; }
table { border-collapse: collapse; font-size: 13px; font-variant-numeric: tabular-nums; min-width: 100%; }
th, td { text-align: right; padding: 4px 10px; border-bottom: 1px solid var(--_line); white-space: nowrap; }
th:first-child, td:first-child { text-align: left; padding-left: 0; }
th { color: var(--_muted); font-weight: 600; vertical-align: bottom; white-space: normal; min-width: 7em; }
th:first-child { min-width: 0; }
tbody th { color: var(--_text); font-weight: 400; white-space: nowrap; }
/* The contract stays in sight while a reader scrolls the list sideways to the two prices. */
th:first-child { position: sticky; left: 0; background: var(--_bg); }
/* On a phone the contract and both columns of how far apart fit across the panel, each head whole. */
@media (max-width: 535px) {
  th, td { padding: 4px 6px; }
  th { min-width: 6.3em; }
}
.scroll:focus-visible { outline: 2px solid var(--_focus); outline-offset: 2px; }
tbody tr:last-child td { border-bottom: 0; }
.foot { display: block; }
.foot p { margin: 4px 0 0; }
`;

export class SignalDiffer extends HTMLElement {
  static observedAttributes = ['symbol'];

  #root = this.attachShadow({ mode: 'open' });
  #body = el('div', { class: 'body' });
  #sides = [];
  #waiting = 0;

  constructor() {
    super();
    this.#root.append(el('style', { text: CSS }), this.#body);
  }

  /** The heat maps to compare, [{ name, feed }], in the page's order. Setting them draws the panel again. */
  set sides(value) {
    this.#sides = Array.isArray(value) ? value.filter((side) => side && side.feed) : [];
    this.#render();
  }

  get sides() { return [...this.#sides]; }

  /** How many more heat maps of the symbol are on the page and not in: still loading, or not read. */
  set waiting(value) {
    const count = Number.isInteger(value) && value > 0 ? value : 0;
    if (count === this.#waiting) return;
    this.#waiting = count;
    this.#render();
  }

  get waiting() { return this.#waiting; }

  connectedCallback() { this.#render(); }

  attributeChangedCallback() { if (this.isConnected) this.#render(); }

  #render() {
    const words = differWords(this.#sides, this.getAttribute('symbol') || '', { waiting: this.#waiting });
    const parts = words.says.map((sentence) => el('p', { class: 'says', text: sentence }));
    if (words.table) {
      const head = el('tr', {}, ...words.table.heads.map((text) => el('th', { scope: 'col', text })));
      const rows = words.table.rows.map((row) => el('tr', {}, ...row.map((text, i) => el(i === 0 ? 'th' : 'td', i === 0 ? { scope: 'row', text } : { text }))));
      const table = el('table', {}, el('thead', {}, head), el('tbody', {}, ...rows));
      // A narrow screen scrolls the list inside the panel, never the page.
      const scroll = el('div', { class: 'scroll', tabindex: '0', role: 'region', 'aria-label': 'Contracts the two models price furthest apart' }, table);
      parts.push(scroll);
    }
    if (words.foot.length) parts.push(el('div', { class: 'foot' }, ...words.foot.map((sentence) => el('p', { text: sentence }))));
    // A new run draws the list again. Where the reader had scrolled it, and their focus on it, stay.
    const old = this.#body.querySelector('.scroll');
    const kept = old ? { left: old.scrollLeft, focused: this.#root.activeElement === old } : null;
    this.#body.replaceChildren(...parts);
    const now = this.#body.querySelector('.scroll');
    if (kept && now) {
      now.scrollLeft = kept.left;
      if (kept.focused) now.focus({ preventScroll: true });
    }
  }
}

if (!customElements.get('signal-differ')) customElements.define('signal-differ', SignalDiffer);
