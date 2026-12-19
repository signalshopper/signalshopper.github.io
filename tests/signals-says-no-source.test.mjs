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
// It is told as well alone on a line, whatever ends the line, beside a tab or another mark that prints nothing, and
// beside a letter outside ASCII, both as written and as the letter's bytes are read here.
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

// The three tests below hold the rule where the 73 characters of a keyboard do not reach: at a line's end, beside a
// mark that prints nothing, and beside a letter outside ASCII. Every hash and sum in them is invented.
const INVENTED = 'ab12'.repeat(10); // 40 letters
const TOLD = ['a run of 40 to 63 hash letters'];
/** The words with the hash at their start, at their end, between two of the mark, and in the middle of a line of words. */
/** Words as a failed check prints them: every character that is not a printed one of ASCII by its number, so the line can be read. */
const shown = (words) => JSON.stringify(words).replace(/[^ -~]/g, (one) => `\\u${one.charCodeAt(0).toString(16).padStart(4, '0')}`);
const placesBeside = (mark, hash = INVENTED) => [`${mark}${hash}`, `${hash}${mark}`, `${mark}${hash}${mark}`, `taken at${mark}${hash}${mark}that day`];

test('a hash alone on a line is told, whatever ends the line', () => {
  assert.deepEqual(saysOfItsSource(INVENTED), TOLD, 'the whole of the words');
  for (const [name, end] of [['a line feed', '\n'], ['a carriage return and a line feed', '\r\n'], ['a carriage return', '\r']]) {
    for (const words of placesBeside(end)) assert.deepEqual(saysOfItsSource(words), TOLD, `${name}: ${shown(words)}`);
    assert.deepEqual(saysOfItsSource(`first line${end}${INVENTED.toUpperCase()}${end}last line`), TOLD, `${name}, in capitals`);
    // What is passed elsewhere is passed here: a sha256, and a run one letter short.
    assert.deepEqual(saysOfItsSource(`${end}${'ab12'.repeat(16)}${end}`), [], `${name}: a sha256`);
    assert.deepEqual(saysOfItsSource(`${end}${INVENTED.slice(1)}${end}`), [], `${name}: 39 letters`);
  }
});

test('a hash beside a tab, or another mark that prints nothing, is told', () => {
  const marks = [['a tab', '\t'], ['a line tab', '\v'], ['a form feed', '\f'], ['a null', '\0'], ['a space that does not break', '\u00a0'],
    ['a mark of byte order', '\ufeff'], ['a line separator', '\u2028'], ['a paragraph separator', '\u2029'], ['a space of no width', '\u200b']];
  for (const [name, mark] of marks) {
    for (const words of placesBeside(mark)) assert.deepEqual(saysOfItsSource(words), TOLD, `${name}: ${shown(words)}`);
    // As the check reads a file: each byte of the file as one character.
    const read = Buffer.from(`${mark}${INVENTED}${mark}`, 'utf8').toString('latin1');
    assert.deepEqual(saysOfItsSource(read), TOLD, `${name}, as its bytes are read`);
    assert.deepEqual(saysOfItsSource(`${mark}${'ab12'.repeat(16)}${mark}`), [], `${name}: a sha256`);
    assert.deepEqual(saysOfItsSource(`${mark}${INVENTED.slice(1)}${mark}`), [], `${name}: 39 letters`);
  }
  // Set in by tabs, as a line of a file may be, and in a row of a table whose cells a tab parts.
  assert.deepEqual(saysOfItsSource(`\t\t${INVENTED}\n`), TOLD);
  assert.deepEqual(saysOfItsSource(`name\tcommit\npanel\t${INVENTED}\tan invented day\n`), TOLD);
});

test('a hash beside a letter outside ASCII is told, as written and as its bytes are read', () => {
  // Letters of several alphabets, three that look like or fold to a letter of ASCII, and one made of two halves.
  const letters = ['\u00e9', '\u00df', '\u00f1', '\u00c5', '\u044f', '\u03bb', '\u4e2d', '\uff41', '\uff26', '\u017f', '\u212a', '\u0430', '\u{1f600}'];
  for (const letter of letters) {
    assert.ok(letter.codePointAt(0) > 127, 'outside ASCII');
    for (const words of placesBeside(letter)) {
      const name = shown(words);
      assert.deepEqual(saysOfItsSource(words), TOLD, name);
      assert.deepEqual(saysOfItsSource(Buffer.from(words, 'utf8').toString('latin1')), TOLD, `${name}, as its bytes are read`);
      // A file kept one byte a letter holds only the letters up to U+00FF.
      if (letter.codePointAt(0) < 256) assert.deepEqual(saysOfItsSource(Buffer.from(words, 'latin1').toString('latin1')), TOLD, `${name}, as one byte a letter`);
    }
    assert.deepEqual(saysOfItsSource(`${letter}${INVENTED.toUpperCase()}${letter}`), TOLD, 'in capitals');
    assert.deepEqual(saysOfItsSource(`${letter}${'ab12'.repeat(16)}${letter}`), [], 'a sha256');
    assert.deepEqual(saysOfItsSource(`${letter}${INVENTED.slice(1)}${letter}`), [], '39 letters');
  }
  // Every byte outside ASCII, each as the one character the check reads it as. There are 128 of them.
  const bytes = Array.from({ length: 128 }, (_, n) => String.fromCharCode(128 + n));
  for (const one of bytes) for (const words of placesBeside(one)) assert.deepEqual(saysOfItsSource(words), TOLD, shown(words));
  // No letter outside ASCII counts as a hash letter: 39 letters and one that looks like "a" are not a full hash.
  for (const like of ['\uff41', '\u0430', '\uff21']) assert.deepEqual(saysOfItsSource(`${INVENTED.slice(1)}${like}`), [], `U+${like.codePointAt(0).toString(16)}`);
});
