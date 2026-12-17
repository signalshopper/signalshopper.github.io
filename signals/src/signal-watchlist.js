// <signal-watchlist href="symbol.html?symbol={symbol}"></signal-watchlist>
// The reader's watch list: the symbols they have starred, as chips. A chip gives the symbol and, where a
// listed provider publishes an expected move for it, the one-day expected move beside it.
//   href        an address with {symbol} where the symbol goes. Each chip is then a link to it. Without it a
//               chip is a button that fires "ss-pick" with the symbol in event.detail.
//   symbol      the symbol on show, whose chip is drawn pressed.
//   providers   address of a different provider list. Defaults to the providers.json next to this project.
//   bare        no frame, to sit inside a host page's own bar.
// The list is kept in the reader's own browser (src/watch.js) and sent nowhere. The element draws it again
// when it changes, on this page or in another tab.

import { loadMoves, movesNext } from './feed.js';
import { DEFAULT_PROVIDERS_URL, liveFor, listedProviders } from './source.js';
import { BASE_CSS, el, marked } from './styles.js';
import { readWatch, readCustomProviders, movesProvider, formatMove, WATCH_KEY } from './watch.js';

const CSS = `
${BASE_CSS}
:host { padding: 10px 16px; }
:host([bare]) { border: 0; border-radius: 0; padding: 0; background: transparent; }
:host([bare]) .title { font-weight: 400; color: var(--_muted); }
.row { display: flex; align-items: center; gap: 6px 8px; flex-wrap: wrap; }
.title { font-size: 13px; font-weight: 600; margin: 0 4px 0 0; }
.chip {
  display: inline-flex; align-items: baseline; gap: 6px; font: inherit; font-size: 13px; line-height: 1.5;
  color: var(--_text); background: transparent; border: 1px solid var(--_line); border-radius: 999px;
  padding: 1px 11px; cursor: pointer; text-decoration: none; font-variant-numeric: tabular-nums;
}
.chip:hover { background: var(--_soft); }
.chip[aria-pressed="true"], .chip[aria-current="page"] { background: var(--_soft); border-color: var(--_text); font-weight: 600; }
.chip:focus-visible { outline: 2px solid var(--_focus); outline-offset: 1px; }
.chip .move { color: var(--_muted); font-size: 12px; font-weight: 400; }
.none { color: var(--_muted); font-size: 13px; }
`;

export class SignalWatchlist extends HTMLElement {
  static observedAttributes = ['href', 'symbol', 'providers'];

  #root = this.attachShadow({ mode: 'open' });
  #row = el('div', { class: 'row' });
  #moves = new Map(); // symbol -> { text, from } once its expected move has been read, or null when there is none
  #providers = null; // a promise of the provider list
  #listUrl = '';
  #queued = false;
  #onChange = (event) => {
    if (event.type === 'storage' && event.key !== WATCH_KEY && event.key !== null) return;
    this.#render();
  };

  constructor() {
    super();
    this.#root.append(el('style', { text: CSS }), this.#row);
  }

  connectedCallback() {
    window.addEventListener('storage', this.#onChange);
    window.addEventListener('ss-watch', this.#onChange);
    this.#queue();
  }

  disconnectedCallback() {
    window.removeEventListener('storage', this.#onChange);
    window.removeEventListener('ss-watch', this.#onChange);
  }

  attributeChangedCallback() {
    if (this.isConnected) this.#queue();
  }

  // Several attributes set in one go draw once.
  #queue() {
    if (this.#queued) return;
    this.#queued = true;
    queueMicrotask(() => {
      this.#queued = false;
      this.#render();
    });
  }

  // The listed providers and the feeds the reader added in this browser. A list that cannot be read leaves
  // the chips without expected moves.
  #list() {
    const url = new URL(this.getAttribute('providers') || DEFAULT_PROVIDERS_URL, document.baseURI).href;
    if (!this.#providers || url !== this.#listUrl) {
      this.#listUrl = url;
      this.#moves.clear();
      this.#providers = listedProviders(url).catch(() => []).then((listed) => [
        ...listed,
        ...readCustomProviders().map((p) => ({ ...p, base: document.baseURI })),
      ]);
    }
    return this.#providers;
  }

  #render() {
    const watched = readWatch();
    const shown = this.getAttribute('symbol');
    const href = this.getAttribute('href');
    const title = el('h2', { class: 'title', text: 'Watch list' });
    if (!watched.length) {
      this.#row.replaceChildren(title, el('span', { class: 'none' }, ...marked('None yet. Open a symbol and __press Watch__ to keep it here.')));
      return;
    }
    const chips = watched.map((symbol) => {
      const on = symbol === shown;
      const chip = href
        ? el('a', { class: 'chip', href: href.replaceAll('{symbol}', encodeURIComponent(symbol)), 'aria-current': on ? 'page' : null })
        : el('button', { class: 'chip', type: 'button', 'aria-pressed': on ? 'true' : 'false' });
      chip.dataset.symbol = symbol;
      chip.append(el('span', { text: symbol }));
      if (!href) chip.addEventListener('click', () => this.dispatchEvent(new CustomEvent('ss-pick', { bubbles: true, composed: true, detail: { symbol } })));
      this.#move(symbol, chip);
      return chip;
    });
    this.#row.replaceChildren(title, ...chips);
  }

  // The symbol's one-day expected move beside its name, read once from the first provider that gives one.
  #move(symbol, chip) {
    const write = (move) => {
      if (!move || !chip.isConnected) return;
      if (move.failed) {
        chip.append(el('span', { class: 'move', text: 'Move unavailable' }));
        chip.title = 'Open the symbol to check the expected move.';
        return;
      }
      chip.append(el('span', { class: 'move', text: move.text }));
      chip.title = `One-day expected move, from ${move.from}`;
    };
    if (this.#moves.has(symbol)) {
      queueMicrotask(() => write(this.#moves.get(symbol)));
      return;
    }
    const list = this.#list();
    list.then(async (providers) => {
      const provider = movesProvider(providers, symbol);
      let move = null;
      if (provider) {
        try {
          const next = movesNext(await loadMoves(provider.moves, symbol, provider.base, liveFor(provider)));
          if (next) move = { text: formatMove(next.expected), from: provider.name };
        } catch (error) {
          // Omit locked and unpublished values. A failed read is distinct from no estimate.
          if (!error.gone && error.held !== 'sign-in') move = { failed: true };
        }
      }
      if (list === this.#providers) this.#moves.set(symbol, move);
      write(move);
    });
  }
}

if (!customElements.get('signal-watchlist')) customElements.define('signal-watchlist', SignalWatchlist);
