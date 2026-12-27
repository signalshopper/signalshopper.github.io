// What the Providers and Symbols pages show in place of views they cannot draw, and the words for it.
//
// A provider whose feeds are held in the database alone (`"live": "only"`, src/source.js) is for people who
// are signed in. A visitor is not shown one locked box for each of its views. The Providers page opens on
// the first provider the visitor can read, with one line that says whose signals wait behind a sign-in. A
// link that names the locked provider is honoured with one panel: its name, what it publishes, and one
// Sign in button. The Symbols page draws one small card for such a provider, and the views the visitor can
// read as it always did. No view is pointed at a locked provider, so nothing is asked for it.
//
// Signed in, nothing here changes a page: no provider is locked, and the list's first is chosen first.
//
// Signed in, an account with a confirmed email that the database gives no run of a provider that does show one,
// and that it says opens nothing (no role and no licence), is shown one panel in place of the provider's views on
// the Providers page: that the signals need a role or a licence, and the way to the Store (needsLicence). It is
// drawn only for a provider the page knows to be read as "licensed" (`"readers": "licensed"` in SignalShopper's own
// list), never while it is read by anyone signed in, where such an account reads the run, nor by a hand-kept list.
//
// A missing thing says why, where it is missing (providerGaps, symbolGaps). Each gap the page knows of has
// one short sentence: a symbol the list names that the run shown does not hold, symbols the run holds that
// the list does not name, a view the provider does not publish, a symbol the address named that is not
// shown, and a provider whose run is not open to the account signed in. A cause the page cannot know is not
// guessed: where two are possible both are said, and where the engine alone knows, a reader who may open
// the Engine page is given the way there (gapDrawer). A view says its own gaps inside its card.
//
// The deciding is plain functions, so it runs in Node as well as in the browser. The drawing is at the end.

import { createDesk } from './desk.js';
import { DESK } from './desk-config.js';
import { liveFor, runSymbols, lockedOut, readerSignedIn, signInAddress, engineReader, readerAccess, readerAccessAnew, licenceFacts } from './source.js';
import { pricedBy } from './feed.js';
import { SECTIONS, providersFor } from './watch.js';
import { marked } from './styles.js';

/** The name each kind of view goes by: the title its own card draws. */
export const VIEW_NAMES = {
  notes: 'Symbol notes',
  profile: 'Profile',
  zones: 'Probability zones',
  moves: 'Expected move',
  trades: 'Historical trade performance',
  health: 'Model health',
  ranked: 'Top 10',
  grid: 'Heat map',
  contracts: 'Contract history',
};

// The order the Providers page draws its views in.
const PAGE_ORDER = ['notes', 'profile', 'zones', 'moves', 'trades', 'health', 'ranked', 'grid', 'contracts'];

/** What the button that opens a provider's feed addresses and embed snippet is called. */
export const PLUG_NAME = 'Feeds & embed';

/** The views a provider publishes, by name, in the order `keys` gives. */
export function viewNames(provider, keys = PAGE_ORDER) {
  return keys.filter((key) => provider?.[key]).map((key) => VIEW_NAMES[key]);
}

/** Names as a sentence lists them: "A", "A and B", "A, B and C". With `last` "or", as it lists what is absent. */
export function listWords(names, last = 'and') {
  if (names.length < 2) return names.join('');
  return `${names.slice(0, -1).join(', ')} ${last} ${names[names.length - 1]}`;
}

/**
 * The provider list as one reader may read it: { signedIn, locked, open, shut, shutFor }.
 *   locked(provider)   whether the provider is for signed-in people and nobody is signed in
 *   open, shut         the list's providers the reader can read, and those locked to them, in the list's order
 *   shutFor(symbol)    the locked providers that have a view of one symbol
 * `link` is a stand-in for the database, for tests. A page leaves it out.
 */
export function openTo(providers, link) {
  const locked = (provider) => lockedOut(provider, link);
  const shut = providers.filter(locked);
  return {
    signedIn: readerSignedIn(link),
    locked,
    open: providers.filter((provider) => !locked(provider)),
    shut,
    shutFor: (symbol) => shut.filter((provider) => Array.isArray(provider.symbols) && provider.symbols.includes(symbol) && SECTIONS.some(({ key }) => provider[key])),
  };
}

/**
 * The provider the Providers page opens on: { provider, fallback }.
 * The one the address asks for, locked or not. With none asked for, the first the reader can read.
 * `fallback` says the list's first was passed over because it is locked: the page then leaves the choice
 * out of the address, so that the reader comes back from signing in to the list's first.
 */
export function openingProvider(providers, asked, locked) {
  const named = asked ? providers.find((provider) => provider.id === asked) : null;
  if (named) return { provider: named, fallback: false };
  const first = providers.find((provider) => !locked(provider)) || providers[0] || null;
  return { provider: first, fallback: Boolean(first) && first !== providers[0] };
}

// Short labels beside sample badges. Keep every non-sample provider name intact.
export function providerLabel(provider) {
  return provider.sample ? provider.name.replace(/ \(made-up (?:numbers|notes)\)$/, '') : provider.name;
}

/**
 * The one line under the pickers, or null when the page has nothing to add: { sample, held, signIn }.
 *   sample   for a sample provider: that its numbers are invented
 *   held     for a visitor: whose signals are for signed-in people. `signIn` is then true.
 * A locked provider's own panel says all of it, so it has no line.
 */
export function pageNote(provider, reader) {
  if (!provider || reader.locked(provider)) return null;
  const sample = provider.sample ? 'Sample data' : '';
  const held = listWords(reader.shut.map((one) => one.name));
  return sample || held ? { sample, held, signIn: Boolean(held) } : null;
}

/**
 * What a provider's entry says its heat maps and top lists are priced by, as one sentence, or '' when it says
 * nothing. It is for a place with no feed to read. A card that has a feed says it from the feed (model-line.js).
 */
export function pricedWords(provider) {
  const by = pricedBy(provider);
  return by ? `Priced by: ${by.name}${by.on ? `, ${by.on}` : ''}.` : '';
}

/**
 * The words of a locked provider's one panel: { name, about, sources, publishes, views, priced, rule }. With a `symbol` they
 * are those of its small card on the Symbols page: the owner's words of 17 December 2026, "SignalShopper publishes
 * these views. Sign in to see what's available for SPY.", with the provider's name and the symbol chosen, the
 * doing marked to be underlined (src/emphasis.js). `views` are the names of the views it has one symbol at a time,
 * listed under the sentence so that "these views" points at them. The Sign in button stands beside it.
 * Everything here comes from the provider list, which anyone may read. No figure of the provider is in it.
 */
export function lockedWords(provider, { symbol = '' } = {}) {
  const names = symbol ? viewNames(provider, SECTIONS.map(({ key }) => key)) : viewNames(provider);
  const publishes = !names.length ? '' : symbol
    ? `${provider.name} publishes these views. __Sign in__ to see what's available for ${symbol}.`
    : `${provider.name} publishes ${listWords(names)}.`;
  return {
    name: provider.name,
    about: provider.description || '',
    sources: symbol || typeof provider.sources !== 'string' ? '' : provider.sources.trim(),
    publishes,
    views: symbol ? names : [],
    priced: pricedWords(provider),
    rule: !symbol ? 'These signals are for people who are signed in.' : names.length ? '' : 'They are for people who are signed in.',
  };
}

// ---------- a reader who needs a role or a licence ----------

/** The Store, where a licence is bought: a path on the site. */
export const STORE_PAGE = '/quantitative-signals/store.html';

/**
 * The words of the panel for a reader who needs a role or a licence. The owner approved them, with NOT_IN_LICENCE
 * (src/feed.js), on 17 December 2026.
 */
export const LICENCE_WORDS = {
  rule: 'These signals need a role or a licence.',
  store: 'See the Store',
};

/**
 * Whether the Providers page draws one panel that says a role or a licence is needed, in place of a provider's
 * views. The provider must be one the page knows to be read as "licensed", and every one of five must be so, each
 * the database's or the sign-in service's own answer:
 *   readers    'licensed': said of the provider by SignalShopper's own list (`"readers": "licensed"`), never by a
 *              feed the reader added. The database does not tell the page how a provider is read (feeds/schema.sql
 *              grants only provider, run and shown_at of ss_feed_providers), and no list says it today, so until
 *              one does the panel is drawn for no provider and the page says what it says today. A provider read
 *              from a hand-kept list ('listed') refuses its run to an account that is not on the list, whatever
 *              its role and licences, and ss_feed_shown_for still says a run is shown: it gets today's words.
 *   run        'none': the database gave this account no run of the provider (the case in which the page says
 *              "No run of ... is open to this account")
 *   shown      true: the provider does show a run (licenceFacts of src/source.js), so it was refused, not absent
 *   confirmed  true: the account's email is confirmed. One that is not needs to confirm it, not a licence
 *   opens      'nothing': the account has no role and no licence (readerAccess of src/source.js)
 *   again      true: asked once more after those answers came, the database again gave this account no run
 *              (notGivenAgain). The first "no run" may have been answered to nobody: a run is asked as anyone may
 *              ask it (asAnyone of src/desk.js), and a sign-in the service did not take, or one that could not be
 *              renewed that once, is asked again with no sign-in. What the account opens and whether its email is
 *              confirmed are answered only to the person signed in, and renew the sign-in on the way. So a "no
 *              run" that comes after them was said to that person.
 * Before the house provider is read as "licensed" a confirmed account reads any run that is shown, so this is
 * never true then. Anything missing, failed or unknown is not true, and the page is as it was.
 */
export function needsLicence(provider, { run = '', shown = null, confirmed = null, opens = null, again = null } = {}) {
  return Boolean(provider && provider.live === 'only' && !provider.custom && provider.readers === 'licensed' && run === 'none'
    && shown === true && confirmed === true && opens?.by === 'nothing' && again === true);
}

/**
 * Whether the page should ask licenceFacts: needsLicence would be true if the provider shows a run, the email is
 * confirmed, and the run asked once more is again not given.
 */
export const mayNeedLicence = (provider, { run = '', opens = null } = {}) => needsLicence(provider, { run, opens, shown: true, confirmed: true, again: true });

/**
 * The run asked once more, after the account's own answers came and before the panel is drawn: true when the
 * database again gave this account no run, false when it gave one, and null when nothing was asked (the panel
 * would not be drawn whatever it said) or the ask failed. It is asked afresh, never answered from what a view
 * asked a moment before, and what it is answered is handed to the page and its views like any other look
 * (onShown of src/source.js): a run that is given now is drawn by them as it always is.
 */
async function notGivenAgain(provider, known, link) {
  if (!needsLicence(provider, { ...known, again: true })) return null;
  const live = liveFor(provider, link);
  if (!live) return null;
  try {
    live.forget();
    const row = await live.shown(provider.id);
    return !(typeof row?.run === 'string' && row.run);
  } catch {
    return null;
  }
}

/** Whether the page should ask what the account opens: needsLicence would be true if the four other answers were so. */
export const mayAskAccess = (provider, { run = '' } = {}) => mayNeedLicence(provider, { run, opens: { by: 'nothing' } });

/**
 * The asks behind the panel for a reader who needs a role or a licence, for one page. Each is made only when its
 * answer can change what is drawn, and once a page, until `forget()` after someone signs in or out:
 *   what the account opens (readerAccess)    only for a provider read as "licensed" whose run the database did
 *                                            not give this account (mayAskAccess). A run read as usual asks nothing.
 *   whether a run is shown, and whether the email is confirmed (licenceFacts)
 *                                            only when the account also opens nothing (mayNeedLicence)
 *   the run, once more (notGivenAgain)       only when every other answer says the panel is due
 * `ask(provider, run)` makes what is due and answers true when something new is known that the page may now draw
 * from, false when nothing is. `known(provider)` is { opens, shown, confirmed, again } as known now, for needsLicence
 * and providerGaps. With `link` (a desk), it asks that desk.
 *
 * A look once more that got no answer is not the end of it: the next `ask` for that provider makes that one look
 * again. The page asks when a view has looked at the run and was given none (src/app.js), so an account that needs
 * a licence is shown the panel at the views' next look, not only after a new load. While a look is on its way a
 * further `ask` waits for it and makes none.
 *
 * Before a look is made again, what the account opens is asked anew (readerAccessAnew), each time. The look may come
 * long after the page's first asks, and two things may have changed since. The sign-in may have run out by the
 * service's clock: the look would then be answered to nobody, and "no run" would be said of nobody. And the account
 * may have been given a role or a licence. The ask anew is answered to the person signed in and to nobody else, and
 * it renews the sign-in. When it gets no answer, no look is made and the look stays lost. When the account now opens
 * something, no look is made (notGivenAgain asks nothing) and no panel is due, and nothing is asked anew after that.
 * So a look made again is answered to the person, as the first was.
 *
 * `given(provider)` is true once, after a look once more that was given a run: the page then has its views look at
 * once (src/app.js) and does not leave them to their own clocks.
 */
export function licenceAsks(link) {
  let era = 0;
  let asking = null; // the one ask of what the account opens
  let opens = null;
  const facts = new Map(); // by provider: the asks, then their answers { shown, confirmed, again }
  const answered = new Map();
  const lost = new Map(); // by provider: { shown, confirmed } when the look once more got no answer, until it is made again
  const gave = new Set(); // the providers whose look once more was given a run, until the page takes it (given)
  // The run asked once more, and what is known kept. A look that said nothing is kept as lost, for the next ask: one
  // that got no answer is then made again, and one that was not due is again not made (notGivenAgain asks nothing).
  async function look(provider, told, run, answer, mine) {
    const again = await notGivenAgain(provider, { ...told, run, opens: answer }, link);
    const said = { ...told, again };
    if (era === mine) {
      answered.set(provider.id, said);
      if (again === null) lost.set(provider.id, told);
      if (again === false) gave.add(provider.id);
    }
    return said;
  }
  // A lost look made again: what the account opens is asked anew first (see above).
  async function anew(provider, told, run, mine) {
    const now = await readerAccessAnew(link);
    const still = { ...told, again: null };
    if (era !== mine) return still;
    if (!now) {
      lost.set(provider.id, told);
      return still;
    }
    opens = now;
    asking = Promise.resolve(now);
    return look(provider, told, run, now, mine);
  }
  async function ask(provider, run) {
    if (!provider || !mayAskAccess(provider, { run })) return false;
    const mine = era;
    if (!asking) {
      asking = readerAccess(link).then((answer) => {
        if (era === mine) opens = answer || null;
        return answer || null;
      });
    }
    const answer = await asking;
    if (era !== mine || !mayNeedLicence(provider, { run, opens: answer })) return era === mine && answer !== null;
    if (!facts.has(provider.id)) {
      facts.set(provider.id, licenceFacts(provider.id, link).then((told) => look(provider, told, run, answer, mine)));
    } else if (lost.has(provider.id)) {
      const told = lost.get(provider.id);
      lost.delete(provider.id);
      facts.set(provider.id, anew(provider, told, run, mine));
    }
    await facts.get(provider.id);
    return era === mine;
  }
  return {
    ask,
    known: (provider) => ({ opens, ...(provider ? answered.get(provider.id) : null) }),
    given: (provider) => Boolean(provider) && gave.delete(provider.id),
    forget() {
      era += 1;
      asking = null;
      opens = null;
      facts.clear();
      answered.clear();
      lost.clear();
      gave.clear();
    },
  };
}

// Each page owns copies of the providers. Never put a reader's changes into source.js's shared list.
// onShown supplies the row already read by the views. Only a different run needs another symbol list.
export function pageRuns(providers, changed, link = createDesk(DESK)) {
  const runs = new Map();
  const latest = new Map();
  let readerChanged = false;
  const tracked = (p) => !p.custom && (p.live === true || p.live === 'only');

  // A sign-out can also overtake the initial listedProviders request.
  function copy(provider) {
    const discard = provider.listed && (readerChanged || !readerSignedIn(link));
    return discard ? { ...provider, symbols: provider.listed } : { ...provider };
  }

  function reset() {
    readerChanged = true;
    latest.clear();
    runs.clear();
    for (const provider of providers()) {
      if (!tracked(provider)) continue;
      liveFor(provider)?.forget();
      if (provider.listed) provider.symbols = provider.listed;
    }
  }

  async function shown(id, row) {
    const provider = providers().find(p => p.id === id && tracked(p));
    if (!provider || !readerSignedIn(link)) return;
    const run = typeof row?.run === 'string' ? row.run : null;
    const prior = latest.get(id);
    const at = Date.parse(row?.shown_at);
    if (prior && ((!prior.retry && prior.run === run) || at < prior.at)) return;
    const request = { run, at };
    latest.set(id, request);
    const listed = provider.listed || provider.symbols;
    let symbols = listed;
    if (run && listed) {
      // listedProviders already read the opening run. After a sign-in even that first row is new.
      if (!prior && !readerChanged && provider.listed) symbols = provider.symbols;
      else {
        symbols = await runSymbols({ ...provider, symbols: listed }, link);
        if (latest.get(id) !== request || !readerSignedIn(link)) return;
        // No answer in time. Fall back to the committed list and let the next observation retry.
        request.retry = symbols === listed;
      }
    }
    const different = symbols?.length !== provider.symbols?.length ||
      symbols?.some((symbol, i) => symbol !== provider.symbols[i]);
    if (different) {
      provider.listed = listed;
      provider.symbols = symbols;
    }
    const state = run ? 'shown' : 'none';
    const previous = runs.get(id);
    runs.set(id, state);
    if (different || state !== previous) changed(provider, different);
  }
  return { runs, shown, reset, copy };
}

// ---------- what is missing, and why ----------

const SYMBOL = /^[A-Z][A-Z0-9.]{0,9}$/;
const few = (count, one, many) => (count === 1 ? one : many);
const has = (provider, symbol, key = 'symbols') => Array.isArray(provider[key]) && provider[key].includes(symbol);
// What an address named is a reader's own text. Only a symbol is said back.
const named = (asked) => (SYMBOL.test(asked) ? asked : 'the symbol in the address');
// Signed in is not let in. The page cannot tell a provider with no run from an account that may not read it.
const noRun = (name) => `No run of ${name} is open to this account. Either none is published yet, or this account is not let in to it.`;

/**
 * What is missing from the Providers page for the provider on show, and why: [{ gap, words, engine, foot }].
 *   asked    the symbol the address named
 *   shown    the symbol on show
 *   run      'none' when the database answered that it has no run of the provider for this reader
 *   opens    what the reader's role and licences open (readerAccess of src/source.js), or null
 *   facts    what licenceFacts of src/source.js said, and the run asked once more: { shown, confirmed, again }, or null
 * A gap with `engine` has a cause only the engine knows. One with `foot` is said under the views.
 *   none     a provider held in the database alone, with no run open to the account signed in
 *   asked    the address named a symbol that is not shown
 *   unheld   symbols the list names that the run shown does not hold (`listed`, src/source.js)
 *   more     symbols the run shown holds that the list does not name: the run line's "and N more"
 *   views    the views the provider does not publish
 */
export function providerGaps(provider, { asked = '', shown = '', run = '', opens = null, facts = null } = {}) {
  if (!provider) return [];
  const gaps = [];
  const { name } = provider;
  const symbols = Array.isArray(provider.symbols) ? provider.symbols : [];
  const listed = Array.isArray(provider.listed) ? provider.listed : symbols;
  const unheld = listed.filter((symbol) => !symbols.includes(symbol));
  const more = symbols.filter((symbol) => !listed.includes(symbol));
  // The panel that says a role or a licence is needed says it in place of this line (needsLicence).
  if (run === 'none' && provider.live === 'only' && !provider.custom && !needsLicence(provider, { ...facts, run, opens })) gaps.push({ gap: 'none', engine: true, words: `${noRun(name)} The views look again by themselves.` });
  if (asked && shown && asked !== shown) {
    gaps.push({ gap: 'asked', words: unheld.includes(asked) ? `The run shown has nothing for ${asked}, so ${shown} is shown.` : `${name} does not list ${named(asked)}, so ${shown} is shown.` });
  }
  if (unheld.length) {
    gaps.push({ gap: 'unheld', engine: true, words: unheld.length > 5
      ? `${name} lists ${unheld.length} symbols the run shown has nothing for, so they cannot be picked.`
      : `${name} lists ${listWords(unheld)}. The run shown has nothing for ${few(unheld.length, 'it', 'them')}, so ${few(unheld.length, 'it', 'they')} cannot be picked.` });
  }
  if (more.length) gaps.push({ gap: 'more', words: `${more.length} ${few(more.length, 'symbol', 'symbols')} in this run ${few(more.length, 'is', 'are')} not on the list ${name} keeps. A run can hold more symbols than the list names.` });
  const missing = PAGE_ORDER.filter((key) => !provider[key]).map((key) => VIEW_NAMES[key]);
  if (missing.length && missing.length < PAGE_ORDER.length) gaps.push({ gap: 'views', foot: true, words: `${name} does not publish ${listWords(missing, 'or')}.` });
  return gaps;
}

/**
 * What is missing from the Symbols page for the symbol on show, and why, in the shape providerGaps gives.
 *   asked    the symbol the address named, when no provider has a view of it
 *   reader   what openTo gave: a visitor is told nothing of a provider locked to them but its own card
 *   runs     what the database last said of each provider's run, by id: 'none' when it gave no row
 * Beside the gaps of providerGaps:
 *   kinds    the views no provider shown has of the symbol
 *   samples  the sample providers left out because a provider that is not a sample covers the symbol (src/watch.js)
 * A symbol nobody has a view of has the page's own line for that, and nothing here.
 */
export function symbolGaps(providers, symbol, { asked = '', reader = null, runs = new Map() } = {}) {
  const open = reader ? reader.open : providers;
  const draws = (provider) => SECTIONS.some(({ key }) => provider[key]);
  const unheld = (one) => open.filter((provider) => draws(provider) && has(provider, one, 'listed') && !has(provider, one))
    .map((provider) => ({ gap: 'unheld', engine: true, words: `${provider.name} lists ${one}. The run shown has nothing for it.` }));
  const gaps = [];
  if (asked && asked !== symbol) {
    gaps.push({ gap: 'asked', words: `No provider here has a view of ${named(asked)}, so ${symbol} is shown.` });
    if (SYMBOL.test(asked)) gaps.push(...unheld(asked));
  }
  gaps.push(...unheld(symbol));
  for (const provider of open) {
    if (!draws(provider) || !has(provider, symbol)) continue;
    if (reader?.signedIn && provider.live === 'only' && !provider.custom && runs.get(provider.id) === 'none') {
      gaps.push({ gap: 'none', engine: true, words: `${noRun(provider.name)} Its panels look again by themselves.` });
    }
    if (Array.isArray(provider.listed) && !provider.listed.includes(symbol)) {
      gaps.push({ gap: 'more', words: `${symbol} is in the run ${provider.name} shows and not on the list it keeps. A run can hold more symbols than the list names.` });
    }
  }
  const shown = providersFor(open, symbol).filter(draws);
  if (!shown.length) return gaps;
  const seen = [...shown, ...(reader ? reader.shutFor(symbol) : [])];
  const missing = SECTIONS.filter(({ key }) => !seen.some((provider) => provider[key])).map(({ key }) => VIEW_NAMES[key]);
  if (missing.length) gaps.push({ gap: 'kinds', foot: true, words: `No provider shown here publishes ${listWords(missing, 'or')} for ${symbol}.` });
  const left = open.some((provider) => provider.sample && draws(provider) && has(provider, symbol) && !shown.includes(provider));
  const real = shown.filter((provider) => !provider.sample && !provider.custom).map((provider) => provider.name);
  if (left && real.length) gaps.push({ gap: 'samples', foot: true, words: `Sample data is not shown for ${symbol}, because ${listWords(real)} ${few(real.length, 'covers', 'cover')} it.` });
  return gaps;
}

// ---------- drawing ----------

const make = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children.filter((child) => child !== null && child !== undefined && child !== ''));
  return node;
};

/**
 * A Sign in link that comes back to the page as it is when pressed, or null on a site with no sign-in page.
 * The page's address can change while the link is up (another symbol is chosen), so it is worked out again
 * at the press. `place` gives another place to come back to.
 */
export function signInLink(place) {
  const address = () => signInAddress(place ? place() : undefined);
  if (!address()) return null;
  const link = make('a', { className: 'signin', href: address(), textContent: 'Sign in' });
  link.addEventListener('click', () => { link.href = address() || link.href; });
  return link;
}

/**
 * A provider's `sources`, where its figures come from and under what licence, behind a "Data sources"
 * disclosure: a native one, so it opens by keyboard and by touch, signed in or not. Null when the entry gives
 * none. The words are the entry's own, shown as text.
 */
export function sourcesBlock(provider) {
  const sources = typeof provider?.sources === 'string' ? provider.sources.trim() : '';
  if (!sources) return null;
  return make('details', { className: 'data-sources' }, make('summary', { textContent: 'Data sources' }), make('p', { textContent: sources }));
}

/**
 * A locked provider's one panel. `sample` gives a way to the sample data: { href, show }, where `show` is
 * called when the link is pressed. `small` draws the Symbols page's card: one line, and no description.
 */
export function lockedPanel(words, { sample = null, small = false, place } = {}) {
  const panel = make('section', { className: small ? 'locked small' : 'locked' });
  panel.setAttribute('aria-label', `${words.name}, for people who are signed in`);
  const actions = make('span', { className: 'locked-actions' }, signInLink(place));
  if (sample) {
    const link = make('a', { className: 'locked-sample', href: sample.href, textContent: 'See sample data' });
    link.addEventListener('click', (event) => {
      event.preventDefault();
      sample.show();
    });
    actions.append(link);
  }
  if (small) {
    const details = make('details', { className: 'locked-say' },
      make('summary', { textContent: `${words.name} signals` }),
      make('p', {}, ...marked([words.publishes, words.rule].filter(Boolean).join(' ')), words.priced ? ` ${words.priced}` : ''),
      words.views?.length ? make('ul', { className: 'locked-views' }, ...words.views.map((name) => make('li', { textContent: name }))) : '',
    );
    panel.append(details, actions);
    return panel;
  }
  panel.append(
    make('h2', { textContent: words.name }),
    words.about ? make('p', { className: 'hint', textContent: words.about }) : '',
    sourcesBlock(words) || '', // panel.append writes a null as "null"
    words.publishes ? make('p', { textContent: words.publishes }) : '',
    words.priced ? make('p', { className: 'hint', textContent: words.priced }) : '',
    make('p', { className: 'locked-rule' }, make('span', { textContent: words.rule }), actions),
  );
  return panel;
}

/** The panel for a reader who needs a role or a licence: the provider's name, one sentence and the way to the Store. */
export function licencePanel(provider, { store = STORE_PAGE } = {}) {
  const panel = make('section', { className: 'locked licence' });
  panel.setAttribute('aria-label', `${provider.name}: ${LICENCE_WORDS.rule}`);
  panel.append(
    make('h2', { textContent: provider.name }),
    make('p', { className: 'locked-rule' },
      make('span', { textContent: LICENCE_WORDS.rule }),
      make('span', { className: 'locked-actions' }, make('a', { className: 'signin', href: store, textContent: LICENCE_WORDS.store }))),
  );
  return panel;
}

/** Fill the one line under the pickers from what pageNote gave. Hidden when that is null. */
export function drawNote(box, note, place) {
  box.replaceChildren();
  box.hidden = !note;
  if (!note) return;
  if (note.sample) box.append(make('span', { className: 'badge', textContent: note.sample, title: 'Figures are invented for demonstration.' }));
  const link = note.signIn ? signInLink(place) : null;
  if (link) {
    link.textContent = `Sign in for ${note.held}`;
    box.append(link);
  } else if (note.held) {
    box.append(make('span', { textContent: `${note.held} requires sign-in.` }));
  }
}

/**
 * A page's way to draw its gaps: draw(gaps) puts one line for each in `top`, and those marked `foot` in
 * `foot`, a place under the views. A place with nothing to say is hidden.
 *
 * A gap whose cause only the engine knows ends in a link to the Engine page, for a reader the database lets
 * in to it and for nobody else. That is asked once, and only when such a gap is drawn (engineReader in
 * src/source.js). `engine` is the Engine page's address. forget() is for when another person signs in.
 */
export function gapDrawer({ top, foot = null, engine = 'panel.html', mayOpen = engineReader }) {
  let open = false; // whether the reader may open the Engine page
  let asking = null; // the one ask of it
  let last = [];
  const rendered = new WeakMap();
  const fill = (box, gaps) => {
    const unique = [...new Map(gaps.map((gap) => [gap.words, gap])).values()];
    const key = JSON.stringify([unique, open && unique.some((gap) => gap.engine)]);
    if (rendered.get(box) === key) return;
    rendered.set(box, key);
    const quiet = make('details', {}, make('summary', { textContent: 'Coverage details' }));
    const visible = [];
    for (const gap of unique) {
      const note = make('p', { className: 'why' }, make('span', { textContent: gap.words }));
      if (gap.foot || gap.gap === 'more') quiet.append(note);
      else visible.push(note);
    }
    if (unique.some((gap) => gap.engine)) {
      quiet.append(make('p', { className: 'why' }, 'Check the next publication for the missing signals.',
        open ? make('a', { href: engine, textContent: 'Open the Engine page' }) : ''));
    }
    if (quiet.children.length > 1) visible.push(quiet);
    box.replaceChildren(...visible);
    box.hidden = !visible.length;
  };
  const draw = (gaps = last) => {
    last = gaps;
    fill(top, foot ? gaps.filter((gap) => !gap.foot) : gaps);
    if (foot) fill(foot, gaps.filter((gap) => gap.foot));
    if (!asking && gaps.some((gap) => gap.engine)) {
      const mine = asking = mayOpen().then((yes) => {
        if (!yes || asking !== mine) return;
        open = true;
        draw();
      }, () => {});
    }
  };
  draw.forget = () => { open = false; asking = null; };
  return draw;
}
