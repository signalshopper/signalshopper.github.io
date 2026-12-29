// Historical trade performance, each fact once (src/signal-trades.js). The card is drawn whole, in the stand-in document
// of the tests, and read.
//
// What a new feed can change stands on a quiet box (.slot): the figures' numbers, the two days under the first of them,
// the numbers of the line over the chart. Words that never change have none. The table under the chart is headed by
// what it adds up and no longer by the days, which a screen reader is still given. How the trades were chosen, and
// what a return is, are folded under the first of those, closed at first; that past trades do not say what comes next
// stays in sight. A small card keeps its sentence for a screen reader only: the line over its chart says the same,
// and where the running total stands. A finger that lifts from the chart, or a scroll that starts on it, puts the
// record's own line back. No word is new.
//
// Every feed here is the repository's invented demo data, or a copy of it with trades taken off or a field left out.
// No figure is from a market. The stand-in lays nothing out, so the card draws at its own width, 640.
//
// This test is the front end's own, brought here with the script it holds. It differs from the front end's in how the
// scripts are loaded: the site's package.json does not mark .js files as modules, so they are copied into a folder that does.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { world, focus, resized } from './stand-in-document.mjs';

// A card gives its times in the reader's own time zone. Here that is Chicago's, wherever this runs.
process.env.TZ = 'America/Chicago';
const scripts = mkdtempSync(join(tmpdir(), 'each-fact-once-trades-'));
const load = (name) => import(pathToFileURL(join(scripts, name)));
cpSync(new URL('../signals/src/', import.meta.url), scripts, { recursive: true });
writeFileSync(join(scripts, 'package.json'), '{"type":"module"}');
const { readTrades } = await load('readings.js');
const { tradesRunning } = await load('feed.js');
const { plainText } = await load('emphasis.js');
const { SignalTrades } = await load('signal-trades.js');
rmSync(scripts, { recursive: true, force: true });

const text = (path) => readFileSync(new URL(`../signals/${path}`, import.meta.url), 'utf8');
const demo = (symbol) => JSON.parse(text(`providers/demo-normalized-profit/trades-${symbol}.json`));
const SPY = demo('SPY'); // 80 trades, +11.65, 5.24 below its high of +16.89
const AMD = demo('AMD'); // at its highest
// The record of GLD cut where its running total stood lowest: below zero, and the lowest it has been.
const GLD = demo('GLD');
const LOWEST = { ...GLD, trades: GLD.trades.slice(0, tradesRunning(GLD.trades).indexOf(Math.min(...tradesRunning(GLD.trades))) + 1) };
const ONE = { ...SPY, trades: SPY.trades.slice(0, 1) };
const NO_METHOD = Object.fromEntries(Object.entries(SPY).filter(([key]) => key !== 'method'));

const RETURN_IS = 'A return is a trade\'s profit over what it cost to enter, so 1.00 is one trade\'s stake. Normalized profit adds the returns up.';
const PAST = 'Past trades, real or worked out afterwards, do not say what comes next.';
const HOW = 'How the trades were chosen';

// ---- Drawing the card --------------------------------------------------------------------------------------------

const drawn = [];
afterEach(() => {
  for (const view of drawn.splice(0)) { view.connected = false; view.disconnectedCallback(); }
  world.layout = () => null;
  focus.node = null;
});

const loaded = (view) => new Promise((resolve) => view.addEventListener('ss-loaded', resolve));

async function card(feed, more = {}) {
  world.answers = { [`trades-${feed.symbol}.json`]: feed };
  world.layout = () => null;
  focus.node = null;
  const view = new SignalTrades();
  drawn.push(view);
  view.connected = true;
  for (const [name, value] of Object.entries({ src: 'trades-{symbol}.json', symbol: feed.symbol, ...more })) view.setAttribute(name, value);
  const done = loaded(view);
  view.connectedCallback();
  await done;
  return view;
}

const root = (view) => view.shadowRoot;
const css = (view) => root(view).querySelector('style').textContent;
const slots = (node) => node.querySelectorAll('.slot').map((one) => one.textContent);
/** One CSS rule's declarations, from the card's own style: the last rule of that name, which is the one that holds. */
function rule(view, selector) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const found = [...css(view).matchAll(new RegExp(`(?:^|\\n|\\})\\s*${escaped}\\s*\\{([^}]*)\\}`, 'g'))].at(-1);
  assert.ok(found, `the card's style has a rule for ${selector}`);
  return found[1].trim();
}
/** Every piece of text the card holds, but for its style: one piece for each run of text, in order. */
function pieces(node) {
  if (node.localName === 'style') return [];
  return node.childNodes.length ? node.childNodes.flatMap(pieces) : [node.textContent];
}
/** A node's words as a reader meets them, without what is kept for a screen reader alone. */
function inSight(node) {
  if (!node.childNodes.length) return node.textContent;
  return node.childNodes.map((one) => (one.classList?.contains('sr') ? '' : inSight(one))).join('');
}
/** Every rule of the card's own style, as [selector, declarations]. */
const rules = (view) => [...css(view).replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, selector, said]) => [selector.trim(), said.trim()]);
const BOX = 'background: var(--_soft); border-radius: 3px; padding: 0 3px;';
const words = (said) => said.toLowerCase().match(/[a-z][a-z']*/g) ?? [];

// ---- The mark of what can change ---------------------------------------------------------------------------------

test('the mark is the one every card has: a quiet box, no line under it, and the figures\' values have it', async () => {
  const view = await card(SPY);
  // The box is these three, and its value stays on one line, wherever it stands: one rule, the same on every card.
  assert.equal(rule(view, '.slot'), `${BOX} white-space: nowrap;`);
  // A figure's value has the same box, and is kept on one line by the figures' own piece.
  assert.equal(rule(view, '.figures .v'), BOX);
  assert.match(rules(view).find(([selector]) => selector === '.figures .v')[1], /white-space: nowrap;/);
  // A value stays on one line: a box is never broken in two ("the lowest it has been", "63 of 89", "in line").
  for (const one of root(view).querySelectorAll('.slot')) assert.equal(one.querySelector('br'), null);
  assert.equal(rules(view).filter(([selector, said]) => /\.slot\b/.test(selector) && /white-space/.test(said)).length, 1, 'no other rule lets a box break');
  // No other rule gives a box a margin or moves it, on the small card as on the full one.
  for (const [selector, said] of rules(view).filter(([selector]) => /\.slot\b/.test(selector) && selector !== '.slot')) {
    assert.doesNotMatch(said, /margin|position|inset|\b(?:top|left|right|bottom)\s*:|transform|translate|vertical-align|padding|border|text-decoration/, `${selector} leaves the box as it is`);
  }
  // And the small card's line stands where it stood: it is not moved in to make room for a box that reaches out.
  assert.deepEqual(rules(view).filter(([selector]) => selector === ':host([compact]) .read').map(([, said]) => said), ['font-size: 12px; line-height: 1.4; min-height: 34px;']);
  // A dotted line is this site's sign for "press me": the mark has no line, and nothing of it can be pressed.
  for (const selector of ['.slot', '.figures .v']) assert.doesNotMatch(rule(view, selector), /underline|text-decoration|border-bottom|cursor/);
  for (const one of root(view).querySelectorAll('.slot')) {
    assert.equal(one.localName === 'span' || one.localName === 'b', true);
    assert.equal(one.hasAttribute('tabindex') || one.hasAttribute('role') || one.hasAttribute('title') || one.hasAttribute('aria-label'), false, 'a mark tells a screen reader nothing new');
  }
});

test('the figures: each number is marked, the two days under the first too, and the words between numbers are not', async () => {
  const view = await card(SPY);
  const figs = root(view).querySelectorAll('.figures .fig');
  assert.deepEqual(figs.map((fig) => fig.querySelector('.k').textContent), ['Trades', 'Normalized profit', 'Gaining', 'Running total']);
  // The days: each on its own box, "to" between them plain.
  const days = figs[0].querySelector('.n');
  assert.equal(days.textContent, 'Feb 6, 2026 to Nov 27, 2026');
  assert.deepEqual(slots(days), ['Feb 6, 2026', 'Nov 27, 2026']);
  // A value that is one number is the box itself (by the style). A value that is words around numbers gives the box to its numbers.
  assert.deepEqual(figs.slice(0, 3).map((fig) => [fig.querySelector('.v').textContent, fig.querySelector('.v').classList.contains('worded')]),
    [['80', false], ['+11.65', false], ['56%', false]]);
  const stands = figs[3].querySelector('.v');
  assert.equal(stands.textContent, '5.24 below its high of +16.89');
  assert.equal(stands.classList.contains('worded'), true);
  assert.deepEqual(slots(stands), ['5.24', '+16.89']);
  assert.match(rule(view, '.figures .v.worded'), /background: none;.*padding: 0;/);
  // The figures are still the sentence drawn, and hidden from a screen reader, which has the sentence.
  assert.equal(root(view).querySelector('.figures').getAttribute('aria-hidden'), 'true');
  assert.equal(root(view).querySelector('.says').className, 'says sr');
  assert.equal(root(view).querySelector('.says').textContent, plainText(readTrades(SPY)));
});

test('the figures of a record at its lowest and at its highest: the standing is marked as one that can change', async () => {
  const low = root(await card(LOWEST)).querySelectorAll('.figures .fig')[3];
  assert.equal(low.querySelector('.v').textContent, '37.36 below its high of +7.69');
  assert.deepEqual(slots(low.querySelector('.v')), ['37.36', '+7.69']);
  assert.equal(low.querySelector('.n').textContent, 'the lowest it has been');
  assert.deepEqual(slots(low.querySelector('.n')), ['the lowest it has been']);
  const high = root(await card(AMD)).querySelectorAll('.figures .fig')[3].querySelector('.v');
  assert.equal(high.textContent, 'at its highest');
  assert.equal(high.classList.contains('worded'), false, 'the whole standing is on the box');
});

test('the line over the chart: the average is marked and keeps the colour of its sign', async () => {
  const read = root(await card(SPY)).querySelector('.read');
  assert.equal(read.textContent, 'Average +15% a trade');
  assert.deepEqual(slots(read), ['+15%']);
  assert.equal(read.querySelector('.slot').className, 'slot buy');
  const below = root(await card(LOWEST)).querySelector('.read');
  assert.equal(below.textContent, 'Average -40% a trade');
  assert.equal(below.querySelector('.slot').className, 'slot sell');
});

test('no mark is on the words in the chart, and none in the tables', async () => {
  const view = await card(SPY);
  assert.equal(root(view).querySelector('.chart').querySelectorAll('.slot').length, 0);
  assert.equal(root(view).querySelector('.tablewrap').querySelectorAll('.slot').length, 0);
});

// ---- The table's heading -----------------------------------------------------------------------------------------

test('the table is headed by what it adds up; the days are kept for a screen reader, in the words it had', async () => {
  const caption = root(await card(SPY)).querySelector('.tablewrap caption');
  assert.equal(inSight(caption), 'Normalized profit');
  // In one piece: a piece kept for a screen reader alone is read with a space before it, and that stood before the comma.
  assert.deepEqual(caption.children.map((one) => [one.className, one.getAttribute('aria-hidden'), one.textContent]),
    [['', 'true', 'Normalized profit'], ['sr', null, 'Normalized profit, Feb 6, 2026 to Nov 27, 2026']]);
  // The total stays: a table without it reads as unfinished.
  const total = root(await card(SPY)).querySelector('.tablewrap tr.all');
  assert.equal(total.querySelector('th').textContent, 'All trades');
  assert.equal(total.querySelectorAll('td').at(-1).textContent, '+11.65');
});

// ---- The fold ----------------------------------------------------------------------------------------------------

test('how the trades were chosen and what a return is are folded under the first, closed; what past trades do not say stays in sight', async () => {
  const view = await card(SPY);
  const foot = root(view).querySelector('.foot');
  assert.deepEqual(foot.children.map((one) => one.localName), ['details', 'p']);
  const [how, past] = foot.children;
  assert.equal(how.hasAttribute('open'), false, 'closed at first');
  assert.equal(how.firstElementChild.localName, 'summary');
  assert.equal(how.firstElementChild.textContent, HOW);
  // Under it: the method's own words, straight after their lead-in, then what a return is. Each is there once.
  assert.deepEqual(how.querySelectorAll('p').map((one) => one.textContent), [SPY.method, RETURN_IS]);
  assert.equal(past.textContent, PAST);
  assert.deepEqual(past.querySelectorAll('u').map((one) => one.textContent), ['Past trades', 'do not say']);
  const all = pieces(root(view)).join('');
  for (const once of [HOW, SPY.method, RETURN_IS, PAST]) assert.equal(all.split(once).length - 1, 1, `"${once.slice(0, 30)}…" is on the card once`);
  // No copy of the folded words is kept out of sight: shut, they are read by nobody, and open, once by everybody.
  assert.equal(foot.querySelectorAll('.sr').length, 0);
  assert.equal(foot.querySelectorAll('[aria-hidden]').length, 0);
  assert.deepEqual(root(view).querySelectorAll('.sr').filter((one) => one.textContent.includes(SPY.method) || one.textContent.includes(RETURN_IS)), []);
  // It is the one fold of fixed words: the other <details> is the list of every trade, as it was.
  assert.deepEqual(root(view).querySelectorAll('details').map((one) => one.firstElementChild.textContent), ['Every trade (80)', HOW]);
});

test('the fold is 44 pixels to tap, all of which answer, and shows a ring with the keyboard', async () => {
  const view = await card(SPY);
  const summary = rule(view, '.how summary');
  assert.match(summary, /min-height: 44px;/);
  assert.match(summary, /box-sizing: border-box;/);
  // Its room over the words is the foot's own: the foot stands 8 pixels under the list, and the fold takes those 8.
  assert.match(rule(view, '.foot'), /margin-top: 8px;/);
  assert.equal(rule(view, '.foot .how'), 'margin: -8px 0 0;');
  // Its room under the words is its own. Nothing is pulled up over it, so the whole 44 answers a tap: the line that
  // follows (what past trades do not say) begins where the fold ends.
  assert.equal(summary, 'min-height: 44px; box-sizing: border-box; line-height: 18px; padding: 13px 8px 13px 4px; margin-left: -4px; color: var(--_muted);');
  assert.doesNotMatch(summary, /margin(?!-left)/); // to the side it covers no other line
  for (const [selector, said] of rules(view).filter(([selector]) => /^\.how\b|^\.foot p$/.test(selector))) {
    assert.doesNotMatch(said, /margin(?:-top|-bottom)?:[^;]*-\d/, `${selector} pulls nothing over the fold`);
  }
  assert.match(rule(view, 'summary:focus-visible'), /outline: 2px solid var\(--_focus\);/);
  // A <summary> is opened and closed by Enter and Space by the browser itself: nothing here takes those keys from it.
  const fold = root(view).querySelector('.how');
  assert.deepEqual(Object.keys(fold.heard), []);
  assert.deepEqual(Object.keys(fold.firstElementChild.heard), []);
});

test('a feed with no method has no name for a fold: what a return is stays in sight, and nothing is written in the method\'s place', async () => {
  const foot = root(await card(NO_METHOD)).querySelector('.foot');
  assert.deepEqual(foot.children.map((one) => [one.localName, one.textContent]), [['p', RETURN_IS], ['p', PAST]]);
  assert.equal(foot.querySelector('details'), null);
  assert.doesNotMatch(foot.textContent, /How the trades were chosen|null|undefined/);
});

test('the fold stays open, and the keyboard stays on it, when the card is drawn again and when a new feed comes in', async () => {
  const view = await card(SPY);
  const fold = root(view).querySelector('.how');
  const summary = fold.firstElementChild;
  fold.setAttribute('open', '');
  summary.focus();
  // The card is another width: it draws again.
  world.layout = (node) => (node.classList?.contains('chart') ? { clientWidth: 500 } : null);
  resized();
  assert.equal(root(view).querySelector('svg').getAttribute('viewBox').split(' ')[2], '500', 'the chart was drawn again');
  assert.equal(root(view).querySelector('.how'), fold);
  assert.equal(fold.hasAttribute('open'), true);
  assert.equal(focus.node, summary);
  // The provider shows a new run: the feed is read again, with what is on screen kept until it is in.
  const next = { ...SPY, method: `${SPY.method} Second run.`, trades: SPY.trades.slice(0, 40) };
  world.answers = { 'trades-SPY.json': next };
  const done = loaded(view);
  view.renew();
  await done;
  assert.equal(root(view).querySelector('.how'), fold);
  assert.equal(fold.hasAttribute('open'), true);
  assert.equal(focus.node, summary, 'the keyboard is where it was');
  assert.equal(fold.querySelector('p').textContent, next.method, 'and the words are the new feed\'s');
  assert.equal(root(view).querySelector('details').firstElementChild.textContent, 'Every trade (40)');
  // A new feed with no method takes the fold away and leaves what a return is in sight.
  world.answers = { 'trades-SPY.json': NO_METHOD };
  const again = loaded(view);
  view.renew();
  await again;
  assert.deepEqual(root(view).querySelector('.foot').children.map((one) => one.textContent), [RETURN_IS, PAST]);
});

// ---- The small card ----------------------------------------------------------------------------------------------

test('a small card keeps its sentence for a screen reader only, and the line over its chart says what the sentence said', async () => {
  const view = await card(SPY, { compact: '' });
  const says = root(view).querySelector('.says');
  assert.equal(says.className, 'says sr');
  assert.equal(says.hidden, false);
  assert.equal(says.textContent, plainText(readTrades(SPY)));
  assert.equal(root(view).querySelector('.figures').hidden, true, 'a small card has no figures');
  const read = root(view).querySelector('.read');
  assert.equal(read.textContent, 'SPY · 80 trades · 56% gained · normalized profit +11.65 · 5.24 below its high of +16.89');
  assert.deepEqual(slots(read), ['80', '56%', '+11.65', '5.24', '+16.89']);
  // Whose record it is: the sentence began with the symbol, so the line does, for the eye. A page that has named it is not told again.
  const named = read.querySelector('.named');
  assert.equal(named.getAttribute('aria-hidden'), 'true');
  assert.equal(named.textContent, 'SPY · ');
  assert.equal(read.children.indexOf(named), 0);
  const headed = root(await card(SPY, { compact: '', headed: '' })).querySelector('.read');
  assert.equal(headed.querySelector('.named'), null);
  assert.equal(headed.textContent, '80 trades · 56% gained · normalized profit +11.65 · 5.24 below its high of +16.89');
  // What the line gained is for the eye: a screen reader has it from the sentence, and is given the line as it was.
  const added = read.querySelector('.stands');
  assert.equal(added.getAttribute('aria-hidden'), 'true');
  assert.equal(added.textContent, ' · 5.24 below its high of +16.89');
  assert.equal(read.childNodes.filter((one) => one !== added && one !== named).map((one) => one.textContent).join(''), '80 trades · 56% gained · normalized profit +11.65');
  // Every number of the sentence is in the line, but for the days: the chart's two ends give those, without the year.
  const numbers = (said) => said.match(/[+-]?\d+(\.\d+)?%?/g);
  const sentence = plainText(readTrades(SPY)).replace(/from Feb 6, 2026 to Nov 27, 2026/, '');
  for (const number of numbers(sentence)) assert.ok(read.textContent.includes(number), `the line gives ${number}`);
  // The sentence is before the line, as it was, so a screen reader is told in the same order.
  const body = says.parentNode.children;
  assert.ok(body.indexOf(says) < body.indexOf(read));
});

test('a small card says where the running total stands in the sentence\'s own words', async () => {
  const low = root(await card(LOWEST, { compact: '' })).querySelector('.read');
  assert.equal(low.textContent, 'GLD · 75 trades · 35% gained · normalized profit -29.67 · 37.36 below its high of +7.69, the lowest it has been');
  assert.deepEqual(slots(low), ['75', '35%', '-29.67', '37.36', '+7.69', 'the lowest it has been']);
  assert.equal(low.querySelector('b.slot').className, 'slot sell');
  const high = root(await card(AMD, { compact: '' })).querySelector('.read');
  assert.equal(high.textContent, 'AMD · 80 trades · 75% gained · normalized profit +53.48 · running total at its highest');
  assert.deepEqual(slots(high), ['80', '75%', '+53.48', 'at its highest']);
  // No word of either line is one the card did not already say: in its sentence, or in the line as it was.
  for (const [feed, line] of [[LOWEST, low], [AMD, high], [SPY, root(await card(SPY, { compact: '' })).querySelector('.read')]]) {
    // The symbol is the sentence's first word ("SPY's 80 trades ..."): the line gives it bare.
    assert.ok(plainText(readTrades(feed)).startsWith(`${feed.symbol}'s `), 'the sentence names the symbol first');
    const had = new Set(words(`${feed.symbol} ${plainText(readTrades(feed))} trades gained normalized profit`));
    for (const word of words(line.textContent)) assert.ok(had.has(word), `"${word}" is a word the card had`);
  }
});

test('a small card with one trade keeps its short sentence on show, and its line is as it was', async () => {
  const view = await card(ONE, { compact: '' });
  assert.equal(root(view).querySelector('.says').className, 'says');
  assert.equal(root(view).querySelector('.says').textContent, plainText(readTrades(ONE)));
  const read = root(view).querySelector('.read');
  assert.equal(read.textContent, '1 trade · 0% gained · normalized profit -1.57');
  assert.equal(read.querySelector('.stands'), null);
});

// ---- A finger on the chart ---------------------------------------------------------------------------------------

test('a finger that lifts, and a scroll that starts on the chart, put the record\'s own line back', async () => {
  for (const more of [{}, { compact: '' }]) {
    const view = await card(SPY, more);
    const chart = root(view).querySelector('.chart');
    const read = root(view).querySelector('.read');
    const own = read.textContent;
    for (const type of ['pointerleave', 'pointercancel']) {
      // One trade is read (by the keyboard here: the stand-in has no places to point at).
      chart.dispatchEvent(Object.assign(new Event('keydown'), { key: 'ArrowLeft' }));
      assert.match(read.textContent, /^Nov 27: /, 'a trade is being read');
      chart.dispatchEvent(Object.assign(new Event(type), { pointerType: 'touch' }));
      assert.equal(read.textContent, own, `${type} of a finger puts the line back`);
    }
    // A mouse that leaves does so too, as it did.
    chart.dispatchEvent(Object.assign(new Event('keydown'), { key: 'ArrowLeft' }));
    chart.dispatchEvent(Object.assign(new Event('pointerleave'), { pointerType: 'mouse' }));
    assert.equal(read.textContent, own);
  }
  // Nothing waits for a tap elsewhere on the page any more.
  assert.doesNotMatch(text('src/signal-trades.js'), /document\.(add|remove)EventListener/);
});

test('a trade being read has its two sums marked, and its note still ends the reading', async () => {
  const noted = { ...SPY, trades: SPY.trades.map((trade, at) => (at === SPY.trades.length - 1 ? { ...trade, note: 'thin market at close: one quote, four contracts' } : trade)) };
  const view = await card(noted);
  const read = root(view).querySelector('.read');
  root(view).querySelector('.chart').dispatchEvent(Object.assign(new Event('keydown'), { key: 'ArrowLeft' }));
  assert.match(read.textContent, / · total \+11\.65 · thin market at close: one quote, four contracts$/);
  assert.equal(slots(read).length, 2);
  assert.equal(slots(read)[1], '+11.65');
  // By month: the month's sum.
  const months = await card(SPY, { by: 'month' });
  root(months).querySelector('.chart').dispatchEvent(Object.assign(new Event('keydown'), { key: 'ArrowLeft' }));
  assert.match(root(months).querySelector('.read').textContent, /^Nov 2026: \d+ trades closed · /);
  assert.equal(slots(root(months).querySelector('.read')).length, 1);
});

// ---- No word is new, and the file stands beside an older one -----------------------------------------------------

test('no word in sight on the card is new', async () => {
  // Every word the card showed before: its head, its sentence and figures, its line, its tables and its foot.
  const before = new Set(words([
    'Historical trade performance', "The signal's record: each trade's return, added up as the trades close", 'By trade By month',
    plainText(readTrades(SPY)), plainText(readTrades(LOWEST)), plainText(readTrades(AMD)),
    'Trades Normalized profit Gaining Running total Average a trade', 'Bought Sold Total Trades Gained Calls Puts All trades Every trade',
    RETURN_IS, `${HOW}: ${SPY.method}`, PAST, 'SPY GLD AMD as of Dec PM CST Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov',
  ].join(' ')));
  for (const [feed, more] of [[SPY, {}], [LOWEST, {}], [AMD, {}], [SPY, { compact: '' }], [LOWEST, { compact: '' }], [AMD, { compact: '' }]]) {
    const view = await card(feed, more);
    const shown = pieces(root(view)).join(' ');
    for (const word of words(shown)) assert.ok(before.has(word), `"${word}" was on the card before`);
  }
});

test('the file takes nothing from its neighbours that it did not take before, and gives what it gave', () => {
  const source = text('src/signal-trades.js');
  const imports = [...source.matchAll(/^import \{([^}]*)\} from '(\.\/[\w-]+\.js)';$/gm)].map(([, names, from]) => [from, names.split(',').map((name) => name.trim()).sort()]);
  assert.deepEqual(Object.fromEntries(imports), {
    './feed.js': ['formatAsOf', 'loadTrades', 'longDate', 'refreshDelay', 'shortDate', 'tradeNotes', 'tradeReturn', 'tradesByMonth', 'tradesRunning', 'tradesSummary'].sort(),
    './model-line.js': ['drawModelLine'],
    './source.js': ['RENEW_RETRY_MS', 'pushed', 'resolveSource'].sort(),
    './styles.js': ['BASE_CSS', 'el', 'errorBlock', 'marked', 'refreshIssue', 'say'].sort(),
    './kinds.js': ['kindName', 'kindWhat'],
    './readings.js': ['gainText', 'plural', 'priceText', 'readTrades', 'sumText'].sort(),
    './figures.js': ['FIGURES_CSS', 'drawFigures', 'tradesFigures'].sort(),
    './chart.js': ['DAY', 'csvCell', 'day', 'dateRoom', 'monthText', 'monthsBetween', 'px', 'stamper', 'svg', 'ticks'].sort(),
  });
  assert.deepEqual([...source.matchAll(/^export (?:class|function|const) (\w+)/gm)].map(([, name]) => name), ['SignalTrades']);
});

// ---- Small marks -------------------------------------------------------------------------------------------------

test('the keyboard\'s ring on the fold stays inside its own room, off the line above', async () => {
  const styles = rules(await card(SPY));
  assert.deepEqual(styles.filter(([selector]) => selector === '.how summary:focus-visible'), [['.how summary:focus-visible', 'outline-offset: -2px;']]);
  // The ring is 2px and lies inside: 4px at the left keep it off the triangle, and the margin gives them back to the words.
  const [, room, back] = styles.find(([selector]) => selector === '.how summary')[1].match(/padding: 13px 8px 13px (\d+)px; margin-left: -(\d+)px;/).map(Number);
  assert.ok(room > 2);
  assert.equal(room, back, 'no word moves');
  assert.ok(styles.findIndex(([selector]) => selector === '.how summary:focus-visible') > styles.findIndex(([selector]) => selector === 'summary:focus-visible'));
});

test('on the small card the comma after a value stands close to it, with no word changed', async () => {
  const view = await card(LOWEST, { compact: '' });
  const stands = root(view).querySelector('.read .stands');
  assert.equal(stands.textContent, ' · 37.36 below its high of +7.69, the lowest it has been');
  assert.deepEqual(stands.querySelectorAll('.stop').map((one) => one.textContent), [',']);
  assert.ok(rules(view).some(([selector, said]) => selector === '.stop' && said === 'margin-left: -3px;'));
});
