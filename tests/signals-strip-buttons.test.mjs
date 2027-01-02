// The buttons of the view strip on a phone or in a short window (signals/src/signal-view-strip.js): the provider stands under
// the name, and a button answers a tap on more than its drawn height, with the strip as tall as it was. The rules are read
// from the script's own style sheet, so this says what is written there and not what a browser draws.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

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

test('the QQQ and IWM provider labels fit between the arrows at 320 and 375', async () => {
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
  // As in the page-head test, load the site's own scripts as modules.
  const scripts = mkdtempSync(join(tmpdir(), 'strip-labels-'));
  let providerLabel;
  try {
    cpSync(new URL('../signals/src/', import.meta.url), scripts, { recursive: true });
    writeFileSync(join(scripts, 'package.json'), '{"type":"module"}');
    ({ providerLabel } = await import(pathToFileURL(join(scripts, 'page-states.js'))));
  } finally {
    rmSync(scripts, { recursive: true, force: true });
  }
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
