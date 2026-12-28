// Turns the facts in a status file into lights, by the rules in rules.json.
//
// Nothing here touches the page or the network, so it runs the same in a browser and under
// `node --test`. Three things it holds to:
//
//   1. A test on a fact that is missing never holds. No evidence can never read as healthy.
//   2. Every rule that holds is kept, and the worst one sets the light.
//   3. The clock is the reader's. How old the status is gets worked out here, from `now`.

// Mildest first. "none" outranks "watch": where there is no evidence, say so before anything else.
// "busy" outranks "watch" too: while a run is under way, that is the first thing to know.
export const LIGHTS = ["ok", "watch", "busy", "none", "stopped"];
export const WORDS = { ok: "Healthy", busy: "Running", watch: "Watch", none: "No report", stopped: "Stopped" };
const TESTS = ["is", "isNot", "above", "below", "atLeast", "atMost", "missing"];

export function lookup(facts, path) {
  let at = facts;
  for (const name of path.split(".")) {
    if (at === null || at === undefined) return undefined;
    at = at[name];
  }
  return at === null ? undefined : at;
}

export function holds(condition, facts) {
  if (condition === undefined) return true; // a rule with no "if" always holds
  if (condition.all) return condition.all.every((one) => holds(one, facts));
  if (condition.any) return condition.any.some((one) => holds(one, facts));
  const test = TESTS.find((name) => name in condition);
  if (!condition.fact || !test) throw new Error(`a condition has no fact or no test: ${JSON.stringify(condition)}`);
  const value = lookup(facts, condition.fact);
  if (test === "missing") return (value === undefined) === condition.missing;
  if (value === undefined) return false;
  if (test === "is") return value === condition.is;
  if (test === "isNot") return value !== condition.isNot;
  if (typeof value !== "number") return false;
  if (test === "above") return value > condition.above;
  if (test === "below") return value < condition.below;
  if (test === "atLeast") return value >= condition.atLeast;
  return value <= condition.atMost;
}

export function show(value) {
  if (value === undefined || value === null) return "?";
  if (typeof value !== "number") return String(value);
  if (Number.isInteger(value)) return value.toLocaleString("en-US");
  return String(Math.round(value * 1000) / 1000);
}

// "{stage.counts.contracts} contracts" with the facts filled in. A missing fact shows as "?".
export function fill(template, facts) {
  return template.replace(/\{([\w.]+)\}/g, (_, path) => show(lookup(facts, path)));
}

// What is said where no rule of a part holds. It claims nothing, and says who to tell.
export const NOTHING = "None of its rules fits what the status file says, so this page claims nothing of it. If it stays so, tell whoever looks after the engine.";

// Every rule tried, and the worst that holds. With none holding, nothing is claimed.
// `say` is the sentence for the front of the page: the rule's own `say` where it has one, a shorter way of saying its
// `because` with no UTC in it, and else its `because`.
export function judge(rules, facts, nothing = NOTHING) {
  const tried = rules.map((rule) => {
    const held = holds(rule.if, facts);
    const because = held ? fill(rule.because, facts) : null;
    return { light: rule.light, when: rule.when, word: rule.word, held, because, say: held && rule.say ? fill(rule.say, facts) : because, from: rule.from || null, if: rule.if };
  });
  let worst = null;
  for (const rule of tried) {
    if (rule.held && (worst === null || LIGHTS.indexOf(rule.light) > LIGHTS.indexOf(worst.light))) worst = rule;
  }
  if (worst === null) return { light: "none", word: WORDS.none, because: nothing, say: nothing, rules: tried };
  return { light: worst.light, word: worst.word || WORDS[worst.light], because: worst.because, say: worst.say, rules: tried };
}

// Weekdays after `from`, up to and with `to`. Holidays are not known here, as in the engine.
export function tradingDaysBetween(from, to) {
  const end = Date.parse(`${to}T00:00:00Z`);
  let at = Date.parse(`${from}T00:00:00Z`);
  let days = 0;
  while (at < end) {
    at += 86400000;
    const weekday = new Date(at).getUTCDay();
    if (weekday !== 0 && weekday !== 6) days += 1;
  }
  return days;
}

// The date on the market's own clock, New York's. A night's run has until midnight there.
export function marketDay(now) {
  // Built from the parts: how a locale lays a date out differs from one machine to the next.
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(now);
  const part = (type) => parts.find((one) => one.type === type).value;
  return `${part("year")}-${part("month")}-${part("day")}`;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// "2026-12-03T23:54:10Z" as "3 Dec, 23:54 UTC".
export function short(stamp) {
  if (!stamp) return undefined;
  const when = new Date(stamp);
  return `${when.getUTCDate()} ${MONTHS[when.getUTCMonth()]}, ${stamp.slice(11, 16)} UTC`;
}

export function ago(minutes) {
  if (Number.isNaN(minutes)) return undefined; // of a moment the file does not give: said as "?", as any fact that is not there
  if (minutes < 1) return "under a minute ago";
  if (minutes < 90) return `${minutes} min ago`;
  if (minutes < 48 * 60) return `${Math.round(minutes / 60)} hours ago`;
  return `${Math.round(minutes / 1440)} days ago`;
}

// What the probe found at the live site, with the reader's clock applied.
function siteFacts(site, now) {
  if (!site) return undefined;
  const minutes = Math.max(0, Math.floor((now.getTime() - Date.parse(site.probedAt)) / 60000));
  return { ...site, minutesSinceProbed: minutes, probedAgo: ago(minutes), probedTime: short(site.probedAt), changedAt: short(site.changed) };
}

// The sender's lines in the ledger (`engine/post.py`), and what each says of a run.
export const SENDER_KINDS = { "site-shown": "shown", "site-refused": "refused", "site-not-reached": "not-reached" };

// What the sender said of the last run that finished, with the reader's clock applied.
//
// A provider the site reads from its database cannot be compared from here: nobody is signed in on this page. The sender is
// signed in, and it writes one line in the ledger when it learns something of a run: the database shows it, the run was
// refused, or the database could not be reached with it. So "is the run the site shows the last run the engine made" is
// answered by setting the sender's newest line about that run beside the run. Undefined when the sender has written
// nothing and the site does not read the provider from its database: then there is nothing to say.
export function senderFacts(ledger, document, site, now) {
  const provider = document && document.provider ? document.provider.id : undefined;
  const lines = (ledger || []).filter((line) => line && line.run && line.at && SENDER_KINDS[line.kind]
    && (provider === undefined || line.provider === provider));
  if (!lines.length && !(site && site.reads === "database")) return undefined;
  const since = (stamp) => Math.max(0, Math.floor((now.getTime() - Date.parse(stamp)) / 60000));

  // The last run that finished: the status file's own when it finished, or the newest the ledger holds while another runs or after one stopped.
  const finished = new Map();
  for (const line of ledger || []) if (line && line.run && line.at && line.kind === "run-finished") finished.set(line.run, line.at);
  if (document && document.run.state === "finished" && document.run.finished) finished.set(document.run.id, document.run.finished);
  const lastRun = document && document.run.state === "finished" ? document.run.id : [...finished.keys()].pop();
  const facts = { ever: lines.length > 0 };
  if (lastRun !== undefined && finished.has(lastRun)) {
    const at = finished.get(lastRun);
    const about = lines.filter((line) => line.run === lastRun).pop();
    Object.assign(facts, { lastRun, finished: at, finishedAt: short(at), minutesSinceFinished: since(at), finishedAgo: ago(since(at)),
                           said: about ? SENDER_KINDS[about.kind] : "nothing" });
    if (about) Object.assign(facts, { saidAt: short(about.at), saidAgo: ago(since(about.at)), saidText: about.text || "It gave no reason." });
    // How long the sender has been silent while runs finished: from the first run that finished after its newest line.
    // Counted from there, and not from the last run, so a run every few minutes does not start the count again.
    if (!about) {
      const spoke = (ledger || []).lastIndexOf(lines[lines.length - 1]); // -1 when it never wrote a line
      const unsaid = (ledger || []).filter((line, index) => index > spoke && line && line.run && line.at && line.kind === "run-finished").map((line) => line.at);
      if (!unsaid.length || Date.parse(unsaid[unsaid.length - 1]) < Date.parse(at)) unsaid.push(at); // the status file's run, when the ledger does not hold it
      Object.assign(facts, { runsUnsaid: unsaid.length, minutesSilent: since(unsaid[0]), silentAgo: ago(since(unsaid[0])),
                             unsaidBrief: unsaid.length === 1 ? "the last run" : `the last ${unsaid.length} runs`,
                             unsaidSay: unsaid.length === 1 ? "It is the one run the sender has said nothing of."
                               : `The sender has said nothing of the last ${unsaid.length} runs, the first of which finished ${ago(since(unsaid[0]))}.` });
    }
  }

  // The run the sender last saw the database show, which is the last run or an older one.
  const shown = lines.filter((line) => line.kind === "site-shown").pop();
  if (shown) {
    const at = finished.get(shown.run);
    Object.assign(facts, { shownRun: shown.run, shownFinished: at, shownFinishedAt: short(at), sawAt: short(shown.at), sawAgo: ago(since(shown.at)) });
  }
  // `showsSay` is always there, so a rule's words never have a gap in them. `showsBrief` says the same for the front of
  // the page, with no UTC in it. Both are what the sender last reported, and say so where that is not the last run.
  let shows;
  let card;
  if (!shown) {
    facts.showsSay = "The sender has never said which run the site's database shows.";
    facts.showsBrief = "The sender has never reported a run as shown on the site.";
    shows = "Not known";
    card = "Not known which run it shows";
  } else if (shown.run === facts.lastRun) {
    facts.showsSay = "The site's database shows it.";
    facts.showsBrief = "The site shows it.";
    shows = "The last run";
    card = "Database shows the last run";
  } else {
    facts.showsSay = facts.shownFinished
      ? `The site's database still shows the run that finished ${facts.shownFinishedAt}, ${ago(since(facts.shownFinished))}.`
      : `The site's database still shows an older run, which the sender saw there ${facts.sawAt}.`;
    facts.showsBrief = facts.shownFinished
      ? `As far as the sender has reported, the site still shows the run that finished ${ago(since(facts.shownFinished))}.`
      : "As far as the sender has reported, the site still shows an older run.";
    shows = "An older run";
    card = "Database shows an older run";
  }
  // Only where the site reads the provider from its database: elsewhere the card says when the site's files changed.
  // `cardShows` is the value of the card's row "Database shows". `cardSay` is the card's older line, which says a run that was
  // refused and a database that was not reached in its place: on the rows those two are the light's word, or a row of their own.
  if (site && site.reads === "database") {
    facts.cardShows = shows;
    facts.cardSay = { refused: "Last run refused", "not-reached": "Database not reached" }[facts.said] || card;
  }
  return facts;
}

// Tonight's fit to the market in a few words, for a run priced on it. Nothing for a run on the forecast, which has no fit.
function fitSays(fit) {
  if (!fit) return undefined;
  if (fit.failed) return "not published";
  // A fit published with a setting held at the end of its range says so in the cell: the owner's decision of 6 December 2026
  // (card 001, question 7). Which setting, and at what value, is the model's own and is not said here.
  return `${show(fit.calledOut)} called out, ${show(fit.calledOutAwayFromAnEnd)} away from an end${fit.held === true ? ", a setting held" : ""}`;
}

// A symbol's fit as the rules read it. The run says a setting was held with `held: true`, and only that says it.
// The fit's other entries stay as the run wrote them: the rules name none of the model's own settings, so none is drawn.
function fitOf(fit) {
  if (!fit || typeof fit !== "object") return fit;
  const { held, ...rest } = fit;
  return held === true ? { ...rest, held: true } : rest;
}

// The model's range check: 1 for in range and 0 for out, as the run wrote it. Anything else is no report, and no number is read as one.
const rangeOf = (range) => (range === 1 || range === 0 ? range : undefined);

// "in 12 min", "now", or "7 min ago": a moment against the reader's clock.
export function fromNow(minutes) {
  if (minutes > 0) return ago(minutes);
  if (minutes === 0) return "now";
  return -minutes < 90 ? `in ${-minutes} min` : `in ${Math.round(-minutes / 60)} hours`;
}

// A session of runs through the day (session.json) with the reader's clock applied. Undefined when there is no such file.
// The file holds facts and no clock: whether the next run is late, and how old the figures on show are, is worked out here.
export function sessionFacts(session, now) {
  if (!session) return undefined;
  const since = (stamp) => (stamp ? Math.floor((now.getTime() - Date.parse(stamp)) / 60000) : undefined);
  const untilNext = since(session.next);
  const shown = session.shown || undefined;
  const age = shown ? Math.max(0, since(shown.asOf)) : undefined;
  const kinds = {};
  for (const one of session.skipped || []) kinds[one.kind] = (kinds[one.kind] || 0) + 1;
  const runs = session.runs || {};
  return {
    ...session,
    day: session.first ? marketDay(new Date(session.first)) : undefined,
    everyMinutes: typeof session.every === "number" ? Math.round(session.every / 6) / 10 : undefined,
    minutesSinceUpdated: Math.max(0, since(session.updated)),
    updatedAgo: ago(Math.max(0, since(session.updated))),
    endedAt: short(session.ended),
    nextAt: short(session.next),
    nextSays: untilNext === undefined ? undefined : fromNow(untilNext),
    minutesPastNext: untilNext === undefined ? undefined : Math.max(0, untilNext),
    latestDueAt: short(session.latest && session.latest.due),
    figuresAt: short(shown && shown.asOf),
    figuresAgeMinutes: age,
    // Always there, so a rule's words never have a gap in them where no run has finished yet.
    figuresSay: shown ? `of ${show(short(shown.asOf))}, ${show(ago(age))}` : "none yet: no run of this session has finished",
    // The same for the front of the page, as a sentence with no UTC in it, and the session's reason with no gap where it gave none.
    // A reason is the engine's own words, which may end with no full stop: a rule puts it last.
    figuresBrief: shown ? `The figures on show are from ${show(ago(age))}.` : "No run of this session has finished, so it has no figures on show.",
    whySay: session.why ? `It said: ${session.why}` : "It gave no reason.",
    shutSay: session.why || "The exchanges were shut on the session's day, so no run was made.",
    runsLeft: [runs.due, runs.finished, runs.failed, runs.skipped].every((count) => typeof count === "number")
      ? runs.due - runs.finished - runs.failed - runs.skipped - (session.state === "running" ? 1 : 0) : undefined,
    notStarted: { stillGoing: kinds["still-going"] || 0, sleptPast: kinds["slept-past"] || 0, startedAfter: kinds["started-after"] || 0,
                  shut: kinds.shut || 0 },
  };
}

// The status file with the reader's clock applied. `document` is null when there is no status file.
// `site` is what the probe last found at the live site, or null when it has not looked.
// `session` is session.json, or null when the status folder holds none.
// `ledger` is the ledger's lines, oldest first: the sender's lines are read out of it.
export function factsFor(document, now, site = null, session = null, ledger = []) {
  if (!document) return { stages: {}, symbols: [], site: siteFacts(site, now), session: sessionFacts(session, now), sender: senderFacts(ledger, null, site, now) };
  const today = marketDay(now);
  const minutes = Math.max(0, Math.floor((now.getTime() - Date.parse(document.updated)) / 60000));
  const run = { ...document.run, minutesSinceTouched: minutes, touchedAgo: ago(minutes), symbolCount: document.symbols.length,
                startedAt: short(document.run.started), finishedAt: short(document.run.finished), touchedAt: short(document.updated),
                errorSay: document.run.error ? `It said: ${document.run.error}` : "It gave no reason." }; // always there, so a rule's words never have a gap in them
  const stages = {};
  for (const stage of document.stages) {
    stages[stage.key] = {
      ...stage,
      finishedAt: short(stage.finished),
      errorSay: stage.error ? `It said: ${stage.error}` : "It gave no reason.",
      daysBehind: stage.newest ? tradingDaysBetween(stage.newest, today) : undefined,
      symbolsLeft: run.state === "finished" ? run.symbolCount - stage.symbols.length : undefined,
    };
  }
  const asOf = (document.run.asOf || "").slice(0, 10);
  const symbols = document.symbols.map((entry) => ({
    ...entry,
    done: "contracts" in entry,
    fitAgeDays: entry.lastFit && asOf ? tradingDaysBetween(entry.lastFit, asOf) : undefined,
    range: rangeOf(entry.range),
    fit: fitOf(entry.fit),
    fitSays: fitSays(fitOf(entry.fit)),
  }));
  const ages = symbols.map((entry) => entry.fitAgeDays).filter((age) => age !== undefined);
  return { run, stages, symbols, warnings: document.warnings, fits: { oldestDays: ages.length ? Math.max(...ages) : undefined },
           site: siteFacts(site, now), session: sessionFacts(session, now), sender: senderFacts(ledger, document, site, now) };
}

// The moment the figures in the provider folder are for, and how old that is on the reader's clock. A session says which run's
// files are there now. With no session it is the latest run's own moment, once that run has finished.
export function figuresOnShow(document, session, now) {
  const asOf = session && session.shown ? session.shown.asOf
    : !session && document && document.run.state === "finished" ? document.run.asOf : null;
  if (!asOf) return null;
  const minutes = Math.max(0, Math.floor((now.getTime() - Date.parse(asOf)) / 60000));
  return { asOf, at: short(asOf), minutes, ago: ago(minutes), from: session ? "session" : "run" };
}

function count(parts, light) {
  return parts.filter((part) => part.light === light).length;
}

// True when every fact the words name is there, so they can be shown with no gap in them.
export function fillable(template, facts) {
  return [...template.matchAll(/\{([\w.]+)\}/g)].every((found) => lookup(facts, found[1]) !== undefined);
}

// Every fact a condition asks about.
function asks(condition) {
  if (!condition) return [];
  return condition.fact ? [condition.fact] : [...(condition.all || []), ...(condition.any || [])].flatMap(asks);
}

// The rows of a part's card: a label that never changes, and beside it a value filled from the facts, or a moment as its stamp.
// A row given as a list is the first of its ways that can be filled, or the first whose `needs` holds. A value that is not there is null, and
// the row stays, so a gap is seen as a gap. So is one whose `needs` does not hold. `marked` is the value behind an amber or a red light: the row that says, in
// `about`, one of the facts asked by the rule that set the light. `done` is there where that value says what was done, not what went wrong.
export function rowsFor(part, verdict, facts) {
  const reported = !part.reports || (facts.stage !== undefined && facts.stage.state !== "waiting");
  const filled = (way) => reported && holds(way.needs, facts) && (way.moment ? Boolean(lookup(facts, way.moment)) : fillable(way.value, facts));
  const set = verdict.rules.find((rule) => rule.held && rule.light === verdict.light);
  const behind = set && (verdict.light === "watch" || verdict.light === "stopped") ? asks(set.if) : [];
  return (part.rows || []).filter((row) => Array.isArray(row) || holds(row.if, facts)).map((row) => {
    const ways = Array.isArray(row) ? row : [row];
    const way = ways.find(filled) || ways.find((one) => holds(one.needs, facts)) || ways[0];
    const there = filled(way);
    return { label: way.label, value: there && way.value ? fill(way.value, facts) : null, moment: there && way.moment ? lookup(facts, way.moment) : null,
             marked: (way.about || []).some((fact) => behind.includes(fact)), ...(way.done ? { done: true } : {}) };
  });
}

// Everything the page draws, worked out from the rules, the status files, the probe and the clock.
export function view(rules, document, ledger, now, site = null, session = null) {
  const facts = factsFor(document, now, site, session, ledger);
  const line = rules.line.map((part) => {
    const mine = { ...facts, stage: facts.stages[part.key] };
    const verdict = judge([...(part.reports ? rules.everyStage : []), ...part.rules], mine);
    // The older lines, for an older panel.mjs or an older rules.json, which a browser may hold for some minutes beside this file. They
    // are given only when every one of them is there. A line given as a list is the first of its ways that can be filled.
    const lines = (part.lines || []).map((text) => (Array.isArray(text) ? text.find((way) => fillable(way, mine)) || text[0] : text));
    const whole = (!part.reports || (mine.stage !== undefined && mine.stage.state !== "waiting")) && lines.every((text) => fillable(text, mine));
    return {
      key: part.key, short: part.short, label: part.label, what: part.what, reports: Boolean(part.reports),
      ...verdict,
      rows: rowsFor(part, verdict, mine),
      lines: whole ? lines.map((text) => fill(text, mine)) : [],
      stage: mine.stage || null,
      fed: part.fedWhen === undefined || holds(part.fedWhen, mine),
    };
  });
  // Data moves between two parts only when both have something to show for it, and the second
  // one's own test of being fed, where it has one, holds.
  const moving = (part) => part.light === "ok" || part.light === "watch" || part.light === "busy";
  const links = line.slice(0, -1).map((part, index) => moving(part) && moving(line[index + 1]) && line[index + 1].fed);

  // The runs through the day: one light, by its own rules, from session.json and the clock.
  const through = rules.session || { label: "Runs through the day", what: "", lines: [], rules: [] };
  const throughVerdict = judge(through.rules, facts);
  const throughLines = (through.lines || []).filter((text) => fillable(text, facts)).map((text) => fill(text, facts));

  const firstStopped = line.find((part) => part.light === "stopped");
  // The headline's words for the parts showing one light: the first of them by name, with what it says, and the names of the rest.
  const saidBy = (light) => {
    const [first, ...rest] = line.filter((part) => part.light === light);
    if (!first) return undefined;
    return `${first.label}: ${first.say}${rest.length ? ` Also ${rest.map((part) => part.label).join(", ")}: see The line.` : ""}`;
  };
  const whole = {
    ...facts,
    through: { light: throughVerdict.light, because: throughVerdict.because, say: throughVerdict.say },
    line: { ok: count(line, "ok"), busy: count(line, "busy"), watch: count(line, "watch"), none: count(line, "none"),
            stopped: count(line, "stopped"), firstStopped: firstStopped ? { label: firstStopped.label, because: firstStopped.because } : undefined,
            stoppedSay: saidBy("stopped"), noneSay: saidBy("none"), watchSay: saidBy("watch") },
  };
  const verdict = judge(rules.verdict, whole);
  const headline = rules.verdict.find((rule, index) => verdict.rules[index].held && rule.light === verdict.light);

  const health = {
    columns: rules.health.map((column) => ({ key: column.key, label: column.label, note: column.note || "", from: column.from || null })),
    rows: facts.symbols.map((symbol) => ({
      symbol: symbol.symbol,
      cells: rules.health.map((column) => {
        const mine = { ...facts, symbol };
        const value = lookup(mine, column.fact);
        const judged = column.rules && column.rules.length ? judge(column.rules, mine, "No report") : null;
        // A figure only some runs carry says so in the column's own words, with no light, once the symbol is done.
        if (value === undefined && column.missing && symbol.done) return { text: column.missing, light: null, because: null };
        return { text: value === undefined ? "no report" : format(value, column.format), light: value === undefined ? "none" : judged && judged.light,
                 because: judged ? judged.because : null };
      }),
    })),
  };

  const checks = rules.checks.map((check) => ({ label: check.label, ...judge(check.rules, whole, "No report") }));
  const activity = [...ledger].reverse().slice(0, rules.activityLines || 30);
  return { verdict: { ...verdict, title: headline ? headline.title : WORDS[verdict.light] }, run: facts.run || null, site: facts.site || null,
           sender: facts.sender || null, line, links, health, checks, activity,
           session: { label: through.label, what: through.what, ...throughVerdict, lines: throughLines, facts: facts.session || null },
           figures: figuresOnShow(document, session, now) };
}

export function format(value, how) {
  if (how === "percent") return `${(value * 100).toFixed(1)}%`;
  if (how === "number3") return value.toFixed(3);
  if (how === "check") return value === 1 ? "In range" : "Out of range"; // a check, and never a number: `rangeOf`
  return show(value);
}

// A test against a number that somebody chose: "above 10", "is 2". A test against nothing ("is 0", "above 0") chose none.
export function setsLimit(condition) {
  return ["is", "isNot", "above", "below", "atLeast", "atMost"].some((test) => typeof condition[test] === "number" && condition[test] !== 0);
}

// What is wrong with a rules file, as plain sentences. Empty when nothing is.
export function checkRules(rules) {
  const wrong = [];
  const lists = [
    ["everyStage", rules.everyStage],
    ["verdict", rules.verdict],
    ...(rules.session ? [["session", rules.session.rules]] : []),
    ...(rules.engines ? [["what is running", rules.engines.rules]] : []), // the row at the top: engines.mjs
    ...(rules.line || []).map((part) => [`line ${part.key}`, part.rules]),
    ...(rules.health || []).map((column) => [`health ${column.key}`, column.rules || []]),
    ...(rules.checks || []).map((check) => [`check "${check.label}"`, check.rules]),
  ];
  const conditions = (condition) => (condition.all || condition.any ? (condition.all || condition.any).flatMap(conditions) : [condition]);
  // A health column's `from` speaks for the rules under it.
  const spokenFor = new Set((rules.health || []).filter((column) => column.from).map((column) => `health ${column.key}`));
  for (const [name, list] of lists) {
    if (!Array.isArray(list)) {
      wrong.push(`${name} has no list of rules`);
      continue;
    }
    list.forEach((rule, index) => {
      const where = `${name}, rule ${index + 1}`;
      if (!LIGHTS.includes(rule.light)) wrong.push(`${where}: the light is ${JSON.stringify(rule.light)}`);
      if (!rule.when) wrong.push(`${where}: it does not say when it holds`);
      if (!rule.because) wrong.push(`${where}: it does not say what to show`);
      for (const condition of rule.if ? conditions(rule.if) : []) {
        if (!condition.fact || !TESTS.some((test) => test in condition)) wrong.push(`${where}: a condition has no fact or no test`);
      }
      if (rule.if && conditions(rule.if).some(setsLimit) && !rule.from && !spokenFor.has(name)) wrong.push(`${where}: it sets a limit and does not say where the limit came from`);
    });
  }
  for (const rule of rules.verdict || []) if (!rule.title) wrong.push(`verdict: a rule has no title`);
  return wrong;
}
