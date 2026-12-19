// No file of this site gives away a model's name.
//
// A customer reads a label, or a plain word, where a model's name would be. So no file here may hold a model's
// name, or a word that gives one away. Every file of this repository is published, the tests among them.
//
// THE WORDS ARE NOT WRITTEN HERE, and not anywhere in this repository: a list of them, published, would be the
// give-away. The list is kept elsewhere, as a module that exports realNamesIn(text): the words of the list found
// in a text. This test is handed that module by its address on the computer that runs it:
//
//     MODEL_NAMES_LIST=/where/it/is/kept.mjs node --test tests/*.test.mjs
//
// Without it the reading of the site's files is SKIPPED, and the run says so. GitHub's runner never has the list,
// so the check there skips it too: the reading is run by whoever builds or reads a change, before it is merged.
// What always runs is the reading itself on made-up files with a made-up word, and the words of the pages that
// were changed, held below to the letter.
//
// A failure says which file and which line. It never says which word: what a run prints may be read by anyone.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { groups } from '../assets/operations.mjs';

const site = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (name) => readFileSync(join(site, name), 'utf8');

// STILL TO DO. What gives a name away today and is not this change's to mend. Each entry comes off in the change
// that mends it: an entry under which nothing is found fails this test too. A name ending in "/" is a folder.
//   signals/                     a copy of files made elsewhere. It is mended where it is made, and comes here whole.
//   tests/models-copy.test.mjs   holds that copy's list of models to its words, and leaves with that list.
export const STILL = ['signals/', 'tests/models-copy.test.mjs'];

const SKIPPED = new Set(['.git', 'node_modules']);
/** Every file under a folder, as names from that folder with "/" between the parts, in order. */
export function filesOf(folder, from = folder) {
  return readdirSync(folder).sort().flatMap((name) => {
    if (SKIPPED.has(name)) return [];
    const path = join(folder, name);
    return statSync(path).isDirectory() ? filesOf(path, from) : [relative(from, path).split(sep).join('/')];
  });
}

/**
 * A file's bytes as the text to read. A picture, or any file with a zero byte in it, has none. A long run of
 * letters, digits, "+", "/" and "=" is a picture or a font written out as text: any short word turns up in one
 * by chance, so it is not read. Each line keeps its place.
 */
export function wordsOf(bytes) {
  if (bytes.includes(0)) return '';
  return bytes.toString('utf8').replace(/[A-Za-z0-9+/=]{200,}/g, ' ');
}

/**
 * Read every file of a folder with `find`, which gives the words it finds in a text. What comes back:
 *   found      [{ file, lines }] for each file that is not under an entry of `still`; a file's own name counts as line 0
 *   idle       the entries of `still` under which nothing was found
 */
export function reading(folder, find, still = []) {
  const under = (file) => still.find((entry) => (entry.endsWith('/') ? file.startsWith(entry) : file === entry));
  const used = new Set();
  const found = [];
  for (const file of filesOf(folder)) {
    const text = wordsOf(readFileSync(join(folder, file)));
    if (!find(`${file}\n${text}`).length) continue;
    const entry = under(file);
    if (entry) { used.add(entry); continue; }
    const lines = [...(find(file).length ? [0] : []), ...text.split('\n').flatMap((line, at) => (find(line).length ? [at + 1] : []))];
    found.push({ file, lines });
  }
  return { found, idle: still.filter((entry) => !used.has(entry)) };
}

/** What a failure prints: the file and its lines, and never the word. */
export const said = ({ found, idle }) => [
  ...found.map(({ file, lines }) => `${file}${lines.length ? `: line ${lines.join(', ')}` : ''} gives a model's name away`),
  ...idle.map((entry) => `${entry} is listed as still to do, and nothing is found there: take it off the list`),
];

// ---- The reading itself, on made-up files and a made-up word. This runs everywhere.

const MADE_UP = /zyqqx/gi; // a word of no language, standing in for a name
const findMadeUp = (text) => [...new Set([...String(text).matchAll(MADE_UP)].map((one) => one[0].toLowerCase()))];

function madeUpSite(files) {
  const folder = mkdtempSync(join(tmpdir(), 'no-model-names-'));
  for (const [name, body] of Object.entries(files)) {
    mkdirSync(dirname(join(folder, name)), { recursive: true });
    writeFileSync(join(folder, name), body);
  }
  return folder;
}

test('the reading finds a word in any file, on its line or in its name, and says where and never what', () => {
  const folder = madeUpSite({
    'index.html': '<p>one</p>\n<p>two</p>\n<p>The Zyqqx fit.</p>\n',
    'assets/page.js': 'const a = 1;\n',
    'assets/deep/down/words.json': '{\n "name": "zyqqx-second"\n}\n',
    'notes/zyqqx.txt': 'nothing in the words\n',
    '.hidden/also.md': 'zyqqx\n',
    'node_modules/kept/out.js': 'zyqqx\n',
    '.git/config': 'zyqqx\n',
  });
  try {
    const result = reading(folder, findMadeUp);
    assert.deepEqual(result, {
      found: [
        { file: '.hidden/also.md', lines: [1] },
        { file: 'assets/deep/down/words.json', lines: [2] },
        { file: 'index.html', lines: [3] },
        { file: 'notes/zyqqx.txt', lines: [0] },
      ],
      idle: [],
    });
    assert.deepEqual(said(result), [
      ".hidden/also.md: line 1 gives a model's name away",
      "assets/deep/down/words.json: line 2 gives a model's name away",
      "index.html: line 3 gives a model's name away",
      "notes/zyqqx.txt: line 0 gives a model's name away",
    ]);
    assert.doesNotMatch(said(result).filter((line) => !line.startsWith('notes/')).join('\n'), /zyqqx/i, 'the word is never printed');
  } finally { rmSync(folder, { recursive: true }); }
});

test('the reading leaves a picture alone, and a picture written out as text, and keeps each line in its place', () => {
  const run = 'Zyqqx'.repeat(40); // 200 letters with no break
  const folder = madeUpSite({
    'mark.png': Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 0, 0]), Buffer.from('zyqqx')]),
    'page.html': `<img src="data:image/png;base64,${run}">\n<p>after it: zyqqx</p>\n`,
    'short.txt': `${'Zyqqx'.repeat(39)}\n`, // 195 letters: read
  });
  try {
    assert.deepEqual(reading(folder, findMadeUp).found, [{ file: 'page.html', lines: [2] }, { file: 'short.txt', lines: [1] }]);
  } finally { rmSync(folder, { recursive: true }); }
});

test('what is still to do is passed over, a file or a whole folder, and an entry with nothing under it is told', () => {
  const folder = madeUpSite({
    'copy/a.js': 'zyqqx\n',
    'copy/b/c.json': '"zyqqx"\n',
    'copycat.js': 'zyqqx\n',
    'tests/one.test.mjs': 'zyqqx\n',
    'tests/two.test.mjs': 'clean\n',
  });
  try {
    const result = reading(folder, findMadeUp, ['copy/', 'tests/one.test.mjs', 'tests/two.test.mjs', 'gone/']);
    assert.deepEqual(result, { found: [{ file: 'copycat.js', lines: [1] }], idle: ['tests/two.test.mjs', 'gone/'] });
    assert.deepEqual(said(result).slice(1), [
      'tests/two.test.mjs is listed as still to do, and nothing is found there: take it off the list',
      'gone/ is listed as still to do, and nothing is found there: take it off the list',
    ]);
  } finally { rmSync(folder, { recursive: true }); }
});

// ---- This site's own files, read with the list. It runs where the list is.

const LIST = process.env.MODEL_NAMES_LIST;

test('no file of this site gives a model\'s name away, but what is still to do', { skip: LIST ? false : 'MODEL_NAMES_LIST is not set: the list of words is not kept in this repository' }, async () => {
  const { realNamesIn } = await import(pathToFileURL(LIST));
  assert.equal(typeof realNamesIn, 'function', 'the list exports realNamesIn(text)');
  assert.deepEqual(realNamesIn('A label, a plain word, a price and a date.'), [], 'the list leaves ordinary words alone');
  assert.deepEqual(said(reading(site, realNamesIn, STILL)), []);
});

// ---- The words that were changed, to the letter. These run everywhere, and need no list.

const itemsOf = (html) => [...html.matchAll(/<li>([^<]*)<\/li>/g)].map((one) => one[1]);
const plain = (html) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

test('Store page: the Volatility Pack lists two things, and Model Health compares one', () => {
  const page = read('quantitative-signals/store.html');
  const pack = /<article class="feature" id="volatility-pack">([\s\S]*?)<\/article>/.exec(page)[1];
  assert.deepEqual(itemsOf(pack), ['Expected Move for the next trading day', 'Realized volatility from past price changes']);
  const health = /<!-- Model Health -->[\s\S]*?<p class="signal-description">([\s\S]*?)<\/p>/.exec(page)[1];
  assert.equal(plain(health), 'Check whether the model is performing within its usual range for this symbol before relying on a signal. Compare its daily pricing error with the provider’s limits.');
});

test('Live Operations: a run\'s warnings are told in plain words', () => {
  // Invented: one of each kind of warning, on a symbol that does not exist.
  const html = groups({ currentCorrelation: 1, dailyPrior: 1, recordBound: 1, weeklyPair: 1, shortHistory: 1, other: 1, affected: [{ symbol: 'ZZZT', expiry: '2027-01-15' }] });
  const rows = [...html.matchAll(/<li><strong><span>(\d+)<\/span> ([^<]*)<\/strong><div>([^<]*)<\/div><div><b>Operator<\/b> ([^<]*)<\/div><\/li>/g)].map((one) => one.slice(2));
  assert.deepEqual(rows, [
    ['Current pricing', 'ZZZT · 2027-01-15 went unpriced because an estimated input was outside model limits.',
      'Check bid and ask quotes, timestamps and the model’s inputs. Keep model limits in place.'],
    ['Daily history', 'Daily bars end before the run date. The prior close can be normal during trading.',
      'Compare with the last completed session. If a close is still missing after the evening refresh, check the daily source.'],
    ['Historical pricing', 'The model held an input at its limit for past prices.',
      'Check historical inputs on the next rebuild. Ask Quant to review recurring adjustments.'],
    ['Missing snapshots', 'Historical trades omit weeks without both option snapshots.',
      'Check snapshots two weeks and one day before expiry. Restore missing snapshots where authorized. Verify pairs on the next rebuild.'],
    ['Short history', 'Some past weeks lack enough observations to fit the forecast.',
      'Check the required lookback and archive coverage. Verify fewer exclusions after the next rebuild or document the limit.'],
    ['Unclassified', 'The effect of these warnings is unknown.',
      'Find the warnings by run ID in the engine log and identify the affected checks.'],
  ]);
  assert.equal(groups(null), '');
});

test('Live Operations: a saved report says which tests are separate without naming a model', () => {
  const told = /<details class="explain">[\s\S]*?<\/details>/.exec(read('assets/operations.mjs'))[0];
  const sentences = [...told.matchAll(/<p>([^<$]*)<\/p>/g)].map((one) => one[1]);
  assert.deepEqual(sentences, [
    'SignalShopper’s scheduled engine runs test collection and computation. A completed run does not certify fresh inputs or prove delivery.',
    'Separate offline tests cover the fits of two of our models. They have no verified live trial in this report.',
  ]);
});
