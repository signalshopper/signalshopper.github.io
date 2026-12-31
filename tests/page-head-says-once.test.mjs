// On the Providers page the head of the page names the provider and the symbol, in its two pickers. Until December 2026
// each card under it said both again, in the line under its name: "SPY · Acme · as of Dec 15, 2026, 3:00 PM CST".
//
// The page now tells each card what its head says ("page-says", src/app.js), and a card that is told keeps those words
// out of sight, in their place, for a screen reader: the line's words, read out, are the ones it had, in their order.
// The time stays in sight on every card. The run line over the cards says when the run was put up, and a card's "as of"
// is the moment its figures are of: they are two facts, so no card gives its own up.
//
// A card that stands alone (on another site, on the Symbols page, as a small card on My Signals) is told nothing and
// says all of it, as before. A sample provider's name is not said whole by the picker, which leaves out its
// "(made-up numbers)", so its cards keep the name, with that mark, in sight.
//
// This is the Top 10, the Contract history and the Symbol notes; the Heat map has a test of its own. The five chart
// cards (Dealer gamma, Probability zones, Historical trade performance, Expected move, Model health) follow the same
// rule and are at the end. Model health has the day of its newest reading beside its badge, and no time in this line.
//
// The real views are drawn in the stand-in for a browser's document, from invented feeds.
//
// This test is the front end's own, brought here with the script it holds. It differs from the front end's in how the
// scripts are loaded: the site's package.json does not mark .js files as modules, so they are copied into a folder that does.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { world } from './stand-in-document.mjs';

const scripts = mkdtempSync(join(tmpdir(), 'page-head-says-once-'));
const load = (name) => import(pathToFileURL(join(scripts, name)));
cpSync(new URL('../signals/src/', import.meta.url), scripts, { recursive: true });
writeFileSync(join(scripts, 'package.json'), '{"type":"module"}');
const { SignalTop10 } = await load('signal-top10.js');
const { SignalContracts } = await load('signal-contracts.js');
const { SignalNotes } = await load('signal-notes.js');
const { formatAsOf } = await load('feed.js');
const { providerLabel } = await load('page-states.js');
const charts = Object.fromEntries(await Promise.all(['moves', 'zones', 'profile', 'trades', 'health'].map(async (key) => [key, await load(`signal-${key}.js`)])));
rmSync(scripts, { recursive: true, force: true });

const text = (path) => readFileSync(new URL(`../signals/${path}`, import.meta.url), 'utf8');
const APP = text('src/app.js');
const AS_OF = '2026-12-15T21:00:00Z';
const WHEN = formatAsOf(AS_OF);

const item = (i) => ({ symbol: `AB${i}`, type: 'put', expiry: '2027-01-15', strike: 100 + i, market: 2, model: 2.5, edge: 0.4 - i / 100 });
const ranked = (side) => ({ format: 'signalshopper.ranked/1', provider: 'invented', side, asOf: AS_OF, items: [0, 1, 2].map(item) });
const contracts = { format: 'signalshopper.contracts/1', symbol: 'INVA', asOf: AS_OF, contracts: [{ type: 'call', strike: 100, expiry: '2027-01-15', points: [{ time: '2026-12-14', market: 2, model: 3 }, { time: '2026-12-15', market: 3.5, model: 3 }] }] };
const notes = { format: 'signalshopper.notes/1', symbol: 'INVA', asOf: AS_OF, notes: [{ at: '2026-12-14T15:00:00Z', text: 'An invented note.' }, { at: '2026-12-10T15:00:00Z', text: 'Another invented note.' }] };

const CARDS = {
  'Top 10': { make: () => new SignalTop10(), set: { src: 'ranked-{side}.json', 'provider-name': 'Invented', side: 'both' }, whole: `Invented · as of ${WHEN}`, bySymbol: false },
  'Contract history': { make: () => new SignalContracts(), set: { src: 'contracts-{symbol}.json', 'provider-name': 'Invented', symbol: 'INVA' }, whole: `INVA · Invented · as of ${WHEN}`, bySymbol: true },
  'Symbol notes': { make: () => new SignalNotes(), set: { src: 'notes-{symbol}.json', 'provider-name': 'Invented', symbol: 'INVA' }, whole: `INVA · Invented · as of ${WHEN}`, bySymbol: true },
};

const drawn = [];
afterEach(() => { for (const view of drawn.splice(0)) { view.connected = false; view.disconnectedCallback(); } });

async function draw(name, more = {}, symbol = 'INVA') {
  world.answers = { 'ranked-buy.json': ranked('buy'), 'ranked-sell.json': ranked('sell'), 'contracts-INVA.json': { ...contracts, symbol }, 'notes-INVA.json': { ...notes, symbol } };
  const view = CARDS[name].make();
  drawn.push(view);
  // What the page says is set before the card is pointed, as the page does it.
  const { 'page-says': says, ...rest } = more;
  for (const [key, value] of Object.entries({ ...(says === undefined ? {} : { 'page-says': says }), ...CARDS[name].set, ...rest })) view.setAttribute(key, value);
  const loaded = new Promise((resolve) => { view.addEventListener('ss-loaded', resolve); });
  view.connected = true;
  view.connectedCallback();
  await loaded;
  return view.shadowRoot;
}

// What is in sight: a node's words without those kept for a screen reader alone.
const seen = (node) => (node.classList?.contains('sr') ? '' : node.childNodes?.length ? node.childNodes.map(seen).join('') : node.textContent);
const line = (root) => root.querySelector('.head').querySelector('.sub');

test('a card that stands alone says the symbol, the provider and the time in sight, as before', async () => {
  for (const name of Object.keys(CARDS)) {
    const sub = line(await draw(name));
    assert.equal(sub.textContent, CARDS[name].whole, name);
    assert.equal(seen(sub), CARDS[name].whole, name);
    assert.equal(sub.querySelector('.sr'), null, `${name}: nothing is kept out of sight`);
    assert.equal(sub.className, 'sub');
  }
});

test('under a head that names the provider and the symbol, a card says neither in sight, and keeps its time', async () => {
  for (const name of Object.keys(CARDS)) {
    const sub = line(await draw(name, { 'page-says': 'symbol provider' }));
    assert.equal(seen(sub), `as of ${WHEN}`, name);
    // A screen reader is read the line it was read, in the same order: nothing of it is taken away or hidden from it.
    assert.equal(sub.textContent, CARDS[name].whole, name);
    const kept = sub.querySelector('.sr');
    assert.equal(kept.textContent, CARDS[name].whole.replace(`as of ${WHEN}`, ''), name);
    assert.equal(kept.getAttribute('aria-hidden'), null);
    assert.equal(kept.hidden, false);
    assert.equal(sub.children.indexOf(kept), 0, `${name}: the kept words come first, as they did`);
    assert.equal(sub.className, 'sub', `${name}: the line itself stays in sight`);
  }
});

test('the time is a value a new feed changes, and carries the soft slot; "as of" is plain', async () => {
  for (const name of Object.keys(CARDS)) {
    for (const says of [{}, { 'page-says': 'symbol provider' }]) {
      const root = await draw(name, says);
      const marks = line(root).querySelectorAll('.v');
      assert.equal(marks.length, 1, name);
      assert.equal(marks[0].textContent, WHEN, name);
      for (const attribute of ['tabindex', 'role', 'title', 'aria-label']) assert.equal(marks[0].getAttribute(attribute), null);
    }
    const rule = text(`src/${{ 'Top 10': 'signal-top10', 'Contract history': 'signal-contracts', 'Symbol notes': 'signal-notes' }[name]}.js`).match(/\n\.sub \.v \{([^}]*)\}/)[1];
    assert.match(rule, /background: var\(--_soft\); border-radius: 3px; padding: 0 3px;/, name);
    assert.ok(!/underline|cursor|outline/.test(rule), name);
  }
});

test('the time\'s slot is one box: it goes to the next line whole, and is never cut in two', async () => {
  // At 375, under a sample provider's long name, the time broke after its day ("Dec 15," and then the rest) and its
  // slot stood as two boxes, one at the end of a line and one at the start of the next. The line itself still breaks,
  // between its parts: only the value holds together.
  for (const [name, file] of [['Top 10', 'signal-top10'], ['Contract history', 'signal-contracts'], ['Symbol notes', 'signal-notes']]) {
    const source = text(`src/${file}.js`);
    const rule = source.match(/\n\.sub \.v \{([^}]*)\}/)[1];
    assert.match(rule, /(?:^|;) *white-space: nowrap;/, name);
    assert.ok(!/overflow|ellipsis|max-width/.test(rule), `${name}: nothing of the value is cut away`);
    // The line that holds it may break, so a narrow card does not scroll sideways for it.
    assert.ok(!/\n\.sub \{[^}]*white-space/.test(source), name);
    assert.ok(!/\n\.sub \{[^}]*white-space/.test(text('src/styles.js')));
    // The value is one piece of text in one element, with the sample's long name before it.
    const mark = line(await draw(name, { 'page-says': 'symbol', 'provider-name': 'Invented pricing provider (made-up numbers)' })).querySelector('.v');
    assert.equal(mark.textContent, WHEN, name);
    assert.equal(mark.children.length, 0, name);
  }
});

test('a head that names the symbol and not the provider leaves the provider in sight: a sample keeps its mark', async () => {
  for (const name of ['Contract history', 'Symbol notes']) {
    const root = await draw(name, { 'page-says': 'symbol', 'provider-name': 'Invented (made-up numbers)' });
    const sub = line(root);
    assert.equal(seen(sub), `Invented (made-up numbers) · as of ${WHEN}`, name);
    assert.equal(sub.textContent, `INVA · Invented (made-up numbers) · as of ${WHEN}`, name);
  }
  // The top list has no symbol of its own: told nothing of the provider, it says its line whole.
  const sub = line(await draw('Top 10', { 'page-says': 'symbol', 'provider-name': 'Invented (made-up numbers)' }));
  assert.equal(seen(sub), `Invented (made-up numbers) · as of ${WHEN}`);
});

test('a head that names the provider and not the symbol leaves the symbol in sight, with one dot before the time', async () => {
  const sub = line(await draw('Symbol notes', { 'page-says': 'provider' }));
  assert.equal(seen(sub), `INVA · as of ${WHEN}`);
  assert.equal(sub.textContent, `INVA · Invented · as of ${WHEN}`);
});

test('a feed that gives no time leaves nothing in sight under such a head, takes no room, and is still read', async () => {
  world.answers = {};
  const view = CARDS['Symbol notes'].make();
  drawn.push(view);
  world.answers['notes-INVA.json'] = { ...notes, asOf: undefined };
  for (const [key, value] of Object.entries({ 'page-says': 'symbol provider', ...CARDS['Symbol notes'].set })) view.setAttribute(key, value);
  const loaded = new Promise((resolve) => { view.addEventListener('ss-loaded', resolve); });
  view.connected = true;
  view.connectedCallback();
  await loaded;
  const sub = line(view.shadowRoot);
  assert.equal(sub.textContent, 'INVA · Invented');
  assert.equal(seen(sub), '');
  assert.equal(sub.className, 'sub sr');
});

test('the Contract history says whose it is and as of when once in sight under a page\'s head: in its first line', async () => {
  const foot = (root) => root.querySelector('.foot').children.at(-1);
  const alone = await draw('Contract history');
  assert.equal(foot(alone).textContent, `Invented · as of ${WHEN}`);
  assert.equal(seen(foot(alone)), `Invented · as of ${WHEN}`, 'alone, the line under the chart is as it was');
  const under = await draw('Contract history', { 'page-says': 'symbol provider' });
  assert.equal(foot(under).textContent, `Invented · as of ${WHEN}`, 'a screen reader is read it in its place');
  assert.equal(seen(foot(under)), '');
  assert.equal(seen(line(under)), `as of ${WHEN}`, 'and the first line has the time in sight');
});

test('the Providers page tells each card before it points it, and says nothing of the time', () => {
  // The rule, taken from the page's script and run: it reads only the provider and whether the symbol's picker is on show.
  const rule = APP.match(/\nfunction pageSays\(provider, symbolPicked\) \{\n[\s\S]*?\n\}\n/)[0];
  const pageSays = new Function('providerLabel', `${rule}; return pageSays;`)(providerLabel);
  const house = { id: 'house', name: 'House' };
  const sample = { id: 'demo', name: 'Demo (made-up numbers)', sample: true };
  assert.equal(pageSays(house, true), 'symbol provider');
  assert.equal(pageSays(house, false), 'provider');
  assert.equal(pageSays({ id: 'mine', name: 'My feed', custom: true }, true), 'symbol provider');
  // The picker writes a sample's name without its mark, so the cards keep the name whole.
  assert.equal(providerLabel(sample), 'Demo');
  assert.equal(pageSays(sample, true), 'symbol');
  assert.equal(pageSays(sample, false), '');
  assert.ok(!/time|asOf|as of/.test(rule));
  // Each card is told just before it is pointed: a card reads what it was told when it draws its feed.
  for (const told of [
    /tellSaid\(view, provider, true\);\n\s+point\(view, provider, provider\[key\]\);/,
    /tellSaid\(ui\.top10, provider, false\);[^\n]*\n\s+point\(ui\.top10, provider, provider\.ranked\);/,
    /tellSaid\(ui\.heatmap, provider, true\);\n\s+point\(ui\.heatmap, provider, provider\.grid\);/,
    /tellSaid\(ui\.contracts, provider, true\);\n\s+point\(ui\.contracts, provider, provider\.contracts\);/,
  ]) assert.match(APP, told);
  // With nothing to say the mark is taken off, so a card that was under a named provider is not left told.
  assert.match(APP, /if \(says\) view\.setAttribute\('page-says', says\);\n\s+else view\.removeAttribute\('page-says'\);/);
});

test('no other page tells a card: the Symbols page heads its panels itself, and My Signals\' small cards stand alone', () => {
  for (const file of ['src/symbol-page.js', 'src/embed.js', 'src/watch.js']) assert.ok(!text(file).includes('page-says'), file);
});

test('the page\'s script names nothing new from another file, so it is safe beside an older one', () => {
  const imports = (source) => [...source.matchAll(/^import (?:\{([^}]*)\} from )?'(\.\/[^']+)';$/gm)].map(([, names, from]) => `${from}: ${(names || '').split(',').map((one) => one.trim()).filter(Boolean).sort().join(' ')}`);
  for (const file of ['src/signal-top10.js', 'src/signal-contracts.js', 'src/signal-notes.js']) {
    const source = text(file);
    assert.ok(source.includes('\nfunction sourceLine(node, host, parts) {'), `${file} carries its own copy of the line's rule`);
    assert.ok(!/import \{[^}]*sourceLine/.test(source), file);
    assert.ok(imports(source).length > 0);
  }
  assert.ok(!/^export /m.test(APP), 'the page\'s script gives nothing out');
});

// ---- The five chart cards ----------------------------------------------------------------------------------------

const CHARTS = {
  'Expected move': ['moves', 'demo-expected-move/moves-SPY.json'],
  'Probability zones': ['zones', 'demo-probability-zones/zones-SPY.json'],
  'Dealer gamma': ['profile', 'demo-dealer-gamma/profile-SPY.json'],
  'Historical trade performance': ['trades', 'demo-normalized-profit/trades-SPY.json'],
  'Model health': ['health', 'demo-symbol-health/health-SPY.json'],
};

async function chart(name, more = {}, change = () => {}) {
  const [key, path] = CHARTS[name];
  const feed = JSON.parse(text(`providers/${path}`));
  change(feed);
  world.answers = { 'chart-SPY.json': feed };
  const made = Object.values(charts[key]).find((one) => typeof one === 'function' && /^Signal/.test(one.name));
  const view = new made();
  drawn.push(view);
  for (const [attribute, value] of Object.entries({ ...more, src: 'chart-{symbol}.json', 'provider-name': 'Invented', symbol: 'SPY' })) view.setAttribute(attribute, value);
  const loaded = new Promise((resolve) => { view.addEventListener('ss-loaded', resolve); });
  view.connected = true;
  view.connectedCallback();
  await loaded;
  return { view, sub: line(view.shadowRoot), time: name === 'Model health' ? '' : `as of ${formatAsOf(feed.asOf)}` };
}
const joined = (...parts) => parts.filter(Boolean).join(' · ');

test('a chart card that stands alone says the symbol and the provider in sight, as before', async () => {
  for (const name of Object.keys(CHARTS)) {
    const { sub, time } = await chart(name);
    assert.equal(seen(sub), joined('SPY', 'Invented', time), name);
    assert.equal(sub.querySelector('.sr'), null, name);
  }
});

test('under a head that names both, a chart card says neither in sight, and a screen reader is read the same line', async () => {
  for (const name of Object.keys(CHARTS)) {
    const { sub, time } = await chart(name, { 'page-says': 'symbol provider' });
    assert.equal(seen(sub), time, name);
    assert.equal(sub.textContent, joined('SPY', 'Invented', time), name);
    // A line with nothing left in sight takes no room.
    assert.equal(sub.className, time ? 'sub' : 'sub sr', name);
    // The time stands on the cards' one mark for what a new feed changes, and nothing else in the line does.
    assert.deepEqual(sub.querySelectorAll('.v').map((mark) => `as of ${mark.textContent}`), time ? [time] : [], name);
  }
});

// The page names the requested spelling. A card can hide only that exact spelling.
for (const name of ['Contract history', 'Symbol notes', ...Object.keys(CHARTS)]) {
  const requested = CHARTS[name] ? 'SPY' : 'INVA';
  const lower = requested.toLowerCase();
  for (const symbol of [requested, lower, requested[0] + lower.slice(1), 'OTHER']) {
    test(`${name} with ${requested} in the heading and ${symbol} in the feed`, async () => {
      const says = { 'page-says': 'symbol provider' };
      const { sub, time } = CHARTS[name]
        ? await chart(name, says, (feed) => { feed.symbol = symbol; })
        : { sub: line(await draw(name, says, symbol)), time: `as of ${WHEN}` };
      const visible = joined(symbol === requested ? '' : symbol, time);
      assert.equal(seen(sub), visible);
      assert.equal(sub.textContent, joined(symbol, 'Invented', time));
      assert.equal(sub.className, visible ? 'sub' : 'sub sr');
    });
  }
}

test('every card that is told says in its own head remarks that it can be', () => {
  for (const file of ['top10', 'contracts', 'heatmap', 'notes', ...Object.values(CHARTS).map(([key]) => key)]) {
    const source = text(`src/signal-${file}.js`);
    assert.match(source.slice(0, source.indexOf('\nimport ')), /^\/\/   page-says +what the page's own head names for this view, set by the page before it points the view at a/m, file);
  }
});

test('under a head that names the symbol alone, a chart card keeps the provider, so a sample keeps its mark', async () => {
  for (const name of Object.keys(CHARTS)) {
    const { sub, time } = await chart(name, { 'page-says': 'symbol' });
    assert.equal(seen(sub), joined('Invented', time), name);
    assert.equal(sub.textContent, joined('SPY', 'Invented', time), name);
  }
});

test('a chart card that is loading, or whose feed fails, names its symbol in sight, whatever the head says', async () => {
  for (const name of Object.keys(CHARTS)) {
    // The first feed gives no time, so nothing of the line was in sight.
    const { view, sub } = await chart(name, { 'page-says': 'symbol provider' }, (feed) => { delete feed.asOf; });
    assert.equal(seen(sub), '', name);
    assert.equal(sub.className, 'sub sr', name);
    world.answers = {};
    const failed = new Promise((resolve) => { setTimeout(resolve, 20); });
    view.setAttribute('symbol', 'NONE');
    view.attributeChangedCallback?.('symbol', 'SPY', 'NONE');
    await failed;
    assert.equal(seen(sub), 'NONE', name);
    assert.equal(sub.className, 'sub', name);
  }
});

test('every card that is told carries the one rule, the same to the letter', () => {
  const rule = (file) => text(`src/signal-${file}.js`).match(/\nfunction sourceLine\(node, host, parts\) \{\n[\s\S]*?\n\}\n/)?.[0];
  const one = rule('notes');
  assert.ok(one);
  for (const file of ['top10', 'contracts', 'heatmap', ...Object.values(CHARTS).map(([key]) => key)]) assert.equal(rule(file), one, file);
  // The mark of the time is one box here too. Model health has no time in this line.
  for (const file of ['moves', 'zones', 'profile', 'trades']) assert.match(text(`src/signal-${file}.js`), /\n\.sub \.v \{[^}]*white-space: nowrap;/, file);
});
