// No page of this site holds a space that only looks like one, or a sign that nobody sees.
//
// Tests here hold lines of the pages word for word, as they were approved. Four of them read any white space as one
// plain space, since a line of a page may be broken anywhere in its file: my-signals, plain-model-words, public-offer
// and signals-agreement. So a space of another kind in such a line passed all four: one that does not break, a thin
// one, a wide one. Nobody sees it when the change is read, and a visitor who looks for the words on the page does not
// find them. A browser reads only a plain space, a tab and a line end as one space.
//
// What is read: every page (.html), and every script and style in assets/. A sign that is spelled out there, as
// "&nbsp;" or "\u00a0", is one that the reader of a change can see, and is let through.
// What is not: the emails in qualitative-signals/messages/, which are kept as they were sent, and the scripts in
// signals/, which the workspace writes here. One of those takes such spaces out of a time, and names them to do it.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const ODD = /[\0-\x08\v\f\x0e-\x1f\x7f-\xa0\u00ad\u034f\u061c\u115f\u1160\u1680\u17b4\u17b5\u180b-\u180e\u2000-\u200f\u2028-\u202f\u205f-\u206f\u2800\u3000\u3164\ufeff\uffa0]/g;

/** Where such a sign is in a text, as "line 3, sign 14: U+00A0". */
const placesIn = (text) => text.split(/\r\n|\r|\n/).flatMap((line, i) => [...line.matchAll(ODD)]
  .map((one) => `line ${i + 1}, sign ${one.index + 1}: U+${one[0].codePointAt(0).toString(16).toUpperCase().padStart(4, '0')}`));

const LEFT_OUT = new Set(['tests/', '.git/', '.github/', 'node_modules/', 'qualitative-signals/messages/']);
const filesIn = (folder = '') => readdirSync(new URL(folder || '.', root), { withFileTypes: true }).flatMap((one) => {
  const path = folder + one.name + (one.isDirectory() ? '/' : '');
  return one.isDirectory() ? (LEFT_OUT.has(path) ? [] : filesIn(path)) : [path];
});
const read = filesIn().filter((path) => path.endsWith('.html') || /^assets\/.*\.(js|mjs|css)$/.test(path));

test('every space on a page, and in the site\'s own scripts and styles, is a plain one', () => {
  for (const path of ['index.html', 'quantitative-signals/api-documentation.html', 'quantitative-signals/store.html',
    'quantitative-signals/signals-agreement.html', 'assets/operations.mjs']) assert.ok(read.includes(path), `${path} is read`);
  const found = read.flatMap((path) => placesIn(readFileSync(new URL(path, root), 'utf8')).map((place) => `${path}, ${place}`));
  assert.deepEqual(found, []);
});

test('each sign that looks like a space, or like nothing, is found where it stands', () => {
  const signs = { '\u00a0': 'a space that does not break', '\u2009': 'a thin space', '\u202f': 'a narrow one that does not break',
    '\u2003': 'a wide space', '\u3000': 'a space as wide as a letter', '\u200b': 'a space of no width', '\u200e': 'a mark of direction',
    '\u00ad': 'a hyphen that is not shown', '\u2060': 'a joiner', '\u2028': 'a line separator', '\ufeff': 'a mark of byte order',
    '\u2800': 'a Braille cell with no dots', '\u3164': 'a Korean filler', '\uffa0': 'its narrow form', '\u061c': 'a mark of direction for Arabic', '\u034f': 'a joiner of signs',
    '\u0000': 'a sign of nothing', '\u001f': 'a control sign', '\u0085': 'an older line end', '\f': 'a page break' };
  for (const [sign, name] of Object.entries(signs)) {
    const code = sign.codePointAt(0).toString(16).toUpperCase().padStart(4, '0');
    assert.deepEqual(placesIn(`<p>\n  An invented line,${sign}with one.\r\n</p>`), [`line 2, sign 20: U+${code}`], name);
  }
  // Signs that a reader does see are let through: a dash, a quote, an arrow, a letter with an accent, a pictured sign.
  assert.deepEqual(placesIn('An invented line — with “signs” → that é show · ✓ ☀\ufe0f 😀'), []);
  assert.deepEqual(placesIn('<p>\n\tAn invented line,\r\n  broken in its file, with &nbsp; and \\u00a0 spelled out.</p>'), []);
});
