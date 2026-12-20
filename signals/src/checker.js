// The feed checker: the same validation the live page runs, pointed at an address the reader gives.
// Used by the Provider API reference and by the "Host your signals" page.
//
// It reads the address given. When that is a provider description it reads every file the description points
// to: both sides of the ranked list, and each feed it serves one symbol at a time, for the first twelve symbols.
// It says one line a file, then sums up over the lines: how many files passed, where they were read from, and
// what to do next. `checkFeed` and `summaryOf` have no page in them, so a test can run them in Node.

import { validateRanked, validateGrid, validateProfile, validateZones, validateTrades, validateHealth, validateMoves, validateNotes, validateContracts, validateManifest, validateProviders, resolveTemplate, fillTemplate, SYMBOL_KEYS, SYMBOL_FEEDS } from './feed.js';
import { kindName } from './kinds.js';

// What a file of each format is called in its line, and the rules it is held to. A view's file has the view's one
// name (src/kinds.js). The ranked list's file is called a ranked list, as the page for providers heads its card and
// as the Provider API page calls the feed: "Top 10" is the name of the view that shows ten of its rows.
const KINDS = {
  'signalshopper.provider/1': ['Provider description', validateManifest],
  'signalshopper.ranked/1': ['Ranked list', validateRanked],
  'signalshopper.grid/1': [kindName('grid'), validateGrid],
  'signalshopper.profile/1': [kindName('profile'), validateProfile],
  'signalshopper.zones/1': [kindName('zones'), validateZones],
  'signalshopper.trades/1': [kindName('trades'), validateTrades],
  'signalshopper.health/1': [kindName('health'), validateHealth],
  'signalshopper.moves/1': [kindName('moves'), validateMoves],
  'signalshopper.notes/1': [kindName('notes'), validateNotes],
  'signalshopper.contracts/1': [kindName('contracts'), validateContracts],
  'signalshopper.providers/1': ['Provider list', validateProviders],
};

/** How many of a provider's symbols are followed. A provider with more is told so in the summary. */
export const SYMBOLS_CHECKED = 12;

/** The folder an address is in: everything up to and with its last slash, with no query and no fragment. */
export function folderOf(address) {
  const url = new URL(address);
  return url.origin + url.pathname.slice(0, url.pathname.lastIndexOf('/') + 1);
}

/**
 * An address as a line shows it. A file in the folder of the address first given is named by what follows that
 * folder ("grid-QQQ.json", "ranked?side=buy"), since the summary says the folder once. Any other is shown whole.
 */
export function shortAddress(address, folder) {
  const rest = folder && address.startsWith(folder) ? address.slice(folder.length) : '';
  return rest || address;
}

/**
 * Check the address given, and every file it points to when it is a provider description.
 *
 *   read    how a file is fetched: (address) => a Response. The page gives the browser's fetch.
 *   onFile  called with each file's result as soon as it is known, so a page can show it at once.
 *
 * Returns { folder, files, symbols }. Each file is { address, name, kind, ok, why, errors }:
 *   name    the address as its line shows it
 *   kind    what the file is, as its line says it; empty when the file could not be read as any kind
 *   why     one sentence, when the file could not be read at all or is not the kind asked for
 *   errors  what the format's rules found, when it was read
 * `symbols` is { checked, of } when the address was a provider description that serves a feed a symbol.
 */
export async function checkFeed(address, { read, onFile = () => {} }) {
  const folder = folderOf(address);
  const files = [];

  // Fetch one address and check it. `also` is a further rule for this one file, given its answer: it returns the
  // sentence for what is wrong, or nothing. Returns the parsed answer when the file passed.
  async function check(url, expected = '', also = () => '') {
    const file = { address: url, name: shortAddress(url, folder), kind: '', ok: false, why: '', errors: [] };
    const done = (data = null) => { files.push(file); onFile(file); return file.ok ? data : null; };
    let response;
    try {
      response = await read(url);
    } catch {
      file.why = 'could not be read. Either the address is wrong, or the answer has no Access-Control-Allow-Origin header.';
      return done();
    }
    if (!response.ok) {
      file.why = `answered ${response.status}.`;
      return done();
    }
    let data;
    try {
      data = await response.json();
    } catch {
      file.why = 'the answer is not valid JSON.';
      return done();
    }
    const kind = KINDS[data?.format];
    if (!kind) {
      file.why = `"format" is ${JSON.stringify(data?.format)}, which is not one of the SignalShopper formats.`;
      return done();
    }
    file.kind = kind[0];
    if (expected && data.format !== expected) {
      // Both kinds by the name a line shows them under, with no "a" before either: the names are singular and
      // plural, and one of them starts with a vowel.
      file.why = `should be ${KINDS[expected][0]}, but "format" says ${kind[0]}.`;
      return done();
    }
    file.errors = kind[1](data);
    const more = file.errors.length ? '' : also(data);
    if (more) file.errors = [more];
    file.ok = file.errors.length === 0;
    return done(data);
  }

  // A provider description whose feed address is not one a browser can ask fails its own line: followed, it would
  // stop the check with no word.
  const feedAddresses = (data) => {
    if (data.format !== 'signalshopper.provider/1') return '';
    for (const key of ['ranked', ...SYMBOL_KEYS]) {
      if (data[key] === undefined) continue;
      try {
        resolveTemplate(data[key], address);
      } catch {
        return `"${key}" must be an address that starts with http or https.`;
      }
    }
    return '';
  };

  let symbols = null;
  const first = await check(address, '', feedAddresses);
  // A provider description is followed to both sides of its ranked list and to each feed it serves one symbol at a time.
  if (first?.format === 'signalshopper.provider/1') {
    if (first.ranked) {
      const template = resolveTemplate(first.ranked, address);
      for (const side of ['buy', 'sell']) {
        await check(fillTemplate(template, { side }), 'signalshopper.ranked/1',
          (feed) => (feed.side !== side ? `The answer for side=${side} says "side": "${feed.side}".` : ''));
      }
    }
    const bySymbol = SYMBOL_KEYS.filter((key) => first[key]);
    if (bySymbol.length) symbols = { checked: Math.min(first.symbols.length, SYMBOLS_CHECKED), of: first.symbols.length };
    for (const key of bySymbol) {
      const template = resolveTemplate(first[key], address);
      for (const symbol of first.symbols.slice(0, SYMBOLS_CHECKED)) {
        await check(fillTemplate(template, { symbol }), SYMBOL_FEEDS[key].format,
          (feed) => (feed.symbol !== symbol ? `The answer for symbol=${symbol} says "symbol": "${feed.symbol}".` : ''));
      }
    }
  }
  return { folder, files, symbols, provider: first?.format === 'signalshopper.provider/1' };
}

/**
 * What the checker says over its lines, once every file is in.
 * Returns { ok, lead, rest, next }: `lead` is the result in a few words, `rest` the sentences after it, and `next`
 * is true when the page should offer the next step, which is after a whole provider passed.
 */
export function summaryOf({ folder, files, symbols, provider }) {
  const failed = files.filter((file) => !file.ok).length;
  const ok = failed === 0;
  const one = files.length === 1;
  const rest = [];
  let lead;
  if (ok) lead = one ? 'This file passed.' : `All ${files.length} files passed.`;
  else if (one) lead = 'This file failed.';
  else lead = `${failed} of ${files.length} files failed.`;
  if (!ok) rest.push(one ? 'Fix what is listed under it, then check again.' : 'Fix what is listed under each, then check again.');
  if (symbols && symbols.of > symbols.checked) rest.push(`Checked the first ${symbols.checked} of ${symbols.of} symbols.`);
  // The folder is said last and with no full stop after it, so the address can be read, and copied, as it is.
  if (!one) rest.push(`Read from ${folder}`);
  return { ok, lead, rest, next: Boolean(ok && provider) };
}

// form: the <form>; input: its address box; button: its submit button; out: a <ul> for the results;
// samples: links whose address should be checked when they are clicked;
// next: an element of the page's own that says what to do after a provider's files all pass. It is the page's,
// since where to go next depends on the site the checker stands in. The checker puts it under the summary, shows
// it after a whole provider passed and hides it otherwise. A page that gives none is told nothing of a next step.
export function mountChecker({ form, input, button: go, out, samples = [], next = null }) {
  // The summary stands over the lines. A screen reader is told it when it changes.
  const sum = Object.assign(document.createElement('p'), { className: 'check-sum', hidden: true });
  sum.setAttribute('role', 'status');
  out.before(sum);
  // The next step is said straight under the summary, over the lines, wherever the page wrote it.
  if (next) {
    next.hidden = true;
    sum.after(next);
  }

  function say({ ok = null, lead = '', rest = [] } = {}) {
    sum.className = ok === null ? 'check-sum' : `check-sum ${ok ? 'ok' : 'bad'}`;
    sum.replaceChildren();
    if (lead) sum.append(Object.assign(document.createElement('b'), { textContent: lead }));
    for (const sentence of rest) {
      if (sum.childNodes.length) sum.append(' ');
      sum.append(sentence);
    }
    sum.hidden = !lead && !rest.length;
  }

  // One line a file: its name, then what it is or why it could not be read, then what the rules found.
  function line(file) {
    const item = document.createElement('li');
    item.className = file.ok ? 'ok' : 'bad';
    item.title = file.address;
    item.append(Object.assign(document.createElement('b'), { className: 'check-file', textContent: file.name }));
    if (file.why) item.append(': ', Object.assign(document.createElement('span'), { className: 'check-why', textContent: file.why }));
    else item.append(' ', Object.assign(document.createElement('span'), { className: 'check-kind', textContent: file.kind }));
    if (file.errors.length) {
      const list = document.createElement('ul');
      file.errors.slice(0, 8).forEach((error) => list.append(Object.assign(document.createElement('li'), { textContent: error })));
      if (file.errors.length > 8) list.append(Object.assign(document.createElement('li'), { textContent: `and ${file.errors.length - 8} more.` }));
      item.append(list);
    }
    out.append(item);
  }

  // Each check has a number. A check that a newer one replaced writes nothing more: not a line, not the summary,
  // and it does not give the button back while the newer one still reads.
  let latest = 0;

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    latest += 1;
    const mine = latest;
    out.replaceChildren();
    say();
    if (next) next.hidden = true;
    let address;
    try {
      address = new URL(input.value.trim(), location.href);
      if (address.protocol !== 'http:' && address.protocol !== 'https:') throw new Error();
    } catch {
      out.append(Object.assign(document.createElement('li'), { className: 'bad', textContent: 'Enter an address that starts with http or https.' }));
      go.disabled = false;
      return;
    }
    go.disabled = true;
    say({ rest: ['Checking…'] });
    let summary;
    try {
      // Each file is asked for afresh and with no cookies: the check sends the provider nothing of the reader's.
      const read = (url) => fetch(url, { cache: 'no-store', credentials: 'omit' });
      summary = summaryOf(await checkFeed(address.href, { read, onFile: (file) => { if (mine === latest) line(file); } }));
    } finally {
      // A check that stopped on a fault of its own says nothing over the lines it got to, and never stays on "Checking…".
      if (mine === latest) {
        say(summary);
        if (next) next.hidden = !summary?.next;
        go.disabled = false;
      }
    }
  });

  // A sample link fills the box with its full address and runs the check.
  for (const link of samples) {
    link.addEventListener('click', (event) => {
      event.preventDefault();
      input.value = event.currentTarget.href;
      form.requestSubmit();
    });
  }
}
