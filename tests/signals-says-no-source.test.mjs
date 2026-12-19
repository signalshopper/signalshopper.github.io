// No file under signals/ says where a copy came from.
//
// signals/ is a copy of the views, put here whole by an install. Some of its files are themselves copies of
// files kept in a repository that is not public. The record of where each copy came from, and of which commit,
// is kept beside the tool that made the copy, and the tools are never installed. So nothing under signals/ may
// hold a commit's full hash, or the name of that repository. On 18 December 2026 two files here did: the list
// of models until the install of that day, and the Engine panel's record until this one.
//
// A full hash is 40 letters, each 0 to 9 or a to f. It is told alone, beside any other character, as in a file's
// name or a version, and straight after a word that ends in a to f, such as "build". There it makes a run longer
// than 40, so every run of 40 to 63 such letters is told. Such a run may be another sum and no commit's hash, so
// the words name the run. A run of 64 or more is not told: 64 is a sha256, which a feed may hold. So a hash with
// 24 or more such letters glued to it is not found.
// Every file is read, whatever its kind. Capitals are read as small letters, in the hash and in the name.
//
// A record's own file is not here either. It is told by the names the tools give one, and by what it is: a
// json whose top level holds a key every record carries, "from" or "commit", whatever the value. A record
// written some other way, which names nothing, is not found by this: the check of the words is what holds.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const site = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const signals = join(site, 'signals');

/** A run of 40 to 63 hash letters: a commit's full hash, alone or glued to more of them, or another sum. 64 is a sha256. */
export const FULL_HASH = /(?<![0-9a-f])[0-9a-f]{40,63}(?![0-9a-f])/i;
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
  return [FULL_HASH.test(words) && 'a run of 40 to 63 hash letters', REPOSITORY.test(words) && 'the name of the repository'].filter(Boolean);
}

const files = filesOf(signals);

test('signals/ is there to be read', () => {
  assert.ok(files.length > 200, `${files.length} files`);
  for (const name of ['src/model-line.js', 'src/panel/panel.mjs', 'docs/index.html', 'providers.json']) {
    assert.ok(files.includes(join(signals, name)), name);
  }
});

test('no file under signals/ holds a run of 40 to 63 hash letters or names the repository a copy came from', () => {
  const found = files
    .map((path) => [relative(site, path), saysOfItsSource(readFileSync(path, 'latin1'))])
    .filter(([, said]) => said.length)
    .map(([name, said]) => `${name}: ${said.join(' and ')}`);
  assert.deepEqual(found, []);
});

/** The keys every record of where a copy came from carries at its top level. */
const RECORD_KEYS = ['from', 'commit'];
/**
 * Whether a file is a record of where a copy came from. By its name, as the tools name one: the old one, and the
 * two kept beside the tools. Or by what it is: a json whose top level holds one of the record's keys. So a record
 * copied under another name, with every name and hash taken out of it, is still told.
 */
export function isARecord(path, words = '') {
  if (/(^|[\\/])(from\.json|[^\\/]*-taken\.json)$/i.test(path)) return true;
  if (!/\.json$/i.test(path)) return false;
  let held;
  try { held = JSON.parse(words); } catch { return false; }
  return Boolean(held) && typeof held === 'object' && !Array.isArray(held) && RECORD_KEYS.some((key) => Object.hasOwn(held, key));
}

test('no record of where a copy came from is under signals/', () => {
  assert.deepEqual(files.filter((path) => isARecord(path, readFileSync(path, 'utf8'))).map((path) => relative(site, path)), []);
  assert.ok(isARecord('signals/src/panel/from.json') && isARecord('signals/src/panel/FROM.json'));
  assert.ok(isARecord('signals/tools/panel-taken.json') && isARecord('signals/src/models-taken.json'));
  assert.ok(!isARecord('signals/src/panel/market.json') && !isARecord('signals/providers.json'));
});

test('a record under another name is told by its keys, and a file that is no record is passed', () => {
  // The record with every name and hash taken out, kept under a name the tools never give. Its values are invented.
  assert.ok(isARecord('signals/src/panel/source.json', '{ "from": "somewhere", "at": "an invented day" }'));
  assert.ok(isARecord('signals/src/panel/SOURCE.JSON', '{ "commit": "abc1234", "files": [] }'));
  assert.ok(isARecord('signals/notes.json', '{ "from": null }'), 'whatever the value');
  // The key deeper down, in a list, or in a file that is not json, is not a record's.
  assert.ok(!isARecord('signals/providers.json', '{ "providers": [{ "from": "an invented day" }] }'));
  assert.ok(!isARecord('signals/list.json', '[{ "from": 1, "commit": 2 }]'));
  assert.ok(!isARecord('signals/src/feed.js', '{ "from": "somewhere" }'));
  assert.ok(!isARecord('signals/broken.json', '{ "from": '));
  // The panel's own calendar, as it is on the site, is not one.
  assert.ok(!isARecord('signals/src/panel/market.json', readFileSync(join(signals, 'src', 'panel', 'market.json'), 'utf8')));
});

test('the check finds what it looks for, and passes what it should', () => {
  const hash = 'ab12'.repeat(10); // invented, 40 letters
  assert.deepEqual(saysOfItsSource(`{ "commit": "${hash}" }`), ['a run of 40 to 63 hash letters']);
  assert.deepEqual(saysOfItsSource(`// taken at ${hash.toUpperCase()}`), ['a run of 40 to 63 hash letters']);
  assert.deepEqual(saysOfItsSource(`from ${['signalshopper', 'engine'].join('-')}/panel`), ['the name of the repository']);
  assert.deepEqual(saysOfItsSource(`${['SignalShopper', 'Engine'].join('_')} at ${hash}`), ['a run of 40 to 63 hash letters', 'the name of the repository']);
  // A sha256 is 64 letters, and a short hash is 7: neither is a commit's full hash.
  assert.deepEqual(saysOfItsSource(`sha256 ${'ab12'.repeat(16)}`), []);
  assert.deepEqual(saysOfItsSource(`at ${hash.slice(0, 7)}`), []);
  // Glued to a letter that is not one of its own, or to an underscore, before it or after: still told.
  for (const glued of [`build_${hash}`, `v${hash}`, `${hash}_panel.js`, `${hash}z`, `Z${hash.toUpperCase()}Z`, `/${hash}/`]) {
    assert.deepEqual(saysOfItsSource(glued), ['a run of 40 to 63 hash letters'], glued);
  }
  // And beside every character a keyboard prints that is none of its own, g to z and G to Z with them.
  const others = Array.from({ length: 95 }, (_, n) => String.fromCharCode(32 + n)).filter((one) => !/[0-9a-f]/i.test(one));
  assert.equal(others.length, 73);
  for (const one of others) for (const beside of [`${one}${hash}`, `${hash}${one}`, `${one}${hash}${one}`]) {
    assert.deepEqual(saysOfItsSource(beside), ['a run of 40 to 63 hash letters'], beside);
  }
  // Glued to letters of its own, as after a word that ends in a to f, or before one that starts so: still told.
  for (const glued of [`build${hash}`, `head${hash}`, `sha${hash}`, `feed${hash.toUpperCase()}`, `a${hash}`, `${hash}0`, `${hash}e.js`, `${hash}${hash.slice(0, 23)}`]) {
    assert.deepEqual(saysOfItsSource(glued), ['a run of 40 to 63 hash letters'], glued);
  }
  // A sum of 56 letters is no commit's hash. It is told all the same, and the words are true of it.
  assert.deepEqual(saysOfItsSource(`sha224 ${'ab12'.repeat(14)}`), ['a run of 40 to 63 hash letters']);
  // One letter short is no full hash. A sha256 is none either, alone or after such a word.
  assert.deepEqual(saysOfItsSource(hash.slice(1)), []);
  assert.deepEqual(saysOfItsSource(`build${'ab12'.repeat(16)}`), []);
  assert.deepEqual(saysOfItsSource('SignalShopper\'s Engine page, and the SignalShopper Engine'), []);
});
