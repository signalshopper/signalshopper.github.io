// What a run is doing while it goes: the workers and each symbol's steps, read from progress.json
// (engine/status.py). Nothing here reads a clock or a page, so node can test it.

export const STEP_WORDS = { record: "Record", today: "Today", history: "History", write: "Files" };
// What each step is, for the reader who asks.
export const STEP_MEANS = {
  record: "The record of past trades: each past weekly expiry priced again.",
  today: "Today's expiries, priced one by one.",
  history: "The past days priced again, for each contract's history.",
  write: "The symbol's files.",
};

function share(done, of) {
  if (!(of > 0)) return 0;
  return Math.min(Math.max(done / of, 0), 1);
}

// The work of the run the progress file is of, or null when there is no such file or it is not one.
// `current` is the id of the run the status file is of: a progress file of another run is said to be `stale`.
export function workOf(progress, current) {
  if (!progress || !Array.isArray(progress.symbols) || !Array.isArray(progress.steps)) return null;
  const steps = progress.steps.filter((key) => typeof key === "string");
  const symbols = progress.symbols.filter((entry) => entry && typeof entry.symbol === "string").map((entry) => {
    const done = entry.done || {};
    const over = entry.state === "done";
    const segments = steps.map((key) => {
      const [had, of] = Array.isArray(done[key]) ? done[key] : [0, 0];
      return { key, word: STEP_WORDS[key] || key, done: had, of, share: over ? 1 : share(had, of) };
    });
    const at = segments.find((segment) => segment.key === entry.step) || null;
    return {
      symbol: entry.symbol, state: entry.state || "waiting", worker: entry.worker || null, step: entry.step || null,
      started: entry.started || null, finished: entry.finished || null, segments,
      share: segments.length ? segments.reduce((sum, segment) => sum + segment.share, 0) / segments.length : over ? 1 : 0,
      // "Today 3 of 11": the step it is on and how far through. Nothing while it waits or once it is done.
      saying: entry.state === "running" && at ? `${at.word}${at.of > 0 ? ` ${Math.min(at.done + 1, at.of)} of ${at.of}` : ""}` : "",
    };
  });
  const workers = Math.max(Number(progress.workers) || 1, 1);
  const lanes = [];
  for (let worker = 1; worker <= workers; worker += 1) {
    const on = symbols.filter((one) => one.state === "running" && one.worker === worker).pop() || null;
    lanes.push({ worker, on, done: symbols.filter((one) => one.state === "done" && one.worker === worker).map((one) => one.symbol) });
  }
  return {
    run: progress.run || null, state: progress.state || "running", stale: Boolean(current) && progress.run !== current,
    workers, steps, symbols, lanes,
    done: symbols.filter((one) => one.state === "done").length, of: symbols.length,
    waiting: symbols.filter((one) => one.state === "waiting").map((one) => one.symbol),
  };
}

// What decides which boxes are on the page. While it stays the same, only widths and words move.
export function shapeOf(work) {
  if (!work) return "none";
  return [work.run, work.state, work.workers, work.symbols.map((one) => `${one.symbol}:${one.state}:${one.worker}`).join(",")].join("|");
}

// The count the dial would set, one step up or down, kept between one worker and the machine's cores.
export function dialled(now, step, cores) {
  return Math.min(Math.max((Number(now) || 1) + step, 1), Math.max(Number(cores) || 1, 1));
}

const DAY = 86400000;
const dayOf = (text) => Date.parse(`${text}T00:00:00Z`);

// The stretch between two days in a few words: "9 days", "6 weeks", "5 months", "1 year", "3 years 2 months".
// Months are to the nearest one; the page gives the first day beside it.
export function stretch(from, to) {
  const [first, last] = [new Date(dayOf(from)), new Date(dayOf(to))];
  if (Number.isNaN(first.getTime()) || Number.isNaN(last.getTime()) || last < first) return null;
  const days = Math.round((last - first) / DAY) + 1; // both days count
  // To the nearest month: 260 trading days from 4 December to 2 December are a year to a reader, not eleven months.
  const short = last.getUTCDate() < first.getUTCDate();
  const whole = (last.getUTCFullYear() - first.getUTCFullYear()) * 12 + last.getUTCMonth() - first.getUTCMonth() - (short ? 1 : 0);
  const months = whole + (last.getUTCDate() - first.getUTCDate() + (short ? 30 : 0) >= 16 ? 1 : 0);
  if (months >= 12) {
    const [years, over] = [Math.floor(months / 12), months % 12];
    return `${years} year${years === 1 ? "" : "s"}${over ? ` ${over} month${over === 1 ? "" : "s"}` : ""}`;
  }
  if (months >= 2) return `${months} months`;
  if (days >= 14) return `${Math.round(days / 7)} weeks`;
  return days === 1 ? "1 day" : `${days} days`;
}

// A day for the reader: "3 Dec 2025".
export function dayWords(text) {
  return new Date(dayOf(text)).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

// What a run read for each of its symbols, and from when, on one line of time for them all: the status's `data` facts.
// Null when no symbol of the run says. A row's `left` and `width` are shares of the line, from the earliest day any
// symbol reaches back to, to the latest any holds. `shorter` names what the symbol holds less of than its daily bars.
export function heldOf(symbols) {
  const said = (symbols || []).filter((one) => one.data && one.data.daily && one.data.daily.from && one.data.daily.to);
  if (!said.length) return null;
  const first = Math.min(...said.map((one) => dayOf(one.data.daily.from)));
  const last = Math.max(...said.map((one) => dayOf(one.data.daily.to)));
  const whole = Math.max(last - first, DAY);
  const rows = said.map((one) => {
    const { daily, bars, chains } = one.data;
    const part = (kind, word) => (kind && kind.from && dayOf(kind.from) - dayOf(daily.from) > 7 * DAY
      ? [{ word, words: stretch(kind.from, kind.to), from: kind.from }] : []);
    return {
      symbol: one.symbol, from: daily.from, to: daily.to, words: stretch(daily.from, daily.to),
      left: (dayOf(daily.from) - first) / whole, width: Math.max((dayOf(daily.to) - dayOf(daily.from)) / whole, 0.01),
      days: daily.count, bars: bars ? bars.count : null, chains: chains ? chains.count : null,
      shorter: [...part(bars, "5-minute bars"), ...part(chains, "chains")],
    };
  });
  const lengths = [...new Set(rows.map((row) => row.words))];
  const byLength = [...rows].sort((a, b) => (dayOf(a.to) - dayOf(a.from)) - (dayOf(b.to) - dayOf(b.from)));
  return { rows, from: new Date(first).toISOString().slice(0, 10), to: new Date(last).toISOString().slice(0, 10),
           same: lengths.length === 1, shortest: byLength[0].words, longest: byLength[byLength.length - 1].words };
}

// A pull of data that is going, for the reader: `pull.json`, with a share and a few words a symbol, and a guess at
// how long is left. The guess is the pace so far: the symbols that are done, or else the one being pulled, whose
// prices took what they took and whose chains come at the rate they have come. Null when there is no such file.
export function pullOf(pull, now) {
  if (!pull || !Array.isArray(pull.symbols) || !pull.symbols.length) return null;
  const at = (text) => (text ? Date.parse(text) : null);
  const heard = at(pull.updated) || new Date(now).getTime();
  const done = pull.symbols.filter((one) => one.state === "done");
  const spans = done.filter((one) => one.began && one.ended).map((one) => at(one.ended) - at(one.began)).filter((ms) => ms > 0);
  const current = pull.symbols.find((one) => one.state === "prices" || one.state === "chains") || null;
  let whole = null; // how long the current symbol takes in all, as far as can be told
  if (current && current.chains >= 2 && current.days > 0 && current.firstChain && current.newestChain && current.began) {
    const each = (at(current.newestChain) - at(current.firstChain)) / (current.chains - 1);
    whole = at(current.firstChain) - at(current.began) + current.days * each;
  }
  const usual = spans.length ? spans.reduce((sum, ms) => sum + ms, 0) / spans.length : whole;
  const waiting = pull.symbols.filter((one) => one.state === "waiting").length;
  let left = null;
  if (pull.state === "running" && usual !== null && usual !== undefined) {
    const spent = current && current.began ? heard - at(current.began) : 0;
    left = (current ? Math.max((whole !== null ? whole : usual) - spent, 0) : 0) + waiting * usual;
  }
  const rows = pull.symbols.map((one) => {
    const aside = one.setAside ? `, ${one.setAside} set aside` : "";
    const [share, words] = one.state === "done" ? [1, `${one.chains} days${aside}`]
      : one.state === "chains" ? [one.days ? Math.min(one.chains / one.days, 1) : 0, `${one.chains} of ${one.days} days`]
      : one.state === "prices" ? [0, "Reading its prices"]
      : one.state === "missed" ? [0, "Not pulled"] : [0, "Waiting"];
    return { symbol: one.symbol, state: one.state, share, words };
  });
  return {
    state: pull.state, rows, done: done.length, of: pull.symbols.length, current: current ? current.symbol : null,
    left, endsAt: left === null ? null : new Date(heard + left).toISOString(), updated: pull.updated || null,
    ended: pull.state === "running" ? null : pull.symbols.map((one) => one.ended).filter(Boolean).sort().pop() || pull.updated || null,
    silent: pull.state === "running" && new Date(now).getTime() - heard > 90000, // the watcher has stopped saying
    shape: `${pull.state}|${pull.symbols.map((one) => `${one.symbol}:${one.state}`).join(",")}`,
  };
}
