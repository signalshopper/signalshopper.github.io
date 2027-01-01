// The Signal Shopper page: provider picker, symbol picker, "add your own feed", and the embed snippet.

import './embed.js';
import './signal-desk-notes.js';
import './signal-run-line.js';
import './signal-view-strip.js';
import { SIGN_IN_EVENT } from './desk.js';
import { openTo, providerLabel, openingProvider, pageNote, pricedWords, lockedWords, lockedPanel, sourcesBlock, drawNote, PLUG_NAME, providerGaps, gapDrawer, pageRuns, needsLicence, licenceAsks, licencePanel } from './page-states.js';
import { loadManifest, loadRanked, FEED_KEYS, SYMBOL_KEYS, SYMBOL_FEEDS, fillTemplate, resolveTemplate, FeedError } from './feed.js';
import { DEFAULT_PROVIDERS_URL, listedProviders, hearRuns, onShown, forgetAccess } from './source.js';
import { readCustomProviders, readWatch, CUSTOM_KEY } from './watch.js';
import { symbolPicker } from './signal-picker.js';
import { providerPicker } from './signal-provider-picker.js';
import { providerRows } from './provider-picker.js';
import { wireStrip } from './view-strip-wiring.js';
import { drawPlug, showSnippet } from './plug-window.js';
import { KINDS, kindName, kindWords } from './kinds.js';

const ADD = '__add';
const $ = (id) => document.getElementById(id);

// The charts drawn one symbol at a time, in the order they sit on the page. Each is the element with its key as its id.
const CHARTS = ['notes', 'profile', 'zones', 'moves', 'trades', 'health'].map((key) => ({ key, ...KINDS[key] }));

const ui = {
  provider: $('provider'), symbol: $('symbol'), symbolLabel: $('symbol-label'), sample: $('sample'), about: $('about'),
  all: $('symbol-page'), pageError: $('page-error'), runLine: $('run-line'), notes: $('notes'), desk: $('desk'), profile: $('profile'), zones: $('zones'), moves: $('moves'), trades: $('trades'), health: $('health'), top10: $('top10'), heatmap: $('heatmap'), contracts: $('contracts'),
  plug: $('plug'), plugOpen: $('plug-open'),
  addresses: $('feed-addresses'), snippet: $('snippet'), copy: $('copy'), copied: $('copied'), remove: $('remove'),
  addDialog: $('add-dialog'), form: $('add'), cancel: $('add-cancel'), addClose: $('add-close'), save: $('add-save'),
};

// The symbol list is the pages' own picker (src/signal-picker.js). A host page written with a <select> there has
// it swapped for one. So has the provider list (src/signal-provider-picker.js): each provider is a row with the
// icon of the kind of signal it publishes, and the list ends in "Add your own feed…".
ui.symbol = symbolPicker(ui.symbol);
ui.provider = providerPicker(ui.provider);

// The one line under the pickers, and the one panel of a provider the visitor cannot read (src/page-states.js).
// A host page may give each a place. One written before they were added does not: they then sit under the bar.
for (const [key, id, tag] of [['note', 'page-note', 'p'], ['locked', 'locked', 'div']]) {
  ui[key] = $(id);
  if (ui[key]) continue;
  ui[key] = Object.assign(document.createElement(tag), { id, hidden: true });
  ui.pageError.before(ui[key]);
}
ui.note.classList.add('page-note');
// What is missing and why, one line a gap (providerGaps). Without a place of its own it sits under the run
// line, which two of the gaps explain, or under the bar on a host page with no run line.
ui.why = $('page-why') || Object.assign(document.createElement('div'), { id: 'page-why', hidden: true });
if (!ui.why.isConnected) (ui.runLine || ui.pageError).after(ui.why);

let providers = [];
let current = null;
let reader = openTo([]); // which providers the one looking can read: all of them once signed in
let fallback = false; // whether the provider on show stands in for the list's first, which is locked to a visitor
let deskOpen = false; // whether someone is signed in to their desk's notes, which then take room on the page
let asked = ''; // the symbol the address named, when the provider on show has nothing to show for it
let licence = null; // the provider whose views are given over to the panel that says a role or a licence is needed
const access = licenceAsks(); // what the account opens, whether a run is shown and the email confirmed: asked only when due
const { runs, shown, reset, copy } = pageRuns(() => providers, refreshRun);

// ---------- saved custom providers (this browser only) ----------

function writeCustom(list) {
  const plain = list.map((p) => Object.fromEntries(['id', 'name', 'kind', 'description', 'pricedBy', ...FEED_KEYS, 'symbols'].map((key) => [key, p[key]])));
  try {
    localStorage.setItem(CUSTOM_KEY, JSON.stringify(plain));
  } catch {
    // Private windows can refuse storage. The feed still works until the page is closed.
  }
}

const customOnly = () => providers.filter((p) => p.custom);

// ---------- picker ----------

function fillProviderPicker(selectedId) {
  // Providers of one kind of signal sit together, each with that kind's icon and the kind written under its name.
  ui.provider.rows = [...providerRows(providers, providerLabel), { id: ADD, name: 'Add your own feed…', icon: 'add', apart: true }];
  ui.provider.value = selectedId;
}

// A page with a chart, or with a desk's notes open, is taller than the window, so it scrolls.
function roomy() {
  const charts = current && !reader.locked(current) && licence !== current ? CHARTS.some(({ key }) => current[key]) || Boolean(current.contracts && ui.contracts) : false;
  document.body.classList.toggle('has-chart', charts || (deskOpen && Boolean(ui.desk) && !ui.desk.hidden));
}

function choose(id, symbol) {
  const provider = providers.find((p) => p.id === id) || providers[0];
  if (!provider) return;
  current = provider;
  reader = openTo(providers);
  const locked = reader.locked(provider);
  ui.provider.value = provider.id;
  ui.about.textContent = [provider.description || (provider.custom ? 'A feed you added in this browser.' : ''), pricedWords(provider)].filter(Boolean).join(' ');
  // The entry's "sources", if it gives them, under the line: the page makes the place, as no page has one.
  ui.sources?.remove();
  ui.sources = locked ? null : sourcesBlock(provider);
  if (ui.sources) ui.about.after(ui.sources);
  // The line under the pickers says "Sample data" and what it means, so the bar's own mark is not shown as well.
  ui.sample.hidden = true;
  drawNote(ui.note, pageNote(provider, reader));
  ui.remove.hidden = !provider.custom;

  // The symbol picker serves the charts and the heat map, which are each drawn one symbol at a time.
  const symbols = SYMBOL_KEYS.some((key) => provider[key]) ? provider.symbols : [];
  const charts = CHARTS.filter(({ key }) => provider[key]);
  ui.symbol.hidden = ui.symbolLabel.hidden = !symbols.length;
  ui.symbolLabel.textContent = charts.length ? 'Symbol' : kindName('grid');
  ui.symbol.setAttribute('label', 'Symbol'); // what a screen reader calls it, whatever the label beside it says it is for
  ui.symbol.symbols = symbols;
  ui.symbol.watched = readWatch(); // the reader's watched symbols come first
  ui.symbol.value = symbols.length ? (symbols.includes(symbol) ? symbol : symbols[0]) : '';

  placeDesk();
  asked = symbol && symbols.length && !symbols.includes(symbol) ? symbol : '';
  licence = null;
  if (locked) return showLocked(provider);
  if (licenceNeeded(provider)) return showLicence(provider);
  askLicence(provider);
  ui.locked.hidden = true;
  ui.locked.replaceChildren();

  // The run line, for a provider whose feeds are held in the database: which run is shown, and how old it
  // is. It draws nothing for any other provider. A host page may leave it out. The page's own symbol picker
  // lists the run's symbols, so the line draws no row of them and its count opens that picker, as on the
  // Symbols page. A provider with no symbols has no picker, and the line is then left as it draws itself.
  if (ui.runLine) {
    ui.runLine.toggleAttribute('picker', symbols.length > 0);
    if ((provider.live === true || provider.live === 'only') && !provider.custom) {
      ui.runLine.setAttribute('provider', provider.id);
      ui.runLine.setAttribute('symbol', symbols.length ? ui.symbol.value : '');
    } else {
      ui.runLine.removeAttribute('provider');
    }
  }

  // The charts. A page with one is taller than the window, so it scrolls. A host page may leave some of them out.
  roomy();
  for (const { key } of CHARTS) {
    const view = ui[key];
    if (!view) continue;
    view.hidden = !provider[key];
    if (provider[key]) {
      view.setAttribute('symbol', ui.symbol.value);
      tellSaid(view, provider, true);
      point(view, provider, provider[key]);
    }
  }

  // A desk's own notes are about a symbol, whichever provider is showing. A host page may leave them out.
  if (ui.desk) {
    ui.desk.hidden = !symbols.length;
    if (symbols.length) ui.desk.setAttribute('symbol', ui.symbol.value);
  }
  roomy();

  // Top 10. Rows for symbols the heat map covers can be picked to show that contract there.
  ui.top10.hidden = !provider.ranked;
  linkChoices(provider, symbols);
  if (provider.ranked) {
    tellSaid(ui.top10, provider, false); // the list is of every symbol: the picker's symbol is not its own
    point(ui.top10, provider, provider.ranked);
  }

  // Heat map
  ui.heatmap.hidden = !provider.grid;
  if (provider.grid) {
    ui.heatmap.setAttribute('symbol', ui.symbol.value);
    tellSaid(ui.heatmap, provider, true);
    point(ui.heatmap, provider, provider.grid);
  }
  // One contract's history, under the heat map: it opens on the contract with the largest gap, and follows
  // the cell chosen on the map. A host page may leave it out.
  if (ui.contracts) {
    ui.contracts.hidden = !provider.contracts;
    if (provider.contracts) {
      ui.contracts.show(null);
      ui.contracts.setAttribute('symbol', ui.symbol.value);
      tellSaid(ui.contracts, provider, true);
      point(ui.contracts, provider, provider.contracts);
    }
  }
  drawStrip();
  describe();
  remember();
  linkSymbol();
  why();
}

// A provider the visitor cannot read: one panel in place of its views, with what it publishes and one Sign in
// button. Every view is hidden and none is pointed at the provider, so nothing is asked for it.
function showLocked(provider) {
  ui.symbol.hidden = ui.symbolLabel.hidden = true; // one panel for every symbol: there is nothing to pick
  ui.runLine?.removeAttribute('provider');
  for (const view of allViews()) {
    view.hidden = true;
    // A view that was showing this provider when its reader signed out stops listening for its runs at once.
    hearRuns(view, null);
  }
  if (ui.desk) ui.desk.hidden = true;
  ui.strip.tiles = [];
  roomy();
  const sample = reader.open.find((one) => one.sample);
  const there = new URL(location.href);
  if (sample) there.search = `?provider=${encodeURIComponent(sample.id)}`;
  ui.locked.replaceChildren(lockedPanel(lockedWords(provider), {
    sample: sample ? { href: there.href, show: () => { pick(sample.id); ui.provider.focus(); } } : null,
  }));
  ui.locked.hidden = false;
  describe();
  remember();
  linkSymbol();
  why();
}

// Whether the provider's views give way to the panel that says a role or a licence is needed (needsLicence,
// src/page-states.js): a provider read as "licensed" whose run the database gave this account none of, while it
// shows one, the account's email is confirmed, it opens nothing, and the run asked once more is again not given. What
// the account opens is asked only when the run was not given, whether a run is shown and the email confirmed only
// when it opens nothing, and the run once more only when all of those say the panel is due (licenceAsks): a run read
// as usual asks nothing more. The panel is drawn as soon as the answers come.
const licenceNeeded = (provider) => reader.signedIn && needsLicence(provider, { ...access.known(provider), run: runs.get(provider.id) });

function askLicence(provider) {
  if (!reader.signedIn) return;
  access.ask(provider, runs.get(provider.id)).then((known) => {
    const given = access.given(provider);
    if (!known || current !== provider || licence === current || reader.locked(current)) return;
    if (licenceNeeded(current)) return showLicence(current);
    // The run asked once more was given. The views that show this provider look now, and are not left to their
    // own clocks: the page knows that a run has come.
    if (given) for (const view of allViews()) if (!view.hidden && view.getAttribute('provider') === provider.id) view.renew?.();
  });
}

// A provider whose run is not open to an account that opens nothing: one panel in place of its views, with one
// sentence and the way to the Store. Every view is hidden and pointed at nothing, so none looks again by itself.
function showLicence(provider) {
  licence = provider;
  ui.symbol.hidden = ui.symbolLabel.hidden = true;
  ui.runLine?.removeAttribute('provider');
  for (const view of allViews()) {
    view.hidden = true;
    hearRuns(view, null);
    view.removeAttribute('provider');
  }
  if (ui.desk) ui.desk.hidden = true;
  ui.strip.tiles = [];
  roomy();
  ui.locked.replaceChildren(licencePanel(provider));
  ui.locked.hidden = false;
  describe();
  remember();
  linkSymbol();
  why();
}

// Every view the page draws, in no order. A host page may leave some of them out.
const allViews = () => [...CHARTS.map(({ key }) => ui[key]), ui.top10, ui.heatmap, ui.contracts].filter(Boolean);

// What the provider does not publish is said where its views end. A host page may give that a place too.
ui.whyFoot = $('page-why-foot') || Object.assign(document.createElement('div'), { id: 'page-why-foot', hidden: true });
if (!ui.whyFoot.isConnected) allViews().reduce((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? b : a)).after(ui.whyFoot);
for (const box of [ui.why, ui.whyFoot]) box.classList.add('why-list');
const drawWhy = gapDrawer({ top: ui.why, foot: ui.whyFoot, engine: document.body.dataset.engine || 'panel.html' });

// ---------- the view strip ----------

// One tile for each card the page shows, side by side over the cards, and a press jumps to that card
// (src/signal-view-strip.js). It stays at the top of the window while the page scrolls under it. A host page may
// give it a place. One written before it was added does not: it then sits over the first card.
ui.strip = $('view-strip') || Object.assign(document.createElement('signal-view-strip'), { id: 'view-strip' });
// The Heat map's preview on its tile is drawn in the look the page gave its Heat map. A page with one fixed look
// says so on the map, and the strip is told the same, unless the page has told it already.
if (ui.heatmap?.hasAttribute('theme') && !ui.strip.hasAttribute('theme')) ui.strip.setAttribute('theme', ui.heatmap.getAttribute('theme'));

// Every card by its key, in the order they sit on the page. A desk's own notes are a card too.
function cards() {
  const all = [...CHARTS.map(({ key }) => [key, ui[key]]), ['desk', ui.desk], ['ranked', ui.top10], ['grid', ui.heatmap], ['contracts', ui.contracts]].filter(([, view]) => view);
  return all.sort(([, a], [, b]) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
}
// The cards the strip may have a tile for. A desk's notes have one for a reader who is signed in: signed out, the
// bar is one more way to sign in, under the cards. On a site with no desks it is not drawn at all.
function stripViews() {
  const desk = ['desk', reader.signedIn && !ui.desk?.hasAttribute('off') ? ui.desk : null];
  return cards().map((card) => (card[0] === 'desk' ? desk : card));
}
if (!ui.strip.isConnected) cards()[0][1].before(ui.strip);

// The strip's tiles are the cards now shown, each named as it heads itself. Which card is in view as the page
// scrolls, and a card brought up under the strip on a press, are the same on the Symbols page, and written once
// (src/view-strip-wiring.js).
const { draw: drawStrip } = wireStrip(ui.strip, { cards: stripViews });

// A card that has read its feed may head itself anew ("Dealer gamma profile"), and is another height. A desk's
// notes say when the reader signs in to them or out.
for (const [, view] of cards()) view.addEventListener('ss-loaded', drawStrip);
ui.desk?.addEventListener('ss-desk', drawStrip);

// What is missing for the provider on show, and why, one line a gap (src/page-states.js). A locked provider's
// panel says its own.
function why() {
  const locked = !current || reader.locked(current);
  const { opens, ...facts } = access.known(current);
  drawWhy(locked ? [] : providerGaps(current, { asked, shown: ui.symbol.hidden ? '' : ui.symbol.value, run: reader.signedIn ? runs.get(current.id) : '', opens, facts }));
}

// The picker, notes and Top 10 must agree about which symbols can be chosen.
function linkChoices(provider, symbols) {
  ui.top10.linkSymbols = provider.grid ? symbols : [];
  ui.top10.chartSymbols = CHARTS.some(({ key }) => provider[key]) ? symbols : [];
  if (ui.notes) ui.notes.linkSymbols = provider.notes ? symbols : [];
}

// What the database says of a provider's run goes to the page's own record of it (pageRuns). A look that was given
// no run, for the provider on show, is also one more time to ask what is due for the panel: a look once more that
// got no answer is then made again (licenceAsks). When nothing is due, nothing is asked.
onShown((id, row) => {
  const kept = shown(id, row);
  const none = !(typeof row?.run === 'string' && row.run);
  if (none && current?.id === id && runs.get(id) === 'none' && licence !== current && !reader.locked(current)) askLicence(current);
  return kept;
});

function refreshRun(provider, different) {
  if (provider !== current || reader.locked(provider) || licence === provider) return;
  if (licenceNeeded(provider)) return showLicence(provider);
  askLicence(provider);
  if (different && !ui.symbol.hidden) {
    const symbols = provider.symbols;
    const selected = ui.symbol.value;
    if (symbols.includes(asked)) asked = '';
    ui.symbol.symbols = symbols;
    ui.symbol.value = symbols.includes(selected) ? selected : symbols[0];
    linkChoices(provider, symbols);
    if (ui.symbol.value !== selected) return showSymbol(ui.symbol.value, selected);
  }
  why();
}

// Signed out, a desk's notes bar is only one more way to sign in. It then sits under the views, where the
// Symbols page has it, and not over them. Signed in, it is where the host page put it.
const deskHome = ui.desk ? { parent: ui.desk.parentNode, next: ui.desk.nextElementSibling } : null;
function placeDesk() {
  if (!ui.desk) return;
  if (reader.signedIn) {
    if (ui.desk.nextElementSibling !== deskHome.next || ui.desk.parentNode !== deskHome.parent) deskHome.parent.insertBefore(ui.desk, deskHome.next);
    return;
  }
  if (ui.whyFoot.nextElementSibling !== ui.desk) ui.whyFoot.after(ui.desk);
}

// A provider the reader chose by hand. It is kept in the address from then on.
function pick(id, symbol) {
  fallback = false;
  choose(id, symbol);
}

// Built-in providers are looked up by id; custom ones are given to the component as an address.
/**
 * What this page's own head says of the views under it, so that a view does not say it a second time in sight
 * (its "page-says"): "provider", which the provider picker names, and "symbol", which the symbol picker names for a
 * view drawn one symbol at a time. A view that is told keeps the words, out of sight and in their place, for a screen
 * reader. Nothing is said of the time: the run line's is when the run was put up, and a view's "as of" is the later or
 * earlier moment its figures are of, so each view keeps its own.
 *
 * The picker writes a sample provider's name without its "(made-up numbers)" and leaves that to the line under it.
 * So a sample's views are not told of the provider: each keeps the name whole, with that mark, in sight.
 */
function pageSays(provider, symbolPicked) {
  return [symbolPicked ? 'symbol' : '', providerLabel(provider) === provider.name ? 'provider' : ''].filter(Boolean).join(' ');
}

// Tell a view what the head has said, before it is pointed at the provider: it reads this when it draws its feed.
function tellSaid(view, provider, bySymbol) {
  const says = pageSays(provider, bySymbol && !ui.symbol.hidden && Boolean(ui.symbol.value));
  if (says) view.setAttribute('page-says', says);
  else view.removeAttribute('page-says');
}

function point(element, provider, template) {
  if (provider.custom) {
    element.removeAttribute('provider');
    element.setAttribute('provider-name', provider.name);
    element.setAttribute('src', template);
  } else {
    element.removeAttribute('src');
    element.removeAttribute('provider-name');
    element.setAttribute('provider', provider.id);
  }
}

function describe() {
  const p = current;
  const base = p.custom ? document.baseURI : p.base;
  const show = (template) => resolveTemplate(template, base);
  const lines = [];
  // Each address after its view's name. The names are of many lengths, so they are not set out in a column.
  for (const { key } of [...CHARTS, { key: 'ranked' }, { key: 'grid' }, { key: 'contracts' }]) if (p[key]) lines.push(`${kindName(key)}: ${show(p[key])}`);
  // A provider held in the database alone has no file at these addresses: they only name its files there.
  ui.addresses.textContent = p.live === 'only'
    ? 'These signals are read from the site\'s database by people who are signed in. They have no file address.'
    : lines.join('\n');

  const script = new URL('./embed.js', import.meta.url).href;
  const tags = [];
  for (const { key, tag } of CHARTS) {
    if (!p[key]) continue;
    tags.push(p.custom
      ? `<${tag} src="${show(p[key])}" symbol="${ui.symbol.value}"></${tag}>`
      : `<${tag} provider="${p.id}" symbol="${ui.symbol.value}"></${tag}>`);
  }
  if (p.ranked) tags.push(p.custom ? `<signal-top10 src="${show(p.ranked)}" side="both"></signal-top10>` : `<signal-top10 provider="${p.id}" side="both"></signal-top10>`);
  if (p.grid) {
    const symbol = ui.symbol.value;
    tags.push(p.custom
      ? `<signal-heatmap src="${show(p.grid)}" symbol="${symbol}" panel="all"></signal-heatmap>`
      : `<signal-heatmap provider="${p.id}" symbol="${symbol}" panel="all"></signal-heatmap>`);
  }
  if (p.contracts) {
    tags.push(p.custom
      ? `<signal-contracts src="${show(p.contracts)}" symbol="${ui.symbol.value}"></signal-contracts>`
      : `<signal-contracts provider="${p.id}" symbol="${ui.symbol.value}"></signal-contracts>`);
  }
  ui.snippet.textContent = [`<script type="module" src="${script}"></script>`, ...tags].join('\n');
  ui.copied.textContent = '';
  // Pasted on another website, the snippet of a provider held in the database alone draws only boxes that ask the
  // reader to sign in: its fold is left out of the window (src/plug-window.js).
  showSnippet(ui.plug, p.live !== 'only');
}

// The way to the symbol page, where every provider's view of the symbol on show is on one page. A host page
// may leave it out. Its address is the link's own "data-href", with {symbol} where the symbol goes.
function linkSymbol() {
  if (!ui.all) return;
  const symbol = ui.symbol.hidden ? '' : ui.symbol.value;
  ui.all.hidden = !symbol;
  if (!symbol) return;
  ui.all.href = (ui.all.dataset.href || '').replaceAll('{symbol}', encodeURIComponent(symbol));
  ui.all.textContent = `All of ${symbol}`;
  ui.all.title = `Every provider's view of ${symbol}, on one page`;
}

// Keep the choice in the address bar so a link opens the same view. A provider that only stands in for a
// locked one is left out, so that a reader who signs in comes back to the list's first.
function remember() {
  const url = new URL(location.href);
  if (fallback) url.searchParams.delete('provider');
  else url.searchParams.set('provider', current.id);
  if (SYMBOL_KEYS.some((key) => current[key])) url.searchParams.set('symbol', ui.symbol.value);
  else url.searchParams.delete('symbol');
  history.replaceState(null, '', url);
}

// ---------- add your own feed ----------

// A host page may not have a box for every feed (a page written before a feed was added): those are left out.
const fields = ['manifest', 'name', 'ranked', ...SYMBOL_KEYS, 'symbols'].filter((name) => $(`add-${name}`));
const input = (name) => $(`add-${name}`);
const setError = (name, text) => { const box = $(`add-${name}-err`); if (box) box.textContent = text; };

function openForm() {
  fields.forEach((name) => setError(name, ''));
  $('add-err').replaceChildren();
  ui.addDialog.showModal();
  input('manifest').focus();
}

// Closing the form without adding puts the picker back on the provider being shown.
function closeForm() {
  ui.addDialog.close();
  if (current) ui.provider.value = current.id;
}

function checkAddress(text, placeholder) {
  if (!text.includes(placeholder)) return `Include ${placeholder} where that value goes.`;
  try {
    fillTemplate(text, { side: 'buy', symbol: 'X' }, document.baseURI);
    return '';
  } catch {
    return 'Enter an address that starts with http or https.';
  }
}

// With a provider address, everything else comes from the provider's own description of itself.
async function fromManifest(address, name) {
  const provider = await loadManifest(address);
  return { ...provider, id: `custom-${Date.now().toString(36)}`, name: name || provider.name, custom: true };
}

function readForm() {
  const value = Object.fromEntries(fields.map((name) => [name, input(name).value.trim()]));
  if (value.manifest) {
    fields.forEach((name) => setError(name, ''));
    return { manifest: value.manifest, name: value.name };
  }
  const errors = {};
  if (!value.name) errors.name = 'Enter a name for this feed, or give a provider address above.';
  const bySymbol = SYMBOL_KEYS.filter((key) => value[key]);
  if (!value.ranked && !bySymbol.length) errors.ranked = `Enter at least one address: ${FEED_KEYS.map(kindWords).join(', ').replace(/, ([^,]*)$/, ' or $1')}.`;
  if (value.ranked) errors.ranked = checkAddress(value.ranked, '{side}');
  for (const key of bySymbol) errors[key] = checkAddress(value[key], '{symbol}');
  const symbols = value.symbols.split(',').map((s) => s.trim()).filter(Boolean);
  if (bySymbol.length && !symbols.length) errors.symbols = 'Enter at least one symbol.';
  fields.forEach((name) => setError(name, errors[name] || ''));
  const firstBad = fields.find((name) => errors[name]);
  if (firstBad) {
    input(firstBad).focus();
    return null;
  }
  const provider = { id: `custom-${Date.now().toString(36)}`, name: value.name, custom: true };
  if (value.ranked) provider.ranked = value.ranked;
  for (const key of bySymbol) Object.assign(provider, { [key]: value[key], symbols });
  return provider;
}

async function submitForm(event) {
  event.preventDefault();
  const box = $('add-err');
  box.replaceChildren();
  const read = readForm();
  if (!read) return;
  ui.save.disabled = true;
  ui.save.textContent = 'Checking…';
  try {
    const provider = read.manifest ? await fromManifest(read.manifest, read.name) : read;
    // Fetch each address once, so a broken feed is caught here and not after it is saved.
    if (provider.ranked) await loadRanked(provider.ranked, 'buy', document.baseURI);
    for (const key of SYMBOL_KEYS) {
      if (provider[key]) await SYMBOL_FEEDS[key].load(provider[key], provider.symbols[0], document.baseURI);
    }
    providers.push(provider);
    writeCustom(customOnly());
    fillProviderPicker(provider.id);
    ui.form.reset();
    ui.addDialog.close();
    pick(provider.id);
  } catch (error) {
    box.append('Feed check failed. Check the address and format, then try again.');
    if (error instanceof FeedError) {
      const detail = document.createElement('details');
      detail.append(Object.assign(document.createElement('summary'), { textContent: 'Feed details' }), error.message);
      const list = document.createElement('ul');
      for (const line of error.details || []) list.append(Object.assign(document.createElement('li'), { textContent: line }));
      if (list.children.length) detail.append(list);
      box.append(detail);
    }
  } finally {
    ui.save.disabled = false;
    ui.save.textContent = 'Check and add feed';
  }
}

// ---------- wiring ----------

ui.provider.addEventListener('change', () => {
  if (ui.provider.value === ADD) openForm();
  else pick(ui.provider.value);
});

// Show another symbol on every view the provider draws one symbol at a time.
function showSymbol(symbol, replaced = '') {
  for (const { key } of CHARTS) if (current?.[key] && ui[key]) ui[key].setAttribute('symbol', symbol);
  if (current?.grid) ui.heatmap.setAttribute('symbol', symbol);
  if (current?.contracts && ui.contracts) {
    ui.contracts.show(null);
    ui.contracts.setAttribute('symbol', symbol);
  }
  if (ui.desk && !ui.desk.hidden) ui.desk.setAttribute('symbol', symbol);
  describe();
  remember();
  linkSymbol();
  ui.runLine?.setAttribute('symbol', symbol);
  asked = replaced; // empty when the reader has chosen for themselves
  why();
}

ui.symbol.addEventListener('change', () => showSymbol(ui.symbol.value));
ui.desk?.addEventListener('ss-desk', (event) => { deskOpen = event.detail.signedIn; roomy(); });

fields.forEach((name) => input(name).addEventListener('input', () => setError(name, '')));
ui.form.addEventListener('submit', submitForm);
ui.cancel.addEventListener('click', closeForm);
ui.addClose.addEventListener('click', closeForm);
ui.addDialog.addEventListener('cancel', () => { if (current) ui.provider.value = current.id; });

// The button and its dialog say what they hold, whatever a host page written earlier calls them.
ui.plugOpen.textContent = PLUG_NAME;
ui.plugOpen.title = 'This provider\'s feed addresses, and the code that shows its views on another page';
if ($('plug-title')) $('plug-title').textContent = PLUG_NAME;
// Who the window is for comes first, and its addresses and snippet are behind folds (src/plug-window.js).
drawPlug({ dialog: ui.plug, about: ui.about, addresses: ui.addresses, snippet: ui.snippet, actions: ui.copy.parentElement, remove: ui.remove });
ui.plugOpen.addEventListener('click', () => ui.plug.showModal());
ui.plug.querySelector('[data-close]').addEventListener('click', () => ui.plug.close());
// A click on the dimmed area around a dialog closes it.
for (const dialog of [ui.plug, ui.addDialog]) {
  dialog.addEventListener('click', (event) => {
    if (event.target !== dialog) return;
    if (dialog === ui.addDialog) closeForm();
    else dialog.close();
  });
}

// A symbol named in a note shows that symbol on every view.
ui.notes?.addEventListener('ss-pick', (event) => {
  const { symbol } = event.detail;
  if (!current?.symbols?.includes(symbol) || ui.symbol.value === symbol) return;
  ui.symbol.value = symbol;
  showSymbol(symbol);
});

// The run line's count opens the page's symbol picker, which lists the symbols it counts.
ui.runLine?.addEventListener('ss-open-picker', () => ui.symbol.open?.());

// A symbol pressed on the run line shows that symbol on every view.
ui.runLine?.addEventListener('ss-pick', (event) => {
  const { symbol } = event.detail;
  if (ui.symbol.hidden || !current?.symbols?.includes(symbol)) return;
  event.preventDefault(); // taken here: the link is not followed
  if (ui.symbol.value === symbol) return;
  ui.symbol.value = symbol;
  showSymbol(symbol);
});

// A contract chosen on the heat map is the one whose history is drawn, and one chosen in the history's own
// pickers is marked on the map. A cell is a contract when its panel is calls or puts and its row a strike.
const asContract = (cell, symbol = cell?.symbol) => (cell && ['call', 'put'].includes(cell.panel) && typeof cell.row === 'number'
  ? { symbol, type: cell.panel, strike: cell.row, expiry: cell.column } : null);
// A quiet refresh of just one card can break a link that was valid when picked.
ui.heatmap.addEventListener('ss-loaded', ({ detail }) => {
  if (detail.feed.symbol !== ui.symbol.value) ui.contracts?.clearLinkedSelection?.();
});
ui.contracts?.addEventListener('ss-loaded', ({ detail }) => {
  if (detail.feeds[0].symbol !== ui.symbol.value) ui.heatmap.clearLinkedSelection?.();
});
ui.heatmap.addEventListener('ss-select', (event) => {
  const contract = asContract(event.detail);
  if (contract && current?.contracts && ui.contracts) ui.contracts.show(contract);
});
ui.contracts?.addEventListener('ss-pick', (event) => {
  if (current?.grid) ui.heatmap.highlight(event.detail.target, { fromHistory: true });
});

// Picking a top 10 row shows that contract on the heat map, or that symbol on the chart when there is no heat map cell for it.
ui.top10.addEventListener('ss-pick', (event) => {
  const { target, symbol } = event.detail;
  if (!current?.symbols?.includes(symbol)) return;
  if (ui.symbol.value !== symbol) {
    ui.symbol.value = symbol;
    showSymbol(symbol);
  }
  const onMap = Boolean(current.grid && target);
  if (onMap) ui.heatmap.highlight({ ...target, symbol });
  const contract = onMap && asContract(target, symbol);
  if (contract && current.contracts && ui.contracts) ui.contracts.show(contract);
  // On a page that scrolls, bring the view into sight so the pick is seen.
  const chart = CHARTS.find(({ key }) => current[key] && ui[key]);
  const view = onMap || !chart ? ui.heatmap : ui[chart.key];
  if (document.documentElement.scrollHeight > innerHeight + 4) view.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
});

ui.remove.addEventListener('click', () => {
  if (!current?.custom) return;
  providers = providers.filter((p) => p !== current);
  writeCustom(customOnly());
  ui.plug.close();
  fillProviderPicker(providers[0]?.id ?? ADD);
  if (providers.length) openPage();
});

ui.copy.addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(ui.snippet.textContent);
    ui.copied.textContent = 'Copied';
  } catch {
    ui.copied.textContent = 'Select the snippet and copy it by hand.';
  }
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
  providers.push(...readCustomProviders());
  if (!providers.length) {
    fillProviderPicker(ADD);
    openForm();
    return;
  }
  fillProviderPicker(providers[0].id);
  openPage(new URLSearchParams(location.search));
}

// Open on the provider the address names, or on the first the reader can read (openingProvider). A visitor
// who was not shown the list's first is left with the address they came by.
function openPage(params = new URLSearchParams()) {
  const here = location.href;
  reader = openTo(providers);
  const named = providers.find((p) => p.id === params.get('provider'));
  const first = openingProvider(providers, named?.id, reader.locked);
  fallback = first.fallback;
  const wanted = first.provider;
  choose(wanted.id, params.get('symbol'));
  if (fallback) history.replaceState(null, '', here);
}

// Someone signed in or out on this page: what they can read has changed, so the provider is drawn again.
globalThis.addEventListener(SIGN_IN_EVENT, () => {
  reset(); // discard the previous reader's symbols and any pending answers
  drawWhy.forget();
  forgetAccess();
  access.forget();
  if (!current) return;
  if (fallback) openPage(new URLSearchParams({ symbol: ui.symbol.value }));
  else choose(current.id, ui.symbol.value);
});

start();
