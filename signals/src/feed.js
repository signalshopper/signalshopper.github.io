// Feed formats, validation and loading for Signal Shopper.
// No dependencies: this file runs in the browser and in Node (for the tests and tools/validate.mjs).

export const RANKED_FORMAT = 'signalshopper.ranked/1';
export const GRID_FORMAT = 'signalshopper.grid/1';
export const PROFILE_FORMAT = 'signalshopper.profile/1';
export const ZONES_FORMAT = 'signalshopper.zones/1';
export const PROVIDERS_FORMAT = 'signalshopper.providers/1';
export const MANIFEST_FORMAT = 'signalshopper.provider/1';
export const MIN_REFRESH_SECONDS = 5;

const LIMITS = { items: 100, columns: 60, rows: 200, panels: 6, providers: 50, points: 500, markers: 12, bars: 400, expiries: 40, levels: 9 };
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isStr = (v) => typeof v === 'string' && v.trim().length > 0;
const isTime = (v) => isStr(v) && !Number.isNaN(Date.parse(v));

export const VALUE_FORMATS = ['percent', 'number'];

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

/** Edge is how far the model price sits from the market price: positive means the model is higher (buy side). */
export function edge(market, model) {
  if (!isNum(market) || !isNum(model) || market <= 0) return null;
  return (model - market) / market;
}

/** The edge a ranked item carries: its own `edge` if given, otherwise computed from market and model. */
export function itemEdge(item) {
  return isNum(item.edge) ? item.edge : edge(item.market, item.model);
}

export function validateRanked(feed) {
  const errors = [];
  if (!isObj(feed)) return ['The feed is not a JSON object.'];
  if (feed.format !== RANKED_FORMAT) errors.push(`"format" must be "${RANKED_FORMAT}".`);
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
  if (!isStr(feed.symbol)) errors.push('"symbol" is missing.');
  if (feed.asOf !== undefined && !isTime(feed.asOf)) errors.push('"asOf" must be a date and time, such as "2026-12-03T15:30:00Z".');
  for (const key of ['rowLabel', 'columnLabel']) {
    if (feed[key] !== undefined && !isStr(feed[key])) errors.push(`"${key}" must be text.`);
  }
  if (feed.legend !== undefined && !(isObj(feed.legend) && isStr(feed.legend.positive) && isStr(feed.legend.negative))) {
    errors.push('"legend" must have "positive" and "negative" text.');
  }
  checkValueFields(feed, errors);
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
  });
  return errors;
}

/**
 * A profile is one value at each level of a price axis (the gamma dealers would hold if the price were there, say), with a few
 * marked levels on that axis: the last price, and whatever else the provider names (a zero-gamma level).
 */
export function validateProfile(feed) {
  const errors = [];
  if (!isObj(feed)) return ['The feed is not a JSON object.'];
  if (feed.format !== PROFILE_FORMAT) errors.push(`"format" must be "${PROFILE_FORMAT}".`);
  if (!isStr(feed.symbol)) errors.push('"symbol" is missing.');
  if (feed.asOf !== undefined && !isTime(feed.asOf)) errors.push('"asOf" must be a date and time, such as "2026-12-03T15:30:00Z".');
  if (feed.levelLabel !== undefined && !isStr(feed.levelLabel)) errors.push('"levelLabel" must be text.');
  if (feed.legend !== undefined && !(isObj(feed.legend) && isStr(feed.legend.positive) && isStr(feed.legend.negative))) {
    errors.push('"legend" must have "positive" and "negative" text.');
  }
  checkValueFields(feed, errors);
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

/** The feed addresses a provider can give, and the ones served one symbol at a time. */
export const FEED_KEYS = ['ranked', 'grid', 'profile', 'zones'];
export const SYMBOL_KEYS = ['grid', 'profile', 'zones'];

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
  if (FEED_KEYS.every((key) => p[key] === undefined)) errors.push(`${at} needs a "ranked", a "grid", a "profile" or a "zones" address.`);
  if (p.ranked !== undefined && !(isStr(p.ranked) && p.ranked.includes('{side}'))) errors.push(`${at}.ranked must be an address containing {side}.`);
  if (p.grid !== undefined && !(isStr(p.grid) && p.grid.includes('{symbol}'))) errors.push(`${at}.grid must be an address containing {symbol}.`);
  if (p.profile !== undefined && !(isStr(p.profile) && p.profile.includes('{symbol}'))) errors.push(`${at}.profile must be an address containing {symbol}.`);
  if (p.zones !== undefined && !(isStr(p.zones) && p.zones.includes('{symbol}'))) errors.push(`${at}.zones must be an address containing {symbol}.`);
  if (SYMBOL_KEYS.some((key) => p[key] !== undefined) && !(Array.isArray(p.symbols) && p.symbols.length > 0 && p.symbols.every(isStr))) {
    errors.push(`${at}.symbols must list at least one symbol when "grid", "profile" or "zones" is given.`);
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
    throw new FeedError(`The feed answered with an error (${response.status}).${said}`);
  }
  try {
    return await response.json();
  } catch {
    throw new FeedError('The feed didn\'t return valid JSON.');
  }
}

async function loadChecked(url, validate, what) {
  const data = await fetchJson(url);
  const errors = validate(data);
  if (errors.length) throw new FeedError(`The ${what} feed doesn't match the format.`, errors);
  return data;
}

export const loadRanked = (template, side, base) =>
  loadChecked(fillTemplate(template, { side }, base), validateRanked, 'ranked');

export const loadGrid = (template, symbol, base) =>
  loadChecked(fillTemplate(template, { symbol }, base), validateGrid, 'grid');

export const loadProfile = (template, symbol, base) =>
  loadChecked(fillTemplate(template, { symbol }, base), validateProfile, 'profile');

export const loadZones = (template, symbol, base) =>
  loadChecked(fillTemplate(template, { symbol }, base), validateZones, 'zones');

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
  for (const key of ['kind', 'description']) if (data[key]) provider[key] = data[key];
  if (data.ranked) provider.ranked = resolveTemplate(data.ranked, address.href);
  if (data.grid) Object.assign(provider, { grid: resolveTemplate(data.grid, address.href), symbols: data.symbols });
  if (data.profile) Object.assign(provider, { profile: resolveTemplate(data.profile, address.href), symbols: data.symbols });
  if (data.zones) Object.assign(provider, { zones: resolveTemplate(data.zones, address.href), symbols: data.symbols });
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

export function formatAsOf(text) {
  const time = Date.parse(text);
  if (Number.isNaN(time)) return '';
  return new Date(time).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}

export function formatMoney(value) {
  return isNum(value) ? `$${value.toFixed(2)}` : '–';
}

/** 0.172 becomes "+17%". Values are fractions, not percentages. */
export function formatPercent(value) {
  if (!isNum(value)) return '–';
  const pct = Math.round(value * 100);
  return `${pct > 0 ? '+' : ''}${pct}%`;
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
