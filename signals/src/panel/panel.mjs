// The control panel's page. It reads rules.json, status/status.json and status/runs.jsonl, and
// status/session.json when runs are made through the day, has judge.mjs work out the lights, and
// draws them. It reads again, and judges again against the
// clock, every few seconds: a status that stops changing grows old on the page by itself.
// Every few minutes it also has probe.mjs look at the live site.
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
import { nextRun, marketAt } from "./market.mjs";

const app = document.getElementById("app");
// `open` holds the folds the reader opened, by name, so a fresh drawing leaves them open. `utc` adds UTC to every time.
const kept = { rules: null, status: null, session: null, ledger: [], chosen: null, trouble: null, readAt: null, open: new Set(), utc: false,
               site: null, probedFor: null, probing: false,
               // `progress` is where each symbol stands in a run that is going, `control` what the dial has set, `shape` which
               // boxes the last drawing made for the work, and `setting` is true while a press on the dial is on its way.
               progress: null, control: null, shape: "none", setting: false, reading: false };

// The state in words for somebody walking by. The judge's own word and reason stand beside it.
const PLAINLY = { ok: "Up to date", busy: "Running now", watch: "Review checks", none: "Nothing to show yet", stopped: "Not up to date" };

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
const outside = globalThis.signalshopperPanel || null;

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

async function read() {
  try {
    if (!kept.rules) kept.rules = await get("rules.json", true);
    if (!kept.rules) throw new Error("rules.json is missing");
    const status = await get("status/status.json", true);
    const ledger = lines(await get("status/runs.jsonl", false));
    const session = await get("status/session.json", true); // there only when runs are made through the day
    const progress = await get("status/progress.json", true); // there once a run has kept one
    const control = await get("control", true).catch(() => null); // an older server has no dial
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
    const pull = await get("status/pull.json", true).catch(() => null); // there when a pull of data is watched
    Object.assign(kept, { status, ledger, session, progress, control, schedule, pull, trouble: null, readAt: new Date() });
    await outside?.loadOverview?.();
  } catch (error) {
    outside?.forgetOverview?.();
    kept.trouble = String(error.message || error);
  }
  draw();
  look();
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

// A look at the progress file alone, between two readings: a run is seconds long, and the page reads twice a minute.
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
    kept.reading = true;
    try {
      await read();
    } finally {
      kept.reading = false;
    }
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
  // `split` keeps the hour alone in the large figure and puts another day's name on the line under it.
  const apart = how.split && when.day;
  const words = apart ? when.time : `${when.day ? `${when.day}, ` : ""}${when.time}`;
  const gone = how.since === false ? "" : ` <span class="since">${esc(`${apart ? `${when.day} \u00b7 ` : ""}${since(stamp, now)}`)}</span>`;
  const utc = kept.utc ? ` <span class="utc">${esc(short(stamp))}</span>` : "";
  return `<time datetime="${esc(stamp)}" title="${esc(short(stamp))}"><b>${esc(words)}</b>${gone}${utc}</time>`;
}

function fold(name) {
  return `data-open="${esc(name)}"${kept.open.has(name) ? " open" : ""}`;
}

function header() {
  const now = new Date();
  const today = local(now.toISOString(), now).named;
  return `<header>
    <div class="title"><span class="eyebrow">SignalShopper</span><h1>Control panel</h1></div>
    <div class="now nums">
      <b id="now">${esc(wallClock(now))}</b>
      <span>${esc(today)}, ${esc(zoneName(now))}</span>
      <button type="button" class="chip" data-utc aria-pressed="${kept.utc}" title="Show every time in UTC as well">UTC</button>
    </div>
  </header>`;
}

// The state, large, and the three moments that say how fresh things are.
function hero(seen) {
  const run = kept.status ? kept.status.run : null;
  const running = run && run.state === "running";
  const took = run && run.seconds !== null && run.seconds !== undefined ? `took ${esc(span(run.seconds * 1000))}` : "not finished";
  const last = run
    ? `<div><span class="eyebrow">${running ? "Running since" : "Last run"}</span>${at(running ? run.started : run.finished || run.started, { split: true })}<span class="muted">${running ? "" : took}</span></div>`
    : `<div><span class="eyebrow">Last run</span><b>None on record</b></div>`;
  const figures = seen.figures
    ? `<div><span class="eyebrow">Figures are of</span>${at(seen.figures.asOf, { split: true })}</div>`
    : `<div><span class="eyebrow">Figures are of</span><b>Not known</b></div>`;
  const next = `<div><span class="eyebrow">Next run</span>${nextMoment()}</div>`;
  const madeUp = run && run.madeUp ? '<span class="pill">Made-up data, not the market</span>' : "";
  const delayed=kept.trouble || outside?.late?.();
  const light=delayed && seen.verdict.light!=="stopped"?"watch":seen.verdict.light;
  const headline=light==="stopped"?"Not up to date":delayed?"Report unverified":
    outside?.overview && light==="watch"?"Review nightly checks":PLAINLY[light];
  return `<section class="hero ${light}" aria-label="Where things stand">
    <div class="state">${mark(light, 56)}
      <div><h2>${esc(headline)}</h2><p>${delayed?"Last assessment · ":""}${esc(seen.verdict.because)}</p>${madeUp}</div></div>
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
  if (!next) return '<b>Not on record</b><span class="muted">the status does not say when</span>';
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
    const arrow = index === seen.line.length - 1 ? "" : seen.links[index]
      ? `<div class="link" aria-hidden="true"><svg width="36" height="12" viewBox="0 0 36 12"><path d="M0 6 H26" stroke="${COLOURS.ok}" stroke-width="2" fill="none"></path><path d="M26 1 L34 6 L26 11 Z" fill="${COLOURS.ok}"></path></svg></div>`
      : `<div class="link" aria-hidden="true"><svg width="36" height="12" viewBox="0 0 36 12"><path d="M0 6 H26" stroke="${COLOURS.none}" stroke-width="2" stroke-dasharray="4 4" fill="none"></path><path d="M26 1 L34 6 L26 11 Z" fill="${COLOURS.none}"></path></svg></div>`;
    // The front shows a part's figures and when it last did something. Why its light is what it is waits for a press,
    // and a line that carries a UTC time is left to the moment under it, which is on the reader's clock.
    const [figure, ...rest] = (part.lines.length ? part.lines.filter((line) => !/\bUTC\b/.test(line)) : [part.word])
      .map((line) => String(line).replace(/\/Users\/[^/\s]+\//, "~/")); // a home folder is said the short way
    const moment = part.key === "site" ? seen.site && seen.site.changed : part.stage && (part.stage.finished || part.stage.started);
    return `<div class="hop"><button type="button" class="part ${part.light}" data-part="${esc(part.key)}" aria-pressed="${part.key === kept.chosen}">
      <span class="step">${index + 1} ${esc(part.short)}</span>
      <span class="sign">${mark(part.light, 22)}<span class="name">${esc(part.label)}</span></span>
      <span class="figure">${esc(figure)}</span>
      ${rest.length ? `<span class="facts">${rest.map(esc).join("<br>")}</span>` : ""}
      <span class="when">${moment ? at(moment) : `<span class="muted">${esc(part.word)}</span>`}</span>
    </button>${arrow}</div>`;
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
      <span class="muted small">of ${esc(control.cores)} cores, from the next run. The dial is on the machine.</span>
    </div>` : control ? `<div class="dial" role="group" aria-label="Workers for the next run">
      <span class="eyebrow">Workers</span>
      <button type="button" class="turn" data-turn="-1" aria-label="One worker fewer" ${set <= 1 || kept.setting ? "disabled" : ""}>&minus;</button>
      <b class="count nums" aria-live="polite">${esc(set)}</b>
      <button type="button" class="turn" data-turn="1" aria-label="One worker more" ${set >= control.cores || kept.setting ? "disabled" : ""}>+</button>
      <span class="muted small">of ${esc(control.cores)} cores, from the next run</span>
    </div>` : "";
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
  if (going) {
    said = `${now.done} of ${now.of} symbols done${now.waiting.length ? `, ${now.waiting.length} waiting` : ""}.`;
  } else if (run && run.workers) {
    const count = kept.status.symbols.length;
    said = `The last run priced ${count} symbol${count === 1 ? "" : "s"} with ${run.workers} worker${run.workers === 1 ? "" : "s"}${
      run.seconds !== null && run.seconds !== undefined ? `, in ${span(run.seconds * 1000)}` : ""}.`;
  } else {
    said = "A worker prices one symbol at a time. More workers price more symbols at once.";
  }
  return `<section class="card compute" aria-label="Compute">
    <div class="heading"><h2>Compute</h2><span class="muted small">${esc(said)}</span>${dial}</div>
    <div class="lanes">${rows}</div>
  </section>`;
}

// What the compute reads: how far back each symbol's data goes, on one line of time for them all.
function dataRead() {
  const found = heldOf(kept.status ? kept.status.symbols : []);
  if (!found) return "";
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
    <div class="heading"><h2>Data</h2><span class="muted small">What the compute reads, and how far back. ${esc(said)}</span>
      <span class="muted small nums ends">${esc(dayWords(found.from))} to ${esc(dayWords(found.to))}</span></div>
    <div class="reaches">${rows}</div>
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
  return `${on}, ${seen.done} of ${count} done, ${left}.${seen.silent ? " Nothing heard from it lately." : ""}`;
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
    pull = await get("status/pull.json", true);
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
  // A symbol the status holds and the ledger does not name: its time is the run's own end.
  for (const symbol of status) {
    if (all.some((one) => one.symbol === symbol.symbol)) continue;
    const run = kept.status.run || {};
    all.push({ symbol: symbol.symbol, last: run.finished || run.started || null, run: run.id, times: 1, latest: true });
  }
  if (!all.length) return "";
  const tiles = all.map((one) => {
    const symbol = one.latest ? status.find((held) => held.symbol === one.symbol) : null;
    const row = symbol ? seen.health.rows.find((held) => held.symbol === one.symbol) : null;
    const lights = row ? row.cells.map((cell) => cell.light) : [];
    const inRun = going ? going.symbols.find((held) => held.symbol === one.symbol) : null; // its place in a run that is going
    const kind = inRun && inRun.state === "running" ? "busy" : !symbol ? "none"
      : lights.includes("stopped") ? "stopped" : lights.includes("watch") ? "watch" : symbol.contracts > 0 ? "ok" : "none";
    const when = `<div class="when"><span class="eyebrow">Last run</span>${one.last ? at(one.last) : '<b>Not on record</b>'}</div>`;
    if (!symbol) {
      // In a run that is going its figures are still to come: the tile keeps the time it was last run and says where it stands.
      return `<div class="tile${inRun ? "" : " out"}">
        <div class="sign">${mark(kind, 14)}<span class="ticker">${esc(one.symbol)}</span></div>
        ${when}
        ${inRun ? "" : `<div class="small muted">${one.latest ? "No figures on record" : "Not in the last run"}</div>`}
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

// What has been going on: a row a run, newest first, each opening to what the ledger says of it.
function lately(runs) {
  const rows = runs.slice(0, 8).map((run) => {
    const took = run.ended ? `in ${span(Date.parse(run.ended) - Date.parse(run.started))}` : "";
    const said = [`${RUN_WORD[run.state]} ${took}`.trim(), run.symbols.length ? run.symbols.join(", ") : null,
                  run.warnings ? `${run.warnings} ${run.warnings === 1 ? "warning" : "warnings"}` : null, run.madeUp ? "made-up data" : null].filter(Boolean);
    const events = run.events.map((event) => {
      const [word, kind] = KINDS[event.kind] || [event.kind, ""];
      return `<div class="event"><span class="at nums">${at(event.at, { since: false })}</span><span class="kind ${kind}">${esc(word)}</span><span class="text">${esc(event.text)}</span></div>`;
    });
    return `<details class="run" ${fold(`run-${run.id}`)}>
      <summary>${mark(RUN_LIGHT[run.state], 12)}<span class="nums">${at(run.ended || run.started)}</span><span class="said">${esc(said.join(" · "))}</span></summary>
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
  const rules = `<ul class="rules">${held.join("") || '<li class="held"><span>No rule holds, so nothing is claimed.</span></li>'}</ul>${others}`;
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
      ...(site.listed ? [["Files the engine wrote", site.filesWritten], ["Same on the site", site.filesSame], ["Different on the site", site.filesDifferent],
                         ["Missing from the site", site.filesMissing], ...(site.notSame.length ? [["Not the same", site.notSame.join(", ")]] : [])] : []),
    ];
    reported = `<dl class="nums">${rows.map(([name, value]) => `<dt>${esc(name)}</dt><dd>${esc(value)}</dd>`).join("")}</dl>`;
  }
  if (stage) {
    const rows = [
      ["State", stage.state + (stage.on ? ` on ${stage.on}` : "")],
      ["Started", stage.started ? both(stage.started) : "not yet"],
      ["Finished", stage.finished ? both(stage.finished) : "not yet"],
      ["Time spent", `${stage.seconds} s`],
      ["Symbols done", stage.symbols.length ? stage.symbols.join(", ") : "none"],
      ["Newest data", stage.newest || "not said"],
      ...Object.entries(stage.counts).map(([name, value]) => [words(name), value.toLocaleString("en-US")]),
      ["Warnings", stage.warnings],
      ...(stage.error ? [["Error", stage.error]] : []),
    ];
    reported = `<dl class="nums">${rows.map(([name, value]) => `<dt>${esc(name)}</dt><dd>${esc(value)}</dd>`).join("")}</dl>`;
  }
  return `<section class="card" aria-label="Detail of the chosen part" aria-live="polite">
    <div class="detail">
      <div><span class="eyebrow">${esc(part.label)}: what it is</span><span>${esc(part.what)}</span></div>
      <div><span class="eyebrow">The rules behind its light</span>${rules}</div>
      <div><span class="eyebrow">${part.key === "site" ? "What the panel last found" : "What it last reported"}</span>${reported}</div>
    </div>
  </section>`;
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
      <div class="nums">${part.lines.map(esc).join("<br>") || '<span class="muted">Nothing to show.</span>'}</div>
    </div>
  </section>`;
}

function health(seen) {
  if (!seen.health.rows.length) {
    return `<section class="card" aria-label="Model health"><h2>Model health</h2><p class="muted">No symbol has reported.</p></section>`;
  }
  const head = seen.health.columns.map((column) => `<th scope="col">${esc(column.label)}<br>${esc(column.note)}</th>`).join("");
  const limits = seen.health.columns.filter((column) => column.from).map((column) =>
    `<dt>${esc(column.label)}, ${esc(column.note)}</dt><dd>${esc(column.from)}</dd>`).join("");
  const body = seen.health.rows.map((row) => `<tr><th scope="row">${esc(row.symbol)}</th>${row.cells.map((cell) =>
    `<td>${cell.light ? `<span title="${esc(cell.because || "")}">${light(cell.light, cell.text, cell.light === "ok")}</span>` : esc(cell.text)}</td>`).join("")}</tr>`).join("");
  return `<section class="card" aria-label="Model health">
    <div class="heading"><h2>Model health</h2><span class="muted small">One row a symbol, from the latest run. A figure outside its limit is marked.</span></div>
    <div class="scroll"><table class="nums"><thead><tr><th scope="col">Symbol</th>${head}</tr></thead><tbody>${body}</tbody></table></div>
    ${limits ? `<details ${fold("limits")}><summary>Where each limit came from</summary><dl class="limits">${limits}</dl></details>` : ""}
  </section>`;
}

function checks(seen) {
  const rows = seen.checks.map((check) => `<div class="check"><span>${esc(check.label)}</span>${light(check.light, check.because, check.light === "ok")}</div>`);
  return `<section class="card" aria-label="Standing checks">
    <div class="heading"><h2>Standing checks</h2><span class="muted small">What must hold before a desk is sold to.</span></div>
    <div class="checks nums">${rows.join("")}</div>
  </section>`;
}

const KINDS = { "run-started": ["Run", "ok"], "run-finished": ["Run", "ok"], "run-failed": ["Failed", "stopped"], warning: ["Warning", "watch"], "symbol-done": ["Symbol", ""] };

// A moment on both clocks, for the part of the page where a fault is looked for: "Fri 11 Dec, 3:37 PM (11 Dec, 21:37 UTC)".
function both(stamp) {
  const when = local(stamp, new Date());
  return `${when.named}, ${when.time} (${short(stamp)})`;
}

function activity(seen) {
  const rows = seen.activity.map((event) => {
    const [word, kind] = KINDS[event.kind] || [event.kind, ""];
    return `<div class="event"><span class="at wide nums">${esc(both(event.at))}</span><span class="kind ${kind}">${esc(word)}</span><span class="text">${esc(event.text)}</span></div>`;
  });
  return `<section class="card narrow" aria-label="Recent activity">
    <div class="heading"><h2>The ledger</h2><span class="muted small">Every line the runs wrote, newest first, on this clock and in UTC.</span></div>
    <div>${rows.join("") || '<p class="muted">The ledger is empty.</p>'}</div>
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
    app.innerHTML = `<p class="trouble">The panel cannot read its rules. ${esc(kept.trouble || "")}</p>`;
    return;
  }
  const seen = view(kept.rules, kept.status, kept.ledger, new Date(), kept.site, kept.session);
  // No part is opened for the reader: the front shows, and a press on a part asks for what is behind its light.
  if (kept.chosen && !seen.line.some((part) => part.key === kept.chosen)) kept.chosen = null;
  const runs = runsOf(kept.ledger);
  const held = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.part : null;
  const focused=document.activeElement?.closest('.op-note')?.dataset.open;
  // A poll may race the asynchronous toggle event.
  const expanded=new Set([...app.querySelectorAll('.op-note[open]')].map(x=>x.dataset.open));
  const trouble = kept.trouble
    ? `<details class="op-note op-stop" ${fold("read-error")}><summary><strong>Engine report unavailable</strong>
        <span>${kept.readAt?"Last read "+esc(kept.readAt.toLocaleString("en-US",{timeZone:"America/Chicago"}))+" CT.":"No confirmed read."} Check the connection and refresh.</span></summary>
        <p>${esc(kept.trouble)}</p><p>Confirm a newer report time before relying on the diagnostics below.</p></details>`
    : "";
  kept.shape = shapeOf(workOf(kept.progress, kept.status ? kept.status.run.id : null));
  const timingFocus=outside?.timingFocus?.();
  app.innerHTML = `${header()}${trouble}${outside?.overview?.(kept.market,kept.utc)||""}${hero(seen)}${outside?.paintTiming?'<section id="plot"></section>':''}${rhythm(runs)}${compute()}${dataRead()}${downloading()}${theLine(seen)}${kept.chosen ? detail(seen) : ""}${symbols(seen, runs)}${lately(runs)}
    ${diagnosis(seen)}${footer()}`;
  for(const note of app.querySelectorAll('.op-note')){
    note.open=expanded.has(note.dataset.open);
    if(focused===note.dataset.open)note.querySelector('summary').focus({preventScroll:true});
  }
  outside?.paintTiming?.(timingFocus);
  outside?.announce?.();
  if (held) {
    const again = app.querySelector(`[data-part="${CSS.escape(held)}"]`);
    if (again) again.focus();
  }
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

await read();
// The progress file is looked at every second, since a run can start and end between two readings, and more often
// while a run is going, so a bar is never far behind the words beside it.
let looks = 0;
async function watch() {
  await glance();
  looks += 1;
  if (looks % 5 === 0) await pullGlance(); // a chain is stored every few seconds: often enough to see it move
  setTimeout(watch, kept.progress && kept.progress.state === "running" ? 400 : 1000);
}
setTimeout(watch, 1000);
setInterval(read, Math.max(5, (kept.rules && kept.rules.refreshSeconds) || 30) * 1000);
// The clock on the page ticks by itself, one line of text a second, so the page is seen to be alive between readings.
setInterval(() => {
  const clock = document.getElementById("now");
  if (clock) clock.textContent = wallClock(new Date());
}, 1000);
