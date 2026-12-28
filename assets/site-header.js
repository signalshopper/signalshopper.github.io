// The site's header: the brand, the links between the pages, and the account.
//
// A page writes one element, with the brand in it so there is a way home before this script runs,
// and loads this script and site-header.css:
//
//   <header class="site-header" data-site-header data-current="live" data-slim>
//     <div class="sh-in"><a class="sh-brand" href="/" aria-label="SignalShopper home">
//       <img src="/assets/logo-mark.svg" alt="" width="32" height="32"><span>Signal<span class="sh-blue">Shopper</span></span>
//     </a></div>
//   </header>
//   <script type="module" src="/assets/site-header.js"></script>
//
// A page with module scripts of its own names this one before them. The browser runs a page's module scripts
// in the order the page names them, and each waits for every file it imports. Named first, the header is drawn
// however long the page's own scripts take to load.
//
// data-current names the page's own link, so it is marked: home, my, live, symbols, lab, store, host, engine, admin or account.
// data-slim asks for the lower header. data-private marks a page that is for signed-in people: signing out there
// leads to the front page. An element marked data-slot inside the header is a line of the page's own, kept in the
// header's row (the Engine page: when its machine was last heard from).
//
// The script draws the rest. The links are written here once, and no page holds a copy of them.
//
// Three kinds of visitor:
//   signed out                  the links, "Sign in" and "Start free trial"
//   signed in                   "My Signals" first, and a button with the account's email that opens Account and Sign out
//   on the Engine's list        the same, and an "Engine" link last
//   one of the owners           the same, and an "Admin" link last
//
// Signed in is not let in. The "Engine" link is in no page's HTML and is not drawn for a signed-in person as
// such. It is added only after the database has answered that this person is on the control panel's list
// (ss_panel_role). Any other answer, and any failure, means no link.
//
// The "Admin" link is kept the same way. It is drawn only after the database has answered that this person is
// one of SignalShopper's owners (ss_access_role). The link opens nothing by itself: the database refuses anyone
// else what the admin page asks for.
//
// In doubt, a visitor. If the account's script cannot be loaded, or the session cannot be read or renewed, or
// nothing has answered within a moment, the header is drawn as a signed-out person's, with every link, and the
// page works. Nothing here waits for the sign-in service or the database before the links are there.
//
// The account is the one the Live Signals pages use (signals/src/desk.js). The browser keeps the session, so
// every page gives the same answer, and so does every open tab.

// The account's script and its settings are loaded by load(), not by an import at the top, so that a failure
// to load them leaves a visitor's header and not a bare one.
const DESK_FILES = ['/signals/src/desk.js', '/signals/src/desk-config.js'];

const LINKS = [
  { id: 'my', text: 'My Signals', href: '/quantitative-signals/index.html', signedIn: true },
  { id: 'lab', text: 'Signal Lab', href: '/quantitative-signals/lab.html' },
  { id: 'live', text: 'Providers', href: '/quantitative-signals/live.html' },
  { id: 'symbols', text: 'Symbols', href: '/quantitative-signals/symbol.html' },
  { id: 'store', text: 'Store', href: '/quantitative-signals/store.html' },
  { id: 'host', text: 'For providers', href: '/host/' },
];
const OPERATIONS = { id: 'operations', text: 'Live Operations', href: '/quantitative-signals/operations.html' };
const ENGINE = { id: 'engine', text: 'Engine', href: '/quantitative-signals/panel.html' };
const HOME = '/';
const SIGN_IN = '/sign-in.html';
const ACCOUNT = '/account.html';
const TRIAL = '/#pricing';
const LOGO = '/assets/logo-mark.svg';
const ADMIN = { id: 'admin', text: 'Admin', href: '/admin/' };
// Where a person lands who signs in from the front page: My Signals, which shows a signed-in person
// SignalShopper's own signals. From any other page, signing in comes back to that page.
const AFTER_HOME = '/quantitative-signals/index.html';
const SLOW = 300; // milliseconds to wait for the session before drawing the header as a visitor's
// Milliseconds the database is given to say whether the Engine is the person's. Nine seconds, as the pages give a
// question of their own. Then the header says that it has not been answered; the question stays open, and an answer
// that comes later still brings its word.
const LIMIT = 9000;

const header = document.querySelector('[data-site-header]');
let desk = null; // the account (signals/src/desk.js), once it has loaded. Without it, everybody is a visitor.
let DESK = null; // the account's settings (signals/src/desk-config.js), once they have loaded
let loaded = null; // settles when the account's script has loaded, or has failed to
const current = header?.dataset.current || '';
const slot = header?.querySelector('[data-slot]') || null;
let shown; // the email the header shows now: '' for a visitor, undefined before the first drawing
let listed = false; // true once the database has said this person is on the Engine's list
let ownerIs = ''; // the email the database has said is an owner's. Anyone else shown is not one.
let open = null; // the first question about the person shown, while the database has not answered it: whether the Engine is theirs

/**
 * What the header knows of the person, for a page that wants to draw by it (the account page):
 * `email` is '' for a visitor, `listed` is true for a person on the Engine's list, and `known` turns true
 * once both have been found out. `email` is set as soon as the session has been read, before the database
 * has answered about the Engine, so a page need not wait for that answer to know somebody is signed in. The header says so each time, by a "signalshopper:account" event on the document.
 * When somebody else is shown, `known` is false again and `listed` with it, until the database has answered about them:
 * a page that reads this between two words never reads of one person what was found out of another.
 * `unanswered` turns true, with `known` still false, when the database has been asked about the person shown and has
 * not answered within LIMIT. The header says that once, by the same event, so that a page which waits for its word
 * need not wait for ever. Whatever is found out later is said as before, and `unanswered` is false again.
 */
export const account = { email: '', listed: false, known: false, unanswered: false };
const say = () => document.dispatchEvent(new CustomEvent('signalshopper:account', { detail: { ...account } }));
function tell() {
  Object.assign(account, { email: shown || '', listed, known: true, unanswered: false });
  say();
}

function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attrs)) {
    if (name === 'text') node.textContent = value;
    else if (value !== false && value != null) node.setAttribute(name, value);
  }
  node.append(...children.filter(Boolean));
  return node;
}

// Where the sign-in page sends the person afterwards: this page, at the place they had scrolled to by a link.
const next = () => (current === 'home' ? AFTER_HOME : location.pathname + location.search + location.hash);
const signInAddress = () => `${SIGN_IN}?next=${encodeURIComponent(next())}`;

// `apart` sets a link off from the ones before it by a thin line: the first of the links that are not for everybody.
function link(one, apart = one.id === 'engine') {
  return el('a', { href: one.href, class: apart ? 'sh-engine' : false, 'aria-current': one.id === current ? 'page' : false, text: one.text });
}

function draw(email) {
  shown = email;
  const wasOpen = header.hasAttribute('data-open');

  const brand = el('a', { class: 'sh-brand', href: HOME, 'aria-label': 'SignalShopper home' }, [
    el('img', { src: LOGO, alt: '', width: 32, height: 32 }),
    el('span', {}, ['Signal', el('span', { class: 'sh-blue', text: 'Shopper' })]),
  ]);
  const links = el('nav', { class: 'sh-links', 'aria-label': 'Site' }, LINKS.filter((one) => !one.signedIn || email).map((one) => link(one)));
  const homeTrial = header.hasAttribute('data-home-trial');
  if (homeTrial) {
    links.prepend(link({ id: 'signals', text: 'Signals', href: '#signals' }));
    links.append(link({ id: 'pricing', text: 'Pricing', href: '#pricing' }));
    // The signed-in header needs room for My Signals, the account and any owner links.
    links.classList.toggle('sh-member', Boolean(email));
  }
  if (email && listed) links.append(link(ENGINE));
  if (email && listed) {
    links.classList.add('sh-operations');
    links.append(link(OPERATIONS));
  }
  if (email && ownerIs === email) links.append(link(ADMIN, !listed));

  const account = el('div', { class: 'sh-account' });
  let quick = null; // what the narrow bar shows beside the menu's button
  if (!email) {
    if (!desk || desk.configured) {
      account.append(el('a', { class: 'sh-signin', href: signInAddress(), text: 'Sign in' }));
      quick = el('a', { class: 'sh-signin', href: signInAddress(), text: 'Sign in' });
    }
    const trial = el('a', { class: 'sh-trial', href: homeTrial ? '#trial' : TRIAL, text: 'Start free trial' });
    if (homeTrial) {
      trial.dataset.trial = 'evaluation';
      quick = trial.cloneNode(true);
    }
    account.append(trial);
  } else {
    const button = el('button', { type: 'button', class: 'sh-who', 'aria-expanded': 'false', 'aria-controls': 'sh-menu', title: `Signed in as ${email}` }, [
      el('span', { class: 'sh-letter', 'aria-hidden': 'true', text: email[0].toUpperCase() }),
      el('span', { class: 'sh-email', text: email }),
      el('span', { class: 'sh-caret', 'aria-hidden': 'true' }),
    ]);
    const out = el('button', { type: 'button', text: 'Sign out' });
    out.addEventListener('click', signOut);
    const menu = el('div', { class: 'sh-menu', id: 'sh-menu', hidden: '' }, [
      el('p', { class: 'sh-as' }, ['Signed in as', el('b', { text: email })]),
      el('a', { href: ACCOUNT, 'aria-current': current === 'account' ? 'page' : false, text: 'Account' }),
      out,
    ]);
    button.addEventListener('click', () => {
      menu.hidden = !menu.hidden;
      button.setAttribute('aria-expanded', String(!menu.hidden));
    });
    account.append(button, menu);
    // Narrow: the bar still says the person is signed in, by the account's letter, which leads to the account.
    quick = el('a', { class: 'sh-me', href: ACCOUNT, title: `Signed in as ${email}`, 'aria-label': `Account, signed in as ${email}` }, [
      el('span', { class: 'sh-letter', 'aria-hidden': 'true', text: email[0].toUpperCase() }),
    ]);
  }

  const toggle = el('button', { type: 'button', class: 'sh-toggle', 'aria-expanded': String(wasOpen), 'aria-controls': 'sh-panel' }, [
    el('span', { class: 'sh-bars', 'aria-hidden': 'true' }), 'Menu',
  ]);
  toggle.addEventListener('click', () => {
    const open = header.toggleAttribute('data-open');
    toggle.setAttribute('aria-expanded', String(open));
    if (homeTrial && open) links.querySelector('a')?.focus({ preventScroll: true });
  });

  header.replaceChildren(el('div', { class: 'sh-in' }, [
    brand,
    // Put the narrow menu button before the links it opens in keyboard order.
    el('div', { class: 'sh-end' }, [quick, toggle]),
    el('div', { class: 'sh-panel', id: 'sh-panel' }, [links, account]),
    el('div', { class: 'sh-slot' }, [slot]),
  ]));
}

// The "Sign in" links are told which page they are on, afresh when the page's place changes and when one is pressed.
function point() {
  for (const one of header.querySelectorAll('.sh-signin')) one.href = signInAddress();
}

async function who() {
  try {
    await loaded;
    return (await desk.who())?.email || '';
  } catch {
    return '';
  }
}

async function look() {
  const email = await who();
  // The same person as is shown. While the first question about them is open, the header does not know yet
  // whether they are on the list, and says nothing of them: the answer brings its word.
  if (email === shown) return open ? undefined : tell();
  listed = false;
  clearTimeout(open?.limit);
  open = null; // whoever was being asked about is no longer shown
  draw(email);
  if (!email) return tell();
  // Somebody is signed in, and whether the Engine is theirs is still being asked. The record says so at once: their
  // address, and nothing known of them yet. What it held of the person shown before was said of that person, not of them.
  Object.assign(account, { email, listed: false, known: false, unanswered: false });
  const mine = open = {};
  // The limit. The question is still this person's and still open: the record says so, and the header says it once.
  mine.limit = setTimeout(() => {
    if (open !== mine) return;
    account.unanswered = true;
    say();
  }, LIMIT);
  let role = null;
  try {
    // Whether the person is an owner is asked beside the Engine, and not waited for.
    askOwner(email);
    // What the person may do at the engine's panel: 'reader', 'sender', or null for nothing. The database
    // answers (ss_panel_role), asked by desk.js.
    role = await desk.panelRole();
  } catch (error) {
    // Any failure means no link. A session the service no longer takes is forgotten as well.
    if (error?.signedOut && shown === email) {
      draw('');
      desk.signOut().catch(() => {});
    }
    return answered(mine);
  }
  // Only for a person on the panel's list, and only if nobody signed out or changed while the database was asked.
  if ((role === 'reader' || role === 'sender') && shown === email) {
    listed = true;
    draw(email);
  }
  return answered(mine);
}

// An answer brings the header's word. One that comes after somebody else was shown, or nobody, says nothing:
// a visitor has been said already, and of another person their own question's answer will say.
function answered(mine) {
  clearTimeout(mine.limit);
  if (open !== mine) return;
  open = null;
  tell();
}

// Whether this person is one of SignalShopper's owners. The database answers (ss_access_role), asked by desk.js.
// Any other answer, and any failure, means no link. So does a copy of desk.js that cannot ask yet.
async function askOwner(email) {
  let role = null;
  try {
    role = await desk.accessRole?.();
  } catch {
    return;
  }
  // Only for an owner, and only if nobody signed out or changed while the database was asked.
  if (role !== 'owner' || shown !== email) return;
  ownerIs = email;
  draw(email);
}

/** The account's link to the sign-in service and the database (signals/src/desk.js), or null if it could not be loaded. */
export async function theDesk() {
  await loaded;
  return desk;
}

// Signing out. On a page anyone may read, the page loads again, so everything on it is drawn for a visitor.
// From a page for signed-in people, the person lands on the front page.
export async function signOut() {
  try {
    await desk.signOut();
  } catch {
    // The browser has forgotten the session either way.
  }
  if (header.hasAttribute('data-private')) location.assign(HOME);
  else location.reload();
}

function closeMenus(focus) {
  const menu = header.querySelector('.sh-menu');
  const button = header.querySelector('.sh-who');
  if (menu && !menu.hidden && button) {
    menu.hidden = true;
    button.setAttribute('aria-expanded', 'false');
    if (focus) button.focus();
  }
}

async function start() {
  // A session that needs no renewing answers at once. Anything slower is not waited for: the header is drawn
  // as a visitor's after a moment, and drawn again if an answer comes. What is pressed in the header is
  // listened for straight away, so it works however long the answer takes.
  setTimeout(() => { if (shown === undefined) draw(''); }, SLOW);
  loaded = load();
  // Draws the header for whoever is signed in, and asks the database about the Engine.
  look().catch(() => {}).then(() => {
    if (shown !== undefined) return;
    draw(''); // nothing above is expected to fail. If it does, the person is a visitor.
    tell();
  });

  if (header.hasAttribute('data-home-trial')) {
    header.addEventListener('click', (event) => {
      if (event.target.closest('a') && header.hasAttribute('data-open')) {
        header.removeAttribute('data-open');
        header.querySelector('.sh-toggle').setAttribute('aria-expanded', 'false');
      }
    });
  }
  addEventListener('hashchange', point);
  header.addEventListener('click', (event) => { if (event.target.closest?.('.sh-signin')) point(); });
  addEventListener('storage', look); // signed in or out in another tab
  addEventListener('signalshopper:sign-in', look); // signed in or out by another part of this page (desk.js says so)
  addEventListener('pageshow', (event) => { if (event.persisted) look(); }); // back to this page from the sign-in page
  // A press anywhere else, or Escape, closes the account's menu. Escape closes the narrow menu too.
  document.addEventListener('click', (event) => { if (!event.target.closest?.('.sh-account')) closeMenus(false); });
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    closeMenus(true);
    if (header.hasAttribute('data-open')) {
      header.removeAttribute('data-open');
      header.querySelector('.sh-toggle')?.setAttribute('aria-expanded', 'false');
      if (event.target.closest?.('.sh-panel')) header.querySelector('.sh-toggle')?.focus();
    }
  });
}

// Loads the account's script. If it cannot be loaded there is no account, and everybody is a visitor.
async function load() {
  try {
    const [{ createDesk }, settings] = await Promise.all(DESK_FILES.map((file) => import(file)));
    DESK = settings.DESK;
    desk = createDesk(DESK);
  } catch {
    desk = null;
  }
}

if (header) start();
