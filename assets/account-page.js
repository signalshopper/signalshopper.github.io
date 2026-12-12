// The account page (/account.html).
//
// It shows who is signed in, what the account opens, and "Sign out". A person who is signed out is sent
// to the sign-in page, which brings them back here.
//
// Who the person is comes from the site's header (assets/site-header.js), which asks the sign-in service
// once for the whole page. The row for the Engine is drawn only once the header says the database has
// put this account on the control panel's list.

import { account, signOut } from '/assets/site-header.js';

const SIGN_IN = '/sign-in.html';
const PANEL = '/quantitative-signals/panel.html';
const $ = (id) => document.getElementById(id);

// The Engine's row: there for a person on its list, and gone for anyone else.
function engineRow(listed) {
  const held = $('engine');
  if (!listed) return held?.remove();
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
  return $('opens').append(row);
}

function draw(now) {
  if (!now.known) return; // the header is still finding out
  if (!now.email) {
    location.replace(`${SIGN_IN}?next=${encodeURIComponent(location.pathname)}`);
    return;
  }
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
