// The symbol page: every view the listed providers have of one symbol, on one page, with a watch list.
//
// The Live Signals page (app.js) shows one provider at a time. This page turns that round: pick a symbol and
// it draws each provider's notes, zones, heat map, contract history, profile, expected move, trades and
// health for it, one panel a view. A chip for each kind of view shows or hides it, a star keeps the symbol on
// the reader's watch list, and the watched symbols sit in the bar as chips. What is shown and what is watched
// are kept in the reader's own browser.
//
// Real numbers and invented ones are kept apart. For a symbol a provider with real numbers serves, or keeps on
// its own list on a night its run has nothing for it, the sample providers are left out (`providersFor` in
// watch.js). Where samples are shown, each of their panels carries a "Sample data" mark in its head. A host
// page's own #sample mark is kept hidden.
//
// A provider whose signals are for signed-in people is not drawn for a visitor one locked panel a view. It
// has one small card that says which views it has of the symbol, with one Sign in button, and no view is
// pointed at it. The views the visitor can read are drawn as they are for a symbol only samples serve
// (src/page-states.js). Signed in, nothing of this applies.
//
// Each panel has one head, and it says each thing once: what kind of view it is, whose numbers they are, the
// "Sample data" mark where they are invented, and "as of" once the view's feed is in (`panelHead`, watch.js).
// The view under it is told so with "headed", and writes no heading, provider or symbol of its own.
//
// One panel is the page's own and not a provider's: where two models differ (src/signal-differ.js). It is
// drawn under the heat maps once one of them, loaded, carries a model's prices of calls and puts. Where one heat
// map sits beside the zones, it is drawn under the two of them. It compares the heat maps the page has already
// loaded, and asks for nothing. With one model on the page it says plainly that it has nothing to show, and while
// another heat map is not in yet it says that. The reader can hide it as any other view.
//
// Over the panels is the view strip of the Providers page (src/signal-view-strip.js): one tile for each card now
// on the page, in the page's order, a panel a card, and a desk's own notes for a reader who is signed in. A press
// brings that card up under the strip, which stays at the top of the window while the page scrolls and marks the
// tile of the card in view. Two cards of one name, as two providers' heat maps, each say on their tile whose
// they are.
//
// The host page gives: #symbol (a <signal-picker>, or a <select>, which is swapped for one: signal-picker.js),
// #watch (a button), #move, #show, #panels, #empty, #page-error,
// and may give #sample, a <signal-watchlist id="watching">, a <signal-desk-notes id="desk">, #runs:
// a place for the run line of each provider whose feeds are held in the database (signal-run-line.js),
// and #locked, a place for the cards of providers a visitor cannot read. Without one they sit over the panels.
// It may give the view strip a place too, an element whose id is "view-strip". Without one it sits over the panels.
// On <body>: data-theme ("light" or "dark", for a page with one fixed look) and data-live (the Live Signals
// page's address, to link each panel to its provider there).

import './embed.js';
import './signal-desk-notes.js';
import './signal-run-line.js';
import './signal-differ.js';
import './signal-view-strip.js';
import { wireStrip } from './view-strip-wiring.js';
import { symbolPicker } from './signal-picker.js';
import { keepItems } from './styles.js';
import { loadMoves, movesNext } from './feed.js';
import { DIFFER_NAME, DIFFER_WHAT, pricesContracts } from './differ.js';
import { DEFAULT_PROVIDERS_URL, liveFor, listedProviders, onShown } from './source.js';
import {
  SECTIONS, symbolList, symbolSections, panelHead, figuresAge, movesProvider, formatMove,
  readWatch, saveWatch, toggleWatch, watchFull, readCustomProviders, WATCH_LIMIT,
} from './watch.js';
import { SIGN_IN_EVENT } from './desk.js';
import { openTo, providerLabel, lockedWords, lockedPanel, symbolGaps, gapDrawer, pageRuns } from './page-states.js';

const PREFS_KEY = 'signalshopper.symbolPage';
const $ = (id) => document.getElementById(id);
const ui = {
  picker: $('view-picker'), count: $('view-count'),
  symbol: $('symbol'), watch: $('watch'), move: $('move'), show: $('show'), panels: $('panels'), empty: $('empty'),
  pageError: $('page-error'), sample: $('sample'), watching: $('watching'), desk: $('desk'), runs: $('runs'), locked: $('locked'),
};
// The cards of providers a visitor cannot read. A host page written before they were added has no place for them.
if (!ui.locked) {
  ui.locked = Object.assign(document.createElement('div'), { id: 'locked' });
  ui.panels.before(ui.locked);
}
ui.locked.classList.add('locked-list');
// What is missing and why, one line a gap: over the panels, and under them for the views nobody has of the symbol.
ui.why = $('why') || Object.assign(document.createElement('div'), { id: 'why', hidden: true });
if (!ui.why.isConnected) ui.locked.before(ui.why);
ui.whyFoot = $('why-foot') || Object.assign(document.createElement('div'), { id: 'why-foot', hidden: true });
if (!ui.whyFoot.isConnected) ui.panels.after(ui.whyFoot);
for (const box of [ui.why, ui.whyFoot]) box.classList.add('why-list');
// A line that comes while the page is open, as when a new run leaves the symbol out, is told to a screen reader
// when it next pauses. The box of lines is hidden while it has none, and a place that appears with its words
// already in it is told by some screen readers and not by others. So the lines are told through a place of their
// own, which is always on the page and never seen, as the picker and the run line each have one; the box itself
// is not marked. The lines under the views are not told: they say what was never there.
ui.told = document.createElement('div');
ui.told.setAttribute('role', 'status');
ui.told.setAttribute('aria-live', 'polite');
// Out of sight by its own style, as the class "sr" is inside a view (src/styles.js): a host page has no such class.
Object.assign(ui.told.style, { position: 'absolute', width: '1px', height: '1px', overflow: 'hidden', clipPath: 'inset(50%)', whiteSpace: 'nowrap' });
ui.why.before(ui.told);
const drawWhy = gapDrawer({ top: ui.why, foot: ui.whyFoot, engine: document.body.dataset.engine || 'panel.html' });
const theme = document.body.dataset.theme || '';
const live = document.body.dataset.live || '';
// The page's own picker stands where the host page put its symbol list, whichever way it wrote it.
ui.symbol = symbolPicker(ui.symbol, { theme });

// ---------- the view strip ----------

// One tile for each card the page shows, side by side over the panels, and a press jumps to that card
// (src/signal-view-strip.js). A host page may give it a place. One written before it was added does not: it then
// sits just over the panels, under the run lines and a locked provider's card, so nothing the page had at its top
// moves and the tiles are next to the cards they lead to.
ui.strip = $('view-strip') || Object.assign(document.createElement('signal-view-strip'), { id: 'view-strip' });
// The Heat map's preview on its tile is drawn in the page's one fixed look, as the map is, unless the page has
// told the strip already.
if (theme && !ui.strip.hasAttribute('theme')) ui.strip.setAttribute('theme', theme);
if (!ui.strip.isConnected) ui.panels.before(ui.strip);

// The bar the symbol's picker is in: the block of the page that holds it. Its own lists open downwards, the
// picker's and a host page's Views, and the tiles are under it. So the bar stands over the strip, and its lists
// open over the tiles and not behind them.
const bar = (() => {
  let at = ui.symbol;
  while (at.parentElement && at.parentElement !== document.body) at = at.parentElement;
  return at;
})();
bar.style.zIndex = '21'; // the strip's own is 20 (src/signal-view-strip.js)
// A host page may keep that bar at the top of the window while the page scrolls, as the front end's own page does
// on a screen with room. The strip then stays under the bar, and a card is brought up under the two.
const barKept = () => (getComputedStyle(bar).position === 'sticky' ? bar.getBoundingClientRect().height : 0);

// The cards the strip may have a tile for, in the page's order: each panel on show, by its own id, with the
// heading the page wrote over it, its kind's drawing and whose it is. A desk's notes have a tile for a reader who
// is signed in: signed out, the bar is one more way to sign in, under the panels. On a site with no desks it is
// not drawn at all.
function stripCards() {
  const cards = [...ui.panels.children].map((panel) => {
    const section = sections.find((one) => panelId(one) === panel.dataset.id);
    const said = { name: panel.querySelector('.panel-name')?.textContent || '', icon: panel.dataset.key, by: section ? providerLabel(section.provider) : '' };
    return [panel.dataset.id, panel, said];
  });
  const desk = ['desk', reader.signedIn && ui.desk && !ui.desk.hasAttribute('off') ? ui.desk : null];
  // A host page's desk notes are under the panels, or over them.
  if (ui.desk?.compareDocumentPosition?.(ui.panels) & 4) cards.unshift(desk);
  else cards.push(desk);
  return cards;
}
const { draw: drawStrip, jump: jumpTo } = wireStrip(ui.strip, { cards: stripCards, above: barKept });
// A desk's notes say when the reader signs in to them or out.
ui.desk?.addEventListener('ss-desk', drawStrip);

let providers = [];
let reader = openTo([]); // which providers the one looking can read: all of them once signed in
let symbols = [];
let current = '';
let sections = [];
let moveRequest = 0;
let moveTimer = 0;
let lastMoveRefresh = 0; // the moves feed's own "refreshSeconds", kept through a reading that fails
let missed = ''; // the symbol the address named, when no provider has a view of it
// The heat maps of the symbol on show, by their panel's id, once each is loaded: what the panel of where two
// models differ compares. A heat map that is taken off the page is taken out of it. A heat map on show that is
// not in it is still loading, or could not be read.
const gridFeeds = new Map();
let differOn = false; // whether the panel of where two models differ has heat maps to read
const { runs, shown, reset, copy } = pageRuns(() => providers, refreshRun);

// ---------- what the reader has hidden (this browser only) ----------

/** The key under which the panel of where two models differ is shown or hidden, beside the views' keys. */
const DIFFER_KEY = 'differ';

function readHidden() {
  try {
    const saved = JSON.parse(localStorage.getItem(PREFS_KEY) || '{}');
    const keys = [...SECTIONS.map(({ key }) => key), DIFFER_KEY];
    return new Set(Array.isArray(saved?.hidden) ? saved.hidden.filter((key) => keys.includes(key)) : []);
  } catch {
    return new Set();
  }
}

function writeHidden(hidden) {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify({ hidden: [...hidden] }));
  } catch {
    // A private window can refuse storage. The choice still holds until the page is closed.
  }
}

let hidden = readHidden();

// ---------- building ----------

const make = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
};

// Built-in providers are looked up by id; a feed the reader added is given to the view as an address.
function point(view, provider, template) {
  if (provider.custom) {
    view.setAttribute('provider-name', provider.name);
    view.setAttribute('src', template);
  } else {
    view.setAttribute('provider', provider.id);
  }
}

// Lead with the map, then its companion chart. Preserve provider order within each kind.
const priority = ['grid', DIFFER_KEY, 'zones', 'contracts', 'moves', 'profile', 'notes', 'trades', 'health'];
const orderOf = ({ key }) => priority.includes(key) ? priority.indexOf(key) : priority.length;

const panelId = (section) => `${section.key}:${section.provider.id}`;

// A panel's head says how old its figures are, on the visitor's clock (figuresAge in src/watch.js), and is drawn
// again every half minute so the age keeps up while the page stays open. The exact time shows under a mouse, and a
// press on the stamp (a tap on a phone) shows it in place of the age, and the age again on a second press.
//
// A screen reader is told the age and the exact time, once each. The hover text is on the words inside the button:
// on the button itself it is read out as well. Figures a week old or more show their day, which the exact time
// has too, so a screen reader is given the exact time in place of the day.
const AGE_EVERY_MS = 30000;
function drawStamp(stamp) {
  const asOf = stamp.getAttribute('data-asof');
  const age = asOf ? figuresAge(asOf, Date.now()) : null;
  const more = stamp.getAttribute('data-more') || '';
  // A feed may give no time. There is then nothing to press, and what else the head says is plain words (buildPanel).
  const plain = stamp.nextElementSibling;
  plain.textContent = age ? '' : more;
  plain.hidden = Boolean(age) || !more;
  stamp.hidden = !age;
  if (!age) return;
  const exact = stamp.hasAttribute('data-exact');
  stamp.setAttribute('aria-pressed', String(exact));
  const day = !exact && age.state === 'day';
  const shown = make('span', {}, exact ? age.exact : age.words);
  if (day) shown.setAttribute('aria-hidden', 'true');
  const told = exact || age.state === 'clock' ? '' : day ? `As of ${age.exact}` : `, ${age.exact}`;
  const words = make('span', { title: age.exact }, shown);
  if (told) words.append(make('span', { className: 'sr', textContent: told }));
  if (more) words.append(' · ', more);
  stamp.replaceChildren(words);
}
function freshenAges() {
  for (const stamp of document.querySelectorAll('.panel-stamp[data-asof]')) drawStamp(stamp);
}
// In Node, where the tests draw this page, the timer does not keep the process alive.
setInterval(freshenAges, AGE_EVERY_MS)?.unref?.();

function buildPanel(section) {
  const { provider, key, tag, name } = section;
  const view = document.createElement(tag);
  if (theme) view.setAttribute('theme', theme);
  // The panel's head says what the view is, whose it is and as of when. The view says none of it again.
  view.setAttribute('headed', '');
  view.setAttribute('symbol', current);
  view.dataset.provider = provider.id;
  if (key === 'grid') {
    view.setAttribute('panel', 'all');
    view.setAttribute('top', '5');
  }
  point(view, provider, provider[key]);
  // A note that names another symbol on this page's list offers it as a button.
  if (key === 'notes') view.linkSymbols = symbols;

  // One header for the panel and its chart: the facts of `panelHead`, each said once. The view under it says none again.
  view.setAttribute('data-symbol-panel', '');
  const said = panelHead(section);
  const heading = make('h2', { className: 'panel-name', textContent: said.name, title: said.what });
  const stamp = make('button', { type: 'button', className: 'panel-stamp', hidden: true });
  stamp.addEventListener('click', () => { stamp.toggleAttribute('data-exact'); drawStamp(stamp); });
  const plain = make('span', { className: 'panel-stamp', hidden: true }); // the words of a head with no time (drawStamp)
  const head = make('div', { className: 'panel-head' }, make('div', { className: 'panel-title' }, heading, stamp, plain));
  // A sample badge links to its source. Distinguish providers when several offer this view.
  const multiple = sections.filter((item) => item.key === key).length > 1;
  const by = said.sample ? 'Sample data' + (multiple ? ` · ${providerLabel(provider)}` : '') : said.by;
  const source = make(live ? 'a' : 'span', {
    className: 'panel-by' + (live ? ' panel-link' : '') + (said.sample ? ' badge' : ''),
    textContent: by, title: provider.name,
  });
  if (live) {
    const url = new URL(live, document.baseURI);
    url.searchParams.set('provider', provider.id);
    url.searchParams.set('symbol', current);
    source.href = url.href;
    source.setAttribute('aria-label', `${by} · Open ${provider.name} on the Providers page`);
  }
  const close = make('button', { type: 'button', className: 'close', title: `Hide ${name}` }, make('span', { textContent: '×' }));
  close.firstChild.setAttribute('aria-hidden', 'true');
  close.setAttribute('aria-label', `Hide ${name}`);
  close.addEventListener('click', () => setShown(key, false, document.activeElement === close));
  head.append(source, close);

  const panel = make('section', { className: `panel${section.wide ? ' wide' : ''}` }, head, view);
  panel.tabIndex = -1;
  panel.dataset.id = panelId(section);
  panel.dataset.key = key;
  panel.setAttribute('aria-label', said.label);
  // Once the view's feed is in, the head says as of when it is, and a profile is named for its own values.
  view.addEventListener('ss-loaded', (event) => {
    const feed = event.detail?.feed || event.detail?.feeds?.[0];
    if (!feed) return;
    if (feed.symbol !== current) {
      if (!panel.isConnected || (key !== 'contracts' && key !== 'grid')) return;
      stamp.removeAttribute('data-asof');
      stamp.removeAttribute('data-more');
      drawStamp(stamp);
      panel.setAttribute('aria-label', said.label);
      if (key === 'contracts') viewOf('signal-heatmap', provider.id)?.clearLinkedSelection?.();
      if (key === 'grid') {
        viewOf('signal-contracts', provider.id)?.clearLinkedSelection?.();
        if (gridFeeds.delete(panelId(section))) drawDiffer();
      }
      return;
    }
    const now = panelHead(section, feed);
    heading.textContent = now.name;
    stamp.setAttribute('data-asof', feed.asOf || '');
    stamp.setAttribute('data-more', now.more);
    drawStamp(stamp);
    panel.setAttribute('aria-label', now.label);
    // The strip at the top reads the same feed: each time this panel's feed is read again, the strip is drawn
    // again from it, so no figure of the earlier feed stays above the panel's newer ones.
    if (key === 'moves' && provider.id === movesProvider(reader.open, current)?.id) showMove(provider, movesNext(feed), ++moveRequest);
    // A heat map taken off the page while its feed was on the way is still told of it, and is not compared.
    if (key === 'grid' && panel.isConnected) {
      gridFeeds.set(panelId(section), { name: provider.name, sample: Boolean(provider.sample), feed });
      drawDiffer();
    }
  });
  // A panel that has read its feed may be headed anew ("Dealer gamma profile"), is another height, and may have
  // brought the panel of where two models differ. The strip's tiles follow, after the head is written.
  view.addEventListener('ss-loaded', drawStrip);
  return panel;
}

// The panel of where two models differ: under the last heat map, while a heat map on the page that is loaded
// carries a model's prices of calls and puts. It is the page's own, so its head names no provider, and it says
// "Sample data" when either heat map it reads is a sample's.
const gridSections = () => sections.filter(({ key }) => key === 'grid');

function differSides() {
  return gridSections()
    .map((section) => gridFeeds.get(panelId(section)))
    .filter((side) => side && side.feed.symbol === current && pricesContracts(side.feed));
}

// How many kinds of view are on show: what a host page's Views button counts (#view-count). It is the number of
// chips that are pressed, so the panel of where two models differ is one of them while it is on show.
function drawCount() {
  if (!ui.count) return;
  const kinds = new Set(sections.filter(({ key }) => !hidden.has(key)).map(({ key }) => key));
  ui.count.textContent = kinds.size + (differOn && !hidden.has(DIFFER_KEY) ? 1 : 0);
}

function drawDiffer() {
  const sides = differSides();
  let panel = ui.panels.querySelector(`[data-id="${DIFFER_KEY}"]`);
  const had = Boolean(differOn);
  differOn = sides.length > 0;
  if (had !== differOn) drawShow();
  drawCount();
  if (!differOn || hidden.has(DIFFER_KEY)) {
    panel?.remove();
    return;
  }
  if (!panel) panel = buildDiffer();
  const sample = sides.slice(0, 2).some((side) => side.sample);
  const mark = panel.querySelector('.panel-by');
  mark.hidden = !sample;
  const view = panel.querySelector('signal-differ');
  view.setAttribute('symbol', current);
  // A heat map on show whose feed is not in: still loading, or it could not be read. With one model's prices in
  // and another heat map not in, the panel says that, and not that only one model prices the symbol.
  view.waiting = hidden.has('grid') ? 0 : gridSections().filter((section) => !gridFeeds.has(panelId(section))).length;
  view.sides = sides;
  // Under the last heat map. Where one heat map sits beside the zones ("paired", drawPanels), under the two of
  // them: put between them, it would push the zones to the next row on a host page that lays the pair side by
  // side, and leave a hole beside the heat map.
  const maps = [...ui.panels.querySelectorAll('[data-key="grid"]')];
  const beside = ui.panels.classList.contains('paired') ? ui.panels.querySelector('[data-key="zones"]') : null;
  const after = beside || maps[maps.length - 1];
  if (after) {
    if (after.nextElementSibling !== panel) after.after(panel);
  } else if (ui.panels.firstElementChild !== panel) {
    ui.panels.prepend(panel);
  }
}

function buildDiffer() {
  const view = document.createElement('signal-differ');
  if (theme) view.setAttribute('theme', theme);
  view.setAttribute('headed', '');
  view.setAttribute('data-symbol-panel', '');
  const heading = make('h2', { className: 'panel-name', textContent: DIFFER_NAME, title: DIFFER_WHAT });
  const head = make('div', { className: 'panel-head' }, make('div', { className: 'panel-title' }, heading));
  const mark = make('span', { className: 'panel-by badge', textContent: 'Sample data', hidden: true });
  const close = make('button', { type: 'button', className: 'close', title: `Hide ${DIFFER_NAME}` }, make('span', { textContent: '×' }));
  close.firstChild.setAttribute('aria-hidden', 'true');
  close.setAttribute('aria-label', `Hide ${DIFFER_NAME}`);
  close.addEventListener('click', () => setShown(DIFFER_KEY, false, document.activeElement === close));
  head.append(mark, close);
  const panel = make('section', { className: 'panel wide' }, head, view);
  panel.tabIndex = -1;
  panel.dataset.id = DIFFER_KEY;
  panel.dataset.key = DIFFER_KEY;
  panel.setAttribute('aria-label', DIFFER_NAME);
  return panel;
}

// The panels of the views on show, in order. One already on the page stays where it is, so its view is not
// loaded again; a new one goes in before the next panel that is there.
function drawPanels({ byRun = false } = {}) {
  const wanted = sections.filter(({ key }) => !hidden.has(key));
  const ids = new Set(wanted.map(panelId));
  let lost = false; // a panel that held the keyboard is taken away
  for (const panel of [...ui.panels.children]) {
    if (panel.dataset.id === DIFFER_KEY || ids.has(panel.dataset.id)) continue;
    gridFeeds.delete(panel.dataset.id);
    lost = lost || panel.contains(document.activeElement);
    panel.remove();
  }
  const have = new Map([...ui.panels.children].map((panel) => [panel.dataset.id, panel]));
  have.delete(DIFFER_KEY);
  let next = null;
  for (const section of [...wanted].reverse()) {
    const id = panelId(section);
    if (have.has(id)) {
      next = have.get(id);
    } else {
      const panel = buildPanel(section);
      ui.panels.insertBefore(panel, next);
      next = panel;
    }
  }
  // The first two panels are a pair when they are one heat map and the zones: a host page may lay them side by
  // side. The panel of where two models differ is not one of `wanted`, and goes under the pair (drawDiffer).
  ui.panels.classList.toggle('paired', wanted[0]?.key === 'grid' && wanted[1]?.key === 'zones');
  drawDiffer(); // it also writes the count of kinds on show
  // A locked provider's card already says what there is of the symbol, so nothing is said beside it. Where the samples'
  // views are left out for the symbol (providersFor, src/watch.js) a listed provider has a view of it, so "no listed
  // provider has a view" would be untrue: the page says there that none is shown until a run holds the symbol again,
  // and only where the line over the panels says that the run shown has nothing for it (symbolGaps, src/page-states.js).
  // The samples are asked by themselves, with a name watch.js has always given, and not with a newer one: a
  // browser may hold an older watch.js beside this script for a while after a publication, and a name that
  // script does not give would stop this page. With an older watch.js nothing is left out, and this is as it was.
  const leftOut = !sections.length && symbolSections(reader.open.filter((provider) => provider.sample), current).length > 0;
  const unheld = leftOut && symbolGaps(providers, current, { reader, runs }).some(({ gap }) => gap === 'unheld');
  if (unheld) ui.empty.textContent = `No view of ${current} is shown until a run holds it again.`;
  else if (!sections.length) ui.empty.textContent = `No listed provider has a view of ${current}.`;
  else if (!wanted.length) ui.empty.textContent = `All ${current} views are hidden. Open Views to show a chart.`;
  ui.empty.hidden = wanted.length > 0 || (!sections.length && (ui.locked.childElementCount > 0 || (leftOut && !unheld)));
  drawStrip();
  // The keyboard was in a panel that a new run took away with the symbol's views: it would be left on the page
  // itself, at no control. It goes to the symbol's picker, the page's first control, and the page is not moved to
  // it. Only a run does this. A reader who took the panel away themselves is put on that view's chip when the
  // keyboard was on the × (setShown), and is otherwise left alone: a browser that does not put the keyboard on a
  // pressed button puts it on the panel, and a press with a pointer must move nothing.
  if (lost && byRun) ui.symbol.focus?.({ preventScroll: true });
}

// One small card for each provider that has views of the symbol and is for signed-in people, when nobody is.
function drawLocked() {
  ui.locked.replaceChildren(...reader.shutFor(current).map((provider) => lockedPanel(lockedWords(provider, { symbol: current }), { small: true })));
}

// One chip for each kind of view some provider has of this symbol. Pressed means shown.
// The chips are drawn again whenever the panel of where two models differ comes or goes, which is also when a
// reader has just pressed the Heat map chip, or the × of a heat map. So a chip that stays is left where it is
// (keepItems, src/styles.js): the reader's focus is on it, and a button that is taken out loses it.
function drawShow() {
  const kinds = SECTIONS.filter(({ key }) => sections.some((section) => section.key === key));
  if (differOn) kinds.push({ key: DIFFER_KEY, name: DIFFER_NAME });
  kinds.sort((a, b) => orderOf(a) - orderOf(b));
  const names = new Map(kinds.map(({ key, name }) => [key, name]));
  keepItems(ui.show, [...names.keys()], (key) => buildChip(key, names.get(key)));
  // A chip that stayed says how many providers have the view of this symbol, which a new symbol can change.
  for (const chip of ui.show.querySelectorAll('[data-view]')) updateChip(chip, chip.dataset.view);
  ui.show.parentElement.hidden = kinds.length === 0;
}

// The chip of one kind of view, and beside it, on a host page with a Views button, the arrow that goes to its panel.
function buildChip(key, name) {
  const chip = make('button', { type: 'button', className: 'chip', textContent: name });
  chip.dataset.view = key;
  chip.setAttribute('aria-label', name);
  updateChip(chip, key);
  chip.addEventListener('click', () => setShown(key, hidden.has(key)));
  if (!ui.picker) return chip;
  const jump = make('button', { type: 'button', className: 'jump', title: `Go to ${name}`, textContent: '↓' });
  jump.setAttribute('aria-label', jump.title);
  jump.addEventListener('click', () => {
    ui.picker.open = false;
    if (hidden.has(key)) setShown(key, true);
    // As a press on its tile: under the strip that stays at the top of the window, not behind it.
    jumpTo(ui.panels.querySelector(`[data-key="${key}"]`).dataset.id);
  });
  return make('div', { className: 'view-option' }, chip, jump);
}

const chipOf = (key) => ui.show.querySelector(`[data-view="${key}"]`);

function updateChip(chip, key) {
  const count = sections.filter(section => section.key === key).length;
  chip.setAttribute('aria-pressed', hidden.has(key) ? 'false' : 'true');
  chip.title = `${hidden.has(key) ? 'Show' : 'Hide'} ${chip.textContent}${count > 1 ? ` (${count} providers)` : ''}`;
}

function setShown(key, shown, returnFocus = false) {
  if (shown) hidden.delete(key);
  else hidden.add(key);
  writeHidden(hidden);
  const chip = chipOf(key);
  if (chip) updateChip(chip, key);
  drawPanels();
  // The × that was pressed has gone with its panel: focus goes to the view's chip, which shows it again. The
  // chips may have been drawn again with the panels, so the chip is looked for now, not before.
  if (returnFocus) {
    if (ui.picker) ui.picker.open = true;
    chipOf(key)?.focus();
  }
}

function drawWatch() {
  if (!current) return;
  const watched = readWatch();
  const on = watched.includes(current);
  const full = !on && watchFull(watched);
  ui.watch.setAttribute('aria-pressed', on ? 'true' : 'false');
  ui.watch.textContent = on ? '★ Watching' : '☆ Watch';
  ui.watch.disabled = full;
  ui.watch.title = full ? `The watch list holds ${WATCH_LIMIT} symbols. Take one off to add another.`
    : on ? `Take ${current} off the watch list` : `Keep ${current} on the watch list`;
  if (ui.watching) {
    ui.watching.hidden = watched.length === 0;
    ui.watching.setAttribute('symbol', current);
  }
  ui.symbol.watched = watched; // the picker lists the watched symbols first
}

// The symbol's one-day expected move, from the first provider that gives one. `again` reads the feed again and
// keeps the strip on show until the newer reading is in; a reading that fails leaves it as it was.
async function drawMove(again = false) {
  const request = ++moveRequest;
  clearTimeout(moveTimer);
  if (!again) {
    ui.move.replaceChildren();
    ui.move.hidden = true;
  }
  const provider = movesProvider(reader.open, current);
  if (!provider) return;
  let feed = null;
  try {
    feed = await loadMoves(provider.moves, current, provider.base, liveFor(provider));
  } catch {
    // the Moves panel says what went wrong with the feed
  }
  if (request !== moveRequest) return;
  if (feed) showMove(provider, movesNext(feed), request);
  // A feed that gives "refreshSeconds" is read again after that long. While the Expected move panel is on show,
  // its own reading redraws the strip (buildPanel); while it is hidden, nothing else reads the feed, so the strip does.
  if (feed || !again) lastMoveRefresh = feed?.refreshSeconds || 0;
  const delay = lastMoveRefresh * 1000;
  if (delay) moveTimer = setTimeout(function look() {
    if (document.hidden || !hidden.has('moves')) moveTimer = setTimeout(look, delay);
    else drawMove(true);
  }, delay);
}

// The strip, drawn from one reading of the moves feed. A request that is no longer the last one draws nothing.
function showMove(provider, next, request) {
  if (request !== moveRequest) return;
  if (!next) {
    ui.move.replaceChildren();
    ui.move.hidden = true;
    return;
  }
  const price = (amount) => amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const label = make('span', { className: 'move-label', textContent: '1-day expected move' });
  const source = make('span', { className: 'move-source', textContent: provider.sample ? 'Sample data' : provider.name, title: provider.name });
  if (provider.sample) source.classList.add('badge');
  const quote = make('span', { className: 'move-quote' },
    label, source, make('b', { textContent: formatMove(next.expected) }),
    make('span', { className: 'move-share', textContent: `${(next.share * 100).toFixed(2)}%` }));
  const band = make('span', { className: 'move-range' },
    make('span', { textContent: price(next.low) }),
    make('strong', { textContent: `Last ${price(next.last)}` }),
    make('span', { textContent: price(next.high) }));
  band.setAttribute('role', 'group');
  band.setAttribute('aria-label', `One-day range from ${provider.name}`);
  ui.move.replaceChildren(quote, band);
  ui.move.hidden = false;
}

function fillPicker() {
  const listed = symbols.includes(current) ? symbols : [current, ...symbols];
  ui.symbol.symbols = listed;
  // A symbol the page would show no view of, because the run shown has nothing for it, is marked before the press:
  // one that a provider read here keeps on its own list while its run does not hold it. A provider has `listed`
  // only when its run's symbols were read from the database (src/source.js), so no sample has it and no feed of
  // the reader's own. A symbol some other provider has a view of is not marked: its page is not empty. To a visitor
  // none is: a provider locked to them is not among those read. The rule is written here with names watch.js has
  // always given, since a browser can hold an older watch.js beside this script for a while.
  // Only a provider that draws a view is asked, as the page's own line asks (symbolGaps, src/page-states.js): of a
  // provider with the ranked lists alone the page says nothing about a run, so its symbol is not marked either.
  const draws = (provider) => SECTIONS.some(({ key }) => provider[key]);
  const keeps = (provider, symbol) => draws(provider) && Array.isArray(provider.listed) && provider.listed.includes(symbol) && !provider.symbols?.includes(symbol);
  ui.symbol.missing = listed.filter((symbol) => reader.open.some((provider) => keeps(provider, symbol)) && !symbolSections(reader.open, symbol).length);
  ui.symbol.value = current;
}

// What is missing for the symbol on show, and why (src/page-states.js). The lines over the views are then told: those
// that are seen at once, not the ones folded away. The page's first drawing is not told, since a reader who has just
// come to the page reads its lines with it; every later change is, and lines that go leave the place empty.
let told = null; // the lines last drawn over the views, and null before the first drawing
const why = () => {
  drawWhy(symbolGaps(providers, current, { asked: missed, reader, runs }));
  const lines = ui.why.hidden ? '' : [...ui.why.children].filter((one) => one.localName === 'p').map((one) => one.textContent).join(' ');
  if (lines === told) return;
  if (told !== null) ui.told.textContent = lines;
  told = lines;
};

onShown(shown);

function refreshRun(_provider, different) {
  if (!current) return;
  if (different) {
    symbols = symbolList(providers);
    if (symbols.includes(missed)) missed = '';
    if (!symbols.includes(current) && !readWatch().includes(current) && symbols.length) {
      return choose(symbols[0], current);
    }
    fillPicker();
    const next = symbolSections(reader.open, current).sort((a, b) => orderOf(a) - orderOf(b));
    if (next.length !== sections.length || next.some((section, i) => panelId(section) !== panelId(sections[i]))) {
      sections = next;
      drawShow();
      drawPanels({ byRun: true });
      drawMove();
    }
    for (const notes of ui.panels.querySelectorAll('signal-notes')) notes.linkSymbols = symbols;
  }
  why();
}

function choose(symbol, asked = '') {
  current = symbol;
  missed = asked;
  reader = openTo(providers);
  if (ui.picker) ui.picker.open = false;
  sections = symbolSections(reader.open, symbol).sort((a, b) => orderOf(a) - orderOf(b));
  fillPicker();
  ui.panels.replaceChildren();
  gridFeeds.clear();
  differOn = false;
  drawLocked();
  drawShow();
  drawPanels();
  why();
  drawWatch();
  drawMove();
  // The page has no "Sample data" mark of its own: one over the whole page would sit over real panels too.
  if (ui.sample) ui.sample.hidden = true;
  // A desk's own notes are about a symbol, whichever provider is showing. A host page may leave them out.
  if (ui.desk) {
    ui.desk.hidden = false;
    ui.desk.setAttribute('symbol', symbol);
    drawStrip();
  }
  document.title = document.title.replace(/^(?:.* · )?/, `${symbol} · `);
  const url = new URL(location.href);
  url.searchParams.set('symbol', symbol);
  history.replaceState(null, '', url);
  for (const line of ui.runs?.children || []) line.setAttribute('symbol', symbol);
}

// One run line for each listed provider whose feeds are held in the database: which run it shows, and how
// old that is. A line draws nothing for a reader who may not read the provider. A host page may leave them out.
function drawRuns() {
  if (!ui.runs) return;
  const held = providers.filter((provider) => (provider.live === true || provider.live === 'only') && !provider.custom);
  ui.runs.replaceChildren(...held.map((provider) => {
    const line = document.createElement('signal-run-line');
    if (theme) line.setAttribute('theme', theme);
    line.setAttribute('named', '');
    // The picker above lists every symbol, so the line draws no links of its own, and its count opens the picker.
    line.setAttribute('picker', '');
    line.setAttribute('provider', provider.id);
    return line;
  }));
}

// ---------- wiring ----------

if (ui.picker) {
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || !ui.picker.open) return;
    ui.picker.open = false;
    ui.picker.querySelector('summary').focus();
  });
  const dismiss = (event) => {
    if (!ui.picker.contains(event.target)) ui.picker.open = false;
  };
  document.addEventListener('pointerdown', dismiss);
  document.addEventListener('focusin', dismiss);
}

ui.symbol.addEventListener('change', () => choose(ui.symbol.value));

ui.watch.addEventListener('click', () => {
  saveWatch(toggleWatch(readWatch(), current));
  drawWatch();
});
// The list can change in another tab, or from another view of it on this page.
window.addEventListener('storage', drawWatch);
window.addEventListener('ss-watch', drawWatch);

ui.watching?.addEventListener('ss-pick', (event) => {
  if (event.detail.symbol !== current) choose(event.detail.symbol);
});

// A symbol pressed on a run line shows that symbol.
ui.runs?.addEventListener('ss-open-picker', () => ui.symbol.open?.());
ui.runs?.addEventListener('ss-pick', (event) => {
  const { symbol } = event.detail;
  if (!symbols.includes(symbol)) return;
  event.preventDefault(); // taken here: the link is not followed
  if (symbol !== current) choose(symbol);
});

// A contract chosen on a provider's heat map is the one its history draws, and one chosen in the history's
// own pickers is marked on that provider's map. A cell is a contract when its panel is calls or puts and its
// row a strike.
const viewOf = (tag, provider) => [...ui.panels.querySelectorAll(tag)].find((view) => view.dataset.provider === provider) || null;
ui.panels.addEventListener('ss-select', (event) => {
  const cell = event.detail;
  if (!cell || !['call', 'put'].includes(cell.panel) || typeof cell.row !== 'number') return;
  viewOf('signal-contracts', event.target.dataset?.provider)?.show({ symbol: cell.symbol, type: cell.panel, strike: cell.row, expiry: cell.column });
});
ui.panels.addEventListener('ss-pick', (event) => {
  const view = event.target;
  if (view.localName === 'signal-contracts') {
    viewOf('signal-heatmap', view.dataset.provider)?.highlight(event.detail.target, { fromHistory: true });
  } else if (view.localName === 'signal-notes') {
    // A symbol named in a note shows that symbol.
    const { symbol } = event.detail;
    if (symbols.includes(symbol) && symbol !== current) {
      choose(symbol);
      scrollTo({ top: 0, behavior: 'smooth' });
    }
  }
});

// Someone signed in or out on this page: what they can read has changed, so the symbol is drawn again.
globalThis.addEventListener(SIGN_IN_EVENT, () => {
  reset(); // discard the previous reader's symbols and any pending answers
  drawWhy.forget();
  symbols = symbolList(providers);
  if (current) choose(symbols.includes(current) || readWatch().includes(current) ? current : symbols[0] || current);
});

async function start() {
  try {
    providers = (await listedProviders(DEFAULT_PROVIDERS_URL)).map(copy);
  } catch (error) {
    ui.pageError.hidden = false;
    ui.pageError.textContent = 'Providers unavailable. Reload to check the list.';
    if (error.message) {
      const detail = document.createElement('details');
      detail.append(Object.assign(document.createElement('summary'), { textContent: 'Loading details' }), error.message);
      ui.pageError.append(detail);
    }
    providers = [];
  }
  providers.push(...readCustomProviders().map((p) => ({ ...p, base: document.baseURI })));
  symbols = symbolList(providers);
  drawRuns();
    // The symbol in the address, or the first one watched that a provider serves, or the first one served.
  // A symbol no provider serves is still shown when the reader watches it, so its star can be taken off.
  const asked = new URLSearchParams(location.search).get('symbol');
  const known = asked && (symbols.includes(asked) || readWatch().includes(asked)) ? asked : null;
  const first = known || readWatch().find((symbol) => symbols.includes(symbol)) || symbols[0];
  if (!first) {
    ui.empty.hidden = false;
    ui.empty.textContent = 'No provider on the list draws a view for a symbol.';
    ui.watch.disabled = true;
    return;
  }
  choose(first, asked && !known ? asked : '');
}

start();
