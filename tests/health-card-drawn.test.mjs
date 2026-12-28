// The health card drawn whole, in the stand-in document of the tests, with a measure that is a check.
//
// A check is drawn as a strip of days in the card's two colours, with the words "In range" or "Out of range" beside
// its name, and with no number and no scale. The other tests of a check read its words and its format; this
// one draws the card, so that a strip in the wrong colours, a scale on a check, or a strip not drawn at all
// turns it red. A measure that is a number is drawn beside it, as it always was, and is read too, so that the test
// is seen to find a scale and a line where there is one.
//
// The feed is invented: twelve days of January 2027. No figure here is from a market or from a model. The stand-in
// lays nothing out, so the card draws at its own width, 640.
//
// This test is the front end's own, brought here with the script it holds. It differs from the front end's in how the
// scripts are loaded: the site's package.json does not mark .js files as modules, so they are copied into a folder that does.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { world, focus } from './stand-in-document.mjs';

// A card gives its times in the reader's own time zone. Here that is Chicago's, wherever this runs.
process.env.TZ = 'America/Chicago';
const copy = mkdtempSync(join(tmpdir(), 'health-card-drawn-'));
const load = (name) => import(pathToFileURL(join(copy, name)));
cpSync(new URL('../signals/src/', import.meta.url), copy, { recursive: true });
writeFileSync(join(copy, 'package.json'), '{"type":"module"}');
const { SignalHealth } = await load('signal-health.js');
rmSync(copy, { recursive: true, force: true });

// ---- An invented feed --------------------------------------------------------------------------------------------

const DATES = Array.from({ length: 12 }, (_, i) => new Date(Date.UTC(2027, 0, 4 + i)).toISOString().slice(0, 10));
const OUT_TODAY = [1, 1, 1, 0, 0, 1, 1, 1, 1, 1, 0, 0]; // 8 days in range, the last two out
const IN_TODAY = [1, 0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1]; // 10 days in range, the last one in

function feed(checks) {
  return {
    format: 'signalshopper.health/1', symbol: 'TEST', asOf: '2027-01-15T21:00:00Z',
    measures: [
      { key: 'error', label: 'Model error', valueFormat: 'percent', healthyBelow: 0.18, points: DATES.map((date, i) => ({ date, value: 0.1 + (i % 4) / 100 })) },
      { key: 'range', label: 'Model range check', meaning: 'Whether the symbol has lately behaved in the way this model is built for.', valueFormat: 'check', points: DATES.map((date, i) => ({ date, value: checks[i] })) },
    ],
  };
}

// ---- Drawing the card --------------------------------------------------------------------------------------------

world.layout = () => null;
const drawn = [];
afterEach(() => { for (const view of drawn.splice(0)) { view.connected = false; view.disconnectedCallback(); } });

async function card(checks, more = {}, given = feed(checks)) {
  world.answers = { 'health-TEST.json': given };
  focus.node = null;
  const view = new SignalHealth();
  drawn.push(view);
  view.connected = true;
  for (const [name, value] of Object.entries({ src: 'health-{symbol}.json', symbol: 'TEST', ...more })) view.setAttribute(name, value);
  const done = new Promise((resolve) => view.addEventListener('ss-loaded', resolve));
  view.connectedCallback();
  await done;
  return view;
}

const blocks = (view) => [...view.shadowRoot.querySelectorAll('.measure')];
const named = (block) => block.querySelector('.name');
/** The scale's lines across a chart: those of the axis that run level. A month's mark stands upright. */
const levelLines = (block) => block.querySelectorAll('.axis line').filter((line) => line.getAttribute('y1') === line.getAttribute('y2'));
/** The axis's words that are a value: a number, or a number and a percent sign. A date has letters. */
const valueWords = (block) => block.querySelectorAll('.axis text').map((one) => one.textContent).filter((words) => /^[-−]?\d[\d.,]*%?$/.test(words));

/** One CSS rule's value for a property, from the card's own style: '.strip.ok', 'fill' -> 'var(--_buy)'. */
function rule(view, selector, property) {
  const css = view.shadowRoot.querySelector('style').textContent;
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const found = css.match(new RegExp(`(?:^|\\n|\\})\\s*${escaped}\\s*\\{([^}]*)\\}`));
  assert.ok(found, `the card's style has a rule for ${selector}`);
  return found[1].match(new RegExp(`(?:^|;)\\s*${property}\\s*:\\s*([^;]+?)\\s*(?:;|$)`))?.[1];
}

// ---- The tests ---------------------------------------------------------------------------------------------------

test('a check is drawn as a strip of days, one mark a day, in range and out of range as its values say', async () => {
  const view = await card(OUT_TODAY);
  const [number, check] = blocks(view);
  assert.equal(named(check).querySelector('h3').textContent, 'Model range check');
  const strip = check.querySelectorAll('rect.strip');
  assert.equal(strip.length, DATES.length, 'one mark for each day');
  assert.deepEqual(strip.map((mark) => (mark.classList.contains('ok') ? 1 : mark.classList.contains('out') ? 0 : 'neither')), OUT_TODAY);
  // Each mark is where its day is, left to right, and no two days share one.
  const lefts = strip.map((mark) => Number(mark.getAttribute('x')));
  assert.deepEqual(lefts, [...lefts].sort((a, b) => a - b));
  assert.equal(new Set(lefts).size, DATES.length);
  // The number is drawn as before: a line, and no strip.
  assert.equal(number.querySelectorAll('rect.strip').length, 0);
  assert.ok(number.querySelectorAll('path.line').length >= 1, 'the number is drawn as a line');
});

test('a day in range is drawn in the colour the card writes "In range" in, and a day out of range in that of "Out of range"', async () => {
  const view = await card(OUT_TODAY);
  assert.equal(rule(view, '.strip.ok', 'fill'), rule(view, '.buy', 'color'));
  assert.equal(rule(view, '.strip.out', 'fill'), rule(view, '.sell', 'color'));
  assert.notEqual(rule(view, '.buy', 'color'), rule(view, '.sell', 'color'));
  // The same two colours as the number's line inside and outside its range.
  assert.equal(rule(view, '.strip.ok', 'fill'), rule(view, '.line.ok', 'stroke'));
  assert.equal(rule(view, '.strip.out', 'fill'), rule(view, '.line.out', 'stroke'));

  const out = named(blocks(view)[1]).querySelector('b');
  assert.deepEqual([out.textContent, out.className], ['Out of range', 'v sell']);
  const back = named(blocks(await card(IN_TODAY))[1]).querySelector('b');
  assert.deepEqual([back.textContent, back.className], ['In range', 'v buy']);
});

test('a check has no scale and no number; the number beside it has its scale, and its limit named once, at the right', async () => {
  for (const checks of [OUT_TODAY, IN_TODAY]) {
    const [number, check] = blocks(await card(checks));
    assert.equal(levelLines(check).length, 0, 'no line of a scale across the check');
    assert.deepEqual(valueWords(check), [], 'no value on the check\'s axis');
    assert.doesNotMatch(named(check).textContent, /\d/, 'no digit beside the check\'s name');
    assert.ok(check.querySelectorAll('.axis text').length >= 2, 'the dates are written under the last chart');
    assert.ok(levelLines(number).length >= 1, 'the number has its scale');
    const limit = number.querySelectorAll('.limit-text');
    assert.deepEqual(limit.map((one) => one.textContent), ['18.0%']);
    assert.equal(valueWords(number).filter((one) => one === '18.0%').length, 1);
    const line = number.querySelector('line.limit');
    assert.ok(Number(limit[0].getAttribute('x')) > Number(line.getAttribute('x2')), 'it stands after the right end of its line');
  }
});

const now = (view) => view.shadowRoot.querySelector('.now');
const badge = (view) => now(view).querySelector('.badge')?.textContent ?? null;
/** The words of a row that are seen: what only keeps its room is left out. */
const seen = (node) => (node.classList?.contains('kept') ? '' : node.children?.length ? [...node.childNodes].map(seen).join('') : node.textContent);
const told = (block) => block.querySelector('.told').children.map(seen);
/** The day that is pointed at, in the top line. */
const pointed = (view) => now(view).querySelectorAll('.when').find((one) => !one.classList.contains('newest'));
/** The marked words that are seen, in order. */
const values = (node) => (node.classList?.contains('kept') ? [] : node.classList?.contains('v') ? [node.textContent] : [...(node.children ?? [])].flatMap(values));
/** The words beside a number outside its range, when they are seen. */
const chip = (block) => { const one = named(block).querySelector('.chip'); return one && !one.classList.contains('kept') ? one.textContent : null; };

test('each fact once: a badge and a day in the top line, and a row for each measure; no sentence, table, pill or period', async () => {
  const view = await card(IN_TODAY);
  assert.equal(badge(view), 'Healthy');
  assert.equal(now(view).querySelector('[aria-hidden]').textContent, 'as of Jan 15');
  const [number, check] = blocks(view);
  assert.equal(seen(named(number)), 'Model error13.0%');
  assert.deepEqual(told(number), ['healthy below 18.0%', '12 of 12 readings inside']);
  assert.equal(seen(named(check)), 'Model range checkIn range');
  assert.deepEqual(told(check), ['behaving as the model expects', '10 of 12 readings inside']);
  assert.equal(view.shadowRoot.querySelector('.says'), null);
  assert.equal(view.shadowRoot.querySelector('.tablewrap'), null);
  assert.equal(view.shadowRoot.querySelectorAll('.chip').length, 1, 'the badge is the only pill');
  assert.doesNotMatch(blocks(view).map((one) => one.textContent).join(' '), /2027/);
});

test('what can change is marked, by one rule, and the words that never change are not', async () => {
  const [number, check] = blocks(await card(IN_TODAY));
  assert.deepEqual(values(number), ['13.0%', '18.0%', '12 of 12']);
  assert.deepEqual(values(check), ['In range', 'behaving as the model expects', '10 of 12']);
  // The words beside a value that is outside its range, and a single reading of the feed's own moment.
  const more = feed(IN_TODAY);
  more.measures[0].points.at(-1).value = 0.243;
  more.facts = { title: 'Invented readings', items: [{ label: 'Tries', value: 7 }] };
  const view = await card(IN_TODAY, {}, more);
  assert.deepEqual(values(named(blocks(view)[0])), ['Outside its range', '24.3%']);
  assert.deepEqual(view.shadowRoot.querySelector('.facts').querySelectorAll('.v').map((one) => one.textContent), ['7']);
  // The mark is a quiet box. A dotted line is the site's sign for "press me", and nothing on the card has one.
  assert.equal(rule(view, '.v', 'background'), 'var(--_soft)');
  assert.equal(rule(view, '.v', 'border-radius'), '3px');
  assert.equal(rule(view, '.v', 'padding'), '0 3px');
  const own = view.shadowRoot.querySelector('style').textContent.split('.v {')[1];
  assert.doesNotMatch(own, /underline|dotted/);
  assert.equal(view.shadowRoot.querySelectorAll('svg').some((one) => one.querySelector('.v')), false, 'no mark on the words in a chart');
  assert.equal(rule(view, '.chip .v', 'background'), 'none', 'a badge is a box already');
});

test('a finger that lifts, or that scrolls the page, lets go of the day it was on: the newest values and the badge are back', async () => {
  const view = await card(OUT_TODAY);
  const charts = view.shadowRoot.querySelector('.charts');
  charts.getBoundingClientRect = () => ({ left: 0, width: 640 });
  const [, check] = blocks(view);
  const finger = (type) => charts.dispatchEvent({ type, pointerType: 'touch', clientX: 300 });
  // A browser sends "pointerleave" as a finger lifts, and "pointercancel" as it takes the finger's move for a scroll.
  for (const end of ['pointerleave', 'pointercancel']) {
    finger('pointerdown');
    assert.equal(named(check).querySelector('b').textContent, 'In range', 'an older day, while the finger is down');
    assert.ok(now(view).classList.contains('past'));
    finger(end);
    assert.equal(named(check).querySelector('b').textContent, 'Out of range', end);
    assert.equal(now(view).classList.contains('past'), false, end);
    assert.equal(now(view).querySelector('.newest').textContent.includes('Jan 15'), true);
    assert.equal(seen(pointed(view)), '');
  }
});

test('what opens the meanings is 44 pixels to tap, and the closed card is no taller for it', async () => {
  const view = await card(IN_TODAY);
  const px = (on, what) => rule(view, on, what).split(' ').map((one) => parseFloat(one));
  const [over, , under] = px('.mean summary', 'padding');
  assert.ok(over + parseFloat(rule(view, '.mean summary', 'line-height')) + under >= 44);
  assert.ok(over >= 10 && under >= 10, 'above and under the words alike');
  assert.equal(parseFloat(rule(view, '.mean:not([open]) summary', 'margin-bottom')), -10);
});

test('where one measure alone has a range, the badge names the measure it speaks for', async () => {
  const some = feed(IN_TODAY);
  some.measures.push({ key: 'drift', label: 'Drift', valueFormat: 'number', points: DATES.map((date) => ({ date, value: 2 })) });
  assert.equal(badge(await card(IN_TODAY, {}, some)), 'Healthy: Model error, Model range check');
  some.measures.splice(1, 1);
  assert.equal(badge(await card(IN_TODAY, {}, some)), 'Healthy: Model error');
  some.measures[0].points.at(-1).value = 0.243;
  assert.equal(badge(await card(IN_TODAY, {}, some)), 'Model error outside its range');
});

test('both ways of saying a check keep their room, and one alone is seen and told, so that no chart moves', async () => {
  for (const [checks, says] of [[IN_TODAY, 'behaving as the model expects'], [OUT_TODAY, 'not as the model expects']]) {
    const both = blocks(await card(checks))[1].querySelector('.means').children;
    assert.equal(both.length, 2);
    for (const one of both) {
      const unseen = one.textContent !== says;
      assert.equal(one.classList.contains('kept'), unseen);
      assert.equal(one.getAttribute('aria-hidden'), unseen ? 'true' : null);
    }
  }
});

test('a check that is out of range never says it behaves as the model expects', async () => {
  const view = await card(OUT_TODAY);
  assert.equal(badge(view), '1 of 2 outside the healthy range');
  assert.ok(now(view).querySelector('.badge').classList.contains('sell'));
  assert.deepEqual(told(blocks(view)[1]), ['not as the model expects', '8 of 12 readings inside']);
  // A check of something else is left at its value: these words are the model's own range check's.
  const other = feed(IN_TODAY);
  other.measures[1].key = 'fit';
  assert.deepEqual(told(blocks(await card(IN_TODAY, {}, other))[1]), ['', '10 of 12 readings inside']);
});

test('a number outside its range says so in words, and not by its colour alone', async () => {
  const out = feed(IN_TODAY);
  out.measures[0].points.at(-1).value = 0.243;
  const [number] = blocks(await card(IN_TODAY, {}, out));
  assert.equal(chip(number), 'Outside its range');
  assert.deepEqual(told(number), ['healthy below 18.0%', '11 of 12 readings inside']);
  // With one measure only, the badge says it, once.
  out.measures.pop();
  const one = await card(IN_TODAY, {}, out);
  assert.equal(badge(one), 'Outside its range');
  assert.equal(chip(blocks(one)[0]), null);
});

test('a number that was outside its range on the day pointed at says so in words, and only for that day', async () => {
  const once = feed(IN_TODAY);
  once.measures[0].points[10].value = 0.2;
  const view = await card(IN_TODAY, {}, once);
  const said = () => chip(blocks(view)[0]);
  const key = (name) => view.shadowRoot.querySelector('.charts').dispatchEvent({ type: 'keydown', key: name, preventDefault() {} });
  assert.equal(said(), null);
  key('ArrowLeft');
  key('ArrowLeft');
  assert.equal(seen(named(blocks(view)[0])), 'Model errorOutside its range20.0%');
  key('Escape');
  assert.equal(said(), null);
});

test('with no healthy range nothing is judged: no badge, no colour and no count, and the row says why', async () => {
  const bare = feed(IN_TODAY);
  bare.measures.pop();
  delete bare.measures[0].healthyBelow;
  const view = await card(IN_TODAY, {}, bare);
  assert.equal(badge(view), null);
  assert.equal(named(blocks(view)[0]).querySelector('b').className, 'v');
  assert.deepEqual(told(blocks(view)[0]), ['the provider gives no healthy range']);
  assert.ok(view.shadowRoot.querySelector('.mean').hidden, 'nothing to explain, so nothing to open');
});

test('a measure read last on an earlier day says which day', async () => {
  const early = feed(IN_TODAY);
  early.measures[1].points.splice(-2);
  const [number, check] = blocks(await card(IN_TODAY, {}, early));
  assert.equal(seen(named(check).querySelector('.value')), 'on Jan 13In range');
  assert.equal(seen(named(number).querySelector('.value')), '13.0%');
});

test('what the measures mean is folded away, closed at first, word for word, with the key', async () => {
  const view = await card(IN_TODAY);
  const mean = view.shadowRoot.querySelector('.mean');
  assert.equal(mean.localName, 'details');
  assert.equal(mean.hasAttribute('open'), false);
  assert.equal(mean.querySelector('summary').textContent, 'What these measures mean');
  assert.match(mean.textContent, /Model range check Whether the symbol has lately behaved in the way this model is built for\./);
  for (const words of ['Inside the healthy range', 'Outside', 'The provider’s limit']) assert.ok(mean.textContent.includes(words), words);
  assert.doesNotMatch(blocks(view)[1].textContent, /Whether/);
});

test('a day pointed at is read in the rows and to a screen reader, and the newest comes back', async () => {
  const view = await card(OUT_TODAY);
  const [number, check] = blocks(view);
  assert.equal(check.querySelector('svg').getAttribute('aria-label'),
    'Model range check for TEST: out of range on Jan 15, 2027. In range on 8 of 12 readings since Jan 4, 2027.');
  const charts = view.shadowRoot.querySelector('.charts');
  const read = view.shadowRoot.querySelector('.read');
  const key = (name) => charts.dispatchEvent({ type: 'keydown', key: name, preventDefault() {} });
  key('ArrowLeft'); // the newest day first
  assert.equal(read.textContent, 'Jan 15: Model error 13.0% · Model range check Out of range');
  key('ArrowLeft');
  key('ArrowLeft');
  assert.equal(read.textContent, 'Jan 13: Model error 11.0% · Model range check In range');
  assert.equal(named(number).querySelector('b').textContent, '11.0%');
  assert.equal(named(check).querySelector('b').textContent, 'In range');
  assert.equal(told(check)[0], 'behaving as the model expects', 'the words under a check are of the day its value is of');
  assert.equal(pointed(view).textContent, 'on Jan 13');
  assert.deepEqual(values(pointed(view)), ['Jan 13'], 'the day is marked: it is what changes');
  assert.ok(now(view).classList.contains('past'), 'the badge is of the newest day, and is not shown beside another');
  assert.equal(rule(view, '.past :is(.badge, .newest)', 'visibility'), 'hidden');
  assert.equal(rule(view, '.kept', 'visibility'), 'hidden');
  assert.equal(read.getAttribute('aria-live'), 'polite', 'a screen reader is told of the day as it changes');
  key('Escape');
  assert.equal(read.textContent, '');
  assert.equal(named(number).querySelector('b').textContent, '13.0%');
  assert.equal(told(check)[0], 'not as the model expects');
  assert.equal(now(view).classList.contains('past'), false);
});

test('the small card has the badge, the day, its symbol and the same rows; a page that heads the card says the day itself', async () => {
  const small = await card(OUT_TODAY, { compact: '' });
  // There is room for the count alone; a screen reader is given the rest.
  assert.equal(badge(small), '1 of 2 outside the healthy range');
  assert.equal(now(small).querySelector('.badge').querySelector('.sr').textContent, ' the healthy range');
  assert.equal(blocks(small)[0].querySelector('.told').querySelector('.sr').textContent, 'readings ');
  assert.equal(small.shadowRoot.querySelector('.sub').firstChild.textContent ?? '', 'TEST');
  assert.equal(blocks(small)[1].querySelectorAll('rect.strip').length, DATES.length, 'the small card draws the strip too');
  const headed = await card(OUT_TODAY, { headed: '' });
  assert.equal(badge(headed), '1 of 2 outside the healthy range');
  assert.equal(now(headed).querySelector('.newest'), null);
  assert.equal(seen(now(headed)), '1 of 2 outside the healthy range');
  assert.equal(now(headed).querySelector('.badge').querySelector('.sr'), null);
});

test('each place that changes with the day keeps the same room on every day and at rest, so no chart moves', async () => {
  // Newest inside its range and once outside it; values of two lengths; a check that was both; days with no reading.
  const mixed = feed(IN_TODAY);
  mixed.measures[0].points[4].value = 0.2;
  mixed.measures[0].points[7].value = 0.095;
  mixed.measures[0].points.splice(2, 1);
  mixed.measures[1].points.splice(-2);
  const alone = feed(IN_TODAY);
  alone.measures.pop();
  alone.measures[0].points[4].value = 0.2;
  const later = { ...feed(OUT_TODAY), asOf: '2027-01-18T21:00:00Z' }; // a page that heads the card, and an older newest day
  const text = (node) => node.textContent.replace(/\d/g, '0').replace(/[A-Z][a-z]{2} 0+/g, 'a day');
  /** What a place has room for: each thing in it, seen or not. What stands one over the other is in no order. */
  const room = (node) => (node.classList?.contains('stack') || node.classList?.contains('means')
    ? `[${[...new Set([...node.children].map(text).filter(Boolean))].sort().join('|')}]` : node.children?.length ? [...node.children].map(room).join(' ') : text(node));
  for (const [given, more] of [[mixed, {}], [mixed, { compact: '' }], [mixed, { headed: '' }], [alone, {}], [later, { headed: '' }]]) {
    const view = await card(IN_TODAY, more, given);
    const key = (name) => view.shadowRoot.querySelector('.charts').dispatchEvent({ type: 'keydown', key: name, preventDefault() {} });
    const rows = () => blocks(view).map((block) => `${room(named(block))} / ${room(block.querySelector('.told'))}`);
    const line = () => [...now(view).children].map((one) => (one.classList.contains('stack') ? room(one).replace(/\|?on a day/, '') : text(one))).join(' ');
    const [rest, top] = [rows(), line()];
    if (given !== later) assert.ok(rest[0].includes('Outside its range'), 'the words have their room although the newest reading is inside');
    assert.ok(rest[0].includes('[0.0%|00.0%') || given !== mixed, 'and so has each length of value');
    for (let i = 0; i < DATES.length; i += 1) {
      key('ArrowLeft');
      assert.deepEqual(rows(), rest);
      assert.equal(line(), top);
    }
    // The day pointed at stands over the newest day, or over the badge where that day is not said, and adds no place.
    assert.equal(pointed(view).parentNode.className, 'stack');
    assert.equal(pointed(view).parentNode.children.length, 2);
    key('Escape');
    assert.deepEqual(rows(), rest);
  }
  const view = await card(IN_TODAY);
  assert.equal(rule(view, ':is(.means, .stack) > *', 'grid-area'), '1 / 1', 'one over the other');
});
