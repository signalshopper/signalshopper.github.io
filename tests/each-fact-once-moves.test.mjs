// The Expected move card says each fact once (src/signal-moves.js).
//
// The tile of the record keeps its count, its bar and its share. Where the record is in line with one standard
// deviation, the table under the chart says so, in a word, and the tile's line that said it again is gone. Where the
// record runs narrow or wide the tile keeps its line; and with too few days to compare the table has a dash, and the
// tile keeps its line. What a new feed can change stands on a quiet box (.slot), with no margin and moved nowhere, and
// words that never change do not. How to read the card, which never changes, is under the small (i) the card already
// has, after what an expected move is: shut at first, and read once when it is opened, by the eye and by a screen
// reader alike, with no copy kept out of sight. What the range is and what the 68% benchmark assumes is a caution: it
// stays in sight under the table, with the provider's own words. A small card's sentence is out of sight where its
// one line says all of it. A finger that lifts from the chart, or a page that scrolls under it, leaves no older day's
// numbers on show.
//
// The card is drawn whole in the stand-in document of the tests. Every feed is the repository's invented demo data,
// or a copy of it with a part taken out. No figure here is from a market.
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

const scripts = mkdtempSync(join(tmpdir(), 'each-fact-once-moves-'));
const load = (name) => import(pathToFileURL(join(scripts, name)));
cpSync(new URL('../signals/src/', import.meta.url), scripts, { recursive: true });
writeFileSync(join(scripts, 'package.json'), '{"type":"module"}');
const { readMoves } = await load('readings.js');
const { plainText } = await load('emphasis.js');
const { SignalMoves } = await load('signal-moves.js');
const { EXPECTED_MOVE_IS, FIGURES_CSS } = await load('figures.js');
rmSync(scripts, { recursive: true, force: true });

const text = (path) => readFileSync(new URL(`../signals/${path}`, import.meta.url), 'utf8');
const demo = (symbol) => JSON.parse(text(`providers/demo-expected-move/moves-${symbol}.json`));
const SPY = demo('SPY'); // 63 of 89 days inside: in line
const T = demo('T'); // 51 of 89: runs narrow
const KO = demo('KO'); // 74 of 89: runs wide
const copy = (feed) => JSON.parse(JSON.stringify(feed));
const FEW = { ...copy(SPY), days: copy(SPY).days.slice(-13) }; // 12 days to judge: too few to compare
const NO_NEXT = (() => { const feed = copy(SPY); delete feed.next; return feed; })();
const NO_WORDS = (() => { const feed = copy(SPY); delete feed.meaning; return feed; })();
const NO_DAY = { ...copy(SPY), next: { expected: 5.67 } };
const SOURCE = text('src/signal-moves.js');
const HOW = 'Compare the next session’s expected range with how often past closes fell outside it.';
const CAUTION = 'The range is one standard deviation of the close-to-close move. The 68% benchmark assumes a normal distribution.';

// ---- Drawing the card --------------------------------------------------------------------------------------------

world.layout = () => null;
const drawn = [];
afterEach(() => { for (const view of drawn.splice(0)) { view.connected = false; view.disconnectedCallback(); } focus.node = null; });

async function card(feed, more = {}) {
  world.answers = { 'moves-TEST.json': feed };
  focus.node = null;
  const view = new SignalMoves();
  drawn.push(view);
  view.connected = true;
  for (const [name, value] of Object.entries({ src: 'moves-{symbol}.json', symbol: 'TEST', ...more })) view.setAttribute(name, value);
  const done = new Promise((resolve) => view.addEventListener('ss-loaded', resolve, { once: true }));
  view.connectedCallback();
  await done;
  return view;
}

const root = (view) => view.shadowRoot;
const tiles = (view) => [...root(view).querySelectorAll('.figures .fig')];
const words = (node) => node.textContent.replace(/\s+/g, ' ').trim();
const slots = (node) => [...node.querySelectorAll('.slot')].map((one) => one.textContent);
/** The table's line of one measure, as its cells. */
const line = (view, name) => [...root(view).querySelectorAll('tbody tr')].find((row) => row.querySelector('th').textContent === name)?.querySelectorAll('td').map((cell) => cell.textContent);
/** One CSS rule's declarations, from the card's own style. */
function rule(view, selector) {
  const css = root(view).querySelector('style').textContent;
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const found = [...css.matchAll(new RegExp(`(?:^|\\n|\\})\\s*${escaped}\\s*\\{([^}]*)\\}`, 'g'))];
  assert.ok(found.length, `the card's style has a rule for ${selector}`);
  return found.map((one) => one[1]).join(';').split(';').map((part) => part.trim()).filter(Boolean);
}
/** Every rule of the card's own style, as [selector, declarations]. */
function rules(view) {
  const css = root(view).querySelector('style').textContent.replace(/\/\*[\s\S]*?\*\//g, '');
  return [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, selector, said]) => [selector.trim(), said.trim()]);
}
/** Every piece of text the card holds, but for its style, in order. */
function pieces(node) {
  if (node.localName === 'style') return [];
  return node.childNodes.length ? [...node.childNodes].flatMap(pieces) : [node.textContent];
}

// ---- The tile of the record: its count, its bar, its share, and no line that says the table's word again -----------

test('in line: the tile keeps its count, its bar with the mark, and its share, and its long line is gone', async () => {
  const view = await card(SPY);
  const [, , record] = tiles(view);
  assert.equal(record.querySelector('.k').textContent, 'Close stayed inside');
  assert.equal(words(record.querySelector('.row')), '63 of 89 past days71%');
  assert.ok(record.querySelector('.meter i') && record.querySelector('.meter b'), 'the bar, and the mark on it');
  assert.equal(record.querySelector('.n'), null, 'no line under the bar');
  assert.ok(!words(root(view).querySelector('.figures')).includes('one standard deviation gives'));
  // The table under the chart says how the record compares, in a word, in the column of all the days.
  assert.deepEqual(line(view, 'Against 68%'), ['In line', 'In line', 'In line']);
  assert.deepEqual(line(view, 'Closed inside').at(-1), '63 of 89');
  assert.deepEqual(line(view, 'Share of days').at(-1), '71%');
});

test('runs narrow, runs wide: something is wrong, so the tile keeps its line, and the table says which', async () => {
  for (const [feed, word, count, often] of [[T, 'Narrow', '51 of 89', 'less often than'], [KO, 'Wide', '74 of 89', 'more often than']]) {
    const view = await card(feed);
    const record = tiles(view)[2];
    assert.ok(words(record.querySelector('.row')).startsWith(`${count} past days`));
    assert.ok(record.querySelector('.meter b'), 'the mark on the bar');
    // The verdict is in words near the top of the card, as it was: the bar against its mark is not the only sign.
    assert.equal(record.querySelector('.n').textContent, `${often} the 68% that one standard deviation gives (the mark on the bar)`);
    assert.equal(line(view, 'Against 68%').at(-1), word);
  }
  // The line that goes is the one that says "in line", and no other.
  assert.match(SOURCE, /one\.meter && inLine \? \{ \.\.\.one, note: undefined \} : one/);
});

test('too few days to compare: the table has a dash, so the tile keeps its line', async () => {
  const view = await card(FEW);
  const record = tiles(view)[2];
  assert.equal(words(record.querySelector('.row')), '8 of 12 past days');
  assert.deepEqual(line(view, 'Closed inside'), ['8 of 12']);
  assert.equal(record.querySelector('.n').textContent, 'too few to compare with the 68% that one standard deviation gives');
  assert.equal(record.querySelector('.meter'), null, 'no bar: a bar would draw the comparison');
  assert.deepEqual(line(view, 'Against 68%'), ['–']);
});

test('the sentence is whole for a screen reader and for a pointer, as it was', async () => {
  for (const feed of [SPY, T, KO, FEW]) {
    const view = await card(feed);
    const says = root(view).querySelector('.says');
    assert.ok(says.classList.contains('sr'), 'out of sight, and read');
    assert.equal(says.textContent, plainText(readMoves(feed)));
    // The figures are the sentence over again, so each part of them is kept from a screen reader and titled with it.
    const record = tiles(view)[2];
    assert.equal(record.getAttribute('aria-hidden'), 'true');
    assert.equal(record.getAttribute('title'), says.textContent);
  }
});

// ---- How to read the card: under the (i) the card already has ------------------------------------------------------

test('how to read the card is under the (i), after what an expected move is, word for word, and shut at first; the caution stays in sight', async () => {
  const view = await card(SPY);
  const button = root(view).querySelector('button.i');
  const shown = root(view).querySelector('.figures .info-line');
  assert.equal(button.getAttribute('aria-label'), 'What an expected move is');
  assert.equal(button.getAttribute('aria-expanded'), 'false');
  assert.equal(shown.hidden, true);
  assert.equal(button.getAttribute('aria-controls'), shown.getAttribute('id'), 'the (i) names all it shows: one part');
  assert.equal(words(shown), `${EXPECTED_MOVE_IS}${HOW}`);
  assert.equal(shown.querySelector('.more').textContent, HOW);
  assert.equal(root(view).querySelectorAll('button.i').length, 1, 'one disclosure');
  // Under the table, in sight: what the range is and what the 68% benchmark assumes, then the provider's own words,
  // which say the number is invented. A caution is never folded: it is not under the (i).
  const meaning = root(view).querySelector('.meaning');
  assert.equal(meaning.textContent, `${CAUTION} ${SPY.meaning}`);
  assert.equal(meaning.hidden, false);
  assert.ok(!meaning.classList.contains('sr') && meaning.getAttribute('aria-hidden') === null);
  assert.ok(SPY.meaning.startsWith("This demo provider's number is invented"));
  assert.ok(!shown.textContent.includes('one standard deviation of the close-to-close move') && !shown.textContent.includes('normal distribution'));
  for (const feed of [SPY, T, KO, FEW, NO_NEXT, NO_WORDS, NO_DAY]) {
    const any = root(await card(feed)).querySelector('.meaning');
    assert.ok(any.textContent.includes(CAUTION) && any.hidden === false, 'the caution is in sight on every card that is not a small one');
  }
});

test('a press shows both, a second press or Escape puts both away, and a renewed feed keeps it as it was', async () => {
  const view = await card(SPY);
  const button = root(view).querySelector('button.i');
  const shown = root(view).querySelector('.figures .info-line');
  button.click();
  assert.equal(button.getAttribute('aria-expanded'), 'true');
  assert.equal(shown.hidden, false);
  button.click();
  assert.equal(shown.hidden, true);
  button.click();
  button.dispatchEvent(Object.assign(new Event('keydown'), { key: 'Escape' }));
  assert.equal(button.getAttribute('aria-expanded'), 'false');
  assert.equal(shown.hidden, true);
  // Open, with the keyboard on it, and the feed read anew: the figures are drawn anew, and it is still open.
  button.click();
  button.focus();
  const again = new Promise((resolve) => view.addEventListener('ss-loaded', resolve, { once: true }));
  view.renew();
  await again;
  const next = root(view).querySelector('button.i');
  assert.notEqual(next, button);
  assert.equal(next.getAttribute('aria-expanded'), 'true');
  assert.equal(words(root(view).querySelector('.figures .info-line')), `${EXPECTED_MOVE_IS}${HOW}`);
  assert.equal(root(view).querySelector('.figures .info-line').hidden, false);
  assert.equal(root(view).activeElement, next, 'the keyboard is on the new (i)');
});

test('what is folded is on the card once: no copy of it is kept out of sight, shut or open', async () => {
  const view = await card(SPY);
  const button = root(view).querySelector('button.i');
  const shown = root(view).querySelector('.figures .info-line');
  const once = () => {
    const all = pieces(root(view)).join('\n');
    for (const said of [HOW, EXPECTED_MOVE_IS, CAUTION]) assert.equal(all.split(said).length - 1, 1, `"${said.slice(0, 30)}…" is on the card once`);
  };
  once();
  assert.equal(root(view).querySelector('.kept'), null);
  for (const one of root(view).querySelectorAll('.sr')) assert.ok(!one.textContent.includes('Compare the next session'), 'nothing out of sight says it');
  // Shut, nobody is given it. Open, the eye and a screen reader are given the same part: it is hidden from neither.
  assert.equal(shown.hidden, true);
  button.click();
  once();
  assert.equal(shown.hidden, false);
  for (let at = shown; at && at.getAttribute; at = at.parentNode) assert.equal(at.getAttribute('aria-hidden'), null, 'a screen reader reads what the (i) shows');
  assert.ok(!shown.classList.contains('sr') && shown.querySelectorAll('.sr').length === 0);
  // The card hears nothing of the (i) but what the shared figures hear: there is no second part to show and hide.
  assert.equal(button.heard.click.length, 1);
  assert.equal(button.heard.keydown.length, 1);
  assert.doesNotMatch(SOURCE, /#kept|class: 'sr kept'/);
});

test('a card with no figures has no (i): how to read it stays in sight, as it was', async () => {
  const view = await card(NO_NEXT);
  assert.equal(root(view).querySelector('button.i'), null);
  assert.equal(root(view).querySelector('.meaning').textContent, `${HOW} ${CAUTION} ${NO_NEXT.meaning}`);
  assert.equal(root(view).querySelector('.meaning').hidden, false);
  assert.equal(root(view).querySelector('.kept'), null, 'and is not read a second time');
  assert.ok(!root(view).querySelector('.says').classList.contains('sr'), 'the sentence is on show');
});

test('a provider with no words of its own: the caution stands under the table alone', async () => {
  const view = await card(NO_WORDS);
  assert.equal(root(view).querySelector('.meaning').textContent, CAUTION);
  assert.equal(root(view).querySelector('.meaning').hidden, false);
  assert.equal(rules(view).filter(([selector]) => selector.includes('.meaning[hidden]')).length, 0, 'it is never put away');
});

test('the (i) has 44 pixels to press, by 44', () => {
  // The button is 16 pixels with a line of 1 around it, and the room is counted from inside that line.
  const button = FIGURES_CSS.match(/\.figures \.i \{([^}]*)\}/)[1];
  assert.ok(/width: 16px; height: 16px;/.test(button) && /border: 1px solid/.test(button));
  const inset = SOURCE.match(/\.figures \.i::after \{ inset: (-?\d+)px (-?\d+)px (-?\d+)px; \}/).slice(1).map(Number);
  const [top, sides, bottom] = inset.map((one) => -one);
  assert.ok(14 + sides * 2 >= 44, 'wide enough');
  assert.ok(14 + top + bottom >= 44, 'tall enough');
  // It reaches down, over the tile's own value, more than up, where another part of a page may stand.
  assert.ok(top < bottom);
});

// ---- What a new feed can change stands on a quiet box ---------------------------------------------------------------

test('the mark is one rule: a quiet box, no line under it, nothing for a pointer or a keyboard', async () => {
  const view = await card(SPY);
  for (const selector of ['.slot', '.figures .v']) {
    const said = rule(view, selector);
    for (const part of ['background: var(--_soft)', 'border-radius: 3px', 'padding: 0 3px']) assert.ok(said.includes(part), `${selector} { ${part} }`);
    assert.ok(!said.some((part) => /text-decoration|cursor|border-bottom/.test(part)), `${selector} has no underline and no pointer`);
  }
  // The box is these three, and its value stays on one line, wherever it stands: one rule, the same on every card.
  const BOX = 'background: var(--_soft); border-radius: 3px; padding: 0 3px;';
  assert.deepEqual(rules(view).filter(([selector]) => selector === '.slot').map(([, said]) => said), [`${BOX} white-space: nowrap;`]);
  // A value stays on one line: a box is never broken in two ("the lowest it has been", "63 of 89", "in line").
  assert.equal(rules(view).filter(([selector, said]) => /\.slot\b/.test(selector) && /white-space/.test(said)).length, 1, 'no other rule lets a box break');
  assert.match(rules(view).find(([selector]) => selector === '.figures .v')[1], /white-space: nowrap;/, 'a figure\'s value is kept on one line by the figures\' own piece');
  // (The figures' own piece gives a tile's value its size and weight; the card gives it the box.)
  assert.equal(rules(view).filter(([selector]) => selector === '.figures .v').at(-1)[1], BOX);
  // No other rule gives a box a margin or moves it, on the small card as on the full one.
  for (const [selector, said] of rules(view).filter(([selector]) => /\.slot\b/.test(selector) && selector !== '.slot')) {
    assert.doesNotMatch(said, /margin|position|inset|\b(?:top|left|right|bottom)\s*:|transform|translate|vertical-align|padding|border|text-decoration/, `${selector} leaves the box as it is`);
  }
  for (const one of root(view).querySelectorAll('.slot')) {
    assert.equal(one.getAttribute('tabindex'), null);
    assert.equal(one.getAttribute('role'), null);
    assert.equal(one.getAttribute('aria-label'), null);
    assert.equal(one.getAttribute('title'), null);
  }
});

test('the tiles: each number on its box, and the fixed words beside a number off it', async () => {
  const view = await card(SPY);
  const [move, range, record] = tiles(view);
  assert.deepEqual([...move.querySelectorAll('.v')].map((one) => one.textContent), ['±5.67']);
  assert.equal(move.querySelector('.n').textContent, 'for Dec 3');
  assert.deepEqual(slots(move.querySelector('.n')), ['Dec 3'], 'the day, and not the word before it');
  assert.deepEqual([...range.querySelectorAll('.v')].map((one) => one.textContent), ['584.75', '596.09']);
  const count = record.querySelector('.v');
  assert.ok(count.classList.contains('worded'), 'the value with words in it has no box of its own');
  assert.deepEqual(slots(count), ['63 of 89']);
  assert.equal(count.textContent, '63 of 89 past days');
  assert.ok(rule(view, '.figures .v.worded').includes('background: none'));
  assert.equal(record.querySelectorAll('.v').at(-1).textContent, '71%');
  // A move for a session with no day named: "for the coming session" has nothing that changes in it.
  const plain = await card(NO_DAY);
  assert.equal(tiles(plain)[0].querySelector('.n').textContent, 'for the coming session');
  assert.deepEqual(slots(tiles(plain)[0].querySelector('.n')), []);
});

test('the line over the chart, the table\'s days, and nothing in the chart or in the table\'s cells', async () => {
  const view = await card(SPY);
  const read = root(view).querySelector('.read');
  assert.equal(read.textContent, '0.96% of the last price, 590.42 · 15.2% as a yearly rate · the last 20 days realized 12.1%');
  assert.deepEqual(slots(read), ['0.96%', '590.42', '15.2%', '12.1%']);
  const caption = root(view).querySelector('caption');
  assert.equal(caption.textContent, 'Jul 31, 2026 to Dec 2, 2026');
  assert.deepEqual(slots(caption), ['Jul 31, 2026', 'Dec 2, 2026']);
  assert.equal(root(view).querySelectorAll('svg .slot').length, 0, 'no mark on the words of the chart');
  assert.equal(root(view).querySelectorAll('thead .slot').length + root(view).querySelectorAll('tbody .slot').length, 0, 'a table\'s cells are values by their place');
  assert.equal(root(view).querySelectorAll('.meaning .slot').length + root(view).querySelectorAll('.foot .slot').length + root(view).querySelectorAll('.info-line .slot').length, 0, 'fixed words are plain');
});

test('a day pointed at: its day, its numbers and how it closed, each on a box', async () => {
  const view = await card(SPY);
  const chart = root(view).querySelector('.chart');
  const read = root(view).querySelector('.read');
  const press = (key) => chart.dispatchEvent(Object.assign(new Event('keydown'), { key }));
  const marks = () => read.querySelectorAll('.stop').map((one) => [one.className, one.textContent]);
  press('ArrowLeft'); // the coming session
  assert.equal(read.textContent, 'Dec 3, the coming session: expected ±5.67 · 0.96% of 590.42 · 584.75 to 596.09');
  assert.deepEqual(slots(read), ['Dec 3', '±5.67', '0.96%', '590.42', '584.75', '596.09']);
  assert.deepEqual(marks(), [['stop', ',']]);
  press('ArrowLeft'); // the newest day
  assert.equal(read.textContent, 'Dec 2: closed 590.42, moved -4.58 (-0.77%) · expected ±5.74 · inside');
  assert.deepEqual(slots(read), ['Dec 2', '590.42', '-4.58', '-0.77%', '±5.74', 'inside']);
  // A comma, a colon or a bracket beside a value is drawn close to it: over the room in the box, which is as wide as it was.
  assert.deepEqual(marks(), [['stop', ':'], ['stop', ','], ['stop open', '('], ['stop', ')']]);
  // The opening bracket comes before its box, so without a place of its own the box is drawn over it and hides it.
  assert.match(SOURCE, /\n\.stop \{ margin-left: -3px; \}\n\.stop\.open \{ margin: 0 -3px 0 0; position: relative; \}\n/);
});

// ---- A finger lets go ----------------------------------------------------------------------------------------------

test('a finger that lifts, and a page that scrolls under a finger, put the coming session\'s line back', async () => {
  const view = await card(SPY);
  const chart = root(view).querySelector('.chart');
  const read = root(view).querySelector('.read');
  const rest = read.textContent;
  for (const [type, pointerType] of [['pointerleave', 'touch'], ['pointercancel', 'touch'], ['pointerleave', 'mouse'], ['pointerleave', 'pen']]) {
    chart.dispatchEvent(Object.assign(new Event('keydown'), { key: 'ArrowLeft' }));
    chart.dispatchEvent(Object.assign(new Event('keydown'), { key: 'ArrowLeft' }));
    assert.notEqual(read.textContent, rest, 'a day is being read');
    chart.dispatchEvent(Object.assign(new Event(type), { pointerType }));
    assert.equal(read.textContent, rest, `${type} of a ${pointerType}`);
  }
  // Nothing waits on the page for a tap elsewhere: there is no reading left standing for one to clear.
  assert.ok(!/document\.(add|remove)EventListener\('pointerdown'/.test(SOURCE));
});

// ---- The small card -------------------------------------------------------------------------------------------------

test('the small card: one line says all its sentence says, so the sentence is out of sight and still read', async () => {
  const view = await card(SPY, { compact: '' });
  const says = root(view).querySelector('.says');
  const read = root(view).querySelector('.read');
  assert.ok(says.classList.contains('sr'));
  assert.equal(says.textContent, plainText(readMoves(SPY)));
  assert.equal(read.textContent, 'SPY · ±5.67 expected on Dec 3 · 584.75 to 596.09 · inside on 63 of 89 days (71%) · in line against 68%');
  // Each number of the sentence is in the line, and the symbol, which only the sentence said on a small card.
  for (const part of ['±5.67', 'Dec 3', '584.75', '596.09', '63 of 89', '71%', '68%', 'SPY']) {
    assert.ok(says.textContent.includes(part) && read.textContent.includes(part), part);
  }
  assert.deepEqual(slots(read), ['±5.67', 'Dec 3', '584.75', '596.09', '63 of 89', '71%', 'in line']);
  // The brackets of the record's share are drawn close to its box, each by its own rule: the opening one has another than the closing one.
  assert.deepEqual(read.querySelectorAll('.stop').map((one) => [one.className, one.textContent]), [['stop open', '('], ['stop', ')']]);
  // A screen reader has the symbol from the sentence, and is not given it again.
  const symbol = read.firstElementChild;
  assert.ok(symbol.textContent.startsWith('SPY') && symbol.getAttribute('aria-hidden') === 'true');
  assert.equal(root(view).querySelector('button.i'), null);
});

test('the small card on a page that names the symbol itself does not name it again', async () => {
  const view = await card(SPY, { compact: '', headed: '' });
  assert.ok(root(view).querySelector('.says').classList.contains('sr'));
  assert.ok(root(view).querySelector('.read').textContent.startsWith('±5.67 expected on Dec 3'));
});

test('the small card, runs narrow: the word is on its box and in the colour of a break-out, never the colour alone', async () => {
  const view = await card(T, { compact: '' });
  const read = root(view).querySelector('.read');
  assert.ok(read.textContent.endsWith('inside on 51 of 89 days (57%) · narrow against 68%'));
  const word = read.querySelectorAll('.slot').at(-1);
  assert.equal(word.textContent, 'narrow');
  assert.ok(word.classList.contains('out'));
});

test('the small card keeps its sentence on show where the line does not say all of it', async () => {
  // Too few days: the sentence says they are too few to compare, and the line does not.
  const few = await card(FEW, { compact: '' });
  assert.ok(!root(few).querySelector('.says').classList.contains('sr'));
  assert.ok(root(few).querySelector('.says').textContent.includes('too few to compare'));
  assert.ok(!root(few).querySelector('.read').textContent.startsWith('SPY'), 'and the line does not name the symbol twice in sight');
  // No move for the coming session, with a record to compare: the line says both.
  const none = await card(NO_NEXT, { compact: '' });
  assert.ok(root(none).querySelector('.says').classList.contains('sr'));
  assert.equal(root(none).querySelector('.read').textContent, 'SPY · No expected move given for the coming session · inside on 63 of 89 days (71%) · in line against 68%');
});

// ---- Beside an older script -----------------------------------------------------------------------------------------

test('the card asks its sister files for nothing it did not ask for before, and gives the same one thing', () => {
  const asked = Object.fromEntries([...SOURCE.matchAll(/^import \{([^}]*)\} from '\.\/([\w-]+)\.js';$/gm)].map(([, names, file]) => [file, names.split(',').map((name) => name.trim()).sort()]));
  assert.deepEqual(asked, {
    feed: ['ONE_SIGMA_SHARE', 'formatAsOf', 'loadMoves', 'longDate', 'movesDays', 'movesNext', 'movesRecord', 'movesVerdict', 'realizedVolatility', 'refreshDelay', 'shortDate', 'yearlyRate'],
    'model-line': ['drawModelLine'],
    source: ['RENEW_RETRY_MS', 'pushed', 'resolveSource'],
    styles: ['BASE_CSS', 'el', 'errorBlock', 'marked', 'refreshIssue', 'say'],
    kinds: ['kindName', 'kindWhat'],
    readings: ['amount', 'readMoves', 'share'],
    figures: ['FIGURES_CSS', 'drawFigures', 'movesFigures'],
    chart: ['dateRoom', 'monthText', 'px', 'stamper', 'svg', 'ticks'],
  });
  assert.deepEqual([...SOURCE.matchAll(/^export (?:class|const|function|async function) (\w+)/gm)].map(([, name]) => name), ['SignalMoves']);
});
