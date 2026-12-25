// What GitHub Pages publishes from this repository, and the live check's list of it (.github/check-live.mjs).
// The build is Jekyll 3.10.0 in the github-pages gem, 232, the version GitHub's Pages action pins. It leaves out
// each name in _config.yml's exclude list, and each name at the top that begins with one, as Jekyll compares
// them. It also leaves out every name that begins with a dot, an underscore, "#" or "~", or ends with "~".
// A list of our own replaces the build's, so _config.yml repeats the build's own before its one addition.
//   node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { served } from '../.github/check-live.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));

/** The build's own list when a repository sets none: Jekyll 3.10.0's, then CNAME, which GitHub Pages adds. */
const BEFORE = ['Gemfile', 'Gemfile.lock', 'node_modules', 'vendor/bundle/', 'vendor/cache/', 'vendor/gems/', 'vendor/ruby/', 'CNAME'];

/** The repository's files, as git holds them. */
const paths = execFileSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8', maxBuffer: 1 << 26 }).split('\0').filter(Boolean);

/** _config.yml's exclude list, the one setting the file holds. */
function excluded() {
  const lines = readFileSync(join(root, '_config.yml'), 'utf8').split('\n').filter((line) => line.trim() && !line.startsWith('#'));
  assert.equal(lines[0], 'exclude:', '_config.yml sets something other than the exclude list');
  return lines.slice(1).map((line) => {
    const item = /^ {2}- (\S+)$/.exec(line);
    assert.ok(item, `not an item of the exclude list: ${line}`);
    return item[1];
  });
}

/** Whether the build publishes the file at this path, with this exclude list. */
function published(path, exclude) {
  if (path.split('/').some((part) => /^[._#~]/.test(part) || part.endsWith('~'))) return false;
  return !exclude.some((name) => path.startsWith(name));
}

test('_config.yml leaves out what the build left out on its own, and the site\'s tests', () => {
  assert.deepEqual(excluded(), [...BEFORE, 'tests']);
});

test('what the build no longer publishes is the tests folder, all of it, and nothing else', () => {
  const gone = paths.filter((path) => published(path, BEFORE) && !published(path, excluded()));
  assert.ok(gone.length > 0, 'the tests folder is empty');
  assert.deepEqual(gone, paths.filter((path) => path.startsWith('tests/')));
});

test('no other name begins with one the list leaves out', () => {
  for (const name of excluded()) {
    const caught = paths.filter((path) => path.startsWith(name));
    const meant = name === 'tests' ? caught.filter((path) => path.startsWith('tests/')) : name === 'CNAME' ? ['CNAME'] : [];
    assert.deepEqual(caught, meant, `"${name}" also leaves out what is not meant`);
  }
});

test('the live check reads just the files the build publishes', () => {
  const listing = paths.map((path) => `100644 blob 0\t${path}\0`).join('');
  assert.deepEqual(served(listing).map((file) => file.path), paths.filter((path) => published(path, excluded())));
});

test('no page, script or style the site publishes asks for a file in tests/', () => {
  const asked = [];
  for (const path of paths.filter((path) => published(path, excluded()) && /\.(html|js|mjs|css|json|webmanifest|xml)$/.test(path))) {
    // A quoted address into tests/: from the top, from the file's own folder, or from above it.
    for (const [address] of readFileSync(join(root, path), 'utf8').matchAll(/["'`](?:\.{1,2}\/|\/)*tests\/[^"'`\s]*/g)) asked.push(`${path}: ${address}`);
  }
  assert.deepEqual(asked, []);
});

// This file loads the live check, which sets time limits: end-at-exit.test.mjs tells why such a file ends with this line.
process.once('beforeExit', () => process.on('exit', () => process.exit()));
