// The check that runs after each deployment (.github/check-live.mjs), against a made-up site.
//   node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { check, hashOf, run, served, supersededBy, wrong } from '../.github/check-live.mjs';

const body = { 'index.html': 'a page', 'notes/a, b & c.html': 'a name with marks in it' };
const files = Object.entries(body).map(([path, words]) => ({ path, hash: hashOf(Buffer.from(words)) }));
const quiet = { wait: async () => {}, say: () => {} };

/** A site that gives each file, but for what `odd` says of it: given the path and how often it was asked for. */
function site(odd = () => undefined) {
  const asked = {};
  const get = async (url) => {
    const path = decodeURIComponent(new URL(url).pathname.slice(1));
    asked[path] = (asked[path] || 0) + 1;
    const said = odd(path, asked[path]);
    return said instanceof Response ? said : new Response(said ?? body[path]);
  };
  return { get, asked };
}

test('a file is named as git names it', () => {
  assert.equal(hashOf(Buffer.from('')), 'e69de29bb2d1d6434b8b29ae775ad8c2e48c5391');
});

test('the files the site does not serve are left out', () => {
  const rows = ['index.html', 'CNAME', '.gitignore', '.github/workflows/a.yml', '_notes/a.html', 'a/_b.js', 'tests/a.test.mjs', 'a/tests/b.js', 'a/c.js'];
  // tests/ is left out at the top only, as _config.yml has it: a folder of that name further down is served.
  assert.deepEqual(served(rows.map((path) => `100644 blob abc\t${path}\0`).join('')).map((file) => file.path), ['index.html', 'a/tests/b.js', 'a/c.js']);
});

test('a site that serves what was published passes at the first reading', async () => {
  const { get, asked } = site();
  assert.deepEqual(await check(files, 'https://example.test', { ...quiet, get }), []);
  assert.deepEqual(asked, { 'index.html': 1, 'notes/a, b & c.html': 1 });
});

test('an empty file is found, and called empty', async () => {
  const { get, asked } = site((path) => (path === 'index.html' ? '' : undefined));
  const found = await check(files, 'https://example.test', { ...quiet, get, tries: 3 });
  assert.deepEqual(found.map(({ path, why }) => [path, why]), [['index.html', 'EMPTY']]);
  assert.deepEqual(asked, { 'index.html': 3, 'notes/a, b & c.html': 1 });  // only the wrong one is read again
});

test('an older copy that gives way to the new one passes', async () => {
  const { get } = site((path, time) => (path === 'index.html' && time < 3 ? 'the page before' : undefined));
  assert.deepEqual(await check(files, 'https://example.test', { ...quiet, get, tries: 3 }), []);
});

test('a missing file and a failed reading are each said', async () => {
  const { get } = site((path) => {
    if (path === 'index.html') return new Response('not here', { status: 404 });
    throw new TypeError('no connection');
  });
  const found = await check(files, 'https://example.test', { ...quiet, get, tries: 1 });
  assert.deepEqual(found.map(({ why }) => why), ['answered 404', 'could not be read (TypeError)']);
});

test('a file that is meant to be empty is not a fault', () => {
  assert.equal(wrong({ hash: hashOf(Buffer.from('')) }, 200, Buffer.from('')), '');
});

/** Everything `check` or `run` says, kept to be read. The wait between readings is nothing: never the real minute. */
function heard() {
  const lines = [];
  return { lines, wait: async () => {}, say: (line) => lines.push(line) };
}

test('a fault that heals passes, and the files wrong at the first reading are named with the healed line', async () => {
  const { get } = site((path, time) => {
    if (path === 'index.html' && time < 3) return '';
    if (path === 'notes/a, b & c.html' && time < 2) return new Response('not here', { status: 404 });
    return undefined;
  });
  const { lines, ...rest } = heard();
  assert.deepEqual(await check(files, 'https://example.test', { ...rest, get, tries: 5 }), []);
  assert.deepEqual(lines, [
    'Reading 1: 2 files, 2 wrong.',
    'Wrong at reading 1: 2 of 2 files.',
    '  index.html: EMPTY',
    '  notes/a, b & c.html: MISSING, answered 404',
    'Reading 2: 2 files, 1 wrong.',
    'Reading 3: 1 files, 0 wrong.',
    'Healed: 2 files were wrong at reading 1 and right by reading 3.',
    '  index.html: was EMPTY',
    '  notes/a, b & c.html: was MISSING, answered 404',
  ]);
});

test('a file that stays changed through every reading fails, and is named at the first reading and at the end', async () => {
  const { get, asked } = site((path) => (path === 'index.html' ? 'another page' : undefined));
  const { lines, ...rest } = heard();
  const found = await check(files, 'https://example.test', { ...rest, get, tries: 4 });
  assert.deepEqual(found.map(({ path, why }) => [path, why]), [['index.html', 'CHANGED, not the published file (12 bytes)']]);
  assert.equal(asked['index.html'], 4);
  assert.ok(lines.includes('Wrong at reading 1: 1 of 2 files.'));
  assert.ok(lines.includes('  index.html: CHANGED, not the published file (12 bytes)'));
  assert.ok(!lines.some((line) => line.startsWith('Healed')));
});

test('a later file is put down to a newer deployment only when it is served as the newer commit has it', () => {
  const newer = [{ path: 'index.html', hash: hashOf(Buffer.from('the next page')) }];
  const as = (path, why, words) => ({ path, why, got: words === undefined ? undefined : hashOf(Buffer.from(words)) });
  assert.equal(supersededBy([as('index.html', 'CHANGED', 'the next page')], newer), true);
  assert.equal(supersededBy([as('index.html', 'EMPTY', '')], newer), false);
  assert.equal(supersededBy([as('index.html', 'CHANGED', 'the next page'), as('notes/a, b & c.html', 'EMPTY', '')], newer), false);
  assert.equal(supersededBy([as('gone.html', 'answered 404')], newer), true);   // the newer commit deleted it
  assert.equal(supersededBy([as('index.html', 'answered 404')], newer), false);
  assert.equal(supersededBy([], newer), false);
});

/** A made-up git: HEAD is `files`, and main's newest commit has the files given. */
function gitWith(newest, { fails = false } = {}) {
  const listing = (list) => list.map(({ path, hash }) => `100644 blob ${hash}\t${path}\0`).join('');
  return (...args) => {
    if (args[0] === 'ls-tree') return listing(args[3] === 'HEAD' ? files : newest);
    if (fails && args[0] === 'fetch') throw new Error('no connection');
    return args[0] === 'rev-parse' ? 'abc123\n' : '';
  };
}

test('the whole check names the first faults in the step summary, and a fault that heals passes', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'check-live-'));
  try {
    const summary = join(folder, 'summary.md');
    const { get } = site((path, time) => (path === 'index.html' && time < 2 ? '' : undefined));
    const { lines, ...rest } = heard();
    assert.equal(await run('https://example.test', { ...rest, get, git: gitWith(files), summary }), 0);
    const written = readFileSync(summary, 'utf8');
    assert.match(written, /^## Live site check/);
    assert.match(written, /Wrong at reading 1: 1 of 2 files\.\n {2}index\.html: EMPTY\n/);
    assert.match(written, /Healed: 1 file was wrong at reading 1 and right by reading 2\.\n {2}index\.html: was EMPTY\n/);
    assert.match(written, /All 2 files on https:\/\/example\.test are what was published\./);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

test('the whole check fails on a file that stays wrong, unless a newer deployment serves it', async () => {
  const next = 'the next page';
  const { get } = site((path) => (path === 'index.html' ? next : undefined));
  const newest = [{ path: 'index.html', hash: hashOf(Buffer.from(next)) }, files[1]];
  const opts = { ...quiet, get, tries: 2, summary: '' };
  assert.equal(await run('https://example.test', { ...opts, git: gitWith(files) }), 1);
  assert.equal(await run('https://example.test', { ...opts, git: gitWith(newest, { fails: true }) }), 1);
  const { lines, ...rest } = heard();
  assert.equal(await run('https://example.test', { ...rest, get, tries: 2, summary: '', git: gitWith(newest) }), 0);
  assert.ok(lines.some((line) => line.startsWith('Superseded by a newer deployment:')));
  assert.ok(lines.includes('  index.html: CHANGED, not the published file (13 bytes)'));
});

// On an older Node this file's process could stay for ever after its last test: end-at-exit.test.mjs tells why, and holds this line.
process.once('beforeExit', () => process.on('exit', () => process.exit()));
