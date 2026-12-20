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

/**
 * A page's head, read as a search engine reads it: its titles, its descriptions, and its lines for a robot, for
 * every engine (name="robots") or for one (name="googlebot", say). A tag's attributes may come in any order, in
 * double quotes, single quotes or none, and a name in any case. "noindex" anywhere in the head, in any case, is
 * noted too, since an engine may read it from a line this reading does not know.
 */
function headOf(html) {
  const inside = html.slice(html.search(/<head[\s>]/i), html.search(/<\/head>/i));
  const metas = [...inside.matchAll(/<meta\b([^>]*)>/gi)].map(([, rest]) =>
    Object.fromEntries([...rest.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g)]
      .map(([, key, double, single, bare]) => [key.toLowerCase(), double ?? single ?? bare])));
  const named = (meta) => (meta.name || '').toLowerCase();
  return {
    titles: [...inside.matchAll(/<title[^>]*>([^<]*)<\/title>/gi)].map((match) => match[1]),
    descriptions: metas.filter((meta) => named(meta) === 'description').map((meta) => meta.content),
    robots: metas.filter((meta) => named(meta) === 'robots' || /bot/.test(named(meta))).map((meta) => meta.content),
    noindex: /noindex/i.test(inside),
  };
}
const head = (path) => headOf(read(path));

/** A page for search has no line for a robot, and no "noindex" anywhere in its head. */
const forSearch = (page) => page.robots.length === 0 && !page.noindex;

test('each page has its title and its description, word for word, once', () => {
  for (const [path, words] of Object.entries(WORDS)) {
    const page = head(path);
    assert.deepEqual(page.titles, [words.title], `${path}: its title`);
    assert.deepEqual(page.descriptions, words.description === null ? [] : [words.description], `${path}: its description`);
    assert.deepEqual(page.robots, [], `${path} is for search, so it has no line for a robot`);
    assert.equal(page.noindex, false, `${path} is for search, so "noindex" is nowhere in its head`);
  }
});

test('a line that keeps a page out of search is seen, in any quotes or case, for every engine or for one', () => {
  const page = (line) => headOf(`<html><head><meta charset="UTF-8"><title>A page</title>${line}</head><body></body></html>`);
  for (const line of [
    '<meta name="robots" content="noindex">',
    "<meta name='robots' content='noindex'>",
    '<meta name="googlebot" content="noindex">',
    '<META NAME="Robots" CONTENT="NoIndex">',
    '<meta content="nofollow, noindex" name="bingbot">',
    '<meta name=robots content=noindex>',
    '<meta name="robots" content="none">',
    "<meta name='googlebot' content='none'>",
  ]) assert.equal(forSearch(page(line)), false, line);
  for (const line of [
    '',
    '<meta name="description" content="A page.">',
    '<meta name="msapplication-config" content="none">',
  ]) assert.equal(forSearch(page(line)), true, line);
  // A line is read as it is written, in whichever quotes, so a page out of search is held to its one line.
  assert.deepEqual(page("<meta name='robots' content='noindex'>").robots, ['noindex']);
  assert.deepEqual(page('<meta name="robots" content="noindex"><meta name="googlebot" content="noindex">').robots, ['noindex', 'noindex']);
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
