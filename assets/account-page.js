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
const $ = (id) => document.getElementById(id);

function draw(now) {
  if (!now.known) return; // the header is still finding out
  if (!now.email) {
    location.replace(`${SIGN_IN}?next=${encodeURIComponent(location.pathname)}`);
    return;
  }
  $('who').textContent = now.email;
  $('engine').hidden = !now.listed;
  $('wait').hidden = true;
  $('in').hidden = false;
}

$('leave').addEventListener('click', async () => {
  $('leave').disabled = true;
  await signOut(); // forgets the session and goes to the front page, because this page is for signed-in people
});

document.addEventListener('signalshopper:account', (event) => draw(event.detail));
draw(account);
