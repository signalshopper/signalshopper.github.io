// The feed checker: the same validation the live page runs, pointed at an address the reader gives.
// Used by the Provider API reference and by the "Host your signals" page.

import { validateRanked, validateGrid, validateProfile, validateZones, validateTrades, validateHealth, validateMoves, validateNotes, validateContracts, validateManifest, validateProviders, resolveTemplate, fillTemplate, SYMBOL_KEYS, SYMBOL_FEEDS } from './feed.js';

const KINDS = {
  'signalshopper.provider/1': ['provider description', validateManifest],
  'signalshopper.ranked/1': ['ranked list', validateRanked],
  'signalshopper.grid/1': ['grid', validateGrid],
  'signalshopper.profile/1': ['profile', validateProfile],
  'signalshopper.zones/1': ['zones', validateZones],
  'signalshopper.trades/1': ['trades', validateTrades],
  'signalshopper.health/1': ['health', validateHealth],
  'signalshopper.moves/1': ['moves', validateMoves],
  'signalshopper.notes/1': ['notes', validateNotes],
  'signalshopper.contracts/1': ['contracts', validateContracts],
  'signalshopper.providers/1': ['provider list', validateProviders],
};

// form: the <form>; input: its address box; button: its submit button; out: a <ul> for the results;
// samples: links whose address should be checked when they are clicked.
export function mountChecker({ form, input, button: go, out, samples = [] }) {
  function report(ok, text, details = []) {
    const item = document.createElement('li');
    item.className = ok ? 'ok' : 'bad';
    item.append(text);
    if (details.length) {
      const list = document.createElement('ul');
      details.slice(0, 8).forEach((line) => list.append(Object.assign(document.createElement('li'), { textContent: line })));
      if (details.length > 8) list.append(Object.assign(document.createElement('li'), { textContent: `and ${details.length - 8} more.` }));
      item.append(list);
    }
    out.append(item);
    return ok;
  }

  // Fetch one address and check it. Returns the parsed answer when it passed.
  async function check(url, expected) {
    let response;
    try {
      response = await fetch(url, { cache: 'no-store', credentials: 'omit' });
    } catch {
      report(false, `${url}: could not be read. Either the address is wrong, or the answer has no Access-Control-Allow-Origin header.`);
      return null;
    }
    if (!response.ok) {
      report(false, `${url}: answered ${response.status}.`);
      return null;
    }
    let data;
    try {
      data = await response.json();
    } catch {
      report(false, `${url}: the answer is not valid JSON.`);
      return null;
    }
    const kind = KINDS[data?.format];
    if (!kind) {
      report(false, `${url}: "format" is ${JSON.stringify(data?.format)}, which is not one of the SignalShopper formats.`);
      return null;
    }
    if (expected && data.format !== expected) {
      report(false, `${url}: expected ${KINDS[expected][0]}, but "format" says ${kind[0]}.`);
      return null;
    }
    const errors = kind[1](data);
    report(errors.length === 0, `${url} (${kind[0]})`, errors);
    return errors.length ? null : data;
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    out.replaceChildren();
    let address;
    try {
      address = new URL(input.value.trim(), location.href);
      if (address.protocol !== 'http:' && address.protocol !== 'https:') throw new Error();
    } catch {
      report(false, 'Enter an address that starts with http or https.');
      return;
    }
    go.disabled = true;
    try {
      const first = await check(address.href);
      // A provider description is followed to both sides of its ranked list and to each feed it serves one symbol at a time.
      if (first?.format === 'signalshopper.provider/1') {
        if (first.ranked) {
          const template = resolveTemplate(first.ranked, address.href);
          for (const side of ['buy', 'sell']) {
            const feed = await check(fillTemplate(template, { side }), 'signalshopper.ranked/1');
            if (feed && feed.side !== side) report(false, `The answer for side=${side} says "side": "${feed.side}".`);
          }
        }
        for (const key of SYMBOL_KEYS) {
          if (!first[key]) continue;
          const template = resolveTemplate(first[key], address.href);
          for (const symbol of first.symbols.slice(0, 12)) {
            const feed = await check(fillTemplate(template, { symbol }), SYMBOL_FEEDS[key].format);
            if (feed && feed.symbol !== symbol) report(false, `The answer for symbol=${symbol} says "symbol": "${feed.symbol}".`);
          }
        }
      }
    } finally {
      go.disabled = false;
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
