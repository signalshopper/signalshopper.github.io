// The "Largest" line over the symbol page's Heat map breaks between its groups and nowhere else (plan item
// heat-map-largest-line-breaks-with-intent): the cell's name, then the measure, then the money and the age together. So "old"
// never stands alone on a line, and no line starts or ends with a dot. Its words are the ones it had.
//
// The view is drawn in the stand-in document from a demo provider's feed, whose numbers are made up. The stand-in lays
// nothing out, so where the lines break in a browser is held here by the groups and by the rules that lay them out.
//
// This test is the front end's own, brought here with the script it holds. It differs from the front end's in how the
// scripts are loaded: the site's package.json does not mark .js files as modules, so they are copied into a folder that does.
import test from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { world } from './stand-in-document.mjs';

const scripts = mkdtempSync(join(tmpdir(), 'heatmap-largest-line-'));
const load = (name) => import(pathToFileURL(join(scripts, name)));
cpSync(new URL('../signals/src/', import.meta.url), scripts, { recursive: true });
writeFileSync(join(scripts, 'package.json'), '{"type":"module"}');
const { SignalHeatmap } = await load('signal-heatmap.js');
rmSync(scripts, { recursive: true, force: true });
const file = (path) => readFileSync(new URL(`../signals/${path}`, import.meta.url), 'utf8');
const SOURCE = file('src/signal-heatmap.js');
globalThis.matchMedia = () => ({ matches: false });

/** The line of a map drawn from a feed: on the symbol page, or as another page has it. */
async function drawn(path, attributes, change = () => {}) {
  const feed = JSON.parse(file(path));
  change(feed);
  world.answers['invented-grid.json'] = feed;
  const view = new SignalHeatmap();
  view.connected = true;
  for (const [name, value] of Object.entries({ src: 'invented-grid.json', symbol: feed.symbol, ...attributes })) view.setAttribute(name, value);
  const loaded = new Promise((resolve) => { view.addEventListener('ss-loaded', resolve); });
  view.connectedCallback();
  await loaded;
  const line = view.shadowRoot.querySelector('.read');
  view.disconnectedCallback();
  return line;
}
const GAPS = 'providers/demo-made-up/grid-QQQ.json';
const GAMMA = 'providers/demo-dealer-gamma/grid-SPY.json';
const longName = (feed) => { feed.valueName = "gap to the invented model's price"; delete feed.contractSize; };
const parts = (group) => group.children.map((part) => part.textContent);

test('on the symbol page the line is the name, then the measure, then the money and the age in one group', async () => {
  const line = await drawn(GAPS, { 'data-symbol-panel': '' }, longName);
  const [first, rest, ...more] = line.children;
  assert.equal(more.length, 0);
  assert.equal(first.className, 'd-group');
  assert.equal(rest.className, 'd-rest');
  assert.deepEqual(rest.children.map((group) => group.className), ['d-group', 'd-group']);
  const [lead, name] = parts(first);
  assert.equal(lead, 'Largest: ');
  assert.match(name, /^QQQ \d+ (call|put), \w+ \d+$/);
  const [measure, tail] = rest.children.map(parts);
  assert.equal(measure.length, 1);
  assert.match(measure[0], /^gap to the invented model's price [+-]\d+%$/);
  assert.equal(tail.length, 2);
  assert.match(tail[0], /^[+-]\$\d+\.\d\d$/);
  assert.match(tail[1], /^\d.* old$/);
});

test('its words and its title are those of the line on every other page, which is laid out as it was', async () => {
  const [here, there] = [await drawn(GAPS, { 'data-symbol-panel': '' }), await drawn(GAPS, {})];
  assert.equal(here.textContent, there.textContent);
  assert.equal(here.title, there.title);
  assert.match(here.title, / · .* · .* old$/);
  assert.equal(there.querySelector('.d-group'), null);
  assert.equal(there.children[0].textContent, 'Largest: ');
});

test('a map with no money and no age, as dealer gamma\'s, has no third group', async () => {
  const line = await drawn(GAMMA, { 'data-symbol-panel': '' });
  assert.equal(line.children[1].children.length, 1);
  assert.match(line.textContent, /^Largest: SPY \d+, \w+ \d+[+-]\$/);
});

test('a map with ages and no money has the age with the measure, never on a line of its own', async () => {
  const line = await drawn(GAPS, { 'data-symbol-panel': '' }, (feed) => { for (const panel of feed.panels) { delete panel.market; delete panel.model; } });
  const groups = line.children[1].children.map(parts);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].length, 2);
  assert.match(groups[0][0], /[+-]\d+%$/);
  assert.match(groups[0][1], /^\d.* old$/);
});

test('a line breaks between groups only, and the dot of a group that starts a line is cut away', () => {
  const css = SOURCE.replace(/\/\*[\s\S]*?\*\//g, '');
  const rule = (selector) => css.split('\n').filter((row) => row.startsWith(`${selector} {`)).join('\n');
  const line = ':host([data-symbol-panel]) .read:not(.idle)';
  assert.match(rule(line), /display: flex;/);
  // The line reaches one dot's width further left, and that strip is cut away: there stands the dot of a group that
  // starts a line, and nothing else, since each group keeps its words clear of it.
  assert.match(rule(line), /margin-left: calc\(-1 \* var\(--_dot\)\);/);
  assert.match(rule(line), /clip-path: inset\(0 0 0 var\(--_dot\)\);/);
  assert.match(rule('.d-group'), /padding-left: var\(--_dot\);/);
  assert.match(rule('.d-group::before'), /content: "·";.* width: var\(--_dot\); margin-left: calc\(-1 \* var\(--_dot\)\);/);
  // The first group always starts the line. A dot of its own would be read by a screen reader before "Largest:".
  assert.match(rule('.read > .d-group::before'), /content: "";/);
  // All but the name wraps as one, and then within itself.
  assert.match(rule(`${line}, .d-rest`), /flex-wrap: wrap;/);
  assert.match(rule('.d-rest'), /display: flex;/);
  // Beside the card's buttons the line asks for its widest group's room, so a group is not broken there to keep the
  // buttons on its line: they go under it. It asks for no more than the card has.
  assert.match(rule(line), /flex-basis: min-content; max-width: calc\(100% \+ var\(--_dot\)\);/);
  assert.match(rule('.d-group'), /width: max-content; max-width: 100%; min-width: 0; text-wrap: balance;/);
  // Words longer than the card is wide go on under themselves, and are not cut off.
  for (const selector of ['.d-rest', '.d-group']) assert.match(rule(selector), /min-width: 0;/);
  assert.doesNotMatch(rule('.d-group'), /nowrap/);
});
