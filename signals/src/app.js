// The Signal Shopper page: provider picker, symbol picker, "add your own feed", and the embed snippet.

import './embed.js';
import { loadProviders, loadManifest, loadRanked, loadGrid, loadProfile, loadZones, validateProvider, SYMBOL_KEYS, fillTemplate, resolveTemplate, FeedError } from './feed.js';
import { DEFAULT_PROVIDERS_URL } from './source.js';

const STORE_KEY = 'signalshopper.customProviders';
const ADD = '__add';
const $ = (id) => document.getElementById(id);

const ui = {
  provider: $('provider'), symbol: $('symbol'), symbolLabel: $('symbol-label'), sample: $('sample'), about: $('about'),
  pageError: $('page-error'), profile: $('profile'), zones: $('zones'), top10: $('top10'), heatmap: $('heatmap'),
  plug: $('plug'), plugOpen: $('plug-open'),
  addresses: $('feed-addresses'), snippet: $('snippet'), copy: $('copy'), copied: $('copied'), remove: $('remove'),
  addDialog: $('add-dialog'), form: $('add'), cancel: $('add-cancel'), addClose: $('add-close'), save: $('add-save'),
};

let providers = [];
let current = null;

// ---------- saved custom providers (this browser only) ----------

function readCustom() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORE_KEY) || '[]');
    return Array.isArray(saved) ? saved.filter((p) => validateProvider(p).length === 0) : [];
  } catch {
    return [];
  }
}

function writeCustom(list) {
  const plain = list.map(({ id, name, kind, description, ranked, grid, profile, zones, symbols }) => ({ id, name, kind, description, ranked, grid, profile, zones, symbols }));
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(plain));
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

function choose(id, symbol) {
  const provider = providers.find((p) => p.id === id) || providers[0];
  if (!provider) return;
  current = provider;
  ui.provider.value = provider.id;
  ui.about.textContent = provider.description || (provider.custom ? 'A feed you added in this browser.' : '');
  ui.sample.hidden = !provider.sample;
  ui.remove.hidden = !provider.custom;

  // The symbol picker serves the profile, the zones and the heat map, which are each drawn one symbol at a time.
  const symbols = SYMBOL_KEYS.some((key) => provider[key]) ? provider.symbols : [];
  ui.symbol.hidden = ui.symbolLabel.hidden = !symbols.length;
  ui.symbolLabel.textContent = provider.profile || provider.zones ? 'Symbol' : 'Heat map';
  ui.symbol.replaceChildren(...symbols.map((s) => new Option(s, s)));
  if (symbols.length) ui.symbol.value = symbols.includes(symbol) ? symbol : symbols[0];

  // Profile and zones. A page with either chart is taller than the window, so it scrolls.
  ui.profile.hidden = !provider.profile;
  document.body.classList.toggle('has-chart', Boolean(provider.profile || provider.zones));
  if (provider.profile) {
    ui.profile.setAttribute('symbol', ui.symbol.value);
    point(ui.profile, provider, provider.profile);
  }
  if (ui.zones) {
    ui.zones.hidden = !provider.zones;
    if (provider.zones) {
      ui.zones.setAttribute('symbol', ui.symbol.value);
      point(ui.zones, provider, provider.zones);
    }
  }

  // Top 10. Rows for symbols the heat map covers can be picked to show that contract there.
  ui.top10.hidden = !provider.ranked;
  ui.top10.linkSymbols = provider.grid ? symbols : [];
  ui.top10.chartSymbols = provider.profile || provider.zones ? symbols : [];
  if (provider.ranked) point(ui.top10, provider, provider.ranked);

  // Heat map
  ui.heatmap.hidden = !provider.grid;
  if (provider.grid) {
    ui.heatmap.setAttribute('symbol', ui.symbol.value);
    point(ui.heatmap, provider, provider.grid);
  }
  describe();
  remember();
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
  if (p.profile) lines.push(`Profile   ${show(p.profile)}`);
  if (p.zones) lines.push(`Zones     ${show(p.zones)}`);
  if (p.ranked) lines.push(`Top 10    ${show(p.ranked)}`);
  if (p.grid) lines.push(`Heat map  ${show(p.grid)}`);
  ui.addresses.textContent = lines.join('\n');

  const script = new URL('./embed.js', import.meta.url).href;
  const tags = [];
  if (p.profile) {
    tags.push(p.custom
      ? `<signal-profile src="${show(p.profile)}" symbol="${ui.symbol.value}"></signal-profile>`
      : `<signal-profile provider="${p.id}" symbol="${ui.symbol.value}"></signal-profile>`);
  }
  if (p.zones) {
    tags.push(p.custom
      ? `<signal-zones src="${show(p.zones)}" symbol="${ui.symbol.value}"></signal-zones>`
      : `<signal-zones provider="${p.id}" symbol="${ui.symbol.value}"></signal-zones>`);
  }
  if (p.ranked) tags.push(p.custom ? `<signal-top10 src="${show(p.ranked)}" side="both"></signal-top10>` : `<signal-top10 provider="${p.id}" side="both"></signal-top10>`);
  if (p.grid) {
    const symbol = ui.symbol.value;
    tags.push(p.custom
      ? `<signal-heatmap src="${show(p.grid)}" symbol="${symbol}" panel="all"></signal-heatmap>`
      : `<signal-heatmap provider="${p.id}" symbol="${symbol}" panel="all"></signal-heatmap>`);
  }
  ui.snippet.textContent = [`<script type="module" src="${script}"></script>`, ...tags].join('\n');
  ui.copied.textContent = '';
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

const fields = ['manifest', 'name', 'ranked', 'grid', 'profile', 'zones', 'symbols'];
const input = (name) => $(`add-${name}`);
const setError = (name, text) => { $(`add-${name}-err`).textContent = text; };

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
  if (!value.ranked && !bySymbol.length) errors.ranked = 'Enter at least one address: top 10, heat map, profile or probability zones.';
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
    if (provider.grid) await loadGrid(provider.grid, provider.symbols[0], document.baseURI);
    if (provider.profile) await loadProfile(provider.profile, provider.symbols[0], document.baseURI);
    if (provider.zones) await loadZones(provider.zones, provider.symbols[0], document.baseURI);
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

ui.symbol.addEventListener('change', () => {
  if (current?.profile) ui.profile.setAttribute('symbol', ui.symbol.value);
  if (current?.zones && ui.zones) ui.zones.setAttribute('symbol', ui.symbol.value);
  if (current?.grid) ui.heatmap.setAttribute('symbol', ui.symbol.value);
  describe();
  remember();
});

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

// Picking a top 10 row shows that contract on the heat map, or that symbol on the chart when there is no heat map cell for it.
ui.top10.addEventListener('ss-pick', (event) => {
  const { target, symbol } = event.detail;
  if (!current?.symbols?.includes(symbol)) return;
  if (ui.symbol.value !== symbol) {
    ui.symbol.value = symbol;
    if (current.grid) ui.heatmap.setAttribute('symbol', symbol);
    if (current.profile) ui.profile.setAttribute('symbol', symbol);
    if (current.zones && ui.zones) ui.zones.setAttribute('symbol', symbol);
    describe();
    remember();
  }
  const onMap = Boolean(current.grid && target);
  if (onMap) ui.heatmap.highlight(target);
  // On a page that scrolls, bring the view into sight so the pick is seen.
  const view = onMap ? ui.heatmap : current.zones && ui.zones ? ui.zones : ui.profile;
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
    providers = await loadProviders(DEFAULT_PROVIDERS_URL);
  } catch (error) {
    ui.pageError.hidden = false;
    ui.pageError.textContent = `Couldn't load the provider list. ${error.message}`;
    providers = [];
  }
  providers.push(...readCustom().map((p) => ({ ...p, custom: true })));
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
