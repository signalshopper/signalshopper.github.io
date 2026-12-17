import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
const path = (file) => new URL('../' + file, import.meta.url);
const read = (file) => readFileSync(path(file), 'utf8');
const page = read('index.html');
const source = read('assets/home-example.js');
const { example, expiries } = await import('data:text/javascript,' + encodeURIComponent(source));

test('each side ranks ten distinct sample contracts and locates them on the same heat map', () => {
  for (const side of [1, -1]) {
    let previous = Infinity;
    const symbols = new Set();
    for (let i = 0; i < 10; i++) {
      const pick = example(i, side);
      symbols.add(pick.symbol);
      const ranked = pick.quote(pick.row, pick.col);
      assert.ok(ranked.pct * side > 0 && ranked.pct * side < previous);
      previous = ranked.pct * side;
      assert.ok(pick.row >= 0 && pick.row < 0); // Broken on purpose, to see the check fail. Never merge.
      assert.equal(ranked.expiry, expiries[pick.col]);
      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < expiries.length; c++) {
          const q = pick.quote(r, c);
          assert.equal(q.strike, ranked.strike + 5 * (pick.row - r));
          assert.equal(q.expiry, expiries[c]);
          assert.ok(q.m > 0 && q.model > 0);
          assert.equal(q.pct, Math.round((100 * (q.model - q.m)) / q.m));
          assert.ok(q.pct * side <= previous);
        }
      }
    }
    assert.equal(symbols.size, 10);
  }
});

test('the sample has no account, feed or storage dependency', () => {
  const code = read('assets/home.js');
  assert.match(page, /Sample data/);
  assert.match(page, /Fictional prices/);
  assert.doesNotMatch(
    source + code,
    /\b(?:fetch|localStorage|sessionStorage|XMLHttpRequest|createDesk)\b|\/signals\/providers/,
  );
  assert.deepEqual(
    [...code.matchAll(/from\s+['"]([^'"]+)['"]/g)].map((m) => m[1]),
    ['./home-example.js'],
  );
});

test('homepage retains existing section anchors, pricing and the shared request and account paths', () => {
  const ids = [...page.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(new Set(ids).size, ids.length);
  for (const id of ['signals', 'pricing', 'professionals', 'samples', 'contact', 'trial', 'ranked'])
    assert.ok(ids.includes(id), id);
  for (const match of page.matchAll(/(?:href|src)="([^"]+)"/g)) {
    const link = match[1];
    if (link.startsWith('#')) assert.ok(ids.includes(link.slice(1)), link);
    if (link.startsWith('/')) assert.ok(existsSync(path(link.slice(1).split('?')[0])), link);
  }
  assert.match(page, /data-site-header/);
  assert.match(page, /data-trial-inline/);
  assert.match(page, /src="\/assets\/trial-request.js"/);
  const plans = page.slice(page.indexOf('id="pricing"'), page.indexOf('id="trial"'));
  assert.deepEqual(
    [...plans.matchAll(/data-trial="(\w+)"/g)].map((m) => m[1]),
    ['evaluation', 'single', 'full', 'firm'],
  );
  assert.match(plans, /\$24,000/);
  assert.match(plans, /\$60,000/);
});
