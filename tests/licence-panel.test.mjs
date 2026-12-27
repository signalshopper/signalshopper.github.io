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
const [{ createDesk }, { liveFor, onShown, forgetAccess }, { needsLicence, licenceAsks }] = await (async () => {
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
 *   lose       the look numbers of the run (1, 2, ...) that get no answer. A look the service refuses is not counted.
 *   hold       the answers that wait until `release()`: 'look 2' is the second look at the run, 'opens 2' the second
 *              ask of what the account opens. A request the service refuses is not counted.
 * `asked` lists every request as "path as whom": 'nobody', or the token.
 * Later on: `gets(what)` gives the account 'role' or 'nothing'; `runsOut()` makes the service refuse every sign-in it
 * took, as when one runs out by the service's clock; `drops(n)` leaves the next n renewals with no answer.
 */
function made({ switched, opens = 'nothing', good = ['first'], expires = 3600, drop = 0, lose = [], hold = [] } = {}) {
  const NOW = Date.parse('2026-12-26T18:00:00Z');
  const kept = new Map([['signalshopper.desk', JSON.stringify({ url: ORIGIN, access_token: 'first', refresh_token: 'renew-first', expires_at: NOW / 1000 + expires, user: PERSON })]]);
  const storage = { getItem: (name) => kept.get(name) ?? null, setItem: (name, value) => kept.set(name, String(value)), removeItem: (name) => kept.delete(name) };
  const taken = new Set(good);
  const asked = [];
  let looks = 0;
  let opened = 0;
  const waiting = [];
  const held = (what) => (hold.includes(what) ? new Promise((go) => { waiting.push(go); }) : null);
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
      await held(`look ${looks}`);
      if (lose.includes(looks)) throw new TypeError('no connection');
      // Signed out, the house provider's run is nobody's. Signed in, it is everybody's before the switch, and after
      // it only theirs who have a role or a licence.
      return answer(200, who !== 'nobody' && (!switched || opens !== 'nothing') ? [RUN] : []);
    }
    if (pathname === '/rest/v1/rpc/ss_feed_shown_for') return answer(200, 7);
    if (who === 'nobody') return answer(401, { message: 'no sign-in' });
    if (pathname === '/rest/v1/rpc/ss_access_opens') {
      opened += 1;
      await held(`opens ${opened}`);
    }
    if (pathname === '/rest/v1/rpc/ss_access_opens') return answer(200, opens === 'role' ? { all: true, signals: [], by: 'role' } : { all: false, signals: [], by: 'nothing' });
    if (pathname === '/auth/v1/user') return answer(200, { ...PERSON, email_confirmed_at: '2026-12-01T00:00:00Z' });
    return answer(404, { message: 'no such thing here' });
  }
  const desk = createDesk({ url: ORIGIN, key: KEY, storage, fetch, now: () => NOW });
  return {
    desk,
    asked,
    runAsked: () => asked.filter((one) => one.startsWith('/rest/v1/ss_feed_providers as ')).map((one) => one.split(' as ')[1]),
    gets: (what) => { opens = what; },
    runsOut: () => taken.clear(),
    drops: (n) => { drop = n; },
    release: () => { for (const go of waiting.splice(0)) go(); },
    waiting: () => waiting.length,
  };
}

/**
 * What the Providers page does for the house provider, as its script makes it (app.js): a view looks at the run; the
 * page is told what the database said (onShown) and keeps 'shown' or 'none'; it then asks what is due (licenceAsks)
 * and draws the panel when needsLicence says so, from what is known and the run as it is kept at that moment.
 * With `more`, a view then looks again that many times, as it does by itself after its wait, and each time it is
 * given no run the page asks what is due once more. `before(i)` is called before the view's further look number i.
 * Gives { panel, run, first, known, taken }: `first` is the run as kept after the view's first look, before anything
 * else is asked, and `taken` is what the page took from `given` after each ask.
 */
async function look(desk, { more = 0, before = null } = {}) {
  const provider = { ...house };
  let run = '';
  let told = 0;
  const stop = onShown((id, row) => {
    if (id !== provider.id) return;
    told += 1;
    run = typeof row?.run === 'string' && row.run ? 'shown' : 'none';
  });
  try {
    const access = licenceAsks(desk);
    const live = liveFor(provider, desk);
    await live.shown(provider.id).catch(() => null);
    const first = run;
    await access.ask(provider, run);
    const taken = [access.given(provider)];
    for (let i = 0; i < more; i += 1) {
      await before?.(i + 1);
      const heard = told;
      live.forget(); // a view's next look is a new ask: its wait is longer than an answer is kept
      await live.shown(provider.id).catch(() => null);
      if (told > heard && run === 'none') {
        await access.ask(provider, run);
        taken.push(access.given(provider));
      }
    }
    const known = access.known(provider);
    return { panel: needsLicence(provider, { ...known, run }), run, first, known, taken };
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

  const lost = made({ switched: true, lose: [2] });
  const unsure = await look(lost.desk);
  assert.deepEqual(lost.runAsked(), ['first', 'first']);
  assert.equal(unsure.known.again, null, 'a look that failed says nothing');
  assert.equal(unsure.panel, false, 'and the page is as it was');
});

// ---------- a look once more that got no answer, and one that was given a run ----------

const count = (asked, path) => asked.filter((one) => one.startsWith(`${path} as `)).length;

test('a look once more that got no answer is made again when a view next looks, and the panel is then due', async () => {
  // Without a view's next look nothing is asked again, and there is no panel (the last test above).
  const once = made({ switched: true, lose: [2] });
  const after = await look(once.desk, { more: 1 });
  // The view's first look; the look once more, lost; the view's next look; the look once more, made again.
  assert.deepEqual(once.runAsked(), ['first', 'first', 'first', 'first']);
  assert.equal(after.known.again, true);
  assert.equal(after.panel, true);
  // What the account opens was asked anew before that look, and the two other asks were made once.
  assert.equal(count(once.asked, '/rest/v1/rpc/ss_access_opens'), 2);
  for (const path of ['/rest/v1/rpc/ss_feed_shown_for', '/auth/v1/user']) assert.equal(count(once.asked, path), 1, path);
  const order = once.asked.filter((one) => /ss_access_opens|ss_feed_providers/.test(one)).map((one) => (one.includes('ss_access_opens') ? 'opens' : 'run'));
  assert.deepEqual(order, ['run', 'opens', 'run', 'run', 'opens', 'run'], 'the look made again comes after the ask anew');

  // Once it is answered, the views' later looks make no further look for the panel's sake.
  const later = made({ switched: true, lose: [2] });
  assert.equal((await look(later.desk, { more: 4 })).panel, true);
  assert.equal(later.runAsked().length, 2 + 4 + 1);

  // Lost a second time, it is made again at the look after that.
  const twice = made({ switched: true, lose: [2, 4] });
  const still = await look(twice.desk, { more: 1 });
  assert.equal(still.known.again, null);
  assert.equal(still.panel, false);
  const thrice = made({ switched: true, lose: [2, 4] });
  const then = await look(thrice.desk, { more: 2 });
  assert.equal(thrice.runAsked().length, 6);
  assert.equal(then.known.again, true);
  assert.equal(then.panel, true);
});

test('while a look once more is on its way a further ask waits for it, and a lost look is forgotten with the reader', async () => {
  const provider = { ...house };
  // Here no view looks first, so the look once more is the first look the service counts.
  const { desk, runAsked } = made({ switched: true, lose: [1] });
  const access = licenceAsks(desk);
  await access.ask(provider, 'none');
  assert.equal(access.known(provider).again, null);
  assert.deepEqual(await Promise.all([access.ask(provider, 'none'), access.ask(provider, 'none'), access.ask(provider, 'none')]), [true, true, true]);
  assert.equal(runAsked().length, 2, 'three asks at once made the lost look again once');
  assert.equal(access.known(provider).again, true);
  await access.ask(provider, 'none');
  assert.equal(runAsked().length, 2, 'and an answered look is not made again');

  // Someone signs in or out: what was lost for the reader before is not made again for the next one.
  const other = made({ switched: true, lose: [1] });
  const asks = licenceAsks(other.desk);
  await asks.ask(provider, 'none');
  assert.equal(asks.known(provider).again, null);
  asks.forget();
  forgetAccess(other.desk);
  await asks.ask(provider, 'none');
  assert.equal(asks.known(provider).again, true);
  await asks.ask(provider, 'none');
  assert.equal(other.runAsked().length, 2, 'one lost look and one for the next reader, and no third');
});

// ---------- a look made again long after the page's first asks ----------

test('a look made again is not answered to nobody: a sign-in that ran out by the service\'s clock is renewed before it', async () => {
  // An account that opens nothing; the look once more got no answer. Later the sign-in runs out by the service's
  // clock and not by the browser's, and a view's look is answered to nobody.
  const world = made({ switched: true, lose: [2] });
  const { panel, known } = await look(world.desk, { more: 1, before: () => world.runsOut() });
  // The view's first look; the look once more, lost; the view's next look, refused and then answered to nobody; the
  // look made again, as the person.
  assert.deepEqual(world.runAsked(), ['first', 'first', 'first', 'nobody', 'second']);
  assert.equal(world.runAsked().at(-1), 'second', 'the look made again was asked as the person signed in');
  assert.equal(known.again, true);
  assert.equal(panel, true, 'the account opens nothing, and that was said of the person');
});

test('an account that was given a role after the page\'s first asks is not shown the panel by a look made again', async () => {
  // The order the reader of this draft found. The account opens nothing; the look once more gets no answer; no panel.
  // The account is given a role. Later the sign-in runs out by the service's clock, and a view's look is answered to
  // nobody: no run.
  const world = made({ switched: true, lose: [2] });
  const later = () => { world.gets('role'); world.runsOut(); };
  const { panel, run, known } = await look(world.desk, { more: 1, before: later });
  assert.equal(run, 'none');
  assert.equal(known.opens.by, 'role', 'what the account opens was asked anew');
  assert.equal(known.again, null);
  assert.equal(panel, false);
  // No look was made again: the last look is the view's own, answered to nobody.
  assert.deepEqual(world.runAsked(), ['first', 'first', 'first', 'nobody']);

  // The ask anew renewed the sign-in, so the view's look after that is given the run, and nothing more is asked.
  const next = made({ switched: true, lose: [2] });
  const then = await look(next.desk, { more: 2, before: (i) => { if (i === 1) { next.gets('role'); next.runsOut(); } } });
  assert.deepEqual(next.runAsked(), ['first', 'first', 'first', 'nobody', 'second']);
  assert.equal(then.run, 'shown');
  assert.equal(then.panel, false);
  assert.equal(count(next.asked, '/rest/v1/rpc/ss_access_opens'), 3, 'the first ask, and the ask anew refused once and then answered');

  // Once the role is known nothing is asked anew, also when a later look of a view is again answered to nobody.
  const twice = made({ switched: true, lose: [2] });
  const still = await look(twice.desk, { more: 2, before: (i) => { if (i === 1) twice.gets('role'); twice.runsOut(); } });
  assert.deepEqual(twice.runAsked(), ['first', 'first', 'first', 'nobody', 'second', 'nobody']);
  assert.equal(still.panel, false);
  assert.equal(count(twice.asked, '/rest/v1/rpc/ss_access_opens'), 3);

  // A role alone, with the sign-in still good: the view's own look is given the run, and nothing is asked anew.
  const good = made({ switched: true, lose: [2] });
  const fine = await look(good.desk, { more: 1, before: () => good.gets('role') });
  assert.equal(fine.run, 'shown');
  assert.equal(fine.panel, false);
  assert.equal(count(good.asked, '/rest/v1/rpc/ss_access_opens'), 1);
});

test('when the ask anew gets no answer no look is made again, and the look stays lost for the next time', async () => {
  // The sign-in ran out by the service's clock and its renewal gets no answer, once.
  const world = made({ switched: true, lose: [2] });
  const later = (i) => { if (i === 1) { world.gets('role'); world.runsOut(); world.drops(1); } };
  const one = await look(world.desk, { more: 1, before: later });
  assert.deepEqual(world.runAsked(), ['first', 'first', 'first', 'nobody'], 'no look made again');
  assert.equal(one.known.opens.by, 'nothing', 'what the page knew is kept');
  assert.equal(one.known.again, null);
  assert.equal(one.panel, false);

  // At the view's look after that the renewal works: the account has a role, and there is no panel.
  const role = made({ switched: true, lose: [2] });
  const two = await look(role.desk, { more: 2, before: (i) => { if (i === 1) { role.gets('role'); role.runsOut(); role.drops(1); } } });
  assert.equal(two.known.opens.by, 'role');
  assert.equal(two.panel, false);

  // And for an account that still opens nothing, the look is then made again as the person: the panel.
  const none = made({ switched: true, lose: [2] });
  const three = await look(none.desk, { more: 2, before: (i) => { if (i === 1) { none.runsOut(); none.drops(1); } } });
  assert.equal(none.runAsked().at(-1), 'second');
  assert.equal(none.runAsked().filter((who) => who === 'second').length, 1);
  assert.equal(three.known.again, true);
  assert.equal(three.panel, true);
});

// ---------- an answer that comes after another reader came ----------

async function until(happened) {
  for (let i = 0; i < 500 && !happened(); i += 1) await new Promise((go) => { setImmediate(go); });
  assert.ok(happened(), 'the request was made and waits');
}

test('an answer that comes after someone signed in or out is kept for nobody', async () => {
  const provider = { ...house };
  // What the next reader's page holds before it has asked anything: nothing.
  const nothing = { opens: null };

  // A look once more that says "no run", late.
  const none = made({ switched: true, hold: ['look 1'] });
  let access = licenceAsks(none.desk);
  let asking = access.ask(provider, 'none');
  await until(() => none.waiting() === 1);
  access.forget();
  forgetAccess(none.desk);
  none.release();
  assert.equal(await asking, false, 'nothing new is known that this page may draw from');
  assert.deepEqual(access.known(provider), nothing);
  assert.equal(needsLicence(provider, { ...access.known(provider), run: 'none' }), false);

  // A look once more that is given a run, late: the next reader's views are not told to look.
  const run = made({ switched: false, hold: ['look 1'] });
  access = licenceAsks(run.desk);
  asking = access.ask(provider, 'none');
  await until(() => run.waiting() === 1);
  access.forget();
  forgetAccess(run.desk);
  run.release();
  assert.equal(await asking, false);
  assert.deepEqual(access.known(provider), nothing);
  assert.equal(access.given(provider), false);

  // A look once more that is lost, late: it is not made again for the next reader.
  const gone = made({ switched: true, hold: ['look 1'], lose: [1] });
  access = licenceAsks(gone.desk);
  asking = access.ask(provider, 'none');
  await until(() => gone.waiting() === 1);
  access.forget();
  forgetAccess(gone.desk);
  gone.release();
  assert.equal(await asking, false);
  assert.deepEqual(access.known(provider), nothing);
  await access.ask(provider, 'none'); // the next reader's own asks, and their own look once more
  assert.equal(access.known(provider).again, true);
  await access.ask(provider, 'none');
  await access.ask(provider, 'none');
  assert.equal(gone.runAsked().length, 2, 'the look of the reader before, and one of the next reader: none made again');

  // The ask anew, late: what the reader before opens is not held for the next reader.
  const role = made({ switched: true, lose: [1], hold: ['opens 2'] });
  access = licenceAsks(role.desk);
  await access.ask(provider, 'none'); // the look once more is lost
  role.gets('role');
  asking = access.ask(provider, 'none'); // the ask anew is on its way
  await until(() => role.waiting() === 1);
  access.forget();
  forgetAccess(role.desk);
  role.release();
  assert.equal(await asking, false);
  assert.deepEqual(access.known(provider), nothing);
  assert.equal(role.runAsked().length, 1, 'and no look was made for the reader before');
});

test('a look once more that is lost does no harm to an account that reads the run: the view\'s next look is given it', async () => {
  // The sign-in ran out by the service's clock, and the look once more got no answer.
  const { desk, runAsked } = made({ switched: false, good: [], lose: [2] });
  const { panel, run, first, known, taken } = await look(desk, { more: 1 });
  assert.equal(first, 'none');
  assert.deepEqual(runAsked(), ['first', 'nobody', 'second', 'second']);
  assert.equal(known.again, null);
  assert.equal(panel, false);
  assert.equal(run, 'shown');
  assert.deepEqual(taken, [false]);
});

test('a look once more that was given a run is told to the page once, so that its views look at once', async () => {
  const provider = { ...house };
  const { desk } = made({ switched: false, good: [] });
  const access = licenceAsks(desk);
  await liveFor(provider, desk).shown(provider.id); // a view's first look, answered to nobody
  assert.equal(access.given(provider), false, 'before anything was asked');
  await access.ask(provider, 'none');
  assert.equal(access.known(provider).again, false);
  assert.equal(access.given(provider), true);
  assert.equal(access.given(provider), false, 'it is taken once');
  await access.ask(provider, 'none');
  assert.equal(access.given(provider), false, 'and a later ask does not give it again');
  assert.equal(access.given(null), false);

  // Not after a look that was again given no run, nor after one that got no answer, nor when no look was made.
  assert.deepEqual((await look(made({ switched: true }).desk)).taken, [false]);
  assert.deepEqual((await look(made({ switched: true, lose: [2] }).desk)).taken, [false]);
  assert.deepEqual((await look(made({ switched: true, opens: 'role', good: [] }).desk)).taken, [false]);
  // And it is forgotten with the reader.
  const gone = made({ switched: false, good: [] });
  const asks = licenceAsks(gone.desk);
  await liveFor(provider, gone.desk).shown(provider.id);
  await asks.ask(provider, 'none');
  asks.forget();
  assert.equal(asks.given(provider), false);
});

test('the Providers page\'s script asks again at a view\'s look that was given no run, and has its views look when a run was given', () => {
  // The page's script needs a page, and is not run here: these are its two lines, held as they are written.
  const app = read('signals/src/app.js');
  assert.ok(app.includes("if (none && current?.id === id && runs.get(id) === 'none' && licence !== current && !reader.locked(current)) askLicence(current);"));
  assert.ok(app.includes('const given = access.given(provider);'));
  assert.ok(app.includes("if (given) for (const view of allViews()) if (!view.hidden && view.getAttribute('provider') === provider.id) view.renew?.();"));
  // The panel comes first: a page that is to draw it does not tell its views to look.
  const panel = app.indexOf('    if (licenceNeeded(current)) return showLicence(current);\n');
  assert.ok(panel > 0 && panel < app.indexOf('if (given) for (const view of allViews())'));
});
