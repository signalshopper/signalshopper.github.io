// The My Signals page: who is shown what, and what the page no longer holds.
//   node --test tests/
//
// A visitor who is not signed in is shown sample providers and is asked to sign in. Nothing on the page is
// pointed at SignalShopper's own provider for them, so nothing is asked of the database. A signed-in reader
// is shown SignalShopper's own provider, with the symbols of the run it shows.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

// The site's package.json does not mark its scripts as modules, so the page's module is read as text
// and loaded from that. It imports nothing itself.
const { HOUSE, CARDS, plan } = await import(`data:text/javascript;base64,${Buffer.from(read('assets/my-signals-cards.js')).toString('base64')}`);

const page = read('quantitative-signals/index.html');
const script = read('assets/my-signals-page.js');
const listed = JSON.parse(read('signals/providers.json')).providers;
const byId = (id) => listed.find((provider) => provider.id === id);
// The page with its comments and styles taken out: what a reader is shown and what the browser is told to load.
const shown = page.replace(/<!--[\s\S]*?-->/g, '').replace(/<style>[\s\S]*?<\/style>/g, '');

// The provider list as a signed-in reader's page is handed it: the house with the symbols of the run shown.
const RUN = ['SPY', 'AAPL', 'TSLA', 'AMD', 'AMZN', 'COST', 'GLD', 'GOOG', 'HD', 'JNJ', 'KO', 'NDX', 'NVDA', 'PG', 'SPX', 'T', 'V', 'XOM'];
const signedInList = listed.map((provider) => (provider.id === HOUSE ? { ...provider, symbols: RUN, listed: provider.symbols } : provider));

test('the house provider is held in the database alone, so a visitor could read nothing of it', () => {
  assert.equal(byId(HOUSE)?.live, 'only', 'signals/providers.json no longer marks the house provider "live": "only": read this test and the page again');
});

test('signed out: every card shows a sample provider, and nothing is pointed at the database', () => {
  const now = plan(listed, { locked: true });
  assert.equal(now.mode, 'sample');
  assert.equal(now.signIn, true, 'the page says to sign in');
  assert.equal(now.runLine, '', 'no run line is drawn, so no run is read');
  assert.equal(now.cards.length, 8);
  for (const card of now.cards) {
    const provider = byId(card.provider);
    assert.ok(provider, `${card.id} shows a provider that is on the list`);
    assert.notEqual(card.provider, HOUSE, `${card.id} is not pointed at the house provider`);
    assert.equal(provider.sample, true, `${card.id} shows a provider the list marks as a sample`);
    assert.equal(provider.live, undefined, `${card.id} shows a provider that is not held in the database`);
    assert.equal(card.isSample, true, `${card.id} is marked "Sample data"`);
    assert.ok(provider[card.kind], `${provider.id} offers the view ${card.id} draws`);
    if (card.bySymbol) assert.ok(provider.symbols.includes(card.symbol), `${provider.id} lists ${card.symbol}`);
    assert.ok(card.href.startsWith(`live.html?provider=${card.provider}`), `${card.id} links to its own provider`);
  }
});

test('signed out: a sample that has nothing for the symbol picked shows its own, and says so', () => {
  const now = plan(listed, { locked: true, asked: 'AAPL' });
  assert.equal(now.symbol, 'AAPL');
  const followed = now.cards.filter((card) => card.bySymbol && card.symbol === 'AAPL');
  assert.equal(followed.length, 4, 'four samples list AAPL');
  const heat = now.cards.find((card) => card.id === 'heatmap');
  assert.notEqual(heat.symbol, 'AAPL');
  assert.match(heat.note, /^The sample has no heat map for AAPL, so [A-Z]+ is shown\.$/);
});

test('signed in: every card shows the house provider, with the symbols of the run it shows', () => {
  const now = plan(signedInList, { locked: false });
  assert.equal(now.mode, 'real');
  assert.equal(now.signIn, false);
  assert.equal(now.runLine, HOUSE, 'the line over the cards reads the house provider\'s run');
  assert.deepEqual(now.symbols, RUN, 'the picker offers the run\'s symbols, not the list\'s three');
  assert.equal(now.symbol, 'SPY');
  for (const card of now.cards) {
    assert.equal(card.provider, HOUSE);
    assert.equal(card.isSample, false, `${card.id} is not marked as a sample`);
    assert.equal(card.note, '');
    assert.equal(card.symbol, card.bySymbol ? 'SPY' : '');
  }
  assert.equal(now.cards.filter((card) => card.bySymbol).length, 5, 'five cards follow the picker');
  assert.equal(now.cards.find((card) => card.id === 'heatmap').href, 'live.html?provider=signalshopper&symbol=SPY');
  assert.equal(now.cards.find((card) => card.id === 'top-10').href, 'live.html?provider=signalshopper');
});

test('signed in: the symbol is the one asked for, or the first watched, or the first held', () => {
  assert.equal(plan(signedInList, { asked: 'NVDA' }).symbol, 'NVDA');
  assert.equal(plan(signedInList, { asked: 'NVDA' }).missed, '');
  const missed = plan(signedInList, { asked: 'ZZZ', watched: ['QQQ', 'XOM', 'KO'] });
  assert.equal(missed.symbol, 'XOM', 'the first watched symbol the run holds');
  assert.equal(missed.missed, 'ZZZ', 'the page can say the symbol asked for is not shown');
  assert.equal(plan(signedInList, { asked: '<b>' }).symbol, 'SPY');
  for (const card of plan(signedInList, { asked: 'NVDA' }).cards) assert.equal(card.symbol, card.bySymbol ? 'NVDA' : '');
});

test('a list without the house provider shows samples and does not say to sign in', () => {
  const now = plan(listed.filter((provider) => provider.id !== HOUSE), { locked: false });
  assert.equal(now.mode, 'sample');
  assert.equal(now.signIn, false);
  assert.equal(now.runLine, '');
  assert.ok(now.cards.every((card) => card.isSample && card.provider !== HOUSE));
});

test('a provider that is not marked as a sample is never shown as one', () => {
  const unmarked = listed.map((provider) => (provider.id === 'demo-made-up' ? { ...provider, sample: undefined } : provider));
  const now = plan(unmarked, { locked: true });
  for (const card of now.cards.filter((one) => one.sample === 'demo-made-up')) assert.equal(card.provider, '', `${card.id} is left empty`);
});

test('the page has a place for each card, and each sample card can say it is one', () => {
  const places = [...page.matchAll(/data-card="([^"]+)"/g)].map((found) => found[1]);
  assert.deepEqual(places, CARDS.map((card) => card.id));
  assert.equal(new Set(places).size, 8);
  const boxes = page.split(/(?=<div class="signal-card")/).slice(1);
  assert.equal(boxes.length, 8);
  for (const box of boxes) {
    assert.equal(box.match(/\bdata-sample\b/g)?.length, 1, 'one sample mark on each card');
    assert.match(box, /<h2 class="signal-title">[^\n]*<span class="badge" data-sample hidden>Sample data · Invented prices<\/span><\/h2>/, 'the heading visibly explains the sample prices when its mark is shown');
    assert.match(box, /<p class="signal-words">[^<]{20,}<\/p>/, 'one sentence says what the card shows');
    assert.match(box, /<div class="clip"><\/div>/, 'the view is made by the page\'s script, for whoever is looking');
    assert.match(box, /<div class="signal-body">[\s\S]*?<a class="live-link" href="live\.html" hidden>Open in Providers →<\/a>/, 'the Providers link shares the card body with the email shortcut');
  }
});

test('the page itself points no view at the house provider and names no database', () => {
  assert.ok(!/<signal-(?!watchlist)/.test(shown), 'a view is written into the page: views are made by the script, from the plan');
  assert.ok(!shown.includes(`provider="${HOUSE}"`));
  for (const text of [page, script, read('assets/my-signals-cards.js')]) assert.ok(!/supabase/i.test(text), 'the page or its scripts name the database\'s host');
  // The page's script draws what the plan gives. It names no provider of its own.
  assert.ok(!/['"`]signalshopper['"`]/.test(script), 'assets/my-signals-page.js names the house provider itself');
  assert.ok(!/['"`]demo-[a-z-]+['"`]/.test(script), 'assets/my-signals-page.js names a sample provider itself');
  assert.match(script, /lockedOut\(house\)/, 'the page asks whether the house provider is locked to the one looking');
});

test('nothing on the page pretends: no control that does nothing, no key, no mock-up part', () => {
  assert.ok(!/<button\b/.test(shown), 'the page has a button');
  assert.ok(!/<input\b|<form\b/.test(shown), 'the page has a form field');
  for (const gone of ['Delivery Time', 'Add additional delivery', 'Generate Now', 'Save', 'Schedule', 'Send now', 'My deliveries', 'MOCK-UP', 'Mock-up', 'api-key', 'Copy']) {
    assert.ok(!page.includes(gone), `the page still holds "${gone}"`);
  }
  assert.ok(!/via\.placeholder\.com/.test(page), 'the page still loads a placeholder picture');
  assert.match(shown, /<b>One key per account<\/b>/);
  assert.match(shown, /It is not open yet, and no key is issued\./);
});

test('the six signals that are not built say so, and a sample among them says its numbers are made up', () => {
  const later = /<div class="later">([\s\S]*?)<\/div>\s*<\/section>/.exec(page)[1];
  const boxes = later.split('<div>').slice(1);
  assert.equal(boxes.length, 6);
  const samples = [...later.matchAll(/<a class="live-link" href="live\.html\?provider=([a-z-]+)&amp;symbol=([A-Za-z]+)">([^<]*)<\/a>/g)];
  assert.equal(samples.length, 3);
  for (const [, id, symbol, words] of samples) {
    assert.equal(byId(id)?.sample, true, `${id} is a sample on the list`);
    assert.ok(byId(id).symbols.includes(symbol), `${id} lists ${symbol}`);
    assert.match(words, /made-up sample/);
  }
  assert.equal((later.match(/No preview yet/g) || []).length, 3);
  assert.match(page, /These signals are not available yet\. The samples use invented figures\./);
});

test('the Engine link is the header\'s own, which asks the database first', () => {
  assert.ok(!/panel\.html/.test(shown), 'the page writes a link to the Engine page itself');
  assert.match(page, /\.site-header \.sh-links \.sh-engine::after/, 'the lock is drawn on the header\'s Engine link');
  const header = read('assets/site-header.js');
  assert.match(header, /role = await desk\.panelRole\(\)/);
  assert.match(header, /if \(email && listed\) links\.append\(link\(ENGINE\)\)/);
});

test('the API page says two keys per account, one for a program and one for a web page', () => {
  const api = read('quantitative-signals/api-documentation.html');
  assert.match(api, /<h3>Two keys per account<\/h3>/);
  assert.match(api, /There is not one key per signal/);
  assert.match(api, /No key is issued today\./);
  assert.match(api, /Not open yet/);
});

// The gate's request, its headers and each refusal it gives, as its worker.js on the workspace's main answers them
// (signalshopper-site/_keys-gate there). A change to the gate's answers is a change to these words, for the owner.
test('the API page gives the gate\'s request, its two headers, and each refusal by its status and reason', () => {
  const api = read('quantitative-signals/api-documentation.html');
  assert.match(api, /<pre>GET \/\{provider\}\/\{file\}<\/pre>/);
  assert.match(api, /<pre>Authorization: Bearer YOUR_PROGRAM_KEY<\/pre>/);
  assert.match(api, /<pre>SignalShopper-Page-Key: YOUR_PAGE_KEY<\/pre>/);
  const table = api.slice(api.indexOf('<h2>Error Codes</h2>'), api.indexOf('<h2>Need Help?</h2>'));
  const rows = [...table.matchAll(/<td>(\d{3})<\/td>\s*<td><code>([a-z-]+)<\/code><\/td>/g)].map(([, status, reason]) => `${status} ${reason}`);
  assert.deepEqual(rows, ['400 key-in-address', '400 two-keys', '401 no-key', '401 wrong-key', '401 ended', '403 from-a-page', '403 address',
    '403 not-covered', '404 no-such-request', '404 no-file', '405 get-only', '429 over-the-limit', '429 over-the-day', '503 not-answered']);
  // The gate never answers the old draft's calls, nor 500.
  assert.doesNotMatch(api, /signals\/latest|signals\/history|<td>500<\/td>/);
});

test('the API page marks any example answer that shows figures as sample data', () => {
  const api = read('quantitative-signals/api-documentation.html');
  const answers = api.split('<h4>Example Response').slice(1);
  assert.ok(answers.length > 0, 'the page has an example answer');
  for (const answer of answers) {
    // The example's own part of the page: up to the next heading or the end of its section.
    const own = answer.slice(0, Math.min(...['<h3>', '<h4>', '</div>'].map((tag) => answer.indexOf(tag)).filter((at) => at >= 0)));
    if (!own.includes('<pre>')) continue; // an answer described in words shows no figure
    const lead = own.slice(0, own.indexOf('<pre>'));
    assert.match(lead, /<span class="sample">Sample data<\/span>/, 'the example answer carries the mark');
    assert.match(lead, /Every figure in this answer is invented/, 'and says so in words, before the figures');
  }
});

test('signing in from the front page lands on My Signals', () => {
  const header = read('assets/site-header.js');
  const my = header.match(/id: 'my', text: 'My Signals', href: '([^']+)'/);
  assert.ok(my, 'the header has a My Signals link');
  assert.ok(header.includes(`const AFTER_HOME = '${my[1]}';`), 'the front page\'s sign-in leads to that same page');
  assert.match(header, /current === 'home' \? AFTER_HOME : location\.pathname \+ location\.search \+ location\.hash/, 'and every other page still comes back to itself');
});

test('the sign-in page leads to My Signals, and says what signing in gives there', async () => {
  const { AFTER, wayBack } = await import(`data:text/javascript;base64,${Buffer.from(read('assets/sign-in-way-back.js')).toString('base64')}`);
  const my = '/quantitative-signals/index.html';
  const here = { origin: 'https://signalshopper.com', pathname: '/sign-in.html' };
  assert.equal(AFTER, my);
  assert.equal(wayBack({}, here), my, 'from nowhere');
  assert.equal(wayBack({ referrer: 'https://signalshopper.com/' }, here), my, 'from the front page');
  assert.equal(wayBack({ asked: '/quantitative-signals/symbol.html?symbol=SPY' }, here), '/quantitative-signals/symbol.html?symbol=SPY', 'a page that is named is still gone back to');
  assert.equal(wayBack({ referrer: 'https://signalshopper.com/quantitative-signals/live.html' }, here), '/quantitative-signals/live.html', 'and so is the page the person came from');
  assert.equal(wayBack({ asked: 'https://elsewhere.example/a' }, here), my, 'an address off this site is not followed');

  const signIn = read('sign-in.html');
  assert.ok(signIn.includes(`<a class="btn first" href="${my}">Go to My Signals</a>`), 'a signed-in person is offered My Signals first');
  const gives = signIn.match(/<p id="gives"[^>]*>([\s\S]*?)<\/p>/)[1];
  assert.ok(gives.includes(`<a href="${my}">My Signals</a>`), 'the line names My Signals');
  assert.match(gives, /Providers<\/a> and Symbols pages/, 'and still names Providers and Symbols');
});
