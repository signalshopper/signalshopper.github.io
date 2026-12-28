// The top list says what the provider puts first once: in the first line of each list. Until December 2026 it said it
// twice in sight. A small card (My Signals' Top 10, 5 Buys and 5 Sells) printed the sentence "The provider puts IWM 330
// put · Dec 11 first of 10 on this list, with gap +43%." right over the line "1 IWM 330 put · Dec 11 +43%". The whole card
// (the Providers page) drew two tiles, "First on one list" and "First on the other", right over the two lists whose
// first lines are those two entries.
//
// The sentence is still there, whole and in its place before the lists, for a screen reader. It stays on show where no
// first line says it: a list that is empty. A list that failed says so in its own place, as before.
//
// The real view is drawn in the stand-in for a browser's document, from invented feeds.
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

const scripts = mkdtempSync(join(tmpdir(), 'top-list-first-once-'));
const load = (name) => import(pathToFileURL(join(scripts, name)));
cpSync(new URL('../signals/src/', import.meta.url), scripts, { recursive: true });
writeFileSync(join(scripts, 'package.json'), '{"type":"module"}');
const { SignalTop10 } = await load('signal-top10.js');
const { readRanked } = await load('readings.js');
const { plainText } = await load('emphasis.js');
const { BASE_CSS } = await load('styles.js');
rmSync(scripts, { recursive: true, force: true });

const SOURCE = readFileSync(new URL('../signals/src/signal-top10.js', import.meta.url), 'utf8');
const entry = (i, side) => ({ symbol: `AB${i}`, type: 'put', expiry: '2027-01-15', strike: 100 + i, market: 2, model: 2.5, edge: (side === 'buy' ? 1 : -1) * (0.4 - i / 100) });
const ranked = (side, count = 10) => ({ format: 'signalshopper.ranked/1', provider: 'invented', side, asOf: '2027-01-04T21:00:00Z', items: Array.from({ length: count }, (_, i) => entry(i, side)) });

const views = [];
afterEach(() => { for (const view of views.splice(0)) view.disconnectedCallback(); });

async function drawn(attributes, answers = { 'ranked-buy.json': ranked('buy'), 'ranked-sell.json': ranked('sell') }) {
  world.answers = answers;
  const view = new SignalTop10();
  views.push(view);
  for (const [name, value] of Object.entries({ src: 'ranked-{side}.json', ...attributes })) view.setAttribute(name, value);
  view.connected = true;
  view.connectedCallback();
  for (let i = 0; i < 40 && !view.shadowRoot.querySelector('.lists'); i += 1) await new Promise((done) => setTimeout(done, 1));
  return view.shadowRoot;
}

const seen = (node) => !node.classList.contains('sr') && !node.hidden;
const firstLine = (list) => list.querySelector('tbody tr').textContent;

test('a small card says its first entry once in sight: in the first line, and the sentence is kept for a screen reader', async () => {
  for (const attributes of [{ compact: '' }, { compact: '', fixed: '', limit: '5' }, { compact: '', fixed: '', limit: '5', side: 'sell' }]) {
    const root = await drawn(attributes);
    const says = root.querySelector('.says');
    const side = attributes.side || 'buy';
    assert.equal(says.textContent, plainText(readRanked([ranked(side)])), 'the sentence is whole');
    assert.match(says.textContent, /^The provider puts AB0 100 put · Jan 15 first of 10 on this list, with gap [+-]40%\.$/);
    assert.ok(!seen(says), `the sentence is out of sight (${JSON.stringify(attributes)})`);
    assert.equal(says.hidden, false, 'and not taken from a screen reader');
    assert.equal(says.getAttribute('aria-hidden'), null);
    // What it said is in the first line under it.
    const line = firstLine(root.querySelector('.list'));
    for (const part of ['1', 'AB0', '100 put · Jan 15', side === 'buy' ? '+40%' : '-40%']) assert.ok(line.includes(part), `${part} in "${line}"`);
    // It comes before the lists, as it did: a screen reader hears it first.
    const body = says.parentElement.children;
    assert.ok(body.indexOf(says) < body.indexOf(root.querySelector('.lists')));
  }
});

test('the whole card draws no tile over its two lists, and keeps the sentence for a screen reader', async () => {
  const root = await drawn({ side: 'both' });
  assert.equal(root.querySelector('.figures'), null, 'no tiles');
  assert.equal(root.querySelector('.fig'), null);
  const says = root.querySelector('.says');
  assert.equal(says.textContent, 'The provider puts AB0 100 put · Jan 15 first on one list, with gap +40%, and AB0 100 put · Jan 15 first on the other, with -40%.');
  assert.ok(!seen(says));
  const lists = root.querySelectorAll('.list');
  assert.equal(lists.length, 2);
  assert.ok(firstLine(lists[0]).includes('+40%') && firstLine(lists[1]).includes('-40%'));
  // Nothing in sight says "First on one list" any more: no new word took its place.
  assert.ok(!root.querySelector('.lists').textContent.includes('First on'));
});

test('the sentence stays on show where no first line says it', async () => {
  // One list, empty: the sentence is the short one, and the list says its own.
  let root = await drawn({ compact: '' }, { 'ranked-buy.json': ranked('buy', 0) });
  assert.equal(root.querySelector('.says').textContent, 'This list is empty.');
  assert.ok(seen(root.querySelector('.says')));
  // Two lists, one of them empty: the sentence says which, and stays.
  root = await drawn({ side: 'both' }, { 'ranked-buy.json': ranked('buy'), 'ranked-sell.json': ranked('sell', 0) });
  assert.match(root.querySelector('.says').textContent, /the other list is empty\.$/);
  assert.ok(seen(root.querySelector('.says')));
  root = await drawn({ side: 'both' }, { 'ranked-buy.json': ranked('buy', 0), 'ranked-sell.json': ranked('sell', 0) });
  assert.equal(root.querySelector('.says').textContent, 'Both lists are empty.');
  assert.ok(seen(root.querySelector('.says')));
});

test('a list that could not be read still says so, and the one that loaded is read to a screen reader', async () => {
  const root = await drawn({ side: 'both' }, { 'ranked-buy.json': ranked('buy') });
  const lists = root.querySelectorAll('.list');
  assert.equal(lists.length, 2);
  assert.ok(lists[1].querySelector('.feed-issue, .error, .state'), 'the failed list says so in its place');
  assert.match(root.querySelector('.says').textContent, /^The provider puts AB0 100 put · Jan 15 first of 10 on this list, with gap \+40%\.$/);
  assert.ok(!seen(root.querySelector('.says')));
});

test('out of sight is the cards\' shared rule for a line kept for a screen reader, and nothing else hides the sentence', () => {
  assert.match(BASE_CSS, /\.sr \{ position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset\(50%\); white-space: nowrap; \}/);
  assert.ok(!/\.says[^{]*\{[^}]*display:\s*none/.test(SOURCE));
  assert.ok(SOURCE.includes("if (firstLinesSay(this.#feeds.map((entry) => entry.feed))) says.className = 'says sr';"));
});
