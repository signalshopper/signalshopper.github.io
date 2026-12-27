// The account page's script (assets/account-page.js), run as it is in a made-up page.
//   node --test tests/account-page.test.mjs
//
// The page shows who is signed in by the word of the site's header (assets/site-header.js). Here the header is made
// up: a record the test writes, and a word the test says. The page, its clock and its timers are made up too, and
// every person is invented. Nothing reaches a network.
//
// What is held:
//   1. the page as it was: its waiting line, the account with or without the Engine's rows, a visitor sent to sign in,
//      and its own limit of six seconds at the load
//   2. a sign-in that changes while the page is open: the waiting line, and not the person before, until the header's
//      word (the design pass on site 168, its third point)
//   3. the header's own limit on its question: its word "not answered" shows the account without the Engine's rows
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const HTML = read('account.html');
const SOURCE = read('assets/account-page.js');
// The waiting line is the page's own, written in its HTML. The script writes no such sentence.
const CHECKING = /<p id="wait"[^>]*>([^<]+)<\/p>/.exec(HTML)[1];
const LEAVING = 'Account access unconfirmed. Opening sign-in…';
const SIGN_IN = '/sign-in.html?next=%2Faccount.html';
const KEY = 'signalshopper.desk';
const session = (id) => JSON.stringify({ user: { id } });

// An element: only what the script uses of one.
class El {
  constructor(tag, id = '') { Object.assign(this, { tag, id, hidden: false, disabled: false, text: '', children: [], parent: null, attrs: {}, heard: {}, href: '' }); }
  get textContent() { return this.text + this.children.map((one) => one.textContent).join(''); }
  set textContent(words) { this.text = String(words); this.children = []; }
  append(...more) { for (const one of more) { one.parent = this; this.children.push(one); } }
  remove() { if (this.parent) this.parent.children = this.parent.children.filter((one) => one !== this); this.parent = null; }
  below() { return this.children.flatMap((one) => [one, ...one.below()]); }
  querySelector(tag) { return this.below().find((one) => one.tag === tag) || null; }
  setAttribute(name, value) { this.attrs[name] = String(value); }
  addEventListener(kind, run) { (this.heard[kind] ||= []).push(run); }
  cloneNode() {
    const copy = new El(this.tag, this.id);
    Object.assign(copy, { hidden: this.hidden, text: this.text, href: this.href, attrs: { ...this.attrs } });
    copy.append(...this.children.map((one) => one.cloneNode()));
    return copy;
  }
}

// The page as account.html writes it, with a header whose record is `record`. What a test may do to it is below.
async function open(record = {}) {
  for (const id of ['wait', 'in', 'who', 'opens', 'leave']) assert.match(HTML, new RegExp(`id="${id}"`), `account.html has #${id}`);
  assert.match(HTML, /<div id="in" hidden>/, 'the account is hidden until the script shows it');
  const wait = new El('p', 'wait'), signedIn = new El('div', 'in'), who = new El('b', 'who'), opens = new El('ul', 'opens'), leave = new El('button', 'leave');
  wait.text = CHECKING;
  signedIn.hidden = true;
  const row = (name) => { const li = new El('li'); const b = new El('b'); b.text = name; li.append(b); return li; };
  opens.append(row('My Signals'), row('Providers'));
  signedIn.append(who, opens, leave);
  const body = new El('body');
  body.append(wait, signedIn);
  const account = { email: '', listed: false, known: false, ...record };
  let clock = 1000;
  const timers = [], went = [], heard = {}, words = [], left = [];
  let serial = 0;
  const settle = async () => { for (let turn = 0; turn < 4; turn += 1) await new Promise((done) => setImmediate(done)); };
  const page = {
    account, went, left, wait, in: signedIn, who, leave,
    // The rows under "What this account opens", by their names.
    rows: () => opens.children.map((li) => li.querySelector('b').textContent),
    // What a person reads: the waiting line, or the address the account is shown under.
    reads: () => (signedIn.hidden ? (wait.hidden ? null : wait.textContent) : who.textContent),
    // The header's record changes, and the header says so.
    async says(now = {}) { Object.assign(account, now); for (const run of words) run({ detail: { ...account } }); await settle(); },
    // The header's record changes and nothing is said, as while its question about a new person is open.
    silently(now = {}) { Object.assign(account, now); },
    // The browser tells the window something. Its time is the clock's, unless the test gives another.
    async hears(kind, event = {}) { for (const run of heard[kind] || []) run({ timeStamp: clock, ...event }); await settle(); },
    saved: (was, now, more = {}) => page.hears('storage', { key: KEY, oldValue: was && session(was), newValue: now && session(now), ...more }),
    // Time passes: each timer that falls due is run in its turn.
    async pass(ms) {
      const end = clock + ms;
      for (;;) {
        const next = timers.filter((timer) => timer.due <= end).sort((a, b) => a.due - b.due)[0];
        if (!next) break;
        clock = next.due;
        timers.splice(timers.indexOf(next), 1);
        next.run();
        await settle();
      }
      clock = end;
    },
    timers: () => timers.length,
    async press() { for (const run of leave.heard.click || []) await run(); await settle(); },
  };
  const browser = {
    document: {
      getElementById: (id) => [body, ...body.below()].find((one) => one.id === id) || null,
      createElement: (tag) => new El(tag),
      addEventListener: (kind, run) => { assert.equal(kind, 'signalshopper:account'); words.push(run); },
    },
    location: { pathname: '/account.html', replace: (to) => went.push(to) },
    performance: { now: () => clock },
    setTimeout: (run, ms) => { timers.push({ id: ++serial, due: clock + ms, run }); return serial; },
    clearTimeout: (id) => { const found = timers.findIndex((timer) => timer.id === id); if (found >= 0) timers.splice(found, 1); },
    addEventListener: (kind, run) => { (heard[kind] ||= []).push(run); },
  };
  // The script's one import line is answered with the made-up header. Nothing else of it is changed.
  const IMPORT = /^import \{ account, signOut \} from '\/assets\/site-header\.js';\n/m;
  assert.match(SOURCE, IMPORT, 'the page takes the header\'s record and its sign-out, and nothing else');
  const source = SOURCE.replace(IMPORT, '');
  assert.doesNotMatch(source, /^\s*(import|export)\b/m, 'an import or export this test does not know how to answer');
  const signOut = async () => { left.push('signOut'); await page.hears('signalshopper:sign-in'); };
  new Function('account', 'signOut', ...Object.keys(browser), '"use strict";' + source)(account, signOut, ...Object.values(browser));
  await settle();
  return page;
}

const ONE = { email: 'one@example.test', listed: true, known: true };
const TWO = { email: 'two@example.test', listed: false, known: true };
const ENGINE = ['My Signals', 'Providers', 'Live Operations', 'Engine'];
const PLAIN = ['My Signals', 'Providers'];
// A page that shows the first person, on the Engine's list, long after its load.
async function showing() {
  const page = await open();
  await page.says(ONE);
  await page.pass(60000);
  assert.equal(page.reads(), ONE.email);
  assert.deepEqual(page.rows(), ENGINE);
  return page;
}

// ---- 1. The page as it was.

test('until the header has said who is signed in the page shows its waiting line; the word shows the account, with the Engine\'s rows for a person on its list alone', async () => {
  const page = await open();
  assert.equal(page.reads(), CHECKING);
  await page.says(ONE);
  assert.equal(page.reads(), ONE.email);
  assert.equal(page.wait.hidden, true);
  assert.deepEqual(page.rows(), ENGINE);
  // The same word again adds no second row; a person who is not on the list has none.
  await page.says(ONE);
  assert.deepEqual(page.rows(), ENGINE);
  await page.says(TWO);
  assert.equal(page.reads(), TWO.email);
  assert.deepEqual(page.rows(), PLAIN);
  assert.deepEqual(page.went, []);
});

test('a header that knew already when the page was loaded is drawn at once, and no wait is begun', async () => {
  const page = await open(ONE);
  assert.equal(page.reads(), ONE.email);
  assert.deepEqual(page.rows(), ENGINE);
  assert.equal(page.timers(), 0);
});

test('a visitor is sent to the sign-in page, which brings them back here', async () => {
  const page = await open();
  await page.says({ known: true, email: '' });
  assert.equal(page.reads(), LEAVING);
  assert.deepEqual(page.went, [SIGN_IN]);
});

test('at the load the page waits six seconds: then a visitor is sent to sign in, and a signed-in person is shown without the Engine\'s rows, which a late answer adds', async () => {
  const nobody = await open();
  await nobody.pass(5999);
  assert.equal(nobody.reads(), CHECKING);
  assert.deepEqual(nobody.went, []);
  await nobody.pass(1);
  assert.equal(nobody.reads(), LEAVING);
  assert.deepEqual(nobody.went, [SIGN_IN]);

  const somebody = await open({ email: ONE.email });
  await somebody.pass(5999);
  assert.equal(somebody.reads(), CHECKING);
  await somebody.pass(1);
  assert.equal(somebody.reads(), ONE.email);
  assert.deepEqual(somebody.rows(), PLAIN);
  await somebody.says(ONE);
  assert.deepEqual(somebody.rows(), ENGINE);
  assert.deepEqual(somebody.went, []);
});

test('the header\'s word ends the wait: six seconds on, nothing more is done', async () => {
  const page = await open();
  await page.pass(3000);
  await page.says(ONE);
  assert.equal(page.timers(), 0, 'the wait is taken back');
  await page.pass(60000);
  assert.equal(page.reads(), ONE.email);
  assert.deepEqual(page.rows(), ENGINE);
  assert.deepEqual(page.went, []);
});

// ---- 2. The sign-in changes while the page is open.

test('somebody else signs in, in another window: the person before goes at once, the waiting line stands, and the header\'s word shows the new person', async () => {
  const page = await showing();
  // The header looks, finds the second person, and says nothing while its question about them is open.
  await page.saved('one', 'two');
  page.silently({ email: TWO.email, listed: false, known: false });
  assert.equal(page.reads(), CHECKING, 'not the first person\'s address, nor their rows');
  assert.equal(page.in.hidden, true);
  await page.pass(2000);
  assert.equal(page.reads(), CHECKING);
  await page.says(TWO);
  assert.equal(page.reads(), TWO.email);
  assert.deepEqual(page.rows(), PLAIN, 'the Engine\'s rows of the person before are gone');
  assert.equal(page.timers(), 0);
  assert.deepEqual(page.went, []);
});

test('a sign-out in another window, and everything kept taken away: the waiting line, then the way to sign in', async () => {
  for (const saved of [(page) => page.saved('one', null), (page) => page.hears('storage', { key: null })]) {
    const page = await showing();
    await saved(page);
    assert.equal(page.reads(), CHECKING);
    await page.says({ email: '', listed: false, known: true });
    assert.equal(page.reads(), LEAVING);
    assert.deepEqual(page.went, [SIGN_IN]);
  }
});

test('the sign-in changed by another part of this page, and a return from the back-and-forward store, are waited for in the same way', async () => {
  for (const [kind, event] of [['signalshopper:sign-in', {}], ['pageshow', { persisted: true }]]) {
    const page = await showing();
    await page.hears(kind, event);
    assert.equal(page.reads(), CHECKING, kind);
    // The header finds the same person, and says so.
    await page.says(ONE);
    assert.equal(page.reads(), ONE.email);
    assert.deepEqual(page.rows(), ENGINE);
  }
  // A page that is shown anew without coming from that store has changed nothing.
  const page = await showing();
  await page.hears('pageshow', { persisted: false });
  assert.equal(page.reads(), ONE.email);
  assert.equal(page.timers(), 0);
});

test('a save that changes nobody leaves the account where it is: another page\'s setting, and the same person\'s sign-in made new', async () => {
  const page = await showing();
  await page.hears('storage', { key: 'signalshopper.stars', oldValue: '[]', newValue: '["INVA"]' });
  await page.saved('one', 'one');
  assert.equal(page.reads(), ONE.email);
  assert.deepEqual(page.rows(), ENGINE);
  assert.equal(page.timers(), 0);
  // What cannot be read counts as a change.
  await page.hears('storage', { key: KEY, oldValue: 'not json', newValue: session('one') });
  assert.equal(page.reads(), CHECKING);
});

test('a change that the header has already spoken of does not take away what the page drew for it, also where the clock is coarse', async () => {
  const page = await showing();
  // The header heard first, looked, and said who is signed in now. Only then does the page hear of the save,
  // which bears the save's own time: earlier than the word, or the same on a coarse clock.
  const at = 61000;
  await page.says(TWO);
  await page.saved('one', 'two', { timeStamp: at - 5 });
  assert.equal(page.reads(), TWO.email);
  await page.saved('one', 'two', { timeStamp: at });
  assert.equal(page.reads(), TWO.email);
  assert.equal(page.timers(), 0);
  // A later save is a new change.
  await page.pass(1);
  await page.saved('two', 'three');
  assert.equal(page.reads(), CHECKING);
});

test('after a change the page waits six seconds for the word: then the new person is shown without the Engine\'s rows, which their answer adds', async () => {
  const page = await showing();
  await page.saved('one', 'two');
  page.silently({ email: TWO.email, listed: false, known: false });
  await page.pass(5999);
  assert.equal(page.reads(), CHECKING);
  await page.pass(1);
  assert.equal(page.reads(), TWO.email, 'their address, not the first person\'s');
  assert.deepEqual(page.rows(), PLAIN);
  await page.says({ email: TWO.email, listed: true, known: true });
  assert.deepEqual(page.rows(), ENGINE);
  assert.deepEqual(page.went, []);
});

test('after a change, a header that has not looked yet in six seconds: the record it last said is shown again, nobody is sent away, and its word redraws', async () => {
  const page = await showing();
  await page.saved('one', 'two');
  await page.pass(5999);
  assert.equal(page.reads(), CHECKING);
  await page.pass(1);
  assert.equal(page.reads(), ONE.email, 'nobody is left at the waiting line with no way on');
  assert.deepEqual(page.rows(), ENGINE);
  assert.deepEqual(page.went, []);
  await page.says(TWO);
  assert.equal(page.reads(), TWO.email);
  assert.deepEqual(page.rows(), PLAIN);
});

test('one wait at a time: a second change begins the six seconds anew, and leaves one timer', async () => {
  const page = await showing();
  await page.saved('one', 'two');
  page.silently({ email: TWO.email, listed: false, known: false });
  await page.pass(4000);
  await page.saved('two', 'three');
  page.silently({ email: 'three@example.test', listed: false, known: false });
  assert.equal(page.timers(), 1);
  await page.pass(5999);
  assert.equal(page.reads(), CHECKING, 'ten seconds after the first change, six are not over since the second');
  await page.pass(1);
  assert.equal(page.reads(), 'three@example.test');
  assert.equal(page.timers(), 0);
});

test('the page\'s own "Sign out" shows no waiting line: the page is leaving', async () => {
  const page = await showing();
  await page.press();
  assert.deepEqual(page.left, ['signOut']);
  assert.equal(page.leave.disabled, true);
  assert.equal(page.reads(), ONE.email);
  assert.equal(page.timers(), 0);
});

// ---- 3. The header's own limit on its question.

test('the header says that it has not been answered: the account is shown at once without the Engine\'s rows, the wait is over, and the answer adds them', async () => {
  const page = await open({ email: ONE.email });
  await page.pass(3000);
  await page.says({ unanswered: true });
  assert.equal(page.reads(), ONE.email);
  assert.deepEqual(page.rows(), PLAIN);
  assert.equal(page.timers(), 0);
  await page.says({ ...ONE, unanswered: false });
  assert.deepEqual(page.rows(), ENGINE);
  assert.deepEqual(page.went, []);
});

test('the same word after a change shows the new person without the rows of the person before', async () => {
  const page = await showing();
  await page.saved('one', 'two');
  page.silently({ email: TWO.email, listed: false, known: false, unanswered: false });
  await page.pass(1000);
  await page.says({ unanswered: true });
  assert.equal(page.reads(), TWO.email);
  assert.deepEqual(page.rows(), PLAIN);
  assert.equal(page.timers(), 0);
});

test('a word that knows nothing and names nobody changes nothing, and an older header\'s word without "unanswered" is read as before', async () => {
  const page = await open();
  await page.says({ unanswered: true });
  assert.equal(page.reads(), CHECKING);
  assert.deepEqual(page.went, []);
  const older = await open();
  await older.says({ email: ONE.email, listed: false, known: false });
  assert.equal(older.reads(), CHECKING, 'not known yet: the page waits, as it did');
  await older.says(ONE);
  assert.deepEqual(older.rows(), ENGINE);
});

// ---- No sentence is new.

test('the script writes one sentence into the page, as it did, and the waiting line stays the page\'s own', () => {
  const texts = [...SOURCE.matchAll(/textContent = ('[^']*')/g)].map(([, text]) => text);
  assert.deepEqual(texts, ["'Engine'", "'This account is on the Engine’s list.'", "'Open'", "'Live Operations'", "'Compare engine runs with published signals.'", `'${LEAVING}'`]);
  assert.equal(SOURCE.includes(CHECKING), false);
  assert.equal(CHECKING, 'Checking whether you are signed in.');
});
