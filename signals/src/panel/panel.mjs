// The control panel's page. It reads rules.json, status/status.json and status/runs.jsonl, and
// status/session.json when runs are made through the day, has judge.mjs work out the lights, and
// draws them. It reads again, and judges again against the
// clock, every few seconds: a status that stops changing grows old on the page by itself.
// Every few minutes it also has probe.mjs look at the live site. Which run the site's database shows it takes
// from the sender's lines in the ledger, since nobody is signed in on this page.
//
// The page is for somebody walking by, who wants to see that things are up to date. So the front
// of it shows: the state in two words, when the last run was, the runs of the day and of the last
// two weeks, the line, the symbols. Times are the reader's own clock and how long ago, with UTC
// a press away. What is for finding a fault (the rules, the model's health, the standing checks,
// the whole ledger) is behind "Details, for finding a fault", closed until asked for.

import { view, short, ago, WORDS } from "./judge.mjs";
import { probe } from "./probe.mjs";
import { local, since, span, wallClock, zoneName, placeInDay, runsOf, lastDays, dayNumber, symbolsOf } from "./when.mjs";
import { workOf, shapeOf, dialled, STEP_MEANS, heldOf, dayWords, pullOf } from "./work.mjs";
import * as fromWork from "./work.mjs";
import { nextRun, marketAt } from "./market.mjs";

const app = document.getElementById("app");
// `open` holds the folds the reader opened, by name, so a fresh drawing leaves them open. `utc` adds UTC to every time.
const kept = { rules: null, status: null, session: null, ledger: [], chosen: null, trouble: null, readAt: null, open: new Set(), utc: false,
               site: null, probedFor: null, probing: false,
               // `progress` is where each symbol stands in a run that is going, `control` what the dial has set, `shape` which
               // boxes the last drawing made for the work, and `setting` is true while a press on the dial is on its way.
               progress: null, control: null, shape: "none", setting: false,
               // `reading` is true while `readAgain` reads, and `again` when it was asked for once more meanwhile.
               reading: false, again: false };

// The state in words for somebody walking by. The judge's own reason stands under it. A watch does not say "up to date":
// it is also the light of a run that is late and of a site that is behind, and of those the page cannot say so.
const PLAINLY = { ok: "Up to date", busy: "Running now", watch: "Something to look at", none: "Nothing to show yet", stopped: "Not up to date" };

const COLOURS = { ok: "#8fd070", watch: "#f3d48a", stopped: "#f08a86", none: "#a3a29b", busy: "#7fb0f5" };
const SHAPES = {
  ok: '<circle cx="5" cy="5" r="5" fill="currentColor"></circle>',
  watch: '<path d="M5 0 L10 10 L0 10 Z" fill="currentColor"></path>',
  stopped: '<rect x="0" y="0" width="10" height="10" fill="currentColor"></rect>',
  none: '<circle cx="5" cy="5" r="4" fill="none" stroke="currentColor" stroke-width="2"></circle>',
  busy: '<circle cx="5" cy="5" r="4" fill="none" stroke="currentColor" stroke-width="2"></circle><circle cx="5" cy="5" r="1.5" fill="currentColor"></circle>',
};

function esc(text) {
  return String(text).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

// Words as they are, with each date kept whole on one line: a browser may break a line after a hyphen.
function datesWhole(text) {
  return esc(text).replace(/\b\d{4}-\d{2}-\d{2}\b/g, '<span class="whole">$&</span>');
}

// What stands where a value is not there: a dash, which a screen reader hears as "No report".
const GAP = '<span aria-hidden="true">\u2013</span><span class="unseen">No report</span>';

function mark(light, size = 10) {
  return `<svg class="mark ${light}" aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 10 10">${SHAPES[light]}</svg>`;
}

function light(kind, words, plainly = false) {
  return `<span class="light ${kind}${plainly ? " plainly" : ""}">${mark(kind)}${esc(words)}</span>`;
}

// A page somewhere else can hand the files in: it sets `globalThis.signalshopperPanel = { get, readOnly }` before
// this module loads. The site does, reading them from its database for the people let in (`engine/relay.py` sends
// them there). `get` answers as the one below does. With `readOnly` the dial is shown and cannot be turned: it stays
// on the machine. Here, on the machine, there is no such thing and the files come from the server beside the page.
//
// The site's page hands in more, each of it optional, and this page asks for none of it on the machine:
//   loadOverview()         asked after each reading, so the site can read what it draws above the headline
//   forgetOverview()       asked when a reading fails
//   overview(market, utc)  the site's own cards, as HTML, drawn above the headline
//   late()                 true when the site has not heard from the machine lately: the headline then says so
//   timingFocus(), paintTiming(focus)   the site's chart of run times, drawn into the #plot this page leaves for it
//   announce()             asked after each drawing, for the site's own status line
//   modelWords(code)       the site's label for a model's code, where an owner set one: the row "What is running" writes it
// All but the last were written into the site's copy of this file by hand on 14 December 2026, and are kept here so that the
// site's copy is this file again, unchanged. `late` is what says the page is the site's: its words for the headline
// and for a reading that failed are the site's own, as they were on its page, and the machine's page keeps its own.
const outside = globalThis.signalshopperPanel || null;
const onSite = Boolean(outside && typeof outside.late === "function");

// The row at the top, "What is running", is worked out by engines.mjs. It is asked for softly: files reach the engine's
// machine one at a time, and a server from before the row answers "not found" for it. The page then draws as it did.
// The site's page draws its own line for each machine and hands in no `engines`. It is not sent engines.mjs, so the row is
// not asked for there: asking would be a file not found on every opening of the page, to draw nothing.
const engines = onSite && !outside.engines ? null : await import("./engines.mjs").catch(() => null);

async function get(path, json) {
  if (outside) return outside.get(path, json);
  const answer = await fetch(path, { cache: "no-store" });
  if (answer.status === 404) return null;
  if (!answer.ok) throw new Error(`${path} answered ${answer.status}`);
  return json ? answer.json() : answer.text();
}

function lines(text) {
  const out = [];
  for (const line of (text || "").split("\n")) {
    if (!line.trim()) continue;
    try {
      out.push(JSON.parse(line));
    } catch {
      // A line caught half written. The next read has it whole.
    }
  }
  return out;
}

// The files' own names for a moment, and for a day. One written there that is none stopped the whole page: every drawing of a
// time threw, and with it the headline and each card. So each file is read through `timesOnly`, which hands on null in such a
// place, as the engine writes where it has no time, and the page shows its gap there and draws the rest. The two kinds are held
// apart: what works with a day puts midnight behind it, so a moment in a day's place is no day, and a day alone is no moment.
// Each is tried by its whole shape and by the calendar, since what `Date.parse` takes differs from one browser to the next.
const MOMENTS = new Set(["updated", "started", "finished", "ended", "asOf", "at", "due", "first", "last", "next", "began", "firstChain", "newestChain"]);
const DAYS = new Set(["from", "to", "newest", "lastFit"]);
const isDay = (value) => {
  const day = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(day.getTime()) && day.toISOString().slice(0, 10) === value; // a day alone, and one there is: to some browsers 30 February is in March
};
const isMoment = (value) => /^\d{4}-\d\d-\d\d[T ]\d\d:\d\d(:\d\d(\.\d+)?)?(Z|[+-]\d\d:\d\d)?$/.test(value)
  && isDay(value.slice(0, 10)) && !Number.isNaN(Date.parse(value));
const COUNTED = new Set(["counts", "runs"]); // here the same names stand for numbers

function timesOnly(found) {
  if (Array.isArray(found)) return found.map(timesOnly);
  if (!found || typeof found !== "object") return found;
  return Object.fromEntries(Object.entries(found).map(([name, value]) => [name, COUNTED.has(name) ? value
    : MOMENTS.has(name) ? (isMoment(value) ? value : null) : DAYS.has(name) ? (isDay(value) ? value : null) : timesOnly(value)]));
}

async function read() {
  try {
    if (!kept.rules) kept.rules = await get("rules.json", true);
    if (!kept.rules) throw new Error("rules.json is missing");
    const status = timesOnly(await get("status/status.json", true));
    const ledger = timesOnly(lines(await get("status/runs.jsonl", false)));
    const session = timesOnly(await get("status/session.json", true)); // there only when runs are made through the day
    const progress = await get("status/progress.json", true); // there once a run has kept one. No time of it is drawn
    // An older server has no dial. A newer one's answer also carries what the dividend job found, as `dividends`.
    const control = await get("control", true).catch(() => null);
    // A page left open is an old page once its files change on the machine: it loads itself again.
    if (control && control.page) {
      if (kept.page && kept.page !== control.page) {
        location.reload();
        return;
      }
      kept.page = control.page;
    }
    const schedule = await get("status/schedule.json", true).catch(() => null); // there when someone wrote the machine's hours
    if (kept.market === undefined) kept.market = await get("market.json", true).catch(() => null); // the exchange's hours
    const pull = timesOnly(await get("status/pull.json", true).catch(() => null)); // there when a pull of data is watched
    Object.assign(kept, { status, ledger, session, progress, control, schedule, pull, trouble: null, readAt: new Date() });
    // A page on the site is sent more than one status folder, and hands them all in for the row at the top.
    kept.folders = outside && outside.engines ? await (async () => outside.engines())().catch(() => null) : null; // with none, the row is this page's own folder
    if (outside && outside.loadOverview) await outside.loadOverview();
  } catch (error) {
    kept.trouble = String(error.message || error);
    if (outside && outside.forgetOverview) outside.forgetOverview();
  }
  draw();
  look();
}

// Everything read and drawn again, one reading at a time. Asked for while it is reading, it reads once more when that is
// done: what is on its way may have been asked for before the page was hidden, and the site throws such an answer away.
async function readAgain() {
  kept.again = true;
  if (kept.reading) return;
  kept.reading = true;
  try {
    while (kept.again) {
      kept.again = false;
      await read();
    }
  } finally {
    kept.reading = false;
  }
}

// Look at the live site when it has not been looked at for a while, or when a new run has landed.
async function look() {
  const site = kept.rules && kept.rules.site;
  if (!site || kept.probing) return;
  const run = kept.status ? kept.status.run.id : null;
  const due = !kept.site || Date.now() - Date.parse(kept.site.probedAt) >= site.everyMinutes * 60000;
  if (!due && run === kept.probedFor) return;
  kept.probing = true;
  try {
    kept.site = await probe(site, kept.status);
    kept.probedFor = run;
  } finally {
    kept.probing = false;
  }
  draw();
}

// A look at the progress file alone, between two readings of everything, which are half a minute apart.
// While only counts move, the bars are moved where they stand. When a run starts, ends or a symbol changes hands,
// everything is read again and drawn again.
async function glance() {
  if (!kept.rules || kept.reading) return;
  let progress;
  try {
    progress = await get("status/progress.json", true);
  } catch {
    return; // the next reading says what is wrong
  }
  if (!progress) return;
  const before = kept.progress;
  kept.progress = progress;
  const work = workOf(progress, kept.status ? kept.status.run.id : null);
  if (shapeOf(work) !== kept.shape || (work && work.stale && work.state === "running")) {
    await readAgain();
    return;
  }
  if (!before || before.updated !== progress.updated) paint(work);
}

// Move the bars and their words where they stand, with nothing drawn again.
function paint(work) {
  if (!work) return;
  for (const one of work.symbols) {
    for (const segment of one.segments) {
      for (const bar of app.querySelectorAll(`[data-seg="${CSS.escape(`${one.symbol}:${segment.key}`)}"]`)) {
        bar.style.width = `${(segment.share * 100).toFixed(1)}%`;
      }
    }
    for (const saying of app.querySelectorAll(`[data-saying="${CSS.escape(one.symbol)}"]`)) saying.textContent = one.saying;
  }
}

// "recordExpiriesRefused" as "Record expiries refused".
function words(name) {
  const spaced = name.replace(/([A-Z])/g, " $1").toLowerCase();
  return spaced[0].toUpperCase() + spaced.slice(1);
}

// A moment as the reader's own clock has it, and how long ago. UTC is in the tooltip, and beside it when asked for.
function at(stamp, how = {}) {
  if (!stamp) return "";
  const now = new Date();
  const when = local(stamp, now);
  // `split` keeps the hour alone in the large figure and puts another day's name on the line under it. With `pieces`
  // the day, the hour and how long ago each stay whole, and go under one another where there is no room beside.
  const apart = how.split && when.day;
  const words = apart ? when.time : `${when.day ? `${when.day}, ` : ""}${when.time}`;
  const gone = how.since === false ? "" : ` <span class="since">${esc(`${apart ? `${when.day} \u00b7 ` : ""}${since(stamp, now)}`)}</span>`;
  const utc = kept.utc ? ` <span class="utc">${esc(short(stamp))}</span>` : "";
  return `<time datetime="${esc(stamp)}" title="${esc(short(stamp))}">${how.pieces ? words.split(", ").map((piece) => `<b>${esc(piece)}`).join(",</b> ") + "</b>" : `<b>${esc(words)}</b>`}${gone}${utc}</time>`;
}

function fold(name) {
  return `data-open="${esc(name)}"${kept.open.has(name) ? " open" : ""}`;
}

// What the top of the page says when the page itself has stopped reading: nothing, until three readings have been missed.
// A reading that fails says so in a line of its own. One that never answers throws nothing, and the clock would tick on
// over figures that had stopped changing. This is looked at every second, with the clock.
function staleWords() {
  if (!kept.rules || !kept.readAt || kept.trouble) return "";
  const every = Math.max(5, kept.rules.refreshSeconds || 30);
  const gone = Math.round((Date.now() - kept.readAt.getTime()) / 1000);
  if (gone <= 3 * every) return "";
  // Under two minutes it is said in seconds, since "just now" beside "may be old" would read as a slip.
  const last = gone < 120 ? `${gone} seconds ago` : since(kept.readAt.toISOString(), new Date());
  return `This page last read the engine's status ${last}, and it should read it every ${every} seconds. What is shown may be old. `
    + "The page has lost its connection, or this device slept. Load the page again.";
}

function header() {
  const now = new Date();
  const today = local(now.toISOString(), now).named;
  const stale = staleWords();
  return `<header>
    <div class="title"><span class="eyebrow">SignalShopper</span><h1>Control panel</h1></div>
    <div class="now nums">
      <b id="now">${esc(wallClock(now))}</b>
      <span>${esc(today)}, ${esc(zoneName(now))}</span>
      <button type="button" class="chip" data-utc aria-pressed="${kept.utc}" title="Show every time in UTC as well">UTC</button>
    </div>
    <p class="trouble" id="stale" role="status"${stale ? "" : " hidden"}>${esc(stale)}</p>
  </header>${running()}`;
}

// What is running, under the header: a line for each status folder this page reads, each worked out by engines.mjs.
// On the engine's machine the page reads one folder, so there is one line. A page on the site hands in every folder it
// is sent (`outside.engines`), and a press on a line opens that folder's own panel. The line of the folder drawn on
// this page is made from this page's own reading and is handed the headline's verdict (`kept.verdict`, set as the
// page is drawn), so it never reads better than the panel under it.
function running() {
  if (!engines || !kept.rules || !kept.rules.engines) return "";
  const mine = { status: kept.status, ledger: kept.ledger, session: kept.session, panel: kept.verdict, here: true };
  const folders = Array.isArray(kept.folders) && kept.folders.length ? kept.folders.map((one) => (one && one.here ? { ...one, ...mine }
    : one ? { ...one, status: timesOnly(one.status), ledger: timesOnly(one.ledger), session: timesOnly(one.session) } : one)) : [mine];
  const said = (words) => `<b>${esc(words)}</b>`;
  const cell = (label, value, ...notes) => `<span class="cell"><span class="eyebrow">${esc(label)}</span>${value}${
    notes.filter(Boolean).map((note) => `<span class="muted small">${note}</span>`).join("")}</span>`;
  // A model is written as the label for its code, and never by a name. The site's page knows the labels an owner set.
  const words = outside && typeof outside.modelWords === "function" ? outside.modelWords : null;
  const lines = engines.rowOf(kept.rules, words ? folders.map((one) => (one ? { ...one, modelWords: words } : one)) : folders, new Date()).map((line) => {
    const to = line.here ? "#where" : line.href; // a folder handed in with nowhere to open is a line that goes nowhere
    const why = line.light === "ok" ? "" : `<span class="why">${esc(line.say || line.because)}</span>`;
    return `<a class="engine ${line.light}"${to ? ` href="${esc(to)}"` : ""}${line.here ? ' aria-current="true"' : ""}>
      ${cell("Engine", said(line.engine.name), line.name ? esc(line.name) : "", esc(line.engine.why), `Priced on: ${esc(line.engine.pricedOn)}`, `Model: ${esc(line.engine.model)}`,
             line.madeUp ? '<span class="pill">Made-up data, not the market</span>' : "")}
      ${cell(line.lastRun.label, line.lastRun.at ? at(line.lastRun.at, { split: true }) : said(line.lastRun.words), esc(line.lastRun.why))}
      ${cell("Took", said(line.took.words), esc(line.took.with))}
      ${cell("Figures are of", line.figures.asOf ? at(line.figures.asOf, { split: true }) : said(line.figures.words), esc(line.figures.why))}
      ${cell("Symbols", said(line.symbols.words), line.symbols.of ? "done" : "")}
      <span class="cell"><span class="eyebrow">State</span><span class="light ${line.light}">${mark(line.light, 12)}${esc(line.word)}</span></span>
      ${cell("On the site", said(line.site.words), line.site.at ? `the sender's newest word, ${at(line.site.at, { since: true })}` : "")}
      ${cell("Code", said(line.code.words), esc(line.code.why))}
      <span class="foot">${why}<span class="go small">${line.here ? "Its full panel is under this row" : to ? "Open its full panel" : ""}</span></span>
    </a>`;
  });
  if (!lines.length) return "";
  return `<section class="card running" aria-label="What is running">
    <div class="heading"><h2>What is running</h2><span class="muted small">A line for each status folder this page reads. Press a line for that run's full panel.</span></div>
    <div class="engines nums">${lines.join("")}</div>
  </section>`;
}

// The state, large, and the three moments that say how fresh things are.
function hero(seen) {
  const run = kept.status ? kept.status.run : null;
  const running = run && run.state === "running";
  const took = run && run.seconds !== null && run.seconds !== undefined ? `took ${esc(span(run.seconds * 1000))}` : "not finished";
  const when = run && (running ? run.started : run.finished); // a run that is over and gives no finish does not give its start here
  const last = run
    ? `<div><span class="eyebrow">${running ? "Running since" : "Last run"}</span>${when ? at(when, { split: true }) : "<b>Not known</b>"}<span class="muted">${running ? "" : took}</span></div>`
    : `<div><span class="eyebrow">Last run</span><b>None on record</b><span class="muted">no status file has reached this page</span></div>`;
  // Why the moment of the figures is not known. With no session it is the latest run's own moment, and only once that run has finished.
  const noFigures = kept.session ? (kept.session.shown ? "the last run does not say" : "no run of this session has finished yet") : !run ? "no status file has reached this page"
    : run.state === "running" ? "a run is under way: known when it finishes" : run.state === "failed" ? "the last run failed before it could say" : "the last run does not say";
  const figures = seen.figures
    ? `<div><span class="eyebrow">Figures are of</span>${at(seen.figures.asOf, { split: true })}</div>`
    : `<div><span class="eyebrow">Figures are of</span><b>Not known</b><span class="muted">${esc(noFigures)}</span></div>`;
  const next = `<div><span class="eyebrow">Next run</span>${nextMoment()}</div>`;
  const madeUp = run && run.madeUp ? '<span class="pill">Made-up data, not the market</span>' : "";
  // On the site the headline also goes by whether the machine has been heard from lately (`outside.late`), in the
  // site's own words. A verdict that is "stopped" stays so. On the machine the light and the words are the verdict's.
  const delayed = onSite && Boolean(kept.trouble || outside.late());
  const light = delayed && seen.verdict.light !== "stopped" ? "watch" : seen.verdict.light;
  const headline = !onSite ? PLAINLY[light] : light === "stopped" ? PLAINLY.stopped : delayed ? "Report unverified"
    : light === "watch" ? (outside.overview ? "Review nightly checks" : "Review checks") : PLAINLY[light];
  return `<section class="hero ${light}" id="where" aria-label="Where things stand">
    <div class="state">${mark(light, 56)}
      <div><h2>${esc(headline)}</h2><p>${delayed ? "Last assessment · " : ""}${esc(seen.verdict.because)}</p>${madeUp}</div></div>
    <div class="moments nums">${last}${figures}${next}${marketMoment()}</div>
  </section>`;
}

// When the next run is due: a session through the day says so itself; else the machine's own schedule, when it is written.
function due() {
  const now = new Date();
  if (kept.session && kept.session.next && Date.parse(kept.session.next) > now.getTime() - 60000) return { at: kept.session.next, every: null };
  return nextRun(kept.schedule, now);
}

function nextMoment() {
  const next = due();
  if (!next) return '<b>Not known</b><span class="muted">no schedule file and no session says when</span>';
  return `${at(next.at, { split: true })}${next.every ? `<span class="muted">${esc(next.every)}, ${esc(local(next.at, new Date()).time)}</span>` : ""}`;
}

// The exchange: open or closed, and when that changes, on the reader's clock.
function marketMoment() {
  const now = new Date();
  const market = marketAt(kept.market, now);
  if (!market) return "";
  const turn = market.open ? market.closes : market.opens;
  const when = turn ? local(turn, now) : null;
  const words = when ? `${market.open ? "closes" : "opens"} ${when.day ? `${when.day}, ` : ""}${when.time}` : "";
  const why = market.open ? `${since(turn, now)}${market.early ? ", an early close" : ""}` : `${market.why}${turn ? ` \u00b7 ${since(turn, now)}` : ""}`;
  const unsure = market.known ? "" : '<span class="muted">its holidays are not listed this far ahead</span>';
  return `<div class="market"><span class="eyebrow">Market</span><b class="${market.open ? "is-open" : ""}">${market.open ? "Open" : "Closed"}</b>
    <span class="since" title="${esc(turn ? short(turn) : "")}">${esc(words)}</span><span class="muted">${esc(why || "")}</span>${unsure}</div>`;
}

const RUN_LIGHT = { finished: "ok", failed: "stopped", running: "busy" };
const RUN_WORD = { finished: "Finished", failed: "Failed", running: "Running" };

// The runs drawn, not listed: today as a line from midnight to midnight, and the last two weeks a square a day.
function rhythm(runs) {
  const now = new Date();
  const today = dayNumber(now);
  const todays = runs.filter((run) => dayNumber(run.started) === today);
  const dots = todays.map((run) => {
    const when = local(run.started, now);
    return `<span class="dot ${RUN_LIGHT[run.state]}" style="left:${(placeInDay(run.started) * 100).toFixed(2)}%" title="${esc(`${RUN_WORD[run.state]}, ${when.time} (${short(run.started)})`)}"></span>`;
  });
  const next = due();
  const ring = next && dayNumber(next.at) === today
    ? `<span class="due" style="left:${(placeInDay(next.at) * 100).toFixed(2)}%" title="Next run due ${esc(local(next.at, now).time)}"></span>` : "";
  // The market's session, where it falls in the reader's day.
  const market = marketAt(kept.market, now);
  const session = market && market.today && dayNumber(market.today.opens) === today ? market.today : null;
  const [from, to] = session ? [placeInDay(session.opens), placeInDay(session.closes)] : [0, 0];
  const hoursOpen = session ? `${local(session.opens, now).time} to ${local(session.closes, now).time}` : "";
  const band = session && to > from
    ? `<span class="band" style="left:${(from * 100).toFixed(2)}%;width:${((to - from) * 100).toFixed(2)}%" title="${esc(`Market open ${hoursOpen}`)}"></span>` : "";
  const trading = !market ? "" : session ? `market ${hoursOpen}${session.early ? ", an early close" : ""}` : `market closed today${market.why && !market.today ? `: ${market.why}` : ""}`;
  const hours = [["0", "12 AM"], ["25", "6 AM"], ["50", "Noon"], ["75", "6 PM"], ["100", "12 AM"]]
    .map(([left, word]) => `<span class="hour" style="left:${left}%">${word}</span>`).join("");
  const count = todays.length === 0 ? "No run yet today" : todays.length === 1 ? "1 run today" : `${todays.length} runs today`;
  const days = lastDays(runs, now).map((day) => {
    const kind = day.running ? "busy" : day.finished ? "ok" : day.failed ? "stopped" : "empty";
    const runsThen = day.finished + day.failed + day.running;
    const says = runsThen === 0 ? "no run" : `${runsThen} ${runsThen === 1 ? "run" : "runs"}${day.failed ? `, ${day.failed} failed` : ""}`;
    return `<div class="day${day.weekend ? " weekend" : ""}${day.today ? " today" : ""}" title="${esc(`${day.weekday} ${day.date} ${day.month}: ${says}`)}">
      <span class="square ${kind}">${runsThen > 1 ? runsThen : ""}</span><span class="letter">${esc(day.weekday[0])}</span><span class="date">${day.date}</span></div>`;
  });
  return `<section class="card rhythm" aria-label="When the engine ran">
    <div class="pair">
      <div class="today">
        <div class="heading"><h2>Today</h2><span class="muted small">${esc(count)}</span>${trading ? `<span class="muted small trading">${session ? '<i class="key"></i>' : ""}${esc(trading)}</span>` : ""}</div>
        <div class="track" role="img" aria-label="${esc(count)}">
          <span class="rail"></span>${band}${dots.join("")}${ring}
          <span class="nowline" style="left:${(placeInDay(now) * 100).toFixed(2)}%"><i>now</i></span>
          ${hours}
        </div>
      </div>
      <div class="weeks">
        <div class="heading"><h2>Last two weeks</h2><span class="muted small">a square a day</span></div>
        <div class="days">${days.join("")}</div>
      </div>
    </div>
  </section>`;
}

function theLine(seen) {
  const parts = seen.line.map((part, index) => {
    // Solid when the next part is fed, dashed when it is not. The style shows the arrow beside a card, or, where a row of two or of
    // three ends, the one that turns: down from this card, back along the row, and down into the next.
    const last = index === seen.line.length - 1;
    const colour = seen.links[index] ? COLOURS.ok : COLOURS.none;
    const stroke = `stroke="${colour}" stroke-width="2" fill="none"${seen.links[index] ? "" : ' stroke-dasharray="4 4"'}`;
    const ends = [2, 3].filter((across) => !last && (index + 1) % across === 0).map((across) => ` ends${across}`).join("");
    const arrow = last ? "" : `<div class="link${ends}" aria-hidden="true"><svg width="36" height="12" viewBox="0 0 36 12"><path d="M0 6 H26" ${stroke}></path><path d="M26 1 L34 6 L26 11 Z" fill="${colour}"></path></svg></div>`;
    // `hidden` keeps the bend away beside an older panel.css, which a browser may hold for some minutes. The style shows it.
    const bend = ends ? `<div class="bend${ends}" hidden aria-hidden="true"><svg height="32"><line x1="100%" y1="2" x2="100%" y2="13" ${stroke}></line><line x1="100%" y1="13" x2="0" y2="13" ${stroke}></line><line x1="0" y1="13" x2="0" y2="22" ${stroke}></line><path d="M-5 21 L0 29 L5 21 Z" fill="${colour}"></path></svg></div>` : "";
    // The front shows a part's step and its light in words, its name, and its figures as rows: a label that never changes and the
    // value beside it, read as a pair. For any light but healthy it also says the cause and whether somebody is needed, in the
    // rule's own short sentence: a phone has no pointer to hold over a light. The rules behind the light wait for a press.
    const why = part.light === "ok" ? "" : `<p class="why" id="why-${esc(part.key)}">${datesWhole(part.say || part.because)}</p>`;
    const rows = (part.rows || []).map((row) => {
      const value = row.moment ? at(row.moment, { pieces: true })
        : row.value === null ? GAP
          : datesWhole(row.value.replace(/\/Users\/[^/\s]+\//, "~/")); // a home folder is said the short way
      // The value behind the light has the light's shape before it, and a screen reader hears the light's own word there. Not before a value
      // that says what was done: "Symbols missed: 18 of 20" would say that 18 were missed. The card's button says the word and the sentence.
      return `<div><dt>${esc(row.label)}</dt>${row.marked ? `<dd class="marked">${mark(part.light)}${row.done ? "" : `<span class="unseen">${esc(part.word)}: </span>`}${value}</dd>` : `<dd>${value}</dd>`}</div>`;
    });
    // No rows beside an older judge.mjs or rules.json, which a browser may hold for some minutes: then the older lines, as they are.
    // A line that carries a UTC time is left to the moment under them, which says what it is of, as it was.
    const older = (part.lines || []).filter((text) => !/\bUTC\b/.test(text)).map((text) => esc(String(text).replace(/\/Users\/[^/\s]+\//, "~/")));
    const reads = part.key === "site" && seen.site && seen.site.reads === "database";
    const [momentOf, moment] = part.key !== "site" ? (part.stage && part.stage.finished ? ["Finished", part.stage.finished] : ["Started", part.stage && part.stage.started])
      : reads ? ["The run it shows finished", seen.sender && seen.sender.shownFinished] : ["Its files changed", seen.site && seen.site.changed];
    if (moment) older.push(`${momentOf} ${at(moment)}`);
    const figures = rows.length ? `<dl class="rows nums">${rows.join("")}</dl>` : older.length ? `<p class="small nums">${older.join("<br>")}</p>` : "";
    // The whole card can be pressed. The button is its name, so a keyboard and a screen reader meet one button, and the rows stay rows.
    return `<div class="hop"><div class="part ${part.light}${part.key === kept.chosen ? " chosen" : ""}" data-part="${esc(part.key)}">
      <div class="top"><span class="step">${index + 1} \u00b7 ${esc(part.short)}</span><span class="badge ${part.light}" id="word-${esc(part.key)}">${esc(part.word)}</span></div>
      <div class="body"><button type="button" class="name" data-part="${esc(part.key)}" aria-pressed="${part.key === kept.chosen}" aria-describedby="word-${esc(part.key)}${why ? ` why-${esc(part.key)}` : ""}">${mark(part.light, 16)}<span>${esc(part.label)}</span></button>
      ${figures}${why}
    </div></div>${arrow}</div>${bend}`;
  });
  return `<section aria-label="The line">
    <div class="heading"><h2>The line</h2><span class="muted small">Each part feeds the next. Press a part for what is behind its light.</span></div>
    <div class="line">${parts.join("")}</div>
  </section>`;
}

// A symbol's steps as one bar, a piece a step, each filling as its own count goes up.
function bar(one) {
  const pieces = one.segments.map((segment) => `<span class="seg" title="${esc(`${segment.word}: ${STEP_MEANS[segment.key] || ""}`.trim())}">
      <i data-seg="${esc(`${one.symbol}:${segment.key}`)}" style="width:${(segment.share * 100).toFixed(1)}%"></i></span>`).join("");
  return `<span class="bar" role="img" aria-label="${esc(`${one.symbol}: ${Math.round(one.share * 100)}% through`)}">${pieces}</span>`;
}

// The work of the run the page is showing: null when no run kept any, or the file is of an older run than the status.
function work() {
  const found = workOf(kept.progress, kept.status ? kept.status.run.id : null);
  return found && !(found.stale && found.state !== "running") ? found : null;
}

// The machine's work: a dial for the workers the next run takes, and a lane a worker, with the symbol it is on.
function compute() {
  const now = work();
  const going = now && now.state === "running";
  const control = kept.control;
  const set = control ? control.workers : null;
  const dial = control && outside && outside.readOnly ? `<div class="dial" role="group" aria-label="Workers for the next run">
      <span class="eyebrow">Workers</span>
      <b class="count nums">${esc(set)}</b>
      <span class="muted small">of ${esc(control.cores)} cores, from the next run. The dial is on the engine's machine.</span>
    </div>` : control ? `<div class="dial" role="group" aria-label="Workers for the next run">
      <span class="eyebrow">Workers</span>
      <button type="button" class="turn" data-turn="-1" aria-label="One worker fewer" ${set <= 1 || kept.setting ? "disabled" : ""}>&minus;</button>
      <b class="count nums" aria-live="polite">${esc(set)}</b>
      <button type="button" class="turn" data-turn="1" aria-label="One worker more" ${set >= control.cores || kept.setting ? "disabled" : ""}>+</button>
      <span class="muted small">of ${esc(control.cores)} cores, from the next run</span>
    </div>` : '<span class="muted small dial">The workers set for the next run are not known: this page was given no dial.</span>';
  const run = kept.status ? kept.status.run : null;
  const lanes = going ? now.lanes : Array.from({ length: Math.max(set || (run && run.workers) || 1, 1) }, (_, at) => ({ worker: at + 1, on: null, done: [] }));
  const rows = lanes.map((lane) => {
    const on = lane.on;
    const did = lane.done.length ? `<span class="muted small did">${esc(lane.done.join(", "))} done</span>` : "";
    return `<div class="lane${on ? " on" : ""}">
      <span class="who nums">${esc(lane.worker)}</span>
      ${on ? `<span class="ticker">${esc(on.symbol)}</span>${bar(on)}<span class="small nums saying" data-saying="${esc(on.symbol)}">${esc(on.saying)}</span>`
           : `<span class="muted">${going ? "Nothing left to take" : "Idle"}</span>`}
      ${did}
    </div>`;
  }).join("");
  let said;
  let lastRan = ""; // when the run those figures are of was, so they are never shown with no time beside them
  if (going) {
    said = `${now.done} of ${now.of} symbols done${now.waiting.length ? `, ${now.waiting.length} waiting` : ""}.`;
  } else if (run && run.workers) {
    const count = kept.status.symbols.length;
    said = `The last run priced ${count} symbol${count === 1 ? "" : "s"} with ${run.workers} worker${run.workers === 1 ? "" : "s"}${
      run.seconds !== null && run.seconds !== undefined ? `, in ${span(run.seconds * 1000)}` : ""}.`;
    lastRan = run.finished || run.started ? ` It ${run.finished ? "finished" : "started"} ${at(run.finished || run.started)}.` : "";
  } else {
    said = "A worker prices one symbol at a time. More workers price more symbols at once.";
  }
  return `<section class="card compute" aria-label="Compute">
    <div class="heading"><h2>Compute</h2><span class="muted small nums">${esc(said)}${lastRan}</span>${dial}</div>
    <div class="lanes">${rows}</div>
  </section>`;
}

// What the compute reads: how far back each symbol's data goes, on one line of time for them all.
function dataRead() {
  const found = heldOf(kept.status ? kept.status.symbols : []);
  const run = kept.status ? kept.status.run : null;
  if (!found) {
    // A run that does not say what it read: said in a line, so the card is not simply gone. With no run at all the top of the page says so.
    return run ? `<section class="card held" aria-label="Data">
      <div class="heading"><h2>Data</h2><span class="muted small">Not known: the latest run has not said what data it read, or how far back.</span></div>
    </section>` : "";
  }
  const readAt = run && (run.finished || run.started) ? ` Read by the latest run, ${at(run.finished || run.started)}.` : "";
  const count = `${found.rows.length} symbol${found.rows.length === 1 ? "" : "s"}`;
  const said = found.rows.length === 1 ? `${count}, with ${found.longest} behind it.`
    : found.same ? `${count}, each with ${found.longest} behind it.` : `${count}, with ${found.shortest} to ${found.longest} behind them.`;
  const number = (value) => Number(value).toLocaleString("en-US");
  const rows = found.rows.map((row) => {
    const parts = [`since ${dayWords(row.from)}`, `${number(row.days)} days`,
      ...(row.chains === null ? [] : [`${number(row.chains)} chain${row.chains === 1 ? "" : "s"}`]),
      ...(row.bars === null ? [] : [`${number(row.bars)} bars`])];
    const less = row.shorter.map((part) => `${part.word} go back ${part.words}`).join(", ");
    return `<div class="reach">
      <span class="ticker">${esc(row.symbol)}</span>
      <span class="track" role="img" aria-label="${esc(`${row.symbol}: ${row.words}, ${dayWords(row.from)} to ${dayWords(row.to)}`)}">
        <i style="left:${(row.left * 100).toFixed(2)}%;width:${(row.width * 100).toFixed(2)}%"></i></span>
      <b class="nums">${esc(row.words)}</b>
      <span class="muted small nums detail">${esc(parts.join(" \u00b7 "))}</span>
      ${less ? `<span class="small less">Its ${esc(less)}</span>` : ""}
    </div>`;
  }).join("");
  return `<section class="card held" aria-label="Data">
    <div class="heading"><h2>Data</h2><span class="muted small nums">What the compute reads, and how far back. ${esc(said)}${readAt}</span>
      <span class="muted small nums ends">${esc(dayWords(found.from))} to ${esc(dayWords(found.to))}</span></div>
    <div class="reaches">${rows}</div>
  </section>`;
}

// What the dividend job last found: how many of the symbols named for their dividends have a file, and a line for each
// that has none, with the job's own words for why. Quiet when each has one: the heading alone. The dial's answer carries
// it, on the machine and from the site. An older relay or an older engine carries none, and nothing is drawn.
function dividendsRead() {
  // Asked for by name on the whole module, and not in the list at the top: beside a work.mjs from before there was such a
  // thing, a name in that list that is not there stops the whole page. Files reach the machine one at a time, by hand.
  const dividendsOf = fromWork.dividendsOf || (() => null);
  const priced = kept.status && Array.isArray(kept.status.symbols) ? kept.status.symbols.map((one) => one && one.symbol) : [];
  const found = dividendsOf(kept.control ? kept.control.dividends : null, priced);
  if (!found) return "";
  const rows = found.rows.map((row) => `<div class="nofile" data-kind="${esc(row.kind)}"><span class="ticker">${esc(row.symbol)}</span><span class="small">${esc(row.words)}</span></div>`).join("");
  const notNamed = found.notNamed.length
    ? `<p class="muted small">Not named for ${found.notNamed.length === 1 ? "its" : "their"} dividends: ${esc(found.notNamed.join(", "))}.</p>` : "";
  return `<section class="card held dividends" aria-label="Dividends">
    <div class="heading"><h2>Dividends</h2><span class="muted small">Read off each share's chains. ${esc(found.said)}</span>
      ${isMoment(found.updated) ? `<span class="muted small nums ends">Read ${at(found.updated)}</span>` : ""}</div>
    ${rows ? `<div class="nofiles">${rows}</div>` : ""}${notNamed}
  </section>`;
}

// What a pull that is going says in a line: where it is, and when it should be done.
function pullSaid(seen) {
  const now = new Date();
  const count = `${seen.of} symbol${seen.of === 1 ? "" : "s"}`;
  if (seen.state === "finished") return `${count}, all in. Finished ${seen.ended ? plainly(seen.ended, now) : ""}.`;
  if (seen.state === "stopped") return `Stopped with ${seen.done} of ${count} in${seen.ended ? `, ${plainly(seen.ended, now)}` : ""}.`;
  const on = seen.current ? `${seen.current} now` : "Starting";
  const left = seen.left === null ? "too early to say how long"
    : `about ${span(seen.left)} left, until around ${plainly(seen.endsAt, now)}`;
  return `${on}, ${seen.done} of ${count} done, ${left}.${seen.silent ? ` Nothing heard from it lately: not since ${plainly(seen.updated, now)}. It may have stopped. If it does not move, tell whoever looks after the engine.` : ""}`;
}

// A moment in the reader's words, with the day when it is not today: "4:30 AM", "Tomorrow, 4:30 AM".
function plainly(stamp, now) {
  const when = local(stamp, now);
  const day = when.day === "Tomorrow" || when.day === "Yesterday" ? when.day.toLowerCase() : when.day; // mid-sentence
  return `${day ? `${day}, ` : ""}${when.time}`;
}

// Data on its way in: a row a symbol of a pull that is watched, each with how far its year has got.
function downloading() {
  const seen = pullOf(kept.pull, new Date());
  kept.pullShape = seen ? seen.shape : "none";
  if (!seen) return "";
  const rows = seen.rows.map((row) => `<div class="reach pull ${esc(row.state)}">
      <span class="ticker">${esc(row.symbol)}</span>
      <span class="track"><i data-pull="${esc(row.symbol)}" style="left:0;width:${(row.share * 100).toFixed(1)}%"></i></span>
      <span class="small nums words" data-pull-words="${esc(row.symbol)}">${esc(row.words)}</span>
    </div>`).join("");
  const title = seen.state === "running" ? "Downloading" : "Downloaded";
  return `<section class="card held pulling ${esc(seen.state)}" aria-label="${title}">
    <div class="heading"><h2>${title}</h2><span class="muted small" data-pull-said>${esc(pullSaid(seen))}</span></div>
    <div class="reaches">${rows}</div>
  </section>`;
}

// A look at the pull's file alone, while one is going: its bars are moved where they stand.
async function pullGlance() {
  if (!kept.pull || kept.pull.state !== "running" || kept.reading) return;
  let pull;
  try {
    pull = timesOnly(await get("status/pull.json", true));
  } catch {
    return;
  }
  if (!pull) return;
  kept.pull = pull;
  const seen = pullOf(pull, new Date());
  if (!seen || seen.shape !== kept.pullShape) {
    await read();
    return;
  }
  for (const row of seen.rows) {
    for (const bar of app.querySelectorAll(`[data-pull="${CSS.escape(row.symbol)}"]`)) bar.style.width = `${(row.share * 100).toFixed(1)}%`;
    for (const words of app.querySelectorAll(`[data-pull-words="${CSS.escape(row.symbol)}"]`)) words.textContent = row.words;
  }
  for (const said of app.querySelectorAll("[data-pull-said]")) said.textContent = pullSaid(seen);
}

// One tile a symbol, for every symbol the ledger has seen done: when it was last run, and what the last run
// priced for it, a dot an expiry. A symbol the last run left out stays, dimmed, with the time it was last run.
function symbols(seen, runs) {
  const status = kept.status ? kept.status.symbols : [];
  const all = symbolsOf(runs);
  const now = work();
  const going = now && now.state === "running" ? now : null;
  // While a run is going a tile says where its symbol stands in it: waiting, with which worker and how far, or done.
  const standing = (name) => {
    const one = going ? going.symbols.find((held) => held.symbol === name) : null;
    if (!one) return "";
    const words = one.state === "waiting" ? "Waiting for a worker" : one.state === "done" ? "Done in this run" : `Worker ${one.worker}`;
    return `<div class="standing ${one.state}"><span class="small">${esc(words)}</span>${bar(one)}
      <span class="small nums muted" data-saying="${esc(name)}">${esc(one.saying)}</span></div>`;
  };
  // A symbol a run that is going has not done yet has no figures of this run: a zero there is not a fault.
  const notYet = (name) => Boolean(going && going.symbols.some((held) => held.symbol === name && held.state !== "done"));
  // A symbol the status holds and the ledger does not name: its time is the run's own end.
  for (const symbol of status) {
    if (all.some((one) => one.symbol === symbol.symbol)) continue;
    const run = kept.status.run || {};
    all.push({ symbol: symbol.symbol, last: (run.state === "running" ? run.started : run.finished) || null, run: run.id, times: 1, latest: true });
  }
  if (!all.length) {
    return `<section aria-label="The symbols">
      <div class="heading"><h2>Symbols</h2><span class="muted small">None yet: no run on record has finished a symbol.</span></div>
    </section>`;
  }
  const tiles = all.map((one) => {
    const symbol = one.latest ? status.find((held) => held.symbol === one.symbol) : null;
    const row = symbol ? seen.health.rows.find((held) => held.symbol === one.symbol) : null;
    const lights = row ? row.cells.map((cell) => cell.light) : [];
    const inRun = going ? going.symbols.find((held) => held.symbol === one.symbol) : null; // its place in a run that is going
    const kind = inRun && inRun.state === "running" ? "busy" : !symbol ? "none"
      : lights.includes("stopped") ? "stopped" : lights.includes("watch") ? "watch" : symbol.contracts > 0 ? "ok" : "none";
    const when = `<div class="when"><span class="eyebrow">Last run</span>${one.last ? at(one.last) : '<b>Not known</b>'}</div>`;
    if (!symbol) {
      // In a run that is going its figures are still to come: the tile keeps the time it was last run and says where it stands.
      return `<div class="tile${inRun ? "" : " out"}">
        <div class="sign">${mark(kind, 14)}<span class="ticker">${esc(one.symbol)}</span></div>
        ${when}
        ${inRun ? "" : `<div class="small muted">${one.latest ? "No figures: the status file has none for it" : "Not in the last run"}</div>`}
        ${standing(one.symbol)}
      </div>`;
    }
    const priced = symbol.expiries || 0, refused = symbol.expiriesRefused || 0;
    const dots = priced + refused <= 24
      ? `<span class="expiries" title="${priced} of ${priced + refused} expiries priced">${'<i class="yes"></i>'.repeat(priced)}${'<i class="no"></i>'.repeat(refused)}</span>` : "";
    return `<div class="tile">
      <div class="sign">${mark(kind, 14)}<span class="ticker">${esc(one.symbol)}</span></div>
      ${when}
      <div class="figure nums">${esc((symbol.contracts || 0).toLocaleString("en-US"))}<span>contracts priced</span></div>
      <div class="small muted nums">${priced} of ${priced + refused} expiries${dots}</div>
      ${symbol.contracts ? "" : `<div class="small">${notYet(one.symbol) ? "Not priced yet in this run." : refused && !priced ? "Nothing priced: every expiry was refused." : "Nothing priced, and the run does not say why."}</div>`}
      ${standing(one.symbol)}
    </div>`;
  });
  const inLast = all.filter((one) => one.latest).length;
  const count = all.length === 1 ? "1 symbol" : `${all.length} symbols`;
  const said = going ? `${count}. A run is going: ${going.done} of ${going.of} done.`
    : inLast === all.length ? `${count}, ${all.length === 1 ? "it was" : "all"} in the last run.` : `${count}, ${inLast} in the last run.`;
  return `<section aria-label="The symbols">
    <div class="heading"><h2>Symbols</h2><span class="muted small">${said}</span></div>
    <div class="tiles">${tiles.join("")}</div>
  </section>`;
}

// The sender's newest word on a run, for its row.
const ON_SITE = { shown: "on the site", refused: "held back from the site", "not-reached": "not sent: the database was not reached" };

// What has been going on: a row a run, newest first, each opening to what the ledger says of it.
function lately(runs) {
  const rows = runs.slice(0, 8).map((run) => {
    const took = run.ended ? `in ${span(Date.parse(run.ended) - Date.parse(run.started))}` : "";
    // A run the ledger never ended is called running only while the status file says that run is. Else it stopped without a line.
    const lost = run.state === "running" && !(kept.status && kept.status.run.id === run.id && kept.status.run.state === "running");
    const said = [`${lost ? "Started, and no end is on record" : RUN_WORD[run.state]} ${took}`.trim(), run.symbols.length ? run.symbols.join(", ") : null,
                  run.warnings ? `${run.warnings} ${run.warnings === 1 ? "warning" : "warnings"}` : null, run.madeUp ? "made-up data" : null,
                  run.site ? ON_SITE[run.site] : null].filter(Boolean);
    const events = run.events.map((event) => {
      const [word, kind] = KINDS[event.kind] || [event.kind, ""];
      return `<div class="event"><span class="at nums">${at(event.at, { since: false })}</span><span class="kind ${kind}">${esc(word)}</span><span class="text">${esc(event.text)}</span></div>`;
    });
    return `<details class="run" ${fold(`run-${run.id}`)}>
      <summary>${mark(lost ? "none" : RUN_LIGHT[run.state], 12)}<span class="nums">${at(run.ended || run.started)}</span><span class="said">${esc(said.join(" · "))}</span></summary>
      <div class="events">${events.join("")}</div>
    </details>`;
  });
  return `<section class="card" aria-label="Lately">
    <div class="heading"><h2>Lately</h2><span class="muted small">A row a run, newest first. Press one for what it said.</span></div>
    <div>${rows.join("") || '<p class="muted">No run is on record yet.</p>'}</div>
  </section>`;
}

// Where a rule's limit came from, when the rule sets one.
function cameFrom(rule) {
  return rule.from ? `<br><span class="muted small">Where the limit came from: ${esc(rule.from)}</span>` : "";
}

function detail(seen) {
  const part = seen.line.find((one) => one.key === kept.chosen);
  // The rules that hold now come first. The rest are a press away, so the whole rule book can be read.
  const held = part.rules.filter((rule) => rule.held).map((rule) =>
    `<li class="held">${mark(rule.light)}<span><b>${esc(rule.because)}</b><br><span class="muted">Rule: ${esc(rule.when)}</span>${cameFrom(rule)}</span></li>`);
  const rest = part.rules.filter((rule) => !rule.held).map((rule) => `<li>${mark(rule.light)}<span>${esc(rule.when)}${cameFrom(rule)}</span></li>`);
  const others = rest.length
    ? `<details ${fold("others")}><summary>${rest.length} other ${rest.length === 1 ? "rule" : "rules"}, not holding now</summary><ul class="rules">${rest.join("")}</ul></details>`
    : "";
  const rules = `<ul class="rules">${held.join("") || `<li class="held"><span>${esc(part.because)}</span></li>`}</ul>${others}`;
  const stage = part.stage;
  let reported = `<p class="muted">${esc(part.reports ? "The status file has nothing from this part." : "This part does not report to the status file.")}</p>`;
  if (part.key === "site" && seen.site) {
    const site = seen.site;
    const rows = [
      ["Address", site.address],
      ["Looked at", `${site.probedTime} (${site.probedAgo})`],
      ["Answered", site.answered ? `yes, ${site.httpStatus}` : `no. ${site.error || ""}`],
      ...(site.changed ? [["Files last changed", site.changedAt]] : []),
      ...(site.listRead ? [["Providers listed", `${site.providerCount}, of which ${site.sampleCount} marked as sample data`], ["Their ids", site.providers.join(", ")]] : []),
      ["Engine's provider", site.engineKnown ? `${site.engineId}, ${site.listed === undefined ? "not looked for" : site.listed ? "listed" : "not listed"}` : "not named in the status file"],
      ...(site.reads === "files" ? [["Files the engine wrote", site.filesWritten], ["Same on the site", site.filesSame], ["Different on the site", site.filesDifferent],
                                    ["Missing from the site", site.filesMissing], ...(site.notSame.length ? [["Not the same", site.notSame.join(", ")]] : [])] : []),
      ...(site.reads === "database" ? [["Provider read from", `its database${site.committed ? ", with files kept to fall back to" : ", with no file kept beside it"}. This page does not read it: it goes by the sender's lines in the ledger`]] : []),
      ...(site.reads === "database" && seen.sender ? senderRows(seen.sender) : []),
    ];
    reported = `<dl class="nums">${rows.map(([name, value]) => `<dt>${esc(name)}</dt><dd>${esc(value)}</dd>`).join("")}</dl>`;
  }
  if (stage) {
    const rows = [
      ["State", stage.state + (stage.on ? ` on ${stage.on}` : "")],
      ["Started", stage.started ? both(stage.started) : stage.state === "waiting" ? "not yet" : null], // null is a gap: it did, and the file gives no time
      ["Finished", stage.finished ? both(stage.finished) : ["done", "failed"].includes(stage.state) ? null : "not yet"],
      ["Time spent", `${stage.seconds} s`],
      ["Symbols done", stage.symbols.length ? stage.symbols.join(", ") : "none"],
      ["Newest data", stage.newest || "not said"],
      ...Object.entries(stage.counts).map(([name, value]) => [words(name), value.toLocaleString("en-US")]),
      ["Warnings", stage.warnings],
      ...(stage.error ? [["Error", stage.error]] : []),
    ];
    reported = `<dl class="nums">${rows.map(([name, value]) => `<dt>${esc(name)}</dt><dd>${value === null ? GAP : esc(value)}</dd>`).join("")}</dl>`;
  }
  return `<section class="card" aria-label="Detail of the chosen part" aria-live="polite">
    <div class="detail">
      <div><span class="eyebrow">${esc(part.label)}: what it is</span><span>${esc(part.what)}</span></div>
      <div><span class="eyebrow">The rules behind its light</span>${rules}</div>
      <div><span class="eyebrow">${part.key === "site" ? "What this page last found at the site" : "What it last reported"}</span>${reported}</div>
    </div>
  </section>`;
}

// What the sender wrote in the ledger about the last run that finished, as rows for the live site's detail.
const SENDER_SAID = { shown: "the site's database shows it", refused: "it was refused, and is not on the site", "not-reached": "the database could not be reached with it",
                      nothing: "nothing yet" };
function senderRows(sender) {
  return [
    ["Last run finished", sender.finished ? `${both(sender.finished)}, ${sender.finishedAgo}` : "none on record"],
    ...(sender.said ? [["Sender on that run", SENDER_SAID[sender.said] + (sender.saidAt ? `. Written ${sender.saidAt} (${sender.saidAgo})` : "")]] : []),
    ...(sender.saidText && sender.said !== "shown" ? [["In its words", sender.saidText]] : []),
    ["Database shows", sender.shownRun
      ? `${sender.shownRun === sender.lastRun ? "the last run" : sender.shownFinished ? `the run that finished ${both(sender.shownFinished)}` : "an older run"}. The sender saw it there ${sender.sawAt} (${sender.sawAgo})`
      : "the sender has never said"],
  ];
}

// The runs through the day: one light, the rule that set it, the others that hold, and the session's own figures.
function through(seen) {
  const part = seen.session;
  const also = part.rules.filter((rule) => rule.held && rule.because !== part.because).map((rule) =>
    `<li class="held">${mark(rule.light)}<span>${esc(rule.because)}${cameFrom(rule)}</span></li>`);
  const set = part.rules.find((rule) => rule.held && rule.because === part.because);
  return `<section class="card" aria-label="${esc(part.label)}">
    <div class="heading"><h2>${esc(part.label)}</h2><span class="muted small">${esc(part.what)}</span></div>
    <div class="detail">
      <div>${light(part.light, part.word)}<p><b>${esc(part.because)}</b>${set ? `<br><span class="muted">Rule: ${esc(set.when)}</span>${cameFrom(set)}` : ""}</p>
        ${also.length ? `<ul class="rules">${also.join("")}</ul>` : ""}</div>
      <div class="nums">${part.lines.map(esc).join("<br>") || '<span class="muted">No figures of a session to show: there is no session file, or it does not hold them.</span>'}</div>
    </div>
  </section>`;
}

function health(seen) {
  if (!seen.health.rows.length) {
    return `<section class="card" aria-label="Model health"><h2>Model health</h2><p class="muted">No symbol has reported: there is no status file, or its run names no symbol.</p></section>`;
  }
  const head = seen.health.columns.map((column) => `<th scope="col">${esc(column.label)}<br>${esc(column.note)}</th>`).join("");
  const limits = seen.health.columns.filter((column) => column.from).map((column) =>
    `<dt>${esc(column.label)}, ${esc(column.note)}</dt><dd>${esc(column.from)}</dd>`).join("");
  const body = seen.health.rows.map((row) => `<tr><th scope="row">${esc(row.symbol)}</th>${row.cells.map((cell) =>
    `<td>${cell.light ? `<span title="${esc(cell.because || "")}">${light(cell.light, cell.text, cell.light === "ok")}</span>` : esc(cell.text)}</td>`).join("")}</tr>`).join("");
  // Why each mark is there is said under the table as well as in a tooltip: a phone has no pointer to hold over a cell.
  const marked = seen.health.rows.flatMap((row) => row.cells.map((cell, index) => ({ cell, column: seen.health.columns[index] }))
    .filter((one) => (one.cell.light === "watch" || one.cell.light === "stopped") && one.cell.because)
    .map((one) => `<li class="held">${mark(one.cell.light)}<span><b>${esc(row.symbol)}, ${esc(one.column.label)}: ${esc(one.cell.text)}.</b> ${esc(one.cell.because)}</span></li>`));
  const blank = seen.health.rows.filter((row) => row.cells.some((cell) => cell.light === "none")).map((row) => row.symbol);
  const run = kept.status ? kept.status.run : null;
  const ranAt = run && (run.finished || run.started) ? ` It ${run.finished ? "finished" : "started"} ${at(run.finished || run.started)}.` : "";
  return `<section class="card" aria-label="Model health">
    <div class="heading"><h2>Model health</h2><span class="muted small nums">One row a symbol, from the latest run. A figure outside its limit is marked.${ranAt}</span></div>
    <div class="scroll"><table class="nums"><thead><tr><th scope="col">Symbol</th>${head}</tr></thead><tbody>${body}</tbody></table></div>
    ${marked.length ? `<div><span class="eyebrow">What is marked, and why</span><ul class="rules">${marked.join("")}</ul><p class="muted small">A mark is a figure outside its limit. It is for whoever looks after the engine to weigh, and nothing to do for anybody else. Where it is also a fault, The line says so on the part it is about.</p></div>` : ""}
    ${blank.length ? `<p class="muted small">"no report" (${esc(blank.join(", "))}): the latest run wrote no such figure for that symbol. While a run is going, a symbol has none until the run has done it.</p>` : ""}
    ${limits ? `<details ${fold("limits")}><summary>Where each limit came from</summary><dl class="limits">${limits}</dl></details>` : ""}
  </section>`;
}

function checks(seen) {
  const rows = seen.checks.map((check) => `<div class="check"><span>${esc(check.label)}</span>${light(check.light, check.because, check.light === "ok")}</div>`);
  return `<section class="card" aria-label="Standing checks">
    <div class="heading"><h2>Standing checks</h2><span class="muted small">What must hold before a desk is sold to. Each is judged now, from the latest run and this page's last look at the site. One that does not read Yes is a thing still to settle before selling. Where it is also a fault, The line says so on the part it is about, and who to tell.</span></div>
    <div class="checks nums">${rows.join("")}</div>
  </section>`;
}

const KINDS = { "run-started": ["Run", "ok"], "run-finished": ["Run", "ok"], "run-failed": ["Failed", "stopped"], warning: ["Warning", "watch"], "symbol-done": ["Symbol", ""],
                // The sender's lines about a run (engine/post.py).
                "site-shown": ["Site", "ok"], "site-refused": ["Held back", "watch"], "site-not-reached": ["Not sent", "watch"] };

// A moment on both clocks, for the part of the page where a fault is looked for: "Fri 11 Dec, 3:37 PM (11 Dec, 21:37 UTC)".
function both(stamp) {
  const when = local(stamp, new Date());
  return `${when.named}, ${when.time} (${short(stamp)})`;
}

function activity(seen) {
  const rows = seen.activity.map((event) => {
    const [word, kind] = KINDS[event.kind] || [event.kind, ""];
    return `<div class="event"><span class="at wide nums">${event.at ? esc(both(event.at)) : GAP}</span><span class="kind ${kind}">${esc(word)}</span><span class="text">${esc(event.text)}</span></div>`;
  });
  return `<section class="card narrow" aria-label="Recent activity">
    <div class="heading"><h2>The ledger</h2><span class="muted small">Every line the runs and the sender wrote, newest first, on this clock and in UTC.</span></div>
    <div>${rows.join("") || '<p class="muted">The ledger is empty: no run has written a line.</p>'}</div>
  </section>`;
}

function footer() {
  const legend = ["ok", "watch", "stopped", "busy", "none"].map((kind) => light(kind, WORDS[kind])).join("");
  return `<footer>${legend}
    <span class="end">Read ${kept.readAt ? at(kept.readAt.toISOString()) : "not yet"}. It reads again every ${esc(kept.rules.refreshSeconds)} seconds.</span>
  </footer>`;
}

// What is for finding a fault, closed until somebody asks: the runs through the day by their rules, the model's
// health, the standing checks and the whole ledger. Every time in it is on both clocks.
function diagnosis(seen) {
  return `<details class="diagnosis" ${fold("diagnosis")}>
    <summary><b>Details, for finding a fault</b><span class="muted small">The rules behind the lights, the model's health, the standing checks and the whole ledger, with UTC.</span></summary>
    <div class="inside">
      ${through(seen)}
      <div class="columns"><div class="wide">${health(seen)}${checks(seen)}</div>${activity(seen)}</div>
      <p class="muted small">Every light is worked out on this page, from rules.json and the clock.</p>
    </div>
  </details>`;
}

function draw() {
  if (!kept.rules) {
    app.innerHTML = `<p class="trouble">This page cannot read its rules file, so it can show nothing${kept.trouble ? ` (${esc(kept.trouble)})` : ""}. It tries again by itself. If this stays, tell whoever looks after the engine.</p>`;
    return;
  }
  const seen = view(kept.rules, kept.status, kept.ledger, new Date(), kept.site, kept.session);
  kept.verdict = seen.verdict; // for the row at the top, which header() draws
  // No part is opened for the reader: the front shows, and a press on a part asks for what is behind its light.
  if (kept.chosen && !seen.line.some((part) => part.key === kept.chosen)) kept.chosen = null;
  const runs = runsOf(kept.ledger);
  const held = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.part : null;
  // The site's notes above the headline fold open and shut, and a drawing must not shut one or take the reader's place
  // in it. A reading may come between a press and the note's own "toggle", so what is open is read off the page.
  const active = document.activeElement;
  const focused = active && typeof active.closest === "function" && active.closest(".op-note") ? active.closest(".op-note").dataset.open : null;
  const expanded = new Set([...app.querySelectorAll(".op-note[open]")].map((note) => note.dataset.open));
  const siteTrouble = () => `<details class="op-note op-stop" ${fold("read-error")}><summary><strong>Engine report unavailable</strong>
        <span>${kept.readAt ? `Last read ${esc(kept.readAt.toLocaleString("en-US", { timeZone: "America/Chicago" }))} CT.` : "No confirmed read."} Check the connection and refresh.</span></summary>
        <p>${esc(kept.trouble)}</p><p>Confirm a newer report time before relying on the diagnostics below.</p></details>`;
  const trouble = kept.trouble && onSite ? siteTrouble() : kept.trouble
    ? `<p class="trouble" role="alert">This page could not read the engine's status just now (${esc(kept.trouble)}). ${kept.readAt ? `What is shown was read ${esc(ago(Math.floor((Date.now() - kept.readAt.getTime()) / 60000)))} and may be old.` : "Nothing has been read yet."} It tries again every ${esc(kept.rules.refreshSeconds)} seconds. If this stays, the page has lost its connection: load it again.</p>`
    : "";
  kept.shape = shapeOf(workOf(kept.progress, kept.status ? kept.status.run.id : null));
  const timingFocus = outside && outside.timingFocus ? outside.timingFocus() : undefined;
  const overview = outside && outside.overview ? outside.overview(kept.market, kept.utc) || "" : "";
  const plot = outside && outside.paintTiming ? '<section id="plot"></section>' : "";
  app.innerHTML = `${header()}${trouble}${overview}${hero(seen)}${plot}${rhythm(runs)}${compute()}${dataRead()}${dividendsRead()}${downloading()}${theLine(seen)}${kept.chosen ? detail(seen) : ""}${symbols(seen, runs)}${lately(runs)}
    ${diagnosis(seen)}${footer()}`;
  if (held) {
    const again = app.querySelector(`button[data-part="${CSS.escape(held)}"]`);
    if (again) again.focus();
  }
  for (const note of app.querySelectorAll(".op-note")) {
    note.open = expanded.has(note.dataset.open);
    if (focused && focused === note.dataset.open) note.querySelector("summary").focus({ preventScroll: true });
  }
  if (outside && outside.paintTiming) outside.paintTiming(timingFocus);
  if (outside && outside.announce) outside.announce();
}

// A press on the dial: the count is sent, and what the server then holds is what the page shows.
async function turn(step) {
  if (!kept.control || kept.setting || (outside && outside.readOnly)) return;
  const asked = dialled(kept.control.workers, step, kept.control.cores);
  if (asked === kept.control.workers) return;
  kept.setting = true;
  try {
    const answer = await fetch("control", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ workers: asked }) });
    if (!answer.ok) throw new Error(`the dial was answered ${answer.status}`);
    kept.control = await answer.json();
    kept.trouble = null;
  } catch (error) {
    kept.trouble = String(error.message || error);
  } finally {
    kept.setting = false;
  }
  draw();
  const again = app.querySelector(`[data-turn="${step}"]`);
  if (again && !again.disabled) again.focus();
}

// What is chosen on the page with the mouse, as its two ends, or null.
function drawnOver() {
  const words = document.getSelection && document.getSelection();
  return words && !words.isCollapsed ? [words.anchorNode, words.anchorOffset, words.focusNode, words.focusOffset] : null;
}
let atPress = null; // the same as a press begins: a press on words that were chosen before it lets go of them only after its click
app.addEventListener("mousedown", () => { atPress = drawnOver(); });

app.addEventListener("click", (event) => {
  const dial = event.target.closest("[data-turn]");
  if (dial) {
    turn(Number(dial.dataset.turn));
    return;
  }
  if (event.target.closest("[data-utc]")) {
    kept.utc = !kept.utc;
    draw();
    const again = app.querySelector("[data-utc]");
    if (again) again.focus();
    return;
  }
  const part = event.target.closest("[data-part]");
  if (!part) return;
  // A value drawn over with this press is being copied: that opens nothing. The button always does.
  const over = drawnOver();
  const before = over && atPress && over.every((end, index) => end === atPress[index]);
  if (over && !before && part.contains(over[0]) && !event.target.closest("button")) return;
  kept.chosen = kept.chosen === part.dataset.part ? null : part.dataset.part; // a second press puts it away again
  draw();
});

// A <details> does not say so when it is opened unless asked at the capture phase.
app.addEventListener("toggle", (event) => {
  const name = event.target.dataset && event.target.dataset.open;
  if (!name) return;
  if (event.target.open) kept.open.add(name);
  else kept.open.delete(name);
}, true);

// A page that is shown again is read at once, and does not wait for its next reading, up to `refreshSeconds` away. A
// browser slows the clocks of a hidden page, and the site takes its own cards off while its page is hidden.
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) readAgain();
});

await readAgain();
// The progress file is looked at every second, and more often while a run is going, so a bar is never far behind the
// words beside it.
let looks = 0;
async function watch() {
  await glance();
  looks += 1;
  if (looks % 5 === 0) await pullGlance(); // the pull's own file, on every fifth look
  setTimeout(watch, kept.progress && kept.progress.state === "running" ? 400 : 1000);
}
setTimeout(watch, 1000);
setInterval(read, Math.max(5, (kept.rules && kept.rules.refreshSeconds) || 30) * 1000);
// The clock on the page ticks by itself, one line of text a second, so the page is seen to be alive between readings.
setInterval(() => {
  const clock = document.getElementById("now");
  if (clock) clock.textContent = wallClock(new Date());
  // The same tick says so when the page has stopped reading: a reading that never answers draws nothing again.
  const stale = document.getElementById("stale");
  if (stale) {
    const words = staleWords();
    stale.textContent = words;
    stale.hidden = !words;
  }
}, 1000);
