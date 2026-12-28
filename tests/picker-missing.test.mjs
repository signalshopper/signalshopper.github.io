// The symbol picker's mark for a symbol the run shown has nothing for (src/signal-picker.js, `missing`): the real
// element, drawn in the small stand-in for a browser's document. Such a symbol is struck through as the run line
// strikes it, a screen reader hears the run line's own words after it, and it can still be chosen.
//
// Every symbol here is invented for the test. None is market data, and nothing here reaches a network.
//
// This test is the front end's own, brought here with the script it holds. It differs from the front end's in how the
// scripts are loaded: the site's package.json does not mark .js files as modules, so they are copied into a folder that does.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import './stand-in-document.mjs';

const scripts = mkdtempSync(join(tmpdir(), 'picker-missing-'));
const load = (one) => import(pathToFileURL(join(scripts, one)));
cpSync(new URL('../signals/src/', import.meta.url), scripts, { recursive: true });
writeFileSync(join(scripts, 'package.json'), '{"type":"module"}');
const { SignalPicker, NOT_IN_RUN } = await load('signal-picker.js');
rmSync(scripts, { recursive: true, force: true });
const text = (path) => readFileSync(new URL(`../signals/${path}`, import.meta.url), 'utf8');

const LIST = ['INVA', 'INVX', 'INVY', 'INVS', 'Invented group'];

function picker({ symbols = LIST, watched = [], missing = [], value = 'INVA' } = {}) {
  const view = new SignalPicker();
  Object.assign(view, { symbols, watched, missing, value });
  view.connected = true;
  return view;
}
const options = (view) => view.shadowRoot.querySelectorAll('[role="option"]');
const struck = (view) => options(view).filter((option) => option.classList.contains('gone')).map((option) => option.textContent);
const heard = (view) => options(view).map((option) => option.textContent);

test('a symbol the run shown has nothing for is struck through, and a screen reader hears that after its name', () => {
  const view = picker({ missing: ['INVX'] });
  view.open();
  assert.deepEqual(heard(view), ['INVA', `INVX${NOT_IN_RUN}`, 'INVY', 'INVS', 'Invented group']);
  assert.deepEqual(struck(view), [`INVX${NOT_IN_RUN}`]);
  // The words are in a part kept for a screen reader: what is seen is the symbol alone, struck through.
  const [gone] = options(view).filter((option) => option.classList.contains('gone'));
  const said = gone.querySelectorAll('span.sr');
  assert.equal(said.length, 1);
  assert.equal(said[0].textContent, NOT_IN_RUN);
  // It is an option like the others: it can be marked and chosen, and it is not said to be unavailable.
  assert.equal(gone.getAttribute('role'), 'option');
  assert.equal(gone.getAttribute('aria-disabled'), null);
  view.close();
});

test('with nothing missing the panel is as it was: no option is struck, and none has more than its name', () => {
  for (const missing of [[], undefined, null, 'INVX', [''], [null, 7]]) {
    const view = picker({ missing });
    view.open();
    assert.deepEqual(heard(view), LIST, String(missing));
    assert.deepEqual(struck(view), [], String(missing));
    assert.equal(view.shadowRoot.querySelectorAll('span.sr').filter((one) => one.textContent === NOT_IN_RUN).length, 0);
    view.close();
  }
  // What was given is kept as a list of names, and the list given is not the one kept.
  const given = ['INVX', '', null, 'INVY'];
  const view = picker({ missing: given });
  assert.deepEqual(view.missing, ['INVX', 'INVY']);
  view.missing.push('INVA');
  assert.deepEqual(view.missing, ['INVX', 'INVY']);
  assert.deepEqual(given, ['INVX', '', null, 'INVY']);
});

test('the mark follows the symbol: under the watched ones, through a filter, and when the page says anew what is missing', () => {
  const view = picker({ watched: ['INVX'], missing: ['INVX', 'INVS'] });
  view.open();
  assert.deepEqual(heard(view), [`INVX${NOT_IN_RUN}`, 'INVA', 'INVY', `INVS${NOT_IN_RUN}`, 'Invented group']);
  // A new run comes while the panel is open: the page names other symbols, and the panel is drawn again.
  view.missing = ['INVY'];
  assert.deepEqual(struck(view), [`INVY${NOT_IN_RUN}`]);
  view.missing = [];
  assert.deepEqual(struck(view), []);
  // A symbol named as missing that the picker does not list adds no option.
  view.missing = ['NOWHERE', 'INVA'];
  assert.deepEqual(heard(view), ['INVX', `INVA${NOT_IN_RUN}`, 'INVY', 'INVS', 'Invented group']);
  view.close();
  // Set while the panel is shut, it is there at the next opening.
  view.missing = ['INVS'];
  view.open('invs');
  assert.deepEqual(heard(view), [`INVS${NOT_IN_RUN}`]);
  assert.deepEqual(struck(view), [`INVS${NOT_IN_RUN}`]);
  view.close();
});

test('a struck symbol is chosen by a press, on its name or on the words kept for a screen reader', () => {
  for (const where of ['name', 'words']) {
    const view = picker({ missing: ['INVX'] });
    const changes = [];
    view.addEventListener('change', () => changes.push(view.value));
    view.open();
    const [gone] = options(view).filter((option) => option.classList.contains('gone'));
    const target = where === 'name' ? gone : gone.querySelector('span.sr');
    view.shadowRoot.querySelector('[role="listbox"]').dispatchEvent({ type: 'click', target });
    assert.deepEqual(changes, ['INVX'], where);
    assert.equal(view.value, 'INVX', where);
    assert.equal(view.isOpen, false, where);
  }
  // A press on the list between the options chooses nothing.
  const view = picker({ missing: ['INVX'] });
  const changes = [];
  view.addEventListener('change', () => changes.push(view.value));
  view.open();
  const list = view.shadowRoot.querySelector('[role="listbox"]');
  list.dispatchEvent({ type: 'click', target: list });
  list.dispatchEvent({ type: 'click', target: view.shadowRoot.querySelector('.part-name') });
  assert.deepEqual(changes, []);
  assert.equal(view.value, 'INVA');
  view.close();
});

test('the mark is the run line\'s own: the same words for a screen reader, the same colour and the same stroke', () => {
  const line = text('src/signal-run-line.js');
  const element = text('src/signal-picker.js');
  assert.equal(NOT_IN_RUN, ', not in the run shown');
  assert.ok(line.includes(`el('span', { class: 'sr', text: '${NOT_IN_RUN}' })`), 'the run line says the same words');
  const look = /\.gone \{ color: var\(--_sell\); text-decoration: line-through; \}/;
  assert.match(line, look);
  assert.match(element, new RegExp(`\\[role="option"\\]${look.source}`));
  // The picker keeps the words itself, once, and takes no new name for them from the script beside it: a browser can
  // hold an older copy of that script for a while, and a name it does not give would stop every page with a picker.
  assert.equal(element.split(`'${NOT_IN_RUN}'`).length, 2);
  assert.equal(text('src/picker.js').includes(NOT_IN_RUN), false);
  assert.match(element, /^import \{ pickerSections, filterSymbols, pickerMove, pickerCount \} from '\.\/picker\.js';$/m);
});
