// The way back after signing in never leaves the site, whatever the address it is given.
//   node --test tests/*.test.mjs
//
// A path such as //elsewhere.invalid/page is on this site when it is read as a URL's path, but a browser told to go
// to it goes to another host. So sitePath refuses any path that begins with two slashes. The page that signed in may
// hand in such a path three ways: as the referrer, as ?next=, or as the page kept across a trip to Google. Each form
// is tried: two slashes, a backslash (which a URL turns into a slash), and the slashes encoded (which stay a path here).
// Every host below is made up.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
// The site's scripts are not Node modules by their folder, so the file is loaded as text.
const { AFTER, sitePath, wayBack } = await import(`data:text/javascript;base64,${Buffer.from(read('assets/sign-in-way-back.js')).toString('base64')}`);

const SITE = 'https://signalshopper.com';
const here = { origin: SITE, pathname: '/sign-in.html' };
/** Where a browser on the sign-in page goes when told to go to `path`. */
const lands = (path) => new URL(path, SITE + here.pathname);

const AWAY = [
  ['two slashes', SITE + '//elsewhere.invalid/page'],
  ['a backslash', SITE + '/\\elsewhere.invalid/page'],
  ['a backslash and a slash', SITE + '/\\/elsewhere.invalid/page'],
  ['two slashes, after the path is cleaned', SITE + '/./elsewhere.invalid/..//elsewhere.invalid/page'],
];

test('sitePath refuses a path that a browser would read as another host', () => {
  for (const [name, value] of AWAY) {
    assert.equal(sitePath(value, here), '', name);
  }
  assert.equal(sitePath('//elsewhere.invalid/page', here), '', 'a bare //host was refused before, and still is');
  assert.equal(sitePath('/\\elsewhere.invalid/page', here), '', 'and a bare /\\host');
});

test('the way back stays on the site, whichever of its three ways the address comes in by', () => {
  for (const [name, value] of AWAY) {
    for (const way of ['referrer', 'asked', 'remembered']) {
      const next = wayBack({ [way]: value }, here);
      assert.equal(lands(next).host, 'signalshopper.com', `${way}, ${name}: ${next}`);
      assert.equal(next, AFTER, `${way}, ${name}: My Signals, as for any address not on the site`);
    }
  }
});

test('encoded slashes stay a path on this site, and are followed as one', () => {
  for (const way of ['referrer', 'asked', 'remembered']) {
    const next = wayBack({ [way]: SITE + '/%2F%2Felsewhere.invalid/page' }, here);
    assert.equal(next, '/%2F%2Felsewhere.invalid/page');
    assert.equal(lands(next).host, 'signalshopper.com');
  }
  const backslash = wayBack({ referrer: SITE + '/%5Celsewhere.invalid/page' }, here);
  assert.equal(lands(backslash).host, 'signalshopper.com');
});

test('every ordinary way back is as before', () => {
  assert.equal(wayBack({ asked: '/signals/index.html?provider=demo#top' }, here), '/signals/index.html?provider=demo#top');
  assert.equal(wayBack({ referrer: SITE + '/quantitative-signals/api-documentation.html' }, here), '/quantitative-signals/api-documentation.html');
  assert.equal(wayBack({ remembered: '/admin/' }, here), '/admin/');
  assert.equal(wayBack({ referrer: SITE + '/' }, here), AFTER, 'not back to the front page');
  assert.equal(wayBack({ referrer: SITE + '/sign-in.html' }, here), AFTER, 'not back to the sign-in page itself');
  assert.equal(wayBack({ referrer: 'https://elsewhere.invalid/page' }, here), AFTER, 'not to another site');
  assert.equal(wayBack({}, here), AFTER);
  assert.equal(sitePath('/a//b', here), '/a//b', 'two slashes later in a path are still a path here');
});

test('?next=, read as sign-in.js reads it, leads only to a page of this site', () => {
  // The test reads ?next= the way sign-in.js does: from the address with URLSearchParams, then through sitePath, then
  // through wayBack. Each address below, written plain or encoded, must lead to My Signals on this site.
  const page = read('assets/sign-in.js');
  assert.ok(page.includes("const asked = sitePath(new URLSearchParams(location.search).get('next'));"), 'sign-in.js reads ?next= through sitePath');
  assert.ok(page.includes('const next = wayBack({ asked, '), 'and then through wayBack');
  const host = new URL(SITE).host;
  const ADDRESSES = [
    `/.//${host}//elsewhere.invalid/page`,
    `/..//${host}//elsewhere.invalid/page`,
    `/%2e//${host}//elsewhere.invalid/page`,
    `/.//${host}//elsewhere.invalid/page?a=1#top`,
    `/.//${host.toUpperCase()}//elsewhere.invalid/page`,
    `//${host}//elsewhere.invalid/page`,
  ];
  ADDRESSES.forEach((path, at) => {
    for (const written of [path, encodeURIComponent(path)]) {
      const signIn = new URL(`/sign-in.html?next=${written}`, SITE);
      const asked = sitePath(new URLSearchParams(signIn.search).get('next'), here);
      const next = wayBack({ asked }, here);
      const how = `address ${at + 1}, ${written === path ? 'plain' : 'encoded'}`;
      assert.equal(lands(next).host, 'signalshopper.com', `${how}: ${next}`);
      assert.equal(next, AFTER, `${how}: My Signals`);
    }
  });
  // An ordinary path on this site is followed as it is, even one that holds the site's host as a part.
  assert.equal(wayBack({ asked: sitePath(`/a/${host}/b`, here) }, here), `/a/${host}/b`);
});
