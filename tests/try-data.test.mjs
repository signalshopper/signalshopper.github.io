// The test data of the "Try it" page keeps to its limits and agrees with itself.
//   node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// The site's package.json does not mark its scripts as modules, so the page's module is read as text
// and loaded from that. It imports nothing itself.
const source = readFileSync(new URL('../assets/try-data.js', import.meta.url));
const { LIMITS, KINDS, makeTry, cleanSymbol } = await import(`data:text/javascript;base64,${source.toString('base64')}`);

// A random number generator that gives the same numbers each run, so a failure can be had again.
function seeded(seed) {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}

const NIGHTS = 5000;
const nights = () => { const random = seeded(12); return Array.from({ length: NIGHTS }, () => makeTry('TEST', random)); };
const inside = (value, low, high) => value >= low && value <= high;

test('every figure stays inside its limits', () => {
  for (const night of nights()) {
    assert.ok(inside(night.move.size, LIMITS.move.low, LIMITS.move.high), `move ${night.move.size}`);
    if (night.pricing.listed) {
      assert.ok(Number.isInteger(night.pricing.rank) && inside(night.pricing.rank, LIMITS.pricing.rankLow, LIMITS.pricing.rankHigh), `rank ${night.pricing.rank}`);
      assert.ok(inside(night.pricing.gap, LIMITS.pricing.gapLow, LIMITS.pricing.gapHigh), `gap ${night.pricing.gap}`);
      assert.ok(['buy', 'sell'].includes(night.pricing.side));
    }
    assert.ok(inside(night.gamma.turn, LIMITS.gamma.turnLow, LIMITS.gamma.turnHigh), `turn ${night.gamma.turn}`);
    assert.ok(inside(night.zones.week, LIMITS.zones.weekLow, LIMITS.zones.weekHigh), `week ${night.zones.week}`);
    assert.ok(night.zones.month > night.zones.week, 'the month is wider than the week');
    assert.equal(night.trades.results.length, LIMITS.trades.count);
    for (const result of night.trades.results) {
      assert.ok(result > 0 ? inside(result, LIMITS.trades.gainLow, LIMITS.trades.gainHigh) : inside(-result, LIMITS.trades.lossLow, LIMITS.trades.lossHigh), `trade ${result}`);
    }
    assert.equal(night.health.days.length, LIMITS.health.days);
    for (const day of night.health.days) assert.ok(inside(day, LIMITS.health.low, LIMITS.health.high), `error ${day}`);
  }
});

test('the figures agree with each other', () => {
  for (const night of nights()) {
    // Dealer gamma is negative below the level where it turns and positive above it.
    const atLast = night.gamma.levels.find((level) => level.at === 0).value;
    assert.equal(atLast > 0, night.gamma.positive, 'gamma at the last price has the sign the card names');
    const turnAt = night.gamma.positive ? -night.gamma.turn : night.gamma.turn;
    for (const level of night.gamma.levels) assert.equal(level.value > 0, level.at > turnAt, `gamma at ${level.at}`);
    // The count of winners and the average are worked out from the trades shown.
    assert.equal(night.trades.results.filter((result) => result > 0).length, night.trades.won);
    assert.ok(inside(night.trades.won, LIMITS.trades.wonLow, LIMITS.trades.wonHigh));
    const mean = night.trades.results.reduce((sum, one) => sum + one, 0) / night.trades.results.length;
    assert.ok(Math.abs(mean - night.trades.average) <= 0.5);
    // Healthy or not follows from the last day's figure.
    assert.equal(night.health.inside, night.health.latest < night.health.limit);
    assert.equal(night.health.latest, night.health.days.at(-1));
  }
});

test('the figures are not made to flatter', () => {
  const all = nights();
  const share = (count) => count / all.length;
  const listed = share(all.filter((night) => night.pricing.listed).length);
  const buys = all.filter((night) => night.pricing.listed && night.pricing.side === 'buy').length / all.filter((night) => night.pricing.listed).length;
  const unhealthy = share(all.filter((night) => !night.health.inside).length);
  const up = share(all.filter((night) => night.move.up).length);
  const losing = share(all.filter((night) => night.trades.average < 0).length);
  assert.ok(inside(listed, 0.36, 0.44), `on the list ${listed}`);
  assert.ok(inside(buys, 0.45, 0.55), `buys ${buys}`);
  assert.ok(inside(up, 0.46, 0.54), `up ${up}`);
  assert.ok(inside(unhealthy, 0.08, 0.2), `outside its range ${unhealthy}`);
  assert.ok(inside(losing, 0.2, 0.6), `nights whose trades lost on average ${losing}`);
});

test('two presses give different figures', () => {
  const random = seeded(3);
  assert.notDeepEqual(makeTry('TEST', random), makeTry('TEST', random));
});

test('each kind names its limits', () => {
  assert.deepEqual(KINDS.map((kind) => kind.id), ['pricing', 'gamma', 'zones', 'trades', 'health']);
  for (const kind of KINDS) assert.ok(kind.name && kind.limits.length > 20);
});

test('a typed symbol is cleaned, and anything else is refused', () => {
  assert.equal(cleanSymbol(' msft '), 'MSFT');
  assert.equal(cleanSymbol('brk.b'), 'BRK.B');
  for (const bad of ['', '1ABC', 'TOOLONGX', '<b>', 'A B', 'A-B', null, undefined]) assert.equal(cleanSymbol(bad), '', String(bad));
});
