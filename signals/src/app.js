// The Signal Shopper page: provider picker, symbol picker, "add your own feed", and the embed snippet.

import './embed.js';
import './signal-desk-notes.js';
import './signal-run-line.js';
import { loadManifest, loadRanked, FEED_KEYS, SYMBOL_KEYS, SYMBOL_FEEDS, fillTemplate, resolveTemplate, FeedError } from './feed.js';
import { DEFAULT_PROVIDERS_URL, listedProviders } from './source.js';
import { readCustomProviders, CUSTOM_KEY } from './watch.js';

const ADD = '__add';
const $ = (id) => document.getElementById(id);

// The charts drawn one symbol at a time, in the order they sit on the page. Each is the element with its key as its id.
const CHARTS = [
  { key: 'notes', tag: 'signal-notes', name: 'Notes' },
  { key: 'profile', tag: 'signal-profile', name: 'Profile' },
  { key: 'zones', tag: 'signal-zones', name: 'Zones' },
  { key: 'moves', tag: 'signal-moves', name: 'Moves' },
  { key: 'trades', tag: 'signal-trades', name: 'Trades' },
  { key: 'health', tag: 'signal-health', name: 'Health' },
];

const ui = {
  provider: $('provider'), symbol: $('symbol'), symbolLabel: $('symbol-label'), sample: $('sample'), about: $('about'),
  all: $('symbol-page'), pageError: $('page-error'), runLine: $('run-line'), notes: $('notes'), desk: $('desk'), profile: $('profile'), zones: $('zones'), moves: $('moves'), trades: $('trades'), health: $('health'), top10: $('top10'), heatmap: $('heatmap'), contracts: $('contracts'),
  plug: $('plug'), plugOpen: $('plug-open'),
  addresses: $('feed-addresses'), snippet: $('snippet'), copy: $('copy'), copied: $('copied'), remove: $('remove'),
  addDialog: $('add-dialog'), form: $('add'), cancel: $('add-cancel'), addClose: $('add-close'), save: $('add-save'),
};

let providers = [];
let current = null;
let deskOpen = false; // whether someone is signed in to their desk's notes, which then take room on the page

// ---------- saved custom providers (this browser only) ----------

function writeCustom(list) {
  const plain = list.map((p) => Object.fromEntries(['id', 'name', 'kind', 'description', ...FEED_KEYS, 'symbols'].map((key) => [key, p[key]])));
  try {
    localStorage.setItem(CUSTOM_KEY, JSON.stringify(plain));
  } catch {
    // Private windows can refuse storage. The feed still works until the page is closed.
  }
}

const customOnly = () => providers.filter((p) => p.custom);

// ---------- picker ----------

function fillProviderPicker(selectedId) {
  ui.provider.replaceChildren();
  // Providers are grouped by the kind of signal they publish.
  const groups = new Map();
  for (const p of providers) {
    const kind = p.custom ? 'Your feeds' : p.kind || 'Other signals';
    if (!groups.has(kind)) groups.set(kind, Object.assign(document.createElement('optgroup'), { label: kind }));
    groups.get(kind).append(new Option(p.name, p.id));
  }
  ui.provider.append(...groups.values());
  ui.provider.append(new Option('Add your own feed…', ADD));
  ui.provider.value = selectedId;
}

// A page with a chart, or with a desk's notes open, is taller than the window, so it scrolls.
function roomy() {
  const charts = current ? CHARTS.some(({ key }) => current[key]) || Boolean(current.contracts && ui.contracts) : false;
  document.body.classList.toggle('has-chart', charts || (deskOpen && Boolean(ui.desk) && !ui.desk.hidden));
}

function choose(id, symbol) {
  const provider = providers.find((p) => p.id === id) || providers[0];
  if (!provider) return;
  current = provider;
  ui.provider.value = provider.id;
  ui.about.textContent = provider.description || (provider.custom ? 'A feed you added in this browser.' : '');
  ui.sample.hidden = !provider.sample;
  ui.remove.hidden = !provider.custom;

  // The symbol picker serves the charts and the heat map, which are each drawn one symbol at a time.
  const symbols = SYMBOL_KEYS.some((key) => provider[key]) ? provider.symbols : [];
  const charts = CHARTS.filter(({ key }) => provider[key]);
  ui.symbol.hidden = ui.symbolLabel.hidden = !symbols.length;
  ui.symbolLabel.textContent = charts.length ? 'Symbol' : 'Heat map';
  ui.symbol.replaceChildren(...symbols.map((s) => new Option(s, s)));
  if (symbols.length) ui.symbol.value = symbols.includes(symbol) ? symbol : symbols[0];

  // The run line, for a provider whose feeds are held in the database: which run is shown, and how old it
  // is. It draws nothing for any other provider. A host page may leave it out.
  if (ui.runLine) {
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
  ui.top10.linkSymbols = provider.grid ? symbols : [];
  ui.top10.chartSymbols = charts.length ? symbols : [];
  if (provider.ranked) point(ui.top10, provider, provider.ranked);
  // A note that names another symbol this provider covers offers it as a button.
  if (ui.notes) ui.notes.linkSymbols = provider.notes ? symbols : [];

  // Heat map
  ui.heatmap.hidden = !provider.grid;
  if (provider.grid) {
    ui.heatmap.setAttribute('symbol', ui.symbol.value);
    point(ui.heatmap, provider, provider.grid);
  }
  // One contract's history, under the heat map: it opens on the contract with the largest gap, and follows
  // the cell chosen on the map. A host page may leave it out.
  if (ui.contracts) {
    ui.contracts.hidden = !provider.contracts;
    if (provider.contracts) {
      ui.contracts.show(null);
      ui.contracts.setAttribute('symbol', ui.symbol.value);
      point(ui.contracts, provider, provider.contracts);
    }
  }
  describe();
  remember();
  linkSymbol();
}

// Built-in providers are looked up by id; custom ones are given to the component as an address.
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
  for (const { key, name } of CHARTS) if (p[key]) lines.push(`${name.padEnd(10)}${show(p[key])}`);
  if (p.ranked) lines.push(`Top 10    ${show(p.ranked)}`);
  if (p.grid) lines.push(`Heat map  ${show(p.grid)}`);
  if (p.contracts) lines.push(`Contracts ${show(p.contracts)}`);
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

// Keep the choice in the address bar so a link opens the same view.
function remember() {
  const url = new URL(location.href);
  url.searchParams.set('provider', current.id);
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
  if (!value.ranked && !bySymbol.length) errors.ranked = 'Enter at least one address: top 10, heat map, profile, probability zones, trades, health, expected move, notes or contract history.';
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
    choose(provider.id);
  } catch (error) {
    box.append(error instanceof FeedError ? error.message : 'Couldn\'t check that feed. Try again.');
    if (error.details?.length) {
      const list = document.createElement('ul');
      error.details.slice(0, 5).forEach((line) => list.append(Object.assign(document.createElement('li'), { textContent: line })));
      box.append(list);
    }
  } finally {
    ui.save.disabled = false;
    ui.save.textContent = 'Check and add feed';
  }
}

// ---------- wiring ----------

ui.provider.addEventListener('change', () => {
  if (ui.provider.value === ADD) openForm();
  else choose(ui.provider.value);
});

// Show another symbol on every view the provider draws one symbol at a time.
function showSymbol(symbol) {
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
}

ui.symbol.addEventListener('change', () => showSymbol(ui.symbol.value));
ui.desk?.addEventListener('ss-desk', (event) => { deskOpen = event.detail.signedIn; roomy(); });

fields.forEach((name) => input(name).addEventListener('input', () => setError(name, '')));
ui.form.addEventListener('submit', submitForm);
ui.cancel.addEventListener('click', closeForm);
ui.addClose.addEventListener('click', closeForm);
ui.addDialog.addEventListener('cancel', () => { if (current) ui.provider.value = current.id; });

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
const asContract = (cell) => (cell && ['call', 'put'].includes(cell.panel) && typeof cell.row === 'number'
  ? { type: cell.panel, strike: cell.row, expiry: cell.column } : null);
ui.heatmap.addEventListener('ss-select', (event) => {
  const contract = asContract(event.detail);
  if (contract && current?.contracts && ui.contracts) ui.contracts.show(contract);
});
ui.contracts?.addEventListener('ss-pick', (event) => {
  if (current?.grid) ui.heatmap.highlight(event.detail.target);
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
  if (onMap) ui.heatmap.highlight(target);
  if (onMap && current.contracts && ui.contracts && asContract(target)) ui.contracts.show(asContract(target));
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
  if (providers.length) choose(providers[0].id);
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
    providers = await listedProviders(DEFAULT_PROVIDERS_URL);
  } catch (error) {
    ui.pageError.hidden = false;
    ui.pageError.textContent = `Couldn't load the provider list. ${error.message}`;
    providers = [];
  }
  providers.push(...readCustomProviders());
  if (!providers.length) {
    fillProviderPicker(ADD);
    openForm();
    return;
  }
  const params = new URLSearchParams(location.search);
  const wanted = providers.find((p) => p.id === params.get('provider')) || providers[0];
  fillProviderPicker(wanted.id);
  choose(wanted.id, params.get('symbol'));
}

start();
