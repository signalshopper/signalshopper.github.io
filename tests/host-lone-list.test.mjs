// The page for providers: three samples have a chart and no heat map, and the Ranked list then stands alone in
// its row. On a wide screen it goes across the row with both sides next to each other; on a narrow one it stays
// one list with its switch.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { listPlace, TWO_TO_A_ROW } from '../assets/host-preview.mjs';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const host = read('host/index.html');
const css = read('assets/publisher.css');

test('alone on a wide screen the list goes across the row and shows both sides', () => {
  for (const side of ['buy', 'sell', 'both', null, 'anything']) {
    assert.deepEqual(listPlace({ alone: true, roomy: true, side }), { across: true, side: 'both' });
  }
});

test('beside a heat map the list keeps its half and one side, and the reader\'s own choice of side', () => {
  assert.deepEqual(listPlace({ alone: false, roomy: true, side: 'buy' }), { across: false, side: 'buy' });
  assert.deepEqual(listPlace({ alone: false, roomy: true, side: 'sell' }), { across: false, side: 'sell' });
  assert.deepEqual(listPlace({ alone: false, roomy: false, side: 'sell' }), { across: false, side: 'sell' });
});

test('anything that is no side is read as the first side', () => {
  assert.deepEqual(listPlace({ alone: false, roomy: true, side: 'both' }), { across: false, side: 'buy' });
  assert.deepEqual(listPlace({ alone: false, roomy: true, side: null }), { across: false, side: 'buy' });
});

test('alone on a narrow screen the list stays one list: two would only make the card twice as long', () => {
  assert.deepEqual(listPlace({ alone: true, roomy: false, side: 'buy' }), { across: false, side: 'buy' });
  assert.deepEqual(listPlace({ alone: true, roomy: false, side: 'sell' }), { across: false, side: 'sell' });
  assert.deepEqual(listPlace({ alone: true, roomy: false, side: 'both' }), { across: false, side: 'buy' });
});

test('"wide enough" is the width from which the style sheet puts two cards to a row', () => {
  assert.equal(TWO_TO_A_ROW, '(min-width: 861px)');
  assert.match(css, /@media \(max-width: 860px\) \{\s*\.grid3, \.grid2, \.preview \{ grid-template-columns: minmax\(0, 1fr\); \}/);
  assert.match(css, /\.preview \.wide \{ grid-column: 1 \/ -1; \}/);
});

test('the page asks the rule each time a sample is picked and each time the screen crosses that width', () => {
  assert.match(host, /import \{ listPlace, TWO_TO_A_ROW \} from '\/assets\/host-preview\.mjs';/);
  assert.match(host, /<div class="card" id="demo-top10-card">/);
  assert.match(host, /const roomy = matchMedia\(TWO_TO_A_ROW\);/);
  assert.match(host, /roomy\.addEventListener\('change', placeList\);/);
  // The side the reader last chose is what the rule is asked with, so a choice of sells comes back after both sides were shown.
  assert.match(host, /if \(now === 'buy' \|\| now === 'sell'\) chosen = now;\s*const place = listPlace\(\{ alone: \$\('demo-heatmap-card'\)\.hidden, roomy: roomy\.matches, side: chosen \}\);/);
  const picked = host.split("button.addEventListener('click', () => {")[1].split('});')[0];
  assert.match(picked, /\$\('demo-heatmap-card'\)\.hidden = Boolean\(chart\);[\s\S]*placeList\(\);\s*$/, 'after the heat map card is shown or hidden');
  // The three samples with no heat map are the three with a chart of their own.
  const charts = [...host.matchAll(/data-chart="([^"]+)"/g)].map(match => match[1]);
  assert.deepEqual(charts, ['zones', 'trades', 'health']);
});
