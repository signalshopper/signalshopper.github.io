// The Heat map says the last price once in sight: on the map, at the right end of its dashed line. Until December 2026
// the key under the map said the number again ("last price 521.35") on a card that showed it on the Calls map and on
// the Puts map. The key now says what the dashed line is, "last price", and no number in sight.
//
// The tag on the map is not read by a screen reader, so the number stays in the key for one: the key's words, read
// out, are the ones it had, in their order.
//
// What a new feed can change, where it stands among words that never do, carries the cards' one mark for that: a quiet
// tinted box behind the value. Here that is the three counts beside the bar and the size of the strongest colour.
//
// On the Providers page the head of the page names the provider and the symbol. The page tells the card ("page-says",
// src/app.js), and the card keeps those words out of sight, in their place, for a screen reader: the symbol beside its
// name, and the provider in the line under the map. Its time stays in sight: the run line's is another moment.
//
// Three mends after a reader's review, each held below:
//   - A map that is wider or taller than its frame scrolls inside it, and its tag can then be outside the frame: a grid
//     of 61 strikes by 16 expiries on a phone has both panels' tags there. While a map scrolls so, the key has the
//     number in sight, as it had before, so the last price is never in sight nowhere.
//   - The symbol leaves the card's head only once a feed is drawn. A card that is loading, or that says nothing is
//     published, that it was refused or that the feed is broken, names its symbol in sight, as it did.
//   - A value's slot is one box: it goes to the next line whole and is never cut in two.
//
// Nothing of the "Largest" line is changed here: its parts, its groups, its title and the rules that break it are those
// of plan item heat-map-largest-line-breaks-with-intent, and test/heatmap-largest-line.test.mjs holds them.
//
// The view is drawn in the stand-in document from a demo provider's feed, whose numbers are made up.
//
// This test is the front end's own, brought here with the script it holds. It differs from the front end's in how the
// scripts are loaded: the site's package.json does not mark .js files as modules, so they are copied into a folder that does.
import test from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { world, resized, Element } from './stand-in-document.mjs';

const scripts = mkdtempSync(join(tmpdir(), 'heatmap-says-once-'));
const load = (name) => import(pathToFileURL(join(scripts, name)));
cpSync(new URL('../signals/src/', import.meta.url), scripts, { recursive: true });
writeFileSync(join(scripts, 'package.json'), '{"type":"module"}');
const { SignalHeatmap } = await load('signal-heatmap.js');
const { gridSplit } = await load('readings.js');
const { formatAsOf } = await load('feed.js');
rmSync(scripts, { recursive: true, force: true });
const file = (path) => readFileSync(new URL(`../signals/${path}`, import.meta.url), 'utf8');
const SOURCE = file('src/signal-heatmap.js');
globalThis.matchMedia = () => ({ matches: false });

// The stand-in lays nothing out. A test says how wide the card's room for its maps is, and how wide and how tall each
// map's frame and what is in it are: the numbers a browser gave for the same card. With none said, nothing scrolls.
for (const name of ['scrollWidth', 'scrollHeight']) Object.defineProperty(Element.prototype, name, { get() { return world.layout(this)?.[name] ?? 0; } });
let room = null; // { body, frame: { clientWidth, scrollWidth, clientHeight, scrollHeight } }
world.layout = (node) => {
  if (!room) return null;
  if (node.classList?.contains('wrap')) return room.frame;
  if (node.classList?.contains('body')) return { clientWidth: room.body };
  return null;
};
const aMoment = () => new Promise((resolve) => { setTimeout(resolve, 0); });

async function drawn(attributes = {}, change = () => {}, stay = false) {
  const feed = JSON.parse(file('providers/demo-made-up/grid-QQQ.json'));
  change(feed);
  world.answers['invented-grid.json'] = feed;
  const view = new SignalHeatmap();
  view.connected = true;
  for (const [name, value] of Object.entries({ src: 'invented-grid.json', symbol: feed.symbol, panel: 'all', top: '5', ...attributes })) view.setAttribute(name, value);
  const loaded = new Promise((resolve) => { view.addEventListener('ss-loaded', resolve); });
  view.connectedCallback();
  await loaded;
  // A test that turns the phone, or presses a button, keeps the card on the page and takes it off itself.
  if (!stay) view.disconnectedCallback();
  return { root: view.shadowRoot, feed, view };
}

// A grid a provider may well send: 61 strikes by 16 expiries, the demo's invented numbers over again. The last price is among its strikes.
function big(feed) {
  const rows = Array.from({ length: 61 }, (_, i) => 370 + 5 * i);
  const columns = Array.from({ length: 16 }, (_, i) => new Date(Date.UTC(2026, 11, 4 + 7 * i)).toISOString().slice(0, 10));
  for (const panel of feed.panels) {
    for (const name of ['values', 'market', 'model', 'asOf']) {
      const had = panel[name];
      panel[name] = rows.map((_, r) => columns.map((__, c) => had[r % had.length][c % had[0].length]));
    }
    panel.rows = rows;
  }
  feed.columns = columns;
}
// What a browser gave for that grid, the card alone on a page: each panel's map is 540 px wide, in a frame of 270 px on
// a 320 px phone and of 325 px on a 375 px one. Both panels' tags are past the frame's right edge.
const BIG_ON = { 320: { body: 274, frame: { clientWidth: 270, scrollWidth: 540, clientHeight: 1616, scrollHeight: 1616 } }, 375: { body: 329, frame: { clientWidth: 325, scrollWidth: 540, clientHeight: 1616, scrollHeight: 1616 } } };
// And for the demo's own grid of 15 by 7 on the Providers page: it fits its frame at 375, and is 7 px too wide at 320.
const DEMO_ON = { 320: { body: 285, frame: { clientWidth: 281, scrollWidth: 288, clientHeight: 356, scrollHeight: 356 } }, 375: { body: 337, frame: { clientWidth: 333, scrollWidth: 333, clientHeight: 356, scrollHeight: 356 } } };

// What is in sight: the words of the node without those kept for a screen reader alone.
const seenText = (node) => (node.classList?.contains('sr') ? '' : node.childNodes?.length ? node.childNodes.map(seenText).join('') : node.textContent);
const keyOf = (root, words) => root.querySelector('.foot').children.find((one) => one.textContent.startsWith(words));

test('the key says what the dashed line is, and the number is in sight on the map alone', async () => {
  for (const attributes of [{}, { 'data-symbol-panel': '', headed: '' }]) {
    const { root } = await drawn(attributes);
    const key = keyOf(root, 'last price');
    assert.ok(key, 'the key still explains the dashed line');
    assert.ok(key.querySelector('.key.dash'), 'with its mark');
    assert.equal(seenText(key), 'last price');
    // On the map: one tag a panel, at the end of the dashed line.
    const tags = root.querySelectorAll('.lastline span');
    assert.ok(tags.length >= 1);
    for (const tag of tags) assert.equal(tag.textContent, '521.35');
  }
});

test('on a grid of 61 by 16 on a phone both tags are outside the map\'s frame: the key has the number in sight', async () => {
  try {
    for (const width of [320, 375]) {
      room = BIG_ON[width];
      const { root } = await drawn({}, big);
      const frames = root.querySelectorAll('.wrap');
      assert.equal(frames.length, 2, 'Calls and Puts, each a map in its own frame');
      for (const frame of frames) {
        assert.ok(frame.scrollWidth > frame.clientWidth, 'the map scrolls in its frame');
        assert.equal(frame.querySelector('.lastline span').textContent, '521.35', 'the tag is at the far end of the map');
      }
      const key = keyOf(root, 'last price');
      assert.equal(seenText(key), 'last price 521.35', `at ${width}`);
      // Read out, the key is the one it was, with the number once.
      assert.equal(key.textContent, 'last price 521.35');
      assert.equal(key.querySelector('.sr'), null);
      assert.ok(key.querySelector('.key.dash'));
    }
    // The same grid with room for it, as on a desk's screen: the tag is in the frame, and the number is in sight there alone.
    room = { body: 1378, frame: { clientWidth: 1374, scrollWidth: 1374, clientHeight: 1197, scrollHeight: 1197 } };
    const wide = await drawn({}, big);
    assert.equal(wide.root.querySelectorAll('.wrap').length, 1);
    assert.equal(seenText(keyOf(wide.root, 'last price')), 'last price');
    assert.equal(keyOf(wide.root, 'last price').textContent, 'last price 521.35');
  } finally {
    room = null;
  }
});

test('the key follows the card\'s size, not a press and not the reader\'s scrolling', async () => {
  let view;
  try {
    room = DEMO_ON[375];
    const made = await drawn({}, () => {}, true);
    view = made.view;
    const key = () => keyOf(made.root, 'last price');
    assert.equal(seenText(key()), 'last price', 'the demo\'s grid fits a 375 px phone');
    // The phone is narrower: the map is 7 px too wide for its frame, which cuts the tag.
    room = DEMO_ON[320];
    resized();
    assert.equal(seenText(key()), 'last price 521.35');
    assert.equal(key().textContent, 'last price 521.35');
    // A press that redraws the card (Top 5 off) finds the same frames, and the key says the same.
    view.removeAttribute('top');
    view.attributeChangedCallback();
    await aMoment();
    assert.equal(keyOf(made.root, 'top 5'), undefined, 'the card was drawn again');
    assert.equal(seenText(key()), 'last price 521.35');
    // The reader scrolls the map to its end: the key holds still.
    for (const frame of made.root.querySelectorAll('.wrap')) {
      frame.scrollLeft = 7;
      made.root.dispatchEvent({ type: 'scroll', target: frame });
    }
    assert.equal(seenText(key()), 'last price 521.35');
    // Wide again: the number is on the map alone.
    room = DEMO_ON[375];
    resized();
    assert.equal(seenText(key()), 'last price');
    assert.equal(key().querySelector('.sr').textContent, ' 521.35');
    // A frame too low for its map (a card stretched to a height) scrolls too, and the tag's line can be out of it.
    room = { body: 337, frame: { clientWidth: 333, scrollWidth: 333, clientHeight: 200, scrollHeight: 356 } };
    resized();
    assert.equal(seenText(key()), 'last price 521.35');
  } finally {
    room = null;
    view?.disconnectedCallback();
  }
});

test('a screen reader is told the last price where it was told it: in the key, in the same words', async () => {
  const { root } = await drawn();
  const key = keyOf(root, 'last price');
  assert.equal(key.textContent, 'last price 521.35');
  const kept = key.querySelector('.sr');
  assert.equal(kept.textContent, ' 521.35');
  assert.equal(kept.getAttribute('aria-hidden'), null);
  assert.equal(kept.hidden, false);
  // The tag on the map is for the eye: it is the reason the number has to stay here.
  for (const line of root.querySelectorAll('.lastline')) assert.equal(line.getAttribute('aria-hidden'), 'true');
});

test('the key has every item it had, each with its words', async () => {
  const { root } = await drawn();
  const words = root.querySelector('.foot').children.map((one) => one.textContent).filter(Boolean);
  assert.deepEqual(words.slice(0, 7), ['Model above market', 'Model below market', 'Strongest colour: 50%', 'no value', 'last price 521.35', 'top 5', 'over 1h old']);
});

test('where the map shows no dashed line, the key has no item for it, as before', async () => {
  // A last price off the strikes: no line on the map, none in the key.
  const { root } = await drawn({}, (feed) => { feed.last = 99999; });
  assert.equal(root.querySelector('.lastline'), null);
  assert.equal(keyOf(root, 'last price'), undefined);
  // The table has no map and no line.
  const tabled = await drawn({ table: '' });
  assert.equal(keyOf(tabled.root, 'last price'), undefined);
});

test('the counts beside the bar and the strongest colour\'s size carry the mark of a value that changes', async () => {
  const { root, feed } = await drawn();
  const split = gridSplit(feed);
  const ends = root.querySelector('.split');
  const [below, , above, zero] = ends.children;
  for (const [node, words, count] of [[below, split.words.below, split.below], [above, split.words.above, split.above], [zero, split.words.zero, split.zero]]) {
    assert.equal(node.textContent, words, 'the words are whole and in their order');
    const mark = node.querySelector('.v');
    assert.equal(mark.textContent, count.toLocaleString('en-US'));
    assert.equal(node.children.length, 1, 'one mark, on the count alone');
  }
  const full = keyOf(root, 'Strongest colour');
  assert.equal(full.textContent, 'Strongest colour: 50%');
  assert.equal(full.querySelector('.v').textContent, '50%');
  assert.equal(full.title, 'The same strength of colour is the same size in every panel and in both colours');
});

test('the mark is the soft slot the owner chose, and no underline, no press and no focus', () => {
  const rule = SOURCE.match(/\n\.v \{([^}]*)\}/)[1];
  assert.match(rule, /background: var\(--_soft\); border-radius: 3px; padding: 0 3px;/);
  assert.ok(!/underline|cursor|outline/.test(rule));
  assert.ok(!/class: 'v'[^)]*(tabindex|role|aria-)/.test(SOURCE));
});

test('a value\'s slot is one box: it goes to the next line whole, and is never cut in two', async () => {
  // On a phone the time under the map broke after its day ("Dec 2," and then the rest), and its slot stood as two boxes.
  const rule = SOURCE.match(/\n\.v \{([^}]*)\}/)[1];
  assert.match(rule, /(?:^|;) *white-space: nowrap;/);
  assert.ok(!/overflow|ellipsis|max-width/.test(rule), 'nothing of the value is cut away');
  // The value is one piece of text in one element; the line that holds it may break before it.
  const { root, feed } = await drawn({ 'provider-name': 'Invented pricing provider (made-up numbers)' });
  const time = root.querySelector('.foot').children.at(-1).querySelector('.v');
  assert.equal(time.textContent, formatAsOf(feed.asOf));
  assert.equal(time.children.length, 0);
  assert.ok(!/\n\.(foot|source) \{[^}]*white-space/.test(SOURCE));
});

test('under a page\'s head that names the provider and the symbol, the card says neither in sight and keeps its time', async () => {
  const when = (feed) => `as of ${formatAsOf(feed.asOf)}`;
  const source = (root) => root.querySelector('.foot').children.at(-1);
  // Alone, the line under the map is whole, with the time on the mark of a value that changes.
  const alone = await drawn({ 'provider-name': 'Invented' });
  assert.equal(source(alone.root).className, 'source');
  assert.equal(source(alone.root).textContent, `Invented · ${when(alone.feed)}`);
  assert.equal(seenText(source(alone.root)), `Invented · ${when(alone.feed)}`);
  assert.equal(source(alone.root).querySelector('.v').textContent, formatAsOf(alone.feed.asOf));
  // Under the head: the provider is kept for a screen reader, in its place, and the time stays in sight.
  const under = await drawn({ 'provider-name': 'Invented', 'page-says': 'symbol provider' });
  assert.equal(source(under.root).textContent, `Invented · ${when(under.feed)}`, 'read out, the line is the one it was');
  assert.equal(seenText(source(under.root)), when(under.feed));
  assert.equal(source(under.root).querySelector('.sr').textContent, 'Invented · ');
  // The table view has the same line.
  const tabled = await drawn({ 'provider-name': 'Invented', 'page-says': 'symbol provider', table: '' });
  assert.equal(seenText(source(tabled.root)), when(tabled.feed));
  // A sample provider's cards are told of the symbol alone, and keep the name with its mark in sight.
  const sample = await drawn({ 'provider-name': 'Invented (made-up numbers)', 'page-says': 'symbol' });
  assert.equal(seenText(source(sample.root)), `Invented (made-up numbers) · ${when(sample.feed)}`);
  // The symbol beside the card's name is kept by a rule of the card, so it is still in the page for a screen reader.
  const symbol = under.root.querySelector('.head').querySelector('.sub');
  assert.equal(symbol.textContent, 'QQQ');
  assert.equal(symbol.hidden, false);
  assert.ok(symbol.classList.contains('drawn'), 'a feed is drawn: the rule below applies');
  assert.match(SOURCE, /\n:host\(\[page-says~="symbol"\]\) \.head > \.sub\.drawn \{ position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset\(50%\); white-space: nowrap; \}/);
  // The Symbols page heads the card itself, as before: nothing of the line is given there.
  assert.match(SOURCE, /\n:host\(\[headed\]\) \.source \{ display: none; \}/);
  assert.ok(SOURCE.includes('\nfunction sourceLine(node, host, parts) {'), 'the card carries its own copy of the line\'s rule');
});

test('the symbol leaves the head only once a feed is drawn: loading, and with no feed to draw, the card names it in sight', async () => {
  // The one rule that takes the symbol from sight asks for a drawn feed; nothing else in the card hides it under a page's head.
  assert.equal(SOURCE.match(/\.sub\.drawn/g).length, 1);
  assert.ok(!/:host\(\[page-says[^\n]*\.sub \{/.test(SOURCE), 'no rule hides the symbol whatever the card shows');
  const inSight = (sub) => !sub.classList.contains('drawn') && !sub.classList.contains('sr') && !sub.hidden;
  const feed = JSON.parse(file('providers/demo-made-up/grid-QQQ.json'));
  const view = new SignalHeatmap();
  view.connected = true;
  try {
    // Loading: the feed has not answered yet.
    let answer;
    world.answers['invented-grid.json'] = new Promise((resolve) => { answer = resolve; });
    for (const [name, value] of Object.entries({ 'page-says': 'symbol provider', src: 'invented-grid.json', symbol: 'QQQ', panel: 'all', 'provider-name': 'Invented' })) view.setAttribute(name, value);
    const loaded = new Promise((resolve) => { view.addEventListener('ss-loaded', resolve); });
    view.connectedCallback();
    await aMoment();
    const sub = view.shadowRoot.querySelector('.head').querySelector('.sub');
    assert.equal(view.shadowRoot.querySelector('.body').textContent, 'Loading…');
    assert.equal(sub.textContent, 'QQQ');
    assert.ok(inSight(sub), 'while it loads');
    // The feed is in and drawn: the page's head says the symbol, and the card keeps it for a screen reader.
    answer(feed);
    await loaded;
    assert.equal(sub.textContent, 'QQQ');
    assert.ok(sub.classList.contains('drawn'));
    // The feed is gone (nothing published, refused, or broken: the card has no map to draw, and says why).
    delete world.answers['invented-grid.json'];
    view.refresh();
    for (let turn = 0; turn < 50 && !view.hasAttribute('empty'); turn += 1) await aMoment();
    assert.ok(view.hasAttribute('empty'), 'the card has no map');
    assert.equal(view.shadowRoot.querySelector('.grid'), null);
    assert.ok(view.shadowRoot.querySelector('.body').textContent.length > 0, 'and says what happened');
    assert.equal(sub.textContent, 'QQQ');
    assert.ok(inSight(sub), 'with no feed drawn');
    // It comes back: drawn again, the symbol is the head's to say.
    world.answers['invented-grid.json'] = feed;
    const again = new Promise((resolve) => { view.addEventListener('ss-loaded', resolve); });
    view.refresh();
    await again;
    assert.ok(sub.classList.contains('drawn'));
  } finally {
    view.disconnectedCallback();
  }
});

test('the bar\'s sentence for a screen reader and the bar\'s title are as they were', async () => {
  const { root } = await drawn();
  const says = root.querySelector('.says');
  assert.ok(says.classList.contains('sr'));
  assert.match(says.textContent, /^The heat map for QQQ has \d+ cells with a value, \d+ above zero, \d+ below and \d+ at zero; the largest gap is /);
  assert.equal(root.querySelector('.split').getAttribute('title'), says.textContent);
});
