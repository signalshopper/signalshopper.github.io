// The reader's watch list, and what the provider list holds on one symbol.
//
// The watch list is the symbols a reader has starred. It is kept in their own browser and sent nowhere, so
// it needs no account and does not follow them to another device. Runs in the browser and in Node.

import { validateProvider } from './feed.js';

export const WATCH_KEY = 'signalshopper.watch';
/** How many symbols the watch list holds. */
export const WATCH_LIMIT = 30;
const SYMBOL_LENGTH = 24;
/** Where the Live Signals page keeps the feeds a reader added in their browser. */
export const CUSTOM_KEY = 'signalshopper.customProviders';

/**
 * The views drawn one symbol at a time, in the order the symbol page shows them. `key` is the feed's key in
 * a provider entry, `tag` the element that draws it, `name` the word on its Show chip, and a `wide` view takes
 * the whole width of the page where others sit two abreast.
 */
export const SECTIONS = [
  { key: 'notes', tag: 'signal-notes', name: 'Notes' },
  { key: 'zones', tag: 'signal-zones', name: 'Zones' },
  { key: 'grid', tag: 'signal-heatmap', name: 'Heat map', wide: true },
  { key: 'contracts', tag: 'signal-contracts', name: 'History', wide: true },
  { key: 'profile', tag: 'signal-profile', name: 'Profile' },
  { key: 'moves', tag: 'signal-moves', name: 'Moves' },
  { key: 'trades', tag: 'signal-trades', name: 'Trades' },
  { key: 'health', tag: 'signal-health', name: 'Health' },
];

/** A watch list as it should be kept: text symbols, none twice, no more than the limit. Anything else is dropped. */
export function cleanWatch(value) {
  if (!Array.isArray(value)) return [];
  const seen = new Set();
  for (const one of value) {
    if (typeof one !== 'string') continue;
    const symbol = one.trim();
    if (symbol && symbol.length <= SYMBOL_LENGTH) seen.add(symbol);
    if (seen.size === WATCH_LIMIT) break;
  }
  return [...seen];
}

const store = () => {
  try {
    return globalThis.localStorage || null;
  } catch {
    return null; // a browser can refuse storage outright
  }
};

/** The watch list kept in this browser, oldest star first. Empty when there is none or it cannot be read. */
export function readWatch(storage = store()) {
  try {
    return cleanWatch(JSON.parse(storage?.getItem(WATCH_KEY) || '[]'));
  } catch {
    return [];
  }
}

/** Keep a watch list in this browser. False when the browser refused, as a private window can. */
export function writeWatch(list, storage = store()) {
  try {
    storage.setItem(WATCH_KEY, JSON.stringify(cleanWatch(list)));
    return true;
  } catch {
    return false;
  }
}

/**
 * Keep a watch list and tell this page it changed, so every view of the list on it draws again. Other tabs
 * hear of it from the browser's own "storage" event.
 */
export function saveWatch(list, storage = store()) {
  const kept = writeWatch(list, storage);
  if (typeof globalThis.dispatchEvent === 'function') globalThis.dispatchEvent(new Event('ss-watch'));
  return kept;
}

/**
 * A watch list with one symbol starred, or with its star taken off if it had one. A full list takes no more:
 * it comes back as it was, and `watchFull` says so beforehand.
 */
export function toggleWatch(list, symbol) {
  const now = cleanWatch(list);
  if (now.includes(symbol)) return now.filter((one) => one !== symbol);
  if (now.length >= WATCH_LIMIT || cleanWatch([symbol]).length === 0) return now;
  return [...now, symbol];
}

/** Whether a watch list is full, so that a symbol not on it cannot be added. */
export const watchFull = (list) => cleanWatch(list).length >= WATCH_LIMIT;

/**
 * The feeds a reader added in their browser on the Live Signals page, as providers marked `custom`. Their
 * addresses are whole, so they need no base. Empty when there are none or they cannot be read.
 */
export function readCustomProviders(storage = store()) {
  try {
    const saved = JSON.parse(storage?.getItem(CUSTOM_KEY) || '[]');
    return Array.isArray(saved) ? saved.filter((p) => validateProvider(p).length === 0).map((p) => ({ ...p, custom: true })) : [];
  } catch {
    return [];
  }
}

const serves = (provider, symbol) => Array.isArray(provider.symbols) && provider.symbols.includes(symbol);

/**
 * Every symbol the providers draw a view for, in the order they first come up: the first provider's symbols,
 * then the ones the next adds, and so on.
 */
export function symbolList(providers) {
  const seen = new Set();
  for (const provider of providers) {
    if (!SECTIONS.some(({ key }) => provider[key]) || !Array.isArray(provider.symbols)) continue;
    for (const symbol of provider.symbols) seen.add(symbol);
  }
  return [...seen];
}

/**
 * What the providers hold on one symbol: one entry for each view of each provider that serves it,
 * `{ key, tag, name, wide, provider }`, in the order of SECTIONS and, within a view, of the provider list.
 */
export function symbolSections(providers, symbol) {
  const shown = providersFor(providers, symbol);
  const out = [];
  for (const section of SECTIONS) {
    for (const provider of shown) {
      if (provider[section.key]) out.push({ ...section, provider });
    }
  }
  return out;
}

/**
 * The providers whose views of one symbol are shown, in the list's order. Where a listed provider with real
 * numbers draws a view of the symbol, the sample providers are left out for it, so no invented panel or
 * figure sits beside a real one. A symbol only samples serve keeps them all. A feed the reader added in
 * their own browser (`custom`) always stays, and it does not send the samples away: the page cannot tell
 * what its numbers are.
 */
export function providersFor(providers, symbol) {
  const serving = providers.filter((provider) => serves(provider, symbol));
  const real = serving.some((provider) => !provider.sample && !provider.custom && SECTIONS.some(({ key }) => provider[key]));
  return real ? serving.filter((provider) => !provider.sample) : serving;
}

/**
 * The first provider that gives an expected move for a symbol, or null when none does. A sample's move is
 * not given for a symbol a provider with real numbers serves (`providersFor`).
 */
export function movesProvider(providers, symbol) {
  return providersFor(providers, symbol).find((provider) => provider.moves) || null;
}

/** An expected move as the chips and the strip write it: 3.8234 becomes "±3.82", 41.3 "±41.3", 1210.4 "±1,210". */
export function formatMove(expected) {
  if (typeof expected !== 'number' || !Number.isFinite(expected) || expected <= 0) return '';
  const digits = expected < 10 ? 2 : expected < 100 ? 1 : 0;
  return `±${expected.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
}
