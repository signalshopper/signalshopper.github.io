// My Signals when no run is open to the account: the line over the cards says so once, and each of the eight cards is a
// short row of its name, its own line and its link. Until December 2026 each card was a tall box with that sentence in it.
//   node --test tests/my-signals-short-rows.test.mjs
//
// The page's own script runs here, on the page's own markup, in the stand-in for a browser's document. The words at the
// top are the real ones (signals/src/page-states.js), and so are a view's (signals/src/feed.js). What the database says,
// who is signed in, the views and the email box are stand-ins, and every name of a run is invented. No network.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { Element } from './stand-in-document.mjs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const page = read('quantitative-signals/index.html');
const listed = JSON.parse(read('signals/providers.json')).providers;
const HOUSE = 'signalshopper';
const TOP = 'No run of SignalShopper is open to this account. Either none is published yet, or this account is not let in to it. The views look again by themselves.';
const CARD = 'Nothing is published here for this account right now. This view will look again by itself.';

// What stands for the database and the reader, for one test at a time.
const said = { signedIn: true, tell: null, providers: listed, symbols: [], row: null, asked: 0, fresh: false };
globalThis.shortRowsTest = said;
const STAND = {
  'source.js': `const said = globalThis.shortRowsTest;
    export const DEFAULT_PROVIDERS_URL = '';
    export const listedProviders = async () => said.providers;
    export const lockedOut = () => !said.signedIn;
    export const readerSignedIn = () => said.signedIn;
    export const runSymbols = async () => said.symbols;
    export const onShown = (tell) => { said.tell = tell; };
    // As in the real one, an answer a moment old is handed back and nobody is told, unless it was forgotten first.
    export const liveFor = () => ({ forget() { said.fresh = true; }, shown: async (id) => { said.asked += 1; if (!said.fresh) return; said.fresh = false; if (said.row === 'fault') throw new Error('invented fault'); said.tell(id, said.row); } });`,
  'desk.js': `export const SIGN_IN_EVENT = 'invented'; export const createDesk = () => ({ signedIn: () => globalThis.shortRowsTest.signedIn });`,
  'my-signals-email.js': 'export const mountEmail = () => ({ symbol() {} });',
};

/** The page's body as elements of the stand-in, from its own markup. */
function body() {
  const root = new Element('body');
  root.connected = true;
  let at = root;
  const markup = page.slice(page.indexOf('<body>') + 6, page.indexOf('</body>')).replace(/<!--[\s\S]*?-->/g, '');
  for (const [, words, close, tag, rest] of markup.matchAll(/([^<]*)<(\/?)([a-z][a-z0-9-]*)([^>]*)>/g)) {
    if (words.trim()) at.append(words);
    if (close) { at = at.parentNode; continue; }
    const node = new Element(tag);
    for (const [, name, value] of rest.matchAll(/([a-z-]+)(?:="([^"]*)")?/g)) node.setAttribute(name, value ?? '');
    at.append(node);
    if (!['img', 'br', 'input'].includes(tag)) at = node;
  }
  assert.equal(at, root, 'the markup was read whole');
  return root;
}

const settle = () => new Promise((resolve) => { setTimeout(resolve, 5); });
// What the page listens for, as [type, run, on the way down]. A view's own event does not bubble, as in a browser.
const heard = [];
document.addEventListener = (type, run, down) => { heard.push([type, run, down === true]); };
const loads = async (view) => { for (const [type, run, down] of heard) if (type === 'ss-loaded' && down) run({ type, target: view }); await settle(); };
let count = 0;
async function open() {
  heard.length = 0;
  const root = body();
  const all = (selector) => root.querySelectorAll(selector);
  Object.assign(document, { getElementById: (id) => all(`[id="${id}"]`)[0] ?? null, querySelector: (one) => all(one.replace(/^#(.*)$/, '[id="$1"]'))[0] ?? null, querySelectorAll: all });
  Object.assign(globalThis, {
    location: new URL('https://site.example/quantitative-signals/index.html'), history: { replaceState() {} }, addEventListener() {},
    Option: class { constructor(words, value) { const node = new Element('option'); node.append(words); node.value = value; return node; } },
  });
  const folder = mkdtempSync(join(tmpdir(), 'my-signals-short-rows-'));
  try {
    cpSync(new URL('../signals/src/', import.meta.url), join(folder, 'src'), { recursive: true });
    writeFileSync(join(folder, 'package.json'), '{"type":"module"}');
    writeFileSync(join(folder, 'my-signals-cards.js'), read('assets/my-signals-cards.js'));
    for (const [name, words] of Object.entries(STAND)) writeFileSync(join(folder, `stand-${name}`), words);
    const script = read('assets/my-signals-page.js')
      .replace(/^import '[^']+';\n/gm, '') // the views and the run line: here each is an element that draws nothing
      .replace(/'\/signals\/src\/(source|desk)\.js'/g, "'./stand-$1.js'")
      .replace("'/assets/my-signals-email.js'", "'./stand-my-signals-email.js'")
      .replace("'/assets/my-signals-cards.js'", "'./my-signals-cards.js'")
      .replaceAll("'/signals/src/", "'./src/");
    writeFileSync(join(folder, 'page.js'), script);
    await import(`${pathToFileURL(join(folder, 'page.js'))}?${count += 1}`);
    await settle();
  } finally { rmSync(folder, { recursive: true, force: true }); }
  const cards = all('.signal-card');
  assert.equal(cards.length, 8);
  const picker = all('[id="symbol"]')[0];
  return { cards, grids: all('.signal-grid'), views: cards.map((card) => card.querySelector('.clip').children[0]), why: all('[id="why"]')[0], state: all('[id="state"]')[0], picker,
    pick: (symbol) => { picker.value = symbol; picker.dispatchEvent(new Event('change')); } };
}
const answer = async (run, at) => { said.tell(HOUSE, run ? { run, shown_at: at } : null); await settle(); };
const kept = (card) => card.querySelector('[data-unpublished]');
const isShort = ({ grids, cards }) => { const now = grids.map((grid) => grid.classList.contains('short')); assert.equal(new Set(now).size, 1, 'the two groups are drawn alike'); assert.ok(cards.every((card) => Boolean(kept(card)) === now[0])); return now[0]; };

beforeEach(() => { Object.assign(said, { signedIn: true, tell: null, providers: listed, symbols: [], row: null, asked: 0, fresh: false }); });

test('no run is open: the top says why once, and each of the eight cards is a short row with its name, its line and its link', async () => {
  const shown = await open();
  await answer(null);
  assert.equal(shown.why.hidden, false);
  assert.equal(shown.why.querySelectorAll('.why')[0].textContent, TOP);
  assert.equal(shown.state.hidden, true, '"Real market data" is not said over cards that have none');
  assert.equal(isShort(shown), true);
  assert.equal(shown.grids.length, 2);
  for (const card of shown.cards) {
    assert.ok(card.querySelector('.signal-title').textContent);
    assert.ok(card.querySelector('.signal-words').textContent);
    const link = card.querySelector('.live-link');
    assert.equal(link.hidden, false);
    assert.match(link.getAttribute('href'), /^live\.html\?provider=signalshopper/);
  }
});

test('a screen reader is told it at each card, in the view\'s own words, once', async () => {
  const shown = await open();
  await answer(null);
  // Another symbol picked while there is none draws the page again, and the sentence is still there once.
  const other = listed.find((one) => one.id === HOUSE).symbols[1];
  shown.pick(other);
  assert.equal(shown.cards[0].querySelector('.clip').children[0].getAttribute('symbol'), other, 'the page was drawn again');
  for (const card of shown.cards) {
    assert.equal(card.querySelectorAll('[data-unpublished]').length, 1);
    assert.equal(kept(card).textContent, CARD);
    assert.equal(kept(card).className, 'visually-hidden');
    assert.ok(kept(card).closest('.signal-header'), 'it stands outside the box that is out of sight');
  }
});

test('until the database has answered, the cards are as they were', async () => {
  assert.equal(isShort(await open()), false);
});

test('a run that opens while the page is up brings the cards back, with the same views', async () => {
  const shown = await open();
  await answer(null);
  said.symbols = listed.find((one) => one.id === HOUSE).symbols;
  await answer('invented-run', '2026-12-28T09:00:00Z');
  assert.equal(isShort(shown), false);
  assert.equal(shown.why.hidden, true);
  shown.cards.forEach((card, i) => assert.equal(card.querySelector('.clip').children[0], shown.views[i], 'the view was kept, so it went on looking'));
  await answer(null);
  assert.equal(isShort(shown), true, 'and a run that is taken down makes them short again');
});

test('a view that finds the run by itself is in sight at once, and the run is then asked for once', async () => {
  const shown = await open();
  await answer(null);
  assert.equal(isShort(shown), true);
  said.symbols = listed.find((one) => one.id === HOUSE).symbols;
  said.row = { run: 'invented-run', shown_at: '2026-12-28T09:00:00Z' };
  // The line over the cards heard of no run either: it is told to read, once, after the page has asked for the run.
  const line = shown.state.querySelector('signal-run-line');
  const renewed = [];
  line.renew = () => renewed.push(said.asked);
  for (const view of shown.views) await loads(view); // no answer about the run was told to the page
  assert.equal(isShort(shown), false);
  assert.equal(shown.why.hidden, true, 'and the line that says there is none is gone');
  assert.equal(shown.state.hidden, false);
  assert.equal(said.asked, 1);
  assert.deepEqual(renewed, [1]);
  assert.equal(shown.state.querySelector('signal-run-line'), line);
  shown.cards.forEach((card, i) => assert.equal(card.querySelector('.clip').children[0], shown.views[i]));
});

test('a view that has its feed stays in sight when the run cannot be asked for; an answer that there is none makes the cards short', async () => {
  const shown = await open();
  await answer(null);
  said.row = 'fault';
  await loads(shown.views[0]);
  assert.equal(isShort(shown), false);
  assert.equal(shown.state.hidden, false, 'the figures are said to be real, though the run itself was not read');
  await answer(null);
  assert.equal(isShort(shown), true, 'the same answer as before is heard again');
  // The run was taken down between the view's look and the page's: the answer has the last word.
  said.row = null;
  await loads(shown.views[0]);
  assert.equal(isShort(shown), true);
});

test('a view that finds another run, after one was taken down, brings that run\'s symbols to the picker', async () => {
  // The page was opened with a run up, so its entry holds that run's symbols beside the whole list.
  const all = listed.find((one) => one.id === HOUSE).symbols, [first, second] = [all.slice(0, 2), [all[0], all[2]]];
  for (const found of ['told', 'by a view']) {
    Object.assign(said, { providers: listed.map((one) => (one.id === HOUSE ? { ...one, symbols: first, listed: all } : one)), symbols: first });
    const shown = await open();
    const offered = () => shown.picker.children.map((one) => one.value);
    await answer('first-run', '2026-12-28T09:00:00Z');
    assert.deepEqual(offered(), first);
    await answer(null);
    assert.equal(isShort(shown), true);
    said.symbols = second;
    said.row = { run: 'second-run', shown_at: '2026-12-28T10:00:00Z' };
    if (found === 'told') await answer('second-run', '2026-12-28T10:00:00Z');
    else await loads(shown.views[0]);
    assert.equal(isShort(shown), false, found);
    assert.deepEqual(offered(), second, found);
  }
});

test('a feed that comes while a run is open, or to something that is no card, changes nothing', async () => {
  const shown = await open();
  await loads(shown.views[0]);
  assert.equal(said.asked, 0);
  await answer(null);
  await loads(new Element('signal-watchlist'));
  assert.deepEqual([said.asked, isShort(shown)], [0, true]);
});

test('a visitor\'s samples are never short, whatever is said of the run', async () => {
  said.signedIn = false;
  const shown = await open();
  await answer(null);
  assert.equal(isShort(shown), false);
});

test('where the top does not say why, the cards say it themselves, in sight', async () => {
  // A provider that also has files on the site keeps its views when the database has no run of it, and no line is written.
  said.providers = listed.map((one) => (one.id === HOUSE ? { ...one, live: true } : one));
  const shown = await open();
  await answer(null);
  assert.equal(shown.why.hidden, true);
  assert.equal(isShort(shown), false);
});

test('the styles take the box away whole, so no control in it can be reached, and leave the link its height', () => {
  const styles = page.match(/<style>[\s\S]*?<\/style>/)[0];
  assert.match(styles, /\n\s*\.short \.live-preview \{ display: none; \}\n/);
  assert.match(styles, /\n\s*\.signal-grid\.short \{ grid-template-columns: minmax\(0, 1fr\);/);
  assert.match(styles, /\.signal-body > \.live-link:not\(\[hidden\]\) \{[^}]*min-height: 44px;/);
  assert.ok(!/\.short \.live-link|\.short \.visually-hidden/.test(styles));
  // The card cuts what is outside it. The keyboard's ring stands around the link, so there is room for it under a stacked row.
  const [, width, offset] = styles.match(/\.live-link:focus-visible \{ outline: (\d+)px solid #60A5FA; outline-offset: (\d+)px; \}/).map(Number);
  const [, under] = styles.match(/\n {8}\.short \.signal-body \{ padding: 0 12px (\d+)px; \}/).map(Number);
  assert.ok(under > width + offset, `${under}px under the link, for a ring of ${width + offset}px`);
});
