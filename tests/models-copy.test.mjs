// The site's copy of the list of models, signals/src/models.js, is the one that was read and approved.
//
// The models page draws whatever that file holds, word for word, and a card links to whatever it holds. Nothing
// at run time leaves a model out or checks a sentence. So the file is held here: to the models it names, and to
// its sha256, which changes if one letter of one sentence does.
//
// WHEN AN INSTALL BRINGS A NEW COPY, this test fails, and that is its work. The new words are read first. Then
// IDS and SHA256 below are changed in the same pull request as the install, and its text says who read them.

import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = new URL('../', import.meta.url);
const FILE = new URL('signals/src/models.js', root);

/** The models the page shows from the copy, in order. */
const IDS = ['rough-bergomi', 'engine-forecast', 'rough-volatility-forecast', 'rough-bergomi-conditional'];
/** The made-up models the sample providers name, which the page shows after them, each marked as invented. */
const MADE_UP = ['demo-model', 'demo-model-second'];
/** The file as it was read and approved. */
const SHA256 = 'be4a3a268af599bbe0fff36f98eab233ba3cf77132fd5c38e5613239d79971d9';

// The site's package.json does not mark .js files as modules. The three files are copied as they are into a
// folder that does, and imported from there.
const copy = mkdtempSync(join(tmpdir(), 'models-copy-'));
after(() => rmSync(copy, { recursive: true, force: true }));
for (const name of ['models.js', 'models-made-up.js', 'models-shown.js']) cpSync(new URL(`signals/src/${name}`, root), join(copy, name));
writeFileSync(join(copy, 'package.json'), '{"type":"module"}');
const held = await import(pathToFileURL(join(copy, 'models.js')));
const shown = await import(pathToFileURL(join(copy, 'models-shown.js')));

test('the copy is the file that was read and approved, to the letter', () => {
  assert.equal(createHash('sha256').update(readFileSync(FILE)).digest('hex'), SHA256,
    'signals/src/models.js is not the file that was approved. Read its words before changing the hash in this test.');
});

test('the copy names the four models the page shows, and no other', () => {
  assert.deepEqual(Object.keys(held).sort(), ['MODELS', 'ORDER']);
  assert.deepEqual([...held.ORDER], IDS);
  assert.deepEqual(Object.keys(held.MODELS), IDS);
  for (const id of IDS) assert.equal(held.MODELS[id].id, id);
  // A model another one speeds up is one of the four: no entry names a model the page does not show.
  for (const id of IDS) if ('speeds' in held.MODELS[id]) assert.ok(IDS.includes(held.MODELS[id].speeds), id);
});

test('the page has an entry for those four and the two made-up models, and a card links to no other', () => {
  assert.deepEqual([...shown.SHOWN_ORDER], IDS);
  assert.deepEqual(Object.keys(shown.PAGE_MODELS).sort(), [...IDS, ...MADE_UP].sort());
  for (const id of MADE_UP) assert.match(shown.PAGE_MODELS[id].name, /\(made-up\)$/);
});

test('the copy says nothing of where it was made: no commit is written in it', () => {
  // A commit's hash is looked for by signals-says-no-source.test.mjs, in every file under signals/, this one by name.
  assert.doesNotMatch(readFileSync(FILE, 'utf8'), /TAKEN_FROM|commit/);
});
