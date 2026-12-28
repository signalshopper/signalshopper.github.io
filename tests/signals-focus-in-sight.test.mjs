// A press on a button of the view strip slides the page to a card. When a Shift+Tab ends that slide on the way, the control
// that takes the focus is brought into sight (signals/src/view-strip-wiring.js). The page here is a small invented one: the
// strip is the window's top 100 pixels, the window is 900 tall, and one control stands where a case puts it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

// The site's package.json does not mark .js files as modules. They are copied into a folder that does, and read from there.
const copy = mkdtempSync(join(tmpdir(), 'signals-focus-in-sight-'));
let wireStrip;
try {
  cpSync(new URL('../signals/src/', import.meta.url), copy, { recursive: true });
  writeFileSync(join(copy, 'package.json'), '{"type":"module"}');
  ({ wireStrip } = await import(pathToFileURL(join(copy, 'view-strip-wiring.js'))));
} finally {
  rmSync(copy, { recursive: true, force: true });
}

const heard = {};
let frames = [];
Object.assign(globalThis, {
  document: { documentElement: { style: {}, scrollHeight: 6000 } },
  getComputedStyle: () => ({ scrollPaddingTop: '0px' }),
  matchMedia: () => ({ matches: false }),
  requestAnimationFrame: (run) => frames.push(run),
  addEventListener: (type, run) => { (heard[type] ??= []).push(run); },
  scrollBy() {}, scrollY: 1000, innerHeight: 900,
});
const frame = () => { const now = frames; frames = []; for (const run of now) run(); };
const box = (top, bottom) => () => ({ top, bottom, left: 0, width: 100, height: bottom - top });

let press;
const strip = {
  hidden: false, style: {}, contains: () => false, getBoundingClientRect: box(0, 100),
  addEventListener: (type, run) => { press = () => run({ detail: { key: 'card' } }); },
};
const card = {
  hidden: false, style: {}, contains: () => false, getBoundingClientRect: box(500, 900),
  hasAttribute: () => true, focus() {}, scrollIntoView() {},
};
wireStrip(strip, { cards: () => [['card', card]] });

/** Press a button of the strip, move the focus to a control at `top` while the page slides, and answer what is asked of it. */
function asksFor(top, { byKeys = true } = {}) {
  const asked = [];
  const control = {
    getBoundingClientRect: box(top, top + 20), contains: (one) => one === control, matches: () => byKeys,
    getRootNode: () => ({ elementFromPoint: () => (top >= 0 ? control : null) }), scrollIntoView: (how) => asked.push(how),
  };
  press();
  for (const run of heard.focusin) run({ target: control });
  for (let i = 0; i < 4; i += 1) frame();
  return asked;
}

test('a control the keyboard reaches while the page slides is brought into sight when it is not', () => {
  const once = [{ behavior: 'auto', block: 'nearest' }];
  assert.deepEqual(asksFor(50), once, 'behind the strip');
  assert.deepEqual(asksFor(102), once, 'its focus ring behind the strip');
  assert.deepEqual(asksFor(-60), once, 'out of the window above');
  assert.deepEqual(asksFor(890), once, 'under the window\'s foot');
});

test('a control in sight, or one a mouse pressed, stays where it is', () => {
  assert.deepEqual(asksFor(105), []);
  assert.deepEqual(asksFor(400), []);
  assert.deepEqual(asksFor(50, { byKeys: false }), []);
});
