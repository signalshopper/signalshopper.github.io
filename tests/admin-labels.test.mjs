// The admin page's Labels tab (assets/admin-page.js, assets/admin-rules.js): what a customer reads in a model's place.
//
// A model's own name is kept in the database and reaches the page only for an owner, when the page is open. It is
// in no file of the site. So every name in this file is invented, and says so. No test here lists the names it
// would forbid: that check is run from outside this repository. The same is true of the list of words that give a
// model away: every word of it here is invented, and is no word at all.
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
const { LABEL_MOST, labelRows, labelLetter, labelNow, labelReads, labelProblem, labelChanges, namesFirst } = rules;
const { NAME_MOST, nameProblem, nameChanges, WORD_MOST, listedWords, wordKept, wordProblem } = rules;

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
  assert.equal(labelProblem('Wharf', 'm7', listed, LETTERS), '');
  assert.equal(labelProblem('Harbour', 'm7', listed, LETTERS), 'Two models would read the same.');
  assert.equal(labelProblem('Seven', 'm7', listed, LETTERS), "That label gives a model's real name away: it holds a word of one. Choose another.");
  // But a model with no real name kept takes no label: names first.
  assert.equal(labelProblem('Wharf', 'm9', listed, LETTERS), "Keep m9's real name first, so that its label can be held against it.");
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
  assert.equal(wrong('harbour'), 'Two models would read the same.');
  assert.equal(wrong('QUAY'), 'Two models would read the same.');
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
  const said = "That label gives a model's real name away: it holds a word of one. Choose another.";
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
  assert.equal(labelProblem('Pier', 'm1', [{ code: 'm1', label: '', name: 'Made-up pricer one' }, { code: 'm2', label: '', name: 'A model of models' }], LETTERS), '');
  // With no name sent, there is nothing to hold a label against, so it is not taken: names first.
  assert.equal(labelProblem('Zorbil', 'm1', labelRows([{ code: 'm1' }, { code: 'm2' }]), LETTERS), namesFirst('m1'));
});

test('a label is a change when it differs from the one an owner set', () => {
  assert.equal(labelChanges(rows[1], 'Harbour'), false);
  assert.equal(labelChanges(rows[1], ' Harbour '), false);
  assert.equal(labelChanges(rows[1], 'Pier'), true);
  assert.equal(labelChanges(rows[1], 'harbour'), true, 'a change of capitals is a change');
  // A model on its letter has no label set, so its own letter is one to set.
  assert.equal(labelChanges(rows[0], 'Ash'), true);
});

test('a model with no real name kept takes no label: the page asks in the database’s own order', () => {
  // Invented rows: m1 has a name and no label, m2 neither, m3 a name and a label.
  const some = labelRows([
    { code: 'm1', label: null, real_name: 'Made-up pricer one' },
    { code: 'm2', label: null, real_name: null },
    { code: 'm3', label: 'Quay', real_name: 'Invented zorbil' },
  ]);
  const said = namesFirst('m2');
  assert.equal(said, "Keep m2's real name first, so that its label can be held against it.");
  assert.equal(labelProblem('Pier', 'm2', some, LETTERS), said);
  assert.equal(labelProblem('Pier', 'm1', some, LETTERS), '');
  // A code the page does not list has no name kept either.
  assert.equal(labelProblem('Pier', 'm40', some, LETTERS), namesFirst('m40'));
  // The rules the database asks before its own names-first rule are asked first here too, and the ones it asks after, after.
  assert.equal(labelProblem('', 'm2', some, LETTERS), 'Type a label.');
  assert.equal(labelProblem('Pier model', 'm2', some, LETTERS), 'Leave the word “model” off the end. The page adds it.');
  assert.equal(labelProblem('quay', 'm2', some, LETTERS), 'Two models would read the same.');
  assert.equal(labelProblem('Ash', 'm2', some, LETTERS), 'That is another model’s letter.');
  assert.equal(labelProblem('Zorbil', 'm2', some, LETTERS), said, 'names first, before the names are read');
  assert.equal(labelProblem('Zorvane', 'm2', some, LETTERS, ['zorvane']), said, 'and before the list of words');
  // The label box offers the name's box in its place, and no field, for a model with no name kept.
  const box = js.slice(js.indexOf("const model = box.kind === 'label'"), js.indexOf("const named = box.kind === 'name'"));
  assert.match(box, /if \(model && !model\.name\) \{\n[^\n]*\n    return sheet\(`Change the label for \$\{model\.code\}`, \[\n      el\('p', \{ text: namesFirst\(model\.code\) \}\),\n      el\('div', \{ class: 'acts' \}, \[\n        button\('Keep its real name', \(\) => changeName\(model\), \{ class: 'btn first', 'data-key': 'box-yes' \}\),\n        button\('Cancel', close, \{ class: 'btn', 'data-key': 'box-no' \}\),\n      \]\),\n    \]\);\n  \}\n  if \(model\) \{/);
  assert.equal(box.slice(0, box.indexOf('if (model) {')).includes('label-words'), false);
});

test('a label that holds a word of the list is refused by the page, from the words the database sent', () => {
  // "zorvane" is an invented word, as in the database's own text. A label is held against it once only its letters
  // and digits are left, so a digit or a letter joined on, or a space or a hyphen put inside it, hides nothing.
  const listed = ['zorvane'];
  const wrong = (words, code = 'm1') => labelProblem(words, code, rows, LETTERS, listed);
  const said = 'That label holds a word on the list of words that give a model away. Choose another.';
  for (const words of ['Zorvane', 'Zorvane2', 'Zorvanes', 'Zorv ane', 'Big ZOR-VANE x']) assert.equal(wrong(words), said, words);
  assert.equal(wrong('Zorvan'), '', 'a part of a word of the list is not the word');
  assert.equal(wrong('Pier'), '');
  // A name's rule is asked first, as the database asks it.
  assert.equal(labelProblem('Zorbil zorvane', 'm1', rows, LETTERS, listed), "That label gives a model's real name away: it holds a word of one. Choose another.");
  // With no list, or one the database could not have sent, nothing is held against a label.
  assert.equal(labelProblem('Zorvane', 'm1', rows, LETTERS), '');
  assert.equal(labelProblem('Pier', 'm1', rows, LETTERS, ['', 'ie', 'Pier', 'pi er']), '');
  // The page passes the list it was sent, and the names, to the rule.
  assert.match(js, /const wrong = labelProblem\(label, one\.code, state\.labels, state\.letters, state\.words\);/);
});

test('a real name is refused by the page when it is empty, too long, or given away by a label in use', () => {
  assert.equal(NAME_MOST, 200);
  assert.equal(nameProblem(''), 'Type its real name.');
  assert.equal(nameProblem('   '), 'Type its real name.');
  assert.equal(nameProblem('Invented pricer nine'), '');
  assert.equal(nameProblem(` ${'n'.repeat(200)} `), '', 'the spaces round it are not counted');
  assert.equal(nameProblem('n'.repeat(201)), 'A real name is 200 characters at most.');
  // Counted as the database counts: one character a letter, however it is written.
  assert.equal(nameProblem('\u{1F642}'.repeat(200)), '');
  assert.equal(nameProblem('\u{1F642}'.repeat(201)), 'A real name is 200 characters at most.');
  // A label in use that holds the name, or a word of it of four letters or more: that label is changed first.
  const said = 'A label in use gives this name away: it holds a word of it. Change that label first.';
  assert.equal(nameProblem('Harbour pricer', rows), said, 'm2’s label holds a word of it');
  assert.equal(nameProblem('The quay works', rows), said, 'm3’s label is a word of it');
  assert.equal(nameProblem('QUAY', rows), said);
  assert.equal(nameProblem('Pier pricer', rows), '');
  assert.equal(nameProblem('Qua', rows), said, 'the whole name, inside m3’s label');
  assert.equal(nameProblem('Qua bay', rows), '', 'a word of three letters is not held against a label by itself');
  // A model on its letter has no label in use, so its letter gives nothing away here.
  assert.equal(nameProblem('Ashwood pricer', rows), '');
  assert.equal(nameChanges(rows[0], 'Made-up pricer one'), false);
  assert.equal(nameChanges(rows[0], ' Made-up pricer one '), false);
  assert.equal(nameChanges(rows[0], 'Made-up pricer uno'), true);
  assert.equal(nameChanges({ code: 'm9', label: '', name: '' }, 'Invented pricer nine'), true);
});

test('the list of words is kept as the database sent it, one word at a time, and a word is refused before it is asked for', () => {
  // The database answers an owner with each word and who listed it when (ss_model_giveaways_list). Invented here.
  const when = { set_by: 'an invented owner', set_at: '2026-12-20T00:00:00Z' };
  assert.deepEqual(listedWords([{ word: 'zorvane', ...when }, { word: 'blenquist', ...when }, { word: ' Qwomb ', ...when }]), ['blenquist', 'qwomb', 'zorvane']);
  // What is not a word of the list, or is one twice, is left out, and an answer that is no list is none.
  assert.deepEqual(listedWords([{ word: 'zorvane' }, { word: 'ZORVANE' }, { word: 'zo' }, { word: 'two words' }, { word: 'zor-vane' }, { word: 7 }, null, 'zorvane']), ['zorvane']);
  for (const none of [null, undefined, 'zorvane', { word: 'zorvane' }, 7]) assert.deepEqual(listedWords(none), []);
  assert.equal(WORD_MOST, 40);
  assert.equal(wordKept('  Zorvane '), 'zorvane');
  const listed = ['blenquist', 'zorvane'];
  const wrong = (words) => wordProblem(words, listed, rows);
  const shape = 'A word for the list is letters and digits only, 3 to 40 of them. Type one word at a time.';
  assert.equal(wrong('Qwomb'), '');
  assert.equal(wrong('  qwomb2  '), '');
  assert.equal(wrong('q'.repeat(40)), '');
  for (const words of ['', 'qw', 'q'.repeat(41), 'two words', 'zor-vane', 'Caf\u00e9', 'qwomb!', 'qwo\u212Ab']) assert.equal(wrong(words), shape, words);
  assert.equal(wrong('ZORVANE'), 'That word is on the list already.');
  // A word that a label in use holds, once only the label's letters and digits are left, waits until that label is changed.
  assert.equal(wrong('harb'), 'A label in use holds that word. Change that label first.');
  assert.equal(wrong('BOUR'), 'A label in use holds that word. Change that label first.');
  assert.equal(wrong('qua'), 'A label in use holds that word. Change that label first.');
  // A model's letter is no label in use.
  assert.equal(wrong('ash'), '');
});

test('one rule reads as one sentence: where the database may refuse as well, the page says the database’s own words', () => {
  // Each rule here turns on what the database holds, so either side may say no: the page from what it was sent, the
  // database from what it holds when asked. These are the database's sentences, word for word, straight apostrophes
  // and all, and the page says each in the same words.
  const DATABASE = [
    [labelProblem('Wharf', 'm4', rows, LETTERS), "Keep m4's real name first, so that its label can be held against it."],
    [labelProblem('Pricer', 'm1', rows, LETTERS), "That label gives a model's real name away: it holds a word of one. Choose another."],
    [labelProblem('Zorvane', 'm1', rows, LETTERS, ['zorvane']), 'That label holds a word on the list of words that give a model away. Choose another.'],
    [labelProblem('harbour', 'm1', rows, LETTERS), 'Two models would read the same.'],
    [nameProblem('Quay side', rows), 'A label in use gives this name away: it holds a word of it. Change that label first.'],
    [nameProblem('x'.repeat(NAME_MOST + 1), rows), 'A real name is 200 characters at most.'],
    [wordProblem('harbour', [], rows), 'A label in use holds that word. Change that label first.'],
    [wordProblem('ab', [], rows), 'A word for the list is letters and digits only, 3 to 40 of them. Type one word at a time.'],
  ];
  for (const [page, database] of DATABASE) assert.equal(page, database);
  assert.equal(namesFirst('m4'), DATABASE[0][1]);
  assert.ok(DATABASE.every(([page]) => !/[‘’“”]/.test(page)), 'the database writes no curly mark, so neither does the page in its words');
});

test('the tab is drawn only when the account script has all five questions, the database answers both, and the letters load', () => {
  assert.match(js, /\{ id: 'roles', text: 'Roles' \}, \{ id: 'labels', text: 'Labels' \}, \{ id: 'history', text: 'History' \}/);
  assert.match(js, /\(tab\.id !== 'labels' \|\| state\.hasLabels\)/);
  assert.match(js, /const LABEL_ASKS = \['modelLabelsForOwner', 'modelGiveaways', 'setModelLabel', 'setModelName', 'setModelGiveaway'\];/);
  const read = js.slice(js.indexOf('async function read()'), js.indexOf('function take('));
  // Asked only of a copy of desk.js that has all five questions. The letters are asked for softly and first: without
  // the file the page is as it was, and nothing more is asked. The models and the words are asked together, and a no
  // to either, of any kind but signed out, leaves the tab out and the rest of the page as it was.
  const lines = read.split('\n').map((line) => line.trim()).filter((line) => line && !line.startsWith('//'));
  const from = lines.indexOf('if (LABEL_ASKS.every((name) => desk[name])) {');
  assert.deepEqual(lines.slice(from, from + 10), [
    'if (LABEL_ASKS.every((name) => desk[name])) {',
    "lettering = await import('/signals/src/model-labels.js').catch(() => null);",
    'if (Array.isArray(lettering?.DEFAULT_LABELS)) {',
    'try {',
    '[labels, words] = await Promise.all([desk.modelLabelsForOwner(), desk.modelGiveaways()]);',
    '} catch (error) {',
    "if (noKind(error) === 'out') throw error;",
    '}',
    '}',
    '}',
  ]);
  assert.equal((js.match(/desk\.modelLabelsForOwner\(\)/g) || []).length, 1);
  assert.equal((js.match(/desk\.modelGiveaways\(\)/g) || []).length, 1);
  const take = js.slice(js.indexOf('function take('), js.indexOf('async function act('));
  assert.match(take, /state\.hasLabels = Array\.isArray\(labels\) && Array\.isArray\(words\) && Array\.isArray\(lettering\?\.DEFAULT_LABELS\);/);
  assert.match(take, /state\.labels = state\.hasLabels \? labelRows\(labels\) : \[\];/);
  assert.match(take, /state\.words = state\.hasLabels \? listedWords\(words\) : \[\];/);
  assert.match(take, /if \(!state\.hasLabels && state\.tab === 'labels'\) state\.tab = 'people';/);
  // Whoever signs in next starts with none, and a sign-out leaves none in the page.
  assert.match(js, /hasLicences: false, labels: \[\], words: \[\], hasLabels: false, letters: \[\], unlabelled: '' \}\);/);
  const out = js.slice(js.indexOf('function signedOut()'), js.indexOf('function save()'));
  assert.match(out, /set\(\{ gate: 'out', [^\n]*labels: \[\], words: \[\], hasLabels: false, letters: \[\], unlabelled: '', /);
});

test('a label is saved by the page’s rules first, then by one question with the limit, and a no keeps the box', () => {
  const save = js.slice(js.indexOf('function saveLabel()'), js.indexOf('function changeName('));
  const order = ['const wrong = labelProblem(label, one.code, state.labels, state.letters, state.words);', 'if (wrong) return set({ box: { ...box, wrong } });',
    'if (!labelChanges(one, label)) return set({ box: null });', 'await ask(desk.setModelLabel(one.code, label, box.note));'];
  const at = order.map((line) => save.indexOf(line));
  assert.ok(at.every((place, n) => place >= 0 && (n === 0 || place > at[n - 1])), JSON.stringify(at));
  assert.match(js, /\n {6}: said\.oops && \['lic-add', 'label', 'name', 'name-out'\]\.includes\(state\.box\?\.kind\) \? \{ \.\.\.state\.box, wrong: said\.text \} : null,/);
  // The label field cannot hold more than a label may, and the keyboard goes to it when the box opens: the page
  // keeps the keyboard where it was when it draws again, so it is first taken off the button that was pressed.
  assert.match(js, /id: 'label-words', type: 'text', maxlength: LABEL_MOST,/);
  assert.match(js, /\.box \[data-key="label-words"\]/);
  assert.match(js, /function changeLabel\(one\) \{\n[^\n]*\n  document\.activeElement\?\.blur\?\.\(\);\n  set\(\{ box: \{ kind: 'label', code: one\.code, label: labelNow\(one, state\.letters\), note: '', wrong: '' \}, said: null \}\);/);
  assert.match(js, /button\('Label', \(\) => changeLabel\(one\), \{ class: 'btn', 'aria-label': `Change the label for \$\{one\.code\}`, 'data-key': `label-\$\{one\.code\}` \}\),/);
});

test('a real name is saved by the page’s rules first, then by its one question with the limit, and a no keeps the box', () => {
  const save = js.slice(js.indexOf('function saveName(out)'), js.indexOf('function openWords('));
  const order = ["const name = out ? '' : box.name.trim();", "const wrong = out ? '' : nameProblem(name, state.labels);", 'if (wrong) return set({ box: { ...box, wrong } });',
    'if (!nameChanges(one, name)) return set({ box: null });', 'await ask(desk.setModelName(one.code, name));'];
  const at = order.map((line) => save.indexOf(line));
  assert.ok(at.every((place, n) => place >= 0 && (n === 0 || place > at[n - 1])), JSON.stringify(at));
  // What the page says afterwards names the model's code, and never its name.
  assert.match(save, /return name \? `\$\{one\.code\}’s real name is kept\.` : `\$\{one\.code\}’s real name is taken out\.`;/);
  // The box opens from each model's row, with the name kept in its field, and the keyboard goes to that field.
  assert.match(js, /function changeName\(one\) \{\n  document\.activeElement\?\.blur\?\.\(\);\n  set\(\{ box: \{ kind: 'name', code: one\.code, name: one\.name, wrong: '' \}, said: null \}\);/);
  assert.match(js, /button\('Name', \(\) => changeName\(one\), \{ class: 'btn', 'aria-label': `Change the real name of \$\{one\.code\}`, 'data-key': `name-\$\{one\.code\}` \}\),/);
  assert.match(js, /\.box \[data-key="name-words"\]/);
  // A name can be taken out only when one is kept, and only after a question: "Take it out" in the box asks first.
  assert.match(js, /named\.name \? button\('Take it out', askNameOut, \{ class: 'btn', disabled: state\.busy, 'data-key': 'name-out' \}\) : null,/);
});

test('a real name is taken out only after the page asks, and the question keeps the keyboard off its yes', () => {
  // The question opens from the name's own box only, with the keyboard taken off the button that was pressed.
  assert.match(js, /function askNameOut\(\) \{\n  const box = state\.box;\n  if \(box\?\.kind !== 'name'\) return undefined;\n  document\.activeElement\?\.blur\?\.\(\);\n  return set\(\{ box: \{ kind: 'name-out', code: box\.code, wrong: '' \} \}\);\n\}/);
  // The name goes out only from the question, and only one place in the page asks for that.
  assert.match(js, /function saveName\(out\) \{\n  const box = state\.box;\n  const one = state\.labels\.find\(\(row\) => row\.code === box\?\.code\);\n  if \(box\?\.kind !== \(out \? 'name-out' : 'name'\) \|\| !one\) return undefined;\n/);
  assert.equal((js.match(/saveName\(true\)/g) || []).length, 1);
  assert.equal((js.match(/saveName\(false\)|saveName\(\)/g) || []).length, 1);
  // The question says what taking it out does, and is drawn only while the model has a name to take out.
  const ask = js.slice(js.indexOf("const outOf = box.kind === 'name-out'"), js.indexOf("if (box.kind === 'words' && state.hasLabels) {"));
  assert.match(ask, /^const outOf = box\.kind === 'name-out' \? state\.labels\.find\(\(row\) => row\.code === box\.code && row\.name\) : null;\n  if \(outOf\) \{\n/);
  assert.match(ask, /return sheet\(`Take \$\{outOf\.code\}’s real name out\?`, \[\n/);
  assert.match(ask, /el\('p', \{ text: `Once it is out, no label is held against it, and \$\{outOf\.code\} takes no new label until a real name is kept again\.` \}\),/);
  assert.match(ask, /el\('p', \{ class: 'bad', role: 'alert', text: box\.wrong \|\| '' \}\),/);
  assert.match(ask, /button\(state\.busy \? 'Saving' : 'Take it out', \(\) => saveName\(true\), \{ class: 'btn first', disabled: state\.busy, 'data-key': 'box-yes' \}\),\n {8}button\('Cancel', close, \{ class: 'btn', 'data-key': 'box-no' \}\),/);
  // When a box opens the keyboard goes to its field, or else to Cancel, never to a yes.
  assert.doesNotMatch(js, /\.box \[data-key="box-yes"\]/);
  assert.match(js, /\.box \[data-key="list-word"\], \.box \[data-key="box-no"\]'\)\?\.focus\(/);
});

test('a word is put on the list or taken off by one question with the limit, and the list stays open', () => {
  const add = js.slice(js.indexOf('function addWord()'), js.indexOf('function takeOff('));
  const order = ['const wrong = wordProblem(box.word, state.words, state.labels);', 'if (wrong) return set({ box: { ...box, wrong }, said: null });',
    'const word = wordKept(box.word);', 'await ask(desk.setModelGiveaway(word, true));'];
  const at = order.map((line) => add.indexOf(line));
  assert.ok(at.every((place, n) => place >= 0 && (n === 0 || place > at[n - 1])), JSON.stringify(at));
  const off = js.slice(js.indexOf('function takeOff('), js.indexOf('// ---- Drawing ----'));
  assert.match(off, /if \(state\.box\?\.kind !== 'words' \|\| !state\.words\.includes\(word\)\) return undefined;\n  return act\(async \(\) => \{\n    await ask\(desk\.setModelGiveaway\(word, false\)\);/);
  assert.equal((js.match(/desk\.setModelGiveaway\(/g) || []).length, 2);
  // What the page says afterwards does not repeat the word.
  assert.match(add, /return 'The word is on the list\.';/);
  assert.match(off, /return 'The word is off the list\.';/);
  // After a change the list stays open, empty for the next word, or with the word that was refused, and says in it what was done.
  assert.match(js, /box: state\.box\?\.kind === 'words' \? \{ \.\.\.state\.box, word: said\.oops \? state\.box\.word : '', wrong: '' \}\n/);
  assert.match(js, /\['label', 'name', 'name-out', 'words'\]\.includes\(state\.box\?\.kind\) \? null : drawSaid\(\),/);
  const box = js.slice(js.indexOf("if (box.kind === 'words' && state.hasLabels) {"), js.indexOf('const held = licence(state.lic);'));
  assert.match(box, /\n {6}drawSaid\(\),\n/);
  assert.match(box, /button\('Take off', \(\) => takeOff\(word\), \{ disabled: state\.busy, 'aria-label': `Take \$\{word\} off the list`, 'data-key': `word-\$\{word\}` \}\),/);
  assert.match(box, /keydown: \(event\) => \{ if \(event\.key === 'Enter'\) addWord\(\); \}/);
  assert.match(js, /button\('', openWords, \{ class: 'btn', 'data-key': 'words' \}, \['Words that give a model away', el\('b', \{ text: String\(state\.words\.length\) \}\)\]\),/);
});

test('a model’s name and a word of the list go to their one question, and into the page as text only', () => {
  // The places a name is drawn, each from a row the database sent: the list, the label's box and the name's own field.
  assert.match(js, /el\('span', \{ class: 'only-phone', text: 'Model’s name: ' \}\), one\.name\]/);
  assert.match(js, /model\.name \? el\('p', \{ text: `Its name is \$\{model\.name\}\. Customers never read that\.` \}\) : null,/);
  // Neither field is kept, filled in, corrected, given a capital or checked for spelling by the browser or a phone's
  // keyboard: what is kept is what was typed.
  assert.match(js, /id: 'name-words', type: 'text', maxlength: NAME_MOST, autocomplete: 'off', autocorrect: 'off', autocapitalize: 'off', spellcheck: 'false', value: box\.name,/);
  assert.match(js, /id: 'list-word', type: 'text', maxlength: WORD_MOST, autocomplete: 'off', autocorrect: 'off', autocapitalize: 'off', spellcheck: 'false', value: box\.word,/);
  // The page's one helper sets each of these as an attribute, as written. None is set as a property, which would
  // read "off" as on.
  assert.match(js, /\n  for \(const \[name, value\] of Object\.entries\(attrs\)\) \{\n    if \(name === 'text'\) node\.textContent = value;\n    else if \(name === 'on'\) for \(const \[event, heard\] of Object\.entries\(value\)\) node\.addEventListener\(event, heard\);\n    else if \(name === 'value'\) node\.value = value;\n    else if \(name === 'checked' \|\| name === 'disabled'\) node\[name\] = Boolean\(value\);\n    else if \(value !== false && value != null\) node\.setAttribute\(name, value\);\n  \}\n/);
  // Each is sent by one question only, and the page says neither back: the words after a change name the code alone.
  assert.equal((js.match(/desk\.setModelName\(/g) || []).length, 1);
  assert.deepEqual([...new Set(js.match(/desk\.(model\w*|setModel\w*)\b/g))].sort(),
    ['desk.modelGiveaways', 'desk.modelLabelsForOwner', 'desk.setModelGiveaway', 'desk.setModelLabel', 'desk.setModelName']);
  // Nothing on the page is kept by the browser or written to a log, and the address is never changed but to sign in.
  assert.doesNotMatch(js, /localStorage|sessionStorage|indexedDB|document\.cookie|console\.|pushState|replaceState|location\.(hash|search|href)\s*=/);
  assert.deepEqual(js.match(/location\.\w+\(/g), ['location.replace(']);
  assert.match(js, /const leave = \(\) => location\.replace\(signInAddress\(\)\);/);
  // Nothing is written as HTML, here or anywhere on the page.
  for (const [name, words] of [['assets/admin-page.js', js], ['admin/index.html', html]]) {
    assert.doesNotMatch(words, /innerHTML|outerHTML|insertAdjacentHTML|document\.write/, name);
  }
  // The page sends nothing anywhere by itself: every question goes through the account script. None of the ways a
  // browser has to send words to an address is in the page or its rules, so what is typed cannot leave by another.
  const SENDS = /\bfetch\b|sendBeacon|XMLHttpRequest|WebSocket|WebTransport|EventSource|RTCPeerConnection|new (Image|Audio)\b|navigator\.|\.open\(|postMessage|BroadcastChannel|Worker\b|\bsrc\s*[:=]|\.src\b|srcset|\baction\s*:|formaction|\.submit\(|url\(|\blocation\s*=|createElement\('/;
  for (const [name, words] of [['assets/admin-page.js', js], ['assets/admin-rules.js', text('../assets/admin-rules.js')]]) {
    assert.doesNotMatch(words, SENDS, name);
  }
  // Its one import while open is the views' file, at a fixed address. It makes every element by one helper, none of a
  // kind that loads an address, and its only links are the two it always had: to sign in, and to the account page.
  assert.deepEqual(js.match(/import\([^)]*\)/g), ["import('/signals/src/model-labels.js')"]);
  assert.equal((js.match(/createElement/g) || []).length, 1);
  assert.deepEqual([...new Set(js.match(/el\('\w+'/g).map((made) => made.slice(4, -1)))].sort(),
    ['a', 'aside', 'b', 'button', 'dd', 'details', 'div', 'dl', 'dt', 'fieldset', 'h1', 'h2', 'input', 'label', 'legend', 'li', 'option', 'p', 'section', 'select', 'small', 'span', 'summary', 'textarea', 'ul']);
  assert.deepEqual(js.match(/href: [^,}]*/g), ['href: signInAddress()', "href: '/account.html'"]);
  // The page holds no list of letters and no words for a model without a label: both come from the views' file.
  assert.match(js, /state\.letters = state\.hasLabels \? lettering\.DEFAULT_LABELS\.map\(String\) : \[\];/);
  assert.match(js, /state\.unlabelled = state\.hasLabels && typeof lettering\.NO_LABEL === 'string' \? lettering\.NO_LABEL : '';/);
});

test('on a phone a model is a card with its two changes beside its code, inside the phone’s one block', () => {
  const start = css.indexOf('@media (max-width: 700px)');
  const end = css.indexOf('@media (prefers-reduced-motion');
  assert.ok(start > 0 && end > start);
  const phone = css.slice(start, end);
  const wide = css.slice(0, start);
  assert.match(wide, /\.labels \.row \{ grid-template-columns: 64px minmax\(180px, 1\.6fr\) minmax\(160px, 1\.2fr\) 140px; \}/);
  assert.match(wide, /\.labels \.c-act \{ display: flex; gap: 6px; \}/);
  assert.match(phone, /\.labels \.row \{ grid-template-columns: minmax\(0, 1fr\) auto;/);
  assert.match(phone, /\.labels \.c-act \{ grid-column: 2; grid-row: 1; \}/);
  assert.match(phone, /\.labels \.c-name, \.labels \.c-reads \{ grid-column: 1 \/ -1; \}/);
  // A model with no real name kept draws no name line on a phone; on a wide screen its empty cell keeps the columns.
  assert.match(js, /el\('div', \{ role: 'cell', class: one\.name \? 'c-name' : 'c-name no-name' \}, one\.name \? \[el\('span', \{ class: 'only-phone', text: 'Model’s name: ' \}\), one\.name\] : \[\]\),/);
  assert.match(phone, /\.labels \.c-name\.no-name \{ display: none; \}/);
  assert.doesNotMatch(wide, /no-name/);
  // The heads are not drawn on a phone, so each stands beside what it heads, in the same words.
  assert.match(js, /\['Code', 'Model’s name', 'Customers read', 'Change'\]/);
  assert.match(js, /el\('span', \{ class: 'only-phone', text: 'Customers read: ' \}\)/);
});
