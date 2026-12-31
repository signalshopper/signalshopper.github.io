// <signal-notes provider="acme" symbol="SPY"></signal-notes>
// Shows a provider's notes feed: what its desk has written about one symbol, newest first. Read only.
// The line under the title says how fresh the newest note is and which way the desk last leaned. The newest
// note is shown whole, the ones before it folded to a line each that opens on a click.
//   limit="6"   how many notes to list before a "Show older" button (6 unless set)
//   compact     a small version for a card: no frame, no title, the newest note only
//   bare        no frame and no title, for a page that draws its own around the notes
//   headed      the page has said what this is, whose it is and which symbol: the view says none of them again.
//               Set it before the view is put on the page.
//   page-says   what the page's own head names for this view, set by the page before it points the view at a provider
//               (src/app.js): "provider", "symbol", or both. The view's line then keeps those words out of sight,
//               in their place, for a screen reader, and says the rest. Without it the view says all of it in sight.
//
// A page that already holds the notes sets them with `element.feed = { ... }` (a notes feed) and nothing is
// loaded. `element.canRemove = (note) => true` puts a "Take down" button on a note, which fires "ss-remove".
//
// A reader's browser remembers the newest note it has shown for each feed, so that a later visit can mark
// what was written since. Nothing about the reader leaves the browser.

import { loadNotes, validateNotes, noteTime, notesSince, notesSummary, agoText, fillTemplate, refreshDelay, formatAsOf } from './feed.js';
import { drawModelLine } from './model-line.js';
import { resolveSource, pushed, RENEW_RETRY_MS } from './source.js';
import { BASE_CSS, el, errorBlock, refreshIssue, say, marked } from './styles.js';
import { plainText } from './emphasis.js';
import { kindName, kindWhat } from './kinds.js';
import { readNotes, whenText } from './readings.js';
import { FIGURES_CSS, notesFigures, drawFigures } from './figures.js';

const CSS = `
${BASE_CSS}
${FIGURES_CSS}
/* The one mark of what a new feed can change, where it stands among words that never do: a quiet tinted box behind the
   value, the same on every card. It is no underline, takes no press and no focus, and tells a screen reader nothing new.
   The value is one box: where the line has no room for it, the whole of it goes to the next line, and it is never cut in two. */
.sub .v { color: var(--_text); background: var(--_soft); border-radius: 3px; padding: 0 3px; white-space: nowrap; }
.read { font-size: 13px; min-height: 20px; margin: 0 0 8px; font-variant-numeric: tabular-nums; }
.read b { font-weight: 600; }
.buy { color: var(--_buy); }
.sell { color: var(--_sell); }
.why { color: var(--_muted); }
.note { border-top: 1px solid var(--_line); padding: 8px 0; }
.note.first { border-top: 0; padding-top: 0; }
.meta { display: flex; align-items: baseline; gap: 2px 8px; flex-wrap: wrap; font-size: 13px; font-variant-numeric: tabular-nums; }
.meta .when { font-weight: 600; }
.chip { font-size: 12px; font-weight: 600; border-radius: 999px; padding: 0 8px; white-space: nowrap; }
.chip.buy { background: rgba(var(--_buy-rgb), 0.16); }
.chip.sell { background: rgba(var(--_sell-rgb), 0.16); }
.chip.label { background: var(--_soft); color: var(--_text); }
.chip.new { background: var(--_focus); color: var(--_bg); }
h3 { font-size: 14px; font-weight: 600; margin: 4px 0 2px; }
.text { white-space: pre-line; overflow-wrap: anywhere; max-width: 78ch; margin: 2px 0 0; }
.first .text { font-size: 14px; }
.text.clamp { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 7; overflow: hidden; }
.names { display: flex; align-items: baseline; gap: 4px 6px; flex-wrap: wrap; margin-top: 6px; font-size: 12px; color: var(--_muted); }
.names .tag { color: var(--_text); background: var(--_soft); border-radius: 6px; padding: 1px 7px; font-variant-numeric: tabular-nums; white-space: nowrap; }
.names button.tag { font: inherit; font-size: 12px; border: 1px solid var(--_line); background: transparent; cursor: pointer; font-weight: 600; }
.names button.tag:hover { background: var(--_soft); }
.names .gap { width: 6px; }
button.link { font: inherit; font-size: 13px; color: var(--_focus); background: transparent; border: 0; padding: 4px 0; cursor: pointer; }
button.link:hover { text-decoration: underline; }
details.note { padding: 0; }
summary { list-style: none; cursor: pointer; padding: 7px 0; display: flex; align-items: baseline; gap: 2px 8px; flex-wrap: wrap; font-size: 13px; font-variant-numeric: tabular-nums; }
summary::-webkit-details-marker { display: none; }
summary::before { content: "+"; color: var(--_muted); width: 10px; flex: none; font-weight: 600; }
details[open] > summary::before { content: "–"; }
summary:hover { background: var(--_soft); }
summary:focus-visible { outline: 2px solid var(--_focus); outline-offset: -2px; }
summary .when { font-weight: 600; flex: none; }
summary .line { flex: 1 1 180px; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
summary .line b { font-weight: 600; }
details[open] > summary .line { white-space: normal; }
details[open] > summary .line .rest { display: none; }
.open { padding: 0 0 10px 18px; }
.open .by { font-size: 12px; color: var(--_muted); }
.none { color: var(--_muted); padding: 6px 0 2px; }
@media (max-width: 640px) {
  :host(:not([compact])) { padding: 12px 12px; }
  .open { padding-left: 0; }
}
:host([compact]), :host([bare]) { border: 0; border-radius: 0; padding: 0; background: transparent; }
:host([bare]) .head { display: none; }
button.link.remove { font-size: 12px; color: var(--_muted); padding: 2px 0; }
:host([compact]) .head, :host([compact]) .older, :host([compact]) .names, :host([compact]) button.link { display: none; }
:host([compact]) .read { font-size: 12px; margin-bottom: 4px; }
:host([compact]) .first .text { font-size: 13px; }
:host([compact]) .text.clamp, :host([compact]) .text { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 3; overflow: hidden; }
`;

const SEEN_KEY = 'signalshopper.notesSeen';
const LEAN = { buy: 'Leans to buying', sell: 'Leans to selling' };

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

// The newest note each feed has shown in this browser, by feed address. Storage can be refused; then nothing is "new".
function readSeen() {
  try {
    const saved = JSON.parse(localStorage.getItem(SEEN_KEY) || '{}');
    return saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : {};
  } catch {
    return {};
  }
}

function writeSeen(key, time) {
  try {
    const saved = readSeen();
    saved[key] = time;
    // Keep the list short: the 200 feeds looked at most recently are enough.
    const kept = Object.entries(saved).slice(-200);
    localStorage.setItem(SEEN_KEY, JSON.stringify(Object.fromEntries(kept)));
  } catch {
    // A private window can refuse storage. The notes still show.
  }
}

export class SignalNotes extends HTMLElement {
  static observedAttributes = ['provider', 'providers', 'src', 'symbol', 'limit', 'compact', 'bare'];

  #root = this.attachShadow({ mode: 'open' });
  #title = el('h2', { class: 'title', text: kindName('notes') });
  #note = el('span', { class: 'sub' });
  #says = el('p', { class: 'says' });
  #figures = el('div', { class: 'figures', 'aria-hidden': 'true', hidden: '' }); // the sentence, drawn as labelled figures
  #read = el('div', { class: 'read', 'aria-live': 'polite' });
  #list = el('div', { class: 'notes' });
  #body = el('div');
  #feed = null;
  #feedKey = '';
  #seen = null; // the newest note this browser had shown before this visit, as a time; null on a first visit
  #all = false; // whether "Show older" has been pressed
  #links = new Set();
  #given = null; // notes the host page set, in place of a feed to load
  #canRemove = null;
  #request = 0;
  #queued = false;
  #timer = 0;

  constructor() {
    super();
    this.#root.append(
      el('style', { text: CSS }),
      el('div', { class: 'head' }, this.#title, el('span', { class: 'what', text: kindWhat('notes') }), this.#note),
      this.#body,
    );
  }

  /**
   * Symbols the page can show. A note that names one of them offers it as a button, which fires "ss-pick"
   * with that symbol and no target, as a top 10 row for a chart does.
   */
  set linkSymbols(symbols) {
    this.#links = new Set(symbols || []);
    if (this.#feed) this.#draw();
  }

  /**
   * Notes the host page already holds, as a notes feed. They are drawn as they are and nothing is loaded.
   * Set it again to draw a newer list. The "seen-key" attribute names them for "new since you last looked".
   */
  set feed(value) {
    this.#given = value || null;
    if (!this.isConnected) return;
    if (this.#given) this.#showGiven();
    else this.#schedule();
  }

  /** A function that says whether the reader may take a note down. Those notes get a button that fires "ss-remove". */
  set canRemove(test) {
    this.#canRemove = typeof test === 'function' ? test : null;
    if (this.#feed) this.#draw();
  }

  connectedCallback() {
    if (this.#given) this.#showGiven();
    else this.#schedule();
  }
  disconnectedCallback() { clearTimeout(this.#timer); }

  attributeChangedCallback(name) {
    if (!this.isConnected) return;
    if (name === 'compact' || name === 'limit' || name === 'bare' || this.#given) {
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
    if (this.#given) return; // notes the host page set are not a feed to load
    if (this.#feed) this.#load(RENEW_RETRY_MS);
    else this.#schedule();
  }

  // A feed that gives "refreshSeconds" is read again after that long. The notes on screen stay up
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
      this.#all = false;
      this.#note.textContent = symbol;
      this.#body.replaceChildren(el('div', { class: 'state', text: 'Loading…' }));
    }
    try {
      if (!symbol) throw new Error('No symbol chosen. Set a "symbol" on this element.');
      const source = await resolveSource(this, 'notes');
      const feed = await loadNotes(source.template, symbol, source.base, source.live);
      if (request !== this.#request || this.#given) return;
      this.#show(feed, fillTemplate(source.template, { symbol }, source.base), source.name);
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

  // Put a feed on screen. `key` names it for "new since you last looked"; with no key nothing is remembered.
  #show(feed, key, name) {
    // What this browser had seen of the feed is read once a feed, so a note stays marked new while the page is open.
    if (key !== this.#feedKey) {
      this.#feedKey = key;
      const seen = key ? readSeen()[key] : null;
      this.#seen = typeof seen === 'number' ? seen : null;
      this.#all = false;
    }
    this.#feed = feed;
    drawModelLine(this.#note, feed);
    sourceLine(this.#note, this, [{ is: feed.symbol === this.getAttribute('symbol') && 'symbol', text: feed.symbol }, { is: 'provider', text: name }, { lead: 'as of ', value: feed.asOf ? formatAsOf(feed.asOf) : '' }]);
    this.#body.replaceChildren(this.#says, this.#figures, this.#read, this.#list);
    this.#draw();
    if (key && feed.notes.length && !this.hasAttribute('compact')) writeSeen(key, Math.max(noteTime(feed.notes[0]), this.#seen ?? 0));
    refreshIssue(this.#body);
    this.dispatchEvent(new CustomEvent('ss-loaded', { detail: { kind: 'notes', feeds: [feed] } }));
  }

  #showGiven() {
    this.#request += 1;
    clearTimeout(this.#timer);
    const errors = validateNotes(this.#given);
    if (errors.length) {
      this.#feed = null;
      this.#body.replaceChildren(errorBlock(new Error(errors[0])));
      return;
    }
    this.#show(this.#given, this.getAttribute('seen-key') || '', '');
  }

  // A "Take down" button for a note the reader may remove. The host page does the removing.
  #remove(note) {
    if (!this.#canRemove || !this.#canRemove(note)) return null;
    const button = el('button', { type: 'button', class: 'link remove', text: 'Take down' });
    button.addEventListener('click', () => this.dispatchEvent(new CustomEvent('ss-remove', { bubbles: true, composed: true, detail: { note } })));
    return button;
  }

  #isNew(note) {
    return this.#seen !== null && noteTime(note) > this.#seen;
  }

  // The line under the sentence. The sentence has said how fresh the newest note is and how many there are
  // (`said`), and the newest note's own chip says which way it leans. So this line says only what neither
  // does: which way the desk last leaned, when that was an older note, and what is new since the last visit.
  // Notes with no sentence over them (a desk's own) get the whole of it here, as before.
  #summary(now, said) {
    const notes = this.#feed.notes;
    const sum = notesSummary(notes, now);
    const newest = notes[0];
    const words = [];
    if (!said) words.push('Newest note ', el('b', { text: agoText(noteTime(newest), now) || whenText(newest.at) }));
    const leaning = notes.find((note) => note.side);
    if (leaning && !(said && leaning === newest)) {
      const way = leaning.side === 'buy' ? 'buying' : 'selling';
      words.push(words.length ? el('span', { class: 'why', text: ' · ' }) : null,
        el('b', { class: leaning.side, text: leaning === newest ? LEAN[leaning.side].toLowerCase() : `${said ? 'Last' : 'last'} leaned to ${way}` }),
        leaning === newest ? null : el('span', { class: 'why', text: ` on ${whenText(leaning.at, false)}` }));
    }
    if (!said) words.push(el('span', { class: 'why', text: ` · ${sum.count} note${sum.count === 1 ? '' : 's'}${sum.count > 1 ? `, ${sum.recent} in the last 30 days` : ''}` }));
    const fresh = notesSince(notes, this.#seen);
    if (fresh) words.push(words.length ? ' ' : null, el('span', { class: 'chip new', text: `${fresh} new since you last looked` }));
    return words.filter(Boolean);
  }

  // The contracts a note names, and the other symbols: a button where the page can show that symbol.
  #names(note) {
    const own = this.#feed.symbol;
    const symbols = [...new Set(note.symbols || [])].filter((symbol) => symbol !== own);
    const contracts = note.contracts || [];
    if (!symbols.length && !contracts.length) return null;
    const row = el('div', { class: 'names' });
    if (contracts.length) row.append('Contracts', ...contracts.map((contract) => el('span', { class: 'tag', text: contract })));
    if (contracts.length && symbols.length) row.append(el('span', { class: 'gap' }));
    if (symbols.length) {
      row.append('Also names', ...symbols.map((symbol) => {
        if (!this.#links.has(symbol)) return el('span', { class: 'tag', text: symbol });
        const button = el('button', { type: 'button', class: 'tag', text: symbol, title: `Show ${symbol}` });
        button.addEventListener('click', () => this.dispatchEvent(new CustomEvent('ss-pick', { bubbles: true, composed: true, detail: { symbol, target: null, note } })));
        return button;
      }));
    }
    return row;
  }

  #chips(note) {
    return [
      note.side ? el('span', { class: `chip ${note.side}`, text: LEAN[note.side] }) : null,
      note.label ? el('span', { class: 'chip label', text: note.label }) : null,
      this.#isNew(note) ? el('span', { class: 'chip new', text: 'New' }) : null,
    ];
  }

  // A note's text, as its provider wrote it. Words the provider marked are underlined (src/emphasis.js), and
  // nothing else in it is read as anything but text. Notes the page gave (a desk's own) are not a provider's
  // feed: they are shown exactly as typed.
  #words(text) {
    return this.#given ? [text] : marked(text);
  }

  // The newest note, whole. A long one is cut at seven lines with a button to read the rest.
  #first(note, now) {
    const ago = agoText(noteTime(note), now);
    const text = el('div', { class: 'text clamp' }, ...this.#words(note.text));
    const more = el('button', { type: 'button', class: 'link', text: 'Read the whole note', hidden: '' });
    more.addEventListener('click', () => {
      text.classList.remove('clamp');
      more.hidden = true;
    });
    // Only a note that is in fact cut gets the button. That is known once it has been laid out.
    requestAnimationFrame(() => {
      if (text.isConnected && text.scrollHeight > text.clientHeight + 2) more.hidden = false;
    });
    return el('article', { class: 'note first' },
      el('div', { class: 'meta' }, el('span', { class: 'when', text: whenText(note.at) }), ago ? el('span', { class: 'why', text: ago }) : null,
        ...this.#chips(note), note.author ? el('span', { class: 'why', text: `by ${note.author}` }) : null),
      note.title ? el('h3', { text: note.title }) : null, text, more, this.#names(note), this.#remove(note));
  }

  // An older note: one line that opens to the whole of it.
  #older(note) {
    const line = el('span', { class: 'line' });
    const brief = plainText(note.text).replace(/\s+/g, ' ');
    if (note.title) line.append(el('b', { text: note.title }), el('span', { class: 'rest why', text: ` ${brief}` }));
    else line.append(el('span', { class: 'rest', text: brief }));
    return el('details', { class: 'note' },
      el('summary', {}, el('span', { class: 'when', text: whenText(note.at, false) }), ...this.#chips(note), line),
      el('div', { class: 'open' }, el('div', { class: 'text' }, ...this.#words(note.text)), this.#names(note),
        el('div', { class: 'by', text: [whenText(note.at), note.author ? `by ${note.author}` : ''].filter(Boolean).join(' · ') }), this.#remove(note)));
  }

  #draw() {
    const feed = this.#feed;
    const notes = feed.notes;
    const now = Date.now();
    // The sentence reads a provider's notes. Notes a page gave (a desk's own) are not a provider's feed, and
    // an empty list already says so in the line below.
    const said = !this.#given && notes.length > 0;
    say(this.#says, said ? readNotes(feed, now, { named: !this.hasAttribute('headed') }) : '');
    // On every card but a small one the sentence is drawn as figures, and kept whole for a screen reader.
    drawFigures(this.#figures, said && !this.hasAttribute('compact') ? notesFigures(feed, now) : null, this.#says);
    if (!notes.length) {
      this.#read.replaceChildren();
      this.#read.hidden = true;
      this.#list.replaceChildren(el('div', { class: 'none', text: this.getAttribute('empty-text') || readNotes(feed, now, { named: !this.hasAttribute('headed') }) }));
      return;
    }
    const words = this.#summary(now, said);
    this.#read.hidden = !words.length;
    this.#read.replaceChildren(...words);
    const asked = Number.parseInt(this.getAttribute('limit') || '', 10);
    const limit = Number.isFinite(asked) && asked > 0 ? asked : 6;
    const shown = this.#all ? notes : notes.slice(0, limit);
    const older = el('div', { class: 'older' }, ...shown.slice(1).map((note) => this.#older(note)));
    if (notes.length > shown.length) {
      const left = notes.length - shown.length;
      const more = el('button', { type: 'button', class: 'link', text: `Show ${left} older note${left === 1 ? '' : 's'}` });
      more.addEventListener('click', () => {
        this.#all = true;
        this.#draw();
      });
      older.append(more);
    }
    this.#list.replaceChildren(this.#first(notes[0], now), older);
  }
}

if (!customElements.get('signal-notes')) customElements.define('signal-notes', SignalNotes);
