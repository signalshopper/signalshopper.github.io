// The owner's older pages under qualitative-signals/ show no sender's address and no machine's own path.
//   node --test tests/*.test.mjs
//
// A saved email's "From:" line showed what reads as a person's name and an email address. One script held both
// in the patterns it strips, and another held a path on one machine. The owner said yes to a draft that takes
// them out, on 20 December 2026. These tests name no one: they hold the shapes, not the words.
// They read every file git holds in the folder, whatever its name ends with, and a "From:" line written plain as well.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { lstatSync, readFileSync, readlinkSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { deflateSync, inflateSync } from 'node:zlib';

const root = new URL('../', import.meta.url);
const FOLDER = 'qualitative-signals/';
const read = (path) => readFileSync(new URL(path, root), 'utf8');

/**
 * Every file under qualitative-signals/ that git holds, whatever its name ends with: pages, scripts, saved messages and
 * pictures. A file git ignores, such as the one a Mac keeps in a folder it has shown, is not the site's and is not here.
 */
const FILES = execFileSync('git', ['ls-files', '-z', '--', FOLDER], { cwd: fileURLToPath(root), encoding: 'utf8' }).split('\0').filter(Boolean);
const files = (folder = FOLDER) => FILES.filter((path) => path.startsWith(folder));

/** Whether a path is a link to another place. A link is never followed: it could lead out of the repository. */
const isLink = (path) => lstatSync(new URL(path, root)).isSymbolicLink();

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/** Bytes of no known kind, as text: with a line's end for each zero byte, and again with none, as UTF-16 letters have one each. */
const plain = (bytes) => {
  const text = bytes.toString('latin1');
  return [text.replace(/\0/g, '\n'), text.replace(/\0/g, '')];
};

/**
 * The words in a PNG picture: its text parts, unpacked where they are packed, each part of any other kind as it stands,
 * and whatever comes after the picture's end. The packed pixels (IDAT) are left out: words drawn in them cannot be read
 * here, and their bytes look like an address or a path now and then by chance.
 */
function pictureWords(bytes) {
  const words = [];
  let at = PNG.length, ended = false;
  while (!ended && at + 12 <= bytes.length && at + 12 + bytes.readUInt32BE(at) <= bytes.length) {
    const length = bytes.readUInt32BE(at), kind = bytes.toString('latin1', at + 4, at + 8);
    const data = bytes.subarray(at + 8, at + 8 + length);
    const name = data.indexOf(0);
    if (kind === 'zTXt') words.push(data.toString('latin1', 0, name), inflateSync(data.subarray(name + 2)).toString('latin1'));
    else if (kind === 'iTXt') {
      const language = data.indexOf(0, name + 3), translated = data.indexOf(0, language + 1);
      const text = data.subarray(translated + 1);
      words.push(data.toString('utf8', 0, translated), (data[name + 1] ? inflateSync(text) : text).toString('utf8'));
    } else if (kind !== 'IDAT') words.push(...plain(data));
    ended = kind === 'IEND';
    at += 12 + length;
  }
  return [...words, ...plain(bytes.subarray(at))].join('\n');
}

/**
 * A file's words, from its bytes. A picture gives the words of its parts. Any other file is text: in UTF-16 when it
 * starts with that mark, and otherwise in UTF-8. A file that is neither a picture nor text has no words that can be
 * read here: it gives null, and a test below says so.
 */
function wordsOf(bytes) {
  if (bytes.subarray(0, PNG.length).equals(PNG)) return pictureWords(bytes);
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes);
  return bytes.includes(0) ? null : bytes.toString('utf8');
}

/** The words of a file in the folder. A link's are the place it names. */
const words = (path) => (isLink(path) ? readlinkSync(new URL(path, root)) : wordsOf(readFileSync(new URL(path, root))));

/** How many times a shape is found in each file that has it. */
function found(shape) {
  return files().flatMap((path) => {
    const count = [...(words(path) ?? '').matchAll(shape)].length;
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

test('every file under qualitative-signals/ is read, whatever its name ends with', () => {
  const all = files();
  assert.ok(all.includes(FOLDER + 'index.html'));
  assert.ok(all.includes(FOLDER + 'wordmap.png'));
  assert.deepEqual(all.filter(isLink), [], 'no file is a link to another place');
  assert.deepEqual(all.filter((path) => words(path) === null), [], 'each file is a PNG picture or text');
});

// Invented bytes, made here and written nowhere.
const part = (kind, data) => {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  return Buffer.concat([length, Buffer.from(kind, 'latin1'), data, Buffer.alloc(4)]);
};
const picture = (...parts) => Buffer.concat([PNG, part('IHDR', Buffer.alloc(13)), ...parts,
  part('IDAT', deflateSync(Buffer.alloc(9))), part('IEND', Buffer.alloc(0))]);
const AT = 'someone@example.invalid';
const told = Buffer.from(AT), wide = Buffer.from(AT, 'utf16le');

test('a picture’s words are read from each of its parts but its pixels, and from after its end', () => {
  const made = {
    'a tEXt part': picture(part('tEXt', Buffer.from(`Author\0${AT}`))),
    'a zTXt part': picture(part('zTXt', Buffer.concat([Buffer.from('Author\0\0'), deflateSync(told)]))),
    'an iTXt part': picture(part('iTXt', Buffer.from(`Author\0\0\0en\0Author\0${AT}`))),
    'a packed iTXt part': picture(part('iTXt', Buffer.concat([Buffer.from('Author\0\x01\0en\0Author\0'), deflateSync(told)]))),
    'an eXIf part': picture(part('eXIf', Buffer.concat([Buffer.from('MM\0*\0\0\0\x08'), told]))),
    'an eXIf part, in UTF-16': picture(part('eXIf', Buffer.concat([Buffer.from('MM\0*\0\0\0\x08'), wide]))),
    'a part of another kind': picture(part('noTe', told)),
    'after its end': Buffer.concat([picture(), told]),
    'a part cut short': Buffer.concat([PNG, Buffer.from([0, 0, 1, 0]), Buffer.from('tEXt'), told]),
  };
  for (const [where, bytes] of Object.entries(made)) assert.ok(wordsOf(bytes).includes(AT), where);
  assert.equal(wordsOf(picture()).match(ADDRESS), null);
  assert.ok(!wordsOf(picture(part('IDAT', told))).includes(AT), 'the packed pixels are not read');
});

test('a text file is read in UTF-8 and in UTF-16 with either mark, and a file that is neither text nor a PNG gives no words', () => {
  assert.equal(wordsOf(told), AT);
  assert.equal(wordsOf(Buffer.concat([Buffer.from([0xff, 0xfe]), wide])), AT);
  assert.equal(wordsOf(Buffer.concat([Buffer.from([0xfe, 0xff]), Buffer.from(wide).swap16()])), AT);
  assert.equal(wordsOf(wide), null, 'UTF-16 with no mark');
  assert.equal(wordsOf(Buffer.from(`GIF89a\x01\0\x01\0\0\0\0;${AT}`, 'latin1')), null, 'a GIF');
  assert.equal(wordsOf(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10])), null, 'a JPEG');
});

test('the shape for an address finds one on a page and one in a pattern', () => {
  assert.equal('From: A Sender &lt;someone@example.invalid&gt;'.match(ADDRESS).length, 1);
  assert.equal(String.raw`&lt;someone@example\.invalid&gt;`.match(ADDRESS).length, 1);
  assert.equal('@font-face {} @list l0:level1 {} a@b'.match(ADDRESS), null);
});

test('no file under qualitative-signals/ holds an email address', () => {
  assert.deepEqual(found(ADDRESS), []);
});

// A path on one machine: a home folder, or a drive letter with a backslash or a slash after it, as a page writes it or
// as a script's string does. The letter stands alone, so a Word list rule such as mso-level-text:\F0B7 is not one.
// With two backslashes after it, as a script's string writes them, the letter need not stand alone.
const PATH = /\/Users\/|\/home\/|[A-Za-z]:\\\\|(?<![A-Za-z0-9_-])[A-Za-z]:(?:\\|\/(?!\/))/g;

test('the shape for a path finds one in each way it is written, and passes over a Word list rule', () => {
  for (const path of [String.raw`C:\Users\someone\notes`, String.raw`"D:\\data\\notes"`, 'E:/work/notes',
    '(F:\\)', '/Users/someone/', '/home/someone/']) assert.equal(path.match(PATH)?.length, 1, path);
  // Two backslashes straight after a letter, a digit, an underline or a hyphen, as after a new-line escape in a string.
  for (const path of [String.raw`"a line\nG:\\data\\notes"`, String.raw`7H:\\data`, String.raw`_I:\\data`,
    String.raw`-J:\\data`]) assert.equal(path.match(PATH)?.length, 1, path);
  for (const kept of [String.raw`mso-level-text:\F0B7;`, String.raw`mso-level-text:\F0A7;`,
    String.raw`v\:* {behavior:url(#default#VML);}`, 'https://example.invalid/page', 'a:hover {}', 'Sent: a day']) {
    assert.equal(kept.match(PATH), null, kept);
  }
});

test('the saved message’s Word list rules are not taken for a path', () => {
  const page = words(FOLDER + 'messages/FW__Premarket_Trading_Notes__Thursday,_January_23.html');
  const rules = page.split('\n').filter((line) => /mso-level-text:\\F0/.test(line));
  assert.ok(rules.length > 0);
  for (const line of rules) assert.equal(line.match(PATH), null);
});

test('no file under qualitative-signals/ holds a path on one machine', () => {
  assert.deepEqual(found(PATH), []);
});

test('no saved message shows a "From:" line', () => {
  const messages = files(FOLDER + 'messages/');
  assert.ok(messages.length > 0);
  for (const path of messages) assert.doesNotMatch(read(path), />\s*From:\s*</, path);
});

/** A character written as a number, as a page may write any of them. */
const written = (whole, ten, sixteen) => {
  const code = ten ? Number(ten) : parseInt(sixteen, 16);
  return code <= 0x10ffff ? String.fromCodePoint(code) : whole;
};

/**
 * A page's words as a reader sees them, and those in its comments, which its source shows: a new line for each tag and
 * each end of a comment, and a character written as a code as itself.
 */
const shown = (text) => text.replace(/<!--|-->/g, '\n').replace(/<[^>]*>/g, '\n')
  .replace(/&#(?:(\d{1,7})|x([0-9a-f]{1,6}));?/gi, written)
  .replace(/&(?:nbsp|ensp|emsp|thinsp);/gi, ' ').replace(/&colon;/gi, ':').replace(/&ast;/gi, '*')
  .replace(/&gt;/gi, '>').replace(/&quot;/gi, '"');

// A line that starts with the label "From:", in any case. A reply's quote marks may stand before it, and star marks
// round it. The colon may stand apart from it, as when the label alone is in a tag.
const LINE_START = /^[ \t\u00a0>|*_"'“”‘’]*from[\s*_]*:/im;
// In the middle of a line the label counts with a capital only: "word from: the desk" is an ordinary sentence.
const MID_LINE = /(?<![A-Za-z0-9])F(?:rom|ROM)[\s*_]*:/;
const showsFrom = (text) => LINE_START.test(shown(text)) || MID_LINE.test(shown(text));

test('the shape for a "From:" line finds one written plain, and one with its label in a tag', () => {
  for (const line of ['<p>From: A Sender</p>', '<p class="MsoNormal">From: A Sender &lt;someone@example.invalid&gt;<br/>',
    '<p>Sent: a day<br>From: A Sender</p>', '<p>&nbsp;from: A Sender</p>', '<b>From:</b> A Sender', 'From: A Sender',
    'Sent: a day\nFrom : A Sender']) assert.ok(showsFrom(line), line);
  for (const kept of ['<p>Sent: a day</p>', '<p>Word from: the desk</p>', '<p>Fromage: a cheese</p>',
    '<p>From the desk: a note</p>', '<p>Read from the archive.</p>']) assert.ok(!showsFrom(kept), kept);
});

test('the shape for a "From:" line finds the label written in six more ways', () => {
  for (const line of [
    '<b>From</b>: A Sender', '<p><b>from</b> : A Sender</p>', // the colon outside the label's tag
    '> From: A Sender', '&gt;&gt; from: A Sender', '"From: A Sender"', // a quote mark before it
    'From&#58; A Sender', 'from&#x3A; A Sender', '&#32;from: A Sender', 'From&#160;: A Sender', 'from&colon; A Sender', // codes
    '*From:* A Sender', '**from**: A Sender', '_From_: A Sender', // star marks round it
    'Sent: a day From: A Sender', '<p>Sent: a day, FROM: A Sender</p>', // in the middle of a line
    '<!-- From: A Sender -->', '<!--\nfrom: A Sender\n-->', // in a page's comment
  ]) assert.ok(showsFrom(line), line);
});

test('no file under qualitative-signals/ shows a "From:" line, in a saved message or beside them', () => {
  assert.ok(files(FOLDER + 'messages/').length > 0);
  // The one script that takes such lines out holds the label in its patterns. A test below says it names no sender.
  const own = FOLDER + 'remove_email_header.py';
  assert.ok(files().includes(own));
  assert.deepEqual(files().filter((path) => path !== own && showsFrom(words(path) ?? '')), []);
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
