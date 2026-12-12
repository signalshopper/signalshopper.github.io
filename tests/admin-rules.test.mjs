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
  KINDS, SIGNALS, kindName, signalName, isDomain, licenceState, licenceWords, runsWords, covers, onLicence, seatWords, licencesOf, opens, licenceProblem, licenceChanges,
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
  assert.deepEqual(FILTERS.map((filter) => filter.id), ['all', 'team', 'guests', 'customers', 'evaluating', 'none', 'waiting', 'blocked']);
  assert.deepEqual(counts(PEOPLE, DAY), { all: 7, team: 3, guests: 2, customers: 0, evaluating: 0, none: 1, waiting: 1, blocked: 1 });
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

// ---- Licences ----

const lic = (over = {}) => ({ id: 'a', firm: 'Made-up fund A', kind: 'full', signal: null, domain: null, seats: 5, started: '2026-11-25', runsTo: '2027-11-25', endedAt: null, note: '', people: [], atDomain: [], ...over });

test('the four kinds and the four signals are the Store’s own', () => {
  assert.deepEqual(KINDS.map((kind) => kind.name), ['Evaluation', 'Single signal', 'Full suite', 'Firm-wide']);
  assert.deepEqual(SIGNALS.map((signal) => signal.name), ['Pricing Engine', 'Dealer Gamma', 'Probability Zones', 'Volatility Pack']);
  assert.equal(kindName('firm'), 'Firm-wide');
  assert.equal(kindName('gold'), 'No licence');
  assert.equal(signalName('dealer-gamma'), 'Dealer Gamma');
  assert.equal(licenceWords(lic()), 'Full suite');
  assert.equal(licenceWords(lic({ kind: 'single', signal: 'dealer-gamma' })), 'Single signal, Dealer Gamma');
  assert.equal(licenceWords(lic({ kind: 'firm', domain: 'bank-d.example' })), 'Firm-wide, everyone at bank-d.example');
});

test('a licence ends by itself the day after its day, and one ended early says so', () => {
  assert.deepEqual(licenceState(lic(), DAY), { state: 'live', left: 348, soon: false });
  assert.deepEqual(licenceState(lic({ runsTo: '2026-12-26' }), DAY), { state: 'live', left: 14, soon: true });
  assert.deepEqual(licenceState(lic({ runsTo: DAY }), DAY), { state: 'live', left: 0, soon: true });
  assert.equal(licenceState(lic({ runsTo: '2026-12-11' }), DAY).state, 'ended');
  assert.equal(licenceState(lic({ endedAt: '2026-12-11T10:00:00+00:00' }), DAY).state, 'early');
  assert.deepEqual(runsWords(lic(), DAY), { words: '25 Nov 2027', more: '', tone: '' });
  assert.deepEqual(runsWords(lic({ runsTo: '2026-12-26' }), DAY), { words: '26 Dec 2026', more: '14 days left', tone: 'soon' });
  assert.equal(runsWords(lic({ runsTo: '2026-12-13' }), DAY).more, '1 day left');
  assert.equal(runsWords(lic({ runsTo: DAY }), DAY).more, 'Last day');
  assert.deepEqual(runsWords(lic({ runsTo: '2026-11-30' }), DAY), { words: '30 Nov 2026', more: 'Ended', tone: 'ended' });
  assert.equal(runsWords(lic({ endedAt: '2026-12-11T10:00:00+00:00' }), DAY).more, 'Ended early, 11 Dec 2026');
});

test('who a licence covers: the people named, and for a firm-wide one everyone at its domain', () => {
  const named = lic({ people: ['quant@fund-a.example'] });
  const firm = lic({ kind: 'firm', domain: 'bank-d.example', seats: null, people: ['adviser@elsewhere.example'], atDomain: ['trader@bank-d.example', 'risk@bank-d.example'] });
  assert.equal(covers(named, one({ email: 'quant@fund-a.example' })), true);
  assert.equal(covers(named, one({ email: 'other@fund-a.example' })), false);
  assert.equal(covers(firm, one({ email: 'trader@bank-d.example' })), true);
  assert.equal(covers(firm, one({ email: 'trader@notbank-d.example' })), false);
  assert.equal(covers(firm, one({ email: 'trader@bank-d.example.evil.example' })), false);
  assert.equal(covers(firm, one({ email: 'adviser@elsewhere.example' })), true);
  assert.deepEqual(onLicence(firm), [{ email: 'adviser@elsewhere.example', named: true }, { email: 'risk@bank-d.example', named: false }, { email: 'trader@bank-d.example', named: false }]);
  assert.equal(seatWords(named), '1 of 5');
  assert.equal(seatWords(firm), '3');
  assert.deepEqual(licencesOf(one({ email: 'quant@fund-a.example' }), [lic({ id: 'old', runsTo: '2026-01-01', people: ['quant@fund-a.example'] }), named, firm], DAY).map((each) => each.id), ['a', 'old']);
});

test('what a person opens is the larger of their role and their licences', () => {
  const quant = one({ email: 'quant@fund-b.example' });
  const gamma = lic({ kind: 'single', signal: 'dealer-gamma', seats: 2, people: ['quant@fund-b.example'] });
  const engine = lic({ id: 'e', kind: 'single', signal: 'pricing-engine', seats: 1, people: ['quant@fund-b.example'] });
  assert.deepEqual(opens(quant, [], DAY), { all: false, signals: [], by: 'nothing', words: 'Opens nothing by role or licence' });
  assert.deepEqual(opens(quant, [gamma], DAY), { all: false, signals: ['dealer-gamma'], by: 'licence', words: 'Opens Dealer Gamma only, by licence' });
  assert.deepEqual(opens(quant, [gamma, engine], DAY).signals, ['dealer-gamma', 'pricing-engine']);
  assert.equal(opens(quant, [gamma, lic({ people: ['quant@fund-b.example'] })], DAY).words, 'Opens everything, by licence');
  assert.equal(opens(one({ email: 'quant@fund-b.example', role: 'team' }), [gamma], DAY).by, 'role');
  // A licence that has ended, an account that is blocked, not signed up or not confirmed: nothing.
  assert.equal(opens(quant, [{ ...gamma, runsTo: '2026-12-11' }], DAY).by, 'nothing');
  assert.equal(opens(quant, [{ ...gamma, endedAt: '2026-12-01T00:00:00+00:00' }], DAY).by, 'nothing');
  assert.equal(opens({ ...quant, blocked: true }, [gamma], DAY).words, 'Opens nothing while blocked');
  assert.equal(opens({ ...quant, joined: null }, [gamma], DAY).words, 'Opens nothing until they sign up');
  assert.equal(opens({ ...quant, confirmed: false }, [gamma], DAY).words, 'Opens nothing until the email is confirmed');
  // A guest whose time has ended falls back to their licence.
  assert.equal(opens({ ...quant, role: 'guest', lastDay: '2026-11-30' }, [gamma], DAY).words, 'Opens Dealer Gamma only, by licence');
});

test('the filters count customers and firms that are trying', () => {
  const licences = [
    lic({ people: ['reader@fund.example'] }),
    lic({ id: 'c', kind: 'evaluation', runsTo: '2026-12-26', people: ['partner@vendor.example', 'reader@fund.example'] }),
    lic({ id: 'old', runsTo: '2026-01-01', people: ['dev@example.test'] }),
  ];
  assert.deepEqual(counts(PEOPLE, DAY, licences), { all: 7, team: 3, guests: 2, customers: 1, evaluating: 1, none: 0, waiting: 1, blocked: 1 });
  assert.deepEqual(shown(PEOPLE, { filter: 'customers' }, DAY, licences).map((person) => person.email), ['reader@fund.example']);
  assert.deepEqual(shown(PEOPLE, { filter: 'evaluating' }, DAY, licences).map((person) => person.email), ['partner@vendor.example']);
});

test('what is wrong with a licence before it is asked for', () => {
  const good = { firm: 'Made-up fund A', kind: 'full', signal: null, domain: '', seats: 5, runsTo: '2027-11-25' };
  assert.equal(licenceProblem(good, {}, DAY), '');
  assert.equal(licenceProblem({ ...good, firm: '  ' }, {}, DAY), 'A licence needs the firm’s name.');
  assert.equal(licenceProblem({ ...good, firm: 'x'.repeat(121) }, {}, DAY), 'The firm’s name is 120 letters at most.');
  assert.equal(licenceProblem({ ...good, kind: 'gold' }, {}, DAY), 'Choose a kind of licence.');
  assert.equal(licenceProblem({ ...good, kind: 'single', signal: 'everything' }, {}, DAY), 'Choose the signal.');
  assert.equal(licenceProblem({ ...good, kind: 'single', signal: 'dealer-gamma' }, {}, DAY), '');
  for (const seats of [0, 501, null, 2.5, '5']) assert.equal(licenceProblem({ ...good, seats }, {}, DAY), 'Say how many people the licence allows, from 1 to 500.');
  assert.equal(licenceProblem({ ...good, seats: 2 }, { named: 3, isNew: false }, DAY), '3 people are on it. Take some off first, or allow more.');
  assert.equal(licenceProblem({ ...good, kind: 'firm', domain: 'bank-d.example', seats: null }, {}, DAY), '');
  for (const domain of ['', 'bank', 'trader@bank-d.example', 'bank d.example', '-bank.example', 'bank..example']) {
    assert.match(licenceProblem({ ...good, kind: 'firm', domain }, {}, DAY), /needs the firm’s own email domain/);
  }
  assert.match(licenceProblem({ ...good, kind: 'firm', domain: ' Gmail.com ' }, {}, DAY), /public mail service/);
  assert.equal(licenceProblem({ ...good, runsTo: '' }, {}, DAY), 'A licence needs the day it runs to.');
  assert.equal(licenceProblem({ ...good, runsTo: '2026-12-11' }, {}, DAY), 'A new licence runs to today or later.');
  // A licence that exists may be given a day that has passed, so long as it is not before it started.
  assert.equal(licenceProblem({ ...good, runsTo: '2026-12-11' }, { isNew: false, started: '2026-11-25' }, DAY), '');
  assert.equal(licenceProblem({ ...good, runsTo: '2026-11-24' }, { isNew: false, started: '2026-11-25' }, DAY), 'A licence cannot run to a day before it started.');
  assert.equal(isDomain('Bank-D.example'), true);
});

test('a licence is changed only when something on its form differs', () => {
  const kept = lic({ note: 'Signed in November' });
  const form = { firm: 'Made-up fund A', kind: 'full', signal: 'pricing-engine', domain: '', seats: 5, runsTo: '2027-11-25', note: 'Signed in November' };
  assert.equal(licenceChanges(kept, form), false);
  assert.equal(licenceChanges(kept, { ...form, firm: ' Made-up fund A ' }), false);
  assert.equal(licenceChanges(kept, { ...form, seats: 6 }), true);
  assert.equal(licenceChanges(kept, { ...form, runsTo: '2028-11-25' }), true);
  assert.equal(licenceChanges(kept, { ...form, note: '' }), true);
  assert.equal(licenceChanges(kept, { ...form, kind: 'single' }), true);
  assert.equal(licenceChanges(lic({ kind: 'firm', domain: 'bank-d.example', seats: null }), { ...form, kind: 'firm', domain: ' Bank-D.example ', seats: 5, note: '' }), false);
});
