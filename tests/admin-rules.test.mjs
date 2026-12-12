// The admin page's rules (assets/admin-rules.js): what a person holds, what a filter shows, and what
// is wrong with a change before it is asked for. Every address here is made up.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// The site's package.json does not mark its scripts as modules, so the page's module is read as text
// and loaded from that. It imports nothing itself.
const source = readFileSync(new URL('../assets/admin-rules.js', import.meta.url));
const {
  ROLES, FILTERS, roleName, today, dayAfter, dayWords, isDay, isEmail, holds, roleWords, tags, counts, shown, addresses, problem, locked, changes,
} = await import(`data:text/javascript;base64,${source.toString('base64')}`);

const DAY = '2026-12-12';
const one = (over = {}) => ({ email: 'someone@example.test', joined: '2026-12-01T10:00:00+00:00', seen: null, confirmed: true, way: 'email', role: null, lastDay: null, blocked: false, machine: false, ...over });

test('the four roles, in the order the page offers them', () => {
  assert.deepEqual(ROLES.map((role) => role.id), ['none', 'guest', 'team', 'owner']);
  assert.equal(roleName('team'), 'Team');
  assert.equal(roleName(null), 'No role');
  assert.equal(roleName('admin'), 'No role');
});

test('days are counted in UTC, as the database counts them', () => {
  assert.equal(today(Date.UTC(2026, 11, 12, 23, 59)), '2026-12-12');
  assert.equal(today(Date.UTC(2026, 11, 13, 0, 0)), '2026-12-13');
  assert.equal(dayAfter('2026-12-12', 14), '2026-12-26');
  assert.equal(dayAfter('2026-12-20', 14), '2027-01-03');
  assert.equal(dayWords('2026-12-26'), '26 Dec 2026');
  assert.equal(dayWords('2026-12-01T23:30:00-06:00'), '2 Dec 2026');
  assert.equal(dayWords(null), '');
  assert.equal(dayWords('soon'), '');
  assert.equal(isDay('2026-12-26'), true);
  for (const not of ['2026-02-30', '26/12/2026', '', null, '2026-12-26T00:00']) assert.equal(isDay(not), false);
});

test('an address is told from other words', () => {
  for (const good of ['a@b.co', ' new.hire@example.test ']) assert.equal(isEmail(good), true);
  for (const bad of ['nobody', 'a@b', 'a b@c.d', '@b.co', 'a@@b.co', '<img src=x onerror=alert(1)>', '', null, `${'a'.repeat(250)}@b.co`]) assert.equal(isEmail(bad), false);
});

test('what a person holds today', () => {
  assert.deepEqual(holds(one(), DAY), { role: 'none', kept: 'none', state: 'none' });
  assert.deepEqual(holds(one({ role: 'team' }), DAY), { role: 'team', kept: 'team', state: 'live' });
  assert.deepEqual(holds(one({ role: 'owner' }), DAY), { role: 'owner', kept: 'owner', state: 'live' });
  // A guest is a guest on the last day, and not the day after.
  assert.equal(holds(one({ role: 'guest', lastDay: '2026-12-12' }), DAY).state, 'live');
  assert.deepEqual(holds(one({ role: 'guest', lastDay: '2026-12-11' }), DAY), { role: 'none', kept: 'guest', state: 'ended' });
  assert.equal(holds(one({ role: 'guest', lastDay: null }), DAY).state, 'ended');
  // A role waits for an account, and for a confirmed email.
  assert.deepEqual(holds(one({ role: 'team', joined: null, confirmed: false }), DAY), { role: 'none', kept: 'team', state: 'waiting' });
  assert.deepEqual(holds(one({ role: 'owner', confirmed: false }), DAY), { role: 'none', kept: 'owner', state: 'unconfirmed' });
  // Blocked beats everything.
  assert.deepEqual(holds(one({ role: 'owner', blocked: true }), DAY), { role: 'none', kept: 'owner', state: 'blocked' });
  assert.equal(holds(one({ blocked: true }), DAY).state, 'blocked');
});

test('the words for a role say when it ends and why it does not count', () => {
  assert.deepEqual(roleWords(one(), DAY), { words: 'No role', more: '' });
  assert.deepEqual(roleWords(one({ role: 'team' }), DAY), { words: 'Team', more: '' });
  assert.deepEqual(roleWords(one({ role: 'guest', lastDay: '2026-12-26' }), DAY), { words: 'Guest', more: 'Until 26 Dec 2026' });
  assert.deepEqual(roleWords(one({ role: 'guest', lastDay: '2026-11-30' }), DAY), { words: 'Guest', more: 'Ended 30 Nov 2026' });
  assert.equal(roleWords(one({ role: 'team', joined: null }), DAY).more, 'Counts once they sign up');
  assert.equal(roleWords(one({ role: 'team', confirmed: false }), DAY).more, 'Counts once the email is confirmed');
  assert.equal(roleWords(one({ role: 'team', blocked: true }), DAY).more, 'Does not count while blocked');
});

test('the labels beside an address', () => {
  assert.deepEqual(tags(one(), 'owner@example.test'), []);
  assert.deepEqual(tags(one({ email: 'owner@example.test' }), 'Owner@Example.test').map((tag) => tag.id), ['you']);
  assert.deepEqual(tags(one({ machine: true, blocked: true }), '').map((tag) => tag.id), ['machine', 'blocked']);
  assert.deepEqual(tags(one({ joined: null }), '').map((tag) => tag.id), ['waiting']);
  assert.deepEqual(tags(one({ confirmed: false }), '').map((tag) => tag.id), ['unconfirmed']);
});

const PEOPLE = [
  one({ email: 'owner@example.test', role: 'owner' }),
  one({ email: 'dev@example.test', role: 'team' }),
  one({ email: 'new.hire@example.test', role: 'team', joined: null, confirmed: false }),
  one({ email: 'partner@vendor.example', role: 'guest', lastDay: '2026-12-26' }),
  one({ email: 'old.guest@vendor.example', role: 'guest', lastDay: '2026-11-30' }),
  one({ email: 'reader@fund.example' }),
  one({ email: 'gone@fund.example', blocked: true }),
];

test('the filters and their counts', () => {
  assert.deepEqual(FILTERS.map((filter) => filter.id), ['all', 'team', 'guests', 'none', 'waiting', 'blocked']);
  assert.deepEqual(counts(PEOPLE, DAY), { all: 7, team: 3, guests: 2, none: 1, waiting: 1, blocked: 1 });
  assert.deepEqual(shown(PEOPLE, { filter: 'guests' }, DAY).map((person) => person.email), ['partner@vendor.example', 'old.guest@vendor.example']);
  assert.deepEqual(shown(PEOPLE, { filter: 'all', search: ' FUND ' }, DAY).map((person) => person.email), ['reader@fund.example', 'gone@fund.example']);
  assert.deepEqual(shown(PEOPLE, { filter: 'team', search: 'vendor' }, DAY), []);
  assert.equal(shown(PEOPLE, { filter: 'no such filter' }, DAY).length, 7);
});

test('typed addresses are split, lowered and kept once, and words that are not addresses are named', () => {
  assert.deepEqual(addresses(' A@b.co, c@d.co;\n a@B.CO  nobody <img/src=x> '), { good: ['a@b.co', 'c@d.co'], bad: ['nobody', '<img/src=x>'] });
  assert.deepEqual(addresses(''), { good: [], bad: [] });
  assert.deepEqual(addresses(null), { good: [], bad: [] });
});

test('what is wrong with a role before it is asked for', () => {
  assert.equal(problem({ role: 'team' }, DAY), '');
  assert.equal(problem({ role: 'none' }, DAY), '');
  assert.equal(problem({ role: 'admin' }, DAY), 'Choose a role.');
  assert.equal(problem({ role: 'guest', lastDay: '' }, DAY), 'A guest needs a last day.');
  assert.equal(problem({ role: 'guest', lastDay: '2026-02-30' }, DAY), 'A guest needs a last day.');
  assert.equal(problem({ role: 'guest', lastDay: '2026-12-11' }, DAY), 'A guest’s last day must be today or later.');
  assert.equal(problem({ role: 'guest', lastDay: '2026-12-12' }, DAY), '');
});

test('nobody is offered a change to themself or to the Engine’s machine', () => {
  assert.match(locked(one({ email: 'owner@example.test' }), 'OWNER@example.test'), /your own role/);
  assert.match(locked(one({ machine: true }), 'owner@example.test'), /Engine/);
  assert.equal(locked(one(), 'owner@example.test'), '');
});

test('a change is one only when the role or a guest’s last day differs', () => {
  assert.equal(changes(one(), { role: 'none', lastDay: '' }), false);
  assert.equal(changes(one(), { role: 'team', lastDay: '' }), true);
  assert.equal(changes(one({ role: 'team' }), { role: 'team', lastDay: '2026-12-26' }), false);
  assert.equal(changes(one({ role: 'guest', lastDay: '2026-12-26' }), { role: 'guest', lastDay: '2026-12-26' }), false);
  assert.equal(changes(one({ role: 'guest', lastDay: '2026-12-26' }), { role: 'guest', lastDay: '2027-01-05' }), true);
  assert.equal(changes(one({ role: 'guest', lastDay: '2026-12-26' }), { role: 'none', lastDay: '2026-12-26' }), true);
});
