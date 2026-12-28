// The Engine page's card "Market data" when a symbol is missing from a run, drawn from this folder's own copy of the panel's files.
// The page is written and tested in the engine; this holds the copy to two things a reader found wrong on 28 December 2026: the one
// red figure on the card was the count of symbols that were read, and the ending of "A bad file" could be read as the whole night's figures.
//
// Every name, count and time here is invented. Nothing here uses a network.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { view } from '../signals/src/panel/judge.mjs';

const rules = JSON.parse(readFileSync(new URL('../signals/src/panel/rules.json', import.meta.url), 'utf8'));
const NOW = new Date('2026-12-28T16:00:00Z');
const NAMES = ['AAA', 'BBB', 'CCC'];

// A finished run of three invented symbols. `counts` go to Market data, and `read` are the symbols it has.
function drawn(counts = {}, read = NAMES) {
  const stages = rules.line.filter((part) => part.reports).map((part) => ({ key: part.key, label: part.label, state: 'done', started: '2026-12-28T15:50:00Z',
    finished: '2026-12-28T15:55:00Z', seconds: 20, symbols: part.key === 'source' ? read : NAMES, newest: '2026-12-24', warnings: 0, error: null,
    counts: { bars: 9000, calibrations: 3, fits: 3, contracts: 300, expiriesRefused: 0, recordExpiriesRefused: 0, files: 21, listed: 9, trades: 9, ...(part.key === 'source' ? counts : {}) } }));
  const document = { format: 'signalshopper.status/1', updated: '2026-12-28T15:59:00Z', provider: { id: 'made-up', name: 'Made up' }, files: [],
    run: { id: 'one', state: 'finished', started: '2026-12-28T15:50:00Z', finished: '2026-12-28T15:59:00Z', seconds: 540, asOf: '2026-12-28T15:49:00Z',
           madeUp: false, workers: 2, settings: { data: 'out/data-made', reference: 'WIDE' }, error: null },
    stages, symbols: NAMES.map((symbol) => ({ symbol, contracts: 100, expiries: 4, expiriesRefused: 0 })), warnings: { count: 0, latest: [] } };
  const seen = view(rules, document, [], NOW);
  return { ...seen, source: seen.line.find((part) => part.key === 'source') };
}

test('no light about a missing symbol colours the count of symbols that were read', () => {
  for (const [word, seen, says] of [['A bad file', drawn({ symbolsNotRead: 2 }), /cannot be read: 2\. /],
                                    ['Symbols missed', drawn({}, NAMES.slice(1)), /^The run finished, and 1 of its 3 symbols /]]) {
    assert.deepEqual([seen.source.light, seen.source.word], ['stopped', word]);
    assert.match(seen.source.say, says); // the count behind the light is in the sentence
    assert.deepEqual(seen.source.rows.filter((row) => row.marked).map((row) => row.label), [], `${word}: no row is coloured`);
  }
});

test('"A bad file" says that it is the symbol whose figures are missing, on the card, pressed and at the top of the page', () => {
  const ending = 'each stays out until its file is mended, and a night sent without a symbol shows no figures for that symbol.';
  const seen = drawn({ symbolsNotRead: 2 });
  for (const words of [seen.source.say, seen.source.because, seen.verdict.because]) assert.ok(words.endsWith(ending), words);
});
