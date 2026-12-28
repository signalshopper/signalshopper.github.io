// The page for providers (host/index.html): what it says to a provider is said once in the part it belongs to.
//   node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const page = readFileSync(new URL('../host/index.html', import.meta.url), 'utf8');
const part = (id) => page.slice(page.indexOf(`<section id="${id}">`)).split('</section>')[0];
const count = (words) => page.split(words).length - 1;

test('the third step leads to Get listed, and only that part says how', () => {
  const step = part('how').split('<span class="n">3</span>')[1];
  assert.match(step, /<a href="#listed">Get&nbsp;listed&nbsp;→<\/a>/);
  assert.doesNotMatch(step, /ask to be listed|for everyone/);
  assert.match(part('listed'), /To appear in the picker for every visitor, send your provider address to/);
});

test('Where to host starts at what a provider needs there', () => {
  assert.match(part('where'), /<p class="sub">Each visitor's browser asks your address for your data, so anything that can answer/);
  assert.equal(count('never receives your data'), 0);
});

test('what guards a provider stays in sight where it is needed', () => {
  assert.match(page, /then every file it points to\. Nothing is sent to us\./, 'beside the box an address is pasted in');
  assert.equal(count('Your addresses are public.'), 1);
  assert.equal(count('Private and paid feeds are not supported yet.'), 1);
  assert.match(part('faq'), /nothing is copied to us\./);
  assert.match(part('faq'), /readable by anyone who has the address\./);
});
