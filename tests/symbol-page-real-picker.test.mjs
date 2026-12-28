// The Symbols page (src/symbol-page.js) together with the REAL symbol picker (src/signal-picker.js), in the small
// stand-in for a browser's document. The page's other tests give it a plain element where the picker stands, and the
// picker's own tests give the picker no page: nothing else runs the two together. Here the page tells the real
// picker which symbols the run shown has nothing for, and the picker's panel is opened and read as a reader meets it.
//
// The house lists two symbols of one letter beside longer ones that hold that letter, as real lists do. A picker that
// matched a part of a symbol would strike a neighbour, and a picker that forgot what is missing when the page gives
// it the watch list, which the page does right after every choice, would strike nothing after a choice.
//
// Every provider, symbol, sign-in and answer here is invented for the test. None is market data, and nothing here
// reaches a network: every address asked is answered by the stand-in.
//
// This test is the front end's own, brought here with the script it holds. It differs from the front end's in how the
// scripts are loaded: the site's package.json does not mark .js files as modules, so they are copied into a folder that does.

import test from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { world, focus, Element } from './stand-in-document.mjs';

const scripts = mkdtempSync(join(tmpdir(), 'symbol-page-real-picker-'));
const load = (one) => import(pathToFileURL(join(scripts, one)));
cpSync(new URL('../signals/src/', import.meta.url), scripts, { recursive: true });
writeFileSync(join(scripts, 'package.json'), '{"type":"module"}');
const { DESK } = await load('desk-config.js');
const { SignalPicker, NOT_IN_RUN } = await load('signal-picker.js');

// ---- An invented host page, shaped as the site's, with the real picker where the symbol is chosen ---------------

const body = new Element('body');
body.connected = true;
const byId = {};
function put(parent, node, id) {
  node.setAttribute('id', id);
  byId[id] = node;
  parent.append(node);
  return node;
}
// The stand-in gives every element made with `new` one name. A browser names this one by its tag, and the page
// keeps a picker it is given by that name (symbolPicker, src/signal-picker.js).
const picker = put(body, Object.assign(new SignalPicker(), { localName: 'signal-picker', connected: true }), 'symbol');
put(body, new Element('button'), 'watch');
put(body, new Element('span'), 'move');
const show = put(body, new Element('div'), 'show');
for (const id of ['page-error', 'empty', 'why', 'locked']) put(body, new Element('div'), id);
const panels = put(body, new Element('main'), 'panels');
put(body, new Element('div'), 'why-foot');

const SESSION = {
  url: DESK.url, access_token: 'an-invented-token', refresh_token: 'an-invented-token-again', expires_at: 4_000_000_000,
  user: { id: '11111111-1111-4111-8111-111111111111' },
};
const kept = new Map([['signalshopper.desk', JSON.stringify(SESSION)]]);
Object.assign(document, { body, title: 'Symbols', getElementById: (id) => byId[id] ?? null, querySelectorAll: (selector) => body.querySelectorAll(selector) });
// The keyboard is where the stand-in last put it, while that is on the page; else on the page itself, as in a browser.
Object.defineProperty(document, 'activeElement', { get: () => (focus.node?.isConnected ? focus.node : body) });
Object.assign(globalThis, {
  window: { addEventListener() {} },
  addEventListener() {},
  location: { href: 'https://site.example/signals/symbol.html?symbol=T', search: '?symbol=T' },
  history: { replaceState() {} },
  localStorage: { getItem: (key) => kept.get(key) ?? null, setItem: (key, value) => { kept.set(key, String(value)); }, removeItem: (key) => { kept.delete(key); } },
});
// A newer Node has a WebSocket of its own. The page is given none, so that nothing listens for runs over a network.
Object.defineProperty(globalThis, 'WebSocket', { value: undefined, configurable: true, writable: true });

// ---- Invented providers ----------------------------------------------------------------------------------------

// The house lists T and V, of one letter each, and INVT, INVV and INVA, which hold those letters. The samples list
// all five, so each stays in the picker on a night the house's run leaves it out.
const HOUSE = 'inv-house';
const ALL = ['INVA', 'T', 'INVT', 'V', 'INVV'];
world.answers['providers.json'] = {
  format: 'signalshopper.providers/1',
  providers: [
    { id: HOUSE, name: 'Invented house', live: 'only', grid: 'grid-{symbol}.json', zones: 'zones-{symbol}.json', symbols: ALL },
    { id: 'inv-sample', name: 'Invented sample (made-up numbers)', sample: true, grid: 'providers/inv-sample/grid-{symbol}.json', symbols: ALL },
  ],
};
const SYMBOLS = `ss_feed_files?select=symbol&provider=eq.${HOUSE}&symbol=not.is.null`;
const RUN = `ss_feed_providers?select=provider,run,shown_at&provider=eq.${HOUSE}`;
const holds = (...symbols) => { world.answers[SYMBOLS] = symbols.map((symbol) => ({ symbol })); };
const shows = (run, at) => { world.answers[RUN] = [{ provider: HOUSE, run, shown_at: at }]; };
// The first night holds everything but T: the one-letter symbol is left out, and INVT, which holds a T, is not.
holds('INVA', 'INVT', 'V', 'INVV');
shows('night-one', '2026-12-03T22:00:00Z');

const { setInterval: real } = globalThis;
globalThis.setInterval = () => ({ unref() {} });
await load('symbol-page.js');
globalThis.setInterval = real;
const { liveFor } = await load('source.js');
rmSync(scripts, { recursive: true, force: true });
const settle = async (turns = 20) => { for (let i = 0; i < turns; i += 1) await new Promise((resolve) => { setTimeout(resolve, 0); }); };
for (let i = 0; i < 50 && !panels.children.length; i += 1) await settle(1);

// ---- What a reader meets -----------------------------------------------------------------------------------------

const options = () => picker.shadowRoot.querySelectorAll('[role="option"]');
/** The picker's panel, opened and read: every option as it is heard, and those that are struck through. */
function panel() {
  picker.open();
  const heard = options().map((option) => option.textContent);
  const struck = options().filter((option) => option.classList.contains('gone')).map((option) => option.textContent.replace(NOT_IN_RUN, ''));
  picker.close();
  return { heard, struck };
}
/** The reader opens the panel and presses a symbol's option. */
async function press(symbol) {
  picker.open();
  const option = options().find((one) => one.textContent.replace(NOT_IN_RUN, '') === symbol);
  assert.ok(option, `${symbol} is in the panel`);
  // The panel's list hears every press in it (the stand-in passes no press up by itself).
  picker.shadowRoot.querySelector('[role="listbox"]').dispatchEvent({ type: 'click', target: option });
  await settle();
}
/** The database is asked which run the house shows, as a view or the listener for new runs asks it. */
async function looks() {
  const live = liveFor({ id: HOUSE, live: 'only' });
  live.forget();
  await live.shown(HOUSE);
  await settle();
}
const order = () => [...panels.children].map((one) => one.dataset.id);
const lines = () => (byId.why.hidden ? [] : byId.why.querySelectorAll('p.why').map((one) => one.textContent));
// The place the lines over the views are told through: the page's script puts it in, just before the box of lines.
const told = () => byId.why.previousElementSibling.textContent;
const LINE_T = 'Invented house lists T. The run shown has nothing for it.';

test('the page opens on the one-letter symbol the run leaves out: it stands on the real picker, strikes that symbol alone, and tells nothing at its first drawing', async () => {
  await settle();
  assert.ok(byId.symbol instanceof SignalPicker, 'the page kept the picker it was given');
  assert.equal(picker.value, 'T');
  // The page is empty and says why. A reader who has just come to it reads that line with the page: the place that
  // tells of later lines has said nothing yet.
  assert.deepEqual(order(), []);
  assert.deepEqual(lines().slice(0, 1), [LINE_T]);
  assert.equal(told(), '');
  // The page lists what the house's run holds, and then what the samples add to it.
  assert.deepEqual(picker.symbols, ['INVA', 'INVT', 'V', 'INVV', 'T']);
  assert.deepEqual(picker.missing, ['T']);
  const { heard, struck } = panel();
  assert.deepEqual(struck, ['T'], 'not INVT, which holds a T');
  assert.deepEqual(heard, ['INVA', 'INVT', 'V', 'INVV', `T${NOT_IN_RUN}`]);
  await looks(); // the first answer is of the run the page opened with
  assert.deepEqual(panel().struck, ['T']);
});

test('a longer symbol is left out and a one-letter symbol that is a part of it is held: the longer one is struck alone', async () => {
  holds('INVA', 'T', 'INVT', 'V');
  shows('night-two', '2026-12-04T22:00:00Z');
  await looks();
  assert.deepEqual(picker.missing, ['INVV']);
  assert.deepEqual(order(), [`grid:${HOUSE}`, `zones:${HOUSE}`], 'T has its views again');
  assert.equal(told(), '', 'the line went: the place is empty, and was never given it');
  const { heard, struck } = panel();
  assert.deepEqual(struck, ['INVV'], 'not V, which is a part of it');
  assert.deepEqual(heard, ['INVA', 'T', 'INVT', 'V', `INVV${NOT_IN_RUN}`]);
  assert.equal(heard.filter((one) => one.endsWith(NOT_IN_RUN)).length, 1);
});

test('after a choice the panel still strikes what is missing: the page gives the picker its watch list right after', async () => {
  holds('INVA', 'INVT', 'INVV');
  shows('night-three', '2026-12-05T22:00:00Z');
  await looks();
  assert.deepEqual(panel().struck.sort(), ['T', 'V']);
  // The reader chooses a symbol the run holds, by a press on its option in the panel.
  await press('INVT');
  assert.equal(picker.value, 'INVT');
  assert.equal(picker.isOpen, false);
  assert.deepEqual(order(), [`grid:${HOUSE}`, `zones:${HOUSE}`]);
  assert.deepEqual(panel().struck.sort(), ['T', 'V'], 'the same two, and neither longer symbol');
  // And a struck one, which can still be chosen: the page is empty and says why, and the panel strikes the same.
  await press('T');
  assert.equal(picker.value, 'T');
  assert.deepEqual(order(), []);
  assert.deepEqual(lines().slice(0, 1), [LINE_T]);
  assert.equal(told(), LINE_T, 'a line that comes with a choice is told');
  const { heard, struck } = panel();
  assert.deepEqual(struck.sort(), ['T', 'V']);
  assert.deepEqual([...heard].sort(), ['INVA', 'INVT', 'INVV', `T${NOT_IN_RUN}`, `V${NOT_IN_RUN}`]);
});

test('a watched symbol is struck under "watched" too, and a night that holds everything strikes nothing', async () => {
  await press('V');
  byId.watch.click();
  await settle();
  const first = panel();
  assert.equal(first.heard[0], `V${NOT_IN_RUN}`, 'the watched symbol comes first, struck');
  assert.deepEqual([...first.struck].sort(), ['T', 'V']);
  holds(...ALL);
  shows('night-four', '2026-12-06T22:00:00Z');
  await looks();
  assert.deepEqual(picker.missing, []);
  assert.deepEqual(panel().struck, []);
  assert.deepEqual(panel().heard.slice(0, 1), ['V'], 'still first, and struck no more');
  assert.deepEqual(panel().heard.slice().sort(), ['INVA', 'INVT', 'INVV', 'T', 'V']);
});

test('a view hidden by a pointer\'s press on its × moves no keyboard to the picker; a new run that takes the panel does', async () => {
  assert.deepEqual(order(), [`grid:${HOUSE}`, `zones:${HOUSE}`]);
  // A browser that does not put the keyboard on a pressed button puts it on the panel around it, which can take it.
  const first = panels.children[0];
  const close = first.querySelector('button.close');
  first.focus();
  assert.equal(document.activeElement, first);
  focus.options = null;
  close.click();
  await settle();
  assert.equal(first.isConnected, false, 'the view is hidden');
  assert.notEqual(focus.node, picker, 'the keyboard is not sent to the picker');
  assert.equal(focus.options, null, 'and nothing was given the keyboard at all');
  assert.equal(document.activeElement, body);
  // The other view holds the keyboard, and the next run takes it with the symbol's views: then the picker has it.
  const second = panels.children[0];
  second.focus();
  holds('INVA');
  shows('night-five', '2026-12-07T22:00:00Z');
  await looks();
  assert.equal(second.isConnected, false);
  assert.deepEqual(order(), []);
  assert.equal(focus.node, picker);
  assert.deepEqual(focus.options, { preventScroll: true });
  assert.ok(show, 'the strip of views is the page\'s own');
});
