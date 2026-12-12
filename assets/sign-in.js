// The sign-in page (/sign-in.html).
//
// It signs a person in to the one account the site has, the one the Live Signals pages use
// (signals/src/desk.js): by email and password, and by Google where the service has it switched on.
// Then it sends them back to the page they came from.
//
// Where "back" is, is worked out in sign-in-way-back.js: the page named in the address, the page the
// browser came from, or Live Signals. Only a path on this site is ever followed.

import { createDesk, readReturn, cleanReturn } from '/signals/src/desk.js';
import { DESK } from '/signals/src/desk-config.js';
import { sitePath, wayBack } from '/assets/sign-in-way-back.js';

const NEXT_KEY = 'signalshopper.sign-in.next'; // where to go back to, kept across the trip to Google
const SLOW = 2500; // milliseconds to wait for the service to say which ways it offers
// Milliseconds to wait to learn whether somebody is already signed in. A session that needs renewing asks
// the service, and a service that never answers must not keep the form from a person who came to sign in.
const LIMIT = 6000;

const $ = (id) => document.getElementById(id);
const desk = createDesk(DESK);

// A window that refuses storage still signs in by password. Only the way back from Google is lost.
const remember = (path) => { try { sessionStorage.setItem(NEXT_KEY, path); } catch { /* Live Signals, then */ } };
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
  $('said').textContent = words;
  $('said').className = `said ${tone}`;
}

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
  busy(true);
  tell('');
  try {
    await desk.signIn(email, password);
    go();
  } catch (error) {
    tell(String(error.message || error));
    busy(false);
    $('password').focus();
    $('password').select();
  }
});

$('google').addEventListener('click', async () => {
  busy(true);
  tell('');
  try {
    remember(next);
    // Google sends the person back to this page, with nothing after its name.
    location.assign(await desk.googleAddress(location.origin + location.pathname));
  } catch {
    tell('Could not start the Google sign-in. Try again, or use a password.');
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
  if (!desk.configured) return show('wait', 'Sign-in is not set up on this copy of the site.');
  let who = null;
  try {
    // No answer within the limit: nobody is taken to be signed in, and the form is shown.
    who = await Promise.race([desk.who(), new Promise((done) => setTimeout(() => done(null), LIMIT))]);
  } catch {
    who = null;
  }
  let arrived = false;
  let trouble = '';
  if (back) {
    if (!who) {
      show('wait', 'Signing you in.');
      try {
        who = await desk.finishGoogle(cameBackTo);
        arrived = Boolean(who);
      } catch (error) {
        trouble = String(error.message || error);
      }
    }
    const clean = cleanReturn(location.href);
    if (clean !== location.href) history.replaceState(history.state, '', clean);
  }
  // Just signed in, or sent here by a "Sign in" link while already signed in: straight back.
  if (who && (arrived || asked)) return go();
  if (who) return showIn(who);
  return showOut(trouble);
}

start();
