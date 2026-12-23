// Feed formats, validation and loading for Signal Shopper.
// No dependencies: this file runs in the browser and in Node (for the tests and tools/validate.mjs).
import { labelFor, isOurModel } from './model-labels.js';

export const RANKED_FORMAT = 'signalshopper.ranked/1';
export const GRID_FORMAT = 'signalshopper.grid/1';
export const PROFILE_FORMAT = 'signalshopper.profile/1';
export const ZONES_FORMAT = 'signalshopper.zones/1';
export const TRADES_FORMAT = 'signalshopper.trades/1';
export const HEALTH_FORMAT = 'signalshopper.health/1';
export const NOTES_FORMAT = 'signalshopper.notes/1';
export const MOVES_FORMAT = 'signalshopper.moves/1';
export const CONTRACTS_FORMAT = 'signalshopper.contracts/1';
export const PROVIDERS_FORMAT = 'signalshopper.providers/1';
export const MANIFEST_FORMAT = 'signalshopper.provider/1';
export const MIN_REFRESH_SECONDS = 5;

const LIMITS = { items: 100, columns: 60, rows: 200, panels: 6, providers: 50, points: 500, markers: 12, bars: 400, expiries: 40, levels: 9, trades: 1000, measures: 6, notes: 200, noteText: 4000, noteLabel: 40, mentions: 20, contracts: 1000, notice: 600, facts: 12, factsTitle: 80, modelName: 80, modelOn: 160 };
/** The most notes one notes feed may hold. */
export const NOTES_MAX = LIMITS.notes;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isStr = (v) => typeof v === 'string' && v.trim().length > 0;
const isTime = (v) => isStr(v) && !Number.isNaN(Date.parse(v));

export const VALUE_FORMATS = ['percent', 'number'];
// A health measure can also be a check: in range or out of range on each day, with no number a reader sees.
export const MEASURE_FORMATS = [...VALUE_FORMATS, 'check'];
/** Whether a health measure is a check: each value is 1 (in range) or 0 (out of range). */
export const isCheck = (measure) => measure?.valueFormat === 'check';

// How a feed says what its values are: a name ("gap", "net gamma"), a format and, for plain numbers, a unit.
function checkValueFields(feed, errors) {
  if (feed.valueName !== undefined && !isStr(feed.valueName)) errors.push('"valueName" must be text.');
  if (feed.valueFormat !== undefined && !VALUE_FORMATS.includes(feed.valueFormat)) errors.push('"valueFormat" must be "percent" or "number".');
  if (feed.valueUnit !== undefined && !isStr(feed.valueUnit)) errors.push('"valueUnit" must be text.');
  // How often the feed changes. The page asks again after this long, while it is on screen.
  if (feed.refreshSeconds !== undefined && !(isNum(feed.refreshSeconds) && feed.refreshSeconds >= MIN_REFRESH_SECONDS)) {
    errors.push(`"refreshSeconds" must be a number, ${MIN_REFRESH_SECONDS} or more.`);
  }
}

// Which model made a feed's numbers, and what it was priced on: "pricedBy", optional on every kind of feed.
// A feed without it is the feed it was. "name" is what a reader sees; "on" is a clause that reads after the name
// and a comma; "id" is a short key for the model, which no card draws; "about" is the provider's own page about
// the model. Each kind's checker calls this one check.
// A provider's entry and its own description take the same object, for what its heat maps and top lists are
// priced by: it is read where there is no feed to read, and a card's line never comes from it.
const MODEL_ID = /^[a-z0-9-]+$/;
const isHttps = (v) => {
  if (typeof v !== 'string' || !/^https:\/\/\S+$/.test(v)) return false;
  try { return new URL(v).protocol === 'https:'; } catch { return false; }
};
function checkPricedBy(feed, errors, at = '') {
  const by = feed.pricedBy;
  const say = (words) => errors.push(at ? `${at}: ${words}` : words);
  if (by === undefined) return;
  if (!isObj(by)) return say('"pricedBy" must be an object with a "name": the model that made these numbers. Leave it out when there is nothing to say.');
  if (!isStr(by.name)) say('pricedBy.name is missing: the model\'s name as a reader sees it.');
  else if (by.name.length > LIMITS.modelName) say(`pricedBy.name is longer than ${LIMITS.modelName} characters.`);
  if (by.on !== undefined && !isStr(by.on)) say('pricedBy.on must be text: what the model was priced on, as a clause that reads after the name and a comma. Leave it out when there is nothing to say.');
  else if (isStr(by.on) && by.on.length > LIMITS.modelOn) say(`pricedBy.on is longer than ${LIMITS.modelOn} characters.`);
  if (by.id !== undefined && !(typeof by.id === 'string' && MODEL_ID.test(by.id))) say('pricedBy.id must be lower-case letters, digits and hyphens, such as "demo-model".');
  if (by.about !== undefined && !isHttps(by.about)) say('pricedBy.about must be an address that starts with "https://".');
}

/**
 * What a feed says of the model that made its numbers, read from the feed's own "pricedBy" and from nowhere
 * else: { name, on, id, about }, each text and empty when the feed does not give it. Null when the feed
 * names no model. A page draws it with src/model-line.js. A feed of ours gives a code as its "id" and the
 * words "Our model" as its name, and the name here is then that model's label (src/model-labels.js). A label is
 * plain words and never a link: for such a feed "about" is empty here, whatever the feed gave.
 */
export function pricedBy(feed) {
  const by = feed?.pricedBy;
  if (!isObj(by) || !isStr(by.name)) return null;
  return {
    name: labelFor(by.name, by.id),
    on: isStr(by.on) ? by.on.trim() : '',
    id: typeof by.id === 'string' && MODEL_ID.test(by.id) ? by.id : '',
    about: !isOurModel(by.name, by.id) && isHttps(by.about) ? by.about : '',
  };
}

/** Edge is how far the model price sits from the market price: positive means the model is higher (buy side). */
export function edge(market, model) {
  if (!isNum(market) || !isNum(model) || market <= 0) return null;
  return (model - market) / market;
}

/** The edge a ranked item carries: its own `edge` if given, otherwise computed from market and model. */
export function itemEdge(item) {
  return isNum(item.edge) ? item.edge : edge(item.market, item.model);
}

/**
 * How old a ranked entry is, in milliseconds: from its own "asOf" to the list's "asOf", so it says how long
 * before the list was made the entry was calculated. A list that gives no time is measured to `now`.
 * Null when the entry gives no time. An entry timed after that moment counts as zero.
 */
export function itemAge(item, feed, now = Date.now()) {
  const at = Date.parse(item?.asOf);
  if (Number.isNaN(at)) return null;
  const until = Date.parse(feed?.asOf);
  return Math.max(0, (Number.isNaN(until) ? now : until) - at);
}

/**
 * The value that fills a bar in ranked lists: the largest among the entries on show, whatever its sign, taking
 * the first `limit` of each list. A percent value stops at 100%, as on the heat map, so one entry of +800% does
 * not flatten every other bar. Lists that failed to load (null) are passed over. Zero when there is nothing to measure.
 */
export function rankedLargest(feeds, limit = 10) {
  const shown = feeds.filter(Boolean);
  const sizes = shown.flatMap((feed) => feed.items.slice(0, limit).map((item) => Math.abs(itemEdge(item) ?? 0)));
  const largest = Math.max(0, ...sizes);
  return shown.some((feed) => feed.valueFormat === 'number') ? largest : Math.min(1, largest);
}

/**
 * The note every entry of a ranked list carries, when each carries the same one, word for word: the list then says
 * it once, in a line of its own, and not on every row. Null when an entry has no note or another one, so such a
 * list keeps each note on its row, and null for a list of one entry, where nothing is said twice. Hand it the
 * entries on show, not the whole feed.
 */
export function sharedNote(items) {
  if (!Array.isArray(items) || items.length < 2) return null;
  const note = items[0]?.note;
  if (!isStr(note)) return null;
  return items.every((item) => item?.note === note) ? note : null;
}

/**
 * How much of its bar a value fills when the largest value on show fills it: a share from 0 to 1.
 * A value that is not zero keeps at least 3%, so the smallest entry still shows which list it is in.
 */
export function barShare(value, largest) {
  if (!isNum(value) || value === 0 || !(largest > 0)) return 0;
  return Math.min(1, Math.max(0.03, Math.abs(value) / largest));
}

export function validateRanked(feed) {
  const errors = [];
  if (!isObj(feed)) return ['The feed is not a JSON object.'];
  if (feed.format !== RANKED_FORMAT) errors.push(`"format" must be "${RANKED_FORMAT}".`);
  checkPricedBy(feed, errors);
  if (feed.side !== 'buy' && feed.side !== 'sell') errors.push('"side" must be "buy" or "sell".');
  if (feed.asOf !== undefined && !isTime(feed.asOf)) errors.push('"asOf" must be a date and time, such as "2026-12-03T15:30:00Z".');
  for (const key of ['label', 'meaning']) {
    if (feed[key] !== undefined && !isStr(feed[key])) errors.push(`"${key}" must be text.`);
  }
  checkValueFields(feed, errors);
  if (!Array.isArray(feed.items)) return [...errors, '"items" must be a list.'];
  if (feed.items.length > LIMITS.items) errors.push(`"items" has more than ${LIMITS.items} entries.`);
  feed.items.slice(0, LIMITS.items).forEach((item, i) => {
    const at = `items[${i}]`;
    if (!isObj(item)) return errors.push(`${at} is not an object.`);
    if (!isStr(item.symbol)) errors.push(`${at}.symbol is missing.`);
    const hasPrices = item.market !== undefined || item.model !== undefined;
    if (hasPrices) {
      if (!isNum(item.market) || item.market <= 0) errors.push(`${at}.market must be a number above zero.`);
      if (!isNum(item.model) || item.model < 0) errors.push(`${at}.model must be a number, zero or above.`);
    }
    if (item.edge !== undefined && !isNum(item.edge)) errors.push(`${at}.edge must be a number.`);
    if (!hasPrices && item.edge === undefined) errors.push(`${at} needs either "market" and "model", or "edge".`);
    if (item.type !== undefined && !isStr(item.type)) errors.push(`${at}.type must be text.`);
    if (item.expiry !== undefined && !(isStr(item.expiry) && ISO_DATE.test(item.expiry))) errors.push(`${at}.expiry must look like "2026-12-18".`);
    if (item.strike !== undefined && !isNum(item.strike)) errors.push(`${at}.strike must be a number.`);
    if (item.asOf !== undefined && !isTime(item.asOf)) errors.push(`${at}.asOf must be a date and time.`);
    if (item.note !== undefined && !isStr(item.note)) errors.push(`${at}.note must be text.`);
    if (item.grid !== undefined) {
      const g = item.grid;
      const ok = isObj(g) && isStr(g.symbol) && (g.panel === undefined || isStr(g.panel))
        && (isNum(g.row) || isStr(g.row)) && isStr(g.column);
      if (!ok) errors.push(`${at}.grid must give "symbol", "row" and "column" (and optionally "panel").`);
    }
  });
  return errors;
}

function checkMatrix(matrix, name, rows, cols, errors) {
  if (!Array.isArray(matrix) || matrix.length !== rows) {
    errors.push(`${name} must have one list per row (${rows}).`);
    return;
  }
  matrix.forEach((line, r) => {
    if (!Array.isArray(line) || line.length !== cols) {
      errors.push(`${name}[${r}] must have one value per column (${cols}).`);
    } else if (!line.every((v) => v === null || isNum(v))) {
      errors.push(`${name}[${r}] may only hold numbers or null.`);
    }
  });
}

export function validateGrid(feed) {
  const errors = [];
  if (!isObj(feed)) return ['The feed is not a JSON object.'];
  if (feed.format !== GRID_FORMAT) errors.push(`"format" must be "${GRID_FORMAT}".`);
  checkPricedBy(feed, errors);
  if (!isStr(feed.symbol)) errors.push('"symbol" is missing.');
  if (feed.asOf !== undefined && !isTime(feed.asOf)) errors.push('"asOf" must be a date and time, such as "2026-12-03T15:30:00Z".');
  for (const key of ['rowLabel', 'columnLabel']) {
    if (feed[key] !== undefined && !isStr(feed[key])) errors.push(`"${key}" must be text.`);
  }
  if (feed.legend !== undefined && !(isObj(feed.legend) && isStr(feed.legend.positive) && isStr(feed.legend.negative))) {
    errors.push('"legend" must have "positive" and "negative" text.');
  }
  checkValueFields(feed, errors);
  if (feed.last !== undefined && !(isNum(feed.last) && feed.last > 0)) errors.push('"last" must be a number above zero.');
  if (feed.contractSize !== undefined && !(isNum(feed.contractSize) && feed.contractSize > 0)) errors.push('"contractSize" must be a number above zero, such as 100.');
  if (feed.notice !== undefined && !isStr(feed.notice)) errors.push('"notice" must be text: a sentence or two a reader should know before acting on this grid. Leave it out when there is nothing to say.');
  else if (isStr(feed.notice) && feed.notice.length > LIMITS.notice) errors.push(`"notice" is longer than ${LIMITS.notice} characters.`);
  const cols = feed.columns;
  if (!Array.isArray(cols) || cols.length === 0 || !cols.every(isStr)) return [...errors, '"columns" must be a non-empty list of text labels.'];
  if (cols.length > LIMITS.columns) errors.push(`"columns" has more than ${LIMITS.columns} entries.`);
  if (!Array.isArray(feed.panels) || feed.panels.length === 0) return [...errors, '"panels" must be a non-empty list.'];
  if (feed.panels.length > LIMITS.panels) errors.push(`"panels" has more than ${LIMITS.panels} entries.`);
  const keys = new Set();
  feed.panels.slice(0, LIMITS.panels).forEach((panel, p) => {
    const at = `panels[${p}]`;
    if (!isObj(panel)) return errors.push(`${at} is not an object.`);
    if (!isStr(panel.key)) errors.push(`${at}.key is missing.`);
    else if (keys.has(panel.key)) errors.push(`${at}.key "${panel.key}" is used twice.`);
    else keys.add(panel.key);
    if (!isStr(panel.label)) errors.push(`${at}.label is missing.`);
    const rows = panel.rows;
    if (!Array.isArray(rows) || rows.length === 0 || !rows.every((v) => isNum(v) || isStr(v))) {
      return errors.push(`${at}.rows must be a non-empty list of numbers or text labels.`);
    }
    if (rows.length > LIMITS.rows) return errors.push(`${at}.rows has more than ${LIMITS.rows} entries.`);
    checkMatrix(panel.values, `${at}.values`, rows.length, cols.length, errors);
    for (const extra of ['market', 'model']) {
      if (panel[extra] !== undefined) checkMatrix(panel[extra], `${at}.${extra}`, rows.length, cols.length, errors);
    }
    if (panel.asOf !== undefined) checkTimes(panel.asOf, `${at}.asOf`, rows.length, cols.length, errors);
  });
  return errors;
}

// A table of times, one a cell: the same shape as a panel's values, each entry a date and time or null.
function checkTimes(matrix, name, rows, cols, errors) {
  if (!Array.isArray(matrix) || matrix.length !== rows) {
    errors.push(`${name} must have one list per row (${rows}).`);
    return;
  }
  matrix.forEach((line, r) => {
    if (!Array.isArray(line) || line.length !== cols) {
      errors.push(`${name}[${r}] must have one time per column (${cols}).`);
    } else if (!line.every((v) => v === null || isTime(v))) {
      errors.push(`${name}[${r}] may only hold dates and times, such as "2026-12-03T15:30:00Z", or null.`);
    }
  });
}

/** Whether a grid says when its cells were calculated: any panel with an "asOf" table. */
export function gridHasTimes(feed) {
  return feed.panels.some((panel) => Array.isArray(panel.asOf));
}

/**
 * How old one cell of a grid is, in milliseconds: from the cell's own time (the panel's "asOf" table) to the
 * grid's "asOf", so it says how long before the grid was made the cell was calculated. A grid that gives no
 * time is measured to `now`. Null when the cell gives no time. A cell timed after that moment counts as zero.
 */
export function gridAge(feed, panel, r, c, now = Date.now()) {
  const at = Date.parse(panel.asOf?.[r]?.[c]);
  if (Number.isNaN(at)) return null;
  const until = Date.parse(feed?.asOf);
  return Math.max(0, (Number.isNaN(until) ? now : until) - at);
}

/** A cell older than this is marked as old on the heat map: one hour. */
export const GRID_OLD_MS = 3600000;

/** Whether an age (from `gridAge`) is past the hour that marks a cell as old. No age is not old. */
export function gridOld(age) {
  return isNum(age) && age > GRID_OLD_MS;
}

/** The next round number at or above a size: 0.43 becomes 0.5, 228 becomes 250, 368 becomes 400, 98 becomes 100. */
export function niceCeil(size) {
  if (!(size > 0)) return 1;
  const power = 10 ** Math.floor(Math.log10(size));
  // The division is redone on the steps themselves so that 0.5 stays 0.5 and not 0.5000000000000001.
  return [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].map((step) => Number((step * power).toPrecision(12))).find((step) => step >= size) ?? size;
}

/** What a grid can be coloured and ranked by: its own values, or the gap between its two prices in money. */
export const GRID_MEASURES = ['value', 'money'];

/** Whether every panel of a grid gives both prices, so that its gaps can also be read in money. */
export function gridHasPrices(feed) {
  return feed.panels.every((panel) => Array.isArray(panel.market) && Array.isArray(panel.model));
}

/**
 * The gap between a cell's two prices in money: the model's price less the market's, times the feed's
 * "contractSize" when it gives one (100 for a listed US equity option, so the gap is in dollars a contract).
 * Null when the cell has no value or lacks either price.
 */
export function gridMoney(feed, panel, r, c) {
  const market = panel.market?.[r]?.[c];
  const model = panel.model?.[r]?.[c];
  if (!isNum(panel.values[r]?.[c]) || !isNum(market) || !isNum(model)) return null;
  return Math.round((model - market) * (isNum(feed.contractSize) ? feed.contractSize : 1) * 100) / 100;
}

/** The number that colours one cell: the feed's own value, or the money gap when the measure is "money". */
export function gridMeasure(feed, panel, r, c, measure = 'value') {
  if (measure === 'money') return gridMoney(feed, panel, r, c);
  const value = panel.values[r]?.[c];
  return isNum(value) ? value : null;
}

/**
 * One colour scale for a whole grid: "full" is the size that gets the strongest colour, in every panel and in
 * both colours, so the same strength is the same size wherever it is. It is the grid's largest size rounded up
 * to a round number. A percent value stops at 100%: a gap of several hundred percent on a penny option would
 * otherwise wash out every other cell. "largest" is the largest size itself.
 */
export function gridScale(feed, measure = 'value') {
  let largest = 0;
  for (const panel of feed.panels) {
    panel.values.forEach((line, r) => line.forEach((_, c) => {
      const size = gridMeasure(feed, panel, r, c, measure);
      if (size !== null) largest = Math.max(largest, Math.abs(size));
    }));
  }
  const percent = measure === 'value' && feed.valueFormat !== 'number';
  const full = niceCeil(largest);
  return { full: percent ? Math.min(1, full) : full, largest };
}

/**
 * The largest gaps of each panel under a measure, largest first: { call: [{ r, c, size }, ...], put: [...] }.
 * `r` and `c` index the panel's rows and the feed's columns; `size` keeps its sign. Cells of the same size keep
 * the feed's order. Cells of size zero are left out.
 */
export function gridTop(feed, measure = 'value', count = 5) {
  const tops = {};
  for (const panel of feed.panels) {
    const cells = [];
    panel.values.forEach((line, r) => line.forEach((_, c) => {
      const size = gridMeasure(feed, panel, r, c, measure);
      if (size) cells.push({ r, c, size });
    }));
    tops[panel.key] = cells.sort((a, b) => Math.abs(b.size) - Math.abs(a.size)).slice(0, count);
  }
  return tops;
}

/**
 * Every cell of a grid that has a value, one a line, for a table: the panels asked for by key (all of them by
 * default), and in each the feed's columns in order with the panel's rows under each. A line is
 * { panel, label, row, column, value, market, model, money, asOf, age, r, c }: `panel` is the panel's key and
 * `label` its name, `market`, `model` and `money` are null where the feed does not give them, `asOf` is the
 * time the cell was calculated and `age` how old that makes it (see `gridAge`), both null where the feed gives
 * no time, and `r` and `c` index the panel's rows and the feed's columns.
 */
export function gridRows(feed, keys = null, now = Date.now()) {
  const lines = [];
  for (const panel of feed.panels) {
    if (keys && !keys.includes(panel.key)) continue;
    feed.columns.forEach((column, c) => panel.rows.forEach((row, r) => {
      const value = panel.values[r]?.[c];
      if (!isNum(value)) return;
      const market = panel.market?.[r]?.[c];
      const model = panel.model?.[r]?.[c];
      lines.push({
        panel: panel.key, label: panel.label, row, column, value,
        market: isNum(market) ? market : null, model: isNum(model) ? model : null,
        money: gridMoney(feed, panel, r, c),
        asOf: panel.asOf?.[r]?.[c] ?? null, age: gridAge(feed, panel, r, c, now), r, c,
      });
    }));
  }
  return lines;
}

/** The ways a grid's table can be ordered by a field: largest first whichever side it is on, highest first, lowest first. */
export const GRID_ORDERS = ['size', 'down', 'up'];

/**
 * The lines of `gridRows` in a new order, by one of their fields ("panel" orders by the panel's name). Numbers
 * go by `order`; text goes A to Z for "up" and Z to A otherwise, with the numbers in it read as numbers. Lines
 * without the field come last, and lines that tie keep the order they came in.
 */
export function sortGridRows(lines, field = 'value', order = 'size') {
  const read = (line) => line[field === 'panel' ? 'label' : field];
  const missing = (v) => v === null || v === undefined;
  return [...lines].sort((a, b) => {
    const x = read(a);
    const y = read(b);
    if (missing(x) || missing(y)) return Number(missing(x)) - Number(missing(y));
    if (isNum(x) && isNum(y)) return order === 'size' ? Math.abs(y) - Math.abs(x) : order === 'up' ? x - y : y - x;
    const text = String(x).localeCompare(String(y), 'en', { numeric: true });
    return order === 'up' ? text : -text;
  });
}

/**
 * The lines of `gridRows` as a sheet to save: a line of headings, then one line of plain values a cell, in the
 * order given. A percent value is written as a percentage (0.125 is 12.5), so the column reads the same as on
 * screen. The prices and the money gap are there only for a feed that gives both prices, and the time each
 * cell was calculated only for a feed that gives times.
 */
export function gridSheet(feed, lines) {
  const prices = gridHasPrices(feed);
  const times = gridHasTimes(feed);
  const many = feed.panels.length > 1;
  const percent = feed.valueFormat !== 'number';
  const name = feed.valueName || 'gap';
  const unit = percent ? '%' : feed.valueUnit || '';
  const head = [
    'Symbol', many ? 'Panel' : null, feed.columnLabel || 'Column', feed.rowLabel || 'Row',
    prices ? 'Market' : null, prices ? 'Model' : null,
    `${name.charAt(0).toUpperCase()}${name.slice(1)}${unit ? ` (${unit})` : ''}`,
    prices ? `Model less market ($${isNum(feed.contractSize) ? ' a contract' : ''})` : null,
    times ? 'Calculated at' : null,
  ];
  const body = lines.map((line) => [
    feed.symbol, many ? line.label : null, line.column, line.row,
    prices ? line.market : null, prices ? line.model : null,
    percent ? Number((line.value * 100).toFixed(4)) : line.value,
    prices ? line.money : null,
    times ? line.asOf : null,
  ]);
  const kept = head.map((heading) => heading !== null);
  return [head, ...body].map((line) => line.filter((_, i) => kept[i]));
}

/**
 * Where a level (the last price) sits among a list of numbers in the order they are drawn (strikes, highest
 * first or lowest first), counted in rows from the top edge of the first row, so the middle of row 0 is 0.5.
 * Null when the level is outside the list.
 */
export function gridPlace(rows, level) {
  if (!isNum(level)) return null;
  for (let i = 0; i < rows.length - 1; i += 1) {
    const a = rows[i];
    const b = rows[i + 1];
    if ((a <= level && level <= b) || (a >= level && level >= b)) return i + 0.5 + (a === b ? 0 : (level - a) / (b - a));
  }
  return null;
}

/**
 * How the headings over a grid's columns are written in the room one column has, in pixels. Each heading is
 * written in full ("Dec 4") where the longest of them fits. Where it does not and the columns are dates, a
 * heading is two lines: the day, and over it the month, written on the first column and where the month
 * changes, so no heading is wider than its column and none runs into the next. Other headings that do not
 * fit are thinned: only every second or third is written out. Each heading is { over, text }, where "over"
 * is the line above and is empty where there is none. "charWidth" is the width of one character of the heading.
 */
export function gridHeads(columns, room, charWidth = 6.6) {
  const full = columns.map((column) => shortDate(column));
  const widest = Math.max(0, ...full.map((text) => text.length * charWidth + 4));
  if (!(room < widest)) return full.map((text) => ({ over: '', text }));
  if (columns.every((column) => typeof column === 'string' && ISO_DATE.test(column))) {
    return columns.map((column, i) => ({
      over: i === 0 || columns[i - 1].slice(0, 7) !== column.slice(0, 7) ? MONTHS[Number(column.slice(5, 7)) - 1] : '',
      text: String(Number(column.slice(8))),
    }));
  }
  const every = Math.ceil(widest / Math.max(room, 1));
  return full.map((text, i) => ({ over: '', text: i % every === 0 ? text : '' }));
}

/**
 * A profile is one value at each level of a price axis (the gamma dealers would hold if the price were there, say), with a few
 * marked levels on that axis: the last price, and whatever else the provider names (a zero-gamma level).
 * A provider can add three things a reader acts on: how the values were worked out ("method"), the coming
 * session's expected move ("expectedMove"), and the value at the last price split by expiry ("byExpiry").
 * A provider with a forecast of its own gives that as "forecastMove": the same measure, from its model, so
 * "expectedMove" can carry what the options market prices in and the chart can show the two side by side.
 */
export function validateProfile(feed) {
  const errors = [];
  if (!isObj(feed)) return ['The feed is not a JSON object.'];
  if (feed.format !== PROFILE_FORMAT) errors.push(`"format" must be "${PROFILE_FORMAT}".`);
  checkPricedBy(feed, errors);
  if (!isStr(feed.symbol)) errors.push('"symbol" is missing.');
  if (feed.asOf !== undefined && !isTime(feed.asOf)) errors.push('"asOf" must be a date and time, such as "2026-12-03T15:30:00Z".');
  if (feed.levelLabel !== undefined && !isStr(feed.levelLabel)) errors.push('"levelLabel" must be text.');
  if (feed.legend !== undefined && !(isObj(feed.legend) && isStr(feed.legend.positive) && isStr(feed.legend.negative))) {
    errors.push('"legend" must have "positive" and "negative" text.');
  }
  checkValueFields(feed, errors);
  if (feed.method !== undefined && !isStr(feed.method)) errors.push('"method" must be text.');
  if (feed.expectedMove !== undefined && !(isNum(feed.expectedMove) && feed.expectedMove > 0)) {
    errors.push('"expectedMove" must be a number above zero: the size of the move, without a sign.');
  }
  if (feed.forecastMove !== undefined && !(isNum(feed.forecastMove) && feed.forecastMove > 0)) {
    errors.push('"forecastMove" must be a number above zero: the size of the move, without a sign.');
  }
  if (feed.byExpiry !== undefined) {
    const list = feed.byExpiry;
    if (!Array.isArray(list) || list.length === 0) errors.push('"byExpiry" must be a non-empty list.');
    else {
      if (list.length > LIMITS.expiries) errors.push(`"byExpiry" has more than ${LIMITS.expiries} entries.`);
      let dateBefore = '';
      list.slice(0, LIMITS.expiries).some((expiry, i) => {
        const at = `byExpiry[${i}]`;
        if (!isObj(expiry) || !(isStr(expiry.date) && ISO_DATE.test(expiry.date)) || !isNum(expiry.value)) {
          return errors.push(`${at} must give a "date" such as "2026-12-18" and a "value" that is a number.`);
        }
        if (expiry.date <= dateBefore) return errors.push(`${at}.date must be later than the one before it.`);
        dateBefore = expiry.date;
        return false;
      });
    }
  }
  if (feed.markers !== undefined) {
    if (!Array.isArray(feed.markers)) errors.push('"markers" must be a list.');
    else {
      if (feed.markers.length > LIMITS.markers) errors.push(`"markers" has more than ${LIMITS.markers} entries.`);
      feed.markers.slice(0, LIMITS.markers).forEach((marker, i) => {
        const at = `markers[${i}]`;
        if (!isObj(marker)) return errors.push(`${at} is not an object.`);
        if (!isNum(marker.level)) errors.push(`${at}.level must be a number.`);
        if (!isStr(marker.label)) errors.push(`${at}.label is missing.`);
        if (marker.kind !== undefined && marker.kind !== 'last') errors.push(`${at}.kind can only be "last".`);
      });
      if (feed.markers.filter((marker) => marker?.kind === 'last').length > 1) errors.push('Only one marker can have the kind "last".');
    }
  }
  const points = feed.points;
  if (!Array.isArray(points) || points.length < 2) return [...errors, '"points" must be a list of at least two entries.'];
  if (points.length > LIMITS.points) errors.push(`"points" has more than ${LIMITS.points} entries.`);
  let before = -Infinity;
  points.slice(0, LIMITS.points).some((point, i) => {
    const at = `points[${i}]`;
    if (!isObj(point) || !isNum(point.level) || !isNum(point.value)) return errors.push(`${at} must give a "level" and a "value", both numbers.`);
    if (point.level <= before) return errors.push(`${at}.level must be higher than the one before it.`);
    before = point.level;
    return false;
  });
  return errors;
}

// One expiry of a zones feed: a date, and the price at each chance of ending above it.
function checkExpiries(list, name, errors) {
  if (!Array.isArray(list) || list.length === 0) return errors.push(`${name} must be a non-empty list.`);
  if (list.length > LIMITS.expiries) errors.push(`${name} has more than ${LIMITS.expiries} entries.`);
  let dateBefore = '';
  list.slice(0, LIMITS.expiries).some((expiry, i) => {
    const at = `${name}[${i}]`;
    if (!isObj(expiry)) return errors.push(`${at} is not an object.`);
    if (!(isStr(expiry.date) && ISO_DATE.test(expiry.date))) return errors.push(`${at}.date must look like "2026-12-18".`);
    if (expiry.date <= dateBefore) return errors.push(`${at}.date must be later than the one before it.`);
    dateBefore = expiry.date;
    const levels = expiry.levels;
    if (!Array.isArray(levels) || levels.length === 0) return errors.push(`${at}.levels must be a non-empty list.`);
    if (levels.length > LIMITS.levels) return errors.push(`${at}.levels has more than ${LIMITS.levels} entries.`);
    // One set of chances for the whole list, so each chance can be followed from one expiry to the next.
    const first = list[0]?.levels;
    if (i > 0 && Array.isArray(first) && (levels.length !== first.length || levels.some((level, j) => level?.above !== first[j]?.above))) {
      return errors.push(`${at}.levels must give the same chances ("above") as the first expiry.`);
    }
    let aboveBefore = 0;
    let priceBefore = Infinity;
    return levels.some((level, j) => {
      const here = `${at}.levels[${j}]`;
      if (!isObj(level) || !isNum(level.above) || !isNum(level.price)) return errors.push(`${here} must give "above" and "price", both numbers.`);
      if (level.above <= 0 || level.above >= 1) return errors.push(`${here}.above must be a chance between 0 and 1, such as 0.3.`);
      if (level.price <= 0) return errors.push(`${here}.price must be above zero.`);
      if (level.above <= aboveBefore) return errors.push(`${here}.above must be higher than the one before it.`);
      if (level.price >= priceBefore) return errors.push(`${here}.price must be lower than the one before it: a higher chance of ending above goes with a lower price.`);
      aboveBefore = level.above;
      priceBefore = level.price;
      return false;
    });
  });
}

/**
 * Zones are where the price is likely to be on each coming expiry: for each date, the price that the market gives a
 * 15%, 30%, 50%... chance of ending above. A provider can add its own model's prices for the same chances, and the
 * daily prices that led up to today.
 */
export function validateZones(feed) {
  const errors = [];
  if (!isObj(feed)) return ['The feed is not a JSON object.'];
  if (feed.format !== ZONES_FORMAT) errors.push(`"format" must be "${ZONES_FORMAT}".`);
  checkPricedBy(feed, errors);
  if (!isStr(feed.symbol)) errors.push('"symbol" is missing.');
  if (feed.asOf !== undefined && !isTime(feed.asOf)) errors.push('"asOf" must be a date and time, such as "2026-12-03T15:30:00Z".');
  if (feed.refreshSeconds !== undefined && !(isNum(feed.refreshSeconds) && feed.refreshSeconds >= MIN_REFRESH_SECONDS)) {
    errors.push(`"refreshSeconds" must be a number, ${MIN_REFRESH_SECONDS} or more.`);
  }
  if (feed.last !== undefined && !(isNum(feed.last) && feed.last > 0)) errors.push('"last" must be a number above zero.');
  if (feed.history !== undefined) {
    if (!Array.isArray(feed.history)) errors.push('"history" must be a list.');
    else {
      if (feed.history.length > LIMITS.bars) errors.push(`"history" has more than ${LIMITS.bars} entries.`);
      let before = '';
      feed.history.slice(0, LIMITS.bars).some((bar, i) => {
        const at = `history[${i}]`;
        if (!isObj(bar)) return errors.push(`${at} is not an object.`);
        if (!(isStr(bar.date) && ISO_DATE.test(bar.date))) return errors.push(`${at}.date must look like "2026-12-01".`);
        if (bar.date <= before) return errors.push(`${at}.date must be later than the one before it.`);
        before = bar.date;
        if (!['open', 'high', 'low', 'close'].every((key) => isNum(bar[key]) && bar[key] > 0)) return errors.push(`${at} must give "open", "high", "low" and "close", all numbers above zero.`);
        if (bar.high < Math.max(bar.open, bar.close, bar.low) || bar.low > Math.min(bar.open, bar.close)) return errors.push(`${at}: "high" must be the highest of the four prices and "low" the lowest.`);
        return false;
      });
    }
  }
  checkExpiries(feed.expiries, '"expiries"', errors);
  if (feed.model !== undefined) {
    if (!isObj(feed.model)) errors.push('"model" must be an object.');
    else {
      if (feed.model.name !== undefined && !isStr(feed.model.name)) errors.push('"model".name must be text.');
      checkExpiries(feed.model.expiries, '"model".expiries', errors);
    }
  }
  return errors;
}

/** The last price a zones feed starts from: its own "last", or the close of its newest daily bar. */
export function zonesLast(feed) {
  if (isNum(feed.last)) return feed.last;
  const bars = Array.isArray(feed.history) ? feed.history : [];
  return bars.length ? bars[bars.length - 1].close : null;
}

/** Of an expiry's levels, the one nearest even odds. */
export function evenLevel(levels) {
  return levels.reduce((best, level) => (Math.abs(level.above - 0.5) < Math.abs(best.above - 0.5) ? level : best), levels[0]);
}

/**
 * How far the model's price sits from the market's at the same date and chance, as a fraction of the market's.
 * Null when either side does not publish that date and chance.
 */
export function zonesGap(feed, date, above) {
  const find = (list) => list?.find((expiry) => expiry.date === date)?.levels.find((level) => level.above === above);
  const market = find(feed.expiries);
  const model = find(feed.model?.expiries);
  return market && model ? (model.price - market.price) / market.price : null;
}

/**
 * The largest gap between the model and the market in a zones feed: of every date and chance both give, the one
 * where the model's price sits furthest from the market's as a fraction of the market's. It carries both prices,
 * the gap in the units of the price (`diff`, model less market) and as that fraction (`share`).
 * Null when the feed has no model, or the two share no date and chance. The first found wins a tie.
 */
export function zonesLargestGap(feed) {
  let best = null;
  for (const theirs of feed.model?.expiries || []) {
    const ours = feed.expiries.find((expiry) => expiry.date === theirs.date);
    if (!ours) continue;
    for (const level of theirs.levels) {
      const market = ours.levels.find((entry) => entry.above === level.above);
      if (!market) continue;
      const share = (level.price - market.price) / market.price;
      if (!best || Math.abs(share) > Math.abs(best.share)) {
        best = { date: theirs.date, above: level.above, market: market.price, model: level.price, diff: level.price - market.price, share };
      }
    }
  }
  return best;
}

/**
 * The chance of ending above a price on one expiry, read off the straight line between the two levels around it.
 * `edge` says when the price is past the outer levels, where the levels only bound the chance: "more" below the
 * lowest level (the chance is more than that level's) and "less" above the highest (less than that level's).
 * Null when the expiry gives fewer than two levels.
 */
export function zonesChanceAbove(levels, price) {
  if (!Array.isArray(levels) || levels.length < 2) return null;
  const top = levels[0];
  const bottom = levels[levels.length - 1];
  if (price > top.price) return { chance: top.above, edge: 'less' };
  if (price < bottom.price) return { chance: bottom.above, edge: 'more' };
  for (let i = 1; i < levels.length; i += 1) {
    const a = levels[i - 1];
    const b = levels[i];
    if (price >= b.price) return { chance: a.above + ((b.above - a.above) * (a.price - price)) / (a.price - b.price), edge: null };
  }
  return null;
}

/** How much daily history a zones chart can be asked for, in trading days: about one, three and six months. */
export const ZONES_RANGES = [{ key: '1m', label: '1 mo', bars: 21 }, { key: '3m', label: '3 mo', bars: 63 }, { key: '6m', label: '6 mo', bars: 126 }];

/**
 * The ranges worth offering for a feed with this many daily bars: each shows more than the one before it, so a
 * feed with 60 bars is offered one month and three (which shows all 60), and one with 21 or fewer is offered none.
 */
export function zonesRanges(count) {
  const out = [];
  for (const range of ZONES_RANGES) {
    const before = out.length ? out[out.length - 1].bars : 0;
    if (count > before) out.push(range);
  }
  return out.length > 1 ? out : [];
}

/**
 * Trades are a provider's record for one symbol: every trade its signal would have made, when it went in and
 * came out, and what it returned. A trade's return is its profit divided by what it cost to enter, so trades
 * of different sizes can be added up. That sum is the "normalized profit" the old THF view drew.
 */
export function validateTrades(feed) {
  const errors = [];
  if (!isObj(feed)) return ['The feed is not a JSON object.'];
  if (feed.format !== TRADES_FORMAT) errors.push(`"format" must be "${TRADES_FORMAT}".`);
  checkPricedBy(feed, errors);
  if (!isStr(feed.symbol)) errors.push('"symbol" is missing.');
  if (feed.asOf !== undefined && !isTime(feed.asOf)) errors.push('"asOf" must be a date and time, such as "2026-12-03T15:30:00Z".');
  if (feed.refreshSeconds !== undefined && !(isNum(feed.refreshSeconds) && feed.refreshSeconds >= MIN_REFRESH_SECONDS)) {
    errors.push(`"refreshSeconds" must be a number, ${MIN_REFRESH_SECONDS} or more.`);
  }
  if (feed.method !== undefined && !isStr(feed.method)) errors.push('"method" must be text.');
  if (!Array.isArray(feed.trades) || feed.trades.length === 0) return [...errors, '"trades" must be a non-empty list.'];
  if (feed.trades.length > LIMITS.trades) errors.push(`"trades" has more than ${LIMITS.trades} entries.`);
  let before = '';
  feed.trades.slice(0, LIMITS.trades).some((trade, i) => {
    const at = `trades[${i}]`;
    if (!isObj(trade)) return errors.push(`${at} is not an object.`);
    if (trade.side !== 'buy' && trade.side !== 'sell') return errors.push(`${at}.side must be "buy" or "sell".`);
    for (const key of ['entered', 'exited']) {
      if (!(isStr(trade[key]) && ISO_DATE.test(trade[key]))) return errors.push(`${at}.${key} must look like "2026-11-20".`);
    }
    if (trade.exited < trade.entered) return errors.push(`${at}.exited must not be before "entered".`);
    if (trade.exited < before) return errors.push(`${at}.exited must not be earlier than the trade before it: list trades in the order they closed.`);
    before = trade.exited;
    const hasPrices = trade.entry !== undefined || trade.exit !== undefined;
    if (hasPrices) {
      if (!isNum(trade.entry) || trade.entry <= 0) return errors.push(`${at}.entry must be a number above zero.`);
      if (!isNum(trade.exit) || trade.exit < 0) return errors.push(`${at}.exit must be a number, zero or above.`);
    }
    if (trade.return !== undefined && !isNum(trade.return)) return errors.push(`${at}.return must be a number.`);
    if (!hasPrices && trade.return === undefined) return errors.push(`${at} needs either "entry" and "exit", or "return".`);
    for (const key of ['modelEntry', 'modelExit', 'underlyingEntry', 'underlyingExit']) {
      if (trade[key] !== undefined && !(isNum(trade[key]) && trade[key] >= 0)) return errors.push(`${at}.${key} must be a number, zero or above.`);
    }
    for (const key of ['contract', 'type', 'note']) {
      if (trade[key] !== undefined && !isStr(trade[key])) return errors.push(`${at}.${key} must be text.`);
    }
    return false;
  });
  return errors;
}

/**
 * What a trade returned, as a fraction of what it cost to enter: its own "return" if given, otherwise worked out
 * from its entry and exit prices. A bought contract gains when the price rises; a sold one gains when it falls.
 */
export function tradeReturn(trade) {
  if (isNum(trade.return)) return trade.return;
  if (!isNum(trade.entry) || !isNum(trade.exit) || trade.entry <= 0) return null;
  const move = (trade.exit - trade.entry) / trade.entry;
  return trade.side === 'sell' ? -move : move;
}

/** The running total of returns after each trade, in the order the feed lists them. */
export function tradesRunning(trades) {
  let total = 0;
  return trades.map((trade) => (total += tradeReturn(trade) ?? 0));
}

/** Returns added up by the month each trade closed in: [{ month: "2026-11", total, count }], oldest first. */
export function tradesByMonth(trades) {
  const months = new Map();
  for (const trade of trades) {
    const month = trade.exited.slice(0, 7);
    const sum = months.get(month) || { month, total: 0, count: 0 };
    sum.total += tradeReturn(trade) ?? 0;
    sum.count += 1;
    months.set(month, sum);
  }
  return [...months.values()].sort((a, b) => (a.month < b.month ? -1 : 1));
}

/**
 * The record in a few numbers: how many trades, how many gained, the total and the average return, and the
 * same split by each trade's "type" (calls and puts, say) and by side.
 */
export function tradesSummary(trades) {
  const blank = () => ({ count: 0, won: 0, total: 0, buy: 0, sell: 0 });
  const all = blank();
  const types = new Map();
  for (const trade of trades) {
    const gain = tradeReturn(trade) ?? 0;
    const type = trade.type || '';
    if (!types.has(type)) types.set(type, { type, ...blank() });
    for (const sum of [all, types.get(type)]) {
      sum.count += 1;
      sum.won += gain > 0 ? 1 : 0;
      sum.total += gain;
      sum[trade.side] += gain;
    }
  }
  return { ...all, average: all.count ? all.total / all.count : 0, types: [...types.values()] };
}

/**
 * What a record's trades say in their notes: how many trades carry one, and the note every trade carries when each
 * carries the same one, word for word (`sharedNote`). The list of trades says that one once, over its rows, and
 * writes any other note under its own trade. A record where no trade has a note gives { count: 0, shared: null }.
 */
export function tradeNotes(trades) {
  return { count: trades.filter((trade) => isStr(trade?.note)).length, shared: sharedNote(trades) };
}

/**
 * Health is how well a provider's model is holding up on one symbol: a few measures over time (its pricing
 * error, say), each with the range the provider calls healthy.
 */
// A health feed's "facts": single readings as of the feed's own moment, which are not measures over time.
// How one night's fit went, say. They have a title, and each a label and a number, as a measure's reading has.
function checkFacts(facts, errors) {
  if (facts === undefined) return;
  if (!isObj(facts)) return errors.push('"facts" must be an object with a "title" and a list of "items". Leave it out when there are none.');
  if (!isStr(facts.title)) errors.push('facts.title is missing: what to call these readings on the page.');
  else if (facts.title.length > LIMITS.factsTitle) errors.push(`facts.title is longer than ${LIMITS.factsTitle} characters.`);
  if (facts.meaning !== undefined && !isStr(facts.meaning)) errors.push('facts.meaning must be text.');
  if (!Array.isArray(facts.items) || facts.items.length === 0) return errors.push('facts.items must be a non-empty list.');
  if (facts.items.length > LIMITS.facts) errors.push(`facts.items has more than ${LIMITS.facts} entries.`);
  facts.items.slice(0, LIMITS.facts).forEach((fact, i) => {
    const at = `facts.items[${i}]`;
    if (!isObj(fact)) return errors.push(`${at} is not an object.`);
    if (!isStr(fact.label)) errors.push(`${at}.label is missing.`);
    if (!isNum(fact.value)) errors.push(`${at}.value must be a number.`);
    if (fact.meaning !== undefined && !isStr(fact.meaning)) errors.push(`${at}.meaning must be text.`);
    if (fact.valueFormat !== undefined && !VALUE_FORMATS.includes(fact.valueFormat)) errors.push(`${at}.valueFormat must be "percent" or "number".`);
    if (fact.valueUnit !== undefined && !isStr(fact.valueUnit)) errors.push(`${at}.valueUnit must be text.`);
  });
}

export function validateHealth(feed) {
  const errors = [];
  if (!isObj(feed)) return ['The feed is not a JSON object.'];
  if (feed.format !== HEALTH_FORMAT) errors.push(`"format" must be "${HEALTH_FORMAT}".`);
  checkPricedBy(feed, errors);
  if (!isStr(feed.symbol)) errors.push('"symbol" is missing.');
  if (feed.asOf !== undefined && !isTime(feed.asOf)) errors.push('"asOf" must be a date and time, such as "2026-12-03T15:30:00Z".');
  if (feed.refreshSeconds !== undefined && !(isNum(feed.refreshSeconds) && feed.refreshSeconds >= MIN_REFRESH_SECONDS)) {
    errors.push(`"refreshSeconds" must be a number, ${MIN_REFRESH_SECONDS} or more.`);
  }
  if (feed.notice !== undefined && !isStr(feed.notice)) errors.push('"notice" must be text: a sentence or two a reader should know before trusting these measures. Leave it out when there is nothing to say.');
  else if (isStr(feed.notice) && feed.notice.length > LIMITS.notice) errors.push(`"notice" is longer than ${LIMITS.notice} characters.`);
  checkFacts(feed.facts, errors);
  if (!Array.isArray(feed.measures) || feed.measures.length === 0) return [...errors, '"measures" must be a non-empty list.'];
  if (feed.measures.length > LIMITS.measures) errors.push(`"measures" has more than ${LIMITS.measures} entries.`);
  const keys = new Set();
  feed.measures.slice(0, LIMITS.measures).forEach((measure, m) => {
    const at = `measures[${m}]`;
    if (!isObj(measure)) return errors.push(`${at} is not an object.`);
    if (!isStr(measure.key)) errors.push(`${at}.key is missing.`);
    else if (keys.has(measure.key)) errors.push(`${at}.key "${measure.key}" is used twice.`);
    else keys.add(measure.key);
    if (!isStr(measure.label)) errors.push(`${at}.label is missing.`);
    if (measure.meaning !== undefined && !isStr(measure.meaning)) errors.push(`${at}.meaning must be text.`);
    if (measure.valueFormat !== undefined && !MEASURE_FORMATS.includes(measure.valueFormat)) errors.push(`${at}.valueFormat must be "percent", "number" or "check".`);
    const check = isCheck(measure);
    if (check && measure.valueUnit !== undefined) errors.push(`${at}: a check gives no "valueUnit". It is drawn as words.`);
    else if (measure.valueUnit !== undefined && !isStr(measure.valueUnit)) errors.push(`${at}.valueUnit must be text.`);
    if (check && (measure.healthyBelow !== undefined || measure.healthyAbove !== undefined)) {
      errors.push(`${at}: a check gives no "healthyBelow" and no "healthyAbove". Each of its values already says in range or out of range.`);
    }
    for (const key of check ? [] : ['healthyBelow', 'healthyAbove']) {
      if (measure[key] !== undefined && !isNum(measure[key])) errors.push(`${at}.${key} must be a number.`);
    }
    if (!check && isNum(measure.healthyBelow) && isNum(measure.healthyAbove) && measure.healthyAbove >= measure.healthyBelow) {
      errors.push(`${at}: "healthyAbove" must be lower than "healthyBelow", so that there is a healthy range between them.`);
    }
    const points = measure.points;
    if (!Array.isArray(points) || points.length === 0) return errors.push(`${at}.points must be a non-empty list.`);
    if (points.length > LIMITS.points) return errors.push(`${at}.points has more than ${LIMITS.points} entries.`);
    let before = '';
    points.some((point, i) => {
      const here = `${at}.points[${i}]`;
      if (!isObj(point) || !(isStr(point.date) && ISO_DATE.test(point.date)) || !isNum(point.value)) {
        return errors.push(`${here} must give a "date" such as "2026-12-01" and a "value" that is a number.`);
      }
      if (point.date <= before) return errors.push(`${here}.date must be later than the one before it.`);
      if (check && point.value !== 0 && point.value !== 1) {
        return errors.push(`${here}.value must be 1 (in range) or 0 (out of range), since the measure's "valueFormat" is "check".`);
      }
      before = point.date;
      return false;
    });
  });
  return errors;
}

/** Whether a value is inside a measure's healthy range. Null when the measure gives no range. A check's value says so itself. */
export function measureHealthy(measure, value) {
  if (isCheck(measure)) return isNum(value) ? value === 1 : null;
  const below = isNum(measure.healthyBelow);
  const above = isNum(measure.healthyAbove);
  if (!isNum(value) || (!below && !above)) return null;
  return (!below || value < measure.healthyBelow) && (!above || value > measure.healthyAbove);
}

/** A measure's newest point. */
export function measureLatest(measure) {
  return measure.points[measure.points.length - 1];
}

/** Of a health feed's measures that give a healthy range, how many are inside it now: { judged, healthy }. */
export function healthNow(feed) {
  const states = feed.measures.map((measure) => measureHealthy(measure, measureLatest(measure).value)).filter((state) => state !== null);
  return { judged: states.length, healthy: states.filter(Boolean).length };
}

/** A measure's value as text. "percent" takes a fraction: 0.124 becomes "12.4%". No sign is added. */
export function formatMeasure(value, format = 'number', unit = '') {
  if (!isNum(value)) return '–';
  if (format === 'percent') return `${(value * 100).toFixed(1)}%`;
  const size = Math.abs(value);
  const text = value.toLocaleString('en-US', { maximumFractionDigits: size < 1 ? 3 : size < 100 ? 2 : 0 });
  return `${text}${unit ? ` ${unit}` : ''}`;
}

/**
 * Notes are what a provider has written about one symbol: dated remarks from its desk, newest first. They are
 * read only here. A note can lean to a side, carry a short label, and name the other symbols and the contracts it mentions.
 * A symbol nothing has been written on sends an empty list.
 */
export function validateNotes(feed) {
  const errors = [];
  if (!isObj(feed)) return ['The feed is not a JSON object.'];
  if (feed.format !== NOTES_FORMAT) errors.push(`"format" must be "${NOTES_FORMAT}".`);
  checkPricedBy(feed, errors);
  if (!isStr(feed.symbol)) errors.push('"symbol" is missing.');
  if (feed.asOf !== undefined && !isTime(feed.asOf)) errors.push('"asOf" must be a date and time, such as "2026-12-03T15:30:00Z".');
  if (feed.refreshSeconds !== undefined && !(isNum(feed.refreshSeconds) && feed.refreshSeconds >= MIN_REFRESH_SECONDS)) {
    errors.push(`"refreshSeconds" must be a number, ${MIN_REFRESH_SECONDS} or more.`);
  }
  if (!Array.isArray(feed.notes)) return [...errors, '"notes" must be a list. Send an empty one for a symbol nothing has been written on.'];
  if (feed.notes.length > LIMITS.notes) errors.push(`"notes" has more than ${LIMITS.notes} entries.`);
  const ids = new Set();
  let before = Infinity;
  feed.notes.slice(0, LIMITS.notes).some((note, i) => {
    const at = `notes[${i}]`;
    if (!isObj(note)) return errors.push(`${at} is not an object.`);
    if (!isTime(note.at)) return errors.push(`${at}.at must be a date, or a date and time, such as "2026-12-02" or "2026-12-02T20:45:00Z".`);
    if (Date.parse(note.at) > before) return errors.push(`${at}.at must not be later than the note before it: list notes newest first.`);
    before = Date.parse(note.at);
    if (!isStr(note.text)) return errors.push(`${at}.text is missing.`);
    if (note.text.length > LIMITS.noteText) return errors.push(`${at}.text is longer than ${LIMITS.noteText} characters.`);
    for (const key of ['author', 'title', 'label']) {
      if (note[key] !== undefined && !isStr(note[key])) return errors.push(`${at}.${key} must be text.`);
    }
    if (isStr(note.label) && note.label.length > LIMITS.noteLabel) return errors.push(`${at}.label is longer than ${LIMITS.noteLabel} characters: it is a word or two, such as "Risk on".`);
    if (note.id !== undefined) {
      if (!isStr(note.id)) return errors.push(`${at}.id must be text.`);
      if (ids.has(note.id)) return errors.push(`${at}.id "${note.id}" is used twice.`);
      ids.add(note.id);
    }
    if (note.side !== undefined && note.side !== 'buy' && note.side !== 'sell') return errors.push(`${at}.side must be "buy" or "sell". Leave it out for a note that leans neither way.`);
    for (const key of ['symbols', 'contracts']) {
      if (note[key] === undefined) continue;
      if (!Array.isArray(note[key]) || !note[key].every(isStr)) return errors.push(`${at}.${key} must be a list of text.`);
      if (note[key].length > LIMITS.mentions) return errors.push(`${at}.${key} has more than ${LIMITS.mentions} entries.`);
    }
    return false;
  });
  return errors;
}

/** When a note was written, as a time. A plain date counts from the start of that day, UTC. */
export function noteTime(note) {
  return Date.parse(note.at);
}

/** How many notes were written after a time. Notes are newest first, so these are the first ones in the list. */
export function notesSince(notes, time) {
  return isNum(time) ? notes.filter((note) => noteTime(note) > time).length : 0;
}

/**
 * How long ago a time was, in days counted on the calendar (UTC): "today", "yesterday", "3 days ago",
 * "5 weeks ago", "4 months ago". Empty for a time that is not in the past of `now` or not a time at all.
 */
export function agoText(then, now) {
  if (!isNum(then) || !isNum(now)) return '';
  const days = Math.floor(now / 86400000) - Math.floor(then / 86400000);
  if (days < 0) return '';
  if (days === 0) return 'today';
  if (days === 1) return 'yesterday';
  if (days < 14) return `${days} days ago`;
  if (days < 61) return `${Math.floor(days / 7)} weeks ago`;
  if (days < 730) return `${Math.floor(days / 30.44)} months ago`;
  return `${Math.floor(days / 365.25)} years ago`;
}

/**
 * A symbol's notes in a few numbers: how many, how many in the 30 days up to `now` (days counted on the
 * calendar in UTC, as agoText counts them), how many of those lean
 * each way, and which way the newest note that leans at all leans (null when none does).
 */
export function notesSummary(notes, now) {
  const today = Math.floor(now / 86400000);
  const recent = notes.filter((note) => { const days = today - Math.floor(noteTime(note) / 86400000); return days >= 0 && days <= 30; });
  const leaning = notes.find((note) => note.side);
  return {
    count: notes.length,
    recent: recent.length,
    buy: recent.filter((note) => note.side === 'buy').length,
    sell: recent.filter((note) => note.side === 'sell').length,
    lean: leaning ? leaning.side : null,
  };
}

/** Trading days in a year, for turning a one-day move into a yearly rate. */
export const TRADING_DAYS = 252;

/**
 * Moves are a provider's one-day expected move for one symbol: one standard deviation of the coming session's
 * close-to-close move, in the symbol's own price units, with the daily closes behind it and the expected move
 * it gave for each of those days. The page sets what was expected against what happened.
 */
export function validateMoves(feed) {
  const errors = [];
  if (!isObj(feed)) return ['The feed is not a JSON object.'];
  if (feed.format !== MOVES_FORMAT) errors.push(`"format" must be "${MOVES_FORMAT}".`);
  checkPricedBy(feed, errors);
  if (!isStr(feed.symbol)) errors.push('"symbol" is missing.');
  if (feed.asOf !== undefined && !isTime(feed.asOf)) errors.push('"asOf" must be a date and time, such as "2026-12-03T15:30:00Z".');
  if (feed.refreshSeconds !== undefined && !(isNum(feed.refreshSeconds) && feed.refreshSeconds >= MIN_REFRESH_SECONDS)) {
    errors.push(`"refreshSeconds" must be a number, ${MIN_REFRESH_SECONDS} or more.`);
  }
  if (feed.meaning !== undefined && !isStr(feed.meaning)) errors.push('"meaning" must be text.');
  if (feed.last !== undefined && !(isNum(feed.last) && feed.last > 0)) errors.push('"last" must be a number above zero.');
  const days = feed.days;
  if (!Array.isArray(days) || days.length === 0) return [...errors, '"days" must be a non-empty list.'];
  if (days.length > LIMITS.bars) errors.push(`"days" has more than ${LIMITS.bars} entries.`);
  let before = '';
  let expected = 0;
  days.slice(0, LIMITS.bars).some((one, i) => {
    const at = `days[${i}]`;
    if (!isObj(one)) return errors.push(`${at} is not an object.`);
    if (!(isStr(one.date) && ISO_DATE.test(one.date))) return errors.push(`${at}.date must look like "2026-12-01".`);
    if (one.date <= before) return errors.push(`${at}.date must be later than the one before it.`);
    before = one.date;
    if (!(isNum(one.close) && one.close > 0)) return errors.push(`${at}.close must be a number above zero.`);
    if (one.expected !== undefined) {
      if (!(isNum(one.expected) && one.expected > 0)) return errors.push(`${at}.expected must be a number above zero: the size of the move, without a sign.`);
      expected += 1;
    }
    return false;
  });
  if (feed.next !== undefined) {
    const next = feed.next;
    if (!isObj(next) || !(isNum(next.expected) && next.expected > 0)) errors.push('"next" must give "expected", a number above zero.');
    else {
      expected += 1;
      if (next.date !== undefined && !(isStr(next.date) && ISO_DATE.test(next.date))) errors.push('"next".date must look like "2026-12-04".');
      else if (next.date !== undefined && before && next.date <= before) errors.push('"next".date must be later than the newest day.');
    }
  }
  if (!errors.length && !expected) errors.push('The feed gives no expected move: set "next".expected, or "expected" on the days.');
  return errors;
}

/**
 * Each day of a moves feed after its first, with what the price did that day (its close less the close before)
 * and whether that stayed inside the move expected for it. A move the same size as the expected one is inside.
 * `expected` and `inside` are null on a day the provider gave no expected move for.
 */
export function movesDays(feed) {
  return feed.days.slice(1).map((one, i) => {
    const previous = feed.days[i].close;
    const move = one.close - previous;
    const expected = isNum(one.expected) ? one.expected : null;
    return { date: one.date, close: one.close, previous, move, expected, inside: expected === null ? null : Math.abs(move) <= expected };
  });
}

/** Of the newest `count` days that had an expected move (all of them when no count is given), how many stayed inside it. */
export function movesRecord(days, count) {
  const judged = days.filter((one) => one.inside !== null);
  const taken = count ? judged.slice(-count) : judged;
  return { judged: taken.length, inside: taken.filter((one) => one.inside).length };
}

/**
 * What an expected move is in this format: one standard deviation of the session's close-to-close move.
 * A move that size or smaller comes on this share of days when the moves follow the normal curve.
 */
export const ONE_SIGMA_SHARE = 0.6827;

/**
 * Whether a record (from movesRecord) is what one standard deviation should give. The share of days inside is
 * set against 68.27%, give or take two standard errors for that many days. "narrow" means the price left the
 * expected move more often than that allows, so the number runs small; "wide" means less often, so it runs
 * large; "in line" is anything between. Null with fewer than 20 days to judge, which is too few to say.
 */
export function movesVerdict(record) {
  if (!record || !(record.judged >= 20)) return null;
  const share = record.inside / record.judged;
  const error = Math.sqrt((ONE_SIGMA_SHARE * (1 - ONE_SIGMA_SHARE)) / record.judged);
  const low = ONE_SIGMA_SHARE - 2 * error;
  const high = ONE_SIGMA_SHARE + 2 * error;
  return { share, low, high, verdict: share < low ? 'narrow' : share > high ? 'wide' : 'in line' };
}

/**
 * The coming session: the expected move, the price it starts from, the range that gives and the move as a
 * share of the price. Null when the feed gives no "next".
 */
export function movesNext(feed) {
  if (!isObj(feed.next) || !isNum(feed.next.expected)) return null;
  const last = isNum(feed.last) ? feed.last : feed.days[feed.days.length - 1].close;
  const expected = feed.next.expected;
  return { date: feed.next.date || null, expected, last, low: last - expected, high: last + expected, share: expected / last };
}

/** A one-day move as a yearly rate: its share of the price, times the square root of the trading days in a year. */
export function yearlyRate(move, price) {
  return isNum(move) && isNum(price) && price > 0 ? (move / price) * Math.sqrt(TRADING_DAYS) : null;
}

/**
 * Realized volatility as a yearly rate, from daily closes: the root of the mean squared daily log return over
 * the newest `window` days, times the square root of the trading days in a year. Null with fewer than five days to go on.
 */
export function realizedVolatility(closes, window = 20) {
  const returns = [];
  for (let i = 1; i < closes.length; i += 1) returns.push(Math.log(closes[i] / closes[i - 1]));
  const taken = returns.slice(-window);
  if (taken.length < 5) return null;
  return Math.sqrt(taken.reduce((sum, r) => sum + r * r, 0) / taken.length) * Math.sqrt(TRADING_DAYS);
}

/** The value of a profile at any level, read off the straight line between the two points around it. */
export function profileValueAt(points, level) {
  if (!points.length || level < points[0].level || level > points[points.length - 1].level) return null;
  for (let i = 1; i < points.length; i += 1) {
    const a = points[i - 1];
    const b = points[i];
    if (level <= b.level) return a.value + ((b.value - a.value) * (level - a.level)) / (b.level - a.level);
  }
  return null;
}

/**
 * The levels to watch on a profile: the point with the largest value above zero and the point with the largest
 * below it. Either is null when the curve never goes that side of zero, and when its largest value sits on the
 * first or the last level: the curve may go on growing past the end of the axis, so that is not a peak.
 */
export function profilePeaks(points) {
  const peak = (sign) => {
    const best = points.reduce((found, point, i) => (point.value * sign > 0 && (found < 0 || point.value * sign > points[found].value * sign) ? i : found), -1);
    return best > 0 && best < points.length - 1 ? points[best] : null;
  };
  return { positive: peak(1), negative: peak(-1) };
}

/**
 * The coming session's expected move set around a profile's last price: the move, the price it starts from and
 * the range that gives. Null when the feed gives no "expectedMove" or marks no last price.
 * With `field` set to "forecastMove" it is the provider's own forecast of the same move.
 */
export function profileExpected(feed, field = 'expectedMove') {
  const last = (feed.markers || []).find((marker) => marker.kind === 'last');
  const expected = feed[field];
  if (!last || !isNum(expected) || !(expected > 0)) return null;
  return { expected, last: last.level, low: last.level - expected, high: last.level + expected };
}

/**
 * The moves a profile's chart draws around the last price, the market's first: "expectedMove" as `source`
 * "market" and "forecastMove" as `source` "model". Each is what profileExpected gives, with its source.
 * A feed that gives one of them gets a list of one; with neither, or with no last price marked, it is empty.
 */
export function profileMoves(feed) {
  return [['market', 'expectedMove'], ['model', 'forecastMove']]
    .map(([source, field]) => ({ source, move: profileExpected(feed, field) }))
    .filter(({ move }) => move)
    .map(({ source, move }) => ({ source, ...move }));
}

/**
 * How far a level is from the last price, counted in one of profileMoves' moves: the count without a sign
 * (0.8 is eight tenths of a move), which side of the last price it is on, and whether it is inside the move.
 * A level exactly one move away is inside.
 */
export function profileReach(move, level) {
  const moves = (level - move.last) / move.expected;
  return { moves: Math.abs(moves), side: moves > 0 ? 'above' : moves < 0 ? 'below' : 'at', inside: Math.abs(moves) <= 1 };
}

/**
 * How much of a profile's value at the last price sits in its nearest expiry: that expiry's date, its share
 * and how many expiries there are. Each expiry counts by its size whatever its sign, so one long expiry and
 * one short expiry of the same size are half each. Null when the feed gives no "byExpiry" or they are all zero.
 */
export function profileRollOff(feed) {
  const list = Array.isArray(feed.byExpiry) ? feed.byExpiry : [];
  const total = list.reduce((sum, expiry) => sum + Math.abs(expiry.value), 0);
  if (!total) return null;
  return { date: list[0].date, share: Math.abs(list[0].value) / total, count: list.length };
}

/** The kinds of contract a contracts feed can hold. */
export const CONTRACT_TYPES = ['call', 'put'];

/**
 * Contracts are the history of option contracts on one symbol: for each contract (a call or a put, a strike
 * and an expiry) the market's price and the model's price at a run of moments, oldest first. The page draws
 * one contract at a time, the two prices over time, and says how the gap between them has moved.
 *
 * A provider can say whose price the model's is: "modelName" names its line, and "method" says how the price
 * was worked out. A provider whose heat map is of one model and whose history is of another says so with them.
 */
export function validateContracts(feed) {
  const errors = [];
  if (!isObj(feed)) return ['The feed is not a JSON object.'];
  if (feed.format !== CONTRACTS_FORMAT) errors.push(`"format" must be "${CONTRACTS_FORMAT}".`);
  checkPricedBy(feed, errors);
  if (!isStr(feed.symbol)) errors.push('"symbol" is missing.');
  if (feed.asOf !== undefined && !isTime(feed.asOf)) errors.push('"asOf" must be a date and time, such as "2026-12-03T15:30:00Z".');
  if (feed.refreshSeconds !== undefined && !(isNum(feed.refreshSeconds) && feed.refreshSeconds >= MIN_REFRESH_SECONDS)) {
    errors.push(`"refreshSeconds" must be a number, ${MIN_REFRESH_SECONDS} or more.`);
  }
  if (feed.contractSize !== undefined && !(isNum(feed.contractSize) && feed.contractSize > 0)) errors.push('"contractSize" must be a number above zero, such as 100.');
  if (feed.modelName !== undefined && !isStr(feed.modelName)) errors.push('"modelName" must be text.');
  if (feed.method !== undefined && !isStr(feed.method)) errors.push('"method" must be text.');
  if (feed.newest !== undefined && feed.newest !== CONTRACTS_NEWEST_ON_GRID) {
    errors.push(`"newest" must be "${CONTRACTS_NEWEST_ON_GRID}" when it is given: each contract's newest point is then its cell on the grid feed. Leave it out when the newest point is in this feed.`);
  }
  const contracts = feed.contracts;
  if (!Array.isArray(contracts) || contracts.length === 0) return [...errors, '"contracts" must be a non-empty list.'];
  if (contracts.length > LIMITS.contracts) errors.push(`"contracts" has more than ${LIMITS.contracts} entries.`);
  const seen = new Set();
  const price = (v) => v === undefined || v === null || (isNum(v) && v >= 0);
  contracts.slice(0, LIMITS.contracts).some((contract, c) => {
    const at = `contracts[${c}]`;
    if (!isObj(contract)) return errors.push(`${at} is not an object.`);
    if (!CONTRACT_TYPES.includes(contract.type)) return errors.push(`${at}.type must be "call" or "put".`);
    if (!(isNum(contract.strike) && contract.strike > 0)) return errors.push(`${at}.strike must be a number above zero.`);
    if (!(isStr(contract.expiry) && ISO_DATE.test(contract.expiry))) return errors.push(`${at}.expiry must look like "2026-12-11".`);
    const key = contractKey(contract);
    if (seen.has(key)) return errors.push(`${at} is the same contract as one before it (${contract.type}, ${contract.strike}, ${contract.expiry}).`);
    seen.add(key);
    const points = contract.points;
    if (!Array.isArray(points) || points.length === 0) return errors.push(`${at}.points must be a non-empty list.`);
    if (points.length > LIMITS.points) return errors.push(`${at}.points has more than ${LIMITS.points} entries.`);
    let before = -Infinity;
    return points.some((point, i) => {
      const here = `${at}.points[${i}]`;
      if (!isObj(point) || !isTime(point.time)) return errors.push(`${here} must give a "time", such as "2026-12-03T15:30:00Z" or "2026-12-03".`);
      const when = Date.parse(point.time);
      if (when <= before) return errors.push(`${here}.time must be later than the one before it.`);
      before = when;
      if (!price(point.market) || !price(point.model)) return errors.push(`${here}: "market" and "model" must each be a number, zero or more, or null.`);
      if (!isNum(point.market) && !isNum(point.model)) return errors.push(`${here} gives neither a "market" nor a "model" price.`);
      return false;
    });
  });
  return errors;
}

/** What a contracts feed says in "newest" when each contract's newest point is its cell on the grid feed. */
export const CONTRACTS_NEWEST_ON_GRID = 'grid';

/** Whether a contracts feed leaves each contract's newest point to the grid feed: it says `"newest": "grid"`. */
export function contractsNewestOnGrid(feed) {
  return feed?.newest === CONTRACTS_NEWEST_ON_GRID;
}

/**
 * A contracts feed of past days and the same symbol's grid feed, as one contracts feed with the newest
 * point in it: what the provider would have sent had it written the newest point itself.
 *
 * A provider that publishes many times a day can leave each contract's newest point out of its contracts
 * feed and say `"newest": "grid"`. The file is then the same all day, and a page that holds it does not
 * fetch it again at every run. The newest point is on the grid, which changes at every run anyway: the
 * cell of the panel whose key is the contract's type ("call" or "put"), in the row of its strike and the
 * column of its expiry, with the panel's "market" and "model" prices. Its time is the cell's own (the
 * panel's "asOf" table) or else the grid's "asOf".
 *
 * The contracts given back are the grid's cells that have a price, in the order of expiry, strike and type,
 * each with its past points from the feed and the cell's point last. A cell the feed has no history for has
 * its own point alone. A contract of the feed with no cell on the grid is left out: it is not priced now,
 * and the view opens on the contract whose newest gap is the largest. A cell whose time is not later than
 * the contract's last point adds nothing to it. The feed given back carries the grid's "asOf" and no "newest".
 *
 * The feed is given back as it came when it does not say `"newest": "grid"`, and when the grid cannot serve:
 * none given, no prices on it, no time to give a point, or no cell that is a call or a put with a strike
 * and an expiry. A view then shows the history to its last day, and can say so (contractsNewestOnGrid).
 */
export function contractsWithGrid(feed, grid) {
  if (!contractsNewestOnGrid(feed) || !isObj(grid) || !Array.isArray(grid.panels) || !Array.isArray(grid.columns)) return feed;
  const cells = [];
  for (const panel of grid.panels) {
    if (!isObj(panel) || !CONTRACT_TYPES.includes(panel.key) || !Array.isArray(panel.rows)) continue;
    if (!Array.isArray(panel.market) || !Array.isArray(panel.model)) continue;
    panel.rows.forEach((strike, r) => {
      if (!(isNum(strike) && strike > 0)) return;
      grid.columns.forEach((expiry, c) => {
        if (!(isStr(expiry) && ISO_DATE.test(expiry))) return;
        const market = panel.market[r]?.[c];
        const model = panel.model[r]?.[c];
        if (!isNum(market) && !isNum(model)) return;
        const time = isTime(panel.asOf?.[r]?.[c]) ? panel.asOf[r][c] : grid.asOf;
        if (!isTime(time)) return;
        cells.push({ type: panel.key, strike, expiry, point: { time, market: isNum(market) ? market : null, model: isNum(model) ? model : null } });
      });
    });
  }
  if (!cells.length) return feed;
  const past = new Map(feed.contracts.map((contract) => [contractKey(contract), contract.points]));
  cells.sort((a, b) => (a.expiry < b.expiry ? -1 : a.expiry > b.expiry ? 1 : a.strike - b.strike || (a.type < b.type ? -1 : a.type > b.type ? 1 : 0)));
  const contracts = cells.slice(0, LIMITS.contracts).map(({ point, ...contract }) => {
    const before = past.get(contractKey(contract)) || [];
    const last = before.length ? Date.parse(before[before.length - 1].time) : -Infinity;
    const points = Date.parse(point.time) > last ? [...before, point] : before;
    return { ...contract, points: points.slice(-LIMITS.points) };
  });
  const { newest, asOf, ...rest } = feed;
  return { ...rest, ...(isTime(grid.asOf) ? { asOf: grid.asOf } : {}), contracts };
}

/**
 * The name a contracts feed gives its model's line, or "Model" when it gives none. Our own is the model's label,
 * and only where the feed's own model line reads the label too: the words in "modelName" and in "pricedBy", and a code.
 */
export function contractModelName(feed) {
  return lineName(feed?.modelName, feed?.pricedBy);
}

/**
 * The name a zones feed gives its model's lines, in "model".name, or "Model" when it gives none. Our own is the
 * model's label by the same rule as the contract history's: only where the feed's own model line reads the label
 * too, with the words in "model".name and in "pricedBy", and a code.
 */
export function zonesModelName(feed) {
  return lineName(feed?.model?.name, feed?.pricedBy);
}

// A name a feed gives its model's line: the label for our own words with a code in "pricedBy", the words as given
// for another provider's, and "Model" for none.
function lineName(name, by) {
  if (!isStr(name)) return 'Model';
  return labelFor(name, isOurModel(by?.name, by?.id) ? by.id : '');
}

/** One text for a contract's type, strike and expiry, to tell contracts apart: "call|595|2026-12-11". */
export function contractKey(contract) {
  return `${contract.type}|${Number(contract.strike)}|${contract.expiry}`;
}

/**
 * The contract of a contracts feed with a type, a strike and an expiry, or null when the feed does not hold
 * it. The strike may come as text (from an attribute): "595" finds 595.
 */
export function findContract(feed, want) {
  if (!want || !CONTRACT_TYPES.includes(want.type) || !isStr(String(want.expiry ?? ''))) return null;
  const strike = Number(want.strike);
  if (!Number.isFinite(strike)) return null;
  const key = contractKey({ type: want.type, strike, expiry: want.expiry });
  return feed.contracts.find((contract) => contractKey(contract) === key) || null;
}

/**
 * A contract's points with the gap worked out for each: { time, at, market, model, gap, money }. `time` is as
 * the feed wrote it and `at` the same moment in milliseconds. `gap` is the model's price over the market's,
 * less one (the same edge as everywhere else), and `money` the model's price less the market's, times the
 * feed's "contractSize" when it gives one. Both are null at a point that lacks either price, and `gap` is
 * null where the market's price is zero.
 */
export function contractPoints(feed, contract) {
  const size = isNum(feed.contractSize) ? feed.contractSize : 1;
  return contract.points.map((point) => {
    const market = isNum(point.market) ? point.market : null;
    const model = isNum(point.model) ? point.model : null;
    const both = market !== null && model !== null;
    return {
      time: point.time, at: Date.parse(point.time), market, model,
      gap: both ? edge(market, model) : null,
      money: both ? Math.round((model - market) * size * 100) / 100 : null,
    };
  });
}

/**
 * What a contract's history comes to, from `contractPoints`: `latest` is the newest point with both prices,
 * `first` the oldest one, `both` how many points have both prices, `above` and `below` on how many of those
 * the model's price was over or under the market's, and `widest` the point where the gap in money was
 * largest, whichever side. `latest`, `first` and `widest` are null when no point has both prices.
 */
export function contractSummary(points) {
  const paired = points.filter((point) => point.money !== null);
  const widest = paired.reduce((best, point) => (!best || Math.abs(point.money) > Math.abs(best.money) ? point : best), null);
  return {
    latest: paired[paired.length - 1] || null,
    first: paired[0] || null,
    both: paired.length,
    above: paired.filter((point) => point.money > 0).length,
    below: paired.filter((point) => point.money < 0).length,
    widest,
  };
}

/**
 * The contract a contracts feed opens on when none is asked for: the one whose newest gap is the largest,
 * whichever side, so the view starts where the heat map's "Largest" line points. Contracts that tie keep the
 * feed's order, and a feed where no contract has both prices at any point opens on its first.
 */
export function contractDefault(feed) {
  let best = null;
  let size = -1;
  for (const contract of feed.contracts) {
    const latest = contractSummary(contractPoints(feed, contract)).latest;
    const gap = latest && latest.gap !== null ? Math.abs(latest.gap) : -1;
    if (gap > size) {
      best = contract;
      size = gap;
    }
  }
  return best || feed.contracts[0];
}

/**
 * Whether a contract's points all fall inside a few days, so that a chart of them should write the time of
 * day beside the date: true when the first and the last are under four days apart and any two share a day.
 */
export function contractIntraday(points) {
  if (points.length < 2) return false;
  if (points[points.length - 1].at - points[0].at >= 4 * 86400000) return false;
  const days = new Set(points.map((point) => new Date(point.at).toISOString().slice(0, 10)));
  return days.size < points.length;
}

/** The feed addresses a provider can give, and the ones served one symbol at a time. */
export const FEED_KEYS = ['ranked', 'grid', 'profile', 'zones', 'trades', 'health', 'moves', 'notes', 'contracts'];
export const SYMBOL_KEYS = ['grid', 'profile', 'zones', 'trades', 'health', 'moves', 'notes', 'contracts'];

export function validateProviders(list) {
  const errors = [];
  if (!isObj(list)) return ['The provider list is not a JSON object.'];
  if (list.format !== PROVIDERS_FORMAT) errors.push(`"format" must be "${PROVIDERS_FORMAT}".`);
  if (!Array.isArray(list.providers)) return [...errors, '"providers" must be a list.'];
  if (list.providers.length > LIMITS.providers) errors.push(`"providers" has more than ${LIMITS.providers} entries.`);
  const ids = new Set();
  list.providers.forEach((p, i) => errors.push(...validateProvider(p, `providers[${i}]`, ids)));
  return errors;
}

export function validateProvider(p, at = 'provider', ids = new Set()) {
  const errors = [];
  if (!isObj(p)) return [`${at} is not an object.`];
  if (!isStr(p.id) || !/^[a-z0-9][a-z0-9-]*$/.test(p.id)) errors.push(`${at}.id must be lower-case letters, digits and hyphens.`);
  else if (ids.has(p.id)) errors.push(`${at}.id "${p.id}" is used twice.`);
  else ids.add(p.id);
  if (!isStr(p.name)) errors.push(`${at}.name is missing.`);
  if (p.kind !== undefined && !isStr(p.kind)) errors.push(`${at}.kind must be text.`);
  if (p.sources !== undefined && !isStr(p.sources)) errors.push(`${at}.sources must be text.`);
  if (p.live !== undefined && typeof p.live !== 'boolean' && p.live !== 'only') errors.push(`${at}.live must be true, false or "only": true when the provider's feeds are also held in the database, "only" when they are held there and nowhere else. Leave it out when they are not.`);
  checkPricedBy(p, errors, at);
  if (FEED_KEYS.every((key) => p[key] === undefined)) errors.push(`${at} needs at least one feed address: ${FEED_KEYS.map((key) => `"${key}"`).join(', ')}.`);
  if (p.ranked !== undefined && !(isStr(p.ranked) && p.ranked.includes('{side}'))) errors.push(`${at}.ranked must be an address containing {side}.`);
  for (const key of SYMBOL_KEYS) {
    if (p[key] !== undefined && !(isStr(p[key]) && p[key].includes('{symbol}'))) errors.push(`${at}.${key} must be an address containing {symbol}.`);
  }
  if (SYMBOL_KEYS.some((key) => p[key] !== undefined) && !(Array.isArray(p.symbols) && p.symbols.length > 0 && p.symbols.every(isStr))) {
    errors.push(`${at}.symbols must list at least one symbol when a feed served one symbol at a time is given (${SYMBOL_KEYS.join(', ')}).`);
  }
  return errors;
}

/**
 * A provider's own description of itself: the call a pricing engine serves so that one address is
 * enough to plug it in. It is a provider entry without an id, in its own format.
 */
export function validateManifest(manifest) {
  if (!isObj(manifest)) return ['The provider description is not a JSON object.'];
  const errors = [];
  if (manifest.format !== MANIFEST_FORMAT) errors.push(`"format" must be "${MANIFEST_FORMAT}".`);
  if (manifest.description !== undefined && !isStr(manifest.description)) errors.push('"description" must be text.');
  return [...errors, ...validateProvider({ ...manifest, id: 'provider' }, 'provider')];
}

/** An address template made absolute against a base address, with its {side} and {symbol} kept readable. */
export function resolveTemplate(template, base) {
  const url = new URL(template, base);
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new FeedError('Feed addresses must start with http or https.');
  return url.href.replace(/%7B/gi, '{').replace(/%7D/gi, '}');
}

/** Replace {side} and {symbol} in an address template and resolve it against a base address. */
export function fillTemplate(template, values, base) {
  const filled = template.replace(/\{(side|symbol)\}/g, (_, key) => encodeURIComponent(values[key] ?? ''));
  const url = new URL(filled, base);
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new FeedError('Feed addresses must start with http or https.');
  return url.href;
}

export class FeedError extends Error {
  constructor(message, details = []) {
    super(message);
    this.name = 'FeedError';
    this.details = details;
  }
}

async function fetchJson(url) {
  const get = () => fetch(url, { cache: 'no-store', credentials: 'omit' });
  let response;
  try {
    response = await get();
  } catch {
    // A page with several views asks for many feeds at once and a busy server can drop one: try once more.
    await new Promise((resolve) => setTimeout(resolve, 400));
    try {
      response = await get();
    } catch {
      throw new FeedError('Couldn\'t reach the feed. Check the address, and that the server allows requests from other sites (CORS).');
    }
  }
  if (!response.ok) {
    // A provider can explain an error as { "error": { "message": "..." } }.
    let said = '';
    try {
      const body = await response.json();
      if (isStr(body?.error?.message)) said = ` The provider says: ${body.error.message.slice(0, 200)}`;
    } catch {
      // No explanation given.
    }
    // A feed that is not there is told apart from one that failed. Why it is not there the page cannot know.
    if (response.status === 404 || response.status === 410) throw new FeedError(`There is no feed at this address (${response.status}). Either the provider has not published it, or the address is wrong.${said}`);
    throw new FeedError(`The feed answered with an error (${response.status}).${said}`);
  }
  try {
    return await response.json();
  } catch {
    throw new FeedError('The feed didn\'t return valid JSON.');
  }
}

/** How long a feed is waited for from the database before the committed file is read in its place. */
export const LIVE_WAIT_MS = 5000;

/** How long a view of a provider held in the database alone waits before it looks again for a feed it could not show. */
export const HELD_RETRY_MS = 30000;

/** How many files a page keeps the text of, so as not to fetch one again that has not changed. */
export const HELD_FILES = 40;

/** What a view says of a feed whose signal the reader's licence does not open. The owner approved the words on 17 December 2026. */
export const NOT_IN_LICENCE = 'Not in your licence';

/**
 * Which signal a file of a provider held in the database belongs to, by the file's name: the one place the page
 * keeps it. It is the rule of ss_feed_signal_of in access/readers.sql, and the table "Which signal a file belongs
 * to" in access/README.md (a test holds the three together). `any` is what every signal shares: any role or
 * licence opens it. A name that matches none of these is opened only by a role or a licence for every signal.
 */
export const FILE_SIGNALS = [
  { names: ['ranked-*', 'grid-*', 'contracts-*', 'trades-*'], signal: 'pricing-engine' },
  { names: ['profile-*'], signal: 'dealer-gamma' },
  { names: ['zones-*'], signal: 'probability-zones' },
  { names: ['moves-*'], signal: 'volatility-pack' },
  { names: ['provider.json', 'status.json', 'health-*'], signal: 'any' },
];

const fileMatch = (pattern, name) => (pattern.endsWith('-*')
  ? new RegExp(`^${pattern.slice(0, -1)}[A-Za-z0-9._-]+\\.json$`).test(name)
  : pattern === name);

/** The signal of a file, by its name: 'pricing-engine', ..., 'any', or null for one only `all` opens. */
export function fileSignal(name) {
  if (typeof name !== 'string') return null;
  return FILE_SIGNALS.find(({ names }) => names.some((pattern) => fileMatch(pattern, name)))?.signal ?? null;
}

/**
 * Whether what an account opens (ss_access_opens, as readerOpens of src/desk.js gives it) is a licence that does
 * not open a file's signal. The matching is ss_access_covers of access/readers.sql. False for a role, for a
 * licence of every signal, for "nothing" and for an answer the page does not have: those are not this case.
 */
export function outsideLicence(opens, name) {
  if (!opens || opens.by !== 'licence' || opens.all !== false || !Array.isArray(opens.signals) || !opens.signals.length) return false;
  const signal = fileSignal(name);
  return signal !== 'any' && !opens.signals.includes(signal);
}

/**
 * What a view on another site's page says when the gate refuses the page's key (src/gate.js), by the gate's
 * reason (the gate's README, "What it does, in order"). The owner approved the words on 21 December 2026. None is
 * shown on the site's own pages, which give no key. A refusal the gate gives that is not named here, and one the
 * page could not read, says what a view of the database says when it could not be read.
 */
export const KEY_SAYS = {
  'not-working': 'This page\'s key is not working, so these signals can\'t be shown here.',
  'from-a-page': 'This page holds a program\'s key, which is not for web pages, so these signals can\'t be shown here.',
  address: 'This page\'s key is not for this web address, so these signals can\'t be shown here.',
  'not-covered': 'This page\'s key does not cover these signals.',
  'too-often': 'This page has asked for these signals too often for now. This view will look again by itself.',
};

// The gate's reasons, by what a view says of them. Each but "too-often" would not change by looking again.
const KEY_REASONS = {
  'no-key': 'not-working', 'wrong-key': 'not-working', ended: 'not-working',
  'from-a-page': 'from-a-page', address: 'address', 'not-covered': 'not-covered',
  'over-the-limit': 'too-often', 'over-the-day': 'too-often',
};

/** The longest a view waits to look again after the gate said "too often": a day, as the gate's day is. */
export const KEY_RETRY_MAX_MS = 86400000;

/**
 * Thrown for a provider whose feeds are held in the database and nowhere else, when a feed cannot be shown.
 * It is a state of the view and not a fault: `held` is "sign-in" when nobody is signed in, "licence" when the
 * run holds the file and the reader's licence does not open its signal, "key" when the gate refused the page's
 * key (src/gate.js), and "none" when the database gave nothing or did not answer.
 *   gone     the feed is known not to be there for this reader, so a view takes down what it shows. A refusal of
 *            the key is not: a view keeps what it showed, with the line
 *   retry    how long a view waits before it looks again. 0 for "licence", and for a key the gate will refuse
 *            again: looking again would not change it. After "too often", the gate's own Retry-After, from 30
 *            seconds to a day
 *   signIn   for "sign-in": gives the address of the page to sign in on
 *   reason   for "key": the gate's reason, as KEY_REASONS reads it
 */
export class FeedHeld extends FeedError {
  constructor(held, { gone = false, signIn, reason, wait } = {}) {
    // Signed in, the two are told apart: the database answered and had nothing for this reader, or it could not be read.
    super(held === 'sign-in' ? 'These signals are for people who are signed in.'
      : held === 'licence' ? NOT_IN_LICENCE
      : held === 'key' ? KEY_SAYS[KEY_REASONS[reason]]
      : `${gone ? 'Nothing is published here for this account right now.' : 'Couldn\'t read these signals just now.'} This view will look again by itself.`);
    this.name = 'FeedHeld';
    this.held = held;
    this.gone = gone;
    this.retry = held === 'licence' ? 0 : HELD_RETRY_MS;
    if (held === 'sign-in' && signIn) this.signIn = signIn;
    if (held === 'key') {
      this.reason = reason;
      this.retry = KEY_REASONS[reason] !== 'too-often' ? 0
        : Math.min(KEY_RETRY_MAX_MS, Math.max(HELD_RETRY_MS, (Number(wait) || 0) * 1000));
    }
  }
}

/** A refusal of a page's key, as a view says it, or null for one the gate gives that KEY_SAYS does not name. */
export function keyRefused(refused) {
  return refused && Object.hasOwn(KEY_REASONS, refused.reason) ? new FeedHeld('key', { reason: refused.reason, wait: refused.wait }) : null;
}

/**
 * The name a feed's file has in its provider's folder, from its address: "grid-SPY.json". It is the name
 * the database keeps the file under (feeds/README.md). Empty when the address does not end in a file the
 * database could hold, such as "ranked?side=buy".
 */
export function feedFileName(address) {
  try {
    const name = decodeURIComponent(new URL(address).pathname.split('/').pop());
    return /^[A-Za-z0-9][A-Za-z0-9._-]{0,79}\.json$/.test(name) ? name : '';
  } catch {
    return '';
  }
}

// A feed as the database holds it, checked as a committed file is: { data }. Without `data` it could not
// be had: no row, a refusal, no connection, no answer in time, text that is not JSON, or a feed the check
// does not pass. `gone` is then true when the database answered and had no row for this reader. The
// reader is told nothing here: what happens next is loadChecked's to say.
async function liveFeed(url, validate, live) {
  const held = await liveRead(url, validate, live);
  // What is on screen is then not the database's, and `live.missed` says so: such a view goes on asking
  // after its feed's "refreshSeconds" even while new runs are pushed (src/source.js, pushed).
  if (!held.data) live.missed = true;
  return held;
}

// A file's text is the large thing, so it is fetched only when it has changed. A page that holds a file
// (`live.held`) first asks which run the provider shows (`live.shown`): one small row, asked once for every
// view on the page. The same run as the file was read under: the file is as it was, and nothing more is
// asked. Another run: the file's hash alone is asked for (`live.mark`), and its text only when the hash is
// another. A file is never changed once sent, so the same run is the same bytes (feeds/README.md).
// Two views that want one file at the same moment share one request for its text: the heat map and the
// contracts view both read the grid when a run is shown (contractsWithGrid). By the map the page holds its
// files in, then by "provider/name".
const reading = new WeakMap();

function readOnce(live, name, key) {
  if (!live.held) return live.read(live.provider, name);
  let flights = reading.get(live.held);
  if (!flights) reading.set(live.held, flights = new Map());
  if (!flights.has(key)) {
    flights.set(key, Promise.resolve().then(() => live.read(live.provider, name)).finally(() => flights.delete(key)));
  }
  return flights.get(key);
}

async function liveRead(url, validate, live) {
  const name = feedFileName(url);
  if (!name) return {};
  const key = `${live.provider}/${name}`;
  const LATE = {};
  let timer;
  const late = new Promise((resolve) => { timer = setTimeout(resolve, live.wait ?? LIVE_WAIT_MS, LATE); });
  try {
    let had = live.held ? live.held.get(key) : undefined;
    if (had) {
      let run;
      if (had.run && live.shown) {
        const row = await Promise.race([live.shown(live.provider), late]);
        if (row === LATE) return {};
        if (!row || typeof row.run !== 'string') {
          live.held.delete(key); // the provider shows nothing to this reader
          return { gone: true };
        }
        run = row.run;
      }
      if (!run || run !== had.run) {
        if (!live.mark) had = undefined;
        else {
          const mark = await Promise.race([live.mark(live.provider, name), late]);
          if (mark === LATE) return {};
          if (mark === null || mark === undefined) {
            live.held.delete(key);
            return { gone: true };
          }
          if (mark !== had.sha256) {
            // Another view may have fetched these very bytes while this one asked for the hash.
            const now = live.held.get(key);
            had = now && now.sha256 === mark ? now : undefined;
          } else if (run) had.run = run; // another run wrote the same bytes
        }
      }
    }
    let text = had?.body;
    let fresh = null;
    if (!had) {
      const row = await Promise.race([readOnce(live, name, key), late]);
      if (row === LATE) return {};
      if (row === null || row === undefined) return { gone: true };
      if (typeof row.body !== 'string') return {};
      text = row.body;
      fresh = row;
    }
    const data = JSON.parse(text);
    if (validate(data).length) return {};
    if (fresh && live.held && typeof fresh.sha256 === 'string' && fresh.sha256) {
      live.held.delete(key);
      live.held.set(key, { sha256: fresh.sha256, body: text, run: typeof fresh.run === 'string' && fresh.run ? fresh.run : undefined });
      while (live.held.size > HELD_FILES) live.held.delete(live.held.keys().next().value);
    }
    return { data };
  } catch {
    return {};
  } finally {
    clearTimeout(timer);
  }
}

// Whether a file the database gave no row for was refused by the reader's licence, and not merely missing.
// Both must be seen: the reader's licence does not open the file's signal (live.opens, asked once a page), and
// the run shown lists the file (live.listed). A run is read whole by anyone who may read one file of it
// (access/readers.sql), so before a provider is read as "licensed" a listed file is always given to a reader of
// its run: this is never true then. The view's state is said as soon as the answers are in. One wait covers both
// asks (live.wait, LIVE_WAIT_MS), not one each: an ask that never answers ends the check when it runs out, and
// anything that fails, or does not answer in time, is false: the view says what it says today.
async function refusedByLicence(name, live) {
  if (!name || typeof live.opens !== 'function' || typeof live.listed !== 'function') return false;
  const LATE = {};
  let timer;
  const late = new Promise((resolve) => { timer = setTimeout(resolve, live.wait ?? LIVE_WAIT_MS, LATE); });
  const within = (asking) => Promise.race([Promise.resolve().then(asking).catch(() => null), late]);
  try {
    // The run's list first: a reader who is given no run (a provider that shows nothing, or an account that opens
    // nothing) is not asked about, and a file the run does not hold is not either.
    const names = await within(() => live.listed(live.provider));
    if (names === LATE || !Array.isArray(names) || !names.includes(name)) return false;
    const opens = await within(() => live.opens());
    return opens !== LATE && outsideLicence(opens, name);
  } finally {
    clearTimeout(timer);
  }
}

// `live` is given for a provider whose feeds are held in the database (src/source.js, liveFor):
// { provider, read }, where read(provider, name) answers { body, sha256, run } with the file's text, or null.
// With `held`, a map the page keeps, `shown(provider)`, which answers the provider's row { run }, and
// `mark(provider, name)`, which answers a file's hash alone, a file's text is fetched only when it has changed. `only` says there is no committed file behind the provider:
// nothing is asked for at the feed's address, and a feed that cannot be had is a FeedHeld. With `opens()`, what
// the reader's role and licences open, and `listed(provider)`, the names of the files the run shown holds, a file
// refused by a licence is told apart from one that is not there (refusedByLicence).
async function loadChecked(url, validate, what, live) {
  if (live) {
    const signedOut = () => live.only && live.signedIn && !live.signedIn();
    if (signedOut()) {
      live.missed = true;
      throw new FeedHeld('sign-in', { gone: true, signIn: live.signIn });
    }
    const held = await liveFeed(url, validate, live);
    if (held.data) return held.data;
    if (live.only) {
      // Read through the gate with a page's key (src/gate.js): a refusal is said as the gate gave it.
      const refused = live.gate ? keyRefused(live.refused) : null;
      if (refused) throw refused;
      // A sign-in that ran out on the way is asked for, and is not called "no signals".
      if (signedOut()) throw new FeedHeld('sign-in', { gone: true, signIn: live.signIn });
      if (held.gone === true && await refusedByLicence(feedFileName(url), live)) throw new FeedHeld('licence', { gone: true });
      throw new FeedHeld('none', { gone: held.gone === true });
    }
  }
  const data = await fetchJson(url);
  const errors = validate(data);
  if (errors.length) throw new FeedError(`The ${what} feed doesn't match the format.`, errors);
  return data;
}

// Each loader takes a fourth value, `live`, for a provider whose feeds are held in the database.
// With it the feed is read from there first, and from its address when that gives nothing, unless the
// provider is held there alone.

export const loadRanked = (template, side, base, live) =>
  loadChecked(fillTemplate(template, { side }, base), validateRanked, 'ranked', live);

export const loadGrid = (template, symbol, base, live) =>
  loadChecked(fillTemplate(template, { symbol }, base), validateGrid, 'grid', live);

export const loadProfile = (template, symbol, base, live) =>
  loadChecked(fillTemplate(template, { symbol }, base), validateProfile, 'profile', live);

export const loadZones = (template, symbol, base, live) =>
  loadChecked(fillTemplate(template, { symbol }, base), validateZones, 'zones', live);

export const loadTrades = (template, symbol, base, live) =>
  loadChecked(fillTemplate(template, { symbol }, base), validateTrades, 'trades', live);

export const loadHealth = (template, symbol, base, live) =>
  loadChecked(fillTemplate(template, { symbol }, base), validateHealth, 'health', live);

export const loadMoves = (template, symbol, base, live) =>
  loadChecked(fillTemplate(template, { symbol }, base), validateMoves, 'moves', live);

export const loadNotes = (template, symbol, base, live) =>
  loadChecked(fillTemplate(template, { symbol }, base), validateNotes, 'notes', live);

export const loadContracts = (template, symbol, base, live) =>
  loadChecked(fillTemplate(template, { symbol }, base), validateContracts, 'contracts', live);

/** The format, the check and the loader of each feed that is served one symbol at a time. */
export const SYMBOL_FEEDS = {
  grid: { format: GRID_FORMAT, validate: validateGrid, load: loadGrid },
  profile: { format: PROFILE_FORMAT, validate: validateProfile, load: loadProfile },
  zones: { format: ZONES_FORMAT, validate: validateZones, load: loadZones },
  trades: { format: TRADES_FORMAT, validate: validateTrades, load: loadTrades },
  health: { format: HEALTH_FORMAT, validate: validateHealth, load: loadHealth },
  moves: { format: MOVES_FORMAT, validate: validateMoves, load: loadMoves },
  notes: { format: NOTES_FORMAT, validate: validateNotes, load: loadNotes },
  contracts: { format: CONTRACTS_FORMAT, validate: validateContracts, load: loadContracts },
};

/** Load a provider list and return its providers with `base` set to the list's own address. */
export async function loadProviders(url) {
  const data = await loadChecked(url, validateProviders, 'provider list');
  return data.providers.map((p) => ({ ...p, base: url }));
}

/**
 * Load a provider's description of itself and return it as a provider, with its feed addresses
 * made absolute (they may be written relative to the description's own address).
 */
export async function loadManifest(url) {
  let address;
  try {
    address = new URL(url);
  } catch {
    throw new FeedError('Enter the full address, starting with http or https.');
  }
  if (address.protocol !== 'http:' && address.protocol !== 'https:') throw new FeedError('Enter an address that starts with http or https.');
  const data = await loadChecked(address.href, validateManifest, 'provider description');
  const provider = { name: data.name };
  for (const key of ['kind', 'description', 'pricedBy']) if (data[key]) provider[key] = data[key];
  if (data.ranked) provider.ranked = resolveTemplate(data.ranked, address.href);
  for (const key of SYMBOL_KEYS) {
    if (data[key]) Object.assign(provider, { [key]: resolveTemplate(data[key], address.href), symbols: data.symbols });
  }
  return provider;
}

/** The shortest "refreshSeconds" among some feeds, in milliseconds, or 0 when none asks to be read again. */
export function refreshDelay(feeds) {
  const asked = feeds.map((feed) => feed?.refreshSeconds).filter(isNum);
  return asked.length ? Math.max(MIN_REFRESH_SECONDS, Math.min(...asked)) * 1000 : 0;
}

// ---------- display helpers ----------

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "2023-01-06" becomes "Jan 6". Anything else is returned unchanged. */
export function shortDate(text) {
  if (typeof text !== 'string' || !ISO_DATE.test(text)) return String(text);
  const [, m, d] = text.split('-').map(Number);
  return `${MONTHS[m - 1]} ${d}`;
}

export function longDate(text) {
  if (typeof text !== 'string' || !ISO_DATE.test(text)) return String(text);
  return `${shortDate(text)}, ${text.slice(0, 4)}`;
}

/**
 * A feed's "as of" moment in the reader's own time, with the zone named: "Dec 14, 2026, 10:35 AM CST".
 * A time with no zone beside it reads as the wrong hour to anyone in another zone.
 * `zone` is for the tests. The views leave it out.
 */
export function formatAsOf(text, zone) {
  const time = Date.parse(text);
  if (Number.isNaN(time)) return '';
  return new Date(time).toLocaleString(undefined, {
    year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short', timeZone: zone,
  });
}

/** An age in a few characters: "8m" under an hour, "1h 05m" under two days, then "3d". "–" for no age. */
export function formatAge(ms) {
  if (!isNum(ms) || ms < 0) return '–';
  const minutes = Math.floor(ms / 60000);
  if (minutes < 60) return `${minutes}m`;
  if (minutes < 2880) return `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, '0')}m`;
  return `${Math.floor(minutes / 1440)}d`;
}

export function formatMoney(value) {
  return isNum(value) ? `$${value.toFixed(2)}` : '–';
}

/** A money gap with its sign: 228 becomes "+$228", -5.4 becomes "-$5.40". Whole dollars from ten up. */
export function formatGap(value) {
  if (!isNum(value)) return '–';
  const size = Math.abs(value);
  return `${value > 0 ? '+' : value < 0 ? '-' : ''}$${size.toFixed(size < 10 ? 2 : 0)}`;
}

/** 0.172 becomes "+17%". Values are fractions, not percentages. */
export function formatPercent(value) {
  if (!isNum(value)) return '–';
  const pct = Math.round(value * 100);
  return `${pct > 0 ? '+' : ''}${pct}%`;
}

/**
 * The heading over a column of a feed's values: the feed's own name for them, and its unit in brackets when
 * the values are plain numbers. "Distance from its own expiry (vol pts)". A column under it prints the numbers
 * alone (formatValue with no unit), so a long unit is said once and not on every line.
 */
export function valueHeading(feed, fallback = 'gap') {
  const name = (isStr(feed?.valueName) && feed.valueName) || fallback;
  const unit = feed?.valueFormat === 'number' && isStr(feed.valueUnit) ? feed.valueUnit : '';
  return name.charAt(0).toUpperCase() + name.slice(1) + (unit ? ` (${unit})` : '');
}

/**
 * A feed value as text. "percent" (the default) takes a fraction: 0.172 becomes "+17%".
 * "number" prints the number itself with its sign and the feed's unit: 182 becomes "+182 $M".
 */
export function formatValue(value, format = 'percent', unit = '') {
  if (!isNum(value)) return '–';
  if (format !== 'number') return formatPercent(value);
  const size = Math.abs(value);
  const digits = size < 10 ? 2 : size < 100 ? 1 : 0;
  const text = size.toLocaleString('en-US', { maximumFractionDigits: digits });
  const sign = value > 0 ? '+' : value < 0 ? '-' : '';
  return `${sign}${text}${unit ? ` ${unit}` : ''}`;
}
