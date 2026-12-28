// The buttons of the view strip on a phone or in a short window (signals/src/signal-view-strip.js): the provider stands under
// the name, and a button answers a tap on more than its drawn height, with the strip as tall as it was. The rules are read
// from the script's own style sheet, so this says what is written there and not what a browser draws.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const strip = readFileSync(new URL('../signals/src/signal-view-strip.js', import.meta.url), 'utf8');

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
  // wide tile has. And a long provider's name ends in dots, so a tile is not as wide as that name.
  assert.match(rule('.tile.told'), /row-gap: 0;/);
  assert.match(strip, /^\.by \{ [^}]*margin-top: -5px;/m);
  assert.match(rule('.told .by'), /margin-top: 0; max-width: 11em;/);
  // A tile with a name alone is as it was: one line, centred beside its icon. A very long name ends in dots.
  assert.match(rule('.tile'), /flex-direction: row; align-items: center;/);
  assert.match(rule('.name'), /max-width: 16em; white-space: nowrap; text-overflow: ellipsis;/);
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
