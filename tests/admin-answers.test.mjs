// The admin page when the service says no, or says nothing (assets/admin-rules.js): the time limit on
// each question, and the page's own words for each kind of no. The errors are made by the site's own
// copy of the account's script (signals/src/desk.js) against a made-up service, so the page is tested
// on what that script really hands it. Every address here is made up.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// The site's package.json does not mark its scripts as modules, so a module is read as text and loaded from that.
const text = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const load = (source) => import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);

const { LIMIT, within, noKind, databaseWords, why, changeWords, gateFor } = await load(text('../assets/admin-rules.js'));
// desk.js imports two files beside it, for the desk's notes and for deliveries. Neither is used here.
const { createDesk } = await load(`const NOTES_FORMAT = 'notes'; const deliveryProblem = () => '';\n${text('../signals/src/desk.js').replace(/^import .*$/gm, '')}`);

const URL_ = 'https://desk.example';
const wait = (ms) => new Promise((done) => { setTimeout(done, ms); });

// A signed-in person at a service that gives one answer to everything: [status, body], or 'cut' for no answer at all.
function signedIn(answer) {
  const kept = new Map();
  const storage = { getItem: (key) => kept.get(key) ?? null, setItem: (key, value) => kept.set(key, value), removeItem: (key) => kept.delete(key) };
  storage.setItem('signalshopper.desk', JSON.stringify({ url: URL_, access_token: 'token-1', refresh_token: 'again-1', expires_at: 2_000_000, user: { id: '11111111-1111-4111-8111-111111111111', email: 'owner@example.test' } }));
  const fetch = async () => {
    if (answer === 'cut') throw new TypeError('Failed to fetch');
    const [status, body] = answer;
    return { ok: status >= 200 && status < 300, status, text: async () => (body === undefined ? '' : JSON.stringify(body)) };
  };
  return { desk: createDesk({ url: URL_, key: 'public-key', fetch, storage, now: () => 1_000_000_000 }), storage };
}

// The error desk.js throws for an answer, as the page would catch it. The Engine question is in every copy of desk.js.
async function refusal(answer) {
  const { desk, storage } = signedIn(answer);
  const error = await desk.panelRole().then(() => null, (thrown) => thrown);
  assert.ok(error, 'the question was refused');
  return { error, kept: storage.getItem('signalshopper.desk') !== null };
}

test('a question that never answers is given up at the limit, and is marked slow', async () => {
  const started = Date.now();
  const error = await within(new Promise(() => {}), 30).then(() => null, (thrown) => thrown);
  assert.equal(error?.slow, true);
  assert.equal(noKind(error), 'slow');
  assert.ok(Date.now() - started < 1000);
  // The limit also beats a clock four times as long, made in the same moment. Node runs the timers that are due in the
  // order of their times, so a busy machine cannot put the clock first.
  const clock = wait(40).then(() => 'clock');
  assert.equal(await Promise.race([within(new Promise(() => {}), 10).then(() => 'answer', (thrown) => (thrown.slow ? 'limit' : 'other')), clock]), 'limit');
});

test('an answer in time is passed on, and so is a no', async () => {
  assert.equal(await within(Promise.resolve('owner'), 30), 'owner');
  assert.equal(await within('owner', 30), 'owner');
  const no = Object.assign(new Error('no'), { status: 403 });
  assert.equal(await within(Promise.reject(no), 30).then(() => null, (thrown) => thrown), no);
});

test('an answer that comes after the limit changes nothing and upsets nothing', async () => {
  let unhandled = 0;
  const count = () => { unhandled += 1; };
  process.on('unhandledRejection', count);
  // Each answer is given only once its question has been given up, so it comes after the limit however busy the
  // machine is. Answers on clocks of their own could come first on a busy machine.
  let no;
  const lateNo = new Promise((_, refuse) => { no = refuse; });
  assert.equal((await within(lateNo, 10).then(() => null, (thrown) => thrown)).slow, true);
  no(new Error('too late'));
  let yes;
  const lateYes = new Promise((done) => { yes = done; });
  assert.equal((await within(lateYes, 10).then(() => null, (thrown) => thrown)).slow, true);
  yes('owner');
  await wait(80);
  process.off('unhandledRejection', count);
  assert.equal(unhandled, 0);
});

test('the limit is 15 seconds, and the line the page holds before its script runs keeps the same', () => {
  assert.equal(LIMIT, 15000);
  const page = text('../admin/index.html');
  assert.match(page, /<p class="lead" role="status" data-before>Checking whether this page is for you\.<\/p>/);
  assert.match(page, /querySelector\('\[data-before\]'\)[\s\S]*The page did not load\.[\s\S]*\}, 15000\);/);
});

test('every question the page asks has the limit, so nothing waits for ever', () => {
  const page = text('../assets/admin-page.js');
  // The first questions and the lists are each asked inside one limit. Every other question has its own.
  assert.match(page, /await within\(finding\(\)\)/);
  assert.equal(page.match(/await within\(read\(\)\)/g)?.length, 1);
  const inside = (from, to) => page.slice(page.indexOf(from), page.indexOf(to));
  const limited = [inside('async function read()', 'function take('), inside('const finding = async () => {', 'await within(finding())')];
  const bare = page.split('\n').filter((line) => /await\b.*\bdesk\??\.\w+\(/.test(line) && !/await ask\(desk\.\w+\(/.test(line) && !limited.some((part) => part.includes(line)));
  assert.deepEqual(bare, []);
  // A role, a block, each of many roles, three for licences, a label, a real name, and a word put on the list or taken off.
  assert.equal(page.match(/await ask\(desk\.\w+\(/g)?.length, 10);
});

test('each kind of no is told apart by what desk.js marks on it', async () => {
  const kinds = [
    [[401, { code: 'PGRST301', message: 'JWT expired' }], 'out'],
    [[403, { code: '42501', message: 'This is for SignalShopper\'s owners.' }], 'refused'],
    [[403], 'refused'],
    [[404, { code: 'PGRST202', message: 'Could not find the function' }], 'missing'],
    [[429], 'busy'],
    [[500, { message: 'internal' }], 'fault'],
    [[503], 'fault'],
    [[400, { code: '22023', message: 'A guest needs a last day that is today or later.' }], 'said'],
    ['cut', 'unreached'],
  ];
  for (const [answer, kind] of kinds) assert.equal(noKind((await refusal(answer)).error), kind, JSON.stringify(answer));
  assert.equal(noKind(Object.assign(new Error('You are signed out. Sign in again.'), { signedOut: true })), 'out');
});

test('a 401 is a sign-in the service no longer takes: desk.js forgets it, and the page says signed out', async () => {
  const { error, kept } = await refusal([401, { code: 'PGRST301', message: 'JWT expired' }]);
  assert.equal(error.signedOut, true);
  assert.equal(kept, false); // desk.js has forgotten the sign-in before the page hears of it. The page cannot keep it.
  assert.deepEqual(gateFor(error), { gate: 'out', words: '' });
  // No other answer forgets it.
  for (const answer of [[403], [403, { message: 'This is for SignalShopper\'s owners.' }], [404], [429], [500], 'cut']) assert.equal((await refusal(answer)).kept, true, JSON.stringify(answer));
});

test('signed in and refused is never called signed out', async () => {
  const { error } = await refusal([403]);
  assert.equal(error.message, 'This account may not do that.'); // desk.js's words, which the page does not show
  assert.equal(databaseWords(error), '');
  assert.deepEqual(gateFor(error), { gate: 'no', words: '' }); // the page for owners, and this account is not one
  assert.deepEqual(gateFor(error, true), { gate: 'no', words: '' });
  assert.equal(why(error), 'The database refused that.');
  assert.equal(changeWords(error), 'The database refused that. Nothing was changed.');
  const said = (await refusal([403, { code: '42501', message: 'You cannot change your own role. Another owner does it.' }])).error;
  assert.deepEqual(gateFor(said), { gate: 'no', words: '' });
  assert.equal(changeWords(said), 'You cannot change your own role. Another owner does it.');
});

test('the words when the page could not check, for each kind of no', async () => {
  const slow = await within(new Promise(() => {}), 5).then(() => null, (thrown) => thrown);
  assert.deepEqual(gateFor(slow), { gate: 'error', words: 'The service did not answer in 15 seconds. The page could not check whether it is for you.' });
  assert.deepEqual(gateFor(slow, true), { gate: 'error', words: 'The service did not answer in 15 seconds. The page could not read its lists.' });
  const cut = (await refusal('cut')).error;
  assert.deepEqual(gateFor(cut), { gate: 'error', words: 'The page could not reach the service, so it could not check whether it is for you. Check your connection.' });
  assert.deepEqual(gateFor(cut, true), { gate: 'error', words: 'The page could not reach the service, so it could not read its lists. Check your connection.' });
  assert.deepEqual(gateFor((await refusal([500])).error), { gate: 'error', words: 'The service had a fault (500). The page could not check whether it is for you.' });
  assert.deepEqual(gateFor((await refusal([429])).error), { gate: 'error', words: 'The service is taking too many requests. The page could not check whether it is for you. Wait a minute.' });
  assert.deepEqual(gateFor((await refusal([400])).error, true), { gate: 'error', words: 'The service refused that (400). The page could not read its lists.' });
  // A database without roles is not a fault: the page says roles are not turned on, as it does for a desk.js that cannot ask.
  assert.deepEqual(gateFor((await refusal([404, { code: 'PGRST202', message: 'Could not find the function' }])).error), { gate: 'off', words: '' });
});

test('the words when a change was not made, or may not have been', async () => {
  const slow = await within(new Promise(() => {}), 5).then(() => null, (thrown) => thrown);
  assert.equal(changeWords(slow), 'The service did not answer in 15 seconds. The change may or may not have been made. Load the page again in a moment to see.');
  // Where the list could not be read again either, the page says how to see it, once.
  assert.equal(changeWords(slow, false), 'The service did not answer in 15 seconds. The change may or may not have been made.');
  assert.equal(changeWords((await refusal('cut')).error), 'The page could not reach the service. Check your connection and try again.');
  assert.equal(changeWords((await refusal([500, { message: 'internal' }])).error), 'The service had a fault (500). The change may or may not have been made. Load the page again in a moment to see.');
  assert.equal(changeWords((await refusal([429])).error), 'The service is taking too many requests. Wait a minute and try again.');
  assert.equal(changeWords((await refusal([404, { message: 'Could not find the function' }])).error), 'The database does not have that yet. Nothing was changed.');
  assert.equal(changeWords((await refusal([400])).error), 'The service refused that (400). Nothing was changed.');
  // A rule of the database's is said in the database's words, which were written for this page (access/schema.sql).
  assert.equal(changeWords((await refusal([400, { code: '22023', message: 'The licence allows 5 people and is full.' }])).error), 'The licence allows 5 people and is full.');
});

test('none of the words desk.js wrote for the desk\'s notes reach the page', async () => {
  for (const answer of [[403], [400], [404], [409], [429], [500], [503], 'cut']) {
    const { error } = await refusal(answer);
    for (const words of [why(error), changeWords(error), gateFor(error).words, gateFor(error, true).words]) {
      assert.doesNotMatch(words, /notes|signed out|Sign in|Too many tries/, `${JSON.stringify(answer)}: ${words}`);
    }
  }
});
