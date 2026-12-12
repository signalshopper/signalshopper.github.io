// Deliveries: a signal a person has asked to have sent to them, and when.
// This file is the part with no network and no page in it: which signals and times there are, when the
// next delivery falls, the words for a time, and how one weekday is laid out as a line for the page to
// draw. src/desk.js keeps a person's deliveries in the database (deliveries/schema.sql).
//
// Nothing here sends anything. The sender is its own piece and is not built yet (to-dos/live-site.md).

/** The signals that can be delivered: the ones the engine works out. `perSymbol` ones are sent for one symbol. */
export const DELIVERY_SIGNALS = {
  'dealer-gamma': { title: 'Dealer Gamma', perSymbol: true },
  'probability-zones': { title: 'Probability Zones', perSymbol: true },
  'normalized-profit': { title: 'Historical Normalized Profit', perSymbol: true },
  'symbol-health': { title: 'Managed Symbol Health', perSymbol: true },
  heatmap: { title: 'Pricing Engine Heatmap', perSymbol: true },
  'top-10': { title: 'Pricing Engine Top 10', perSymbol: false },
  buys: { title: 'Pricing Engine 5 Buys', perSymbol: false },
  sells: { title: 'Pricing Engine 5 Sells', perSymbol: false },
};

/** When a delivery can be sent: a time of the morning in New York, as HHMM, or 'update' for as soon as the figures change. */
export const DELIVERY_TIMES = ['0800', '0830', '0900', '0930', '1000', 'update'];
export const DELIVERY_ZONE = 'America/New_York';

/**
 * When the site has the day's figures. The engine's night starts at 17:00 Central on a weekday and the
 * publish that follows had landed by 17:13 on 11 December 2026, so this is a little after that.
 */
export const FIGURES_UPDATE = { hour: 17, minute: 15, zone: 'America/Chicago' };

/** The most deliveries one person can keep. The database holds to the same number. */
export const DELIVERY_LIMIT = 40;

const partsIn = (date, zone) => Object.fromEntries(
  new Intl.DateTimeFormat('en-US', { timeZone: zone, weekday: 'short', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', hourCycle: 'h23' })
    .formatToParts(date).map((part) => [part.type, part.value]),
);

// The moment a wall-clock time falls on a day, in a time zone.
function momentIn(year, month, day, hour, minute, zone) {
  const guess = Date.UTC(year, month - 1, day, hour, minute);
  const shown = partsIn(new Date(guess), zone);
  return new Date(guess + (guess - Date.UTC(shown.year, shown.month - 1, shown.day, shown.hour, shown.minute)));
}

/**
 * The next weekday moment at which a clock in `zone` reads hour:minute, after `now`.
 * A market holiday is not known here: it counts as a weekday (to-dos/live-site.md has it as open).
 */
export function nextWeekdayAt(hour, minute, zone, now = new Date()) {
  for (let ahead = 0; ahead < 8; ahead += 1) {
    const day = partsIn(new Date(now.getTime() + ahead * 86_400_000), zone);
    if (day.weekday === 'Sat' || day.weekday === 'Sun') continue;
    const at = momentIn(Number(day.year), Number(day.month), Number(day.day), hour, minute, zone);
    if (at > now) return at;
  }
  return null;
}

/** When the figures next update. */
export const nextUpdate = (now = new Date()) => nextWeekdayAt(FIGURES_UPDATE.hour, FIGURES_UPDATE.minute, FIGURES_UPDATE.zone, now);

/** When a delivery at `at` (one of DELIVERY_TIMES) is next sent. */
export function nextDelivery(at, now = new Date()) {
  if (at === 'update') return nextUpdate(now);
  return nextWeekdayAt(Number(at.slice(0, 2)), Number(at.slice(2)), DELIVERY_ZONE, now);
}

/** A time in few words, for a small label: "8:30 AM ET", or "On update". */
export function timeWords(at) {
  if (at === 'update') return 'On update';
  const hour = Number(at.slice(0, 2));
  return `${hour % 12 || 12}:${at.slice(2)} ${hour < 12 ? 'AM' : 'PM'} ET`;
}

/** A time in full: "Weekdays, 8:30 AM ET", or "Weekdays, when it updates". */
export const whenWords = (at) => (at === 'update' ? 'Weekdays, when it updates' : `Weekdays, ${timeWords(at)}`);

/** Which close a delivery's figures are from. */
export const carries = (at) => (at === 'update' ? "That day's close" : 'The close before it');

/**
 * What is wrong with a delivery a person is about to add, in words, or '' when nothing is.
 * `symbols` is the list a per-symbol signal may be sent for; leave it out to skip that check.
 */
export function deliveryProblem(draft, symbols) {
  const signal = DELIVERY_SIGNALS[draft?.signal];
  if (!signal) return 'That signal cannot be delivered.';
  if (!DELIVERY_TIMES.includes(draft.at)) return 'Pick one of the times on the list.';
  const symbol = draft.symbol || '';
  if (signal.perSymbol && !symbol) return 'Pick a symbol first.';
  if (!signal.perSymbol && symbol) return `${signal.title} covers every symbol.`;
  if (symbol && !/^[A-Z][A-Z0-9.]{0,9}$/.test(symbol)) return 'That is not a symbol.';
  if (symbol && symbols && !symbols.includes(symbol)) return `${symbol} is not one of the symbols on offer.`;
  return '';
}

/** A delivery as a few words: "Dealer Gamma, SPY". */
export const deliveryName = (one) => `${DELIVERY_SIGNALS[one.signal]?.title || one.signal}${one.symbol ? `, ${one.symbol}` : ''}`;

/** The delivery that goes out soonest, with its moment: { ...delivery, when }, or null when there is none. */
export function soonest(deliveries, now = new Date()) {
  return deliveries
    .map((one) => ({ ...one, when: nextDelivery(one.at, now) }))
    .reduce((early, one) => (!early || one.when < early.when ? one : early), null);
}

const minuteIn = (date, zone) => { const parts = partsIn(date, zone); return Number(parts.hour) * 60 + Number(parts.minute); };
const hourLabel = (minute) => { const hour = Math.round(minute / 60) % 24; return `${hour % 12 || 12}${hour < 12 ? 'a' : 'p'}`; };

/**
 * One weekday laid out as a line, in the reader's own time zone, for the page to draw.
 * Answers { from, to, ticks, dots, update }, each place a share of the line from 0 to 1:
 *   ticks   [{ minute, place, label }]   every three hours: "6a", "9a", "12p"
 *   dots    [{ minute, place, names }]   one a time of day, with the deliveries that go out then
 *   update  { minute, place, names }     when the figures update, with the deliveries sent on it
 * The line runs from 6 in the morning to 6 in the evening, and further when something falls outside that.
 */
export function dayLine(deliveries, { zone = Intl.DateTimeFormat().resolvedOptions().timeZone, now = new Date() } = {}) {
  const updateAt = minuteIn(nextUpdate(now), zone);
  const timed = deliveries.map((one) => ({ minute: one.at === 'update' ? updateAt : minuteIn(nextDelivery(one.at, now), zone), name: deliveryName(one) }));
  const all = [updateAt, ...timed.map((one) => one.minute)];
  const from = Math.max(0, Math.min(360, Math.floor(Math.min(...all) / 60) * 60 - 60));
  const to = Math.min(1440, Math.max(1080, Math.ceil(Math.max(...all) / 60) * 60 + 60));
  const place = (minute) => (minute - from) / (to - from);
  const ticks = [];
  for (let minute = Math.ceil(from / 180) * 180; minute <= to; minute += 180) ticks.push({ minute, place: place(minute), label: hourLabel(minute) });
  const groups = new Map();
  for (const one of timed) groups.set(one.minute, [...(groups.get(one.minute) || []), one.name]);
  const dots = [...groups].filter(([minute]) => minute !== updateAt).sort(([a], [b]) => a - b).map(([minute, names]) => ({ minute, place: place(minute), names }));
  return { from, to, ticks, dots, update: { minute: updateAt, place: place(updateAt), names: groups.get(updateAt) || [] } };
}
