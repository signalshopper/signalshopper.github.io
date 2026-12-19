// <signal-provider-picker label="Provider"></signal-provider-picker>
// The provider picker of the Providers page: a button that shows the provider chosen, with the icon of the kind of
// signal it publishes, and opens a list under it. Each row is a provider: its icon, its name, and under the name
// the kind of signal in the provider's own words (src/provider-picker.js). It stands where a <select> stood, and
// the page uses it as one: set `rows`, set or read `value`, and listen for "change".
//
//   picker.rows = [{ id, name, kind, icon }, ...]   what it lists, in the page's order. A row marked `apart`
//                                                   stands under a line of its own: the one that adds a feed
//   picker.value = 'signalshopper';                 the id of the row chosen; setting it fires nothing
//   picker.addEventListener('change', ...)          the reader chose another row
//   label="Provider"                                what a screen reader calls it
//
// By keyboard alone: Enter, Space or an arrow opens it, and so does a letter, which goes to the row that starts
// with it. The arrows move through the rows, Home and End go to the ends, Enter or Space chooses, and Escape
// closes and gives the button its focus back.
//
// For a screen reader the button says what it opens (aria-haspopup, aria-expanded), the list is a listbox, and the
// marked row is named to it as the list's active descendant. An icon is a picture of the kind written beside it,
// and is hidden from a screen reader, who hears the name and the kind.
//
// It takes the page's own colours where the page has them (--card, --text, --muted, --line, --soft, --focus and
// --blue), so it needs no line in the page's style sheet. Its icons are the pages' one set (src/icons.js). A page can set the --ss-* variables over them.
// It is the pages' own and is not in embed.js.

import { el } from './styles.js';
import { pickerMove } from './picker.js';
import { typedRow } from './provider-picker.js';
import { drawing, drawingCss, iconNode } from './icons.js';

const CSS = `
:host {
  --_bg: var(--ss-bg, var(--card, Canvas));
  --_text: var(--ss-text, var(--text, CanvasText));
  --_muted: var(--ss-muted, var(--muted, GrayText));
  --_line: var(--ss-line, var(--line, rgba(128, 128, 128, 0.4)));
  --_soft: var(--ss-soft, var(--soft, rgba(128, 128, 128, 0.14)));
  --_focus: var(--ss-focus, var(--focus, Highlight));
  --_accent: var(--ss-accent, var(--blue, var(--_focus)));
  display: inline-block; box-sizing: border-box; width: 335px; max-width: 100%; min-width: 0; flex: 1 1 auto;
  font: inherit; vertical-align: middle;
}
/* As wide as the list it took the place of. Where a browser can: it asks for that width and takes what its place
   gives, so it fills the row between a phone and a wide screen, where the page stretches the list. */
@supports (contain-intrinsic-inline-size: 335px) {
  :host { width: auto; contain: inline-size; contain-intrinsic-inline-size: 335px; }
}
:host([hidden]) { display: none; }
*, *::before, *::after { box-sizing: border-box; }
[hidden] { display: none !important; }
.open {
  font: inherit; font-weight: 600; color: var(--_text); background: var(--_bg); border: 1px solid var(--_line);
  border-radius: 8px; padding: 6px 12px 6px 7px; margin: 0; width: 100%; min-height: 40px; cursor: pointer;
  display: flex; align-items: center; gap: 9px; text-align: left;
}
.open:hover, .open[aria-expanded="true"] { border-color: var(--_accent); }
.open:focus-visible { outline: 2px solid var(--_focus); outline-offset: 1px; }
.now { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.arrow { flex: none; width: 10px; height: 10px; color: var(--_muted); fill: none; stroke: currentColor; stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; }
/* An icon sits in a small tile of the page's accent colour. Green and red mean buying and selling on these pages,
   so an icon is never either. */
.tile {
  flex: none; width: 26px; height: 26px; border-radius: 7px; display: grid; place-items: center;
  color: var(--_accent); background: var(--_soft);
}
@supports (background: color-mix(in srgb, red 10%, transparent)) { .tile { background: color-mix(in srgb, var(--_accent) 16%, transparent); } }
.tile svg { width: 18px; height: 18px; }
${drawingCss('.tile svg')}/* The list is laid over the page from the window's own corner, so a holder that clips its contents cannot cut it.
   The element places it under the button, or over it where there is more room. */
.panel {
  position: fixed; z-index: 40; left: 8px; top: 8px; width: min(340px, calc(100vw - 16px)); margin: 0; padding: 6px;
  background: var(--_bg); color: var(--_text); border: 1px solid var(--_line); border-radius: 12px;
  box-shadow: 0 14px 36px rgba(0, 0, 0, 0.32); overflow-y: auto; overscroll-behavior: contain; outline: none;
  display: flex; flex-direction: column; gap: 1px;
}
[role="option"] { flex: none; display: flex; align-items: center; gap: 10px; padding: 6px 8px; border-radius: 8px; cursor: pointer; user-select: none; }
[role="option"].marked { background: var(--_soft); }
.keys [role="option"].marked { outline: 2px solid var(--_focus); outline-offset: -2px; }
.words { flex: 1; min-width: 0; display: flex; flex-direction: column; }
.name { font-size: 14px; font-weight: 600; line-height: 1.3; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.kind { font-size: 12px; line-height: 1.3; color: var(--_muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.check { flex: none; width: 14px; height: 14px; color: var(--_accent); fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; visibility: hidden; }
[aria-selected="true"] .check { visibility: visible; }
/* The row that adds a feed is no provider: it stands under a line, and its tile is an empty place. */
.apart { margin-top: 9px; position: relative; }
.apart::before { content: ''; position: absolute; left: 2px; right: 2px; top: -5px; border-top: 1px solid var(--_line); }
.apart .tile { background: transparent; border: 1px dashed var(--_muted); color: var(--_muted); }
.apart .name { font-weight: 500; }
/* A finger needs more room than a pointer. */
@media (pointer: coarse) { [role="option"] { padding-block: 9px; } }
`;

/** An icon in its tile. A key nobody has drawn has the plain icon. */
const tile = (icon) => el('span', { class: 'tile' }, iconNode(icon));

let made = 0;

export class SignalProviderPicker extends HTMLElement {
  static observedAttributes = ['label'];

  #root = this.attachShadow({ mode: 'open', delegatesFocus: true });
  #id = `ss-provider-picker-${made += 1}`;
  #icon = el('span', { class: 'tile' });
  #now = el('span', { class: 'now' });
  #button = el('button', { type: 'button', class: 'open', 'aria-haspopup': 'listbox', 'aria-expanded': 'false' });
  #list = el('div', { class: 'panel', role: 'listbox', tabindex: '-1', hidden: '' });
  #rows = [];
  #value = '';
  #options = []; // the rows on show, in order: { row, node, id }, the id being the node's own
  #marked = -1;
  #typed = ''; // the letters typed a moment ago, which go to a row together
  #typedAt = 0;
  #outside = (event) => {
    if (!event.composedPath().includes(this)) this.close();
  };
  #moved = () => this.#place();

  constructor() {
    super();
    this.#list.id = `${this.#id}-list`;
    this.#button.setAttribute('aria-controls', this.#list.id);
    this.#button.append(this.#icon, this.#now, drawing('0 0 10 10', [{ d: 'M1.5 3.5 5 7l3.5-3.5' }], 'arrow'));
    this.#root.append(el('style', { text: CSS }), this.#button, this.#list);

    this.#button.addEventListener('click', () => (this.isOpen ? this.close() : this.open()));
    this.#button.addEventListener('keydown', (event) => this.#buttonKey(event));
    this.#list.addEventListener('keydown', (event) => this.#listKey(event));
    // A press on a row must not take the focus from the list, or the list would close before the click lands.
    this.#list.addEventListener('pointerdown', (event) => event.preventDefault());
    // The focus going anywhere outside the picker closes it: a Tab out, or a click elsewhere in the page.
    this.addEventListener('focusout', (event) => {
      if (this.isOpen && event.relatedTarget && !this.contains(event.relatedTarget) && !this.#root.contains(event.relatedTarget)) this.close();
    });
    this.#show();
  }

  disconnectedCallback() { this.close(); }
  attributeChangedCallback() { this.#show(); }

  /** The rows listed, in the page's order: { id, name, kind, icon, apart }. */
  get rows() { return this.#rows.map((row) => ({ ...row })); }
  set rows(list) {
    this.#rows = (Array.isArray(list) ? list : [])
      .filter((row) => row && typeof row.id === 'string' && row.id && typeof row.name === 'string')
      .map(({ id, name, kind, icon, apart }) => ({ id, name, kind: typeof kind === 'string' ? kind : '', icon: typeof icon === 'string' ? icon : 'other', apart: Boolean(apart) }));
    this.#show();
    if (this.isOpen) {
      if (this.#rows.length) this.#fill();
      else this.close();
    }
  }

  /** The id of the row chosen. Setting it changes what the button shows and fires no "change". */
  get value() { return this.#value; }
  set value(id) {
    this.#value = typeof id === 'string' ? id : '';
    this.#show();
    if (this.isOpen) this.#fill();
  }

  get isOpen() { return !this.#list.hidden; }

  /** Open the list, with `typed` taken as a letter already typed. The row chosen is the one marked. */
  open(typed = '') {
    if (this.isOpen || !this.#rows.length) return;
    this.#list.hidden = false;
    this.#button.setAttribute('aria-expanded', 'true');
    this.#marked = -1;
    this.#fill();
    this.#keys(Boolean(typed));
    if (typed) this.#type(typed);
    this.#place();
    this.#list.focus();
    document.addEventListener('pointerdown', this.#outside, true);
    // The list is placed by the button, so it follows when the page scrolls or the window changes.
    document.addEventListener('scroll', this.#moved, true);
    globalThis.addEventListener?.('resize', this.#moved);
  }

  /** Close the list. With `back`, the button takes the focus again. */
  close(back = false) {
    if (!this.isOpen) return;
    this.#list.hidden = true;
    this.#button.setAttribute('aria-expanded', 'false');
    this.#list.removeAttribute('aria-activedescendant');
    this.#typed = '';
    document.removeEventListener('pointerdown', this.#outside, true);
    document.removeEventListener('scroll', this.#moved, true);
    globalThis.removeEventListener?.('resize', this.#moved);
    if (back) this.#button.focus();
  }

  // What the button shows: the chosen row's icon and name.
  #show() {
    const label = this.getAttribute('label') || 'Provider';
    const row = this.#rows.find((one) => one.id === this.#value);
    this.#list.setAttribute('aria-label', `${label}s`);
    this.#now.textContent = row ? row.name : '–';
    this.#icon.replaceChildren(...(row ? [...tile(row.icon).childNodes] : []));
    this.#icon.hidden = !row;
    this.#button.setAttribute('aria-label', row ? `${label}: ${row.name}. Choose another` : `Choose a ${label.toLowerCase()}`);
  }

  // Under the button's left edge, moved left where it would run off the window. Over the button where there is
  // more room there than under it and the list does not fit under it. It is never taller than the room it has.
  #place() {
    const room = document.documentElement;
    if (!room || !this.isOpen) return;
    const at = this.#button.getBoundingClientRect();
    const panel = this.#list.style;
    panel.maxHeight = '';
    const wide = this.#list.offsetWidth;
    const tall = this.#list.scrollHeight + 2;
    const under = room.clientHeight - at.bottom - 12;
    const over = at.top - 12;
    const below = tall <= under || under >= over;
    const height = Math.max(120, Math.min(tall, below ? under : over));
    panel.maxHeight = `${height}px`;
    panel.left = `${Math.max(8, Math.min(at.left, room.clientWidth - 8 - wide))}px`;
    panel.top = `${below ? at.bottom + 4 : Math.max(8, at.top - 4 - height)}px`;
  }

  // Draw the rows, and mark one: the one marked before if it is still there, else the row chosen, else the first.
  #fill() {
    const before = this.#options[this.#marked]?.row.id;
    this.#options = this.#rows.map((row, at) => {
      const words = el('span', { class: 'words' }, el('span', { class: 'name', text: row.name }), row.kind ? el('span', { class: 'kind', text: row.kind }) : null);
      const id = `${this.#id}-option-${at}`;
      const node = el('div', {
        role: 'option', id, class: row.apart ? 'apart' : null, 'aria-selected': String(row.id === this.#value),
      }, tile(row.icon), words, drawing('0 0 14 14', [{ d: 'M2.5 7.5 5.5 10.5 11.5 3.5' }], 'check'));
      node.addEventListener('click', () => this.#choose(row.id));
      // The pointer over a row marks it, so one row is lit at a time, whichever of the two moved last.
      node.addEventListener('pointermove', () => {
        this.#keys(false);
        if (this.#marked !== at) this.#mark(at);
      });
      return { row, node, id };
    });
    this.#list.replaceChildren(...this.#options.map((option) => option.node));
    const want = this.#options.findIndex((option) => option.row.id === (before ?? this.#value));
    const chosen = this.#options.findIndex((option) => option.row.id === this.#value);
    this.#mark(want >= 0 ? want : chosen >= 0 ? chosen : 0);
  }

  #mark(index) {
    this.#options[this.#marked]?.node.classList.remove('marked');
    this.#marked = index;
    const option = this.#options[index];
    if (!option) {
      this.#list.removeAttribute('aria-activedescendant');
      return;
    }
    option.node.classList.add('marked');
    this.#list.setAttribute('aria-activedescendant', option.id);
    option.node.scrollIntoView?.({ block: 'nearest' });
  }

  // Whether the keyboard moved the mark last: only then is the marked row ringed as a focus is.
  #keys(on) { this.#list.classList.toggle('keys', on); }

  #choose(id) {
    const changed = id !== this.#value;
    this.#value = id;
    this.#show();
    this.close(true);
    if (changed) this.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
  }

  // Letters typed one soon after another go to a row together, as they do in a list of the browser's own.
  #type(letter) {
    const now = Date.now();
    this.#typed = now - this.#typedAt < 700 ? this.#typed + letter : letter;
    this.#typedAt = now;
    this.#mark(typedRow(this.#options.map((option) => option.row), this.#typed, this.#marked));
  }

  // On the button: an arrow opens the list, and a letter or a digit opens it on the row that starts with it.
  // Enter and Space are the button's own click.
  #buttonKey(event) {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      this.open();
      this.#keys(true);
    } else if (event.key.length === 1 && /[\p{L}\p{N}]/u.test(event.key)) {
      event.preventDefault();
      this.open(event.key);
    }
  }

  #listKey(event) {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation(); // a dialog the picker sits in stays open
      this.close(true);
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      const option = this.#options[this.#marked];
      if (option) this.#choose(option.row.id);
    } else if (event.key === 'Tab') {
      this.close(); // the focus goes on to what follows the picker
    } else if (event.ctrlKey || event.metaKey || event.altKey) {
      // A shortcut of the browser's is the browser's.
    } else if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
      event.preventDefault();
      this.#keys(true);
      this.#mark(pickerMove([{ count: this.#options.length, columns: 1 }], this.#marked, event.key));
    } else if (event.key.length === 1 && /[\p{L}\p{N}]/u.test(event.key)) {
      event.preventDefault();
      this.#keys(true);
      this.#type(event.key);
    }
  }
}

if (!customElements.get('signal-provider-picker')) customElements.define('signal-provider-picker', SignalProviderPicker);

/**
 * The picker a page uses for its providers, in the place the page gave for it. A page written with a <select>
 * there has it swapped for a picker with the same id and classes, so such a page needs no change. A label
 * written for the select (<label for="...">) still gives the picker the focus when it is pressed.
 */
export function providerPicker(node) {
  if (!node || node instanceof SignalProviderPicker) return node;
  const picker = new SignalProviderPicker();
  if (node.id) picker.id = node.id;
  if (node.className) picker.className = node.className;
  picker.hidden = node.hidden;
  for (const label of node.labels || []) {
    label.addEventListener('click', (event) => {
      event.preventDefault();
      picker.focus();
    });
  }
  node.before(picker);
  node.remove();
  return picker;
}
