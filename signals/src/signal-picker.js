// <signal-picker label="Symbol"></signal-picker>
// The symbol picker of the pages: a button that shows the symbol chosen and opens a panel under it, with a box
// to type a filter into and the symbols in a grid. The reader's watched symbols come first, and the groups
// ("Megacaps", "Sectors") sit apart from the single tickers (src/picker.js). It stands where a <select> stood,
// and a page uses it as one: set `symbols`, set or read `value`, and listen for "change".
//
//   picker.symbols = ['SPY', 'QQQ', 'Megacaps'];   what it lists, in the page's order
//   picker.watched = ['QQQ'];                       the reader's watch list, shown first
//   picker.missing = ['TSLA'];                      listed symbols the run shown has nothing for: struck through,
//                                                   as the run line strikes them, and still to be chosen
//   picker.value = 'SPY';                           the symbol chosen; setting it fires nothing
//   picker.addEventListener('change', ...)          the reader chose another symbol
//   label="Symbol"                                  what a screen reader calls it
//
// By keyboard alone: Enter, Space or an arrow opens it, and so does typing a letter, which starts the filter.
// The arrows move through the grid, Home and End go to its ends, Enter chooses, and Escape closes and gives
// the button its focus back. While a filter is being typed, the left and right arrows move in the text, and
// go back to the grid once the up or down arrow has been pressed.
//
// For a screen reader the button says what it opens (aria-haspopup, aria-expanded), the box is a combobox that
// owns a listbox, and the marked option is named to it as the box's active descendant.

import { BASE_CSS, el } from './styles.js';
import { pickerSections, filterSymbols, pickerMove, pickerCount } from './picker.js';

/**
 * What a screen reader hears after a symbol that the run shown has nothing for: the run line's own words
 * (src/signal-run-line.js). They are kept in this script, and not taken from another by a new name: a browser
 * can hold an older copy of that other script for a while after a publication, and a name it does not give would
 * stop every page that has a picker.
 */
export const NOT_IN_RUN = ', not in the run shown';

const CSS = `
${BASE_CSS}
:host { display: inline-block; position: relative; border: 0; border-radius: 0; padding: 0; background: transparent; font: inherit; line-height: inherit; vertical-align: middle; }
:host([hidden]) { display: none; }
.open {
  font: inherit; color: var(--_text); background: var(--_bg); border: 1px solid var(--_line); border-radius: 8px;
  padding: 4px 8px 4px 10px; cursor: pointer; display: inline-flex; align-items: center; gap: 8px; max-width: 100%;
}
.open:hover, .open[aria-expanded="true"] { background: var(--_soft); }
.open .now { font-weight: 600; font-variant-numeric: tabular-nums; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.open svg { flex: none; width: 10px; height: 10px; color: var(--_muted); }
.open:focus-visible, input:focus-visible { outline: 2px solid var(--_focus); outline-offset: 1px; }
.panel {
  position: absolute; z-index: 30; top: calc(100% + 4px); left: 0; width: min(344px, calc(100vw - 16px));
  background: var(--_bg); color: var(--_text); border: 1px solid var(--_line); border-radius: 12px; padding: 8px;
  box-shadow: 0 14px 36px rgba(0, 0, 0, 0.32); display: flex; flex-direction: column; gap: 6px;
}
input {
  font: inherit; color: var(--_text); background: var(--_soft); border: 1px solid var(--_line); border-radius: 8px;
  padding: 5px 10px; width: 100%; min-width: 0;
}
input::placeholder { color: var(--_muted); opacity: 1; }
/* A phone enlarges the whole page when a box with small text takes the focus. Text of 16px stops that. */
@media (pointer: coarse) { input { font-size: 16px; } }
.list { max-height: min(52vh, 340px); overflow-y: auto; overscroll-behavior: contain; display: flex; flex-direction: column; gap: 6px; padding: 2px; }
.part-name { font-size: 11px; font-weight: 600; letter-spacing: 0.04em; text-transform: uppercase; color: var(--_muted); padding: 2px 2px 3px; }
.grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(62px, 1fr)); gap: 3px; }
.grid.wide { grid-template-columns: repeat(auto-fill, minmax(120px, 1fr)); }
[role="option"] {
  font-size: 13px; font-variant-numeric: tabular-nums; text-align: center; padding: 5px 4px; border-radius: 6px;
  border: 1px solid transparent; cursor: pointer; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; user-select: none;
}
[role="option"]:hover { background: var(--_soft); }
[role="option"][aria-selected="true"] { background: var(--_soft); border-color: var(--_text); font-weight: 600; }
[role="option"].marked { outline: 2px solid var(--_focus); outline-offset: -2px; }
/* A symbol the run shown has nothing for: struck through in the run line's own colour (src/signal-run-line.js). */
[role="option"].gone { color: var(--_sell); text-decoration: line-through; }
.none { color: var(--_muted); font-size: 13px; padding: 4px 2px 6px; }
`;

let made = 0;

export class SignalPicker extends HTMLElement {
  static observedAttributes = ['label'];

  #root = this.attachShadow({ mode: 'open', delegatesFocus: true });
  #id = `ss-picker-${made += 1}`;
  #now = el('span', { class: 'now' });
  #button = el('button', { type: 'button', class: 'open', 'aria-haspopup': 'dialog', 'aria-expanded': 'false' });
  #input = el('input', {
    type: 'text', role: 'combobox', 'aria-expanded': 'true', 'aria-autocomplete': 'list', placeholder: 'Type to filter',
    autocomplete: 'off', autocapitalize: 'characters', autocorrect: 'off', spellcheck: 'false', enterkeyhint: 'go',
  });
  #list = el('div', { class: 'list', role: 'listbox' });
  #status = el('div', { class: 'sr', role: 'status', 'aria-live': 'polite' });
  #panel = el('div', { class: 'panel', role: 'dialog', hidden: '' });
  #symbols = [];
  #watched = [];
  #missing = [];
  #value = '';
  #options = []; // the options on show, in order: { symbol, node }
  #parts = []; // the grids they sit in: { count, node }
  #marked = -1;
  #roving = true; // the arrows move through the grid; false while a filter is being typed
  #outside = (event) => {
    if (!event.composedPath().includes(this)) this.close();
  };

  constructor() {
    super();
    const arrow = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    arrow.setAttribute('viewBox', '0 0 10 10');
    arrow.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    for (const [name, value] of Object.entries({ d: 'M1.5 3.5 5 7l3.5-3.5', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.6', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' })) path.setAttribute(name, value);
    arrow.append(path);
    this.#button.append(this.#now, arrow);
    this.#button.setAttribute('aria-controls', `${this.#id}-panel`);
    this.#panel.id = `${this.#id}-panel`;
    this.#list.id = `${this.#id}-list`;
    this.#input.setAttribute('aria-controls', this.#list.id);
    this.#panel.append(this.#input, this.#list, this.#status);
    this.#root.append(el('style', { text: CSS }), this.#button, this.#panel);

    this.#button.addEventListener('click', () => (this.isOpen ? this.close() : this.open()));
    this.#button.addEventListener('keydown', (event) => this.#buttonKey(event));
    this.#input.addEventListener('input', () => {
      this.#roving = false;
      this.#fill();
    });
    this.#input.addEventListener('keydown', (event) => this.#inputKey(event));
    // A press on an option must not take the focus from the box, or the panel would close before the click lands.
    this.#list.addEventListener('pointerdown', (event) => event.preventDefault());
    this.#list.addEventListener('click', (event) => {
      // A press can land on the words kept for a screen reader inside an option.
      const found = this.#options.find((option) => option.node === event.target || option.node.contains(event.target));
      if (found) this.#choose(found.symbol);
    });
    // The focus going anywhere outside the picker closes it: a Tab out, or a click elsewhere in the page.
    this.addEventListener('focusout', (event) => {
      if (this.isOpen && event.relatedTarget && !this.contains(event.relatedTarget) && !this.#root.contains(event.relatedTarget)) this.close();
    });
    this.#name();
    this.#show();
  }

  disconnectedCallback() { this.close(); }
  attributeChangedCallback() { this.#name(); }

  /** The symbols listed, in the page's order. */
  get symbols() { return [...this.#symbols]; }
  set symbols(list) {
    this.#symbols = [...new Set((Array.isArray(list) ? list : []).filter((symbol) => typeof symbol === 'string' && symbol))];
    if (this.isOpen) this.#fill();
  }

  /** The reader's watch list. Those of its symbols that are listed come first in the panel. */
  set watched(list) {
    this.#watched = Array.isArray(list) ? [...list] : [];
    if (this.isOpen) this.#fill();
  }

  /**
   * The listed symbols the run shown has nothing for. Each is struck through in the panel, and a screen reader hears
   * ", not in the run shown" after it. It can still be chosen: the page then says why it is empty.
   */
  get missing() { return [...this.#missing]; }
  set missing(list) {
    this.#missing = Array.isArray(list) ? list.filter((symbol) => typeof symbol === 'string' && symbol) : [];
    if (this.isOpen) this.#fill();
  }

  /** The symbol chosen. Setting it changes what the button shows and fires no "change". */
  get value() { return this.#value; }
  set value(symbol) {
    this.#value = typeof symbol === 'string' ? symbol : '';
    this.#show();
    if (this.isOpen) this.#fill();
  }

  get isOpen() { return !this.#panel.hidden; }

  /** Open the panel, with `typed` already in the filter. The symbol chosen is the one marked. */
  open(typed = '') {
    if (this.isOpen || !this.#symbols.length) return;
    this.#panel.hidden = false;
    this.#button.setAttribute('aria-expanded', 'true');
    this.#input.value = typed;
    this.#roving = !typed;
    this.#marked = -1;
    this.#fill();
    this.#place();
    this.#input.focus();
    document.addEventListener('pointerdown', this.#outside, true);
  }

  /** Close the panel. With `back`, the button takes the focus again. */
  close(back = false) {
    if (!this.isOpen) return;
    this.#panel.hidden = true;
    this.#button.setAttribute('aria-expanded', 'false');
    this.#input.removeAttribute('aria-activedescendant');
    document.removeEventListener('pointerdown', this.#outside, true);
    if (back) this.#button.focus();
  }

  #name() {
    const label = this.getAttribute('label') || 'Symbol';
    this.#panel.setAttribute('aria-label', `Choose a ${label.toLowerCase()}`);
    this.#input.setAttribute('aria-label', `Filter the ${label.toLowerCase()}s`);
    this.#list.setAttribute('aria-label', `${label}s`);
    this.#show();
  }

  #show() {
    const label = this.getAttribute('label') || 'Symbol';
    this.#now.textContent = this.#value || '–';
    this.#button.setAttribute('aria-label', this.#value ? `${label}: ${this.#value}. Choose another` : `Choose a ${label.toLowerCase()}`);
  }

  // Keep the panel inside the window: it opens under the button's left edge and moves left where it would run off.
  #place() {
    this.#panel.style.left = '0px';
    const box = this.#panel.getBoundingClientRect();
    const room = document.documentElement.clientWidth;
    const over = box.right - (room - 8);
    if (over > 0) this.#panel.style.left = `${-Math.min(over, Math.max(0, box.left - 8))}px`;
  }

  // Draw the options the filter leaves, in their parts, and mark one: the one marked before if it is still
  // there, else the best match of what was typed, else the symbol chosen.
  #fill() {
    const typed = this.#input.value;
    const kept = filterSymbols(this.#symbols, typed);
    const before = this.#options[this.#marked]?.symbol;
    this.#options = [];
    this.#parts = [];
    const sections = pickerSections(kept, this.#watched);
    this.#list.replaceChildren(...sections.map((section, s) => {
      const name = el('div', { class: 'part-name', id: `${this.#id}-part-${s}`, role: 'presentation', text: section.label });
      const grid = el('div', { class: section.key === 'groups' ? 'grid wide' : 'grid', role: 'group', 'aria-labelledby': name.id });
      for (const symbol of section.symbols) {
        const gone = this.#missing.includes(symbol);
        const node = el('div', { role: 'option', id: `${this.#id}-option-${this.#options.length}`, 'aria-selected': String(symbol === this.#value), class: gone ? 'gone' : null, text: symbol });
        if (gone) node.append(el('span', { class: 'sr', text: NOT_IN_RUN }));
        this.#options.push({ symbol, node });
        grid.append(node);
      }
      this.#parts.push({ count: section.symbols.length, node: grid });
      return el('div', { class: 'part', role: 'presentation' }, name, grid);
    }));
    if (!kept.length) this.#list.append(el('div', { class: 'none', role: 'presentation', text: pickerCount(0, typed) }));
    this.#status.textContent = pickerCount(kept.length, typed);
    const want = typed.trim() && !this.#roving ? kept[0] : (before ?? this.#value);
    const at = this.#options.findIndex((option) => option.symbol === want);
    this.#mark(at >= 0 ? at : this.#options.length ? 0 : -1);
  }

  #mark(index) {
    this.#options[this.#marked]?.node.classList.remove('marked');
    this.#marked = index;
    const option = this.#options[index];
    if (!option) {
      this.#input.removeAttribute('aria-activedescendant');
      return;
    }
    option.node.classList.add('marked');
    this.#input.setAttribute('aria-activedescendant', option.node.id);
    option.node.scrollIntoView?.({ block: 'nearest' });
  }

  #choose(symbol) {
    const changed = symbol !== this.#value;
    this.#value = symbol;
    this.#show();
    this.close(true);
    if (changed) this.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
  }

  // On the button: an arrow opens the panel, and a letter or a digit opens it with that already typed.
  // Enter and Space are the button's own click.
  #buttonKey(event) {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      this.open();
    } else if (event.key.length === 1 && /[\p{L}\p{N}^.]/u.test(event.key)) {
      event.preventDefault();
      this.open(event.key);
    }
  }

  // How many options sit in a row of each part, as the page has laid them out.
  #grids() {
    return this.#parts.map(({ count, node }) => ({ count, columns: getComputedStyle(node).gridTemplateColumns.split(' ').filter(Boolean).length || 1 }));
  }

  #inputKey(event) {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation(); // a dialog the picker sits in stays open
      this.close(true);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const option = this.#options[this.#marked];
      if (option) this.#choose(option.symbol);
    } else if (event.key === 'Tab') {
      this.close(); // the focus goes on to what follows the picker
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp' || (this.#roving && ['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key))) {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      event.preventDefault();
      this.#roving = true;
      this.#mark(pickerMove(this.#grids(), this.#marked, event.key));
    }
  }
}

if (!customElements.get('signal-picker')) customElements.define('signal-picker', SignalPicker);

/**
 * The picker a page uses for its symbols, in the place the page gave for it. A page written with a <select>
 * there has it swapped for a picker with the same id and classes, so such a page needs no change. A label
 * written for the select (<label for="...">) still gives the picker the focus when it is pressed.
 */
export function symbolPicker(node, { theme = '' } = {}) {
  if (!node || node.localName === 'signal-picker') return node;
  const picker = document.createElement('signal-picker');
  if (node.id) picker.id = node.id;
  if (node.className) picker.className = node.className;
  if (theme) picker.setAttribute('theme', theme);
  picker.hidden = node.hidden;
  const label = node.id ? [...document.querySelectorAll('label')].find((one) => one.htmlFor === node.id) : null;
  if (label) {
    label.addEventListener('click', (event) => {
      event.preventDefault();
      picker.focus();
    });
  }
  node.replaceWith(picker);
  return picker;
}
