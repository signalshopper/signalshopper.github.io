// Dealer gamma profile, each fact once (src/signal-profile.js). The card is drawn whole, in the stand-in document of the
// tests, and read.
//
// What a new feed can change stands on a quiet box (.slot): the figures' values, the numbers of the lines over the
// chart and of the levels under it. Words that never change have none, and no value is underlined. What each move and
// the nearest expiry say is a name and one line, with no frame of its own. The key names its four marks and no longer
// repeats the two ranges, which a screen reader is still given. A small card keeps its sentence for a screen reader
// only, where the card shows all it said: the feed says what the value's sign means, and a level the provider marks
// stands where the value changes sign. Its first line, over the chart, then says whose values these are and the value
// at the last price. A finger that lifts from the chart, or a scroll that starts on it, puts the line at rest back. No
// word is new.
//
// Every feed here is the repository's invented demo data, or a copy of it with a field left out or a number changed.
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
import { world, focus } from './stand-in-document.mjs';

// A card gives its times in the reader's own time zone. Here that is Chicago's, wherever this runs.
process.env.TZ = 'America/Chicago';
const scripts = mkdtempSync(join(tmpdir(), 'each-fact-once-profile-'));
const load = (name) => import(pathToFileURL(join(scripts, name)));
cpSync(new URL('../signals/src/', import.meta.url), scripts, { recursive: true });
writeFileSync(join(scripts, 'package.json'), '{"type":"module"}');
const { readProfile } = await load('readings.js');
const { plainText } = await load('emphasis.js');
const { SignalProfile } = await load('signal-profile.js');
rmSync(scripts, { recursive: true, force: true });

const text = (path) => readFileSync(new URL(`../signals/${path}`, import.meta.url), 'utf8');
const demo = (symbol) => JSON.parse(text(`providers/demo-dealer-gamma/profile-${symbol}.json`));
const copy = (feed) => JSON.parse(JSON.stringify(feed));
const SPY = demo('SPY'); // +667 $M at 590.42, changes sign between 580 and 585; Zero GEX 583.5; two moves; rolling off
const NVDA = demo('NVDA'); // dealers short gamma: the value at the last price is below zero
// Only the last price is marked: no level stands where the value changes sign.
const BARE = { ...copy(SPY), markers: SPY.markers.filter((marker) => marker.kind === 'last') };
// And the feed says nothing of what a sign means, of moves, of expiries or of how it was worked out.
const PLAIN = Object.fromEntries(Object.entries(BARE).filter(([key]) => !['legend', 'method', 'expectedMove', 'forecastMove', 'byExpiry'].includes(key)));
// Every value above zero: it never changes sign.
const STAYS = { ...copy(BARE), points: SPY.points.map((point) => ({ ...point, value: Math.abs(point.value) + 5 })) };
// The last price is outside the levels: the sentence is short and stays.
const OUTSIDE = { ...copy(SPY), markers: SPY.markers.map((marker) => (marker.kind === 'last' ? { ...marker, level: 700 } : marker)) };

// ---- Drawing the card --------------------------------------------------------------------------------------------

const drawn = [];
afterEach(() => {
  for (const view of drawn.splice(0)) { view.connected = false; view.disconnectedCallback(); }
  world.layout = () => null;
  focus.node = null;
});

async function card(feed, more = {}) {
  world.answers = { [`profile-${feed.symbol}.json`]: feed };
  world.layout = () => null;
  focus.node = null;
  const view = new SignalProfile();
  drawn.push(view);
  view.connected = true;
  for (const [name, value] of Object.entries({ src: 'profile-{symbol}.json', symbol: feed.symbol, ...more })) view.setAttribute(name, value);
  const done = new Promise((resolve) => view.addEventListener('ss-loaded', resolve));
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
/** A node's words as a reader sees them: without what is kept for a screen reader alone. */
function inSight(node) {
  if (!node.childNodes.length) return node.textContent;
  return node.childNodes.map((one) => (one.classList?.contains('sr') ? '' : inSight(one))).join('');
}
/** A node's words as a screen reader is given them: without what is for the eye alone. */
function told(node) {
  if (!node.childNodes.length) return node.textContent;
  return node.childNodes.map((one) => (one.getAttribute?.('aria-hidden') === 'true' ? '' : told(one))).join('');
}
/** Every rule of the card's own style, as [selector, declarations]. */
const rules = (view) => [...css(view).replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, selector, said]) => [selector.trim(), said.trim()]);
const BOX = 'background: var(--_soft); border-radius: 3px; padding: 0 3px;';
const words = (said) => said.toLowerCase().match(/[a-z][a-z']*/g) ?? [];
const facts = (view) => root(view).querySelectorAll('.facts .fact');
const levels = (view) => root(view).querySelector('.levels');

// ---- The mark of what can change ---------------------------------------------------------------------------------

test('the mark is the one every card has: a quiet box with no line under it, and the figures\' values have it', async () => {
  const view = await card(SPY);
  // The box is these three, and its value stays on one line, wherever it stands: one rule, the same on every card.
  assert.equal(rule(view, '.slot'), `${BOX} white-space: nowrap;`);
  // A figure's value has the same box, and is kept on one line by the figures' own piece.
  assert.equal(rule(view, '.figures .v'), BOX);
  assert.match(rules(view).find(([selector]) => selector === '.figures .v')[1], /white-space: nowrap;/);
  // A value stays on one line: a box is never broken in two ("the lowest it has been", "63 of 89", "in line").
  for (const one of root(view).querySelectorAll('.slot')) assert.equal(one.querySelector('br'), null);
  assert.equal(rules(view).filter(([selector, said]) => /\.slot\b/.test(selector) && /white-space/.test(said)).length, 1, 'no other rule lets a box break');
  // No other rule gives a box a margin or moves it: two values side by side are two boxes with the card between them.
  for (const [selector, said] of rules(view).filter(([selector]) => /\.slot\b/.test(selector) && selector !== '.slot')) {
    assert.doesNotMatch(said, /margin|position|inset|\b(?:top|left|right|bottom)\s*:|transform|translate|vertical-align|padding|border|text-decoration/, `${selector} leaves the box as it is`);
  }
  // A dotted line is this site's sign for "press me": the mark has no line, and nothing of it can be pressed.
  for (const selector of ['.slot', '.figures .v']) assert.doesNotMatch(rule(view, selector), /underline|text-decoration|border-bottom|cursor/);
  const marks = root(view).querySelectorAll('.slot');
  assert.ok(marks.length > 10);
  for (const one of marks) {
    assert.ok(one.localName === 'span' || one.localName === 'b');
    assert.equal(one.hasAttribute('tabindex') || one.hasAttribute('role') || one.hasAttribute('title') || one.hasAttribute('aria-label'), false, 'a mark tells a screen reader nothing new');
    assert.equal(one.querySelector('u'), null, 'a value is never underlined');
  }
});

test('the figures: the price in the first one\'s line is marked, and its words are not', async () => {
  const view = await card(SPY);
  const figs = root(view).querySelectorAll('.figures .fig');
  assert.deepEqual(figs.map((fig) => fig.querySelector('.k').textContent), ['Dealer gamma', 'Changes sign']);
  assert.equal(figs[0].querySelector('.n').textContent, 'at the last price of 590.42');
  assert.deepEqual(slots(figs[0].querySelector('.n')), ['590.42']);
  assert.deepEqual(figs.flatMap((fig) => fig.querySelectorAll('.v').map((one) => one.textContent)), ['+667 $M', '580', '585']);
  assert.deepEqual(slots(figs[1].querySelector('.n')), [], '"below the last price" is words');
  // The sentence is whole for a screen reader, and the figures are for the eye, as they were.
  assert.equal(root(view).querySelector('.says').className, 'says sr');
  assert.equal(root(view).querySelector('.says').textContent, plainText(readProfile(SPY)));
  assert.equal(root(view).querySelector('.figures').getAttribute('aria-hidden'), 'true');
});

test('no mark is on the words in the chart', async () => {
  for (const more of [{}, { compact: '' }]) {
    const view = await card(SPY, more);
    assert.equal(root(view).querySelector('.chart').querySelectorAll('.slot').length, 0);
    assert.ok(root(view).querySelector('.chart').querySelectorAll('text').some((one) => one.textContent === 'Last 590.42'));
  }
});

// ---- What each move and the nearest expiry say: a name and one line ----------------------------------------------

test('each move and the nearest expiry is a name and one line, with its numbers marked and no frame of its own', async () => {
  const view = await card(SPY);
  assert.deepEqual(facts(view).map((fact) => fact.children.map((one) => one.textContent)), [
    ["Against the market's expected move", "Zero GEX is 1.2 expected moves below Outside the coming session's ±5.67, 584.75 to 596.09"],
    ["Against the model's forecast", "Zero GEX is 1.6 forecast moves below Outside the coming session's ±4.32, 586.1 to 594.74"],
    ['Rolling off', '23% expires Dec 4 of the dealer gamma at the last price, the nearest of 7 expiries'],
  ]);
  assert.deepEqual(facts(view).map(slots), [['1.2', '±5.67', '584.75', '596.09'], ['1.6', '±4.32', '586.1', '594.74'], ['23%', 'Dec 4', '7']]);
  // What it says is the line's heavy part and the detail its quiet part, in one line of text: nothing is a block of its own.
  for (const fact of facts(view)) {
    assert.deepEqual(fact.children.map((one) => [one.localName, one.className]), [['span', 'k'], ['span', 't']]);
    assert.deepEqual(fact.querySelector('.t').children.map((one) => [one.localName, one.className]), [['span', 'v'], ['span', 's']]);
  }
  assert.doesNotMatch(rule(view, '.fact'), /border|padding/, 'a line has no frame');
  // The share and the day were underlined as a sentence's subject and action. They are values: each has the mark and no line.
  assert.equal(facts(view)[2].querySelector('u'), null);
});

test('a feed with one expected move and no marked level says the move and its range, each number marked', async () => {
  const one = Object.fromEntries(Object.entries(BARE).filter(([key]) => !['forecastMove', 'byExpiry'].includes(key)));
  const view = await card(one);
  assert.deepEqual(facts(view).map((fact) => fact.children.map((part) => part.textContent)), [['Expected move', '±5.67 584.75 to 596.09 for the coming session']]);
  assert.deepEqual(slots(facts(view)[0]), ['±5.67', '584.75', '596.09']);
});

test('the levels under the chart: each level, its value and its distance are marked, and they still give the distance as a share', async () => {
  const view = await card(SPY);
  assert.deepEqual(levels(view).children.map((one) => one.textContent), [
    'Zero GEX 583.5 1.2% below last', 'Largest positive 600 +1,257 $M · 1.6% above last', 'Largest negative 570 -530 $M · 3.5% below last']);
  assert.deepEqual(levels(view).children.map(slots), [['583.5', '1.2%'], ['600', '+1,257 $M', '1.6%'], ['570', '-530 $M', '3.5%']]);
});

test('how it is estimated stays in sight, word for word', async () => {
  const view = await card(SPY);
  const method = root(view).querySelector('.method');
  assert.equal(method.hidden, false);
  assert.equal(method.textContent, `How it is estimated: ${plainText(SPY.method)}`);
  assert.equal(root(view).querySelector('details'), null, 'nothing on this card is folded away');
});

test('the key names its four marks, and gives the two ranges to a screen reader only: the lines over the chart show them', async () => {
  const view = await card(SPY);
  const key = root(view).querySelector('.foot').children;
  assert.deepEqual(key.map(inSight), [plainText(SPY.legend.positive), plainText(SPY.legend.negative), "Market's expected move", "Model's forecast"]);
  // In one piece: a piece kept for a screen reader alone is read with a space before it, and that stood before the comma.
  assert.deepEqual(key.slice(2).map(told), ["Market's expected move, 584.75 to 596.09", "Model's forecast, 586.1 to 594.74"]);
  assert.deepEqual(key.slice(2).map((one) => one.querySelector('.sr').textContent), key.slice(2).map(told));
  // Each range is in sight in its own line over the chart.
  const lines = facts(view).map((fact) => fact.textContent);
  assert.ok(lines[0].includes('584.75 to 596.09') && lines[1].includes('586.1 to 594.74'));
  // The marks are as they were: a filled band for the market's move, an outline for the model's.
  assert.deepEqual(key.slice(2).map((one) => one.children[0].className), ['swatch move', 'swatch forecast']);
});

// ---- Something wrong ---------------------------------------------------------------------------------------------

test('dealers short gamma: the reading says so in words and with its mark, and the value keeps its sign', async () => {
  const view = await card(NVDA);
  const read = root(view).querySelector('.read');
  assert.equal(read.textContent, plainText(NVDA.legend.negative));
  assert.equal(read.children[0].className, 'swatch dot sell');
  assert.equal(root(view).querySelector('.figures .v').textContent, '-615 $M');
  const small = await card(NVDA, { compact: '' });
  assert.equal(root(small).querySelector('.read').textContent, plainText(NVDA.legend.negative));
  assert.equal(root(small).querySelector('.named').textContent, 'NVDA · Dealer gamma -615 $M at the last price');
});

// ---- The small card ----------------------------------------------------------------------------------------------

test('a small card keeps its sentence for a screen reader only, and its first line, over the chart, says what only the sentence said', async () => {
  const view = await card(SPY, { compact: '' });
  const says = root(view).querySelector('.says');
  assert.equal(says.className, 'says sr');
  assert.equal(says.hidden, false);
  assert.equal(says.textContent, plainText(readProfile(SPY)));
  assert.equal(root(view).querySelector('.figures').hidden, true, 'a small card has no figures');
  // The reading stays: it is what the sign means.
  assert.equal(root(view).querySelector('.read').textContent, plainText(SPY.legend.positive));
  // The symbol heads the card's first line in sight: over the reading and the chart, not under them.
  const named = root(view).querySelector('.named');
  const body = says.parentNode.children;
  const shown = body.filter((one) => !one.hidden && !one.classList.contains('sr'));
  assert.equal(shown[0], named, 'the line that names the symbol is the first in sight');
  assert.equal(named.hidden, false);
  assert.equal(named.textContent, 'SPY · Dealer gamma +667 $M at the last price');
  assert.deepEqual(slots(named), ['+667 $M']);
  // The symbol is plain: text of the line itself, with no mark, no weight and no element of its own.
  assert.equal(named.childNodes[0].textContent, 'SPY · Dealer gamma ');
  assert.equal(named.childNodes[0].childNodes.length, 0);
  assert.equal(named.childNodes[0].localName, undefined);
  // The line is for the eye: a screen reader has it from the sentence.
  assert.equal(named.getAttribute('aria-hidden'), 'true');
  assert.equal(told(says.parentNode).includes('Dealer gamma +667 $M at the last price'), false);
  // The line under the chart is as it was, and is given to a screen reader as it was.
  const line = levels(view);
  assert.deepEqual(line.children.map((one) => one.textContent), ['Zero GEX 583.5 1.2% below last']);
  assert.deepEqual(slots(line), ['583.5', '1.2%']);
  assert.equal(line.querySelectorAll('[aria-hidden="true"]').length, 0);
  assert.equal(told(line), 'Zero GEX 583.5 1.2% below last');
  assert.doesNotMatch(css(view), /\.says\.sr ~ \.levels/, 'the line under the chart keeps its own spacing');
  // The last price is on the chart, and the level where the sign changes is the provider's own, in the line.
  assert.ok(root(view).querySelector('.chart').querySelectorAll('text').some((one) => one.textContent === 'Last 590.42'));
  // The sentence is before the first line, the reading, the chart and the line under it, so a screen reader is told in the same order.
  assert.ok(body.indexOf(says) < body.indexOf(named) && body.indexOf(named) < body.indexOf(root(view).querySelector('.read')));
  assert.ok(body.indexOf(root(view).querySelector('.read')) < body.indexOf(root(view).querySelector('.chart')) && body.indexOf(root(view).querySelector('.chart')) < body.indexOf(line));
});

test('a full card has no such first line: its head names the symbol', async () => {
  const view = await card(SPY);
  assert.equal(root(view).querySelector('.named').hidden, true);
  assert.equal(root(view).querySelector('.named').textContent, '');
});

test('a page that has named the symbol is not told it again', async () => {
  const view = await card(SPY, { compact: '', headed: '' });
  assert.equal(root(view).querySelector('.named').textContent, 'Dealer gamma +667 $M at the last price');
  assert.equal(root(view).querySelector('.named').hidden, false);
  assert.equal(pieces(root(view).querySelector('.named').parentNode).join(' ').includes('SPY ·'), false);
});

test('a small card that would not show all its sentence keeps the sentence in sight, and its line is as it was', async () => {
  // No level is marked where the value changes sign; the value never changes sign; the feed says nothing of what a sign means.
  for (const feed of [BARE, STAYS, PLAIN]) {
    const view = await card(feed, { compact: '' });
    assert.equal(root(view).querySelector('.says').className, 'says');
    assert.equal(root(view).querySelector('.says').textContent, plainText(readProfile(feed)));
    assert.equal(levels(view).querySelectorAll('[aria-hidden="true"]').length, 0, 'nothing is added to the line');
    assert.equal(told(levels(view)), levels(view).textContent);
    assert.equal(root(view).querySelector('.named').hidden, true, 'and no line is added over the chart');
    assert.equal(root(view).querySelector('.named').textContent, '');
  }
  // Where the feed says nothing of its signs, the line over the chart gives the value, marked.
  const plain = await card(PLAIN, { compact: '' });
  assert.equal(root(plain).querySelector('.read').textContent, 'Last 590.42: +667 $M');
  assert.deepEqual(slots(root(plain).querySelector('.read')), ['590.42', '+667 $M']);
});

test('a small card whose feed marks where the sign changes, and says nothing of what a sign means, keeps its sentence in sight', async () => {
  const { legend, ...silent } = copy(SPY);
  assert.ok(legend.positive && silent.markers.some((marker) => marker.kind !== 'last'));
  const view = await card(silent, { compact: '' });
  assert.equal(root(view).querySelector('.says').className, 'says');
  assert.equal(root(view).querySelector('.named').hidden, true);
  assert.equal(root(view).querySelector('.read').textContent, 'Last 590.42: +667 $M');
});

test('where the sentence is short it stays on show, on the small card as on the full one', async () => {
  for (const more of [{}, { compact: '' }]) {
    const view = await card(OUTSIDE, more);
    assert.equal(root(view).querySelector('.says').className, 'says');
    assert.equal(root(view).querySelector('.says').textContent, plainText(readProfile(OUTSIDE)));
    assert.ok(levels(view).children.every((one) => one.getAttribute('aria-hidden') !== 'true'), 'the line is as it was');
    assert.equal(root(view).querySelector('.named').hidden, true);
  }
});

// ---- A mark after a value ----------------------------------------------------------------------------------------

/** Every value's box in a node with the mark right after it, "584.75" and ",": a mark is a comma, a colon or a closing bracket. */
const followed = (node) => node.querySelectorAll('.slot').flatMap((one) => {
  let at = one;
  while (at !== node && at.parentNode.childNodes.at(-1) === at) at = at.parentNode;
  const next = at === node ? null : at.parentNode.childNodes[at.parentNode.childNodes.indexOf(at) + 1];
  const mark = next?.textContent.match(/^[,:;.)]/)?.[0];
  return mark ? [[one.textContent, next.querySelector?.('.stop') ?? next]] : [];
});

test('a comma or a colon after a value stands close to it, with no word changed', async () => {
  const view = await card(SPY);
  const fact = facts(view)[0];
  assert.match(fact.textContent, /the coming session's ±5\.67, 584\.75 to 596\.09$/);
  const plain = await card(PLAIN, { compact: '' });
  root(view).querySelector('.chart').dispatchEvent(Object.assign(new Event('keydown'), { key: 'ArrowLeft', preventDefault() {} }));
  const marks = [fact, root(plain).querySelector('.read'), root(view).querySelector('.read')].flatMap(followed);
  assert.equal(marks.length, 3);
  for (const [value, mark] of marks) assert.equal(mark.className, 'stop', `${value}: the mark after it is drawn close to it`);
  // The mark goes over the room in the box, which is as wide as it was.
  assert.equal(rule(view, '.stop'), 'margin-left: -3px;');
});

// ---- A finger on the chart ---------------------------------------------------------------------------------------

test('a finger that lifts, and a scroll that starts on the chart, put the line at rest back', async () => {
  for (const more of [{}, { compact: '' }]) {
    const view = await card(SPY, more);
    const chart = root(view).querySelector('.chart');
    const read = root(view).querySelector('.read');
    const own = read.textContent;
    for (const type of ['pointerleave', 'pointercancel']) {
      // One level is read (by the keyboard here: the stand-in has no places to point at).
      chart.dispatchEvent(Object.assign(new Event('keydown'), { key: 'ArrowLeft', preventDefault() {} }));
      assert.match(read.textContent, /^Price \d+: /, 'a level is being read');
      assert.equal(slots(read).length, 2, 'the level and its value are marked');
      chart.dispatchEvent(Object.assign(new Event(type), { pointerType: 'touch' }));
      assert.equal(read.textContent, own, `${type} of a finger puts the line back`);
    }
    // A mouse that leaves does so too, as it did.
    chart.dispatchEvent(Object.assign(new Event('keydown'), { key: 'ArrowLeft', preventDefault() {} }));
    chart.dispatchEvent(Object.assign(new Event('pointerleave'), { pointerType: 'mouse' }));
    assert.equal(read.textContent, own);
  }
  // Nothing waits for a tap elsewhere on the page any more.
  assert.doesNotMatch(text('src/signal-profile.js'), /document\.(add|remove)EventListener/);
});

// ---- No word is new, and the file stands beside an older one -----------------------------------------------------

test('no word in sight on the card is new', async () => {
  // Every word the card showed before: its head, its sentence and figures, its reading, its facts, its levels and its foot.
  const before = new Set(words([
    'Dealer gamma profile', 'One value at each level of a price axis',
    ...[SPY, NVDA, BARE, PLAIN, STAYS, OUTSIDE].map((feed) => plainText(readProfile(feed))),
    'Dealer gamma at the last price of Changes sign below above the last price Stays zero at every level shown Is zero at',
    plainText(SPY.legend.positive), plainText(SPY.legend.negative),
    "Against the market's expected move Zero GEX is expected moves below above Outside Inside the coming session's to",
    "Against the model's forecast forecast moves Rolling off expires of the dealer gamma at the last price, the nearest of expiries",
    'Expected move for the coming session', 'Last Zero GEX Largest positive negative M below above last Price',
    `How it is estimated: ${plainText(SPY.method)}`, "Market's expected move Model's forecast",
    'SPY NVDA as of Dec PM CST Point at the chart for the value at a level',
  ].join(' ')));
  for (const [feed, more] of [[SPY, {}], [NVDA, {}], [BARE, {}], [SPY, { compact: '' }], [NVDA, { compact: '' }], [BARE, { compact: '' }], [PLAIN, { compact: '' }], [STAYS, { compact: '' }], [OUTSIDE, { compact: '' }]]) {
    const view = await card(feed, more);
    for (const word of words(pieces(root(view)).join(' '))) assert.ok(before.has(word), `"${word}" was on the card before`);
  }
});

test('the file takes nothing from its neighbours that it did not take before, and gives what it gave', () => {
  const source = text('src/signal-profile.js');
  const imports = [...source.matchAll(/^import \{([^}]*)\} from '(\.\/[\w-]+\.js)';$/gm)].map(([, names, from]) => [from, names.split(',').map((name) => name.trim()).sort()]);
  // "mark" of emphasis.js is no longer asked for: the share and the day that rolls off are values now, not underlined.
  assert.deepEqual(Object.fromEntries(imports), {
    './feed.js': ['formatAsOf', 'formatValue', 'loadProfile', 'profileMoves', 'profilePeaks', 'profileReach', 'profileRollOff', 'profileValueAt', 'refreshDelay', 'shortDate'].sort(),
    './source.js': ['RENEW_RETRY_MS', 'pushed', 'resolveSource'].sort(),
    './styles.js': ['BASE_CSS', 'el', 'errorBlock', 'marked', 'refreshIssue', 'say'].sort(),
    './emphasis.js': ['plainText'],
    './kinds.js': ['kindName', 'kindWhat', 'kindWords', 'profileName'].sort(),
    './readings.js': ['levelText', 'readProfile'].sort(),
    './figures.js': ['FIGURES_CSS', 'drawFigures', 'profileFigures'].sort(),
    './chart.js': ['labelSpot'],
  });
  assert.deepEqual([...source.matchAll(/^export (?:class|function|const) (\w+)/gm)].map(([, name]) => name), ['SignalProfile']);
});
