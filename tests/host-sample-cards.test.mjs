// The page for providers shows sample cards. Every number in them is invented, so every card says so beside its
// own heading: a picture of one card, cut from the page, still carries the mark.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const host = read('host/index.html');
const css = read('assets/publisher.css');
const MARK = '<span class="example-label">Sample data · Invented numbers</span>';

// The sample cards: everything between the preview's opening and the link under it.
const preview = host.split('<div class="preview">')[1].split('<p class="caption">')[0];
const cards = preview.split('<div class="card').slice(1);

test('every sample card says beside its own heading that its numbers are invented', () => {
  assert.equal(cards.length, 6, 'the six cards: four charts, the list and the heat map');
  for (const card of cards) {
    const heading = card.match(/<h3>(.*?)<\/h3>/s)?.[1] ?? '';
    assert.ok(heading.endsWith(' ' + MARK), 'the heading ends with the mark: ' + heading);
    assert.equal(card.split(MARK).length - 1, 1, 'and the card carries it once');
  }
});

test('every sample card is drawn from a provider whose folder says it is a demo', () => {
  const named = [...host.matchAll(/data-provider="([^"]+)"/g)].map(match => match[1])
    .concat([...preview.matchAll(/ provider="([^"]+)"/g)].map(match => match[1]));
  assert.ok(named.length >= 9);
  for (const id of named) assert.match(id, /^demo-/, id + ' is a demo provider');
  const listed = JSON.parse(read('signals/providers.json')).providers;
  for (const id of new Set(named)) {
    assert.equal(listed.find(provider => provider.id === id)?.sample, true, id + ' is marked as a sample in the list');
  }
});

test('the mark beside "Preview" steps aside only where the row of buttons shows, and each card keeps its own', () => {
  assert.match(host, /<h2>Preview<\/h2>\s*<span class="example-label">Sample data<\/span>/);
  assert.match(css, /@media \(min-width: 901px\) \{\s*\.preview-title \.example-label \{ display: none; \}\s*\}/);
  assert.doesNotMatch(css, /\.preview \.card[^{]*\.example-label[^{]*\{[^}]*display:\s*none/);
});

test('the sample list shows every row it is given, with its prices, and the card is its frame', () => {
  const list = preview.match(/<signal-top10[^>]*>/)[0];
  assert.doesNotMatch(list, /\blimit=/, 'no limit: the view shows ten');
  assert.doesNotMatch(list, /\bcompact\b/, 'not the small form, which leaves the prices out');
  assert.match(list, /\bheaded\b/, 'the card heads it, so the view says its kind no second time');
  assert.match(css, /\.preview signal-top10 \{ border: 0; border-radius: 0; padding: 0; background: transparent; \}/);
});
