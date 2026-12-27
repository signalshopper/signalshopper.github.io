// The panel "These signals need a role or a licence" is drawn only for a run that was refused to the person signed
// in, and the mark that lets it be drawn is on one entry of the list, with one value.
//   node --test tests/*.test.mjs
//
// The mark. The Providers page draws the panel only for a provider whose entry in signals/providers.json says
// `"readers": "licensed"` (needsLicence, signals/src/page-states.js). The page takes the value as it is written, so
// a second entry that carried it, or another value on the house provider's, would change what a reader is told
// and no other test here would notice. The first test holds the mark to the one entry and the one value.
//
// The second look. A run is asked as anyone may ask it (asAnyone, signals/src/desk.js): a sign-in that the service
// does not take, or one that could not be renewed that once, is asked again with no sign-in, and the answer is "no
// run". The asks that follow are answered only to the person signed in and renew the sign-in on the way. So an
// account that reads every run could be told that it needs a licence: after a sign-in that ran out by the service's
// clock and not yet by the browser's, and after one dropped connection. The page now asks the run once more, after
// those answers and before the panel, and draws the panel only when the run is again not given.
//
// What is tried is the site's own desk.js, source.js and page-states.js, against a service made up below, inside
// this program: nothing leaves it. The page's own flow needs a page (signals/src/app.js): it is written out in
// look() as the page makes it. Every address, token and person below is made up.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = new URL('../', import.meta.url);
const read = (path) => readFileSync(new URL(path, root), 'utf8');

// The site's package.json does not mark .js files as modules. The modules are copied as they are, at the start of
// each run, into a folder that does, and imported from there. The copy is taken away as soon as they are in.
const copy = mkdtempSync(join(tmpdir(), 'licence-panel-'));
const [{ createDesk }, { liveFor, onShown }, { needsLicence, licenceAsks }] = await (async () => {
  try {
    cpSync(new URL('signals/src/', root), copy, { recursive: true });
    writeFileSync(join(copy, 'package.json'), '{"type":"module"}');
    return [
      await import(pathToFileURL(join(copy, 'desk.js'))),
      await import(pathToFileURL(join(copy, 'source.js'))),
      await import(pathToFileURL(join(copy, 'page-states.js'))),
    ];
  } finally {
    rmSync(copy, { recursive: true, force: true });
  }
})();

const HOUSE = 'signalshopper';
const listed = JSON.parse(read('signals/providers.json')).providers;
const house = listed.find((provider) => provider.id === HOUSE);
/** Every answer that makes the panel due, for a provider that carries the mark. */
const DUE = { run: 'none', shown: true, confirmed: true, opens: { all: false, signals: [], by: 'nothing' }, again: true };

test('the mark is on the house provider alone, and its value is the one the page reads', () => {
  assert.equal(existsSync(copy), false, 'the copy of the modules is still in the temporary folder');
  const marked = listed.filter((provider) => 'readers' in provider);
  assert.deepEqual(marked.map((provider) => provider.id), [HOUSE], 'the entries of signals/providers.json that carry "readers"');
  assert.equal(house.readers, 'licensed');
  assert.equal(house.live, 'only', 'the house provider is held in the database alone: the panel is for such a provider');
  // The value is the page's: with it, and every answer so, the panel is due. Without it, or spelt another way, not.
  assert.equal(needsLicence(house, DUE), true);
  const { readers, ...unmarked } = house;
  assert.equal(needsLicence(unmarked, DUE), false);
  for (const other of ['Licensed', 'licenced', 'licence', 'listed', true]) assert.equal(needsLicence({ ...house, readers: other }, DUE), false, `"readers": ${JSON.stringify(other)}`);
  // No other entry of the list is one the panel could be drawn for, whatever the database answered.
  for (const provider of listed) if (provider.id !== HOUSE) assert.equal(needsLicence(provider, DUE), false, provider.id);
});

test('the panel is due only when the run asked once more is again not given: each other answer alone is not enough', () => {
  assert.equal(needsLicence(house, DUE), true);
  for (const again of [false, null, undefined, 'none', 1]) assert.equal(needsLicence(house, { ...DUE, again }), false, `again: ${String(again)}`);
  const { again, ...before } = DUE;
  assert.equal(needsLicence(house, before), false, 'what the page knew before it looked again');
});

// ---------- a service made up for this test ----------

const ORIGIN = 'https://service.invalid';
const KEY = 'made-up-public-key';
const PERSON = { id: 'a-made-up-person', email: 'a made-up address' };
const RUN = { provider: HOUSE, run: '2026-12-26', shown_at: '2026-12-26T12:00:00Z' };

/**
 * A service, a browser's storage and the desk between them.
 *   switched   the house provider is read by role or licence (after the database's switch), or by anyone signed in
 *   opens      what the service says the account opens: 'nothing' or 'role'
 *   good       the tokens the service takes. The browser starts with 'first' saved.
 *   expires    when the saved sign-in runs out by the browser's clock, in seconds from now
 *   drop       how many renewals get no answer before one does
 *   lose       the look number of the run (1, 2, ...) that gets no answer, or 0
 * `asked` lists every request as "path as whom": 'nobody', or the token.
 */
function made({ switched, opens = 'nothing', good = ['first'], expires = 3600, drop = 0, lose = 0 } = {}) {
  const NOW = Date.parse('2026-12-26T18:00:00Z');
  const kept = new Map([['signalshopper.desk', JSON.stringify({ url: ORIGIN, access_token: 'first', refresh_token: 'renew-first', expires_at: NOW / 1000 + expires, user: PERSON })]]);
  const storage = { getItem: (name) => kept.get(name) ?? null, setItem: (name, value) => kept.set(name, String(value)), removeItem: (name) => kept.delete(name) };
  const taken = new Set(good);
  const asked = [];
  let looks = 0;
  const answer = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
  async function fetch(address, { method = 'GET', headers = {} } = {}) {
    const { pathname, searchParams } = new URL(address);
    const token = String(headers.Authorization || '').replace(/^Bearer /, '');
    const who = token === KEY ? 'nobody' : token;
    asked.push(`${pathname} as ${who}`);
    if (pathname === '/auth/v1/token' && searchParams.get('grant_type') === 'refresh_token' && method === 'POST') {
      if (drop > 0) { drop -= 1; throw new TypeError('no connection'); }
      taken.add('second');
      return answer(200, { access_token: 'second', refresh_token: 'renew-second', expires_in: 3600, user: PERSON });
    }
    if (who !== 'nobody' && !taken.has(who)) return answer(401, { message: 'JWT expired' });
    if (pathname === '/rest/v1/ss_feed_providers') {
      looks += 1;
      if (looks === lose) throw new TypeError('no connection');
      // Signed out, the house provider's run is nobody's. Signed in, it is everybody's before the switch, and after
      // it only theirs who have a role or a licence.
      return answer(200, who !== 'nobody' && (!switched || opens !== 'nothing') ? [RUN] : []);
    }
    if (pathname === '/rest/v1/rpc/ss_feed_shown_for') return answer(200, 7);
    if (who === 'nobody') return answer(401, { message: 'no sign-in' });
    if (pathname === '/rest/v1/rpc/ss_access_opens') return answer(200, opens === 'role' ? { all: true, signals: [], by: 'role' } : { all: false, signals: [], by: 'nothing' });
    if (pathname === '/auth/v1/user') return answer(200, { ...PERSON, email_confirmed_at: '2026-12-01T00:00:00Z' });
    return answer(404, { message: 'no such thing here' });
  }
  const desk = createDesk({ url: ORIGIN, key: KEY, storage, fetch, now: () => NOW });
  return { desk, asked, runAsked: () => asked.filter((one) => one.startsWith('/rest/v1/ss_feed_providers as ')).map((one) => one.split(' as ')[1]) };
}

/**
 * What the Providers page does for the house provider, as signals/src/app.js makes it: a view looks at the run; the
 * page is told what the database said (onShown) and keeps 'shown' or 'none'; it then asks what is due (licenceAsks)
 * and draws the panel when needsLicence says so, from what is known and the run as it is kept at that moment.
 * Gives { panel, run, first, known }: `first` is the run as kept after the view's look, before anything else is asked.
 */
async function look(desk) {
  const provider = { ...house };
  let run = '';
  const stop = onShown((id, row) => { if (id === provider.id) run = typeof row?.run === 'string' && row.run ? 'shown' : 'none'; });
  try {
    const access = licenceAsks(desk);
    await liveFor(provider, desk).shown(provider.id).catch(() => null);
    const first = run;
    await access.ask(provider, run);
    const known = access.known(provider);
    return { panel: needsLicence(provider, { ...known, run }), run, first, known };
  } finally {
    stop();
  }
}

test('after the switch, an account that opens nothing is shown the panel, and the run was asked twice as that person', async () => {
  const { desk, runAsked } = made({ switched: true });
  const { panel, run, first, known } = await look(desk);
  assert.equal(first, 'none');
  assert.equal(run, 'none');
  assert.deepEqual(known, { opens: { all: false, signals: [], by: 'nothing' }, shown: true, confirmed: true, again: true });
  assert.equal(panel, true);
  assert.deepEqual(runAsked(), ['first', 'first']);
});

test('a sign-in that ran out by the service\'s clock and not by the browser\'s: an account that reads the run is not shown the panel', async () => {
  // Before the switch every signed-in account reads the run. The service no longer takes the saved sign-in.
  const { desk, runAsked } = made({ switched: false, good: [] });
  const { panel, run, first, known } = await look(desk);
  assert.equal(first, 'none', 'the first look was answered to nobody: this is the case the second look is for');
  assert.deepEqual(runAsked(), ['first', 'nobody', 'second'], 'the run: as the saved sign-in, refused; with no sign-in; and once more as the renewed one');
  assert.equal(known.again, false);
  assert.equal(panel, false);
  // The page keeps a new run only after it has read the run's symbols (pageRuns), so for a moment it still holds
  // the first look's "none". The panel is not due then either.
  assert.equal(needsLicence(house, { ...known, run: first }), false);
  assert.equal(run, 'shown', 'the page was told the run the second look was given, as after any look');
  // Every other answer said the panel was due: without the second look it would have been drawn.
  assert.equal(needsLicence(house, { ...known, again: true, run: first }), true);
});

test('one renewal that got no answer: an account that reads the run is not shown the panel', async () => {
  // The saved sign-in has run out by the browser's clock too, and the first renewal is dropped.
  const { desk, runAsked } = made({ switched: false, good: [], expires: -10, drop: 1 });
  const { panel, run, first, known } = await look(desk);
  assert.equal(first, 'none');
  assert.deepEqual(runAsked(), ['nobody', 'second']);
  assert.equal(known.again, false);
  assert.equal(panel, false);
  // The page keeps a new run only after it has read the run's symbols (pageRuns), so for a moment it still holds
  // the first look's "none". The panel is not due then either.
  assert.equal(needsLicence(house, { ...known, run: first }), false);
  assert.equal(run, 'shown');
  assert.equal(needsLicence(house, { ...known, again: true, run: first }), true);
});

test('after the switch the same two mishaps end in the panel for an account that opens nothing, and in none for one with a role', async () => {
  for (const mishap of [{ good: [] }, { good: [], expires: -10, drop: 1 }]) {
    const nothing = await look(made({ switched: true, ...mishap }).desk);
    assert.equal(nothing.panel, true);
    assert.equal(nothing.known.again, true);
    const withRole = made({ switched: true, opens: 'role', ...mishap });
    const role = await look(withRole.desk);
    assert.equal(role.panel, false);
    // An account that opens something is asked nothing more: the run is not looked at again for the panel's sake.
    assert.equal(role.known.again, undefined);
    assert.equal(withRole.runAsked().includes('second'), false);
  }
});

test('a run that is given asks nothing more, and a second look that gets no answer draws no panel', async () => {
  const usual = made({ switched: false });
  const read = await look(usual.desk);
  assert.equal(read.panel, false);
  assert.equal(read.run, 'shown');
  assert.deepEqual(usual.asked, ['/rest/v1/ss_feed_providers as first']);

  const lost = made({ switched: true, lose: 2 });
  const unsure = await look(lost.desk);
  assert.deepEqual(lost.runAsked(), ['first', 'first']);
  assert.equal(unsure.known.again, null, 'a look that failed says nothing');
  assert.equal(unsure.panel, false, 'and the page is as it was');
});
