// A tile of the view strip that the keyboard comes to stands whole in the strip (plan item view-strip-tabbed-tile-partly-outside).
// The strip is the row of tiles at the top of the Providers and Symbols pages, one for each card. A browser can leave a tile
// cut at the strip's edge when Tab comes to it. The stand-in document lays nothing out, so the tiles' places are given here.
//
// This test is the front end's own, one of those in its view-strip.test.mjs, brought here with the script it holds. It differs
// in how the scripts are loaded: the site's package.json does not mark .js files as modules, so they are copied into a folder that does.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { focus } from './stand-in-document.mjs';

const scripts = mkdtempSync(join(tmpdir(), 'strip-tabbed-tile-'));
const load = (name) => import(pathToFileURL(join(scripts, name)));
cpSync(new URL('../signals/src/', import.meta.url), scripts, { recursive: true });
writeFileSync(join(scripts, 'package.json'), '{"type":"module"}');
const { SignalViewStrip } = await load('signal-view-strip.js');
rmSync(scripts, { recursive: true, force: true });

const TILES = [
  { key: 'desk', name: 'Your desk’s notes' },
  { key: 'profile', name: 'Dealer gamma profile' },
  { key: 'zones', name: 'Probability zones' },
  { key: 'grid', name: 'Heat map' },
];
const drawn = [];
afterEach(() => { for (const view of drawn.splice(0)) view.connected = false; focus.node = null; });

function strip(tiles = TILES) {
  const view = new SignalViewStrip();
  drawn.push(view);
  view.connected = true;
  view.tiles = tiles;
  return view;
}
const buttons = (view) => view.shadowRoot.querySelectorAll('button.tile');

test('a tile the keyboard comes to stands whole in the strip, clear of the arrows, and one a pointer pressed is not moved', () => {
  // Tiles of 128 pixels with 8 between them, in a strip of 330: a part of the third is in sight, and none of the fourth.
  const ROOM = 330, WIDE = 128;
  const view = strip();
  const rail = view.shadowRoot.querySelector('.rail');
  const slid = [];
  Object.defineProperties(rail, { clientWidth: { value: ROOM }, scrollWidth: { value: 4 * WIDE + 3 * 8 + 4 } });
  rail.scrollTo = ({ left, behavior }) => { slid.push(behavior); rail.scrollLeft = Math.min(Math.max(0, left), rail.scrollWidth - ROOM); };
  buttons(view).forEach((tile, at) => Object.assign(tile, { offsetLeft: 2 + at * (WIDE + 8), offsetWidth: WIDE }));
  const come = (at, byKeys = true) => {
    const tile = buttons(view)[at];
    tile.matches = (selector) => selector === ':focus-visible' && byKeys;
    rail.dispatchEvent({ type: 'focusin', target: tile });
    return { left: tile.offsetLeft - rail.scrollLeft, right: tile.offsetLeft + WIDE - rail.scrollLeft };
  };
  // Forward and back: each stands whole, 44 pixels off the arrows but at the strip's own ends.
  for (const at of [0, 1, 2, 3, 2, 1, 0]) {
    const { left, right } = come(at);
    assert.ok(left >= (at === 0 ? 0 : 44), `tile ${at} begins at ${left}`);
    assert.ok(right <= (at === 3 ? ROOM : ROOM - 44), `tile ${at} ends at ${right} of ${ROOM}`);
  }
  assert.deepEqual(slid, Array(7).fill('instant'), 'at once each time, so that no slide under way carries it off');
  // A pointer's press leaves the tiles where they are, whichever tile it was.
  slid.length = 0;
  assert.ok(come(2, false).right > ROOM);
  assert.deepEqual(slid, []);
  // The card in view brings its own tile into sight by the same measure, and glides.
  view.current = 'zones';
  assert.deepEqual([slid, rail.scrollLeft], [['smooth'], 2 + 2 * (WIDE + 8) + WIDE - ROOM + 44]);
  view.current = 'profile';
  assert.deepEqual(slid, ['smooth', 'smooth']);
});
