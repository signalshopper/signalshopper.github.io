// Times for somebody standing in front of the page: the reader's own clock time, how long ago
// that was, and the runs in the ledger laid out by day. No page and no network, so it can be
// tested. `zone` is an IANA name such as "America/Chicago"; left out, it is the reader's own.

const DAY = 86400000;
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function parts(at, zone) {
  const made = new Intl.DateTimeFormat("en-US", { timeZone: zone, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric",
                                                  hour: "numeric", minute: "numeric", second: "numeric" }).formatToParts(at);
  const out = {};
  for (const part of made) if (part.type !== "literal") out[part.type] = Number(part.value);
  return out;
}

// The reader's calendar day a moment falls on, as a count of days, so two of them can be subtracted.
export function dayNumber(at, zone) {
  const { year, month, day } = parts(new Date(at), zone);
  return Math.round(Date.UTC(year, month - 1, day) / DAY);
}

// A length of time in a few words: "40 s", "12 min", "3 h 5 min", "9 days".
export function span(ms) {
  const seconds = Math.max(0, Math.round(ms / 1000));
  if (seconds < 60) return `${seconds} s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return minutes % 60 ? `${hours} h ${minutes % 60} min` : `${hours} h`;
  const days = Math.round(hours / 24); // to the nearest day, so 47 hours is "2 days" and not "1 day"
  return days === 1 ? "1 day" : `${days} days`;
}

// A moment against the reader's clock: "just now", "15 min ago", "in 2 h".
export function since(stamp, now) {
  const ms = new Date(now).getTime() - Date.parse(stamp);
  if (Math.abs(ms) < 45000) return "just now";
  return ms > 0 ? `${span(ms)} ago` : `in ${span(-ms)}`;
}

// "3:37 PM", and the day when it is not today: "Yesterday", "Tomorrow" or "Wed 2 Dec".
export function local(stamp, now, zone) {
  const at = new Date(stamp);
  const { year, month, day, hour, minute } = parts(at, zone);
  const time = `${hour % 12 || 12}:${String(minute).padStart(2, "0")} ${hour < 12 ? "AM" : "PM"}`;
  const gap = dayNumber(now, zone) - dayNumber(at, zone);
  const weekday = WEEKDAYS[new Date(Date.UTC(year, month - 1, day)).getUTCDay()];
  const named = `${weekday} ${day} ${MONTHS[month - 1]}`;
  return { time, day: gap === 0 ? "" : gap === 1 ? "Yesterday" : gap === -1 ? "Tomorrow" : named, named };
}

// The clock on the wall: "3:52:07 PM".
export function wallClock(now, zone) {
  const { hour, minute, second } = parts(new Date(now), zone);
  return `${hour % 12 || 12}:${String(minute).padStart(2, "0")}:${String(second).padStart(2, "0")} ${hour < 12 ? "AM" : "PM"}`;
}

// The short name of the reader's time zone, "CST", for saying whose clock the times are on.
export function zoneName(now, zone) {
  const made = new Intl.DateTimeFormat("en-US", { timeZone: zone, timeZoneName: "short" }).formatToParts(new Date(now));
  const name = made.find((part) => part.type === "timeZoneName");
  return name ? name.value : "";
}

// How far through the reader's day a moment is, from 0 at midnight to 1 at the next.
export function placeInDay(stamp, zone) {
  const { hour, minute, second } = parts(new Date(stamp), zone);
  return (hour * 3600 + minute * 60 + second) / 86400;
}

// The ledger's lines gathered into runs, newest first. A run is "running" until the ledger says
// it finished or failed: whether it has gone silent is the judge's to say, not this file's.
export function runsOf(ledger) {
  const byId = new Map();
  for (const event of ledger) {
    if (!event || !event.run || !event.at) continue;
    // The sender's lines ("site-shown", "site-refused", "site-not-reached": engine/post.py) are about a run and are not
    // written by it. One about a run the ledger no longer holds does not make a run of its own.
    const sender = typeof event.kind === "string" && event.kind.startsWith("site-");
    if (!byId.has(event.run)) {
      if (sender) continue;
      byId.set(event.run, { id: event.run, started: event.at, ended: null, state: "running", symbols: [], warnings: 0, madeUp: false, events: [] });
    }
    const run = byId.get(event.run);
    run.events.push(event);
    if (event.kind === "run-started") {
      run.started = event.at;
      run.madeUp = Boolean(event.madeUp);
    }
    if (event.kind === "run-finished") Object.assign(run, { ended: event.at, state: "finished" });
    if (event.kind === "run-failed") Object.assign(run, { ended: event.at, state: "failed" });
    if (event.kind === "symbol-done" && event.symbol) run.symbols.push(event.symbol);
    if (event.kind === "warning") run.warnings += 1;
    if (sender) run.site = event.kind.slice("site-".length); // the sender's newest word on it: "shown", "refused" or "not-reached"
  }
  return [...byId.values()].sort((a, b) => Date.parse(b.started) - Date.parse(a.started));
}

// Every symbol the ledger has seen done, with when it was last done, in which run, in how many runs,
// and whether the newest run did it. `runs` is what runsOf gives, newest first. The newest run's
// symbols come first, in the order it did them; then the others, the most lately done first.
export function symbolsOf(runs) {
  const seen = new Map();
  for (const run of runs) {
    const here = new Set();
    for (const event of run.events) {
      if (event.kind !== "symbol-done" || !event.symbol) continue;
      const have = seen.get(event.symbol);
      if (!have) {
        seen.set(event.symbol, { symbol: event.symbol, last: event.at, run: run.id, state: run.state, madeUp: run.madeUp, times: 1, latest: run === runs[0] });
      } else if (!here.has(event.symbol)) {
        have.times += 1;
      }
      here.add(event.symbol);
    }
  }
  return [...seen.values()];
}

// The last `count` days on the reader's calendar, oldest first, with the runs that started on each.
export function lastDays(runs, now, zone, count = 14) {
  const today = dayNumber(now, zone);
  const days = [];
  for (let back = count - 1; back >= 0; back -= 1) {
    const at = new Date((today - back) * DAY);
    const weekday = at.getUTCDay();
    days.push({ number: today - back, date: at.getUTCDate(), month: MONTHS[at.getUTCMonth()], weekday: WEEKDAYS[weekday],
                weekend: weekday === 0 || weekday === 6, today: back === 0, finished: 0, failed: 0, running: 0 });
  }
  for (const run of runs) {
    const day = days.find((one) => one.number === dayNumber(run.started, zone));
    if (day) day[run.state] += 1;
  }
  return days;
}
