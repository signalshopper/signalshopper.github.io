// The Symbols page (signals/src/symbol-page.js) for a symbol that the latest run has nothing for. To a signed-in
// reader the page says that no view of it is shown until a run holds it again, and no made-up sample panel and no
// sample's expected move stands in its place. To a visitor, for whom the provider is locked, nothing changes.
//
// The page is run in the stand-in document, with the places quantitative-signals/symbol.html has for it. Every
// provider, symbol, sign-in and answer is invented, and every address asked is answered by the stand-in.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { world, focus, Element } from './stand-in-document.mjs';

const html = readFileSync(new URL('../quantitative-signals/symbol.html', import.meta.url), 'utf8');
const copies = [];
after(() => { for (const folder of copies) rmSync(folder, { recursive: true, force: true }); });

const HOUSE = 'inv-house';
world.answers['providers.json'] = {
  format: 'signalshopper.providers/1',
  providers: [
    // The house keeps INVY, which no sample has, and INVX, which the sample has too.
    { id: HOUSE, name: 'Invented house', live: 'only', grid: 'grid-{symbol}.json', zones: 'zones-{symbol}.json', symbols: ['INVA', 'INVX', 'INVY'] },
    { id: 'inv-sample', name: 'Invented sample (made-up numbers)', sample: true, grid: 'providers/inv-sample/grid-{symbol}.json', moves: 'https://site.example/signals/moves-{symbol}.json', symbols: ['INVA', 'INVX', 'INVS'] },
  ],
};
for (const symbol of ['INVA', 'INVX', 'INVS']) {
  world.answers[`moves-${symbol}.json`] = {
    format: 'signalshopper.moves/1', symbol, asOf: '2026-12-03T21:00:00Z', last: 100,
    days: [{ date: '2026-12-02', close: 99 }, { date: '2026-12-03', close: 100 }], next: { date: '2026-12-04', expected: 2.5 },
  };
}
const holds = (run, at, ...symbols) => {
  world.answers[`ss_feed_files?select=symbol&provider=eq.${HOUSE}&symbol=not.is.null`] = symbols.map((symbol) => ({ symbol }));
  world.answers[`ss_feed_providers?select=provider,run,shown_at&provider=eq.${HOUSE}`] = [{ provider: HOUSE, run, shown_at: at }];
};
const settle = async (turns = 20) => { for (let i = 0; i < turns; i += 1) await new Promise((resolve) => { setTimeout(resolve, 0); }); };

/** The page, opened at a symbol by a signed-in reader or by a visitor, from a copy of the scripts of its own. */
async function open(symbol, { signedIn }) {
  const body = new Element('body');
  body.connected = true;
  const byId = {};
  // The places the page's views, move and words go in, as the page's own file has them. Its other parts (the run lines,
  // the watch list and the desk's notes) have no part in this, and the page's script may be without them.
  for (const id of ['symbol', 'watch', 'move', 'show', 'page-error', 'empty', 'panels']) {
    const [, tag] = new RegExp(`<([\\w-]+)[^>]*? id="${id}"`).exec(html) ?? [];
    assert.ok(tag, `the page has a place "${id}"`);
    byId[id] = new Element(id === 'symbol' ? 'signal-picker' : tag); // the page's script puts the picker in the list's place
    byId[id].setAttribute('id', id);
    body.append(byId[id]);
  }
  const folder = mkdtempSync(join(tmpdir(), 'symbol-left-out-'));
  copies.push(folder);
  cpSync(new URL('../signals/src/', import.meta.url), folder, { recursive: true });
  writeFileSync(join(folder, 'package.json'), '{"type":"module"}'); // the site's own does not mark .js files as modules
  const { DESK } = await import(pathToFileURL(join(folder, 'desk-config.js')));
  const session = { url: DESK.url, access_token: 'an-invented-token', refresh_token: 'an-invented-token-again', expires_at: 4_000_000_000, user: { id: '11111111-1111-4111-8111-111111111111' } };
  // The reader watches INVY: a symbol that no run holds and no sample has is reached from the watch list.
  const kept = new Map([['signalshopper.watch', JSON.stringify(['INVY'])], ...(signedIn ? [['signalshopper.desk', JSON.stringify(session)]] : [])]);
  Object.assign(document, { body, title: 'Symbols', getElementById: (id) => byId[id] ?? null, querySelectorAll: (selector) => body.querySelectorAll(selector) });
  Object.defineProperty(document, 'activeElement', { configurable: true, get: () => (focus.node?.isConnected ? focus.node : body) });
  Object.assign(globalThis, {
    window: { addEventListener() {} },
    addEventListener() {},
    location: { href: `https://site.example/quantitative-signals/symbol.html?symbol=${symbol}`, search: `?symbol=${symbol}` },
    history: { replaceState() {} },
    localStorage: { getItem: (key) => kept.get(key) ?? null, setItem: (key, value) => { kept.set(key, String(value)); }, removeItem: (key) => { kept.delete(key); } },
  });
  // A newer Node has a WebSocket of its own. The page is given none, so nothing listens for runs over a network.
  Object.defineProperty(globalThis, 'WebSocket', { value: undefined, configurable: true, writable: true });
  const every = globalThis.setInterval;
  globalThis.setInterval = () => ({ unref() {} });
  try { await import(pathToFileURL(join(folder, 'symbol-page.js'))); await settle(60); } finally { globalThis.setInterval = every; }
  const { liveFor } = await import(pathToFileURL(join(folder, 'source.js')));
  return {
    byId,
    views: () => [...byId.panels.children].map((panel) => panel.dataset.id),
    samples: () => byId.panels.querySelectorAll('.panel-head').filter((head) => head.textContent.includes('Sample data')).length,
    empty: () => (byId.empty.hidden ? '' : byId.empty.textContent),
    why: () => body.querySelectorAll('p.why').filter((one) => !one.parentNode.hidden).map((one) => one.textContent),
    move: () => !byId.move.hidden,
    /** The database is asked which run is shown, as the page's own listener asks it. */
    async looks() { const live = liveFor({ id: HOUSE, live: 'only' }); live.forget(); await live.shown(HOUSE); await settle(); },
  };
}

const LINE = 'Invented house lists INVX. The run shown has nothing for it.';
const UNTIL = 'No view of INVX is shown until a run holds it again.';

test('a signed-in reader: the sentence stands where the views stood, with no sample panel and no sample move, and a run that holds the symbol brings the views back', async () => {
  holds('night-one', '2026-12-03T22:00:00Z', 'INVA', 'INVX');
  const page = await open('INVX', { signedIn: true });
  assert.deepEqual(page.views(), [`grid:${HOUSE}`, `zones:${HOUSE}`]);
  assert.equal(page.empty(), '');
  assert.equal(page.move(), false);

  await page.looks(); // the first answer is of the run the page opened with, and changes nothing
  assert.deepEqual(page.views(), [`grid:${HOUSE}`, `zones:${HOUSE}`]);

  // The next run leaves the symbol out, with the page open on it and the keyboard in one of its views.
  page.byId.panels.children[0].querySelector('button.close').focus();
  holds('night-two', '2026-12-04T22:00:00Z', 'INVA');
  await page.looks();
  assert.deepEqual(page.views(), [], 'no view: not the last run\'s, and no sample\'s');
  assert.equal(page.samples(), 0);
  assert.equal(page.move(), false, 'and no sample\'s expected move');
  assert.equal(page.empty(), UNTIL);
  assert.equal(page.why()[0], LINE);
  assert.equal(document.activeElement, page.byId.symbol, 'the keyboard is on the symbol\'s picker, and not lost with the view');

  holds('night-three', '2026-12-05T22:00:00Z', 'INVA', 'INVX');
  await page.looks();
  assert.deepEqual(page.views(), [`grid:${HOUSE}`, `zones:${HOUSE}`]);
  assert.equal(page.empty(), '');
});

test('a signed-in reader who opens the page at a left-out symbol reads the same, with its own name', async () => {
  holds('night-four', '2026-12-06T22:00:00Z', 'INVA');
  const page = await open('INVX', { signedIn: true });
  assert.deepEqual([page.views(), page.samples(), page.move(), page.empty(), page.why()[0]], [[], 0, false, UNTIL, LINE]);
});

test('a symbol only the samples have keeps their panels, each marked, and their move', async () => {
  const page = await open('INVS', { signedIn: true });
  assert.deepEqual(page.views().sort(), ['grid:inv-sample', 'moves:inv-sample']);
  assert.equal(page.samples(), 2);
  assert.equal(page.move(), true);
  assert.equal(page.empty(), '');
});

test('a left-out symbol that no provider at all has a view of keeps the page\'s own words for that', async () => {
  const page = await open('INVY', { signedIn: true });
  assert.deepEqual(page.views(), []);
  assert.equal(page.empty(), 'No listed provider has a view of INVY.');
});

test('a visitor, to whom the provider is locked, sees what they saw: the samples, each marked, and not the sentence', async () => {
  const page = await open('INVX', { signedIn: false });
  assert.deepEqual(page.views().sort(), ['grid:inv-sample', 'moves:inv-sample']);
  assert.equal(page.samples(), 2);
  assert.equal(page.empty(), '');
  assert.deepEqual(page.why().filter((line) => line.includes('run shown')), []);
});
