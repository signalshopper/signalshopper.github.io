// The owner's older pages under qualitative-signals/ show no sender's address and no machine's own path.
//   node --test tests/*.test.mjs
//
// A saved email's "From:" line showed what reads as a person's name and an email address. One script held both
// in the patterns it strips, and another held a path on one machine. The owner said yes to a draft that takes
// them out, on 20 December 2026. These tests name no one: they hold the shapes, not the words.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const FOLDER = 'qualitative-signals/';
const read = (path) => readFileSync(new URL(path, root), 'utf8');

/** Every page and script under qualitative-signals/, the saved messages included. */
function files(folder = FOLDER) {
  return readdirSync(new URL(folder, root), { withFileTypes: true }).flatMap((entry) => {
    const path = folder + entry.name;
    if (entry.isDirectory()) return files(path + '/');
    return /\.(html|py)$/.test(path) ? [path] : [];
  });
}

/** How many times a shape is found in each file that has it. */
function found(shape) {
  return files().flatMap((path) => {
    const count = [...read(path).matchAll(shape)].length;
    return count ? [`${path}: ${count}`] : [];
  });
}

// An address as a page shows it, and as a pattern writes it, with a backslash before each dot.
const ADDRESS = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\\?\.[A-Za-z0-9-]+)+/g;

test('the folder has its pages, its saved message and its scripts', () => {
  const all = files();
  assert.ok(all.includes(FOLDER + 'generate_wordmap.py'));
  assert.ok(all.includes(FOLDER + 'remove_email_header.py'));
  assert.ok(all.some((path) => path.startsWith(FOLDER + 'messages/') && path.endsWith('.html')));
});

test('the shape for an address finds one on a page and one in a pattern', () => {
  assert.equal('From: A Sender &lt;someone@example.invalid&gt;'.match(ADDRESS).length, 1);
  assert.equal(String.raw`&lt;someone@example\.invalid&gt;`.match(ADDRESS).length, 1);
  assert.equal('@font-face {} @list l0:level1 {} a@b'.match(ADDRESS), null);
});

test('no page or script under qualitative-signals/ holds an email address', () => {
  assert.deepEqual(found(ADDRESS), []);
});

test('no page or script under qualitative-signals/ holds a path on one machine', () => {
  assert.deepEqual(found(/\/Users\/|\/home\/|[A-Za-z]:\\\\/g), []);
});

test('no saved message shows a "From:" line', () => {
  const messages = files(FOLDER + 'messages/');
  assert.ok(messages.length > 0);
  for (const path of messages) assert.doesNotMatch(read(path), />\s*From:\s*</, path);
});

test('the saved message keeps the forwarded email’s other two lines, in one paragraph', () => {
  const page = read(FOLDER + 'messages/FW__Premarket_Trading_Notes__Thursday,_January_23.html');
  const paragraph = '<p class="MsoNormal"><span style=\'font-family:"Calibri",sans-serif;mso-ligatures:none\'>' +
    '<b>Sent:</b> Thursday, January 23, 2025 8:25 AM<br/>\n' +
    '<b>Subject:</b> Premarket Trading Notes: Thursday, January 23<o:p></o:p></span></p>';
  assert.equal(page.split(paragraph).length, 2);
});

test('the word map’s script finds its folders from where it is', () => {
  const script = read(FOLDER + 'generate_wordmap.py');
  assert.match(script, /^output_dir = os\.path\.dirname\(os\.path\.abspath\(__file__\)\)$/m);
  assert.match(script, /^messages_dir = os\.path\.join\(output_dir, "messages"\)$/m);
  assert.equal([...script.matchAll(/^(?:output|messages)_dir = /gm)].length, 2);
});

/**
 * The script's three patterns, built as Python builds them: raw strings and two names joined by "+".
 * They use nothing that JavaScript reads differently, so they are tried here as they are.
 */
function patterns() {
  const script = read(FOLDER + 'remove_email_header.py');
  const raw = (name) => script.match(new RegExp(`^${name} = r'(.*)'$`, 'm'))[1];
  const names = { SENDER: raw('SENDER'), ADDRESS: raw('ADDRESS') };
  const list = script.match(/^patterns = \[\n([\s\S]*?)\n\]$/m)[1].split('\n');
  assert.match(script, /re\.compile\(pattern, re\.IGNORECASE\)/);
  return list.map((line) => {
    const source = line.trim().replace(/,$/, '').split(' + ')
      .map((part) => (part in names ? names[part] : part.match(/^r'(.*)'$/)[1])).join('');
    return new RegExp(source, 'gi');
  });
}

const strip = (text) => patterns().reduce((left, pattern) => left.replace(pattern, ''), text);

test('the stripping script takes out a "From:" line of any sender, in each of its three shapes', () => {
  assert.equal(patterns().length, 3);
  const who = 'A Sender', at = 'someone@example.invalid';
  const link = `&lt;<a href="mailto:${at}">${at}</a>&gt;`;
  assert.equal(strip(`<p>Before</p><p><strong>From:</strong> ${who} &lt;${at}&gt;</p><p>After</p>`), '<p>Before</p><p>After</p>');
  assert.equal(strip(`<p>Before</p><div style="border:none"><b>From:</b> ${who} ${link}</div><p>After</p>`), '<p>Before</p><p>After</p>');
  assert.equal(
    strip(`<p class="MsoNormal"><b><span style='x'>From:</span></b><span style='x'> ${who} ${link}<br/><b>Sent:</b> a day</span></p>`),
    '<br/><b>Sent:</b> a day</span></p>');
  // Another sender goes the same way, with the label in small letters.
  assert.equal(strip('<p><strong>from:</strong> Another One &lt;other@example.invalid&gt;</p>'), '');
});

test('the stripping script leaves the rest of a message alone', () => {
  for (const kept of [
    '<p><strong>Date:</strong> 2025-01-23 22:17:32</p>',
    '<p><strong>From:</strong> the desk, with no address</p>',
    '<p><strong>To:</strong> A Reader &lt;reader@example.invalid&gt;</p>',
    '<p>Write to &lt;someone@example.invalid&gt; with a question.</p>',
  ]) assert.equal(strip(kept), kept);
  for (const path of files(FOLDER + 'messages/')) assert.equal(strip(read(path)), read(path), path);
});

test('the stripping script names no sender', () => {
  const script = read(FOLDER + 'remove_email_header.py');
  assert.match(script, /^SENDER = r'\[\^<>&\]\*'$/m);
  assert.doesNotMatch(script, /From:[^'\n]*\\s\*[A-Za-z]/);
});
