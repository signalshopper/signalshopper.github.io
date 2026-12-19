// The sign-in page (/sign-in.html).
//
// It signs a person in to the one account the site has, the one the Live Signals pages use
// (signals/src/desk.js): by email and password, and by Google where the service has it switched on.
// Then it sends them back to the page they came from.
//
// Where "back" is, is worked out in sign-in-way-back.js: the page named in the address, the page the
// browser came from, or My Signals. Only a path on this site is ever followed.
//
// As the page opens it asks, once, whether somebody is already signed in. A session that needs renewing
// asks the service, which can be slow. The form does not wait past LIMIT for that answer, and two things
// are then true:
//   - an answer that comes late and says who is signed in is still taken: the page shows "Signed in",
//     or goes straight back, as it would have done had the answer come in time;
//   - an answer that comes after the person has signed in or out on this page is not taken, and can no
//     longer write to what the browser keeps. The newer sign-in stands.

import { createDesk, readReturn, cleanReturn } from '/signals/src/desk.js';
import { DESK } from '/signals/src/desk-config.js';
import { sitePath, wayBack } from '/assets/sign-in-way-back.js';

const NEXT_KEY = 'signalshopper.sign-in.next'; // where to go back to, kept across the trip to Google
const SLOW = 2500; // milliseconds to wait for the service to say which ways it offers
// Milliseconds to wait to learn whether somebody is already signed in, before the form is shown anyway.
// A service that never answers must not keep the form from a person who came to sign in.
// Why six seconds. A renewal is one small request, and this page already calls the service slow at 2.5
// seconds (SLOW), so six leaves a slow connection room. It stays under ten: the account page has the same
// limit and then sends the person here, where the renewal is asked a second time, and the service's own
// default takes a renewal asked twice only within ten seconds. A wrong guess costs little: an answer
// that comes after the limit is still taken.
const LIMIT = 6000;
const STORE_KEY = 'signalshopper.desk'; // where signals/src/desk.js keeps the session
const LATE = Symbol('no answer yet');

const $ = (id) => document.getElementById(id);

// What the browser keeps, or this page's memory where the browser refuses to keep anything, as desk.js
// does for itself. Two desks share it.
const memory = new Map();
const kept = {
  getItem(key) { try { return localStorage.getItem(key); } catch { return memory.get(key) ?? null; } },
  setItem(key, value) { try { localStorage.setItem(key, value); } catch { memory.set(key, value); } },
  removeItem(key) { try { localStorage.removeItem(key); } catch { memory.delete(key); } },
};
let settled = false; // this page has stored a sign-in or a sign-out of its own
let touched = false; // the person has pressed "Sign in" or the Google button

// The desk that signs a person in and out. The moment it stores or removes a session, that is the newest
// word on who is signed in.
const desk = createDesk({
  ...DESK,
  storage: {
    getItem: kept.getItem,
    setItem(key, value) { if (key === STORE_KEY) settled = true; kept.setItem(key, value); },
    removeItem(key) { if (key === STORE_KEY) settled = true; kept.removeItem(key); },
  },
});
// The desk that asks, as the page opens, who is signed in. If that means renewing an old session, the
// answer may come late. Once the page has stored a newer sign-in or sign-out, this desk writes nothing:
// an old renewal can neither put the old session back nor take the new one away.
const opening = createDesk({
  ...DESK,
  storage: {
    getItem: kept.getItem,
    setItem(key, value) { if (!settled) kept.setItem(key, value); },
    removeItem(key) { if (!settled) kept.removeItem(key); },
  },
});

// A window that refuses storage still signs in by password. Only the way back from Google is lost.
const remember = (path) => { try { sessionStorage.setItem(NEXT_KEY, path); } catch { /* My Signals, then */ } };
function remembered() {
  try {
    const path = sessionStorage.getItem(NEXT_KEY);
    sessionStorage.removeItem(NEXT_KEY);
    return path;
  } catch {
    return '';
  }
}

const cameBackTo = location.href; // read before anything rewrites the address
const back = readReturn(cameBackTo); // what Google sent, if this is the way back from it
const asked = sitePath(new URLSearchParams(location.search).get('next'));
const next = wayBack({ asked, remembered: back ? remembered() : '', referrer: document.referrer });

const go = () => location.replace(next);

function show(part, words = '') {
  $('wait').hidden = part !== 'wait';
  $('out').hidden = part !== 'out';
  $('in').hidden = part !== 'in';
  $('gives').hidden = part === 'wait'; // what signing in gives is said once, under either part
  if (part === 'wait') $('wait').textContent = words;
  $('title').textContent = part === 'in' ? 'Signed in' : 'Sign in';
}

function tell(words, tone = 'bad') {
  if ($('said').textContent === words && $('said').className === 'said ' + tone) return;
  $('said').setAttribute('role', tone === 'good' ? 'status' : 'alert');
  $('said').textContent = words;
  $('said').className = `said ${tone}`;
}

// Two kinds of the service's own words reach the reader as they are: those that name Cloudflare Access, which
// stands in front of the private app, and "Too many tries". Only when they are plain words: one short line,
// with no address, email, token, markup or code in it. Anything else is said in this page's own words.
const plain = (words) => words.length <= 200 && !/[\r\n<>@]|:\/\/|\bwww\.|\d{1,3}(\.\d{1,3}){3}|\S{25,}/.test(words);
const passed = (detail, otherwise) => (plain(detail) ? detail : otherwise);

function busy(on) {
  $('go').disabled = on;
  $('google').disabled = on;
  $('go').textContent = on ? 'Signing in…' : 'Sign in';
}

async function showOut(words = '', tone = 'bad') {
  // Which ways the service offers. If it is slow to say, the password form does not wait for it.
  const asking = desk.ways();
  const ways = await Promise.race([asking, new Promise((done) => setTimeout(() => done(null), SLOW))]);
  const offer = (found) => {
    $('google-way').hidden = !found.google;
    $('enter').hidden = !found.password && found.google;
    $('or').hidden = !found.google || $('enter').hidden; // "or use a password" is said only between the two ways
  };
  offer(ways || { password: true, google: false });
  if (!ways) asking.then(offer);
  busy(false);
  show('out');
  tell(words, tone);
  if (!$('enter').hidden) $('email').focus();
}

function showIn(who) {
  $('who').textContent = who.email;
  show('in');
}

$('enter').addEventListener('submit', async (event) => {
  event.preventDefault();
  const email = $('email').value.trim();
  const password = $('password').value;
  if (!email || !password) {
    tell('Enter your email and your password.');
    (email ? $('password') : $('email')).focus();
    return;
  }
  touched = true;
  busy(true);
  tell('');
  try {
    await desk.signIn(email, password);
    go();
  } catch (error) {
    const detail=String(error.message || error);
    tell(detail.includes('Cloudflare Access') ? passed(detail, 'Sign-in stopped by Cloudflare Access. Reload the page and try again.')
      : /Too many tries/.test(detail) ? passed(detail, 'Too many tries. Wait a minute and try again.')
      : /password/.test(detail) ? 'Sign-in failed. Check your email and password.'
      : 'Sign-in not confirmed. Check your connection and try again.');
    busy(false);
    $('password').focus();
    $('password').select();
  }
});

$('google').addEventListener('click', async () => {
  touched = true;
  busy(true);
  tell('');
  try {
    remember(next);
    // Google sends the person back to this page, with nothing after its name.
    location.assign(await desk.googleAddress(location.origin + location.pathname));
  } catch {
    tell('Google sign-in did not start. Try again, or use a password if available.');
    busy(false);
  }
});

$('leave').addEventListener('click', async () => {
  $('leave').disabled = true;
  try {
    await desk.signOut();
  } catch {
    // The browser has forgotten the session either way.
  }
  $('leave').disabled = false;
  showOut('You are signed out.', 'good');
});

// Back from Google by the browser's Back button: the buttons were left switched off.
addEventListener('pageshow', (event) => { if (event.persisted) busy(false); });

async function start() {
  if (!desk.configured) return show('wait', 'Sign-in is unavailable on this site. Contact support.');
  // No answer within the limit: the form is shown, and the answer is taken when it comes (see later()).
  const check = opening.who().catch(() => null);
  let who = await Promise.race([check, new Promise((done) => setTimeout(() => done(LATE), LIMIT))]);
  const late = who === LATE;
  if (late) who = null;
  let arrived = false;
  let trouble = '';
  if (back) {
    if (!who) {
      show('wait', 'Signing you in.');
      try {
        who = await desk.finishGoogle(cameBackTo);
        arrived = Boolean(who);
      } catch (error) {
        const detail=String(error.message || error);
        trouble=detail.includes('Cloudflare Access') ? passed(detail, 'Google sign-in stopped by Cloudflare Access. Reload the page and try again.') :
          /cancelled/.test(detail) ? 'Google sign-in cancelled. You can try again.' :
          /ran out/.test(detail) ? 'Google sign-in expired. Start again on this page.' :
          'Google sign-in not confirmed. Check your connection and try again.';
      }
    }
    const clean = cleanReturn(location.href);
    if (clean !== location.href) history.replaceState(history.state, '', clean);
  }
  // Just signed in, or sent here by a "Sign in" link while already signed in: straight back.
  if (who && (arrived || asked)) return go();
  if (who) return showIn(who);
  await showOut(trouble);
  // Only now, with the form drawn, so the form is never drawn over what a late answer shows.
  if (late) check.then(later);
  return undefined;
}

// The answer to the opening check, come after the limit. If it names a signed-in person, and the person
// at the page has not begun to sign in and nothing newer has been stored here, the page does what it does
// for a signed-in person. Anything else changes nothing: the form stays as it is.
function later(who) {
  if (!who || settled || touched) return;
  if (asked) go();
  else showIn(who);
}

start();
