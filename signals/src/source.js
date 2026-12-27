// Works out where a component should load its feed from.
//
// A component is pointed at a feed in one of two ways:
//   src="https://example.com/ranked?side={side}"      a feed address, used as it is
//   provider="acme"                             an id looked up in a provider list
// The provider list defaults to providers.json next to this project; `providers="..."` overrides it.
//
// A provider in the list can say `"live": true`: its feeds are also held in the site's database
// (feeds/README.md). Its feeds are then asked for there first, by the provider's id and the file's name,
// and read from their addresses whenever the database gives nothing. A view of such a provider is also told
// when the provider shows a new run (src/runs.js), and loads again then.
//
// A provider can say `"live": "only"` in its place: its feeds are held in the database and nowhere else,
// for people who are signed in. Nothing is asked for at its feeds' addresses, which only give the files
// their names. A visitor who is not signed in is shown one line and a Sign in button in each of its views,
// and no request is made for them. Its name and what it offers still come from the list. So do its symbols,
// until someone is signed in: then they are those of the run the database shows (runSymbols).
// The Providers and Symbols pages ask `lockedOut` first, and draw one panel for such a provider in place of
// its views (src/page-states.js). A view embedded on another page still says its own line.

import { loadProviders, FeedError, FEED_KEYS } from './feed.js';
import { createDesk, SIGN_IN_EVENT } from './desk.js';
import { DESK } from './desk-config.js';
import { createRuns } from './runs.js';

export const DEFAULT_PROVIDERS_URL = new URL('../providers.json', import.meta.url).href;

const listCache = new Map();

/** How long the database has to say which symbols a provider's run holds. After that the list's own are used. */
export const SYMBOLS_WAIT_MS = 3000;

/**
 * The symbols a marked provider is offered with: those of the run its database shows.
 *
 * The provider list names a provider's symbols, and that list is a committed file. The run in the database
 * may hold more of them, or fewer. So for a signed-in person the run is asked, once a page:
 *   "live": "only"   the run's symbols and no others: there is no committed file for any other
 *   "live": true     the list's symbols, then any more the run holds: a committed file stands behind the list's
 * The list's own order is kept, and symbols it does not name follow in the alphabet's order.
 * With nobody signed in, no answer in time, or a run that holds none, the list's own symbols stand.
 */
export async function runSymbols(provider, to, wait = SYMBOLS_WAIT_MS) {
  const listed = Array.isArray(provider?.symbols) ? provider.symbols : null;
  if (!listed || (provider.live !== true && provider.live !== 'only') || provider.custom || !to?.configured || !to.signedIn()) return listed;
  let timer;
  try {
    const held = await Promise.race([
      to.feedSymbols(provider.id),
      new Promise((resolve) => { timer = setTimeout(resolve, wait, null); }),
    ]);
    if (!Array.isArray(held) || !held.length) return listed;
    const more = held.filter((symbol) => !listed.includes(symbol)).sort();
    const kept = provider.live === 'only' ? listed.filter((symbol) => held.includes(symbol)) : listed;
    return [...kept, ...more];
  } catch {
    return listed;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * The provider list, as the pages use it: the committed list, with each marked provider's symbols taken
 * from the run its database shows (runSymbols). Loaded once a page for each address.
 */
export function listedProviders(url = DEFAULT_PROVIDERS_URL, link) {
  if (link) return withRunSymbols(loadProviders(url), link);
  if (!listCache.has(url)) {
    listCache.set(url, withRunSymbols(loadProviders(url), desk ||= createDesk(DESK)).catch((error) => {
      listCache.delete(url);
      throw error;
    }));
  }
  return listCache.get(url);
}

async function withRunSymbols(loading, to) {
  const listed = await loading;
  return Promise.all(listed.map(async (provider) => withListed(provider, await runSymbols(provider, to))));
}

/**
 * A provider offered with the run's symbols. The list's own are kept beside them as `listed`, so that a page
 * can say which symbols the list names and the run does not hold, and which the run holds and the list
 * does not name (src/page-states.js). A provider whose symbols are the list's is given back as it is.
 */
export function withListed(provider, symbols) {
  return symbols === provider.symbols ? provider : { ...provider, symbols, listed: provider.symbols };
}

const providerList = (url) => listedProviders(url);

let desk = null;

// The text of the files this page has read from the database, by "provider/name", with each one's hash:
// a file that has not changed is not fetched again (src/feed.js, liveRead).
const held = new Map();
const heldBy = new WeakMap(); // the same for a link given by a test, so that tests share nothing

/** How long an answer to "which run does this provider show" serves every view that asks. */
export const SHOWN_FRESH_MS = 5000;

// Which run each provider shows, as last asked: provider → { at, answer }, where `answer` is a promise of
// the row. Views look at about the same moment, so one request serves them all. A read that fails is not kept.
const shown = new Map();
const shownBy = new WeakMap();

function shownRun(to, provider, { fresh = false, kept = shown, now = Date.now() } = {}) {
  const had = kept.get(provider);
  if (!fresh && had && now - had.at < SHOWN_FRESH_MS) return had.answer;
  const entry = { at: now, answer: Promise.resolve().then(() => to.feedRun(provider)) };
  kept.set(provider, entry);
  entry.answer.then((row) => {
    for (const tell of told) { try { tell(provider, row ?? null); } catch { /* a page's own trouble is not the read's */ } }
  }, () => { if (kept.get(provider) === entry) kept.delete(provider); });
  return entry.answer;
}

const told = new Set();

/**
 * Have a page told what the database says of a provider's run, each time it answers: tell(provider, row),
 * where `row` is null when it gave none to this reader. A read that failed tells nothing. Nothing is asked
 * for this: it hands on what the views, the run line and the listener for new runs asked anyway. A page uses
 * it to say once, in its own words, why a provider's views are empty (src/page-states.js). Returns a way to stop.
 */
export function onShown(tell) {
  told.add(tell);
  return () => told.delete(tell);
}

/**
 * Whether the signed-in reader may open the Engine page: the database's own answer, as the site's header
 * asks it (panelRole in src/desk.js). False for a visitor, which asks nothing, and whenever the answer is
 * no or does not come. Signed in is not let in. One small request, so a page asks only when it has a gap
 * whose cause the engine alone knows.
 */
export function engineReader(link) {
  const to = link || (desk ||= createDesk(DESK));
  if (!to.configured || !to.signedIn()) return Promise.resolve(false);
  return Promise.resolve().then(() => to.panelRole()).then(Boolean, () => false);
}

/**
 * Where a person is sent to sign in, with the page they are on as the place to come back to. The
 * address is the one setting `signIn` of desk-config.js. Empty when that is empty.
 */
export function signInAddress(place = globalThis.location, page = DESK.signIn) {
  if (!page) return '';
  const here = place ? `${place.pathname || '/'}${place.search || ''}${place.hash || ''}` : '/';
  return `${page}${page.includes('?') ? '&' : '?'}next=${encodeURIComponent(here)}`;
}

// What the signed-in reader's role and licences open, by link: one ask a page (readerAccess).
const opensBy = new WeakMap();

/**
 * What the signed-in reader's role and licences open: { all, signals, by }, as readerOpens of src/desk.js gives
 * it. Asked once a page, and asked again only after someone signs in or out (forgetAccess). Null when nobody is
 * signed in, which asks nothing, on a copy of the site with no database, and when the ask fails or its answer is
 * not one the page knows: a page then draws what it drew before roles and licences. It is asked only when its
 * answer can change what is drawn: by the Providers page for a run of a provider read as "licensed" that the
 * database did not give (licenceAsks of src/page-states.js), and by a view for a file the run lists that the
 * database did not give (src/feed.js, refusedByLicence). A page whose runs and files are read as usual never asks it.
 */
export function readerAccess(link) {
  const to = link || (desk ||= createDesk(DESK));
  if (!to.configured || !to.signedIn()) return Promise.resolve(null);
  if (!opensBy.has(to)) opensBy.set(to, Promise.resolve().then(() => to.readerOpens()).then((opens) => opens || null, () => null));
  return opensBy.get(to);
}

/**
 * What the signed-in reader's role and licences open, asked anew and not kept: for the one ask that must be answered
 * now, and to the person signed in and nobody else (licenceAsks of src/page-states.js, before a look at the run is
 * made again). The ask renews a sign-in that has run out (readerOpens of src/desk.js). Null as readerAccess. What
 * readerAccess keeps for the page is left as it is.
 */
export function readerAccessAnew(link) {
  const to = link || (desk ||= createDesk(DESK));
  if (!to.configured || !to.signedIn()) return Promise.resolve(null);
  return Promise.resolve().then(() => to.readerOpens()).then((opens) => opens || null, () => null);
}

// What a page was told of the two things the panel for a reader who needs a role or a licence also needs, by link.
const factsBy = new WeakMap();

/**
 * The two things the Providers page must know before it says that a role or a licence is needed, besides a run it
 * was not given and an account that opens nothing: { shown, confirmed }.
 *   shown       true when the provider shows a run at all (runShown of src/desk.js), so the run was refused and
 *               not merely absent: a provider with nothing published keeps today's words
 *   confirmed   true when the signed-in person's email is confirmed (emailConfirmed): an account that is not
 *               needs to confirm it, not a licence, and keeps today's words
 * Each is true or false, or null when it cannot be had. Asked once a page for each provider, and again after
 * someone signs in or out (forgetAccess). Only asked when the page would otherwise draw the panel.
 */
export function licenceFacts(provider, link) {
  const to = link || (desk ||= createDesk(DESK));
  if (!to.configured || !to.signedIn()) return Promise.resolve({ shown: null, confirmed: null });
  if (!factsBy.has(to)) factsBy.set(to, { confirmed: null, shown: new Map() });
  const kept = factsBy.get(to);
  const ask = (how) => Promise.resolve().then(how).then((answer) => (typeof answer === 'boolean' ? answer : null), () => null);
  kept.confirmed ||= ask(() => to.emailConfirmed());
  if (!kept.shown.has(provider)) kept.shown.set(provider, ask(() => to.runShown(provider)));
  return Promise.all([kept.shown.get(provider), kept.confirmed]).then(([shown, confirmed]) => ({ shown, confirmed }));
}

/** Forget what readerAccess and licenceFacts were told, for when another person signs in. */
export function forgetAccess(link) {
  const to = link || desk;
  if (to) {
    opensBy.delete(to);
    factsBy.delete(to);
  }
}
globalThis.addEventListener?.(SIGN_IN_EVENT, () => forgetAccess());

// The names of the files of each run, by link and then by "provider/run". A run's files never change.
const filesBy = new WeakMap();

function runFiles(to, provider, run) {
  if (!filesBy.has(to)) filesBy.set(to, new Map());
  const kept = filesBy.get(to);
  const key = `${provider}/${run}`;
  if (!kept.has(key)) {
    const asking = Promise.resolve().then(() => to.feedRunFiles(provider, run));
    kept.set(key, asking);
    asking.then((names) => { if (!names) kept.delete(key); }, () => kept.delete(key));
    while (kept.size > 8) kept.delete(kept.keys().next().value);
  }
  return kept.get(key);
}

/**
 * How a listed provider's feeds are read from the database, for the loaders of feed.js:
 * { provider, read, mark, shown, forget, held, only, signedIn, signIn, opens, listed }.
 * `opens` is readerAccess, and `listed(provider)` the names of the files the run shown holds: with both, a
 * view tells a file a licence does not open from one that is not there (src/feed.js).
 * Undefined for a provider that does not say `"live": true` or `"live": "only"` in the provider list, for
 * a feed the reader added in their own browser, and on a copy of the site with no database set up: such
 * a provider's feeds are read from their addresses alone, as they always were.
 *
 * The database is the one in desk-config.js and no other. A provider list cannot name another, so a
 * person's sign-in is never sent anywhere else.
 */
export function liveFor(provider, link) {
  if (!provider || (provider.live !== true && provider.live !== 'only') || provider.custom || typeof provider.id !== 'string') return undefined;
  const to = link || (desk ||= createDesk(DESK));
  if (!to.configured) return undefined;
  if (link && !heldBy.has(link)) heldBy.set(link, new Map());
  if (link && !shownBy.has(link)) shownBy.set(link, new Map());
  return {
    provider: provider.id,
    only: provider.live === 'only',
    held: link ? heldBy.get(link) : held,
    read: (id, name) => to.feedFile(id, name),
    mark: (id, name) => to.feedMark(id, name),
    shown: (id) => shownRun(to, id, { kept: link ? shownBy.get(link) : shown }),
    forget: () => (link ? shownBy.get(link) : shown).delete(provider.id),
    signedIn: () => to.signedIn(),
    signIn: () => signInAddress(),
    opens: () => readerAccess(to),
    listed: async (id) => {
      const row = await shownRun(to, id, { kept: link ? shownBy.get(link) : shown });
      return row && typeof row.run === 'string' && row.run ? runFiles(to, id, row.run) : null;
    },
  };
}

/**
 * Whether a sign-in is kept in this browser, on a site with a database set up. It reads what is saved and
 * asks nobody. `link` is a stand-in for the database, for tests.
 */
export function readerSignedIn(link) {
  const to = link || (desk ||= createDesk(DESK));
  return Boolean(to.configured && to.signedIn());
}

/**
 * Whether a provider is locked to the one looking: it is held in the database alone, for people who are
 * signed in, and nobody is signed in. It is the very case in which each of its views would say "These
 * signals are for people who are signed in" (src/feed.js, loadChecked). A page asks this first, and then
 * points no view at the provider (src/page-states.js). It asks nobody.
 */
export function lockedOut(provider, link) {
  const live = liveFor(provider, link);
  return Boolean(live && live.only && !live.signedIn());
}

/** How long a view waits to try again when the load a new run asked for failed. */
export const RENEW_RETRY_MS = 60000;

// The page as the listener for new runs sees it: whether it is out of sight, and when that changes.
function browserPage() {
  return {
    hidden: () => document.hidden === true,
    listen(tell) {
      document.addEventListener('visibilitychange', () => tell(document.hidden ? 'hidden' : 'seen'));
      globalThis.addEventListener?.('pagehide', () => tell('left'));
      globalThis.addEventListener?.('pageshow', () => tell('seen'));
    },
  };
}

let runs = null;
const pageRuns = () => (runs ||= createRuns({
  url: DESK.url,
  key: DESK.key,
  token: () => (desk ||= createDesk(DESK)).token(),
  // The listener always asks afresh, and what it is answered serves the views that look next.
  row: (provider) => shownRun(desk ||= createDesk(DESK), provider, { fresh: true }),
  WebSocket: globalThis.WebSocket,
  page: browserPage(),
}));

const pointed = new WeakMap(); // a view → { provider, live, heard }

/**
 * Have a view told when its provider shows a new run. `live` is what liveFor gave for the load the view is
 * making, or nothing for a provider that is not held live: such a view is told nothing and opens no socket.
 * One socket serves every view on the page (src/runs.js). A view is told by its `renew()`, once a run.
 * Only a view that is on the page is told.
 */
export function hearRuns(element, live, listener) {
  const was = pointed.get(element);
  const provider = live && element.isConnected === true ? live.provider : null;
  if (was && was.provider === provider && was.heard.on()) {
    was.live = live;
    return;
  }
  was?.heard.stop();
  pointed.delete(element);
  if (!provider) return;
  // A view that is told of another run loads again, and must not be answered from what was asked before it.
  const told = () => {
    live.forget?.();
    element.renew?.();
  };
  const heard = (listener || pageRuns()).follow(provider, told, () => element.isConnected === true);
  pointed.set(element, { provider, live, heard, listener: listener || pageRuns() });
}

/**
 * Whether a view need not ask again by the clock: its provider's new runs are being pushed at this moment,
 * and what it has on screen came from the database. A view whose last load fell back to the committed file
 * goes on asking, as does every view whenever the socket is not there.
 */
export function pushed(element) {
  const entry = pointed.get(element);
  return Boolean(entry && entry.heard.on() && !entry.live.missed && entry.listener.pushed(entry.provider));
}

/**
 * @param {HTMLElement} element the component
 * @param {'ranked'|'grid'|'profile'|'zones'|'trades'|'health'|'moves'|'notes'|'contracts'} kind which feed address to return
 * @param {string[]} [also] other feeds of the same provider whose addresses the view needs as well, such as ['grid']
 * @returns {Promise<{template: string, base: string, name: string, live?: object, also?: object}>} `live` is for the feed's loader, see liveFor.
 *   `also` holds the address of each feed asked for with `also` that the provider offers. A feed given by `src` has none.
 */
export async function resolveSource(element, kind, also = []) {
  const src = element.getAttribute('src');
  if (src) {
    hearRuns(element, null);
    return { template: src, base: document.baseURI, name: element.getAttribute('provider-name') || '' };
  }

  const id = element.getAttribute('provider');
  if (!id) throw new FeedError('No feed chosen. Set a "provider" or a "src" on this element.');
  const listUrl = new URL(element.getAttribute('providers') || DEFAULT_PROVIDERS_URL, document.baseURI).href;
  const provider = (await providerList(listUrl)).find((p) => p.id === id);
  if (!provider) throw new FeedError(`There's no provider called "${id}" in the provider list.`);
  if (!provider[kind]) throw new FeedError(`${provider.name} doesn't offer this view.`);
  const live = liveFor(provider);
  // Nobody signed in is told nothing of a provider that is for signed-in people, so no socket is opened.
  hearRuns(element, live && live.only && !live.signedIn() ? null : live);
  const more = Object.fromEntries(also.filter((key) => FEED_KEYS.includes(key) && typeof provider[key] === 'string' && provider[key]).map((key) => [key, provider[key]]));
  return { template: provider[kind], base: provider.base, name: provider.name, live, also: more };
}
