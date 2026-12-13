// When a provider's run is due on the site, and whether the run it shows is late.
//
// One rule and one calendar, read by two: the owner's alert (tools/feed_shown.mjs), which tells the owner,
// and the run line on the pages (src/signal-run-line.js), which tells the reader. They read the same
// lines here, so the page and the alert do not disagree about a trading day or about the night.
//
// No page and no network. It runs in the browser and in Node.
//
// WHEN A RUN IS DUE. All times are on the clock of `zone`.
//   The night.  On a trading day the night's run starts at `nightAt`, and its signals are due on the
//               site by `nightBy`. From then until the next trading day's `nightBy`, the run shown must
//               have been put up at or after that night's start. So on a Saturday and a Sunday nothing
//               new is due, and what must be there is Friday's night.
//   The day.    Off while `dayOlder` is 0. With it, on a trading day from `dayFrom` to the close, the
//               run shown must be younger than that.
//   A trading day is Monday to Friday, less the exchange's holidays (HOLIDAYS). The close is
//   `dayUntil`, and noon on the exchange's short days (SHORT_DAYS).

const HOUR = 3600000;

/** The hours, in minutes after midnight, and the clock they are on. `dayOlder` is milliseconds. */
export const DUE = {
  nightAt: 17 * 60,
  nightBy: 20 * 60,
  dayOlder: 0, // 0: no rule by day
  dayFrom: 10 * 60 + 30,
  dayUntil: 15 * 60,
  zone: 'America/Chicago',
};

// The days the exchange is shut, and the days it shuts early (1:00 PM in New York), from its own page,
// nyse.com/markets/hours-calendars, read 12 December 2026. After the last day here every weekday is
// taken for a trading day. The alert's words say so and name this file, and so does the page's warning.
export const HOLIDAYS = [
  '2026-12-25',
  '2027-01-01', '2027-01-18', '2027-02-15', '2027-03-26', '2027-05-31', '2027-06-18', '2027-07-05', '2027-09-06', '2027-11-25', '2027-12-24',
  '2028-01-17', '2028-02-21', '2028-04-14', '2028-05-29', '2028-06-19', '2028-07-04', '2028-09-04', '2028-11-23', '2028-12-25',
];
export const SHORT_DAYS = ['2026-12-24', '2027-11-26', '2028-07-03', '2028-11-24'];
export const KNOWN_UNTIL = '2028-12-31';
const SHORT_UNTIL = 12 * 60; // 1:00 PM in New York is noon in Chicago

// The date and the minutes after midnight that a moment is, on a zone's clock.
function wall(ms, zone) {
  const part = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone: zone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
  }).formatToParts(new Date(ms)).map((one) => [one.type, one.value]));
  return { day: `${part.year}-${part.month}-${part.day}`, minutes: Number(part.hour) * 60 + Number(part.minute) };
}

/** The moment that a day ('2026-12-14') and minutes after midnight are, on a zone's clock. */
export function moment(day, minutes, zone) {
  const [year, month, date] = day.split('-').map(Number);
  const wanted = Date.UTC(year, month - 1, date, 0, minutes);
  let guess = wanted;
  for (let turn = 0; turn < 2; turn += 1) { // twice, for a day on which the clocks change
    const seen = wall(guess, zone);
    const [y, m, d] = seen.day.split('-').map(Number);
    guess += wanted - Date.UTC(y, m - 1, d, 0, seen.minutes);
  }
  return guess;
}

const step = (day, by) => new Date(Date.parse(`${day}T12:00:00Z`) + by * 24 * HOUR).toISOString().slice(0, 10);
export const tradingDay = (day) => ![0, 6].includes(new Date(`${day}T12:00:00Z`).getUTCDay()) && !HOLIDAYS.includes(day);

// What is due at a moment: the night whose signals should be there, the day's rule if it holds now, and the next night.
//   { night: { day, from, due } or null, day: { from, until } or null, next: { day, due }, past, trading }
// `past` is true when the moment is after the last day whose holidays are known. `trading` says whether
// the moment's own day is a trading day.
export function due(now, settings = {}) {
  const { nightAt, nightBy, dayOlder, dayFrom, dayUntil, zone } = { ...DUE, ...settings };
  const today = wall(now, zone).day;
  let night = null;
  for (let back = 0, day = today; back < 14 && !night; back += 1, day = step(day, -1)) {
    if (tradingDay(day) && moment(day, nightBy, zone) <= now) night = { day, from: moment(day, nightAt, zone), due: moment(day, nightBy, zone) };
  }
  let next = null;
  for (let on = 0, day = today; on < 14 && !next; on += 1, day = step(day, 1)) {
    if (tradingDay(day) && moment(day, nightBy, zone) > now) next = { day, due: moment(day, nightBy, zone) };
  }
  let day = null;
  if (dayOlder > 0 && tradingDay(today)) {
    const from = moment(today, dayFrom, zone);
    const until = moment(today, SHORT_DAYS.includes(today) ? Math.min(SHORT_UNTIL, dayUntil) : dayUntil, zone);
    if (from <= now && now <= until) day = { from, until };
  }
  return { night, day, next, past: today > KNOWN_UNTIL, trading: tradingDay(today) };
}

/**
 * Why a run put up at the moment `shown` is too old at the moment `now`, or null when it is not.
 *   { rule: 'night', since, night }   the night that was due has not put up a run
 *   { rule: 'day', since, day }       the market is open and the run is older than `dayOlder`
 * `since` is the moment from which it has been late. The night is weighed first, as the alert does.
 *
 * Two more settings, which the alert leaves off and the page turns on:
 *   dayBegun       the day's rule holds only once a run has been put up at or after `dayFrom` that day.
 *                  So nothing is called late by day before the day's runs have started.
 *   quietWhenShut  nothing is called late on a day the exchange is shut: a weekend or a holiday.
 */
export function late(shown, now, settings = {}, is = due(now, settings)) {
  const { dayOlder, dayBegun, quietWhenShut } = { ...DUE, ...settings };
  if (quietWhenShut && !is.trading) return null;
  if (is.night && shown < is.night.from) return { rule: 'night', since: is.night.due, night: is.night };
  if (is.day && now - shown > dayOlder && (!dayBegun || shown >= is.day.from)) return { rule: 'day', since: is.day.from, day: is.day };
  return null;
}
