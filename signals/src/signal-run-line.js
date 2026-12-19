// <signal-run-line provider="signalshopper" symbol="SPY"></signal-run-line>
// The run line: one line over a page's views that says which run a provider shows.
//   - when the run was put up, on the Central clock, with the reader's own time as the hover title
//   - how long ago that was, counting up by itself
//   - how many of the provider's listed symbols the run holds, and the symbols as small links. They are
//     the run's own or they are not drawn: while a new run's symbols are being read the line shows its
//     time and no count, and keeps the room
//   - "New run" for a minute when another run arrives while the page is open. Never of a run that is
//     already late by the rule below: the line does not say "New run" and "No new run" at once
//   - an amber warning when the run is older than it should be, by the rule of the owner's alert
//
//   provider    a provider's id in the provider list
//   providers   address of a different provider list. Defaults to the providers.json next to this project.
//   symbol      the symbol on show, whose link is drawn as the current one
//   named       put the provider's name at the start of the line, where the page draws more than one line
//   picker      the page has a symbol picker of its own (the Symbols page). The line then draws no symbol links:
//               the picker lists them. A listed symbol the run has no file for is still named, struck through,
//               and the count is a button that fires "ss-open-picker" for the page to open its picker
// A symbol's link fires "ss-pick" with the symbol in event.detail. A page that takes the pick calls
// preventDefault() on it. Left alone, the link is followed: the same page with ?symbol= set.
//
// It is for a provider whose feeds are held in the database (`"live": true` or `"live": "only"` in the
// provider list, feeds/README.md). For any other provider, and for a visitor who may not read the
// provider's row, it draws nothing and takes no room.
//   "live": "only"   with nobody signed in, nothing is asked: no read and no socket
//   "live": true     the line asks whoever is looking, as that provider's views do, and the database's
//                    rule decides (feeds/schema.sql). No row, no line, and the symbols are not asked for
//
// IT ONLY ADDS. Whatever goes wrong here (no row, no socket, a read that fails or does not answer, a
// clock that is wrong) the line draws nothing, or draws less, and the views under it are not touched.
// A failed check is labelled separately from a confirmed delay. Neither gives an engine diagnosis.
//
// WHAT IT READS. Times, counts and the names of symbols. No figure of any feed. From the database it
// asks what the pages already ask, and nothing per symbol:
//   - the provider's one small row, { provider, run, shown_at }, through the read every view shares
//     (liveFor().shown in src/source.js), so a look that a view has just made serves the line too
//   - the symbols the run holds a file for (feedSymbols in src/desk.js), once for each run it shows
// It is told of another run by the page's one listener (src/runs.js), as a view is.
//
// THE LIST OF SYMBOLS it counts against is the provider's own entry in the provider list: its "symbols".
// That is a committed list, so it says what should be there whatever a run holds.
//
// WHEN IT WARNS. The rule and the calendar are the alert's own (src/run-due.js):
//   - on a trading day, from 8:00 PM Central, the run shown must have been put up since 5:00 PM that day.
//     That holds until 8:00 PM on the next trading day.
//   - while the market is open, the run shown must be younger than DAY_OLDER_MS. This holds only once a
//     run has been put up since the open that day, so there is no warning before the day's runs start.
//   - never on a Saturday, a Sunday or a holiday of the exchange.
//   - the holidays are known to KNOWN_UNTIL. After that day a holiday is taken for a trading day, so a
//     warning ends with one sentence that says so.
// Before it warns it reads the row once more, and again every CONFIRM_MS while the warning stands. A
// page that has lost its connection therefore does not say the runs have stopped.

import { loadProviders } from './feed.js';
import { DEFAULT_PROVIDERS_URL, liveFor, hearRuns } from './source.js';
import { createDesk } from './desk.js';
import { DESK } from './desk-config.js';
import { BASE_CSS, el } from './styles.js';
import { DUE, KNOWN_UNTIL, due, late } from './run-due.js';

const MINUTE = 60000;

/** While the market is open, a run older than this is late. A run is made about every five minutes. */
export const DAY_OLDER_MS = 20 * MINUTE;
/** When the market opens, in minutes after midnight on the Central clock: 8:30 AM. */
export const DAY_FROM = 8 * 60 + 30;
/** The page's rule. The night's hours are the alert's own (DUE in src/run-due.js): 5:00 PM and 8:00 PM. */
export const RULE = { dayOlder: DAY_OLDER_MS, dayFrom: DAY_FROM, dayBegun: true, quietWhenShut: true };
/** How long "New run" stays up. */
export const NEW_MS = MINUTE;
/** How often the line looks at the clock. It asks the database nothing then, unless a line below says so. */
export const TICK_MS = 10000;
/** A run put up later than this after "now" means the reader's clock is wrong: nothing is drawn. */
export const CLOCK_SLACK_MS = 2 * MINUTE;
/** While a warning stands, the row is read again this often. A warning needs a read no older than this. */
export const CONFIRM_MS = 5 * MINUTE;
/** How long a read that failed waits before it is tried again. */
export const RETRY_MS = MINUTE;
/** How long a read has to answer. After that it has failed. */
export const READ_WAIT_MS = 8000;
// A read asked for at one look of the clock is in by the next but one.
const GRACE_MS = 2 * TICK_MS;

const ZONE = DUE.zone;
const ZONE_NAME = 'Central';
const ZONE_SHORT = 'CT'; // the same clock in the line itself, which is kept short

// Newer browsers put a narrow space before "AM". A plain one reads the same and is the same everywhere.
const plain = (text) => text.replace(/[  ]/g, ' ');
const format = (options, ms) => plain(new Intl.DateTimeFormat('en-US', { timeZone: ZONE, ...options }).format(new Date(ms)));
const clockOf = (ms) => format({ hour: 'numeric', minute: '2-digit' }, ms); // "10:35 AM"
const dayOf = (ms) => format({ weekday: 'short', month: 'short', day: 'numeric' }, ms); // "Mon, Dec 14"
const dateOf = (ms) => format({ year: 'numeric', month: '2-digit', day: '2-digit' }, ms);
// The last day whose holidays are known, as a reader would write it: "Dec 31, 2028".
const KNOWN_DAY = plain(new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', year: 'numeric', month: 'short', day: 'numeric' }).format(new Date(`${KNOWN_UNTIL}T12:00:00Z`)));

/** A moment on the Central clock: "10:35 AM Central", with the day before it when that is not today. */
export function centralTime(ms, now = ms) {
  const time = `${clockOf(ms)} ${ZONE_NAME}`;
  return dateOf(ms) === dateOf(now) ? time : `${dayOf(ms)}, ${time}`;
}

/** The same moment on the reader's own clock, with its zone named: "Mon, Dec 14, 11:35 AM EST". */
export function localTime(ms) {
  try {
    return plain(new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' }).format(new Date(ms)));
  } catch {
    return '';
  }
}

/** A length of time in a few words: "3 min", "1 h 5 min", "3 days". */
export function lasting(ms) {
  const minutes = Math.max(0, Math.floor(ms / MINUTE));
  if (minutes < 60) return `${minutes} min`;
  if (minutes < 2880) return minutes % 60 ? `${Math.floor(minutes / 60)} h ${minutes % 60} min` : `${Math.floor(minutes / 60)} h`;
  return `${Math.floor(minutes / 1440)} days`;
}

/**
 * How long ago, in as few words as say it: "just now" under a minute, "3 min ago" under an hour, then whole
 * hours with no minutes, "19 h ago", and days from two, "3 days ago". The moment itself is beside it on the line,
 * for a reader who wants the minute.
 */
export function agoWords(ms) {
  if (ms < MINUTE) return 'just now';
  const minutes = Math.floor(ms / MINUTE);
  if (minutes < 60) return `${minutes} min ago`;
  return minutes < 2880 ? `${Math.floor(minutes / 60)} h ago` : `${Math.floor(minutes / 1440)} days ago`;
}

/**
 * When the run was put up, as the line draws it: "Fri, Dec 18, 5:02 PM CT". The day is always there, today too,
 * and the Central clock is "CT" here, where a sentence spells it out (centralTime).
 */
export function publishedWords(ms) {
  return `${dayOf(ms)}, ${clockOf(ms)} ${ZONE_SHORT}`;
}

/**
 * Whether a line starts with its provider's name. A page with more than one line asks for names (`named`), to tell
 * them apart. With one line drawn there is nothing to tell apart, and the name would say again what the page is of.
 *   named   the page asked for names
 *   name    the provider's name
 *   lines   how many run lines the page is drawing, this one among them
 */
export function nameShown({ named = false, name = '', lines = 0 } = {}) {
  return Boolean(named) && Boolean(name) && lines > 1;
}

/**
 * The run's symbols set beside the provider's listed ones:
 *   { count, missing, symbols: [{ symbol, held }] }
 * `count` is "18 of 18 symbols". A listed symbol the run has no file for is there with `held` false. A
 * symbol the run holds that is not listed follows the listed ones, and the count says "and 2 more".
 * Null when what the run holds is not known.
 */
export function countSymbols(listed, held) {
  if (!Array.isArray(held) || !held.length) return null;
  const list = Array.isArray(listed) ? listed : [];
  const more = held.filter((symbol) => !list.includes(symbol)).sort();
  const have = list.filter((symbol) => held.includes(symbol)).length;
  const word = (n) => (n === 1 ? 'symbol' : 'symbols');
  const count = list.length
    ? `${have} of ${list.length} ${word(list.length)}${more.length ? `, and ${more.length} more` : ''}`
    : `${more.length} ${word(more.length)}`;
  return {
    count,
    missing: list.length - have,
    symbols: [...list.map((symbol) => ({ symbol, held: held.includes(symbol) })), ...more.map((symbol) => ({ symbol, held: true }))],
  };
}

/**
 * The symbols the line draws after its count: all of them, the run's own as links and a missing one struck
 * through. On a page with a symbol picker of its own (`picker`), only the missing ones: the picker lists the rest.
 */
export function symbolsDrawn(symbols, picker = false) {
  return picker ? symbols.filter((one) => !one.held) : symbols;
}

/** The warning for a run put up at `shown`, at the moment `now`. Empty when the run is not late. */
export function staleWords(shown, now, rule = RULE, is = due(now, rule)) {
  const behind = late(shown, now, rule, is);
  if (!behind) return '';
  const none = `No new run for ${lasting(now - shown)}.`;
  // Past the last day whose holidays are listed, a holiday looks like any weekday. The warning owns up to it.
  const calendar = is.past ? ` This page knows the exchange's holidays only to ${KNOWN_DAY}, so a holiday can look like a late run.` : '';
  if (behind.rule === 'night') return `${none} The night's run of ${dayOf(behind.night.from)} was due by ${clockOf(behind.night.due)} ${ZONE_NAME}.${calendar}`;
  return `${none} While the market is open a new run is expected within ${lasting(rule.dayOlder)}.${calendar}`;
}

// shown_at is a publication time. The reader feed has no close receipt or engine stop reason.
export function publicationNotice({ provider, row, now, state, failed }) {
  if (failed) return {
    heading: 'Update unverified · Check again shortly',
    detail: 'The publication check failed. The page will retry. Check the publication and signal times before relying on these values.',
  };
  if (!row) return null;
  if (!state) return {
    heading: 'Publication time unverified · Check your clock',
    detail: 'The publication time is ahead of this device. Check its date and time, then reload.',
  };
  if (state.stale) return {
    heading: 'Update overdue · Earlier signals shown',
    detail: state.stale + ' Check for a newer publication before using these signals.',
  };
  const session = provider === 'signalshopper' ? due(row.at, RULE) : null;
  if (provider === 'signalshopper' && !session.past && session.day &&
      row.at < session.day.until && now >= session.day.until && dateOf(row.at) === dateOf(now)) {
    return {
      heading: 'Closing update unconfirmed · Check signal times',
      detail: 'The last confirmed publication was before the ' + clockOf(session.day.until) +
        ' Central close. A closing update is unconfirmed. Check each signal’s observation time, even after a newer publication.',
    };
  }
  if (state.calendar) return {
    heading: 'Trading calendar unverified',
    detail: state.calendar,
  };
  return null;
}

/**
 * What the line says at a moment, or null for nothing at all.
 *   row       { run, at }: the run shown and the moment it was put up
 *   listed    the provider's listed symbols
 *   held      the symbols this run holds a file for, or null when that is not known. Never another run's
 *   reading   whether they are being read at this moment. The page keeps their room until they are in
 *   newUntil  "New run" is up until this moment, and only while the run is not late
 *   sure      whether the row was read a moment ago. Without that there is no warning
 *   said      { run, words } for a screen reader, once for each run that arrives
 */
export function lineState({ name = '', row, listed, held, reading = false, now, newUntil = 0, sure = true, said = null }) {
  if (!row || !Number.isFinite(row.at) || !Number.isFinite(now)) return null;
  if (row.at - now > CLOCK_SLACK_MS) return null; // the reader's clock is behind: say nothing
  const symbols = countSymbols(listed, held);
  // Late by the rule, whether or not the page may say so. A late run is never called new.
  const calendar = due(now, RULE);
  const behind = staleWords(row.at, now, RULE, calendar);
  return {
    name,
    run: row.run,
    iso: new Date(row.at).toISOString(),
    time: centralTime(row.at, now),
    local: localTime(row.at),
    age: agoWords(Math.max(0, now - row.at)),
    fresh: now < newUntil && !behind,
    count: symbols ? symbols.count : '',
    missing: symbols ? symbols.missing : 0,
    symbols: symbols ? symbols.symbols : [],
    reading: Boolean(reading) && !symbols,
    stale: sure ? behind : '',
    calendar: calendar.past && !(sure && behind) ? `The exchange calendar ends on ${KNOWN_DAY}. This page treats every weekday after that as a full trading day.` : '',
    said,
  };
}

/**
 * The count button, which folds the symbols under it on a phone: { shown, words }.
 * It carries the run's own count. While another run's symbols are being read it stays where it was and
 * says "Symbols", with no count, since none is known: a reader who is on it with the keyboard is then not
 * put off it at every new run. With no symbols and no read there is nothing to fold, and no button.
 *   state   what lineState gives
 *   was     whether the button was shown at the draw before
 */
export function foldButton(state, was = false) {
  if (state?.symbols?.length) return { shown: true, words: state.count };
  if (state?.reading && was) return { shown: true, words: 'Symbols' };
  return { shown: false, words: '' };
}

/** Whether the "New run" badge is up: while the run is new, with no notice and no missing symbol beside it. */
export function newBadge(state, notice = null) {
  return Boolean(state?.fresh) && !notice && !(state.missing > 0);
}

/**
 * What the hidden line a screen reader is told by holds after a draw: { words, told }.
 * It says "New run, put up at …" while the badge is up, and only then. The words are put there when the badge
 * goes up, and taken out at the draw that takes it down, so a reader who comes to the line later hears no
 * stale "New run". A notice's heading, which the element puts there itself, is left as it is.
 *   state, notice   what the line draws
 *   words           what the hidden line holds now
 *   told            the "New run" words this put there last, or ''
 */
export function spoken({ state, notice = null, words = '', told = '' }) {
  if (newBadge(state, notice) && state.said) return { words: state.said.words, told: state.said.words };
  return { words: told && words === told ? '' : words, told: '' };
}

/**
 * The line's reads and its clock, with no page: the element below draws what this hands to `draw`.
 *   provider   the provider's entry in the provider list: { id, name, symbols }
 *   live       how its row is read: what liveFor(provider) gives, { only, signedIn(), shown(id) }.
 *              Without it nothing is asked and nothing is drawn.
 *   symbols    (id) => the symbols the run shown holds a file for
 *   draw       (state) => {}: called when what the line says changes. Null means draw nothing
 *   hear       (on) => {}: told whether the line wants to hear of new runs
 *   now, timers, hidden   stand-ins for tests
 * It answers { renew(), look(), stop() }. renew() is for when the provider shows another run.
 */
export function createRunLine({
  provider, live, symbols = async () => null, draw = () => {}, hear = () => {},
  now = () => Date.now(),
  timers = { set: (run, wait) => setTimeout(run, wait), clear: (timer) => clearTimeout(timer) },
  hidden = () => false,
}) {
  const listed = Array.isArray(provider?.symbols) ? provider.symbols : [];
  let row = null; // { run, at }
  let held = null; // the symbols of the run shown, or null
  let heldRun = null; // the run they were read for. Symbols are drawn only beside that run's own time
  let newUntil = 0;
  let said = null;
  let readAt = 0; // when the row was last asked for
  let readOk = false; // and whether it answered
  let failedAt = null; // when a read last failed, until one works
  let invalidTime = false;
  let coverageUnknown = false; // the read of this run's symbols failed
  let coverageAt = 0; // and when it did
  let asked = false; // whether the row has been asked for as who the reader is now
  let reading = false;
  let turn = 0;
  let timer = 0;
  let fade = 0; // takes "New run" down when its minute is over
  let stopped = false;
  let drawn;

  // Nobody signed in is told nothing of a provider that is for signed-in people ("live": "only"), and asks
  // nothing. A provider marked "live": true is asked about whoever is looking: the database decides.
  const may = () => {
    try {
      return Boolean(live) && !(live.only && !live.signedIn());
    } catch {
      return false;
    }
  };

  function show() {
    if (stopped) return;
    const at = now();
    const sure = readOk && at - readAt <= CONFIRM_MS + GRACE_MS;
    // A count is the run's own or there is none: symbols read for another run are never handed on.
    const own = row && heldRun === row.run ? held : null;
    let state = null;
    try {
      state = lineState({ name: provider?.name || '', row, listed, held: own, reading: reading && !own, now: at, newUntil, sure, said });
    } catch {
      state = null;
    }
    let notice = null;
    if (asked && may()) {
      notice = publicationNotice({ provider: provider.id, row, state, now: at, failed: failedAt !== null });
      if (invalidTime && !notice) notice = {
        heading: 'Publication unverified · Reload to check',
        detail: 'The provider returned an incomplete publication record. Confirm the date and time before relying on the signals.',
      };
      if (coverageUnknown && state) notice = {
        heading: [notice?.heading, 'Symbol coverage unverified'].filter(Boolean).join(' · '),
        detail: [notice?.detail, 'Reload to check which symbols are included.'].filter(Boolean).join(' '),
      };
    }
    const key = JSON.stringify([state, notice]);
    if (key === drawn) return;
    drawn = key;
    try { draw(state, notice); } catch { /* a page that cannot draw the line goes without it */ }
  }

  function clear() {
    row = null;
    invalidTime = coverageUnknown = false;
    held = null;
    heldRun = null;
    newUntil = 0;
    said = null;
  }

  // An answer, or a failure when none comes in time.
  const within = (asking) => new Promise((resolve, reject) => {
    const slow = timers.set(() => reject(new Error('no answer')), READ_WAIT_MS);
    Promise.resolve().then(asking).then(
      (value) => { timers.clear(slow); resolve(value); },
      (error) => { timers.clear(slow); reject(error); },
    );
  });

  async function read() {
    const mine = ++turn;
    reading = true;
    try {
      // When a run arrives every view is told in turn. Waiting one step lets one request serve them all.
      await null;
      if (stopped || mine !== turn) return;
      if (!may()) {
        asked = false;
        failedAt = null;
        clear();
        hear(false);
        return;
      }
      asked = true;
      hear(true);
      let got;
      try {
        got = await within(() => live.shown(provider.id));
      } catch {
        if (stopped || mine !== turn) return;
        // Keep the last publication and flag the failed check. A lost connection cannot prove a stop.
        readAt = now();
        readOk = false;
        failedAt = readAt;
        return;
      }
      if (stopped || mine !== turn) return;
      readAt = now();
      readOk = true;
      failedAt = null;
      const at = Date.parse(got?.shown_at);
      invalidTime = false;
      if (!got || typeof got.run !== 'string' || !got.run || !Number.isFinite(at)) {
        clear(); // A missing row may mean the reader has no access.
        invalidTime = Boolean(got);
        return;
      }
      if (row && row.run !== got.run) {
        // Another run. What the run before held says nothing of this one, so it goes before anything is drawn.
        held = null;
        heldRun = null;
        coverageUnknown = false;
        if (fade) timers.clear(fade);
        fade = 0;
        if (late(at, readAt, RULE)) {
          // New to this page, and late already: the page was out of sight, or could not ask, while it came.
          // It is not called new, to the eye or to a screen reader.
          newUntil = 0;
          said = null;
        } else {
          newUntil = readAt + NEW_MS;
          said = { run: got.run, words: `New run, put up at ${centralTime(at, readAt)}.` };
          fade = timers.set(() => { fade = 0; show(); }, NEW_MS);
        }
      }
      row = { run: got.run, at };
      if (heldRun === got.run) return;
      show(); // the time now, with no count, and the symbols when they are in
      let list = null;
      try {
        list = await within(() => symbols(provider.id));
      } catch {
        list = null;
      }
      if (stopped || mine !== turn) return;
      held = Array.isArray(list) && list.length ? list.filter((symbol) => typeof symbol === 'string') : null;
      heldRun = held ? got.run : null;
      coverageUnknown = !Array.isArray(list); // said until a later read works
      coverageAt = now();
    } finally {
      if (mine === turn) reading = false;
      show();
    }
  }

  // One look at the clock. It draws the age anew, and reads the row only when one of these holds: the
  // reader has signed in since, a read failed a while ago (of the row, or of the run's symbols), or a warning
  // is due and needs the row read afresh.
  function look() {
    if (stopped) return;
    const at = now();
    if (!may()) {
      if (asked || row) {
        asked = false;
        clear();
        hear(false);
      }
      return show();
    }
    let wanted = false;
    if (!asked) wanted = true;
    else if (failedAt !== null) wanted = at - failedAt >= RETRY_MS;
    else if (row && coverageUnknown && at - coverageAt >= RETRY_MS) wanted = true;
    else if (row && late(row.at, at, RULE)) wanted = at - readAt >= CONFIRM_MS;
    if (wanted && !reading) read();
    return show();
  }

  function tick() {
    timer = 0;
    if (stopped) return;
    timer = timers.set(tick, TICK_MS);
    if (!hidden()) look();
  }

  read();
  timer = timers.set(tick, TICK_MS);

  return {
    renew: () => { if (!stopped) read(); },
    look,
    stop() {
      stopped = true;
      turn += 1;
      if (timer) timers.clear(timer);
      if (fade) timers.clear(fade);
      timer = 0;
      fade = 0;
    },
  };
}

// ---------- the element ----------

const CSS = `
${BASE_CSS}
:host {
  --_warn-bg: var(--ss-warn-bg, var(--warn-bg, #fbeed0));
  --_warn-text: var(--ss-warn-text, var(--warn-text, #6b4a00));
  padding: 6px 16px; font-size: 13px;
}
@media (prefers-color-scheme: dark) {
  :host(:not([theme="light"])) { --_warn-bg: var(--ss-warn-bg, var(--warn-bg, #43330c)); --_warn-text: var(--ss-warn-text, var(--warn-text, #f3d48a)); }
}
:host([theme="dark"]) { --_warn-bg: var(--ss-warn-bg, var(--warn-bg, #43330c)); --_warn-text: var(--ss-warn-text, var(--warn-text, #f3d48a)); }
/* Nothing to say: no frame and no room. */
:host(:not([data-on])) { display: none !important; }
.line { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
.top { display: flex; align-items: baseline; flex-wrap: wrap; gap: 2px 14px; min-width: 0; }
.when { display: inline-flex; align-items: baseline; flex-wrap: wrap; gap: 0 6px; min-width: 0; }
.when > :not(.name) { white-space: nowrap; }
/* A provider's name can be long. It wraps inside the card, in the middle of a word if it must. */
.name { font-weight: 600; min-width: 0; max-width: 100%; white-space: normal; overflow-wrap: anywhere; }
.label, .age, .count { color: var(--_muted); }
time { font-weight: 600; font-variant-numeric: tabular-nums; text-decoration: underline dotted var(--_line); text-underline-offset: 3px; cursor: help; }
.age { font-variant-numeric: tabular-nums; }
.new { color: var(--_buy); border: 1px solid currentColor; border-radius: 999px; padding: 0 9px; font-size: 12px; font-weight: 600; white-space: nowrap; }
.count { white-space: nowrap; }
/* On a page with a symbol picker the count opens it: a quiet button, the count's own colour. */
.pick { font: inherit; color: var(--_muted); background: transparent; border: 0; padding: 0; cursor: pointer; text-decoration: underline dotted var(--_line); text-underline-offset: 3px; }
.pick:hover { color: var(--_text); }
.pick:focus-visible { outline: 2px solid var(--_focus); outline-offset: 2px; border-radius: 3px; }
.fold {
  display: none; align-items: baseline; gap: 6px; font: inherit; color: var(--_muted); background: transparent;
  border: 0; padding: 0; cursor: pointer; white-space: nowrap;
}
.fold::after { content: "▾"; font-size: 11px; }
.fold[aria-expanded="true"]::after { content: "▴"; }
.fold:focus-visible, a:focus-visible { outline: 2px solid var(--_focus); outline-offset: 2px; border-radius: 3px; }
.syms { display: flex; flex-wrap: wrap; align-items: baseline; gap: 2px 10px; min-width: 0; }
.sym { font-size: 12px; font-variant-numeric: tabular-nums; color: var(--_text); }
a.sym { text-decoration: underline; text-decoration-color: var(--_line); text-underline-offset: 3px; }
a.sym:hover { text-decoration-color: currentColor; }
a.sym[aria-current] { font-weight: 700; text-decoration-color: currentColor; }
.gone { color: var(--_sell); text-decoration: line-through; }
.stale {
  margin: 0; padding: 0 10px; border-radius: 8px; overflow-wrap: anywhere;
  background: var(--_warn-bg); color: var(--_warn-text);
}
.stale summary { cursor: pointer; padding: 7px 0; font-weight: 600; }
.stale summary:focus-visible { outline: 2px solid currentColor; outline-offset: 1px; }
.stale span { display: block; padding-bottom: 8px; }
/* On a phone the symbols fold under their count, and a link is a little easier to press. */
@media (max-width: 700px) {
  .when > :not(.name) { white-space: normal; }
  .count { display: none; }
  .fold { display: inline-flex; }
  .syms { flex-basis: 100%; gap: 0 4px; }
  .syms[data-folded] { display: none; }
  .sym { padding: 5px 5px; font-size: 13px; }
  :host([picker]) .count.pick { display: inline; }
  :host([picker]) .syms { flex-basis: auto; }
}
`;

const lists = new Map(); // a provider list's address → a promise of it, as it is committed
function committed(url) {
  if (!lists.has(url)) {
    lists.set(url, loadProviders(url).catch((error) => {
      lists.delete(url);
      throw error;
    }));
  }
  return lists.get(url);
}

let desk = null;
const link = () => (desk ||= createDesk(DESK));

// In a browser this is an element. Where there is none (the tests), the class is still read and never made.
const Element = globalThis.HTMLElement || class {};

export class SignalRunLine extends Element {
  static observedAttributes = ['provider', 'providers', 'symbol', 'named', 'picker'];

  #root = this.attachShadow({ mode: 'open' });
  #top = null;
  #name = el('span', { class: 'name', hidden: '' });
  #time = el('time');
  #age = el('span', { class: 'age' });
  #new = el('span', { class: 'new', text: 'New run', hidden: '' });
  #count = el('span', { class: 'count' });
  #pick = el('button', { class: 'count pick', type: 'button', title: 'Open the symbol list', 'aria-haspopup': 'listbox', hidden: '' });
  #fold = el('button', { class: 'fold', type: 'button', 'aria-controls': 'syms', hidden: '' });
  #syms = el('span', { class: 'syms', id: 'syms' });
  #staleWords = el('span');
  #notice = null;
  #noticeHead = el('summary');
  #stale = el('details', { class: 'stale', hidden: '' }, this.#noticeHead, this.#staleWords);
  #say = el('div', { class: 'sr', role: 'status', 'aria-live': 'polite' });
  #model = null;
  #state = null;
  #pointed = '';
  #told = ''; // the "New run" words put in the hidden line, while they are there
  #open = null; // the reader's own choice to unfold the symbols on a phone, once they have made one
  #symsKey = '';
  #place = ''; // the symbol whose link the reader was on when a new run took the links down
  #queued = false;
  #home = null; // the document or shadow root the line is in, kept for when it leaves
  #seen = () => { if (!document.hidden) this.#model?.look(); };
  // A press anywhere on the page while the links are down: the reader has gone elsewhere, and is not put back.
  #pressed = () => { this.#place = ''; };

  constructor() {
    super();
    const when = el('span', { class: 'when' }, this.#name, el('span', {}, el('span', { class: 'label', text: 'Published ' }), this.#time), this.#age);
    this.#top = el('div', { class: 'top' }, when, this.#new, this.#count, this.#pick, this.#fold, this.#syms);
    this.#pick.addEventListener('click', () => this.dispatchEvent(new CustomEvent('ss-open-picker', { bubbles: true, composed: true })));
    this.#root.append(el('style', { text: CSS }), el('div', { class: 'line' }, this.#top, this.#stale), this.#say);
    this.#fold.addEventListener('click', () => {
      this.#open = this.#fold.getAttribute('aria-expanded') !== 'true';
      this.#render();
    });
    this.#syms.addEventListener('click', (event) => {
      const picked = event.target?.closest?.('a[data-symbol]');
      if (!picked || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const pick = new CustomEvent('ss-pick', { bubbles: true, composed: true, cancelable: true, detail: { symbol: picked.dataset.symbol } });
      // A page that took the pick shows the symbol itself. Otherwise the link is followed.
      if (!this.dispatchEvent(pick)) event.preventDefault();
    });
  }

  connectedCallback() {
    if (!this.hasAttribute('role')) this.setAttribute('role', 'group');
    if (!this.hasAttribute('aria-label')) this.setAttribute('aria-label', 'The run these signals are from');
    document.addEventListener('visibilitychange', this.#seen);
    document.addEventListener('pointerdown', this.#pressed, true);
    this.#home = this.getRootNode();
    this.#queue();
  }

  disconnectedCallback() {
    document.removeEventListener('visibilitychange', this.#seen);
    document.removeEventListener('pointerdown', this.#pressed, true);
    this.#stop();
    this.#pointed = '';
  }

  attributeChangedCallback() {
    if (this.isConnected) this.#queue();
  }

  /** The provider shows another run (src/source.js, hearRuns). */
  renew() {
    this.#model?.renew();
  }

  // Several attributes set in one go are taken once.
  #queue() {
    if (this.#queued) return;
    this.#queued = true;
    queueMicrotask(() => {
      this.#queued = false;
      this.#point().catch(() => this.#stop());
    });
  }

  #stop() {
    this.#model?.stop();
    this.#model = null;
    this.#state = null;
    this.#notice = null;
    try { hearRuns(this, null); } catch { /* nothing was listened for */ }
    this.#render();
  }

  async #point() {
    const id = this.getAttribute('provider') || '';
    const listUrl = new URL(this.getAttribute('providers') || DEFAULT_PROVIDERS_URL, document.baseURI).href;
    const key = `${listUrl} ${id}`;
    if (key === this.#pointed) return this.#render(); // the symbol on show changed, and nothing else
    this.#stop();
    this.#pointed = key;
    if (!id || !this.isConnected) return;
    let provider = null;
    try {
      provider = (await committed(listUrl)).find((one) => one.id === id) || null;
    } catch {
      provider = null; // the page says so itself when the list cannot be read
    }
    if (key !== this.#pointed || !this.isConnected) return;
    const live = liveFor(provider);
    if (!live) return; // a provider with committed files alone, or no database set up: no line
    this.#model = createRunLine({
      provider,
      live,
      symbols: (one) => link().feedSymbols(one),
      draw: (state, notice) => { this.#state = state; this.#notice = notice; this.#render(); },
      hear: (on) => { try { hearRuns(this, on ? live : null); } catch { /* not told: the line still reads when asked */ } },
      hidden: () => document.hidden === true,
    });
  }

  // The same page with another symbol in its address, for a link that is opened in a new tab or copied.
  #address(symbol) {
    try {
      const url = new URL(location.href);
      url.searchParams.set('symbol', symbol);
      return url.href;
    } catch {
      return `?symbol=${encodeURIComponent(symbol)}`;
    }
  }

  // The run lines the page is drawing, this one among them when it draws. A line that has left the page is
  // asked of the place it was in.
  #lines() {
    const home = this.isConnected ? this.getRootNode() : this.#home;
    return [...(home?.querySelectorAll?.('signal-run-line[data-on]') || [])];
  }

  #render() {
    const state = this.#state;
    const notice = this.#notice;
    const on = Boolean(state || notice);
    const was = this.hasAttribute('data-on');
    this.toggleAttribute('data-on', on);
    // A line that comes or goes changes whether the others need their names (nameShown): they are drawn again.
    if (on !== was) for (const other of this.#lines()) if (other !== this) other.#render();
    this.#top.hidden = !state;
    this.#stale.hidden = !notice;
    if (!notice) this.#stale.open = false;
    const heading = notice?.heading || '';
    if (heading !== this.#noticeHead.textContent) {
      this.#noticeHead.textContent = heading;
      this.#say.textContent = heading;
    }
    if (this.#staleWords.textContent !== (notice?.detail || '')) this.#staleWords.textContent = notice?.detail || '';
    if (!state) {
      this.#time.textContent = this.#name.textContent = this.#age.textContent = this.#count.textContent = this.#pick.textContent = '';
      this.#pick.hidden = true;
      this.#time.removeAttribute('datetime');
      this.#time.removeAttribute('title');
      this.#fold.textContent = '';
      if (!notice) this.#say.textContent = '';
      this.#symsKey = '';
      this.#syms.replaceChildren();
      this.#top.style.minHeight = '';
      this.#fold.hidden = true; // no line: the button was not "there before" when a line is next drawn
      this.#place = ''; // and the reader's place among the links is forgotten, however soon a line returns
      return;
    }
    // A new run's symbols are being read. The run before's are taken down at once, and the line keeps the
    // height it had until the new ones are in or the read is over, so the views under it do not jump.
    if (!state.reading) this.#top.style.minHeight = '';
    else if (!this.#top.style.minHeight) this.#top.style.minHeight = `${this.#top.getBoundingClientRect().height}px`;
    const named = nameShown({ named: this.hasAttribute('named'), name: state.name, lines: this.#lines().length });
    this.#name.hidden = !named;
    this.#name.textContent = named ? state.name : '';
    this.#time.textContent = publishedWords(Date.parse(state.iso));
    this.#time.setAttribute('datetime', state.iso);
    if (state.local) this.#time.title = `Your time: ${state.local}`;
    else this.#time.removeAttribute('title');
    this.#age.textContent = `· ${state.age}`;
    this.#new.hidden = !newBadge(state, notice);

    // The symbols. On a phone they fold under their count, and open by themselves when one is missing.
    // With a picker on the page, only a missing symbol is named, unfolded, and the count is the picker's button.
    const some = state.symbols.length > 0;
    const picker = this.hasAttribute('picker');
    const drawn = symbolsDrawn(state.symbols, picker);
    const open = picker || (this.#open === null ? state.missing > 0 : this.#open);
    this.#count.hidden = !some || picker;
    this.#pick.hidden = !some || !picker;
    this.#syms.hidden = !some || !drawn.length;
    this.#count.textContent = this.#pick.textContent = state.count;
    // The button stays through the read of a new run's symbols, with no count on it (foldButton). It is
    // hidden only when there is nothing to fold, so the keyboard is not taken from a reader who is on it.
    const button = foldButton(state, !this.#fold.hidden);
    this.#fold.hidden = !button.shown || picker;
    this.#fold.textContent = button.words;
    // Through that read the button stays open or shut as it was, unless the reader has chosen for themselves.
    if (some || this.#open !== null) {
      this.#fold.setAttribute('aria-expanded', open ? 'true' : 'false');
      this.#syms.toggleAttribute('data-folded', !open);
    }
    const shown = this.getAttribute('symbol') || '';
    const key = JSON.stringify([drawn, shown, some ? this.#address('') : '']);
    if (key !== this.#symsKey) {
      // Drawn anew only when they change, so a link the reader is on is not taken from under them each minute.
      this.#symsKey = key;
      const on = this.#root.activeElement?.dataset?.symbol;
      if (on) this.#place = on;
      this.#syms.replaceChildren(...drawn.map(({ symbol, held }) => {
        if (!held) {
          return el('s', { class: 'sym gone', title: `${symbol} is on the provider's list. The run shown has no file for it.` },
            symbol, el('span', { class: 'sr', text: ', not in the run shown' }));
        }
        const one = el('a', { class: 'sym', href: this.#address(symbol), 'aria-current': symbol === shown ? 'true' : null, text: symbol });
        one.dataset.symbol = symbol;
        return one;
      }));
      // A new run takes the links down and puts its own up. A reader who was on one is put back on it,
      // unless they have gone elsewhere on the page since: to another field, or by a press anywhere (#pressed).
      if (this.#place && some) {
        const again = [...this.#syms.children].find((one) => one.dataset?.symbol === this.#place);
        const taken = document.activeElement; // the page itself when nothing is: the link that was taken down had it
        if (again && (!taken || taken.localName === 'body')) again.focus({ preventScroll: true });
      }
    }
    if (some || !state.reading) this.#place = ''; // the links are back, or the read is over without them

    // Said to a screen reader when the badge goes up, and not again when the line is drawn anew. Taken out
    // when the badge goes, so the hidden line and the badge always agree (spoken).
    const heard = spoken({ state, notice, words: this.#say.textContent, told: this.#told });
    this.#told = heard.told;
    if (heard.words !== this.#say.textContent) this.#say.textContent = heard.words;
  }
}

if (globalThis.customElements && !customElements.get('signal-run-line')) customElements.define('signal-run-line', SignalRunLine);
