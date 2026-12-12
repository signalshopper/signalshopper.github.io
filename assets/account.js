// The account entry in a page's header.
//
//   <div data-account><a href="/sign-in.html">Sign in</a></div>
//
// For a visitor it stays the link the page wrote. The link is told which page it is on, so the sign-in
// page can send the person back there. For a person who is signed in it becomes their email and a
// "Sign out" button. For a person who is also let in to the engine's control panel, an "Engine" link
// to the panel comes first. Nobody else is shown that link, in any form.
//
// The account is the one the Live Signals pages use (signals/src/desk.js). The session is kept by the
// browser, so every page of the site gives the same answer, and so does every open tab.
//
// The entry brings no styles. The page styles .account-engine, .account-who, .account-lead and .account-out.
// A page may hold more than one entry, for a header that is laid out differently wide and narrow.

import { createDesk } from '/signals/src/desk.js';
import { DESK } from '/signals/src/desk-config.js';

const SIGN_IN = '/sign-in.html';
const PANEL = '/quantitative-signals/panel.html';
const STORE_KEY = 'signalshopper.desk'; // where desk.js keeps the session (only panelRole() below reads it)

const desk = createDesk(DESK);
const entries = [...document.querySelectorAll('[data-account]')]
  .map((box) => ({ box, link: box.querySelector('a') }))
  .filter((entry) => entry.link);
let shown = ''; // the email the entries show now, empty for a visitor

// Where the sign-in page sends the person afterwards: this page, at the place they had scrolled to by a link.
function point() {
  const here = location.pathname + location.search + location.hash;
  for (const { link } of entries) link.href = `${SIGN_IN}?next=${encodeURIComponent(here)}`;
}

/**
 * What the signed-in person may do at the engine's panel: 'reader', 'sender', or null for nothing.
 * The database answers (ss_panel_role, panel/schema.sql). A newer desk.js asks it as desk.panelRole(),
 * and that is used where the installed copy has it. Until then this makes the same request. Once the
 * installed desk.js has panelRole(), everything here after the first line, and STORE_KEY, can go.
 */
async function panelRole() {
  if (typeof desk.panelRole === 'function') return desk.panelRole();
  // desk.who() has just renewed the session if it was running out, so the token kept is good.
  const base = String(DESK.url || '').replace(/\/+$/, '');
  const saved = JSON.parse(localStorage.getItem(STORE_KEY) || 'null');
  if (!saved || saved.url !== base || !saved.access_token) return null;
  const response = await fetch(`${base}/rest/v1/rpc/ss_panel_role`, {
    method: 'POST',
    headers: { apikey: DESK.key, Authorization: `Bearer ${saved.access_token}`, 'Content-Type': 'application/json' },
    body: '{}',
  });
  // The service no longer takes the session: it is over, as it is for desk.js.
  if (response.status === 401) throw Object.assign(new Error('Signed out.'), { signedOut: true });
  if (!response.ok) return null;
  const text = await response.text();
  return (text ? JSON.parse(text) : null) || null;
}

function draw(email) {
  shown = email;
  for (const { box, link } of entries) {
    if (!email) {
      box.replaceChildren(link);
      continue;
    }
    const lead = document.createElement('span');
    lead.className = 'account-lead';
    lead.textContent = 'Signed in as ';
    const who = document.createElement('span');
    who.className = 'account-who';
    who.title = `Signed in as ${email}`;
    who.append(lead, email);
    const out = document.createElement('button');
    out.type = 'button';
    out.className = 'account-out';
    out.textContent = 'Sign out';
    out.title = who.title; // where the page has no room to show the email, pointing at the button still says it
    out.addEventListener('click', () => leave(box));
    box.replaceChildren(who, out);
  }
}

// The way in to the engine's panel, put first. Added to what is drawn, so the keyboard stays where it is.
function showEngine() {
  for (const { box } of entries) {
    const engine = document.createElement('a');
    engine.className = 'account-engine';
    engine.href = PANEL;
    engine.textContent = 'Engine';
    box.prepend(engine);
  }
}

async function look() {
  let email = '';
  try {
    email = (await desk.who())?.email || '';
  } catch {
    email = '';
  }
  if (email === shown) return;
  draw(email);
  if (!email) return;
  let role = null;
  try {
    role = await panelRole();
  } catch (error) {
    // Any failure means no entry. A session the service no longer takes is forgotten as well.
    if (error?.signedOut && shown === email) {
      draw('');
      desk.signOut().catch(() => {});
    }
    return;
  }
  // Only for a person on the panel's list, and only if nobody signed out or changed while the database was asked.
  if ((role === 'reader' || role === 'sender') && shown === email) showEngine();
}

async function leave(box) {
  draw('');
  box.querySelector('a')?.focus(); // the button that had the keyboard is gone
  try {
    await desk.signOut();
  } catch {
    // The browser has forgotten the session either way.
  }
}

if (entries.length && desk.configured) {
  point();
  addEventListener('hashchange', point);
  for (const { link } of entries) link.addEventListener('click', point);
  look();
  addEventListener('storage', look); // signed in or out in another tab
  addEventListener('pageshow', (event) => { if (event.persisted) look(); }); // back to this page from the sign-in page
}
