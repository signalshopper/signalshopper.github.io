// No file under signals/ says where a copy came from.
//
// signals/ is a copy of the views, put here whole by an install. Some of its files are themselves copies of
// files kept in a repository that is not public. The record of where each copy came from, and of which commit,
// is kept beside the tool that made the copy, and the tools are never installed. So nothing under signals/ may
// hold a commit's full hash, or the name of that repository. On 18 December 2026 two files here did: the list
// of models until the install of that day, and the Engine panel's record until this one.
//
// A full hash is 40 letters, each 0 to 9 or a to f, standing alone. A longer run, such as the 64 letters of a
// sha256, is not one. Every file is read, whatever its kind. Capitals are read as small letters, in the hash
// and in the name.
//
// A record's own file is not here either, by the names the tools give one. A record under some other name,
// which names nothing, is not found by this: the check of the words is what holds.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const site = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const signals = join(site, 'signals');

/** A commit's full hash, standing alone. */
export const FULL_HASH = /(?<![0-9a-z_])[0-9a-f]{40}(?![0-9a-z_])/i;
// The repository's name, with either mark between its two words. It is put together here, so that this file
// does not hold it either. The two words with a space between them are the site's own, and are not it.
const REPOSITORY = new RegExp(['signalshopper', 'engine'].join('[-_]'), 'i');

function filesOf(folder) {
  return readdirSync(folder, { withFileTypes: true }).flatMap((one) => {
    const path = join(folder, one.name);
    return one.isDirectory() ? filesOf(path) : [path];
  });
}

/** What the words of one file say of where they came from: a list, empty when they say nothing. */
export function saysOfItsSource(words) {
  return [FULL_HASH.test(words) && 'a commit\'s full hash', REPOSITORY.test(words) && 'the name of the repository'].filter(Boolean);
}

const files = filesOf(signals);

test('signals/ is there to be read', () => {
  assert.ok(files.length > 200, `${files.length} files`);
  for (const name of ['src/models.js', 'src/panel/panel.mjs', 'docs/models.html', 'providers.json']) {
    assert.ok(files.includes(join(signals, name)), name);
  }
});

test('no file under signals/ holds a commit\'s full hash or names the repository a copy came from', () => {
  const found = files
    .map((path) => [relative(site, path), saysOfItsSource(readFileSync(path, 'latin1'))])
    .filter(([, said]) => said.length)
    .map(([name, said]) => `${name}: ${said.join(' and ')}`);
  assert.deepEqual(found, []);
});

/** The names the tools give a record of where a copy came from: the old one, and the two kept beside the tools. */
export const isARecord = (path) => /(^|[\\/])(from\.json|[^\\/]*-taken\.json)$/i.test(path);

test('no record of where a copy came from is under signals/', () => {
  assert.deepEqual(files.filter(isARecord).map((path) => relative(site, path)), []);
  assert.ok(isARecord('signals/src/panel/from.json') && isARecord('signals/src/panel/FROM.json'));
  assert.ok(isARecord('signals/tools/panel-taken.json') && isARecord('signals/src/models-taken.json'));
  assert.ok(!isARecord('signals/src/panel/market.json') && !isARecord('signals/providers.json'));
});

test('the check finds what it looks for, and passes what it should', () => {
  const hash = 'ab12'.repeat(10); // invented, 40 letters
  assert.deepEqual(saysOfItsSource(`{ "commit": "${hash}" }`), ['a commit\'s full hash']);
  assert.deepEqual(saysOfItsSource(`// taken at ${hash.toUpperCase()}`), ['a commit\'s full hash']);
  assert.deepEqual(saysOfItsSource(`from ${['signalshopper', 'engine'].join('-')}/panel`), ['the name of the repository']);
  assert.deepEqual(saysOfItsSource(`${['SignalShopper', 'Engine'].join('_')} at ${hash}`), ['a commit\'s full hash', 'the name of the repository']);
  // A sha256 is 64 letters, and a short hash is 7: neither is a commit's full hash.
  assert.deepEqual(saysOfItsSource(`sha256 ${'ab12'.repeat(16)}`), []);
  assert.deepEqual(saysOfItsSource(`at ${hash.slice(0, 7)}`), []);
  assert.deepEqual(saysOfItsSource('SignalShopper\'s Engine page, and the SignalShopper Engine'), []);
});
