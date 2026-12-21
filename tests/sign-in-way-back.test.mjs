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

test('?next= passed twice, as sign-in.js passes it: a path naming this site\'s own host before two more slashes stays on the site', () => {
  // sign-in.js reads ?next= with URLSearchParams, passes it through sitePath, then hands it to wayBack, which passes it
  // through sitePath again. A path such as /.//signalshopper.com//elsewhere.invalid is cleaned, by the first pass, to
  // //signalshopper.com//elsewhere.invalid, which names this site. The second pass reads that as this site with the
  // path //elsewhere.invalid, and a browser told to go there goes to another host. Each pass must refuse it.
  const page = read('assets/sign-in.js');
  assert.ok(page.includes("const asked = sitePath(new URLSearchParams(location.search).get('next'));"), 'sign-in.js passes ?next= through sitePath');
  assert.ok(page.includes('const next = wayBack({ asked, '), 'and then through wayBack');
  const host = new URL(SITE).host;
  const FORMS = [
    ['one dot', `/.//${host}//elsewhere.invalid/page`],
    ['two dots', `/..//${host}//elsewhere.invalid/page`],
    ['an encoded dot', `/%2e//${host}//elsewhere.invalid/page`],
    ['with a query and a hash', `/.//${host}//elsewhere.invalid/page?a=1#top`],
    ['the host in capitals', `/.//${host.toUpperCase()}//elsewhere.invalid/page`],
    ['already cleaned', `//${host}//elsewhere.invalid/page`],
  ];
  for (const [name, path] of FORMS) {
    for (const written of [path, encodeURIComponent(path)]) {
      const signIn = new URL(`/sign-in.html?next=${written}`, SITE);
      const asked = sitePath(new URLSearchParams(signIn.search).get('next'), here);
      const next = wayBack({ asked }, here);
      assert.equal(lands(next).host, 'signalshopper.com', `${name}, ${written === path ? 'as written' : 'encoded'}: ${next}`);
      assert.equal(next, AFTER, `${name}: My Signals, as for any address not on the site`);
    }
  }
  // A path that names this site's host further on, not after two slashes, is a path here and is followed.
  assert.equal(wayBack({ asked: sitePath(`/a/${host}/b`, here) }, here), `/a/${host}/b`);
});
