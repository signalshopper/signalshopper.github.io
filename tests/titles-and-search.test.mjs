// The words a search result and a browser's tab show for each page, and the pages kept out of search.
//   node --test tests/
//
// The owner chose these words on 20 December 2026, from the proposal for the site in search and in shared
// links: the home page's title A, and the recommended title and description of each other page. A change to
// one of them is a change of the owner's words, so it changes this file too.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const read = (path) => readFileSync(new URL(path, root), 'utf8');

/** Each page's title, and its description, word for word. */
const WORDS = {
  'index.html': {
    title: 'SignalShopper | Option signals for trading desks',
    description: 'Explore option pricing gaps with the Top 10 and an interactive heat map. Compare SignalShopper’s four signals and request a 30-day trial for your desk.',
  },
  'quantitative-signals/store.html': {
    title: 'The Store: four option signals | SignalShopper',
    description: 'Four signals to compare: Pricing Engine, Dealer Gamma, Probability Zones and Volatility Pack. Charts use sample data. One desk can ask for a free 30-day trial.',
  },
  'quantitative-signals/live.html': {
    title: 'Providers: what each provider publishes | SignalShopper',
    description: 'Pick a provider and a symbol to see its Top 10 and heat map. SignalShopper shows what each provider publishes. Sample data is for demonstration only.',
  },
  'quantitative-signals/symbol.html': {
    title: 'Symbols: every view of one symbol | SignalShopper',
    description: 'Pick a symbol to see every view the listed providers have of it on one page. Sample data is marked, and is for demonstration only.',
  },
  'quantitative-signals/try.html': {
    title: 'Try it with test data | SignalShopper',
    description: 'Pick symbols and see what your SignalShopper page could look like, with test data made on your screen.',
  },
  'host/index.html': {
    title: 'For providers: host your signals | SignalShopper',
    description: 'Publish a ranked list, a heat map, or a curve by price level on SignalShopper. Keep the data on your server and check a public feed in your browser.',
  },
  'game/index.html': {
    title: 'Beat the Model | SignalShopper',
    description: 'Press left or right as randomly as you can while a small model bets on your next move. Play money only.',
  },
  // The agreement page's words wait for the lawyer, so they are as they were: its title, and no description.
  'quantitative-signals/signals-agreement.html': { title: 'Signals agreement · SignalShopper', description: null },
};

/** Pages for everybody that a search engine is asked to leave out: the notes' three pages and the old API page. */
const OUT_OF_SEARCH = [
  'qualitative-signals/index.html',
  'qualitative-signals/wordmap.html',
  'qualitative-signals/messages/FW__Premarket_Trading_Notes__Thursday,_January_23.html',
  'quantitative-signals/api-documentation.html',
];

/** A page's head: its titles, its descriptions and its robots lines, whichever order a tag's attributes come in. */
function head(path) {
  const html = read(path);
  const inside = html.slice(html.search(/<head[\s>]/i), html.search(/<\/head>/i));
  const metas = [...inside.matchAll(/<meta\b([^>]*)>/gi)].map(([, rest]) =>
    Object.fromEntries([...rest.matchAll(/([\w:-]+)\s*=\s*"([^"]*)"/g)].map(([, key, value]) => [key.toLowerCase(), value])));
  return {
    titles: [...inside.matchAll(/<title[^>]*>([^<]*)<\/title>/gi)].map((match) => match[1]),
    descriptions: metas.filter((meta) => meta.name === 'description').map((meta) => meta.content),
    robots: metas.filter((meta) => meta.name === 'robots').map((meta) => meta.content),
  };
}

test('each page has its title and its description, word for word, once', () => {
  for (const [path, words] of Object.entries(WORDS)) {
    const page = head(path);
    assert.deepEqual(page.titles, [words.title], `${path}: its title`);
    assert.deepEqual(page.descriptions, words.description === null ? [] : [words.description], `${path}: its description`);
    assert.deepEqual(page.robots, [], `${path} is for search, so it has no robots line`);
  }
});

test('the titles put the page first and the name last, and no two are the same', () => {
  const titles = Object.entries(WORDS).filter(([path]) => path !== 'quantitative-signals/signals-agreement.html').map(([, words]) => words.title);
  for (const title of titles.slice(1)) assert.match(title, / \| SignalShopper$/);
  assert.match(titles[0], /^SignalShopper \| /);
  assert.equal(new Set(titles).size, titles.length);
});

test('the notes pages and the old API page ask a search engine to leave them out, and say nothing else to it', () => {
  for (const path of OUT_OF_SEARCH) assert.deepEqual(head(path).robots, ['noindex'], path);
});

test('the Signal Lab page writes the name as one word', () => {
  for (const path of ['quantitative-signals/lab.html', 'assets/lab-page.js']) {
    assert.doesNotMatch(read(path), /Signal Shopper/, `${path} writes the name as two words`);
  }
  assert.deepEqual(head('quantitative-signals/lab.html').titles, ['Signal Lab · SignalShopper']);
});
