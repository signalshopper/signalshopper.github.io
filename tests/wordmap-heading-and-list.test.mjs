// The word map page's heading gives the number of terms its list shows.
//   node --test tests/*.test.mjs
//
// The list under the picture lost two of its 100 entries, and for a while its heading still said 100. The owner
// gave the heading's words for the page, "Top 98 Most Common Terms", on 20 December 2026. These tests hold the
// heading against the list, whatever the number is, and hold the owner's words in the script that writes the page,
// with the number of the terms it lists: the script takes 100, and wrote "Top 98" above them until 21 December 2026
// (plan item word-map-script-says-98-and-takes-100).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const read = (path) => readFileSync(new URL(path, root), 'utf8');

const page = read('qualitative-signals/wordmap.html');

/** The page's headings above a list, as [whole, number]. */
const headings = [...page.matchAll(/<h2>Top (\d+) Most Common Terms<\/h2>/g)];

/** The list's entries, as [term, count], read from the one block that holds them. */
function entries() {
  const block = page.match(/<div class="word-list">\n([\s\S]*?)\n\s*<\/div>\n/);
  assert.ok(block, 'the page has no list');
  const all = [...block[1].matchAll(/<div class="word-item"><span>([^<]+)<\/span><span class="word-count">(\d+)<\/span><\/div>/g)];
  // Nothing but entries is in the block. Lengths are held, so a failure prints numbers and none of the list’s words.
  assert.equal(all.reduce((sum, entry) => sum + entry[0].length, 0), block[1].trim().length, 'the list holds more than its entries');
  return all.map(([, term, count]) => [term, Number(count)]);
}

test('the page has one heading above its list, and it is the page’s only <h2>', () => {
  assert.equal(headings.length, 1);
  assert.equal([...page.matchAll(/<h2[\s>]/g)].length, 1);
});

test('the heading’s number is the number of terms the list shows', () => {
  const list = entries();
  assert.ok(list.length > 0);
  assert.equal(Number(headings[0][1]), list.length);
  assert.equal([...page.matchAll(/class="word-item"/g)].length, list.length);
});

test('each term is listed once, and the list runs from the most common down', () => {
  const list = entries();
  assert.equal(new Set(list.map(([term]) => term)).size, list.length);
  for (let i = 1; i < list.length; i += 1) {
    assert.ok(list[i][1] <= list[i - 1][1], `entry ${i + 1} counts more than the entry before it`);
  }
});

test('the script that writes the page writes the owner’s heading, with the number of terms it lists', () => {
  const script = read('qualitative-signals/generate_wordmap.py');
  const written = [...script.matchAll(/<h2>([^<]*)<\/h2>/g)].map((heading) => heading[1]);
  // The number is that of the very list the script writes under it, and nothing written by hand.
  assert.deepEqual(written, ['Top {len(most_common)} Most Common Terms']);
  const page = script.slice(script.indexOf('def create_wordmap_html(most_common):'));
  assert.match(page, /html_content = f"""/, 'the page is written as an f-string, so the number is filled in');
  assert.match(page, /for word, count in most_common\)\}/, 'the list is written from the same terms');
  assert.doesNotMatch(script, /<h2>Top \d+ /, 'no number is written by hand above the list');
});
