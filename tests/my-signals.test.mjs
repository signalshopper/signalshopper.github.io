// The My Signals page: who is shown what, and what the page no longer holds.
//   node --test tests/
//
// A visitor who is not signed in is shown sample providers and is asked to sign in. Nothing on the page is
// pointed at SignalShopper's own provider for them, so nothing is asked of the database. A signed-in reader
// is shown SignalShopper's own provider, with the symbols of the run it shows.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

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

const API = 'quantitative-signals/api-documentation.html';
// The API page's words from "Getting Started" to the last refusal, in order: the lines the owner is asked to say yes to (plan item
// keys-api-page-words). A line changed on the page and not here is red, so the page is published in the words that were approved.
// A row of the table is written with " | " between its cells.
const API_WORDS = [
  'Getting Started',
  'When it opens, the SignalShopper API will let a program read the quantitative signals your licence covers. No key is issued today.',
  'Two keys per account',
  "An account will have up to two keys: one for a program, and one for a web page. A program's key will begin with ssprog_, and a page's key with sspage_.",
  'Each key will open what its account may read on this site. There will not be one key per signal: a request will say which file it wants.',
  'Base URL',
  'All API requests will go to:',
  'https://api.signalshopper.com/v1',
  'Authentication',
  'A program will send its key in this header:',
  'Authorization: Bearer YOUR_PROGRAM_KEY',
  "A web page will send its key in a header of its own. The browser will add the page's web address itself.",
  'SignalShopper-Page-Key: YOUR_PAGE_KEY',
  "A page's key will work only on the web addresses listed for it. A program's key sent from a web page will be refused.",
  'Never put a key in a web address. A request with a key there will be refused, and the key will not be used.',
  'Endpoints',
  'Get a file',
  "Signals are published as files, by provider and file name. They are the files this site's pages read: for example ranked-buy.json, or grid-SPY.json for one symbol.",
  'A request will name the provider and the file:',
  'GET /{provider}/{file}',
  'Example Request:',
  'curl "https://api.signalshopper.com/v1/{provider}/ranked-buy.json" \\ -H "Authorization: Bearer YOUR_PROGRAM_KEY"',
  'Example Response:',
  'The answer will be the file itself, as it was published, in JSON. The Provider API gives each format: ranked-buy.json is a Ranked list, and grid-SPY.json is a Grid.',
  'Use GET. Each request will be answered with the latest file the provider has published.',
  'Samples',
  'The sample providers on this site need no key. Their files are open on the site, and they are not counted.',
  'Rate Limits',
  "A program's key will have these limits:",
  '60 requests per minute',
  '1000 requests per day',
  'A day will start at midnight UTC. Every request that reaches your account will count towards the day, a refused one too.',
  'The count for a minute will be close to 60, not exact.',
  "No limit is set yet for a page's key.",
  "Over a limit, you'll receive a 429 Too Many Requests response. Its Retry-After header will say how many seconds to wait.",
  'What will be counted',
  'Each request made with one of your keys will be counted for your account: each file sent, and each refusal, by its reason.',
  'A request refused before a key of yours is found will not be counted. The table below says which.',
  'The count will hold nothing about a visitor to your web page: no internet address, no cookie, no browser.',
  'Error Codes',
  'A refusal will be JSON with a reason, for example:',
  '{"reason": "over-the-day"}',
  'These will be the reasons:',
  'Status | Reason | Counted',
  '400 | key-in-address A key was put in the web address. It was not used. Send it in a header. | No',
  '400 | two-keys Both key headers were sent. Send one key. | No',
  '401 | no-key No key was sent. | No',
  '401 | wrong-key The key is not one we know. | No',
  "401 | ended The key was ended or replaced. Use your account's new key. | Yes",
  "403 | from-a-page A program's key was sent from a web page. Replace that key, and use a page's key on web pages. | Yes",
  "403 | address A page's key was sent from a web address it does not list. | Yes",
  '403 | not-covered Your account does not cover this file. | Yes',
  '404 | no-such-request The address is not /v1/{provider}/{file}, or that provider is not offered. | No',
  "404 | no-file The provider's latest files have none of that name. | Yes",
  '405 | get-only The request did not use GET. | No',
  "429 | over-the-limit Over the minute's limit. Wait 60 seconds. | No",
  "429 | over-the-day Over the day's limit. Wait as long as Retry-After says: most often until midnight UTC. | Yes",
  '503 | not-answered No answer could be had just now. Try again later. | Maybe',
];
/** What a reader is shown of a piece of the page, with any space, line end or break as one space. */
const plain = (html) => html.replace(/<br>/g, ' ').replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
/** That part of the page, block by block: its headings, paragraphs, code, list lines and table rows, each as [tag, words]. */
function apiBlocks() {
  const api = read(API);
  const part = api.slice(api.indexOf('<h2>Getting Started</h2>'), api.indexOf('<h2>Need Help?</h2>'));
  return [...part.matchAll(/<(h[2-4]|p|pre|li|tr)\b[^>]*>([\s\S]*?)<\/\1>/g)].map(([, tag, inner]) => [tag, tag === 'tr'
    ? [...inner.matchAll(/<t[hd]\b[^>]*>([\s\S]*?)<\/t[hd]>/g)].map(([, cell]) => plain(cell)).join(' | ') : plain(inner)]);
}

test('the API page says two keys per account, and each of its lines is the one the owner is asked to approve', () => {
  assert.deepEqual(apiBlocks().map(([, words]) => words), API_WORDS);
  // Nothing in that part of the page is outside those lines.
  const part = plain(read(API).split('<h2>Getting Started</h2>')[1].split('<h2>Need Help?</h2>')[0].replace(/<\/(td|th|tr|p|pre|li|h[2-4])>/g, ' '));
  assert.equal(`Getting Started ${part}`, API_WORDS.join(' ').replaceAll(' | ', ' '));
});

test('while the API is not open, the page says what it will do, and in the present only what is true today', () => {
  const api = read(API);
  assert.match(api, /<h2>Not open yet<\/h2>/);
  assert.match(api, /Keys are not available yet\./);
  const today = [
    'No key is issued today.',
    'Never put a key in a web address.',
    'Signals are published as files, by provider and file name.',
    "They are the files this site's pages read: for example ranked-buy.json, or grid-SPY.json for one symbol.",
    'The Provider API gives each format: ranked-buy.json is a Ranked list, and grid-SPY.json is a Grid.',
    'Use GET.',
    'The sample providers on this site need no key.',
    'Their files are open on the site, and they are not counted.',
    "No limit is set yet for a page's key.",
    'The table below says which.',
  ];
  const said = apiBlocks().filter(([tag]) => tag === 'p').flatMap(([, words]) => words.split(/(?<=\.) (?=[A-Z])/));
  assert.ok(said.length > 30, `${said.length} sentences`);
  assert.deepEqual(said.filter((one) => !/\bwill\b|'ll\b/.test(one)), today);
  // The two files named are a sample's, open today, and each format's link leads to its place in the Provider API.
  const docs = read('signals/docs/index.html');
  for (const [file, id, name] of [['ranked-buy.json', 'ranked', 'Ranked list'], ['grid-SPY.json', 'grid', 'Grid']]) {
    assert.ok(api.includes(`<code>${file}</code> is a <a href="/signals/docs/#${id}">${name}</a>`), file);
    assert.match(docs, new RegExp(`<section id="${id}">\\s*<h2>${name}</h2>`));
    assert.ok(listed.some((provider) => provider.sample && existsSync(new URL(`../signals/providers/${provider.id}/${file}`, import.meta.url))), `no sample holds ${file}`);
  }
});

// The gate's request, its headers and each refusal it gives, as its worker.js and README on the workspace's main have them
// (signalshopper-site/_keys-gate there): the status, the reason, and whether it is counted for the account. A change to the
// gate's answers is a change to these words, for the owner.
test('the API page gives the gate\'s request, its two headers, and each refusal by its status, its reason and whether it is counted', () => {
  const api = read(API);
  assert.match(api, /<pre>GET \/\{provider\}\/\{file\}<\/pre>/);
  assert.match(api, /<pre>Authorization: Bearer YOUR_PROGRAM_KEY<\/pre>/);
  assert.match(api, /<pre>SignalShopper-Page-Key: YOUR_PAGE_KEY<\/pre>/);
  const table = api.slice(api.indexOf('<h2>Error Codes</h2>'), api.indexOf('<h2>Need Help?</h2>'));
  const rows = [...table.matchAll(/<td>(\d{3})<\/td>\s*<td><code>([a-z-]+)<\/code><br>[^\n]*<\/td>\s*<td>(\w+)<\/td>/g)].map((row) => row.slice(1).join(' '));
  assert.deepEqual(rows, ['400 key-in-address No', '400 two-keys No', '401 no-key No', '401 wrong-key No', '401 ended Yes', '403 from-a-page Yes',
    '403 address Yes', '403 not-covered Yes', '404 no-such-request No', '404 no-file Yes', '405 get-only No', '429 over-the-limit No',
    '429 over-the-day Yes', '503 not-answered Maybe']);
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
