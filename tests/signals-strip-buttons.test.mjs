// The buttons of the view strip on a phone or in a short window (signals/src/signal-view-strip.js): the provider stands under
// the name, and a button answers a tap on more than its drawn height, with the strip as tall as it was. The rules are read
// from the script's own style sheet, so this says what is written there and not what a browser draws.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import './stand-in-document.mjs';

// As in the page-head test, load the site's own scripts as modules.
const scripts = mkdtempSync(join(tmpdir(), 'strip-labels-'));
let providerLabel, SignalViewStrip, DIFFER_NAME;
try {
  cpSync(new URL('../signals/src/', import.meta.url), scripts, { recursive: true });
  writeFileSync(join(scripts, 'package.json'), '{"type":"module"}');
  ({ providerLabel } = await import(pathToFileURL(join(scripts, 'page-states.js'))));
  ({ DIFFER_NAME } = await import(pathToFileURL(join(scripts, 'differ.js'))));
  ({ SignalViewStrip } = await import(pathToFileURL(join(scripts, 'signal-view-strip.js'))));
} finally {
  rmSync(scripts, { recursive: true, force: true });
}

const strip = readFileSync(new URL('../signals/src/signal-view-strip.js', import.meta.url), 'utf8');

// On the Symbols page the strip is a direct child of the research page.
const inside = readFileSync(new URL('../assets/inside.css', import.meta.url), 'utf8');
const research = readFileSync(new URL('../assets/research.css', import.meta.url), 'utf8');
assert.match(research, /\.research > :not\(\.site-header, dialog\) \{ width: var\(--width\);/);
const [, limit, percent] = /--width: min\((\d+)px, (\d+)%\);/.exec(inside).map(Number);
const railWidth = width => Math.min(limit, width * percent / 100);

test('where there is little room, whose card it is stands under the name, in the height of a tile with a name alone', () => {
  const small = strip.slice(strip.indexOf('@media (max-width: 640px), (max-height: 620px) {'), strip.indexOf('@media (prefers-reduced-motion: reduce) { .rail'));
  const rule = (on) => small.split('\n').map((line) => line.trim()).find((line) => line.startsWith(`${on} {`)) ?? '';
  const px = (on, what) => Number(new RegExp(`${what}: ([\\d.]+)px`).exec(rule(on))?.[1]);
  // The icon beside two lines: the name, and under it whose card it is.
  assert.match(rule('.tile.told'), /display: grid; grid-template-columns: auto auto;/);
  assert.match(rule('.told .ico'), /grid-row: 1 \/ 3;/);
  // The strip stays at the top of the window, so the second line must not make it taller: the two lines and the
  // space round them are as tall as the icon and the space round it in a tile with a name alone.
  const icon = Number(/\.ico \{[^}]*height: (\d+)px/.exec(strip)[1]);
  const alone = icon + 2 * px('.tile', 'padding');
  assert.equal(px('.told .name', 'line-height') + px('.told .by', 'line-height') + 2 * px('.tile.told', 'padding-block'), alone);
  // Nothing else adds to that height: no gap between the two lines, and no pull of the second over the first, which the
  // wide tile has. The next test checks the space for the provider label.
  assert.match(rule('.tile.told'), /row-gap: 0;/);
  assert.match(strip, /^\.by \{ [^}]*margin-top: -5px;/m);
  assert.match(rule('.told .by'), /margin-top: 0;/);
  // A tile with a name alone is as it was: one line, centred beside its icon. A very long name ends in dots.
  assert.match(rule('.tile'), /flex-direction: row; align-items: center;/);
  assert.match(rule('.name'), /max-width: 16em; white-space: nowrap; text-overflow: ellipsis;/);
});

test('the QQQ and IWM provider labels fit between the arrows at 320 and 375', () => {
  const css = strip;
  const small = css.slice(css.indexOf('@media (max-width: 640px), (max-height: 620px) {'), css.indexOf('@media (prefers-reduced-motion: reduce) { .rail'));
  const number = (from, pattern) => Number(pattern.exec(from)?.[1]);
  const size = number(css, /^\.by \{ [^}]*font-size: (\d+)px/m);
  const most = size * number(small, /\.told \.by \{[^}]*max-width: ([\d.]+)em/);
  // Measured in Chrome on the Symbols page: "Second demo pricing provider" is 158 pixels wide at 11. A tenth more
  // is kept for a phone whose own letters are wider.
  const measured = { name: 'Second demo pricing provider', wide: 158 };
  assert.equal(size, 11, 'the size it was measured at');
  assert.ok(most >= measured.wide * 1.1, `${most}px for a name of ${measured.wide}`);
  // These two pages share the long sample name. Other symbols can mix live and sample providers.
  const { providers } = JSON.parse(readFileSync(new URL('../signals/providers.json', import.meta.url), 'utf8'));
  const kinds = (provider) => Object.keys(provider).filter((key) => /\{symbol\}/.test(provider[key]));
  for (const symbol of ['QQQ', 'IWM']) {
    const showing = providers.filter(provider => provider.symbols?.includes(symbol));
    const labels = showing.filter(one => showing.some(two =>
      one !== two && kinds(one).some(kind => kinds(two).includes(kind)))).map(providerLabel);
    assert.deepEqual(labels, ['Demo pricing provider', measured.name], symbol);
  }
  // A provider at the 16em cap can leave just part of the next tile in the rail.
  // The measured sample labels fit even between the two arrow clearances.
  const [, right, left] = /\.tile \{[^}]*padding: \d+px (\d+)px \d+px (\d+)px;/.exec(small).map(Number);
  const frame = left + number(css, /\.ico \{[^}]*width: (\d+)px/) + number(small, /\.tile\.told \{[^}]*column-gap: (\d+)px/) + right + 2;
  const clearance = number(css, /\.rail \{[^}]*scroll-padding-inline: (\d+)px/);
  const gap = number(css, /\.rail \{[^}]*gap: (\d+)px/);
  for (const width of [320, 375]) {
    const room = railWidth(width);
    assert.ok(frame + measured.wide <= room - 2 * clearance, `label at ${width}`);
    assert.ok(clearance + frame + most + gap < room, `start of the next tile at ${width}`);
  }
});

test('where there is little room a tile answers a tap on 44 pixels or more, and the strip is as tall as it was', () => {
  const small = strip.slice(strip.indexOf('@media (max-width: 640px), (max-height: 620px) {'), strip.indexOf('@media (prefers-reduced-motion: reduce) { .rail'));
  const rule = (on, from = small) => from.split('\n').map((line) => line.trim()).find((line) => line.startsWith(`${on} {`)) ?? '';
  const px = (on, what, from) => Number(new RegExp(`${what}: (-?[\\d.]+)(?:px)?[ ;]`).exec(rule(on, from))?.[1]);
  const drawn = Number(/\.ico \{[^}]*height: (\d+)px/.exec(strip)[1]) + 2 * px('.tile', 'padding') + 2 * 1; // and its two borders
  assert.equal(drawn, 38);
  // What answers stands over and under the tile, measured from inside its border.
  const over = -px('.tile::after', 'inset') - 1;
  assert.match(rule('.tile::after'), /content: ""; position: absolute;/);
  assert.match(rule('.tile'), /position: relative;/);
  assert.ok(drawn + 2 * over >= 44, `${drawn + 2 * over}px answer`);
  // The rail cuts off what stands out of it, so the room is inside the rail, and the strip has none beside that.
  const room = px('.rail', 'padding-block');
  assert.ok(room >= over, 'none of it is cut off');
  assert.equal(px('nav', 'padding'), 0);
  assert.equal(drawn + 2 * room, 54, 'the strip stays at the top of the window, and is no taller for it');
  // Two tiles beside each other do not reach into one another, and the last does not reach past the rail's end.
  const gap = px('.rail', 'gap', strip.slice(0, strip.indexOf('@media (max-width: 640px)')));
  assert.ok(2 * over <= gap, 'side by side, each keeps to its half of the gap');
  assert.ok(-px('.tile:last-child::after', 'right') - 1 <= 2);
});

test('the strip knows at which ends tiles are out of sight: its arrows and its fade follow a slide, and a name that grew', () => {
  const ROOM = 330;
  const view = new SignalViewStrip();
  const TILES = [{ key: 'zones', name: 'Probability zones' }, { key: 'grid', name: 'Heat map' }];
  view.tiles = TILES;
  const rail = view.shadowRoot.querySelector('.rail');
  const [back, on] = ['.go.back', '.go.on'].map((one) => view.shadowRoot.querySelector(one));
  let all = 700;
  Object.defineProperties(rail, { clientWidth: { value: ROOM }, scrollWidth: { get: () => all } });
  const at = (left) => { rail.scrollLeft = left; rail.dispatchEvent({ type: 'scroll' }); return [rail.classList.contains('back'), rail.classList.contains('on')]; };
  const arrows = () => [!back.hidden, !on.hidden];
  for (const [left, ends] of [[0, [false, true]], [100, [true, true]], [all - ROOM, [true, false]], [0, [false, true]]]) {
    assert.deepEqual(at(left), ends, `the fade, slid by ${left}`);
    assert.deepEqual(arrows(), ends, `the arrows, slid by ${left}`);
  }
  // Every tile in sight: nothing fades.
  all = ROOM;
  assert.deepEqual(at(0), [false, false]);
  assert.deepEqual(arrows(), [false, false]);
  // The same cards with a longer name: the strip is told by nothing else that its tiles are wider now.
  all = 420;
  view.tiles = TILES.map((tile, i) => (i ? tile : { ...tile, name: 'A longer heading than it had' }));
  assert.deepEqual([rail.classList.contains('on'), arrows()[1]], [true, true]);
});

test('a finger has a fade where a pointer has an arrow, and the fade leaves a name that stands whole easy to read', () => {
  const css = strip;
  const from = css.indexOf('@media (pointer: coarse) {');
  const finger = css.slice(from, css.indexOf('\n}\n', from));
  assert.match(finger, /\.go \{ display: none; \}/);
  // The tiles fade, and no colour is laid over them: the page behind the strip is not one colour.
  assert.doesNotMatch(finger, /background|--_page/);
  const rule = (on) => finger.split('\n').map((line) => line.trim()).find((line) => line.startsWith(`${on} {`)) ?? '';
  for (const [end, way] of [['on', 'left'], ['back', 'right']]) {
    for (const prefix of [' ', '-webkit-']) assert.ok(rule(`.rail.${end}`).includes(`${prefix}mask-image: linear-gradient(to ${way}, var(--_fade));`), `${end}, ${prefix}`);
  }
  // Slid between its ends it fades at both, and each fade takes away only its own.
  assert.match(finger, /\.rail\.back\.on \{[^}]*[^-]mask-image: linear-gradient\(to left, var\(--_fade\)\), linear-gradient\(to right, var\(--_fade\)\); mask-composite: intersect;/);
  assert.match(finger, /\.rail\.back\.on \{[^}]*-webkit-mask-composite: source-in;/);
  // Nowhere else: a pointer's strip is as it was.
  assert.doesNotMatch(css.slice(0, from) + css.slice(from + finger.length), /mask-/);
  // How much of a tile is left, by how far in from the strip's end. A whole tile at the very end has its own space and
  // border there, 12 pixels, and then its name.
  const [, part, near, whole] = /--_fade: transparent, rgba\(0, 0, 0, ([\d.]+)\) (\d+)px, #000 (\d+)px;/.exec(finger).map(Number);
  const small = css.slice(css.indexOf('@media (max-width: 640px), (max-height: 620px) {'), css.indexOf('@media (prefers-reduced-motion: reduce) { .rail'));
  const [, right] = /\.tile \{[^}]*padding: \d+px (\d+)px \d+px \d+px;/.exec(small).map(Number);
  assert.ok(near <= right + 1, 'the strong part of the fade ends before a name can begin');
  assert.ok(part >= 0.8, 'the last letter of a name keeps four fifths of its strength at the least');
  // A tile the strip brings into sight stands 44 clear of the ends, so the whole of it is out of the fade.
  assert.ok(whole > near && whole <= 44);
});

// The Symbols page with both demo grids loaded. The comparison has no provider,
// so its icon and padding come from the single-line tile.
const touch = strip.split('@media (pointer: coarse) and (max-width: 640px) {')[1]?.split('\n}')[0];
const [, gap, left, right] = /\.tile\.told \{ column-gap: (\d+)px; padding-inline: (\d+)px (\d+)px;/.exec(touch).map(Number);
const icon = Number(/\.told \.ico \{ width: (\d+)px;/.exec(touch)[1]);
const [, strength, near, fade] = /--_fade: transparent, rgba\(0, 0, 0, ([\d.]+)\) (\d+)px, #000 (\d+)px;/.exec(touch).map(Number);
const [, between, edge] = /\.rail \{ display: flex; gap: (\d+)px;[^}]* padding: (\d+)px;/.exec(strip).map(Number);
const [, plainGap, plainRight, plainLeft] = /\.tile \{ position: relative;[^}]*gap: (\d+)px; padding: \d+px (\d+)px \d+px (\d+)px;/.exec(strip).map(Number);
const plainIcon = Number(/^\.ico \{[^}]*width: (\d+)px;/m.exec(strip)[1]);
const labelWidths = { 'Demo pricing provider': 117, 'Second demo pricing provider': 158 };
const providerWidth = label => 2 + left + icon + gap + label + right;

test('both ends show more tiles and the comparison icon fits at the start at 412 and 414', () => {
  // The same sample labels (measured at 11px and rounded up) flank the comparison at both ends.
  const pair = Object.values(labelWidths).reduce((total, label) => total + providerWidth(label), 0);
  for (const width of [412, 414]) {
    const peek = railWidth(width) - edge - pair - 2 * between;
    assert.ok(peek >= 1 + plainLeft + plainIcon, `only ${peek}px of the comparison at ${width}`);
    assert.ok(peek - fade >= 1 + plainLeft, 'the next icon starts before the fade');
    assert.ok(peek - fade >= 1 + plainRight, 'at the far end, the previous tile extends past the fade');
  }
  assert.ok(near <= right + 1 && strength >= 0.8 && fade > near, 'keep the strong fade off the label');
  assert.ok(icon >= 20 && between >= 8, 'retain a readable icon and separate tap targets');
});

test('keyboard focus stays clear of both fades through the five sample tiles', () => {
  const outline = Number(/\.tile:focus-visible \{ outline: (\d+)px/.exec(strip)[1]);
  const offset = Number(/outline-offset: (\d+)/.exec(touch)?.[1] ?? /outline-offset: (\d+)/.exec(strip)[1]);
  const ring = outline + offset;
  const pair = (icon, name) => Object.keys(labelWidths).map(by => ({ key: icon + by, icon, name, by }));
  const view = new SignalViewStrip();
  const sample = [...pair('grid', 'Heat map'), { key: 'differ', name: DIFFER_NAME }, ...pair('contracts', 'Contract history')];
  view.tiles = sample;
  const rail = view.shadowRoot.querySelector('.rail');
  const tiles = rail.querySelectorAll('button.tile');
  assert.deepEqual(tiles.map(tile => tile.classList.contains('told')), [true, true, false, true, true]);
  let x = edge;
  tiles.forEach((tile, at) => {
    // Allow the full 16em at 12px for the comparison heading.
    const { by } = sample[at];
    const wide = by ? providerWidth(labelWidths[by]) : 2 + plainLeft + plainIcon + plainGap + 16 * 12 + plainRight;
    Object.assign(tile, { offsetLeft: x, offsetWidth: wide });
    tile.matches = selector => selector === ':focus-visible';
    x += wide + between;
  });
  const all = x - between + edge;
  for (const width of [412, 414]) {
    const room = Math.round(railWidth(width));
    Object.defineProperties(rail, { clientWidth: { value: room, configurable: true }, scrollWidth: { value: all } });
    rail.scrollLeft = 0;
    rail.scrollTo = ({ left }) => {
      rail.scrollLeft = Math.min(Math.max(0, left), all - room);
      rail.dispatchEvent({ type: 'scroll' });
    };
    for (const at of [0, 1, 2, 3, 4, 3, 2, 1, 0]) {
      const tile = tiles[at];
      rail.dispatchEvent({ type: 'focusin', target: tile });
      const start = tile.offsetLeft - rail.scrollLeft;
      const back = rail.classList.contains('back'), on = rail.classList.contains('on');
      if (at === 0 || at === 4) assert.deepEqual([back, on], [at === 4, at === 0]);
      assert.ok(start - ring >= (back ? fade : 0), `left of tile ${at} at ${width}`);
      assert.ok(start + tile.offsetWidth + ring <= room - (on ? fade : 0), `right of tile ${at} at ${width}`);
    }
  }
});
