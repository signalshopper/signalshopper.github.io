// The reader's watch list, and what the provider list holds on one symbol.
//
// The watch list is the symbols a reader has starred. It is kept in their own browser and sent nowhere, so
// it needs no account and does not follow them to another device. Runs in the browser and in Node.

import { validateProvider, formatAsOf, contractsNewestOnGrid } from './feed.js';
import { KINDS, kindWhat, profileName } from './kinds.js';
import { SHORT_DAYS, moment, tradingDay, wallClock } from './run-due.js';

export const WATCH_KEY = 'signalshopper.watch';
/** How many symbols the watch list holds. */
export const WATCH_LIMIT = 30;
const SYMBOL_LENGTH = 24;
/** Where the Live Signals page keeps the feeds a reader added in their browser. */
export const CUSTOM_KEY = 'signalshopper.customProviders';

/**
 * The views drawn one symbol at a time, in the order the symbol page shows them. `key` is the feed's key in
 * a provider entry, `tag` the element that draws it, `name` the kind's one name (src/kinds.js), which is on its
 * Show chip and over its panel, and a `wide` view takes the whole width of the page where others sit two abreast.
 */
export const SECTIONS = [
  { key: 'notes' },
  { key: 'zones' },
  { key: 'grid', wide: true },
  { key: 'contracts', wide: true },
  { key: 'profile' },
  { key: 'moves' },
  { key: 'trades' },
  { key: 'health' },
].map((section) => ({ ...section, ...KINDS[section.key] }));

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
 * What the head of a panel on the symbol page says of the view under it, each fact once:
 * `{ name, what, by, sample, asOf, more, label }`. The page is about one symbol and says so in its bar, so the
 * symbol is not among them, and the view under the head is told to say none of them again (its "headed"
 * attribute). `section` is one of `symbolSections`. `feed` is what the view has loaded, or null until it has.
 *   name     what kind of view it is. A profile is named for its feed's own values once those are known:
 *            "Dealer gamma profile". A heat map of dealer gamma is named so too.
 *   what     what that kind is, in a few words, for a reader who asks (the name's tooltip)
 *   by       whose numbers they are: the provider's name, whole, so a name that says its numbers are made up
 *            is never cut short
 *   sample   whether the numbers are invented. The head then carries the "Sample data" mark.
 *   asOf     "Dec 2, 2026, 3:00 PM CST", from the feed. Empty until the feed is in, or when it gives none.
 *   more     what else the view's own heading said of the feed: for a contract's history, that it runs to the
 *            last day that is over
 *   label    the panel's name for a screen reader
 */
export function panelHead(section, feed = null) {
  const { key, provider } = section;
  const name = key === 'profile' && feed ? profileName(feed.valueName)
    : key === 'grid' && feed?.valueName?.toLowerCase() === 'dealer gamma' ? 'Dealer gamma heat map'
      : section.name;
  return {
    name,
    what: kindWhat(key),
    by: provider.name,
    sample: Boolean(provider.sample),
    asOf: feed?.asOf ? formatAsOf(feed.asOf) : '',
    more: key === 'contracts' && feed && contractsNewestOnGrid(feed) ? 'Through the last completed day' : '',
    label: `${name}, ${provider.name}`,
  };
}

// How old a panel's figures are, on the visitor's clock. The market's hours are on the exchange's clock in Chicago.
const AGE_MINUTE = 60000;
const MARKET_ZONE = 'America/Chicago';
const MARKET_OPEN = 8 * 60 + 30; // 8:30 AM Central
const MARKET_CLOSE = 15 * 60; // 3:00 PM Central, and noon on the exchange's short days
const SHORT_CLOSE = 12 * 60;
/** Figures this far in the visitor's future mean the visitor's clock is behind: no age is drawn. */
export const AGE_CLOCK_SLACK_MS = 2 * AGE_MINUTE;
/** Figures from this long before the close, or after it, are of the close. */
const NEAR_CLOSE_MS = 15 * AGE_MINUTE;
const two = (n) => String(n).padStart(2, '0');
const dayAt = (ms) => { const t = wallClock(ms, MARKET_ZONE); return `${t.year}-${two(t.month)}-${two(t.date)}`; };
const dayBefore = (day) => new Date(Date.parse(`${day}T12:00:00Z`) - 86400000).toISOString().slice(0, 10);
// Newer browsers put a narrow space before "PM". A plain one reads the same.
const plainSpaces = (text) => text.replace(/[\u202f\u00a0]/g, ' ');

/** Whether the market is open at `now`, and if not, its last close: { open } or { open: false, day, close }. */
function marketAt(now) {
  for (let back = 0, day = dayAt(now); back < 14; back += 1, day = dayBefore(day)) {
    if (!tradingDay(day)) continue;
    const close = moment(day, SHORT_DAYS.includes(day) ? SHORT_CLOSE : MARKET_CLOSE, MARKET_ZONE);
    if (back === 0 && moment(day, MARKET_OPEN, MARKET_ZONE) <= now && now < close) return { open: true };
    if (close <= now) return { open: false, day, close };
  }
  return { open: false, day: null, close: null };
}

/** "just now", "12 min ago", "2 h ago" to two days, then "3 days ago". */
function agoOf(ms) {
  const minutes = Math.floor(Math.max(0, ms) / AGE_MINUTE);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  if (minutes < 48 * 60) return `${Math.floor(minutes / 60)} h ago`;
  return `${Math.floor(minutes / 1440)} days ago`;
}

/**
 * How old a panel's figures are, from the feed's `asOf` and the visitor's clock (`now`):
 * `{ state, words, exact }`, or null when `asOf` is not a time.
 *   exact   the figures' time in the visitor's own zone, named: "Dec 16, 2026, 3:00 PM CST"
 *   state   'age'    "As of 12 min ago": the figures' age, "just now" under a minute
 *           'close'  "As of Friday's close · 18 h ago": the market is shut and the figures are of its last close
 *                    ("today's close" on the same day on the exchange's clock), so their age is no cause for alarm
 *           'day'    "As of Dec 2": a week old or more, said as their day
 *           'clock'  the figures are more than two minutes in the visitor's future, so the visitor's clock is
 *                    behind: the exact time is said and no age, never a negative or a wrong one
 * Its words say "As of", the moment the figures are of, so they do not read as the run line's "Last published",
 * the later moment the run was put up.
 */
export function figuresAge(asOf, now) {
  const at = Date.parse(asOf);
  if (Number.isNaN(at) || !Number.isFinite(now)) return null;
  const exact = plainSpaces(formatAsOf(asOf));
  const age = now - at;
  if (age < -AGE_CLOCK_SLACK_MS) return { state: 'clock', words: exact, exact };
  const market = marketAt(now);
  if (!market.open && market.close !== null && at >= market.close - NEAR_CLOSE_MS) {
    const whose = market.day === dayAt(now) ? 'today'
      : new Intl.DateTimeFormat('en-US', { weekday: 'long', timeZone: 'UTC' }).format(new Date(`${market.day}T12:00:00Z`));
    return { state: 'close', words: `As of ${whose}'s close · ${agoOf(age)}`, exact };
  }
  if (age >= 7 * 24 * 60 * AGE_MINUTE) {
    const day = new Date(at);
    const sameYear = day.getFullYear() === new Date(now).getFullYear();
    return { state: 'day', words: `As of ${day.toLocaleDateString('en-US', { month: 'short', day: 'numeric', ...(sameYear ? {} : { year: 'numeric' }) })}`, exact };
  }
  return { state: 'age', words: `As of ${agoOf(age)}`, exact };
}

const draws = (provider) => SECTIONS.some(({ key }) => provider[key]);
// A provider with real numbers that draws a view of a symbol: not a sample, and not a feed the reader added.
const real = (provider) => !provider.sample && !provider.custom && draws(provider);
// Whether the symbol is on the provider's own list. A provider is given `listed` when the run shown holds
// other symbols than its list names (withListed, src/source.js): `symbols` is then the run's.
const lists = (provider, symbol) => Array.isArray(provider.listed) && provider.listed.includes(symbol);

/**
 * The providers whose views of one symbol are shown, in the list's order. Where a listed provider with real
 * numbers draws a view of the symbol, the sample providers are left out for it, so no invented panel or
 * figure sits beside a real one. They are left out too where such a provider keeps the symbol on its own list
 * and the run shown has nothing for it: the symbol stays that provider's, and no invented panel or figure
 * stands where its own stood in the run before. A symbol only samples serve keeps them all. A feed the reader
 * added in their own browser (`custom`) always stays, and it does not send the samples away: the page cannot
 * tell what its numbers are.
 */
export function providersFor(providers, symbol) {
  const serving = providers.filter((provider) => serves(provider, symbol));
  const owned = providers.some((provider) => real(provider) && (serves(provider, symbol) || lists(provider, symbol)));
  return owned ? serving.filter((provider) => !provider.sample) : serving;
}

/**
 * The providers that draw a view of a symbol and are not shown for it (`providersFor`): the samples, where a
 * provider with real numbers has the symbol. The Symbols page reads it where no view at all is shown, so
 * that it does not say that no listed provider has one.
 */
export function leftOutFor(providers, symbol) {
  const shown = providersFor(providers, symbol);
  return providers.filter((provider) => serves(provider, symbol) && draws(provider) && !shown.includes(provider));
}

/**
 * The first provider that gives an expected move for a symbol, or null when none does. A sample's move is
 * not given for a symbol a provider with real numbers serves, or keeps on its own list (`providersFor`).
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
