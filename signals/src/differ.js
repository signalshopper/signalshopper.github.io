// Where two models differ: the contracts two heat maps both price, and how far apart the two models' prices sit.
// The sum and its words, with no page. The panel that draws them is src/signal-differ.js. Runs in the browser
// and in Node.
//
// It reads heat map feeds the Symbols page has already loaded, and asks for nothing. It says how far apart two
// prices are, and never which is right: no word of it advises, and it gives no colour that means buy or sell.
//
// A contract is matched by its type, strike and expiry: a panel keyed "call" or "put", a row that is a strike, a
// column that is an expiry (contractKey, src/feed.js). Two runs are compared only when they are of the same
// moment: the same "asOf", and the same market price in every contract both give one for. Otherwise the panel
// says why, and lists nothing.
//
// WHAT "DIFFER" IS MEASURED IN is one entry of DIFFER_MEASURES, chosen by DIFFER_MEASURE. It starts with price.
// The quant's question, what it should be measured in, is still open. Another measure is one more entry: its
// column heads, how far apart two cells are, and the sentence that says what the numbers are in.

import { CONTRACT_TYPES, contractKey, pricedBy } from './feed.js';
import { contractName } from './readings.js';

const isNum = (value) => typeof value === 'number' && Number.isFinite(value);
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** How many contracts the panel lists, the furthest apart first. */
export const DIFFER_LIMIT = 10;

/** Two market prices this close are one price: the feeds give prices to the cent. */
const SAME_MARKET = 0.005;

/** A price in whole cents. How far apart two prices are is worked from these, so the sum agrees with what is shown. */
const cents = (price) => Math.round(price * 100);

const dollars = (amount) => `$${amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const percent = (share) => `${(share * 100).toFixed(1)}%`;

/**
 * The measures "apart" can be read in, by key. Each gives:
 *   heads    the heads of its own columns, after the contract and the two models' prices. "size" is the feeds'
 *            "contractSize" when both give the same one, and 0 when they do not.
 *   apart    two matched contracts ({ market, model } each) and that size in; { order, cells } out, or null when
 *            the two cannot be measured. "order" puts the furthest apart first; "cells" is what each column says.
 *   unit     the sentence under the list that says what the numbers are in.
 */
export const DIFFER_MEASURES = {
  price: {
    key: 'price',
    heads: (size) => [size ? 'Apart, a contract' : 'Apart', 'Apart, of the market price'],
    apart(a, b, size) {
      if (!isNum(a.model) || !isNum(b.model)) return null;
      // From the two prices as the list writes them, to the cent: a reader who takes one from the other gets
      // the figure in this column.
      const apart = Math.abs(cents(a.model) - cents(b.model));
      const amount = Math.round(apart * (size || 1)) / 100;
      const market = isNum(a.market) && a.market > 0 ? a.market : null;
      return { order: amount, cells: [dollars(amount), market ? percent(apart / 100 / market) : '–'] };
    },
    unit: (size) => (size
      ? `Apart is how far the two models' prices of one contract are from each other, in dollars for a contract of ${size}, and as a share of the market's price.`
      : "Apart is how far the two models' prices are from each other, in dollars, and as a share of the market's price."),
  },
};

/** The measure the panel uses today. */
export const DIFFER_MEASURE = 'price';

/**
 * A heat map's contracts, by contractKey: { type, strike, expiry, market, model }. Only a panel keyed "call" or
 * "put", a row that is a strike above zero, a column that is a date, and a cell with the model's price count.
 */
export function gridContracts(feed) {
  const out = new Map();
  if (!feed || !Array.isArray(feed.panels) || !Array.isArray(feed.columns)) return out;
  for (const panel of feed.panels) {
    if (!panel || !CONTRACT_TYPES.includes(panel.key) || !Array.isArray(panel.rows) || !Array.isArray(panel.model)) continue;
    panel.rows.forEach((strike, r) => {
      if (!(isNum(strike) && strike > 0)) return;
      feed.columns.forEach((expiry, c) => {
        if (typeof expiry !== 'string' || !ISO_DATE.test(expiry)) return;
        const model = panel.model[r]?.[c];
        if (!isNum(model)) return;
        const market = panel.market?.[r]?.[c];
        const contract = { type: panel.key, strike, expiry, market: isNum(market) ? market : null, model };
        out.set(contractKey(contract), contract);
      });
    });
  }
  return out;
}

/** Whether a heat map carries a model's prices of calls or puts by strike and expiry: one the panel can match. */
export const pricesContracts = (feed) => gridContracts(feed).size > 0;

/** The name a side's column is headed with: the model its feed names, or else the provider's name. */
const nameOf = (side) => pricedBy(side.feed)?.name || side.name;

/**
 * Two heat maps, compared. Each side is { name, feed }: the provider's name and its loaded heat map.
 * Gives back one of these, each with "first" and "second", the two sides' names as their columns are headed:
 *   { state: 'unmatched', which }          a side whose heat map names no contract by type, strike and expiry
 *   { state: 'not-same-moment', why, ... } why: 'no-time' (a side gives no "asOf"), 'time' (two "asOf", in
 *                                          "times"), or 'market' (one contract's market price differs:
 *                                          "contract", "markets")
 *   { state: 'none-shared', counts }       no contract is in both
 *   { state: 'shown', lines, shared, counts, heads, unit, measure }   the furthest apart first, at most "limit"
 * "counts" is how many contracts each side prices. A line is { key, name, prices: [first, second], order, cells },
 * each price to the cent.
 */
export function differ(one, two, { measure = DIFFER_MEASURE, limit = DIFFER_LIMIT } = {}) {
  const how = DIFFER_MEASURES[measure];
  if (!how) throw new Error(`No measure "${measure}" in DIFFER_MEASURES.`);
  const names = { first: nameOf(one), second: nameOf(two) };
  // Two providers that name one model are told apart by the providers' own names.
  if (names.first === names.second) Object.assign(names, { first: one.name, second: two.name });
  const a = gridContracts(one.feed);
  const b = gridContracts(two.feed);
  if (!a.size) return { state: 'unmatched', which: one.name, ...names };
  if (!b.size) return { state: 'unmatched', which: two.name, ...names };
  const counts = [a.size, b.size];

  const times = [one.feed.asOf, two.feed.asOf];
  if (!times.every((time) => typeof time === 'string' && !Number.isNaN(Date.parse(time)))) {
    return { state: 'not-same-moment', why: 'no-time', times, ...names };
  }
  if (Date.parse(times[0]) !== Date.parse(times[1])) return { state: 'not-same-moment', why: 'time', times, ...names };

  const shared = [...a.keys()].filter((key) => b.has(key));
  for (const key of shared) {
    const markets = [a.get(key).market, b.get(key).market];
    if (markets.every(isNum) && Math.abs(markets[0] - markets[1]) > SAME_MARKET) {
      return { state: 'not-same-moment', why: 'market', contract: contractName(one.feed, a.get(key)), markets, times, ...names };
    }
  }
  if (!shared.length) return { state: 'none-shared', counts, ...names };

  const sizes = [one.feed.contractSize, two.feed.contractSize];
  const size = isNum(sizes[0]) && sizes[0] === sizes[1] ? sizes[0] : 0;
  const lines = [];
  for (const key of shared) {
    const measured = how.apart(a.get(key), b.get(key), size);
    if (!measured) continue;
    // Each model's price to the cent, as it is written: the measure works from the same two figures.
    const prices = [a.get(key).model, b.get(key).model].map((price) => cents(price) / 100);
    lines.push({ key, name: contractName(one.feed, a.get(key)), prices, order: measured.order, cells: measured.cells });
  }
  // The furthest apart first; two as far apart stay in the order of the first heat map (the sort is stable).
  lines.sort((x, y) => y.order - x.order);
  return {
    state: 'shown', shared: shared.length, counts, lines: lines.slice(0, limit), measure: how.key,
    heads: how.heads(size), unit: how.unit(size), ...names,
  };
}

/** The panel's name, wherever a reader meets it. */
export const DIFFER_NAME = 'Where two models differ';

/** What the panel is, in a few words: its name's tooltip. */
export const DIFFER_WHAT = 'The contracts two models price furthest apart, and how far';

/**
 * The fixed sentences under every list, from the engine's card on the six papers. A contract one model prices
 * far from the other says something about the models; nothing here measures which reading makes money.
 */
export const DIFFER_FOOT = 'A contract the two models price far apart says something about the two models. Nothing here measures which is right, or which reading makes money.';

const count = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** A run's time as the panel writes it: "Dec 2, 3:00 PM CST". */
function when(text, zone) {
  return new Date(Date.parse(text)).toLocaleString('en-US', {
    month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short', timeZone: zone,
  });
}

/**
 * What the panel says, from the heat maps on the page. "sides" is every loaded heat map of the symbol that
 * carries a model's prices of contracts, in the page's order: [{ name, feed }]. "symbol" is the symbol on show.
 * Options: "measure" and "limit" go to differ(); "zone" is the time zone times are written in (the reader's own
 * when it is not given); "waiting" is how many more heat maps of the symbol are on the page and not in: still
 * loading, or not read. With fewer than two sides and one waiting, it says that, and not that only one model
 * prices the symbol: nobody knows yet.
 * Gives back { says, table, foot }: "says" is the sentences over the list, "table" null or { heads, rows }, each
 * row a list of texts, and "foot" the sentences under it.
 */
export function differWords(sides, symbol, { zone, waiting = 0, ...options } = {}) {
  if (sides.length < 2 && waiting > 0) {
    return {
      says: [
        waiting === 1 ? `One more heat map of ${symbol} has not loaded.` : `${waiting} more heat maps of ${symbol} have not loaded.`,
        "A comparison needs two models' prices.", // that heat map may bring them or not, and it may have failed
      ],
      table: null,
      foot: [],
    };
  }
  if (sides.length < 2) {
    return {
      says: [
        `Only one model prices ${symbol} options on this page.`,
        `This panel lists the contracts two models price furthest apart, once a second model's prices of ${symbol} are on this page. Until then it has nothing to show.`,
      ],
      table: null,
      foot: [],
    };
  }
  const result = differ(sides[0], sides[1], options);
  const more = sides.length > 2 ? [`${sides.length} heat maps of ${symbol} carry a model's prices. This compares the first two.`] : [];
  if (result.state === 'unmatched') {
    return {
      says: [...more, `The heat map of ${result.which} does not name its contracts as calls and puts by strike and expiry, so no contract can be matched. Nothing is compared.`],
      table: null,
      foot: [],
    };
  }
  if (result.state === 'not-same-moment') {
    const why = result.why === 'no-time' ? 'One of the two heat maps does not say when it was made.'
      : result.why === 'time' ? `${result.first} is as of ${when(result.times[0], zone)}, and ${result.second} as of ${when(result.times[1], zone)}.`
        : `The market's price of ${result.contract} is ${dollars(result.markets[0])} in one and ${dollars(result.markets[1])} in the other.`;
    return { says: [...more, 'These two runs are not of the same moment, so nothing is compared.', why], table: null, foot: [] };
  }
  const pair = `${result.first} and ${result.second}`;
  if (result.state === 'none-shared') {
    return {
      says: [...more, `${result.first} prices ${count(result.counts[0], 'contract')} of ${symbol} and ${result.second} ${result.counts[1]}, and none is in both. Nothing is compared.`],
      table: null,
      foot: [],
    };
  }
  const listed = result.lines.length < result.shared ? ` The ${result.lines.length} furthest apart are listed.` : '';
  const both = result.counts.every((n) => n === result.shared)
    ? `${pair} price the same ${count(result.shared, 'contract')} of ${symbol}.`
    : `${pair} both price ${count(result.shared, 'contract')} of ${symbol}, of ${result.counts[0]} and ${result.counts[1]} each prices.`;
  return {
    says: [...more, `${both}${listed}`, 'The two runs are of the same moment.'],
    // How far apart comes next to the contract, as the list is in that order: on a narrow screen it is seen
    // first, and the two prices follow it.
    table: {
      heads: ['Contract', ...result.heads, result.first, result.second],
      rows: result.lines.map((line) => [line.name, ...line.cells, dollars(line.prices[0]), dollars(line.prices[1])]),
    },
    foot: [result.unit, DIFFER_FOOT],
  };
}
