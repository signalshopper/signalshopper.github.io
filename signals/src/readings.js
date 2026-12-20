// What each card says about its own numbers: one plain sentence a kind, made from the feed's own fields.
// A sentence says what the provider's numbers show now. It never says what to do and never says what comes next.
// Where the data cannot carry a reading, the sentence says what is shown and nothing more.
// Each function here is pure: a feed in, a sentence out. The views draw the sentence under their heading.
// The numbers are written as the card writes them, so the formats the views share live here too.
//
// A sentence marks its subject and what is said of it with two underscores each side, and the card underlines
// them (src/emphasis.js): "the __close__ __stayed inside__ the expected move on 63 of 89 past days".
// `plainText` of that module gives the sentence without the marks.
//
// A sentence names its symbol, so it stands alone on a small card. A page that is about one symbol and has
// said so asks for it with `{ named: false }`, and the symbol is left out: "__Dealer gamma__ is +667 $M at the
// last price of 590.42" for "__Dealer gamma__ for SPY is +667 $M at the last price of 590.42".

import { mark } from './emphasis.js';
import {
  profileValueAt, zonesLast, evenLevel, tradeReturn, tradesRunning, tradesSummary, healthNow, measureHealthy, measureLatest,
  formatMeasure, isCheck, movesDays, movesRecord, movesVerdict, movesNext, ONE_SIGMA_SHARE, noteTime, agoText, notesSummary,
  contractPoints, contractSummary, contractDefault, contractIntraday, CONTRACT_TYPES, itemEdge,
  formatValue, formatPercent, formatGap, shortDate, longDate,
} from './feed.js';

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const capital = (text) => text.charAt(0).toUpperCase() + text.slice(1);
// " for SPY", or nothing where the page has already said the symbol.
const about = (feed, named, word = 'for') => (named ? ` ${word} ${feed.symbol}` : '');

// --- The formats the cards share with their sentences ---

/** A level of a profile's axis: "590.42". */
export const levelText = (value) => value.toLocaleString('en-US', { maximumFractionDigits: 2 });

/** A price of the symbol itself: two decimals, none from ten thousand up. */
export const priceText = (value) => value.toLocaleString('en-US', value >= 10000 ? { maximumFractionDigits: 0 } : { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** A chance: 0.7 is "70%". */
export const chanceText = (value) => `${Math.round(value * 100)}%`;

/** How far one price sits from another, as a share with its sign: "+1.2%". */
export const gapText = (value) => `${value > 0 ? '+' : ''}${(value * 100).toFixed(1)}%`;

/** A price or a move in the symbol's own units: two decimals for small prices, fewer for large ones. */
export function amount(value) {
  const size = Math.abs(value);
  const digits = size >= 10000 ? 0 : size >= 1000 ? 1 : 2;
  return size.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

/** A share as a percentage: 0.6827 is "68.27%", or "68%" with no digits. */
export const share = (value, digits = 2) => `${(value * 100).toFixed(digits)}%`;

/** A sum of returns with its sign: "+11.65". */
export const sumText = (value) => `${value > 0 ? '+' : ''}${value.toFixed(2)}`;

/** One return with its sign: 0.15 is "+15%". */
export const gainText = (value) => `${value > 0 ? '+' : ''}${Math.round(value * 100).toLocaleString('en-US')}%`;

/** "1 trade", "80 trades". */
export const plural = (count, word) => `${count.toLocaleString('en-US')} ${word}${count === 1 ? '' : 's'}`;

// A check's two states, as a reader sees them. The only place the words are written.
const CHECK_WORDS = { 1: 'In range', 0: 'Out of range' };

/** A health measure's value in the measure's own format. A check is words and never a number. */
export const measureText = (measure, value) => (isCheck(measure)
  ? CHECK_WORDS[value] ?? '–'
  : formatMeasure(value, measure.valueFormat, measure.valueUnit));

/** The same inside a sentence: "6.2%", "in range". */
export const measureWords = (measure, value) => (isCheck(measure) ? measureText(measure, value).toLowerCase() : measureText(measure, value));

/** The provider's healthy range for a measure, in words: "below 18.0%". Empty when it gives none. */
export function rangeText(measure) {
  const below = measure.healthyBelow;
  const above = measure.healthyAbove;
  if (below !== undefined && above !== undefined) return `between ${measureText(measure, above)} and ${measureText(measure, below)}`;
  if (below !== undefined) return `below ${measureText(measure, below)}`;
  if (above !== undefined) return `above ${measureText(measure, above)}`;
  return '';
}

/** An option's price. One under a dollar is quoted to more than two places: $0.0052, not $0.01. "–" for none. */
export const contractPrice = (v) => (v === null ? '–' : v < 1
  ? `$${v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 4 })}`
  : `$${v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);

/** A contract's name: "SPY 590 call, Dec 18". */
export function contractName(feed, contract) {
  const kind = CONTRACT_TYPES.includes(contract.type) ? ` ${contract.type}` : '';
  return `${feed.symbol} ${contract.strike ?? ''}${kind}, ${contract.expiry ? shortDate(contract.expiry) : ''}`.replace(/\s+,/, ',').replace(/, $/, '');
}

/** A contract point's time in words: the day, and the time of day when the points fall inside a few days. */
export function contractWhen(point, intraday = false, long = false) {
  if (ISO_DATE.test(point.time)) return long ? longDate(point.time) : shortDate(point.time);
  const options = intraday
    ? { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }
    : { month: 'short', day: 'numeric', ...(long ? { year: 'numeric' } : {}) };
  return new Date(point.at).toLocaleString('en-US', options);
}

/**
 * A heat map cell's name: "SPY 600 put, Jan 16", or "AAPL, 6m" where the rows are names. Where the page has
 * said the symbol (`named: false`) it is "600 put, Jan 16".
 */
export function gridCellName(feed, panel, row, c, { named = true } = {}) {
  const kind = feed.panels.length > 1 ? ` ${panel.label.toLowerCase().replace(/s$/, '')}` : '';
  const subject = typeof row === 'number' ? `${named ? `${feed.symbol} ` : ''}${row}${kind}` : `${row}${kind}`;
  return `${subject}, ${shortDate(feed.columns[c])}`;
}

/** When a note was written, as the reader would say it: "Dec 2, 2026", with the time when the feed gives one. */
export function whenText(at, withYear = true) {
  if (ISO_DATE.test(at)) return withYear ? longDate(at) : shortDate(at);
  const date = new Date(Date.parse(at));
  const options = withYear ? { dateStyle: 'medium', timeStyle: 'short' } : { month: 'short', day: 'numeric' };
  return date.toLocaleString(undefined, options);
}

/** The expiry a zones card opens on: the furthest one the model reaches, or the furthest of all. */
export function zonesDefaultDate(feed) {
  const dates = new Set(feed.expiries.map((expiry) => expiry.date));
  const shared = (feed.model?.expiries || []).map((expiry) => expiry.date).filter((date) => dates.has(date));
  return shared.length ? shared[shared.length - 1] : feed.expiries[feed.expiries.length - 1].date;
}

// --- The sentences ---

/**
 * Where a profile's curve changes sign, nearest a level first. Each is the two published levels it happens
 * between ({ from, to }, the same level twice where a point is zero itself) and `at`, the level on the straight
 * line between them. A provider may mark its own zero level to fewer decimals, so a sentence names the two
 * published levels and leaves the exact one to the provider's mark.
 */
export function profileCrossings(points, near) {
  const found = [];
  points.forEach((point, i) => {
    const before = points[i - 1];
    if (point.value === 0) found.push({ from: point.level, to: point.level, at: point.level });
    else if (before && before.value * point.value < 0) {
      found.push({ from: before.level, to: point.level, at: before.level + ((point.level - before.level) * before.value) / (before.value - point.value) });
    }
  });
  return found.sort((a, b) => Math.abs(a.at - near) - Math.abs(b.at - near));
}

/**
 * A profile: the value at the last price, and the nearest levels between which the curve changes sign.
 * With no last price marked, or one off the axis, it says the range of the values and no more.
 */
export function readProfile(feed, { named = true } = {}) {
  const points = feed.points;
  const value = (v) => formatValue(v, feed.valueFormat, feed.valueUnit);
  const name = `${mark(capital(feed.valueName || 'value'))}${about(feed, named)}`;
  const first = points[0].level;
  const end = points[points.length - 1].level;
  const values = points.map((point) => point.value);
  const high = Math.max(...values);
  const low = Math.min(...values);
  const last = (feed.markers || []).find((marker) => marker.kind === 'last') || null;
  const now = last ? profileValueAt(points, last.level) : null;
  if (now === null) {
    const spread = high === low ? `is ${high === 0 ? 'zero' : value(high)} at every level from ${levelText(first)} to ${levelText(end)}`
      : `${mark(`runs from ${value(low)} to ${value(high)}`)} between ${levelText(first)} and ${levelText(end)}`;
    const why = last ? `the last price, ${levelText(last.level)}, is outside those levels` : 'no last price is marked';
    return `${name} ${spread}; ${why}.`;
  }
  const start = `${name} is ${now === 0 ? 'zero' : value(now)} at the last price of ${levelText(last.level)}`;
  if (now === 0) return `${start}.`;
  const cross = profileCrossings(points, last.level)[0];
  if (!cross) return `${start} and ${mark(`stays ${now > 0 ? 'above' : 'below'} zero`)} at every level shown, ${levelText(first)} to ${levelText(end)}.`;
  const side = cross.at > last.level ? 'above' : 'below';
  if (cross.from === cross.to) return `${start} and is zero at ${levelText(cross.at)}, ${side} it.`;
  return `${start} and ${mark('changes sign')} between ${levelText(cross.from)} and ${levelText(cross.to)}, ${side} it.`;
}

/**
 * Probability zones, on the expiry the card opens on: where the market puts even odds, the model's price for the
 * same chance set against it, and whether the last price is inside the range the market's outer levels make.
 */
export function readZones(feed, { named = true } = {}) {
  const date = zonesDefaultDate(feed);
  const levels = feed.expiries.find((expiry) => expiry.date === date).levels;
  const even = evenLevel(levels);
  const model = (feed.model?.expiries.find((expiry) => expiry.date === date)?.levels || []).find((level) => level.above === even.above);
  const last = zonesLast(feed);
  const odds = (price) => (even.above === 0.5 ? `${mark('puts even odds')}${about(feed, named)} at ${priceText(price)}`
    : `${mark(`puts a ${chanceText(even.above)} chance`)} of ${named ? `${feed.symbol} ` : ''}ending above ${priceText(price)}`);
  let text;
  if (model) {
    const gap = (model.price - even.price) / even.price;
    const said = gapText(gap).replace(/^[+-]/, '');
    const side = said === '0.0%' ? 'level with' : `${said} ${gap > 0 ? 'above' : 'below'}`;
    text = `For ${shortDate(date)} the ${mark('model')} ${odds(model.price)}, ${side} the market's ${priceText(even.price)}`;
  } else {
    text = `For ${shortDate(date)} the ${mark('market')} ${odds(even.price)}`;
  }
  if (last === null) return `${text}.`;
  if (levels.length < 2) {
    const where = last > even.price ? 'above' : last < even.price ? 'below' : 'at';
    return `${text}; the last price, ${priceText(last)}, is ${where} ${model ? "the market's price" : 'that price'}.`;
  }
  const top = levels[0];
  const bottom = levels[levels.length - 1];
  const where = last > top.price ? 'above' : last < bottom.price ? 'below' : 'inside';
  return `${text}; the last price, ${priceText(last)}, is ${where} ${model ? "the market's" : 'its'} ${chanceText(bottom.above - top.above)} range of ${priceText(bottom.price)} to ${priceText(top.price)}.`;
}

/**
 * Historical trade performance: how many trades, over what dates, what they add up to, how many gained, and
 * where the running total stands against its own high and low.
 */
export function readTrades(feed, { named = true } = {}) {
  const trades = feed.trades || [];
  if (!trades.length) return `No trades are listed${about(feed, named)}.`;
  const first = trades[0];
  const end = trades[trades.length - 1];
  if (trades.length === 1) {
    const gain = tradeReturn(first);
    return `${named ? `${feed.symbol}'s` : 'The'} record is ${mark('1 trade')}, entered ${longDate(first.entered)} and closed ${longDate(first.exited)}, which ${gain === null ? 'returned an amount the feed does not give' : mark(`returned ${gainText(gain)}`)}.`;
  }
  const sum = tradesSummary(trades);
  const running = tradesRunning(trades);
  const high = Math.max(...running);
  const low = Math.min(...running);
  const total = running[running.length - 1];
  const below = `; the running total is ${(high - total).toFixed(2)} below its high of ${sumText(high)}`;
  const stands = high === low ? ''
    : total === high ? '; the running total is at its highest'
      : total === low ? `${below}, the lowest it has been` : below;
  return `${named ? `${feed.symbol}'s ` : ''}${mark(plural(sum.count, 'trade'))} from ${longDate(first.entered)} to ${longDate(end.exited)} ${mark(`add up to ${sumText(sum.total)}`)} normalized profit, ${Math.round((sum.won / sum.count) * 100)}% of them gaining${stands}.`;
}

/**
 * Model health: of the measures the provider gives a healthy range for, how many are inside it at their newest
 * reading, with each one's value and range. With no range to judge by, it says how many measures are shown.
 */
export function readHealth(feed, { named = true } = {}) {
  const measures = feed.measures;
  const judged = measures.filter((measure) => measureHealthy(measure, measureLatest(measure).value) !== null);
  const newest = measures.map((measure) => measureLatest(measure).date).sort().pop();
  if (!judged.length) {
    return `${measures.length === 1 ? '1 measure is' : `${measures.length} measures are`} shown${about(feed, named)}, newest reading ${shortDate(newest)}; the provider gives no healthy range to judge ${measures.length === 1 ? 'it' : 'them'} by.`;
  }
  const { healthy } = healthNow(feed);
  const out = judged.filter((measure) => measureHealthy(measure, measureLatest(measure).value) === false);
  const dates = new Set(judged.map((measure) => measureLatest(measure).date));
  const oneDay = dates.size === 1;
  const listed = (out.length ? out : judged);
  const each = listed.slice(0, 3).map((measure) => `${measure.label} ${measureWords(measure, measureLatest(measure).value)}${oneDay ? '' : ` on ${shortDate(measureLatest(measure).date)}`}${rangeText(measure) ? `, healthy ${rangeText(measure)}` : ''}`);
  if (listed.length > 3) each.push(`and ${listed.length - 3} more`);
  const when = oneDay ? `On ${shortDate([...dates][0])}` : 'At their newest readings';
  const count = judged.length;
  let which;
  const who = about(feed, named);
  const all = (side) => (count === 1 ? `the ${mark('measure')}${who} ${mark(`is ${side}`)}` : count === 2 ? `${mark('both measures')}${who} ${mark(`are ${side}`)}` : `${mark(`all ${count} measures`)}${who} ${mark(`are ${side}`)}`);
  if (healthy === count) which = ` ${all('inside')}`;
  else if (out.length === count) which = ` ${all('outside')}`;
  else which = `, ${mark(`${out.length} of the ${count} measures`)}${who} ${mark(`${out.length === 1 ? 'is' : 'are'} outside`)}`;
  return `${when}${which} the provider's healthy range: ${each.join('; ')}.`;
}

/**
 * Expected move: the coming session's move and the range it gives, then how often the close stayed inside the
 * expected move on past days, set against the share one standard deviation gives. Under 20 past days is too few to compare.
 */
export function readMoves(feed, { named = true } = {}) {
  const next = movesNext(feed);
  const record = movesRecord(movesDays(feed));
  const sigma = `${Math.round(ONE_SIGMA_SHARE * 100)}%`;
  const start = next
    ? `${named ? `${feed.symbol}'s` : 'The'} one-day expected move is ±${amount(next.expected)} ${next.date ? `for ${shortDate(next.date)}` : 'for the coming session'}, a range of ${amount(next.low)} to ${amount(next.high)}`
    : `No expected move is given for ${named ? `${feed.symbol}'s` : 'the'} coming session`;
  if (!record.judged) return `${start}; there are no past days to set an expected move against.`;
  const days = `the ${mark('close')} ${mark('stayed inside')} the expected move on ${record.inside} of ${plural(record.judged, 'past day')}`;
  const judged = movesVerdict(record);
  if (!judged) return `${start}; ${days}, too few to compare with the ${sigma} that one standard deviation gives.`;
  const against = judged.verdict === 'narrow' ? 'less often than' : judged.verdict === 'wide' ? 'more often than' : 'in line with';
  return `${start}; ${days} (${share(record.inside / record.judged, 0)}), ${against} the ${sigma} that one standard deviation gives.`;
}

/**
 * Symbol notes: how many there are, how long ago the newest was written, and how many are from the last 30 days.
 * It says nothing of which way a note leans: that is the note's own to say.
 */
export function readNotes(feed, now = Date.now(), { named = true } = {}) {
  const notes = feed.notes || [];
  if (!notes.length) return `Nothing has been written${about(feed, named, 'on')}.`;
  const newest = notes[0];
  const ago = agoText(noteTime(newest), now);
  const written = ago ? `was written ${ago}` : `is dated ${whenText(newest.at)}`;
  const on = about(feed, named, 'on');
  if (notes.length === 1) return `The ${mark('one note')}${on} ${mark(written)}.`;
  const sum = notesSummary(notes, now);
  const recent = sum.recent === 0 ? `none of the ${sum.count} notes are` : sum.recent === sum.count ? `all ${sum.count} notes are`
    : `${sum.recent} of the ${sum.count} notes ${sum.recent === 1 ? 'is' : 'are'}`;
  return `The ${mark('newest note')}${on} ${mark(written)}; ${recent} from the last 30 days.`;
}

/**
 * Contract history, for the contract on show: at the newest point with both prices, the model's price against
 * the market's, and whether that gap is wider or narrower than at the first such point, or on the other side.
 */
export function readContracts(feed, contract = contractDefault(feed)) {
  const points = contractPoints(feed, contract);
  const intraday = contractIntraday(points);
  const sum = contractSummary(points);
  const name = contractName(feed, contract);
  if (!sum.latest) return `The ${name} has ${plural(points.length, 'point')}, and none gives both a market price and a model price.`;
  const { latest, first } = sum;
  const each = feed.contractSize ? ' a contract' : '';
  const size = latest.gap === null ? '' : `${formatPercent(Math.abs(latest.gap)).replace(/^[+-]/, '')} `;
  const side = latest.money > 0 ? `${size}above` : latest.money < 0 ? `${size}below` : 'level with';
  const money = latest.money === 0 ? '' : ` (${formatGap(latest.money)}${each})`;
  const start = `On ${contractWhen(latest, intraday)} the ${mark('model')} ${mark('prices')} the ${name} at ${contractPrice(latest.model)}, ${side} the market's ${contractPrice(latest.market)}${money}`;
  if (sum.both === 1) return `${start}; it is the only point with both prices.`;
  const then = `the first point, ${contractWhen(first, intraday)}`;
  if (latest.money * first.money < 0) return `${start}; at ${then}, the model was ${first.money > 0 ? 'above' : 'below'} the market (${formatGap(first.money)}${each}).`;
  const now = Math.abs(latest.money);
  const before = Math.abs(first.money);
  if (now === before) return `${start}; the gap is the same size as at ${then}.`;
  return `${start}; the gap is ${now > before ? 'wider' : 'narrower'} than at ${then} (${formatGap(first.money)}${each}).`;
}

// Every cell with a value, row by row in each panel, as the card looks for its "Largest", so the two name the same
// cell when sizes tie.
function gridCells(feed) {
  const cells = [];
  for (const panel of feed.panels) {
    panel.values.forEach((line, r) => line.forEach((value, c) => {
      if (typeof value === 'number' && Number.isFinite(value)) cells.push({ panel, r, c, value });
    }));
  }
  return cells;
}

/**
 * What the heat map's bar on the Symbols page shows in place of its sentence: the cells each side of zero, and the
 * words at its ends. Null under two cells, where the sentence is short and stays on show.
 */
export function gridSplit(feed) {
  const cells = gridCells(feed);
  if (cells.length < 2) return null;
  const count = (n) => n.toLocaleString('en-US');
  const above = cells.filter((cell) => cell.value > 0).length;
  const below = cells.filter((cell) => cell.value < 0).length;
  const zero = cells.length - above - below;
  return { below, zero, above, total: cells.length,
    words: { below: `${count(below)} below zero`, zero: zero ? `${count(zero)} at zero` : '', above: `${count(above)} above zero` } };
}

/**
 * What the zones strip on the Symbols page shows in place of its sentence, for the expiry the sentence reads: the
 * market's outer range with its two ends, a mark each for the model's and the market's even odds and for the last
 * price, and a verdict of four words at most. A place on the strip is a share of its width, 0 to 1. Null where the
 * expiry has under two levels, so has no range: the sentence then stays on show.
 *
 * The verdict sets the model against the market, in the sentence's own rounding. With no model it says where the
 * last price is against the range, and with no last price either there is none.
 */
export function zonesStrip(feed) {
  const date = zonesDefaultDate(feed);
  const levels = feed.expiries.find((expiry) => expiry.date === date).levels;
  if (levels.length < 2) return null;
  const even = evenLevel(levels);
  const model = (feed.model?.expiries.find((expiry) => expiry.date === date)?.levels || []).find((level) => level.above === even.above);
  const last = zonesLast(feed);
  const top = levels[0];
  const bottom = levels[levels.length - 1];
  const line = (who) => (even.above === 0.5 ? `${who} even odds` : `${who} ${chanceText(even.above)} line`);
  const prices = [bottom.price, top.price, even.price, ...(model ? [model.price] : []), ...(last === null ? [] : [last])];
  const low = Math.min(...prices);
  const high = Math.max(...prices);
  const room = (high - low) * 0.04 || 1;
  const at = (price) => (price - (low - room)) / (high - low + 2 * room);
  const marks = [];
  if (model) marks.push({ key: 'model', words: line('Model'), price: priceText(model.price), at: at(model.price) });
  marks.push({ key: 'market', words: line('Market'), price: priceText(even.price), at: at(even.price) });
  if (last !== null) marks.push({ key: 'last', words: 'Last price', price: priceText(last), at: at(last) });
  let verdict = null;
  if (model) {
    const gap = (model.price - even.price) / even.price;
    const said = gapText(gap).replace(/^[+-]/, '');
    verdict = said === '0.0%' ? 'Model and market agree' : `Model ${said} ${gap > 0 ? 'above' : 'below'} market`;
  } else if (last !== null) {
    verdict = `Last price ${last > top.price ? 'above' : last < bottom.price ? 'below' : 'inside'} range`;
  }
  return {
    date,
    range: { words: `Market's ${chanceText(bottom.above - top.above)} range`, low: priceText(bottom.price), high: priceText(top.price),
      from: at(bottom.price), to: at(top.price) },
    marks,
    verdict,
  };
}

/**
 * A heat map: how many cells carry a value, how many sit each side of zero, and the largest one with its cell.
 * It reads every panel of the feed, whichever the reader has on show.
 */
export function readGrid(feed, { named = true } = {}) {
  const cells = gridCells(feed);
  const title = `The heat map${about(feed, named)}`;
  if (!cells.length) return `${title} has no values.`;
  const name = feed.valueName || 'gap';
  const value = (v) => formatValue(v, feed.valueFormat, feed.valueUnit);
  const largest = cells.reduce((best, cell) => (Math.abs(cell.value) > Math.abs(best.value) ? cell : best), cells[0]);
  const where = gridCellName(feed, largest.panel, largest.panel.rows[largest.r], largest.c, { named });
  if (cells.length === 1) return `${title} has 1 cell with a value: ${name} ${value(largest.value)} at ${where}.`;
  const count = (n) => n.toLocaleString('en-US');
  const above = cells.filter((cell) => cell.value > 0).length;
  const below = cells.filter((cell) => cell.value < 0).length;
  const zero = cells.length - above - below;
  if (zero === cells.length) return `${title} has ${count(cells.length)} cells with a value, and every one is zero.`;
  let split;
  if (above === cells.length) split = 'all above zero';
  else if (below === cells.length) split = 'all below zero';
  else {
    const parts = [];
    if (above) parts.push(`${count(above)} above zero`);
    if (below) parts.push(above ? `${count(below)} below` : `${count(below)} below zero`);
    if (zero) parts.push(`${count(zero)} at zero`);
    split = parts.length === 3 ? `${parts[0]}, ${parts[1]} and ${parts[2]}` : parts.join(' and ');
  }
  return `${title} has ${count(cells.length)} cells with a value, ${split}; the ${mark(`largest ${name}`)} ${mark(`is ${value(largest.value)}`)} at ${where}.`;
}

/** A ranked entry's name: "IWM 330 put · Dec 11", or the symbol alone. */
export function entryName(item) {
  const parts = [];
  if (item.strike !== undefined) parts.push(String(item.strike));
  if (item.type) parts.push(item.type);
  let text = parts.join(' ');
  if (item.expiry) text += `${text ? ' · ' : ''}${shortDate(item.expiry)}`;
  return text ? `${item.symbol} ${text}` : item.symbol;
}

/**
 * The top 10: which entry the provider puts first on each list on show, with its value. The lists are in the
 * provider's own order, so the sentence says "first" and not "largest". It does not name the lists: their
 * names are the provider's words.
 */
export function readRanked(feeds) {
  const lists = (feeds || []).filter(Boolean);
  if (!lists.length) return '';
  const top = (feed, named = true) => {
    const item = feed.items[0];
    const value = itemEdge(item);
    const number = value === null ? 'no value' : formatValue(value, feed.valueFormat, feed.valueUnit);
    return { item, text: value === null ? 'with no value' : `with ${named ? `${feed.valueName || 'gap'} ` : ''}${number}` };
  };
  if (lists.length === 1) {
    const feed = lists[0];
    if (!feed.items.length) return 'This list is empty.';
    const first = top(feed);
    return `The ${mark('provider')} ${mark(`puts ${entryName(first.item)} first`)} of ${feed.items.length.toLocaleString('en-US')} on this list, ${first.text}.`;
  }
  const full = lists.filter((feed) => feed.items.length);
  if (!full.length) return 'Both lists are empty.';
  const one = top(full[0]);
  if (full.length === 1) return `The ${mark('provider')} ${mark(`puts ${entryName(one.item)} first`)} on one list, ${one.text}; the other list is empty.`;
  const other = top(full[1], (full[1].valueName || 'gap') !== (full[0].valueName || 'gap'));
  return `The ${mark('provider')} ${mark(`puts ${entryName(one.item)} first`)} on one list, ${one.text}, and ${entryName(other.item)} first on the other, ${other.text}.`;
}
