// The My Signals page (/quantitative-signals/index.html).
//
// Eight cards, each a small view of one signal. Five show one symbol and follow the page's one picker.
// Three are ranked lists that cover every symbol.
//
// Who sees what is decided by plan() in assets/my-signals-cards.js, and this file draws what it gives:
//   signed in    SignalShopper's own signals, read from the database through the views of /signals/src.
//                One line says they are real and which run they are from (signal-run-line.js). The picker
//                offers the symbols that run holds.
//   signed out   sample providers, each card marked "Sample data", and one line that says to sign in.
//                No view and no run line is pointed at SignalShopper's own provider, so nothing is asked
//                of the database.
//
// This file names no provider itself. A view is made only from a card of the plan.
//
// When no run is open to the account, the line over the cards says so once, and each card is a short row: its
// name, its own line and its link. The views stay on the page, out of sight, and go on looking.
//
// The page gives: #state (the line over the cards), #why, #symbol (a select), and for each card an element
// with data-card, holding .clip (where the view goes), [data-sample] (the "Sample data" mark),
// [data-note] and a.live-link.
//
// The Engine link is the site header's (assets/site-header.js). It is drawn there, and only after the
// database has said the person is on the panel's list (panelRole in /signals/src/desk.js).

import '/signals/src/embed.js';
import '/signals/src/signal-run-line.js';
import { DEFAULT_PROVIDERS_URL, liveFor, listedProviders, lockedOut, readerSignedIn, runSymbols, onShown } from '/signals/src/source.js';
import { providerGaps, gapDrawer, signInLink } from '/signals/src/page-states.js';
import { FeedHeld } from '/signals/src/feed.js';
import { readWatch } from '/signals/src/watch.js';
import { SIGN_IN_EVENT, createDesk } from '/signals/src/desk.js';
import { DESK } from '/signals/src/desk-config.js';
import { mountEmail } from '/assets/my-signals-email.js';
import { HOUSE, plan } from '/assets/my-signals-cards.js';

const $ = (id) => document.getElementById(id);
const ui = { state: $('state'), why: $('why'), symbol: $('symbol') };
const boxes = new Map([...document.querySelectorAll('[data-card]')].map((box) => [box.dataset.card, box]));

const make = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children.filter((child) => child !== null && child !== undefined && child !== ''));
  return node;
};

// Who was signed in when the page was drawn. The whole page differs between a visitor and a signed-in
// person, so when that changes the page is loaded again.
const signedIn = readerSignedIn();
const reader = signedIn && createDesk(DESK);
const email = reader && mountEmail(document.querySelector('#signal-email'), reader);

let providers = [];
let now = null; // what plan() last gave
let run = ''; // what the database last said of the house's run: 'shown' or 'none'
let line = null; // the run line, kept while the symbol changes so that it does not read again

// ---------- a view taller than its card is cut, with a fade ----------

// The heat map is cut around its middle, where the last price is.
const fit = new ResizeObserver((entries) => {
  for (const { target } of entries) {
    const clip = target.parentElement;
    if (!clip || !clip.classList.contains('clip')) continue;
    const over = clip.scrollHeight - clip.clientHeight;
    const middle = over > 2 && clip.hasAttribute('data-middle');
    clip.parentElement.classList.toggle('cut', over > 2);
    clip.parentElement.classList.toggle('middle', middle);
    clip.scrollTop = middle ? over / 2 : 0;
  }
});

// ---------- drawing ----------

// One card: its view, its mark, its note and its link. A card that shows what it showed is left alone.
function drawCard(card) {
  const box = boxes.get(card.id);
  if (!box) return;
  const clip = box.querySelector('.clip');
  const key = JSON.stringify([card.provider, card.symbol]);
  if (clip.dataset.shows !== key) {
    clip.dataset.shows = key;
    clip.toggleAttribute('data-middle', Boolean(card.middle));
    for (const old of clip.children) fit.unobserve(old);
    if (!card.provider) {
      clip.replaceChildren(make('p', { className: 'nothing', textContent: 'No preview available for this signal.' }));
    } else {
      // A new element each time, so the view reads its symbol from the start.
      const view = document.createElement(card.tag);
      view.setAttribute('provider', card.provider);
      if (card.symbol) view.setAttribute('symbol', card.symbol);
      for (const [name, value] of Object.entries(card.attrs || {})) view.setAttribute(name, value);
      view.setAttribute('theme', 'dark');
      view.setAttribute('compact', '');
      clip.replaceChildren(view);
      fit.observe(view);
    }
  }
  const mark = box.querySelector('[data-sample]');
  if (mark) mark.hidden = !(card.isSample && card.provider);
  const note = box.querySelector('[data-note]');
  if (note) {
    note.textContent = card.note;
    note.hidden = !card.note;
  }
  const link = box.querySelector('a.live-link');
  if (link) {
    link.hidden = !card.href;
    if (card.href) link.href = card.href;
    const name = box.querySelector('.signal-title span')?.textContent;
    if (name) link.setAttribute('aria-label', `Open in Providers, ${name}`);
  }
}

// The line over the cards: what the figures are, and for a signed-in reader which run they are from.
function drawState() {
  if (now.mode === 'real') {
    if (!line) {
      line = document.createElement('signal-run-line');
      line.setAttribute('theme', 'dark');
      line.setAttribute('provider', now.runLine);
    }
    line.setAttribute('symbol', now.symbol);
    if (!line.isConnected) {
      ui.state.replaceChildren(make('span', { className: 'real' }, make('b', { textContent: 'Real market data' })), line);
    }
  } else {
    line = null;
    const link = now.signIn ? signInLink() : null;
    if (link) link.textContent = 'Sign in for market data';
    ui.state.replaceChildren(make('span', { className: 'badge', textContent: 'Sample data' }), make('span', { textContent: 'Figures are invented.' }), link || '');
  }
  ui.state.dataset.mode = now.mode;
  // "Real market data" is not said over cards that have none: when the database has answered that no run is
  // open to this account, the line under this one says so in its place.
  ui.state.hidden = now.mode === 'real' && run === 'none';
}

// What is missing and why, in the words the Providers page uses (/signals/src/page-states.js). Said for the
// real signals only: no run open to this account, a symbol the address named that is not held, and symbols
// the list names that the run does not hold.
const drawWhy = gapDrawer({ top: ui.why, engine: 'panel.html' });
const SAID = ['none', 'asked', 'unheld'];
function why() {
  const gaps = now.mode === 'real' ? providerGaps(now.house, { asked: now.missed, shown: now.symbol, run }) : [];
  drawWhy(gaps.filter((gap) => SAID.includes(gap.gap)));
  shorten(gaps.some((gap) => gap.gap === 'none'));
}

// The cards as short rows, only while the line over them says that no run is open to this account. A view then has
// nothing to show but that same sentence, so its box is out of sight, with any control in it. A screen reader is
// still told it at each card, in the view's own words.
function shorten(short) {
  for (const box of boxes.values()) {
    box.closest('.signal-grid').classList.toggle('short', short);
    const said = box.querySelector('[data-unpublished]');
    if (!short) said?.remove();
    else if (!said) {
      const words = make('p', { className: 'visually-hidden', textContent: new FeedHeld('none', { gone: true }).message });
      words.dataset.unpublished = '';
      box.querySelector('.signal-header').append(words);
    }
  }
}

function fillPicker() {
  ui.symbol.replaceChildren(...now.symbols.map((symbol) => new Option(symbol, symbol)));
  ui.symbol.value = now.symbol;
  const lab = document.getElementById('open-lab');
  if (lab) {
    lab.hidden = !signedIn || !['SPY', 'QQQ'].includes(now.symbol);
    if (!lab.hidden) {
      lab.href = 'lab.html?symbol=' + now.symbol;
      lab.textContent = 'Simulate ' + now.symbol + ' in Signal Lab';
    }
  }
  ui.symbol.disabled = now.symbols.length < 2;
}

function draw(asked) {
  const house = providers.find((provider) => provider.id === HOUSE);
  now = plan(providers, { locked: lockedOut(house), asked, watched: readWatch() });
  drawState();
  fillPicker();
  if (email) email.symbol(now.mode === 'real' && run !== 'none' ? now.symbol : '');
  for (const card of now.cards) drawCard(card);
  why();
}

// Another symbol, picked on this page. The address keeps it, so the page can be linked to and loaded again.
function choose(symbol) {
  if (!now || !now.symbols.includes(symbol)) return;
  draw(symbol);
  const url = new URL(location.href);
  url.searchParams.set('symbol', now.symbol);
  history.replaceState(null, '', url);
}

// ---------- wiring ----------

ui.symbol.addEventListener('change', () => choose(ui.symbol.value));

// A symbol pressed on the run line shows that symbol.
ui.state.addEventListener('ss-pick', (event) => {
  const symbol = event.detail?.symbol;
  if (!now || !now.symbols.includes(symbol)) return;
  event.preventDefault(); // taken here: the link is not followed
  if (symbol !== now.symbol) choose(symbol);
});

// Keep card shortcuts and their confirmation tied to an available symbol when
// a publication replaces the run while the reader has the page open.
let observed;
onShown(async (id, row) => {
  if (id !== HOUSE || !reader || now?.mode !== 'real') return;
  const key = typeof row?.run === 'string' ? row.run : null;
  const at = Date.parse(row?.shown_at);
  const prior = observed;
  if (prior && (at < prior.at || (prior.key === key && !prior.retry))) return;
  const current = observed = { key, at };
  run = key ? 'shown' : 'none';
  const house = now.house;
  if (key && (prior || !house.listed)) {
    const listed = house.listed || house.symbols;
    const symbols = await runSymbols({ ...house, symbols: listed }, reader);
    if (current !== observed || !reader.signedIn()) return;
    current.retry = symbols === listed;
    if (!current.retry && symbols.length && (symbols.length !== now.symbols.length ||
        symbols.some((value,i) => value !== now.symbols[i]))) {
      const selected = now.symbol;
      providers = providers.map(p => p.id === HOUSE ? { ...house, symbols, listed } : p);
      draw(selected);
      if (selected !== now.symbol) {
        const url = new URL(location.href);
        url.searchParams.set('symbol', now.symbol);
        history.replaceState(null, '', url);
      }
      return;
    }
  }
  email.symbol(key ? now.symbol : '');
  drawState();
  why();
});

// A view that looked again by itself has a feed, while the page still says that no run is open: no new run is told to a
// page without its socket. What it shows must be in sight at once, so the line goes and the cards are whole again. The
// run is then asked for, once. What was heard last is kept, to be heard again: so an answer that is the same counts, and
// one of another run brings that run's symbols to the picker. The event does not bubble, so it is heard on its way down.
document.addEventListener('ss-loaded', (event) => {
  if (now?.mode !== 'real' || run !== 'none' || !event.target.closest?.('[data-card]')) return;
  run = 'shown';
  if (observed) observed.retry = true;
  drawState();
  why();
  const live = liveFor(now.house);
  live?.forget();
  live?.shown(HOUSE).catch(() => {}); // not had: the views show what they have, and look again
  line?.renew?.(); // the line over the cards says which run it is: it reads the same answer
}, true);

// Someone signed in or out, here or in another tab: the page is loaded again for whoever is looking now.
const changed = () => { if (readerSignedIn() !== signedIn) location.reload(); };
globalThis.addEventListener(SIGN_IN_EVENT, changed);
globalThis.addEventListener('storage', changed);
globalThis.addEventListener('pageshow', (event) => { if (event.persisted) changed(); });

async function start() {
  try {
    providers = await listedProviders(DEFAULT_PROVIDERS_URL);
  } catch {
    ui.state.replaceChildren(make('span', { role: 'alert', textContent: 'Signals unavailable. Reload to check the provider list.' }));
    ui.state.hidden = false;
    return;
  }
  draw(new URLSearchParams(location.search).get('symbol') || '');
}

start();
