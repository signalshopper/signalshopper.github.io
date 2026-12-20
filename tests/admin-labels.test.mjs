// The admin page's Labels tab (assets/admin-page.js, assets/admin-rules.js): what a customer reads in a model's place.
//
// A model's own name is kept in the database and reaches the page only for an owner, when the page is open. It is
// in no file of the site. So every name in this file is invented, and says so. No test here lists the names it
// would forbid: that check is run from outside this repository.
// What a browser must show is in the pull request's pictures. These are the parts that need no browser.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const text = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const js = text('../assets/admin-page.js');
const css = text('../assets/admin-page.css');
const html = text('../admin/index.html');
const load = (source) => import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
const rules = await load(text('../assets/admin-rules.js'));
const { LABEL_MOST, labelRows, labelLetter, labelNow, labelReads, labelProblem, labelChanges } = rules;

// Three invented models and four invented letters. None is a model the engine uses, and "zorbil" is no word at all.
// Each row is in the shape the database answers an owner (ss_model_labels_all), every column of it, with the label
// null while none is set and the model's name in the column real_name. Who and when are invented too.
const by = (what) => ({ label_set_by: what, label_set_at: '2026-12-20T00:00:00Z', name_set_by: what, name_set_at: '2026-12-20T00:00:00Z' });
const SENT = [
  { code: 'm2', letter: 'Birch', label: ' Harbour ', real_name: 'Made-up pricer two', ...by('an invented owner') },
  { code: 'm1', letter: 'Ash', label: null, real_name: 'Made-up pricer one', ...by('an invented owner') },
  { code: 'm3', letter: 'Cedar', label: 'Quay', real_name: 'Invented zorbil', ...by('an invented owner') },
];
const LETTERS = ['Ash', 'Birch', 'Cedar', 'Elm'];
const rows = labelRows(SENT);

test('the models are listed by the number of their code, with what the database sent and nothing else', () => {
  assert.deepEqual(rows, [
    { code: 'm1', label: '', name: 'Made-up pricer one' },
    { code: 'm2', label: 'Harbour', name: 'Made-up pricer two' },
    { code: 'm3', label: 'Quay', name: 'Invented zorbil' },
  ]);
  assert.deepEqual(labelRows([{ code: 'm10', real_name: 'x' }, { code: 'm9', real_name: 'y' }, { code: 'm2', real_name: 'z' }]).map((row) => row.code), ['m2', 'm9', 'm10']);
  // The name is read from the database's own column, real_name, and from no other: a row that has its name under
  // another key draws no name, so a change on either side shows here and not as a blank cell on the page.
  assert.deepEqual(labelRows([{ code: 'm1', label: null, name: 'Made-up pricer one' }]), [{ code: 'm1', label: '', name: '' }]);
  assert.deepEqual(labelRows([{ code: 'm1', label: null, real_name: ' Made-up pricer one ' }]), [{ code: 'm1', label: '', name: 'Made-up pricer one' }]);
  // A model listed with a real name and no label yet, as the database lists it before its first label is set.
  assert.deepEqual(labelRows([{ code: 'm5', letter: 'Foxtrot', label: null, real_name: 'Invented pricer five', ...by('an invented owner') }]),
    [{ code: 'm5', label: '', name: 'Invented pricer five' }]);
  // No code, a code that is none, a code given twice, and an answer that is no list.
  assert.deepEqual(labelRows([{ label: 'A' }, { code: 'm0' }, { code: 'm100' }, { code: 'M1' }, { code: 7 }, null, 'm1']), []);
  assert.deepEqual(labelRows([{ code: 'm1', label: 'First' }, { code: 'm1', label: 'Second' }]).map((row) => row.label), ['First']);
  for (const none of [null, undefined, 'm1', { code: 'm1' }, 7]) assert.deepEqual(labelRows(none), []);
  // What is no text is no label and no name.
  assert.deepEqual(labelRows([{ code: 'm4', label: 7, real_name: { toString: () => 'x' } }]), [{ code: 'm4', label: '', name: '' }]);
});

test('every code the database lists, m1 to m99, is listed, and a model with nothing kept has no label and no name', () => {
  // The database answers an owner with every code, m1 to m99, by its number, from the first day: a letter for the
  // first ones (invented here), and null for the label, the real name and who set each where nothing is kept.
  const none = { label: null, label_set_by: null, label_set_at: null, real_name: null, name_set_by: null, name_set_at: null };
  const every = Array.from({ length: 99 }, (_, at) => ({ code: `m${at + 1}`, letter: LETTERS[at] ?? null, ...none }));
  every[1] = { ...every[1], label: 'Harbour', real_name: 'Made-up pricer two', ...by('an invented owner') };
  every[6] = { ...every[6], real_name: 'Invented pricer seven', name_set_by: 'an invented owner', name_set_at: '2026-12-20T00:00:00Z' };
  const listed = labelRows(every);
  assert.deepEqual(listed.map((row) => row.code), Array.from({ length: 99 }, (_, at) => `m${at + 1}`));
  assert.deepEqual(listed.filter((row) => row.label || row.name), [
    { code: 'm2', label: 'Harbour', name: 'Made-up pricer two' },
    { code: 'm7', label: '', name: 'Invented pricer seven' },
  ]);
  assert.deepEqual(listed[98], { code: 'm99', label: '', name: '' });
  // With nothing kept, a model reads as its letter, and past the letters as the words handed in.
  assert.equal(labelReads(labelNow(listed[0], LETTERS), 'A made-up fallback'), 'Ash model');
  assert.equal(labelReads(labelNow(listed[98], LETTERS), 'A made-up fallback'), 'A made-up fallback');
  // A row with no label and no name refuses nothing by itself: the page's rules read past it.
  assert.equal(labelProblem('Wharf', 'm9', listed, LETTERS), '');
  assert.equal(labelProblem('Harbour', 'm9', listed, LETTERS), 'Another model has that label.');
  assert.equal(labelProblem('Seven', 'm9', listed, LETTERS), 'A label must not hold a model’s name.');
});

test('a model reads as its label, else its letter, else the words for a model with neither', () => {
  assert.equal(labelLetter('m1', LETTERS), 'Ash');
  assert.equal(labelLetter('m4', LETTERS), 'Elm');
  assert.equal(labelLetter('m5', LETTERS), '');
  assert.equal(labelLetter('m1'), '');
  assert.equal(labelLetter('one', LETTERS), '');
  assert.equal(labelNow(rows[0], LETTERS), 'Ash');
  assert.equal(labelNow(rows[1], LETTERS), 'Harbour');
  assert.equal(labelNow({ code: 'm9', label: '' }, LETTERS), '');
  assert.equal(labelReads('Harbour'), 'Harbour model');
  assert.equal(labelReads(labelNow(rows[0], LETTERS), 'A made-up fallback'), 'Ash model');
  assert.equal(labelReads('', 'A made-up fallback'), 'A made-up fallback');
  assert.equal(labelReads(''), '');
});

test('what is wrong with a label before it is asked for, each in a sentence', () => {
  const wrong = (words, code = 'm1') => labelProblem(words, code, rows, LETTERS);
  assert.equal(LABEL_MOST, 20);
  assert.equal(wrong(''), 'Type a label.');
  assert.equal(wrong('   '), 'Type a label.');
  assert.equal(wrong('9 lives'), 'A label starts with a letter.');
  assert.equal(wrong('-Pier'), 'A label starts with a letter.');
  assert.equal(wrong('A'.repeat(21)), 'A label is 20 characters at most.');
  assert.equal(wrong('A'.repeat(20)), '');
  assert.equal(wrong('Sea_side'), 'A label is letters, digits, spaces and hyphens only.');
  assert.equal(wrong('Caf\u00e9'), 'A label is letters, digits, spaces and hyphens only.');
  assert.equal(wrong('Pier <b>'), 'A label is letters, digits, spaces and hyphens only.');
  assert.equal(wrong('Pier model'), 'Leave the word “model” off the end. The page adds it.');
  assert.equal(wrong('Pier MODEL'), 'Leave the word “model” off the end. The page adds it.');
  assert.equal(wrong('Remodel'), '', 'a word that only ends so is not the word');
  assert.equal(wrong('Model pier'), '');
  // Another model's label, whatever the capitals, and one's own.
  assert.equal(wrong('harbour'), 'Another model has that label.');
  assert.equal(wrong('QUAY'), 'Another model has that label.');
  assert.equal(wrong('Harbour', 'm2'), '');
  // Another model's letter, and one's own.
  assert.equal(wrong('Birch'), 'That is another model’s letter.');
  assert.equal(wrong('elm'), 'That is another model’s letter.', 'a letter no listed model has yet is still another model’s');
  assert.equal(wrong('Ash'), '');
  assert.equal(wrong('Birch', 'm2'), '');
  // Typed with spaces around it, it is the label without them.
  assert.equal(wrong('  Pier  '), '');
  assert.equal(wrong('Pier 2-b'), '');
});

test('a label that holds a model’s name is refused by the page, from the names the database sent', () => {
  const wrong = (words, code = 'm1') => labelProblem(words, code, rows, LETTERS);
  const said = 'A label must not hold a model’s name.';
  // The whole name, with other marks between its words or none, of any model, its own included.
  assert.equal(wrong('Invented zorbil'), said);
  assert.equal(wrong('invented-zorbil'), said);
  assert.equal(wrong('InventedZorbil'), said);
  assert.equal(wrong('An inventedzorbil 2'), said);
  // One word of a name, of four letters or more.
  assert.equal(wrong('Zorbil'), said);
  assert.equal(wrong('Blue pricer'), said);
  assert.equal(wrong('Made-up'), said, '"made" has four letters');
  assert.equal(wrong('Zorbil', 'm3'), said, 'its own name too');
  // The same word with a digit or a letter joined on, inside a longer word, or split by a space or a hyphen.
  assert.equal(wrong('Zorbil2'), said);
  assert.equal(wrong('Zorbils'), said);
  assert.equal(wrong('Zorbilwork'), said);
  assert.equal(wrong('Zorbi l'), said);
  assert.equal(wrong('Pri-cer'), said);
  // A word of three letters or fewer, a part of a name's word, and the word "model" are not held against it.
  assert.equal(wrong('Two'), '');
  assert.equal(wrong('One'), '');
  assert.equal(wrong('Zorb'), '', 'a part of a name’s word is not the word');
  assert.equal(labelProblem('Pier', 'm1', [{ code: 'm2', label: '', name: 'A model of models' }], LETTERS), '');
  // With no name sent, there is nothing to hold against a label.
  assert.equal(labelProblem('Zorbil', 'm1', labelRows([{ code: 'm1' }, { code: 'm2' }]), LETTERS), '');
});

test('a label is a change when it differs from the one an owner set', () => {
  assert.equal(labelChanges(rows[1], 'Harbour'), false);
  assert.equal(labelChanges(rows[1], ' Harbour '), false);
  assert.equal(labelChanges(rows[1], 'Pier'), true);
  assert.equal(labelChanges(rows[1], 'harbour'), true, 'a change of capitals is a change');
  // A model on its letter has no label set, so its own letter is one to set.
  assert.equal(labelChanges(rows[0], 'Ash'), true);
});

test('the tab is drawn only when the account script, the database and the list of letters are all there', () => {
  assert.match(js, /\{ id: 'roles', text: 'Roles' \}, \{ id: 'labels', text: 'Labels' \}, \{ id: 'history', text: 'History' \}/);
  assert.match(js, /\(tab\.id !== 'labels' \|\| state\.hasLabels\)/);
  const read = js.slice(js.indexOf('async function read()'), js.indexOf('function take('));
  // Asked only of a copy of desk.js that has the question. The letters are asked for softly and first: without
  // the file the page is as it was, and the names are not asked for. A no to the names' question, of any kind but
  // signed out, leaves the tab out and the rest of the page as it was.
  const lines = read.split('\n').map((line) => line.trim()).filter((line) => line && !line.startsWith('//'));
  const from = lines.indexOf('if (desk.modelLabelsForOwner) {');
  assert.deepEqual(lines.slice(from, from + 10), [
    'if (desk.modelLabelsForOwner) {',
    "lettering = await import('/signals/src/model-labels.js').catch(() => null);",
    'if (Array.isArray(lettering?.DEFAULT_LABELS)) {',
    'try {',
    'labels = await desk.modelLabelsForOwner();',
    '} catch (error) {',
    "if (noKind(error) === 'out') throw error;",
    '}',
    '}',
    '}',
  ]);
  assert.equal((js.match(/desk\.modelLabelsForOwner\(\)/g) || []).length, 1);
  const take = js.slice(js.indexOf('function take('), js.indexOf('async function act('));
  assert.match(take, /state\.hasLabels = Array\.isArray\(labels\) && Array\.isArray\(lettering\?\.DEFAULT_LABELS\);/);
  assert.match(take, /state\.labels = state\.hasLabels \? labelRows\(labels\) : \[\];/);
  assert.match(take, /if \(!state\.hasLabels && state\.tab === 'labels'\) state\.tab = 'people';/);
  // Whoever signs in next starts with none, and a sign-out leaves none in the page.
  assert.match(js, /hasLicences: false, labels: \[\], hasLabels: false, letters: \[\], unlabelled: '' \}\);/);
  const out = js.slice(js.indexOf('function signedOut()'), js.indexOf('function save()'));
  assert.match(out, /set\(\{ gate: 'out', [^\n]*labels: \[\], hasLabels: false, letters: \[\], unlabelled: '', /);
});

test('a label is saved by the page’s rules first, then by one question with the limit, and a no keeps the box', () => {
  const save = js.slice(js.indexOf('function saveLabel()'), js.indexOf('// ---- Drawing ----'));
  const order = ['const wrong = labelProblem(label, one.code, state.labels, state.letters);', 'if (wrong) return set({ box: { ...box, wrong } });',
    'if (!labelChanges(one, label)) return set({ box: null });', 'await ask(desk.setModelLabel(one.code, label, box.note));'];
  const at = order.map((line) => save.indexOf(line));
  assert.ok(at.every((place, n) => place >= 0 && (n === 0 || place > at[n - 1])), JSON.stringify(at));
  assert.match(js, /box: said\.oops && \['lic-add', 'label'\]\.includes\(state\.box\?\.kind\) \? \{ \.\.\.state\.box, wrong: said\.text \} : null,/);
  // The label field cannot hold more than a label may, and the keyboard goes to it when the box opens: the page
  // keeps the keyboard where it was when it draws again, so it is first taken off the button that was pressed.
  assert.match(js, /id: 'label-words', type: 'text', maxlength: LABEL_MOST,/);
  assert.match(js, /\.box \[data-key="label-words"\]/);
  assert.match(js, /function changeLabel\(one\) \{\n[^\n]*\n  document\.activeElement\?\.blur\?\.\(\);\n  set\(\{ box: \{ kind: 'label', code: one\.code, label: labelNow\(one, state\.letters\), note: '', wrong: '' \}, said: null \}\);/);
  assert.match(js, /button\('Change', \(\) => changeLabel\(one\), \{/);
});

test('a model’s name is written into the page as text, in two places, from the database’s rows, and nothing is written as HTML', () => {
  // The two places a name is drawn. Each takes it from a row the database sent.
  assert.equal((js.match(/\b(one|model)\.name\b/g) || []).length, 3);
  assert.match(js, /el\('span', \{ class: 'only-phone', text: 'Model’s name: ' \}\), one\.name\]/);
  assert.match(js, /model\.name \? el\('p', \{ text: `Its name is \$\{model\.name\}\. Customers never read that\.` \}\) : null,/);
  // Nothing is written as HTML, here or anywhere on the page.
  for (const [name, words] of [['assets/admin-page.js', js], ['admin/index.html', html]]) {
    assert.doesNotMatch(words, /innerHTML|outerHTML|insertAdjacentHTML|document\.write/, name);
  }
  // The page holds no list of letters and no words for a model without a label: both come from the views' file.
  assert.match(js, /state\.letters = state\.hasLabels \? lettering\.DEFAULT_LABELS\.map\(String\) : \[\];/);
  assert.match(js, /state\.unlabelled = state\.hasLabels && typeof lettering\.NO_LABEL === 'string' \? lettering\.NO_LABEL : '';/);
  // The database's own file of labels is not named, and the page asks it nothing but the two questions.
  assert.deepEqual([...new Set(js.match(/desk\.(modelLabel\w*|setModelLabel)\b/g))].sort(), ['desk.modelLabelsForOwner', 'desk.setModelLabel']);
});

test('on a phone a model is a card with its change beside its code, inside the phone’s one block', () => {
  const start = css.indexOf('@media (max-width: 700px)');
  const end = css.indexOf('@media (prefers-reduced-motion');
  assert.ok(start > 0 && end > start);
  const phone = css.slice(start, end);
  const wide = css.slice(0, start);
  assert.match(wide, /\.labels \.row \{ grid-template-columns: 64px minmax\(180px, 1\.6fr\) minmax\(160px, 1\.2fr\) 96px; \}/);
  assert.match(phone, /\.labels \.row \{ grid-template-columns: minmax\(0, 1fr\) auto;/);
  assert.match(phone, /\.labels \.c-act \{ grid-column: 2; grid-row: 1; \}/);
  assert.match(phone, /\.labels \.c-name, \.labels \.c-reads \{ grid-column: 1 \/ -1; \}/);
  // The heads are not drawn on a phone, so each stands beside what it heads, in the same words.
  assert.match(js, /\['Code', 'Model’s name', 'Customers read', 'Change'\]/);
  assert.match(js, /el\('span', \{ class: 'only-phone', text: 'Customers read: ' \}\)/);
});
