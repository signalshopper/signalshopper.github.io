// What the admin page says of roles, licences and a block is what the database does since the signals began to follow roles
// and licences, on 26 December 2026: a signed-in account reads them, on the site and by email, only with one of the two; a
// blocked account reads none; the Engine still keeps its own list. A block does not stop a sign-in, the Lab, or the Engine
// for an account on its list.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const js = readFileSync(new URL('../assets/admin-page.js', import.meta.url), 'utf8');

/** One function of the page, or a piece of one, run with a helper that keeps the words of what it draws. */
const el = (tag, props = {}, inside = []) => [props.text, ...[inside].flat(9)].filter(Boolean).flat(9);
const drawRule = (hasLicences) => {
  const folded = js.slice(js.indexOf('const folded = '), js.indexOf('// The way back to the list'));
  const source = folded + js.slice(js.indexOf('function drawRule() {'), js.indexOf('\nfunction drawTools('));
  return new Function('el', 'state', `${source}\nreturn drawRule();`)(el, { hasLicences, opened: {} });
};
const blockWords = (hasLicences, blocked = false) => {
  const from = js.indexOf("el('p', { text: one.blocked");
  const source = js.slice(from, js.indexOf('}),', from) + 2);
  return new Function('el', 'state', 'one', `return ${source};`)(el, { hasLicences }, { blocked }).join(' ');
};

test('the card at the top says who reads the signals, and that the Engine keeps its own list', () => {
  assert.deepEqual(drawRule(true), [
    'Roles and licences open the signals.',
    'An account reads the signals, on the site and by email, only with a role or a licence.',
    'The Engine does not follow roles yet: it keeps its own list.',
  ]);
  // A database with no licences: the page is about roles alone.
  assert.deepEqual(drawRule(false), [
    'Roles open the signals.',
    'An account reads the signals, on the site and by email, only with a role.',
    'The Engine does not follow roles yet: it keeps its own list.',
  ]);
});

test('beside the Block button the page says what a block stops, and what it does not', () => {
  assert.equal(blockWords(true), 'A blocked account’s role and licences stop counting, so it cannot read the signals. It can still sign in, open the Lab, and open the Engine if it is on the Engine’s list. You can unblock it at any time.');
  assert.match(blockWords(false), /^A blocked account’s role stops counting, so it cannot read the signals\. /);
  assert.equal(blockWords(true, true), 'Its role does not count. Unblocking gives back what it held.');
});

test('the rules say that the signals follow the roles, and nothing on the page says they do not', () => {
  assert.ok(js.includes("'The table above is what each role is for. The signals follow it. The Engine does not yet: it keeps its own list.',"));
  for (const old of [/do not open anything/, /During testing/, /anyone signed in (sees|can read)/, /Until the signals/, /a role changes nothing/]) assert.doesNotMatch(js, old);
});
