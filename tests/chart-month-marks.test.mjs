// A month's name along the bottom of a chart keeps clear of a date with its day. Nearer than its own width, the two read as
// one: "Dec Dec 21" at the end of Model Health on a phone. In a row whose months stand as close among themselves, a date
// keeps no more than they do. Three charts write both: Model Health, the expected moves and the running total of the trades.
//
// The charts are drawn in a stand-in document (tests/stand-in-document.mjs), from the samples in signals/providers/, whose
// numbers are invented. The stand-in lays nothing out, so a test says how wide a chart is, and a word is as wide as the chart
// itself takes it to be. No browser is started.
//   node --test tests/*.test.mjs
//
// This test and the stand-in are the front end's own, brought here with the four scripts they hold. They differ from the
// front end's in how the scripts are loaded, below, and in where the samples lie.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { world, focus } from './stand-in-document.mjs';

const root = new URL('../', import.meta.url);

// The site's package.json does not mark .js files as modules. The modules are copied as they are, at the start of
// each run, into a folder that does, and imported from there. The copy is taken away as soon as they are in.
const copy = mkdtempSync(join(tmpdir(), 'chart-month-marks-'));
const [{ dateRoom, stamper, svg }, { SignalHealth }, { SignalMoves }, { SignalTrades }] = await (async () => {
  try {
    cpSync(new URL('signals/src/', root), copy, { recursive: true });
    writeFileSync(join(copy, 'package.json'), '{"type":"module"}');
    const loaded = [];
    for (const name of ['chart.js', 'signal-health.js', 'signal-moves.js', 'signal-trades.js']) loaded.push(await import(pathToFileURL(join(copy, name))));
    return loaded;
  } finally {
    rmSync(copy, { recursive: true, force: true });
  }
})();

const CHARTS = [
  ['health', SignalHealth, 'demo-symbol-health', {}],
  ['moves', SignalMoves, 'demo-expected-move', {}],
  ['trades', SignalTrades, 'demo-normalized-profit', {}],
];
const LETTER = 6.2; // px: what a chart counts for each letter
const NAME = 3 * LETTER; // so a month's name is as wide as this
const DATE = /^[A-Z][a-z]{2} \d{1,2}$/, MONTH = /^[A-Z][a-z]{2}( \d{4})?$/;

/** The words along the bottom of the last chart that has dates, from left to right, each as { text, from, to }. */
const bottom = (words) => words.filter((one) => DATE.test(one.textContent) || MONTH.test(one.textContent) || one.textContent === 'Next').map((one) => {
  const size = one.textContent.length * LETTER, x = Number(one.getAttribute('x')), anchor = one.getAttribute('text-anchor');
  const from = anchor === 'end' ? x - size : anchor === 'middle' ? x - size / 2 : x;
  return { text: one.textContent, from, to: from + size };
}).sort((a, b) => a.from - b.from);
const said = (words) => words.map((one) => one.text).join(' ');

/** One chart at one width: what is written along its bottom; `marks`, where it marks the first day of each month; and `bars`, the middle of each bar. */
async function drawn([kind, View, folder, more], width) {
  world.layout = () => ({ clientWidth: width });
  world.answers = { [`${kind}-AAPL.json`]: JSON.parse(readFileSync(new URL(`signals/providers/${folder}/${kind}-AAPL.json`, root), 'utf8')) };
  focus.node = null;
  const view = new View();
  view.connected = true;
  try {
    for (const [name, value] of Object.entries({ src: `${kind}-{symbol}.json`, symbol: 'AAPL', ...more })) view.setAttribute(name, value);
    const done = new Promise((resolve) => view.addEventListener('ss-loaded', resolve));
    view.connectedCallback();
    await done;
    const lines = [...view.shadowRoot.querySelectorAll('.axis line')].filter((line) => line.getAttribute('x1') === line.getAttribute('x2'));
    const marks = [...new Set(lines.map((line) => Number(line.getAttribute('x1'))))].sort((a, b) => a - b); // Model Health marks them under each of its charts
    const bars = [...view.shadowRoot.querySelectorAll('rect.bar')].map((bar) => Number(bar.getAttribute('x')) + Number(bar.getAttribute('width')) / 2);
    return { words: bottom([...view.shadowRoot.querySelectorAll('.axis text')]), marks, bars };
  } finally {
    view.connected = false;
    view.disconnectedCallback();
    world.layout = () => null;
  }
}

for (const chart of CHARTS) {
  test(`${chart[0]}: at every width, a month's name is clear of a date with its day, and it is there where it is clear`, async () => {
    for (let width = 240; width <= 900; width += 2) {
      const { words, marks } = await drawn(chart, width);
      assert.ok(words.some((one) => DATE.test(one.text)), `${width}: a date with its day, in "${said(words)}"`);
      // What the months' names have between them, if each had its name: where that is a name's width, a date keeps it too.
      const between = Math.min(...marks.slice(1).map((x, i) => x - marks[i])) - NAME;
      const room = between >= NAME ? NAME : 8;
      const clear = (from, to, other) => from - other.to >= (DATE.test(other.text) ? room : 8) || other.from - to >= (DATE.test(other.text) ? room : 8);
      words.forEach((one, i) => {
        const after = words[i + 1];
        if (!after) return;
        const apart = after.from - one.to, pair = `${width}: "${one.text}" and "${after.text}" are ${apart.toFixed(1)} px apart, in "${said(words)}"`;
        assert.ok(apart >= 8 - 0.1, pair);
        if ([one, after].some(({ text }) => DATE.test(text)) && [one, after].some(({ text }) => MONTH.test(text))) assert.ok(apart >= room - 0.1, pair);
      });
      // And not by leaving out more than that: a mark without a name has something in the way of one.
      for (const x of marks) {
        if (words.some((one) => MONTH.test(one.text) && Math.abs((one.from + one.to) / 2 - x) < 0.2)) continue;
        assert.ok(words.some((other) => !clear(x - NAME / 2 - 0.1, x + NAME / 2 + 0.1, other)), `${width}: the mark at ${x} has room for its name, in "${said(words)}"`);
      }
    }
  });
}

test('on a phone and on a tablet: no month stands beside a date as if it were one more word of it, and a close row stays whole', async () => {
  const rows = [];
  for (const [at, width] of [[0, 281], [0, 333], [1, 300], [2, 333], [2, 702], [2, 1194]]) rows.push(`${CHARTS[at][0]} ${width}: ${said((await drawn(CHARTS[at], width)).words)}`);
  assert.deepEqual(rows, [
    'health 281: Jul 30 Oct Dec 2', // it was "Jul 30 Sep Oct Nov Dec 2"
    'health 333: Jul 30 Oct Nov Dec 2', // the limit is named at the right end of its line, which takes 32 px of the axis
    'moves 300: Jul 31 Oct Nov Next', // it was "Jul 31 Sep"
    'trades 333: Feb 6 Apr May Jun Jul Aug Sep Nov 27', // the months stand 9 px apart, and April as far from the date
    'trades 702: Feb 6 Apr May Jun Jul Aug Sep Oct Nov 27', // it was "Feb 6 Mar" and "Nov Nov 27"
    'trades 1194: Feb 6 Mar Apr May Jun Jul Aug Sep Oct Nov Nov 27',
  ]);
});

test('the moves: a month is marked half way between the last bar of one month and the first of the next', async () => {
  const { marks, bars } = await drawn(CHARTS[1], 640);
  assert.equal(marks.length, 5, 'August to December: the first day is July 31');
  for (const at of marks) {
    const next = bars.findIndex((x) => x > at);
    assert.ok(next > 0 && Math.abs((bars[next - 1] + bars[next]) / 2 - at) < 0.2, `the mark at ${at}, between ${bars[next - 1]} and ${bars[next]}`);
  }
});

test('what a date keeps free: a month\'s own width, and in a close row 8 px like every other label', () => {
  assert.equal(dateRoom([]), NAME);
  assert.equal(dateRoom([50]), NAME, 'one month has no other to stand close to');
  assert.equal(dateRoom([50, 150, 250]), NAME);
  assert.equal(dateRoom([50, 50 + 2 * NAME + 0.1]), NAME, 'the names just a name apart');
  assert.equal(dateRoom([50, 50 + 2 * NAME - 0.1]), 8, 'a hair closer');
  assert.equal(dateRoom([50, 150, 180, 280]), 8, 'the closest two count');
});

test('a label keeps free what it asked for, on both sides, from the labels after it; one that asked for nothing keeps 8 px, as before', () => {
  const write = () => { const group = svg('g'); return { stamp: stamper(group, 10), words: () => [...group.childNodes].map((one) => one.textContent) }; };
  // "Dec 21" is six letters, so 37.2 px: from 100 to 137.2. A month's name is 18.6.
  for (const [room, near, far] of [[NAME, NAME - 0.5, NAME + 0.5], [undefined, 7.5, 8.5]]) {
    const { stamp, words } = write();
    assert.equal(stamp(100, 'Dec 21', 'start', room), true);
    assert.equal(stamp(137.2 + near, 'Jan', 'start'), false, `${near} px after it`);
    assert.equal(stamp(100 - near, 'Dec', 'end'), false, `${near} px before it`);
    assert.equal(stamp(137.2 + far, 'Jan', 'start'), true, `${far} px after it`);
    assert.equal(stamp(100 - far, 'Dec', 'end'), true, `${far} px before it`);
    assert.deepEqual(words(), ['Dec 21', 'Jan', 'Dec']);
    // Two months keep 8 px between them whatever the date asked for.
    assert.equal(stamp(137.2 + far + NAME + 7.5, 'Feb', 'start'), false);
    assert.equal(stamp(137.2 + far + NAME + 8.5, 'Feb', 'start'), true);
  }
});
