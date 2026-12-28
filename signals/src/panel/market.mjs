// The clock outside the engine, for the reader: when the next run is due by the machine's own schedule, and whether
// the market is open. No page, no network. Every moment is worked out in the zone it is kept in (the schedule's, the
// exchange's) and handed back as an instant, so the page can say it in the reader's own time.

const DAY = 86400000;

// An hour of the day as these files write it, "17:00", and a zone the clock knows. With one that is none, every moment worked out from it
// is none either, and drawing it would stop the page: the file is then passed over, as one that is not there.
const isHour = (text) => typeof text === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(text);
function isZone(zone) {
  try {
    return Boolean(zone && new Intl.DateTimeFormat("en-US", { timeZone: zone }));
  } catch {
    return false;
  }
}

// The calendar day it is in a zone, as "2026-12-11".
export function wallDay(now, zone) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" })
    .formatToParts(new Date(now)).map((part) => [part.type, part.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

// The day `count` days after a day, and a day's place in the week: 1 is Monday, 7 is Sunday.
export function addDays(day, count) {
  return new Date(Date.parse(`${day}T00:00:00Z`) + count * DAY).toISOString().slice(0, 10);
}
export function weekday(day) {
  return new Date(`${day}T00:00:00Z`).getUTCDay() || 7;
}

// The instant a zone's clock reads `clock` ("17:00") on a day.
export function instant(day, clock, zone) {
  const wanted = Date.parse(`${day}T${clock}:00Z`); // the wall time, read as if the zone were UTC
  const read = (at) => {
    const parts = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: zone, hourCycle: "h23", year: "numeric", month: "2-digit",
      day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }).formatToParts(new Date(at)).map((part) => [part.type, part.value]));
    return Date.parse(`${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}Z`);
  };
  let guess = wanted;
  for (let turn = 0; turn < 2; turn += 1) guess += wanted - read(guess); // twice, for a day the clocks change on
  return new Date(guess);
}

// The next run the schedule file names after `now`: { at, what, every } or null. `every` says the rhythm in words.
export function nextRun(schedule, now) {
  if (!schedule || !Array.isArray(schedule.runs) || !isZone(schedule.zone)) return null;
  const today = wallDay(now, schedule.zone);
  let found = null;
  for (const run of schedule.runs) {
    if (!run || !Array.isArray(run.weekdays) || !isHour(run.at)) continue;
    for (let ahead = 0; ahead <= 7; ahead += 1) {
      const day = addDays(today, ahead);
      if (!run.weekdays.includes(weekday(day))) continue;
      const at = instant(day, run.at, schedule.zone);
      if (at.getTime() <= new Date(now).getTime()) continue;
      if (!found || at < found.at) found = { at, what: run.what || "run", every: rhythmOf(run.weekdays) };
      break;
    }
  }
  return found && { ...found, at: found.at.toISOString() };
}

const NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
export function rhythmOf(weekdays) {
  const days = [...new Set(weekdays)].sort();
  if (days.join() === "1,2,3,4,5") return "every weekday";
  if (days.length === 7) return "every day";
  return days.map((day) => NAMES[day - 1]).join(", ");
}

// Whether the exchange trades on a day, and its session: { opens, closes, early } as instants, or null on a day it is shut.
export function sessionOn(calendar, day) {
  if (weekday(day) > 5 || (calendar.closed && calendar.closed[day])) return null;
  const early = calendar.early && calendar.early[day];
  return { opens: instant(day, calendar.open, calendar.zone), closes: instant(day, early || calendar.close, calendar.zone), early: Boolean(early) };
}

// Where the market stands at `now`: open or closed, when that changes, and why it is closed.
// `known` is false past the last day the calendar's list of holidays covers: the hours are then the usual ones, unchecked.
export function marketAt(calendar, now) {
  if (!calendar || !isZone(calendar.zone) || ![calendar.open, calendar.close, ...Object.values(calendar.early || {})].every(isHour)) return null;
  const at = new Date(now).getTime();
  const today = wallDay(now, calendar.zone);
  const session = sessionOn(calendar, today);
  const known = !calendar.through || (/^\d{4}-\d\d-\d\d$/.test(calendar.through) && today <= calendar.through);
  if (session && at >= session.opens.getTime() && at < session.closes.getTime()) {
    return { open: true, known, closes: session.closes.toISOString(), early: session.early, today: span(session) };
  }
  let why = !session ? (weekday(today) > 5 ? "the weekend" : calendar.closed[today]) : at < session.opens.getTime() ? "before the open" : "after the close";
  let opens = session && at < session.opens.getTime() ? session : null;
  for (let ahead = 1; !opens && ahead <= 10; ahead += 1) opens = sessionOn(calendar, addDays(today, ahead));
  return { open: false, known, why, opens: opens ? opens.opens.toISOString() : null, today: session ? span(session) : null };
}

function span(session) {
  return { opens: session.opens.toISOString(), closes: session.closes.toISOString(), early: session.early };
}
