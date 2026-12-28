// The probability zones card says each fact once, and marks what a new feed can change.
//
// A small card (compact, as on My Signals) no longer prints its sentence over a line that says the sentence again:
// the sentence is kept, whole and first, for a screen reader, and the one line over the chart holds each of its
// numbers once, with the chart. Where that line and the chart cannot hold all of it (the last price is outside the
// market's range, or the expiry has one line) the sentence stays on show, as it was. What a new feed can change (a
// price, a date, a share) stands on a quiet box, by one rule, with no margin and moved nowhere; the words in the chart
// and the cells of the tables have none. A finger that lifts from the chart, or a scroll that starts on it, puts the
// line back. The tables under the chart are as they were: no price in them is heavier than it was. The key under the
// strip stays: it alone names the three marks, and the table of every expiry gives the model's price only as a
// difference.
//
// Every feed here is the repository's invented demo data, or a copy of it with a number changed. No figure is from
// a market. The stand-in lays nothing out, so the card draws at its own width, 640.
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

const scripts = mkdtempSync(join(tmpdir(), 'each-fact-once-zones-'));
const load = (name) => import(pathToFileURL(join(scripts, name)));
cpSync(new URL('../signals/src/', import.meta.url), scripts, { recursive: true });
writeFileSync(join(scripts, 'package.json'), '{"type":"module"}');
const { readZones, zonesDefaultDate } = await load('readings.js');
const { plainText } = await load('emphasis.js');
const { SignalZones } = await load('signal-zones.js');
rmSync(scripts, { recursive: true, force: true });

const SOURCE = readFileSync(new URL('../signals/src/signal-zones.js', import.meta.url), 'utf8');
const ZONES = JSON.parse(readFileSync(new URL('../signals/providers/demo-probability-zones/zones-SPY.json', import.meta.url), 'utf8'));
const copy = (feed) => JSON.parse(JSON.stringify(feed));

/** A copy of the demo: with no model, another last price, no daily bars, or one line for each expiry. */
function zones({ model, last, history, oneLine } = {}) {
  const feed = copy(ZONES);
  if (model === null) delete feed.model;
  if (last !== undefined) feed.last = last;
  if (history === null) delete feed.history;
  if (oneLine) for (const expiry of [...feed.expiries, ...(feed.model?.expiries || [])]) expiry.levels = expiry.levels.filter((one) => one.above === 0.5);
  return feed;
}

world.layout = () => null;
const drawn = [];
afterEach(() => { for (const view of drawn.splice(0)) { view.connected = false; view.disconnectedCallback(); } });

async function card(feed, attributes = {}) {
  world.answers = { 'zones-SPY.json': feed };
  focus.node = null;
  const view = new SignalZones();
  drawn.push(view);
  view.connected = true;
  for (const [name, value] of Object.entries({ src: 'zones-{symbol}.json', symbol: 'SPY', ...attributes })) view.setAttribute(name, value);
  const done = new Promise((resolve) => view.addEventListener('ss-loaded', resolve));
  view.connectedCallback();
  await done;
  return view;
}
const SMALL = { compact: '' };
const PANEL = { 'data-symbol-panel': '', headed: '' };

const says = (view) => view.shadowRoot.querySelector('.says');
const line = (view) => view.shadowRoot.querySelector('.read');
/** A node's words, leaving out what answers `leftOut`: what is hidden from a screen reader, or what is kept for one. */
function words(node, leftOut) {
  if (typeof node.getAttribute !== 'function') return node.textContent; // a piece of text
  if (leftOut(node)) return '';
  return [...node.childNodes].map((one) => words(one, leftOut)).join('');
}
const hiddenFromReader = (node) => node.getAttribute?.('aria-hidden') === 'true';
const keptForReader = (node) => node.classList?.contains('sr');
/** What a reader sees of the line, and what a screen reader is given of it. */
const seen = (view) => words(line(view), keptForReader);
const told = (view) => words(line(view), hiddenFromReader);
const slots = (node) => [...node.querySelectorAll('.slot')].map((one) => one.textContent);
/** The words the chart itself draws. */
const chartWords = (view) => [...view.shadowRoot.querySelectorAll('.chart text')].map((one) => one.textContent);
/** Every number a text holds, as written: "589.73", "0.6%", "24". */
const numbers = (text) => text.match(/\d+(,\d{3})*(\.\d+)?%?/g) ?? [];

/** One CSS rule's declarations, from the card's own style. */
function rule(view, selector) {
  const css = view.shadowRoot.querySelector('style').textContent;
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const found = css.match(new RegExp(`(?:^|\\n|\\})\\s*${escaped}\\s*\\{([^}]*)\\}`));
  assert.ok(found, `the card's style has a rule for ${selector}`);
  return found[1];
}
/** Every rule of the card's own style, as [selector, declarations]. */
function rules(view) {
  const css = view.shadowRoot.querySelector('style').textContent.replace(/\/\*[\s\S]*?\*\//g, '');
  return [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, selector, said]) => [selector.trim(), said.trim()]);
}

// ---- The small card ----------------------------------------------------------------------------------------------

test('a small card keeps its sentence for a screen reader, whole and first, and prints it no more', async () => {
  const view = await card(ZONES, SMALL);
  const sentence = plainText(readZones(ZONES));
  assert.equal(says(view).textContent, sentence);
  assert.ok(says(view).classList.contains('sr'), 'the sentence is out of sight, and kept for a screen reader');
  assert.ok(!says(view).hidden && says(view).getAttribute('aria-hidden') !== 'true', 'a screen reader still reads it');
  const body = says(view).parentNode;
  assert.equal(body.firstElementChild ?? body.children[0], says(view), 'it is the first thing in the card');
  assert.ok(view.shadowRoot.querySelector('.strip').hidden, 'a small card draws no strip');
});

test('the line of a small card holds each number of the sentence once, with the chart', async () => {
  const view = await card(ZONES, SMALL);
  assert.equal(seen(view), "SPY · Even odds on Dec 24: 589.73 · Demo model 586.35 -0.6% · Market's 70% range 557.62 to 619.97");
  // The last price is the chart's own label, so the line does not print it a second time.
  assert.ok(chartWords(view).includes('Last 590.42'));
  const sentence = plainText(readZones(ZONES));
  const inSight = `${seen(view)} ${chartWords(view).join(' ')}`;
  for (const number of numbers(sentence)) assert.ok(numbers(inSight).includes(number), `${number} of the sentence is in sight`);
  for (const number of ['589.73', '586.35', '0.6%', '557.62', '619.97']) {
    assert.equal(seen(view).split(number).length - 1, 1, `${number} is in the line once`);
  }
});

test('a screen reader is given the line as it was: nothing new, and the last price still', async () => {
  const view = await card(ZONES, SMALL);
  assert.equal(told(view), 'Last 590.42 · Even odds on Dec 24: 589.73 · Demo model 586.35 -0.6%');
  // What is new for the eye repeats the sentence, which a screen reader has: it is kept from one.
  assert.deepEqual([...line(view).querySelectorAll('[aria-hidden="true"]')].map((one) => one.textContent), ['SPY · ', " · Market's 70% range 557.62 to 619.97"]);
  assert.deepEqual([...line(view).querySelectorAll('.sr')].map((one) => one.textContent), ['Last 590.42 · ']);
});

test('a small card on a page that has named the symbol does not name it again', async () => {
  const view = await card(ZONES, { ...SMALL, headed: '' });
  assert.ok(says(view).classList.contains('sr'));
  assert.equal(seen(view), "Even odds on Dec 24: 589.73 · Demo model 586.35 -0.6% · Market's 70% range 557.62 to 619.97");
});

test('where the chart does not label the last price, the line of a small card still gives it', async () => {
  const view = await card(zones({ history: null }), SMALL);
  assert.ok(!chartWords(view).some((text) => text.startsWith('Last ')), 'with no daily bars the chart has no label for the last price');
  assert.ok(says(view).classList.contains('sr'));
  assert.equal(seen(view), "SPY · Last 590.42 · Even odds on Dec 24: 589.73 · Demo model 586.35 -0.6% · Market's 70% range 557.62 to 619.97");
  assert.equal(told(view), 'Last 590.42 · Even odds on Dec 24: 589.73 · Demo model 586.35 -0.6%');
});

test('with no model the line already gives the range in its own words, and nothing is added', async () => {
  const feed = zones({ model: null });
  const view = await card(feed, SMALL);
  assert.equal(zonesDefaultDate(feed), '2027-01-15');
  assert.ok(says(view).classList.contains('sr'));
  assert.equal(seen(view), 'SPY · Even odds on Jan 15: 589.05 · 70% chance between 544.20 and 632.20');
  assert.equal(told(view), 'Last 590.42 · Even odds on Jan 15: 589.05 · 70% chance between 544.20 and 632.20');
  const inSight = `${seen(view)} ${chartWords(view).join(' ')}`;
  for (const number of numbers(plainText(readZones(feed)))) assert.ok(numbers(inSight).includes(number), `${number} of the sentence is in sight`);
});

test('a last price outside the range is said in words by the sentence alone: there the sentence stays on show', async () => {
  for (const [last, where] of [[550, 'below'], [640, 'above']]) {
    const feed = zones({ last });
    const view = await card(feed, SMALL);
    assert.ok(plainText(readZones(feed)).includes(`is ${where} the market's 70% range`));
    assert.ok(!says(view).classList.contains('sr') && !says(view).hidden, 'the sentence is on show');
    // The line under it is as it was, and nothing in it is kept from a screen reader or from the eye.
    assert.equal(line(view).textContent, `Last ${last.toFixed(2)} · Even odds on Dec 24: 589.73 · Demo model 586.35 -0.6%`);
    assert.equal(line(view).querySelectorAll('[aria-hidden="true"], .sr').length, 0);
  }
  // The same with no model, where the furthest expiry is the one read.
  const far = await card(zones({ model: null, last: 500 }), SMALL);
  assert.ok(!says(far).classList.contains('sr'));
  assert.equal(line(far).textContent, 'Last 500.00 · Even odds on Jan 15: 589.05 · 70% chance between 544.20 and 632.20');
});

test('an expiry with one line has no range to show: the sentence stays on show', async () => {
  const view = await card(zones({ oneLine: true }), SMALL);
  assert.ok(!says(view).classList.contains('sr') && !says(view).hidden);
  assert.equal(line(view).querySelectorAll('[aria-hidden="true"], .sr').length, 0);
});

// ---- The mark of what can change ---------------------------------------------------------------------------------

test('what a new feed can change stands on a quiet box, by one rule, and never on an underline', async () => {
  const view = await card(ZONES);
  const declared = rule(view, '.slot');
  // The box is these three, and its value stays on one line, wherever it stands: one rule, the same on every card.
  assert.equal(declared.trim(), 'background: var(--_soft); border-radius: 3px; padding: 0 3px; white-space: nowrap;');
  assert.equal(rules(view).filter(([selector, said]) => /\.slot\b/.test(selector) && /white-space/.test(said)).length, 1, 'no other rule lets a box break');
  assert.ok(!/underline|cursor|dotted/.test(declared), 'the mark is no underline and no sign of something to press');
  // No other rule gives a box a margin or moves it.
  for (const [selector, said] of rules(view).filter(([selector]) => /\.slot\b/.test(selector) && selector !== '.slot')) {
    assert.doesNotMatch(said, /margin|position|inset|\b(?:top|left|right|bottom)\s*:|transform|translate|vertical-align|padding|border|text-decoration/, `${selector} leaves the box as it is`);
  }
  for (const attributes of [{}, PANEL, SMALL]) {
    const drawn = await card(ZONES, attributes);
    for (const one of drawn.shadowRoot.querySelectorAll('.slot')) assert.ok(!one.classList.contains('next'), 'no box is set apart from the one before it by a class of its own');
  }
  for (const one of view.shadowRoot.querySelectorAll('.slot')) {
    assert.ok(!one.hasAttribute('tabindex') && !one.hasAttribute('role') && !one.hasAttribute('aria-label') && !one.hasAttribute('title'), 'a mark tells a screen reader and a keyboard nothing new');
  }
});

test('on the full card the strip and the line of the largest gap mark each value, and the words stay plain', async () => {
  const view = await card(ZONES);
  const strip = view.shadowRoot.querySelector('.strip');
  assert.deepEqual(slots(strip.querySelector('.verdict')), ['Dec 24', '0.6%']);
  assert.equal(strip.querySelector('.verdict').textContent, 'Dec 24 · Model 0.6% below market');
  assert.deepEqual(slots(strip.querySelector('.ends')), ['557.62', '619.97']);
  assert.deepEqual(slots(strip.querySelector('.key')), ['586.35', '589.73', '590.42']);
  assert.deepEqual(slots(line(view)), ['Dec 24', '85%', '7.64', '1.4%']);
  assert.equal(line(view).textContent, 'Largest gap: Dec 24, 85% line, Demo model 7.64 below the market (1.4%)');
});

test('a date and the price after it are two boxes, with plain words between them', async () => {
  const view = await card(ZONES, SMALL);
  const parts = [...line(view).childNodes];
  const date = parts.find((one) => one.textContent === 'Dec 24');
  const price = parts.find((one) => one.textContent === '589.73');
  assert.ok(date.classList.contains('slot') && price.classList.contains('slot'));
  const between = parts.slice(parts.indexOf(date) + 1, parts.indexOf(price));
  assert.deepEqual(between.map((one) => [typeof one.getAttribute, one.textContent]), [['function', ':'], ['undefined', ' ']], 'only the colon and a space stand between the two, and they are plain');
  // On the full card: the day and the chance of the largest gap, and the two ends of the range.
  const full = await card(ZONES);
  const gap = [...line(full).childNodes];
  const [day, chance] = [gap.find((one) => one.textContent === 'Dec 24'), gap.find((one) => one.textContent === '85%')];
  assert.deepEqual(gap.slice(gap.indexOf(day) + 1, gap.indexOf(chance)).map((one) => one.textContent), [', ']);
  assert.ok(!/\.strip \.ends[^{]*\.slot|\.read \.slot|\.key \.slot/.test(SOURCE), 'no rule of the strip or the line reaches for the box');
  // Under the strip each price's box is 3px wider each side than the price was. That room is taken from the space
  // between the three parts, not from the box, so the two prices and the words still stand on one line at 320.
  assert.ok(rule(full, '.strip .ends').includes('gap: 0 2px;'));
});

test('on the small card every number of the line is marked', async () => {
  const view = await card(ZONES, SMALL);
  assert.deepEqual(slots(line(view)), ['Dec 24', '589.73', '586.35', '-0.6%', '557.62', '619.97']);
  const bare = await card(zones({ model: null, history: null }), SMALL);
  assert.deepEqual(slots(line(bare)), ['590.42', 'Jan 15', '589.05', '70%', '544.20', '632.20']);
});

test('no mark in the chart, none in the tables, and none on the model\'s blue', async () => {
  for (const attributes of [{}, PANEL, SMALL]) {
    const view = await card(ZONES, attributes);
    const root = view.shadowRoot;
    assert.equal(root.querySelectorAll('svg .slot').length, 0);
    assert.equal(root.querySelectorAll('table .slot').length, 0);
    for (const one of root.querySelectorAll('.slot')) {
      assert.ok(!one.classList.contains('model') && !one.closest('.model'), 'blue on the box is under 4.5 to 1 in the light look');
    }
    // The model's name is in its blue, as it was, and plain.
    for (const name of root.querySelectorAll('.read .model')) assert.equal(name.querySelectorAll('.slot').length, 0);
  }
});

test('a reading of the chart marks its values too, and says the words it said', async () => {
  const view = await card(ZONES);
  const chart = view.shadowRoot.querySelector('.chart');
  chart.dispatchEvent({ type: 'keydown', key: 'ArrowRight', preventDefault() {} });
  assert.equal(line(view).textContent, 'Dec 24: about a 50% chance SPY ends above 589.73 · Demo model 586.35 -0.6%');
  assert.deepEqual(slots(line(view)), ['Dec 24', '50%', '589.73', '-0.6%']);
});

// ---- A finger lets go --------------------------------------------------------------------------------------------

test('a finger that lifts, and a scroll that starts on the chart, put the line back', async () => {
  for (const leave of [{ type: 'pointerleave', pointerType: 'touch' }, { type: 'pointercancel', pointerType: 'touch' }, { type: 'pointerleave', pointerType: 'mouse' }]) {
    const view = await card(ZONES, SMALL);
    const rest = line(view).textContent;
    const chart = view.shadowRoot.querySelector('.chart');
    chart.dispatchEvent({ type: 'keydown', key: 'ArrowRight', preventDefault() {} });
    assert.notEqual(line(view).textContent, rest, 'a reading of one expiry is in the line');
    chart.dispatchEvent(leave);
    assert.equal(line(view).textContent, rest, `${leave.type} of a ${leave.pointerType} puts the line back`);
  }
  // Nothing waits for a tap elsewhere on the page any more.
  assert.ok(!/document\.addEventListener\('pointerdown'/.test(SOURCE));
});

// ---- The table under the chart -----------------------------------------------------------------------------------

test('the tables under the chart are as they were: no price, chance or row of even odds is made heavier', async () => {
  for (const attributes of [{}, PANEL]) {
    const view = await card(ZONES, attributes);
    const wrap = view.shadowRoot.querySelector('.tablewrap');
    assert.ok(wrap.querySelectorAll('td, th').length > 0);
    assert.equal(wrap.querySelectorAll('.even').length, 0, 'nothing in a table is named as even odds');
    for (const [selector, said] of rules(view).filter(([selector]) => /\b(?:td|th|tr)\b[^,{]*\.even|\.even\b[^,{]*\b(?:td|th)\b/.test(selector))) {
      assert.fail(`${selector} { ${said} } gives a weight nobody asked for`);
    }
  }
  // The table's own rules of weight are the ones it had.
  const view = await card(ZONES);
  assert.deepEqual(rules(view).filter(([selector, said]) => /^(?:td|tr|thead|tbody|th)\b/.test(selector) && /font-weight/.test(said)).map(([selector]) => selector),
    ['thead th', 'tr.theirs > *', 'td.most']);
  assert.ok(!/el\('(?:td|th|tr)', \{[^}]*\beven\b/.test(SOURCE), 'no cell or row is given a class for even odds');
});

// ---- Why the key under the strip stays ---------------------------------------------------------------------------

test('the key under the strip is the one place the model\'s even odds and the three marks are given', async () => {
  const view = await card(ZONES);
  const root = view.shadowRoot;
  assert.deepEqual([...root.querySelectorAll('.strip .key > span')].map((one) => [one.firstElementChild.className, one.textContent]),
    [['mk model', 'Model even odds 586.35'], ['mk market', 'Market even odds 589.73'], ['mk last', 'Last price 590.42']]);
  // The table of every expiry gives the model's price as a difference from the market's, never as a price.
  assert.ok(!root.querySelector('.tablewrap').textContent.includes('586.35'));
  assert.ok(root.querySelector('.tablewrap').textContent.includes('−3.38'));
  assert.ok(!line(view).textContent.includes('586.35') && !chartWords(view).join(' ').includes('586.35'));
});

// ---- A mark beside a value ---------------------------------------------------------------------------------------

/** Every value's box in a node with the mark right after it, "584.75" and ",": a mark is a comma, a colon or a closing bracket. */
const followed = (node) => node.querySelectorAll('.slot').flatMap((one) => {
  let at = one;
  while (at !== node && at.parentNode.childNodes.at(-1) === at) at = at.parentNode;
  const next = at === node ? null : at.parentNode.childNodes[at.parentNode.childNodes.indexOf(at) + 1];
  const mark = next?.textContent.match(/^[,:;.)]/)?.[0];
  return mark ? [[one.textContent, next.querySelector?.('.stop') ?? next]] : [];
});

test('a comma, a colon or a bracket beside a value stands close to it, with no word changed', async () => {
  const small = line(await card(ZONES, SMALL)), full = line(await card(ZONES));
  assert.match(small.textContent, /Even odds on Dec 24: 589\.73/);
  assert.match(full.textContent, /^Largest gap: Dec 24, 85% line, .* the market \(1\.4%\)$/);
  const marks = [small, full].flatMap(followed);
  assert.deepEqual(marks.map(([, mark]) => mark.textContent), [':', ',', ')']);
  for (const [value, mark] of marks) assert.equal(mark.className, 'stop', `${value}: the mark after it is drawn close to it`);
  assert.deepEqual(full.querySelectorAll('.stop').filter((one) => one.className === 'stop open').map((one) => one.textContent), ['(']);
  // The opening bracket comes before its box, so without a place of its own the box is drawn over it and hides it.
  assert.match(SOURCE, /\n\.stop \{ margin-left: -3px; \}\n\.stop\.open \{ margin: 0 -3px 0 0; position: relative; \}\n/);
  // Every line the chart is read by: no value is followed by a mark written as plain words.
  assert.doesNotMatch(SOURCE, /slotB?\([^\n]*?\)\)?, (?:el\('span', \{ class: 'why', text: )?'[,:;.)]/);
});
