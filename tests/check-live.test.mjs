// The check that runs after each deployment (.github/check-live.mjs), against a made-up site.
//   node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { check, hashOf, served, wrong } from '../.github/check-live.mjs';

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
  const rows = ['index.html', 'CNAME', '.gitignore', '.github/workflows/a.yml', '_notes/a.html', 'a/_b.js', 'a/c.js'];
  assert.deepEqual(served(rows.map((path) => `100644 blob abc\t${path}\0`).join('')).map((file) => file.path), ['index.html', 'a/c.js']);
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
