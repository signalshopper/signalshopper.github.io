// The "Your desk's notes" card on the Symbols page, signed in on a desk (plan item symbol-page-show-not-tell,
// its fifth part). Empty, it is one quiet line that opens into the form. Open, the headline comes first, then the
// note, then one row: the lean, who is writing, and the publish button, which is off until there is a note. By the
// title a small mark says whose the notes are. Who may read or write a note, and what is sent where, do not change.
//
// The desk is stood in (`element.desk`), as the card allows for a test. Its desk and writer are made up.
//
// This test is the front end's own, brought here with the script it holds. It differs from the front end's in how the
// scripts are loaded: the site's package.json does not mark .js files as modules, so they are copied into a folder that does.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import './stand-in-document.mjs';

globalThis.location ??= { href: 'https://site.example/quantitative-signals/symbol.html?symbol=SPY', assign() {} };
globalThis.history ??= { state: null, replaceState() {} };
// The stand-in document has no Option. The card makes one for each desk of a person on two or more.
globalThis.Option ??= function Option(words, value) {
  const one = document.createElement('option');
  one.textContent = words;
  one.setAttribute('value', value);
  return one;
};
const scripts = mkdtempSync(join(tmpdir(), 'desk-notes-polish-'));
cpSync(new URL('../signals/src/', import.meta.url), scripts, { recursive: true });
writeFileSync(join(scripts, 'package.json'), '{"type":"module"}');
const { SignalDeskNotes } = await import(pathToFileURL(join(scripts, 'signal-desk-notes.js')));
rmSync(scripts, { recursive: true, force: true });

const DESK = { id: 'desk-1', name: 'Sample Desk', role: 'member', displayName: 'Sample Writer' };
const settle = () => new Promise((resolve) => setImmediate(resolve));

/** A desk with no notes on the symbol yet, that keeps what it is asked to publish. */
function standIn({ notes = [], refuse = false } = {}) {
  const sent = [];
  return {
    sent,
    configured: true,
    who: async () => ({ id: 'person-1', email: 'writer@example.invalid' }),
    desks: async () => [DESK],
    notes: async (deskId, symbol) => ({ feed: { format: 'signalshopper.notes/1', symbol, asOf: '2026-12-19T07:00:00Z', notes }, mine: [] }),
    addNote: async (...args) => { sent.push(args); if (refuse) throw new Error('The stand-in refused it.'); return {}; },
    removeNote: async () => {},
    signOut: async () => {},
  };
}

const made = [];
afterEach(() => { made.splice(0); });

async function card(desk = standIn()) {
  const view = new SignalDeskNotes();
  made.push(view);
  view.setAttribute('symbol', 'SPY');
  view.connected = true;
  view.desk = desk;
  for (let i = 0; i < 6; i += 1) await settle();
  const root = view.shadowRoot;
  const form = root.querySelectorAll('form')[1];
  const [title] = form.querySelectorAll('input');
  const note = form.querySelector('textarea');
  const publish = form.querySelector('button[type="submit"]');
  return { view, root, form, title, note, publish, desk };
}

const type = (field, words) => { field.value = words; field.dispatchEvent(new Event('input')); };

test('empty, the card is one quiet line that names the symbol, and no "written nothing yet" line or rule', async () => {
  const { root, form, note } = await card();
  assert.ok(form.hasAttribute('data-quiet'), 'the form is folded to its one line');
  assert.equal(note.placeholder, 'Write a note on SPY…');
  assert.ok(root.querySelector('.notes').hidden, 'no list, and so no rule over it, when the desk has written nothing');
  assert.doesNotMatch(text('src/signal-desk-notes.js'), /has written nothing on/);
});

test('a focus on the line opens the form: headline first, then the note, then one row', async () => {
  const { form, note } = await card();
  note.dispatchEvent(new Event('focus'));
  assert.ok(!form.hasAttribute('data-quiet'));
  const parts = form.children;
  assert.equal(parts[0].localName, 'input', 'the headline first');
  assert.equal(parts[1].localName, 'textarea', 'then the note');
  assert.ok(parts[2].classList.contains('send'), 'then the row of the lean, the writer and the button');
  const row = parts[2];
  assert.ok(row.querySelector('.seg'), 'the lean is in it');
  assert.equal(row.querySelector('.who').textContent, 'Writing as Sample Writer');
  assert.ok(row.querySelector('button[type="submit"]'));
});

test('the publish button is the page\'s own, off until there is a note, and says why to a screen reader', async () => {
  const { root, note, publish } = await card();
  assert.equal(publish.className, 'btn', 'not the heaviest thing on the page');
  assert.equal(publish.textContent, 'Publish to your desk');
  assert.equal(publish.disabled, true);
  const why = root.querySelector(`[id="${publish.getAttribute('aria-describedby')}"]`);
  assert.equal(why.textContent, 'Write a note to publish it.');
  assert.ok(why.classList.contains('sr'));
  type(note, 'An invented note.');
  assert.equal(publish.disabled, false);
  assert.equal(publish.getAttribute('aria-describedby'), null);
  type(note, '   ');
  assert.equal(publish.disabled, true, 'spaces alone are no note');
});

test('by the title a small mark says whose the notes are; the long line beside it is gone', async () => {
  const { root } = await card();
  assert.equal(root.querySelector('.sub').textContent, 'Private to Sample Desk');
  assert.doesNotMatch(root.querySelector('.head').textContent, /only your desk sees these|writing as/);
});

test('what is sent, and where, is as before: the same call with the same draft', async () => {
  const { form, title, note, desk, root } = await card();
  note.dispatchEvent(new Event('focus'));
  type(title, 'An invented headline');
  type(note, 'An invented note.');
  // As a browser does: the click on "Buying" reaches the group around it.
  const buy = root.querySelector('.seg button[data-side="buy"]');
  root.querySelector('.seg').dispatchEvent({ type: 'click', target: { closest: () => buy } });
  form.dispatchEvent(Object.assign(new Event('submit'), { preventDefault() {} }));
  for (let i = 0; i < 4; i += 1) await settle();
  assert.deepEqual(desk.sent, [['desk-1', 'SPY', { text: 'An invented note.', title: 'An invented headline', side: 'buy' }]]);
  assert.equal(form.querySelector('.said').textContent, 'Published to Sample Desk.');
});

test('a publication that fails says so, keeps the note, and the button comes back on', async () => {
  const { form, note, root, publish } = await card(standIn({ refuse: true }));
  note.dispatchEvent(new Event('focus'));
  type(note, 'An invented note.');
  form.dispatchEvent(Object.assign(new Event('submit'), { preventDefault() {} }));
  for (let i = 0; i < 4; i += 1) await settle();
  assert.match(form.querySelector('.said').textContent, /^Publication unconfirmed for SPY · Check your desk before retrying/);
  assert.equal(note.value, 'An invented note.');
  assert.equal(publish.disabled, false);
});

test('the lean keeps its words and marks the one chosen with more than colour', () => {
  const source = text('src/signal-desk-notes.js');
  for (const words of ['No lean', 'Buying', 'Selling']) assert.match(source, new RegExp(`text: '${words}'`));
  assert.match(source, /\.seg button\[aria-pressed="true"\]::before \{ content: "✓ "; \}/);
});

// The owner, 19 December 2026: the card loses its "Sign out". It signed the person out of the whole site, and
// read as leaving the notes. The site's header has "Sign out" on every page that draws this card.
const SECOND = { id: 'desk-2', name: 'Second Sample Desk', role: 'member', displayName: 'Sample Writer' };

test('the card has no "Sign out" of its own: on one desk, on two, or on none, no press in it signs the person out', async () => {
  for (const desks of [[DESK], [DESK, SECOND], []]) {
    const asked = [];
    const { root } = await card({ ...standIn(), desks: async () => desks, signOut: async () => { asked.push('signOut'); } });
    const buttons = root.querySelectorAll('button');
    assert.ok(buttons.length >= 5, 'the card drew its buttons');
    assert.ok(!buttons.some((one) => /sign out/i.test(one.textContent)), `desks: ${desks.length}. No button reads "Sign out"`);
    for (const one of buttons) one.dispatchEvent(new Event('click'));
    for (let i = 0; i < 6; i += 1) await settle();
    assert.deepEqual(asked, [], `desks: ${desks.length}. No press ends the sign-in`);
  }
  const source = text('src/signal-desk-notes.js');
  assert.doesNotMatch(source, /sign out/i, 'no such word is left in the card');
  assert.doesNotMatch(source, /signOut/, 'and the card cannot ask the desk service to end the sign-in');
});

test('"Sign in", signed out, is as it was', () => {
  const source = text('src/signal-desk-notes.js');
  assert.match(source, /#open = el\('button', \{ type: 'button', class: 'btn', text: 'Sign in' \}\);/);
  assert.match(source, /const SIGNED_OUT = 'Sign in to read and write notes that only your desk sees\.';/);
});

test('signed out, "Sign in" shows beside the one line that says what it is for, and there is nothing to write in', async () => {
  const { root, form } = await card({ ...standIn(), who: async () => null });
  const open = [...root.querySelector('.head').children].find((one) => one.textContent === 'Sign in');
  const [signIn] = root.querySelectorAll('form');
  const shown = () => [['the button', open], ['its form', signIn], ['the form to write in', form], ['the notes', root.querySelector('.notes')]]
    .filter(([, part]) => !part.hidden).map(([name]) => name);
  assert.deepEqual(shown(), ['the button']);
  assert.equal(root.querySelector('.sub').textContent, 'Sign in to read and write notes that only your desk sees.');
  // On the site a press goes to the sign-in page. A stood-in desk has none, so the card opens its own form.
  open.click();
  assert.deepEqual(shown(), ['its form']);
  assert.equal(root.activeElement, signIn.querySelector('input[type="email"]'), 'the keyboard is in its first field');
  signIn.querySelector('[data-cancel]').click();
  assert.deepEqual(shown(), ['the button']);
  assert.equal(root.activeElement, open, 'the keyboard is back on it');
});

test('when the sign-in ended while the card was open, it says so, offers its form, and shows nothing of the desk', async () => {
  const over = Object.assign(new Error('The stand-in says the sign-in is over.'), { signedOut: true });
  const { root, form, note } = await card({ ...standIn({ notes: [{ id: 'note-1', text: 'An invented note.' }] }), addNote: async () => { throw over; } });
  const list = root.querySelector('.notes');
  assert.equal(list.hidden, false, 'a note of the desk is on show first');
  note.focus();
  type(note, 'Another invented note.');
  submit(form);
  for (let i = 0; i < 4; i += 1) await settle();
  const [signIn] = root.querySelectorAll('form');
  assert.equal(signIn.hidden, false);
  assert.equal(signIn.querySelector('.said').textContent, 'You were signed out. Sign in again.');
  assert.deepEqual([form.hidden, list.hidden], [true, true], 'no form to write in, and no note');
  assert.equal(root.querySelector('.sub').textContent, 'Private to your desk', 'the desk is not named');
});

test('a sign-in that ended is told the same way when the notes are read, and when one is taken down', async () => {
  const over = async () => { throw Object.assign(new Error('The stand-in says the sign-in is over.'), { signedOut: true }); };
  const told = (root, form, when) => {
    const [signIn] = root.querySelectorAll('form');
    assert.equal(signIn.hidden, false, when);
    assert.equal(signIn.querySelector('.said').textContent, 'You were signed out. Sign in again.', when);
    assert.deepEqual([form.hidden, root.querySelector('.notes').hidden, root.querySelector('.confirm').hidden], [true, true, true], when);
    const others = [...root.querySelectorAll('.said')].filter((one) => one !== signIn.querySelector('.said'));
    assert.equal(others.map((one) => one.textContent).join(''), '', `${when}: no other line speaks of a fault`);
  };
  const reading = await card({ ...standIn(), notes: over });
  told(reading.root, reading.form, 'read');
  const note = { id: 'note-1', text: 'An invented note.' };
  const taking = await card({ ...standIn({ notes: [note] }), desks: async () => [{ ...DESK, role: 'lead' }], removeNote: over });
  // The press on a note's own "Take down", as the list tells the card of it. The card asks once more.
  taking.root.querySelector('.notes').children[0].dispatchEvent(new CustomEvent('ss-remove', { detail: { note } }));
  [...taking.root.querySelectorAll('.confirm button')].find((one) => one.textContent === 'Take it down').click();
  for (let i = 0; i < 4; i += 1) await settle();
  told(taking.root, taking.form, 'taken down');
});

// The stand-in document has no layout, so what a browser showed is held here by the rules that mend it.
test('at rest the note is one line high, and the headline is never taller than its line', async () => {
  const { form, note } = await card();
  assert.ok(form.hasAttribute('data-quiet'));
  assert.equal(note.getAttribute('rows'), '1', 'one line at rest');
  note.dispatchEvent(new Event('focus'));
  assert.equal(note.getAttribute('rows'), '3', 'three once it is open');
  const headline = text('src/signal-desk-notes.js').match(/^\.title-in \{([^}]*)\}/m)?.[1] || '';
  assert.doesNotMatch(headline, /\d+px/, 'the form is a column: a width given as a flex basis there is a height');
});

test('the desk picker keeps its place at the right end of the card, now alone there', async () => {
  const source = text('src/signal-desk-notes.js');
  assert.match(source, /^\.head > select \{ margin-left: auto; \}$/m);
  assert.doesNotMatch(source, /\.link\b/, 'no style is left for a button that is gone');
  const { root } = await card({ ...standIn(), desks: async () => [DESK, SECOND] });
  const parts = [...root.querySelector('.head').children];
  const picker = parts.find((one) => one.getAttribute('aria-label') === 'Desk');
  assert.equal(picker.hidden, false, 'on two desks the picker shows');
  const after = parts.slice(parts.indexOf(picker) + 1);
  assert.deepEqual(after.map((one) => [one.textContent, one.hidden]), [['Sign in', true]], 'nothing shown comes after it');
});

test('a press inside the open form does not fold it, even on a part that takes no focus of its own', async () => {
  // Safari gives a pressed button no focus: without this the form folded under "Buying" before the press landed.
  const { form, note } = await card();
  assert.equal(form.getAttribute('tabindex'), '-1', 'the form takes the focus of such a press, and Tab passes it by');
  note.dispatchEvent(new Event('focus'));
  form.dispatchEvent(Object.assign(new Event('focusout'), { relatedTarget: form }));
  assert.ok(!form.hasAttribute('data-quiet'));
});

// A fold is the writer's to foresee: it must not turn on how fast the desk answers, and must not hide a choice.
const press = (root, side) => {
  // As a browser does: the click on a lean reaches the group around it.
  const button = root.querySelector(`.seg button[data-side="${side}"]`);
  root.querySelector('.seg').dispatchEvent({ type: 'click', target: { closest: () => button } });
};
const chosen = (root) => root.querySelector('.seg [aria-pressed="true"]').textContent;
const submit = (form) => form.dispatchEvent(Object.assign(new Event('submit'), { preventDefault() {} }));
/** The focus goes from `field` to nowhere on the page, as when a blank part is pressed or the field is switched off. */
const drop = (form, field) => { field.blur(); form.dispatchEvent(Object.assign(new Event('focusout'), { relatedTarget: null })); };
/** A desk that answers a publication only when told to. */
function slow() {
  const desk = standIn();
  const held = new Promise((resolve) => { desk.answer = resolve; });
  const { addNote } = desk;
  desk.addNote = async (...args) => { await addNote(...args); await held; return {}; };
  return desk;
}

test('once a note is published the form folds, whether the desk answers at once or late', async () => {
  for (const late of [true, false]) {
    const desk = late ? slow() : standIn();
    const { form, note, publish } = await card(desk);
    note.focus();
    type(note, 'An invented note.');
    publish.focus();
    submit(form);
    assert.equal(publish.disabled, true);
    if (late) {
      // The button went off while it held the focus, so the browser drops the focus before the answer comes.
      drop(form, publish);
      await settle();
      assert.ok(!form.hasAttribute('data-quiet'), 'open while the note is on its way');
      desk.answer();
    }
    for (let i = 0; i < 6; i += 1) await settle();
    assert.ok(form.hasAttribute('data-quiet'), late ? 'a late answer folds it' : 'an answer at once folds it');
    assert.equal(note.getAttribute('rows'), '1');
    assert.equal(form.querySelector('.said').textContent, 'Published to Sample Desk.', 'what was said stays in sight');
  }
});

test('a press on the button that leaves the focus on the form, as in Safari, folds it the same', async () => {
  const { form, note } = await card();
  note.focus();
  type(note, 'An invented note.');
  form.focus();
  submit(form);
  for (let i = 0; i < 6; i += 1) await settle();
  assert.ok(form.hasAttribute('data-quiet'));
});

test('a writer still in the form when the note is published keeps it open, with the cursor where it was', async () => {
  for (const place of ['note', 'title']) {
    const desk = slow();
    const made = await card(desk);
    made.note.focus();
    type(made.note, 'An invented note.');
    press(made.root, 'sell');
    made[place].focus();
    submit(made.form);
    desk.answer();
    for (let i = 0; i < 6; i += 1) await settle();
    assert.equal(made.note.value, '', 'published');
    assert.ok(!made.form.hasAttribute('data-quiet'), place);
    assert.equal(made.root.activeElement, made[place]);
    assert.equal(chosen(made.root), 'No lean', 'the next note starts with none');
  }
});

test('a publication that fails late leaves the form open, with the note and the lean in it', async () => {
  const desk = slow();
  const { addNote } = desk;
  desk.addNote = async (...args) => { await addNote(...args); throw new Error('The stand-in refused it.'); };
  const { form, root, note, publish } = await card(desk);
  note.focus();
  type(note, 'An invented note.');
  press(root, 'sell');
  publish.focus();
  submit(form);
  drop(form, publish);
  desk.answer();
  for (let i = 0; i < 6; i += 1) await settle();
  assert.ok(!form.hasAttribute('data-quiet'));
  assert.equal(note.value, 'An invented note.');
  assert.equal(chosen(root), 'Selling');
});

test('a lean chosen and left behind with nothing typed does not wait under the fold for the next note', async () => {
  const { form, root, note, desk } = await card();
  note.focus();
  press(root, 'buy');
  assert.equal(chosen(root), 'Buying');
  drop(form, note);
  assert.ok(form.hasAttribute('data-quiet'), 'it folds');
  assert.equal(chosen(root), 'No lean');
  note.focus();
  type(note, 'An invented note, written later.');
  submit(form);
  for (let i = 0; i < 4; i += 1) await settle();
  assert.deepEqual(desk.sent.map(([, , draft]) => draft.side), [''], 'the later note goes out with no lean');
});

test('a chosen lean stays when the writer goes back to the note or the headline, and goes out with the note', async () => {
  for (const place of ['note', 'title']) {
    const made = await card();
    const { form, root, note, desk } = made;
    const lean = root.querySelector('.seg button[data-side="sell"]');
    // As a browser does: the form is told of each move of the focus, and where it goes.
    const go = (to) => { form.dispatchEvent(Object.assign(new Event('focusout'), { relatedTarget: to })); to.focus(); };
    note.focus();
    go(lean);
    press(root, 'sell');
    go(made[place]);
    assert.equal(chosen(root), 'Selling', `back in the ${place}`);
    type(note, 'An invented note.');
    submit(form);
    for (let i = 0; i < 4; i += 1) await settle();
    assert.deepEqual(desk.sent.map(([, , draft]) => draft.side), ['sell'], `from the ${place}`);
  }
});

test('with words typed the form stays open when the focus leaves it, and the lean stays chosen', async () => {
  for (const place of ['note', 'title']) {
    const made = await card();
    made.note.focus();
    press(made.root, 'buy');
    type(made[place], 'Invented words.');
    drop(made.form, made.note);
    assert.ok(!made.form.hasAttribute('data-quiet'), place);
    assert.equal(chosen(made.root), 'Buying', place);
  }
});

test('a look at another window is not leaving the form: it stays open, and the lean stays chosen', async () => {
  const { form, root, note } = await card();
  note.focus();
  press(root, 'buy');
  // The browser says the focus went out, but the page still holds it on the same box and gives it back on return.
  form.dispatchEvent(Object.assign(new Event('focusout'), { relatedTarget: null }));
  assert.equal(root.activeElement, note);
  assert.ok(!form.hasAttribute('data-quiet'));
  assert.equal(chosen(root), 'Buying');
});

// A press takes the focus as it begins. If the form folded then, what stands below it would move up before the press
// ended, and the press would miss it: "Take down" on a note, or a link of the page. So the fold waits for its end.
/**
 * The ears of the page and of its window, which the card asks for when it is put on the page: `tell('mousedown')` is a
 * press that begins. The third word counts, as in a browser: what was put on with `true` is not taken off without it.
 */
function ears() {
  const heard = [];
  const names = ['addEventListener', 'removeEventListener'];
  const places = { page: document, window: globalThis };
  const was = Object.entries(places).map(([where, place]) => [place, names.map((name) => Object.getOwnPropertyDescriptor(place, name)), where]);
  for (const [place, , where] of was) {
    place.addEventListener = (type, run, first = false) => { heard.push({ where, type, run, first }); };
    place.removeEventListener = (type, run, first = false) => {
      const at = heard.findIndex((one) => one.where === where && one.type === type && one.run === run && one.first === first);
      if (at >= 0) heard.splice(at, 1);
    };
  }
  const tell = (type, more = {}) => { for (const one of [...heard]) if (one.type === type) one.run(Object.assign(new Event(type), more)); };
  return { heard, tell,
    // A field that loses the focus tells it to nobody above it but those who listen first.
    fieldBlur: () => { for (const one of [...heard]) if (one.type === 'blur' && one.first) one.run(new Event('blur')); },
    done: () => { for (const [place, kept] of was) names.forEach((name, n) => { if (kept[n]) Object.defineProperty(place, name, kept[n]); else delete place[name]; }); } };
}
/** The focus comes to `field` from outside the form, as a browser tells it. */
const enter = (form, field) => { field.focus(); form.dispatchEvent(new Event('focusin')); };
const soon = () => new Promise((resolve) => setTimeout(resolve, 5));

test('a press on what stands below the open form is not moved from under: the form folds when the press is over', async () => {
  for (const end of ['mouseup', 'dragend', 'contextmenu', 'blur']) {
    const page = ears();
    const { view, form, root, note } = await card();
    view.connectedCallback();
    note.focus();
    press(root, 'buy');
    page.tell('mousedown');
    page.fieldBlur();
    drop(form, note);
    page.tell('pointercancel'); // as a drag does when it begins
    page.tell('keydown', { key: 'Control' });
    await soon();
    assert.ok(!form.hasAttribute('data-quiet'), 'the press has begun, and nothing moves');
    page.tell(end);
    assert.ok(!form.hasAttribute('data-quiet'), 'nor does it before the click has gone where it was meant');
    await soon();
    assert.ok(form.hasAttribute('data-quiet'), `it folds after ${end}`);
    assert.equal(chosen(root), 'No lean');
    // With no press, as when the keyboard moves on, it folds at once.
    note.focus();
    drop(form, note);
    assert.ok(form.hasAttribute('data-quiet'));
    page.done();
  }
});

test('a press that ends with the writer back in the form, or with words in it, does not fold it', async () => {
  const back = { 'the writer is back': ({ note }) => note.focus(), 'words are in it': ({ note }) => type(note, 'Invented words.') };
  for (const [how, does] of Object.entries(back)) {
    const page = ears();
    const made = await card();
    made.view.connectedCallback();
    made.note.focus();
    page.tell('mousedown');
    drop(made.form, made.note);
    page.tell('mouseup');
    does(made);
    await soon();
    assert.ok(!made.form.hasAttribute('data-quiet'), how);
    page.done();
  }
});

test('after a press whose end the page never heard, Tab out of the empty form folds it at once', async () => {
  const page = ears();
  const { view, form, note } = await card();
  view.connectedCallback();
  note.focus();
  page.tell('mousedown');
  page.tell('keydown', { key: 'Tab' });
  drop(form, note);
  assert.ok(form.hasAttribute('data-quiet'));
  page.done();
});

test('a fold still waiting when the writer comes back does not fold the form under the next press', async () => {
  const page = ears();
  const { view, form, root, note } = await card();
  view.connectedCallback();
  enter(form, note);
  page.tell('mousedown');
  drop(form, note); // the end of this press is never heard
  enter(form, note);
  // A press on a lean, in a browser where a button takes no focus: the form itself has it.
  page.tell('mousedown');
  form.focus();
  press(root, 'buy');
  page.tell('mouseup');
  await soon();
  assert.ok(!form.hasAttribute('data-quiet'), 'the form stays');
  assert.equal(chosen(root), 'Buying');
  // It is one fold that is off, and not every one: the next press outside folds the form.
  page.tell('mousedown');
  drop(form, form);
  page.tell('mouseup');
  await soon();
  assert.ok(form.hasAttribute('data-quiet'));
  page.done();
});

test('a fold still waiting does not happen as the next press begins, but when that one is over', async () => {
  const page = ears();
  const { view, form, note } = await card();
  view.connectedCallback();
  enter(form, note);
  page.tell('mousedown');
  drop(form, note); // the end of this press is never heard, so the empty form is still open
  await soon();
  assert.ok(!form.hasAttribute('data-quiet'), 'the fold waits');
  // The next press is on what stands below the form. Folded now, the form would pull it up from under the press.
  page.tell('mousedown');
  await soon();
  assert.ok(!form.hasAttribute('data-quiet'), 'the next press has begun, and nothing moves');
  page.tell('mouseup');
  assert.ok(!form.hasAttribute('data-quiet'), 'nor does it before the click has gone where it was meant');
  await soon();
  assert.ok(form.hasAttribute('data-quiet'), 'it folds when that press is over');
  page.done();
});

test('a press on the open form itself, with no fold waiting, does not fold it', async () => {
  const page = ears();
  const { view, form, root, note } = await card();
  view.connectedCallback();
  enter(form, note);
  page.tell('mousedown');
  form.focus();
  press(root, 'sell');
  page.tell('mouseup');
  await soon();
  assert.ok(!form.hasAttribute('data-quiet'));
  assert.equal(chosen(root), 'Selling');
  page.done();
});

test('a card taken off the page in the middle of a press does not wait for its end when it is put back', async () => {
  const page = ears();
  const { view, form, note } = await card();
  view.connectedCallback();
  note.focus();
  page.tell('mousedown');
  view.disconnectedCallback();
  view.connectedCallback();
  drop(form, note);
  assert.ok(form.hasAttribute('data-quiet'));
  page.done();
});

test('the card listens for a press while it is on the page, and no longer', async () => {
  const page = ears();
  const { view } = await card();
  view.connectedCallback();
  // On the page it listens first, so that nothing a press lands on can keep it from the card. On the window it must not.
  assert.deepEqual(page.heard.map(({ where, type, first }) => `${where} ${type} ${first}`).sort(),
    ['page contextmenu true', 'page dragend true', 'page keydown true', 'page mousedown true', 'page mouseup true', 'window blur false']);
  view.disconnectedCallback();
  assert.deepEqual(page.heard, []);
  page.done();
});

function text(path) { return readFileSync(new URL(`../signals/${path}`, import.meta.url), 'utf8'); }
