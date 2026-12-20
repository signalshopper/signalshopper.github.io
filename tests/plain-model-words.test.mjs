// The words of the Store page and of Live Operations that speak of the model, held to the letter.
//
// A customer reads a label, or a plain word, where a model's name or one of its numbers would be. These are the
// sentences that were changed for that. Each is held whole, so a word added to one of them fails here.
//
// This file names nothing that a page may not say: every file of this repository is published, the tests among
// them. Whether any file gives a model away is checked from outside this repository, where the words are kept.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { groups } from '../assets/operations.mjs';

const read = (name) => readFileSync(new URL(`../${name}`, import.meta.url), 'utf8');

const itemsOf = (html) => [...html.matchAll(/<li>([^<]*)<\/li>/g)].map((one) => one[1]);
const plain = (html) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

test('Store page: the Volatility Pack lists two things, and Model Health compares one', () => {
  const page = read('quantitative-signals/store.html');
  const pack = /<article class="feature" id="volatility-pack">([\s\S]*?)<\/article>/.exec(page)[1];
  assert.deepEqual(itemsOf(pack), ['Expected Move for the next trading day', 'Realized volatility from past price changes']);
  const health = /<!-- Model Health -->[\s\S]*?<p class="signal-description">([\s\S]*?)<\/p>/.exec(page)[1];
  assert.equal(plain(health), 'Check whether the model is performing within its usual range for this symbol before relying on a signal. Compare its daily pricing error with the provider’s limits.');
});

test('Live Operations: a run\'s warnings are told in plain words', () => {
  // Invented: one of each kind of warning, on a symbol that does not exist.
  const html = groups({ currentCorrelation: 1, dailyPrior: 1, recordBound: 1, weeklyPair: 1, shortHistory: 1, other: 1, affected: [{ symbol: 'ZZZT', expiry: '2027-01-15' }] });
  const rows = [...html.matchAll(/<li><strong><span>(\d+)<\/span> ([^<]*)<\/strong><div>([^<]*)<\/div><div><b>Operator<\/b> ([^<]*)<\/div><\/li>/g)].map((one) => one.slice(2));
  assert.deepEqual(rows, [
    ['Current pricing', 'ZZZT · 2027-01-15 went unpriced because an estimated input was outside model limits.',
      'Check bid and ask quotes, timestamps and the model’s inputs. Keep model limits in place.'],
    ['Daily history', 'Daily bars end before the run date. The prior close can be normal during trading.',
      'Compare with the last completed session. If a close is still missing after the evening refresh, check the daily source.'],
    ['Historical pricing', 'The model held an input at its limit for past prices.',
      'Check historical inputs on the next rebuild. Ask Quant to review recurring adjustments.'],
    ['Missing snapshots', 'Historical trades omit weeks without both option snapshots.',
      'Check snapshots two weeks and one day before expiry. Restore missing snapshots where authorized. Verify pairs on the next rebuild.'],
    ['Short history', 'Some past weeks lack enough observations to fit the forecast.',
      'Check the required lookback and archive coverage. Verify fewer exclusions after the next rebuild or document the limit.'],
    ['Unclassified', 'The effect of these warnings is unknown.',
      'Find the warnings by run ID in the engine log and identify the affected checks.'],
  ]);
  assert.equal(groups(null), '');
});

test('Live Operations: a saved report says which tests are separate without naming a model', () => {
  const told = /<details class="explain">[\s\S]*?<\/details>/.exec(read('assets/operations.mjs'))[0];
  const sentences = [...told.matchAll(/<p>([^<$]*)<\/p>/g)].map((one) => one[1]);
  assert.deepEqual(sentences, [
    'SignalShopper’s scheduled engine runs test collection and computation. A completed run does not certify fresh inputs or prove delivery.',
    'Separate offline tests cover the fits of two of our models. They have no verified live trial in this report.',
  ]);
});
