// The account page (/account.html).
//
// It shows who is signed in, what the account opens, and "Sign out". A person who is signed out is sent
// to the sign-in page, which brings them back here.
//
// Who the person is comes from the site's header (assets/site-header.js), which asks the sign-in service
// once for the whole page. The row for the Engine is drawn only once the header says the database has
// put this account on the control panel's list.
//
// The page does not wait for ever. If the header has not found out within LIMIT who is signed in, the
// person is treated as a visitor and sent to the sign-in page, as when nobody is signed in. That is what
// happens when the browser holds a session that needs renewing and the sign-in service never answers.
// The sign-in page asks again. If the renewal was only slow and answers there, that page sends the person
// straight back here, signed in.
// If the header knows who is signed in and only the database's answer about the Engine is missing, the
// account is shown without the Engine's row, which is added if the answer comes.

import { account, signOut } from '/assets/site-header.js';

const SIGN_IN = '/sign-in.html';
const PANEL = '/quantitative-signals/panel.html';
// Milliseconds to wait for the header to find out who is signed in. Long enough for a slow connection to
// renew a session: leaving sooner would drop a renewal that was about to answer. Short enough that nobody
// is left looking at "Checking" with no way on. And under ten seconds, because the sign-in page asks for
// the renewal a second time, and the service's own default takes a renewal asked twice only within ten.
const LIMIT = 6000;
const $ = (id) => document.getElementById(id);

// The Engine's row: there for a person on its list, and gone for anyone else.
function engineRow(listed) {
  const held = $('engine');
  if (!listed) {
    $('operations')?.remove();
    return held?.remove();
  }
  if (held) return undefined;
  const row = document.createElement('li');
  row.id = 'engine';
  const words = document.createElement('div');
  const name = document.createElement('b');
  name.textContent = 'Engine';
  const said = document.createElement('span');
  said.textContent = 'This account is on the Engine’s list.';
  words.append(name, said);
  const open = document.createElement('a');
  open.href = PANEL;
  open.textContent = 'Open';
  open.setAttribute('aria-label', 'Open the Engine');
  row.append(words, open);
  const operations = row.cloneNode(true);
  operations.id = 'operations';
  operations.querySelector('b').textContent = 'Live Operations';
  operations.querySelector('span').textContent = 'Compare engine runs with published signals.';
  const dashboard = operations.querySelector('a');
  dashboard.href = '/quantitative-signals/operations.html';
  dashboard.setAttribute('aria-label', 'Open Live Operations');
  return $('opens').append(operations, row);
}

function draw(now) {
  if (!now.known) return; // the header is still finding out
  if (!now.email) {
    $('in').hidden = true;
    $('wait').hidden = false;
    $('wait').textContent = 'Account access unconfirmed. Opening sign-in…';
    location.replace(`${SIGN_IN}?next=${encodeURIComponent(location.pathname)}`);
    return;
  }
  show(now);
}

function show(now) {
  $('who').textContent = now.email;
  engineRow(now.listed);
  $('wait').hidden = true;
  $('in').hidden = false;
}

$('leave').addEventListener('click', async () => {
  $('leave').disabled = true;
  await signOut(); // forgets the session and goes to the front page, because this page is for signed-in people
});

document.addEventListener('signalshopper:account', (event) => draw(event.detail));
draw(account);

// The limit. Nothing found out in time: a visitor, sent to sign in. Somebody signed in, and only the Engine
// unanswered: their account, without the Engine's row.
setTimeout(() => {
  if (account.known) return;
  if (account.email) show({ email: account.email, listed: false });
  else draw({ known: true, email: '' });
}, LIMIT);
