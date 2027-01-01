import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { world } from './stand-in-document.mjs';

const scripts = mkdtempSync(join(tmpdir(), 'linked-symbols-'));
const load = (name) => import(pathToFileURL(join(scripts, name)));
cpSync(new URL('../signals/src/', import.meta.url), scripts, { recursive: true });
writeFileSync(join(scripts, 'package.json'), '{"type":"module"}');
const { SignalHeatmap } = await load('signal-heatmap.js');
const { SignalContracts } = await load('signal-contracts.js');
const { contractsWithGrid } = await load('feed.js');
rmSync(scripts, { recursive: true, force: true });

const symbol = 'ZQFMA', expiry = '2027-01-15', asOf = '2026-12-15T21:00:00Z';
const cell = { panel: 'call', row: 105, column: expiry };
const contract = { type: 'call', strike: 105, expiry };
const grid = {
  format: 'signalshopper.grid/1', symbol, asOf, columns: [expiry], rowLabel: 'Strike',
  panels: [{ key: 'call', label: 'Calls', rows: [100, 105], values: [[1], [2]] }],
};
const history = {
  format: 'signalshopper.contracts/1', symbol, asOf,
  contracts: [100, 105].map(strike => ({ ...contract, strike, points: [{ time: '2026-12-14', market: 1, model: 2 }] })),
};

function draw(t, view, feed) {
  const file = view instanceof SignalHeatmap ? 'grid' : 'contracts';
  world.answers[file + '-' + symbol + '.json'] = feed;
  const loaded = new Promise(resolve => view.addEventListener('ss-loaded', () => resolve(view), { once: true }));
  if (view.connected) view.renew();
  else {
    view.setAttribute('src', file + '-{symbol}.json');
    view.setAttribute('symbol', symbol);
    view.connected = true;
    view.connectedCallback();
    t.after(() => { view.connected = false; view.disconnectedCallback(); });
  }
  return loaded;
}

const pressed = map => map.shadowRoot.querySelectorAll('.cell').filter(c => c.getAttribute('aria-pressed') === 'true').length;
for (const other of ['ZQFMZ', 'zqfma']) {
  test(`a pick for ${other} cannot mark ${symbol} or replace its history`, async t => {
    const map = await draw(t, new SignalHeatmap(), grid);
    const chart = await draw(t, new SignalContracts(), history);
    map.highlight({ ...cell, symbol });
    assert.equal(pressed(map), 1);
    map.highlight({ ...cell, symbol: other });
    assert.equal(pressed(map), 0);
    chart.show({ ...contract, symbol: other });
    assert.equal(chart.getAttribute('strike'), null);
  });

  test(`a page for ${symbol} cannot link two feeds even when both return ${other}`, async t => {
    const map = await draw(t, new SignalHeatmap(), { ...grid, symbol: other });
    const chart = await draw(t, new SignalContracts(), { ...history, symbol: other });
    for (const target of [symbol, other]) {
      chart.show({ ...contract, symbol: target });
      assert.equal(chart.getAttribute('strike'), null);
      map.highlight({ ...cell, symbol: target });
      assert.equal(pressed(map), 0);
    }
    for (const view of [map, chart]) {
      const text = view.shadowRoot.querySelector('.symbol-mismatch').textContent;
      assert.ok(text.includes(symbol) && text.includes(other));
    }
  });

  test(`a refresh returning ${other} drops choices for ${symbol} and permits a later retry`, async t => {
    const map = await draw(t, new SignalHeatmap(), grid);
    const chart = await draw(t, new SignalContracts(), history);
    map.highlight({ ...cell, symbol });
    chart.show({ ...contract, symbol });
    assert.equal(chart.getAttribute('strike'), '105');
    await draw(t, map, { ...grid, symbol: other });
    await draw(t, chart, { ...history, symbol: other });
    assert.equal(pressed(map), 0);
    assert.equal(chart.getAttribute('strike'), null);
    await draw(t, map, grid);
    await draw(t, chart, history);
    assert.equal(pressed(map), 0);
    assert.equal(chart.getAttribute('strike'), null);
    map.highlight({ ...cell, symbol });
    chart.show({ ...contract, symbol });
    assert.equal(pressed(map), 1);
    assert.equal(chart.getAttribute('strike'), '105');
  });
}

test('a pending link waits for the returned symbol, standalone coordinates still work', async t => {
  const map = new SignalHeatmap(), chart = new SignalContracts();
  const drawing = draw(t, map, { ...grid, symbol: 'OTHER' });
  const plotting = draw(t, chart, { ...history, symbol: 'OTHER' });
  map.highlight({ ...cell, symbol });
  chart.show({ ...contract, symbol });
  await Promise.all([drawing, plotting]);
  assert.equal(pressed(map), 0);
  assert.equal(chart.getAttribute('strike'), null);
  map.highlight(cell);
  chart.show(contract);
  assert.equal(pressed(map), 1);
  assert.equal(chart.getAttribute('strike'), '105');
});

const priced = { ...grid, panels: [{ ...grid.panels[0], market: [[4], [5]], model: [[6], [7]] }] };
test('the newest point requires the same spelling, without trimming or folding case', () => {
  for (const spelling of [symbol, 'zqfma', 'zQfMa', 'ZQFM.A']) {
    const sent = { ...history, newest: 'grid', symbol: spelling };
    const joined = contractsWithGrid(sent, { ...priced, symbol: spelling });
    assert.equal(joined.contracts[0].points.length, 2);
    assert.equal(joined.symbol, spelling);
  }
  const sent = { ...history, newest: 'grid' };
  for (const other of ['zqfma', 'ZQFMZ', ' ZQFMA', 'ZQFMA ']) {
    assert.equal(contractsWithGrid(sent, { ...priced, symbol: other }), sent);
  }
});

for (const invalid of [undefined, null, '', ' \t ', 42]) {
  test(`two feeds with ${JSON.stringify(invalid)} for a symbol cannot share a price`, () => {
    const sent = { ...history, newest: 'grid', symbol: invalid };
    const source = { ...priced, symbol: invalid };
    if (invalid === undefined) {
      delete sent.symbol;
      delete source.symbol;
    }
    assert.equal(contractsWithGrid(sent, source), sent);
  });
}

test('clearing a broken link is silent, and leaves a later local selection alone', async t => {
  const map = await draw(t, new SignalHeatmap(), grid);
  const chart = await draw(t, new SignalContracts(), history);
  map.highlight({ ...cell, symbol });
  chart.show({ ...contract, symbol });
  map.clearLinkedSelection();
  chart.clearLinkedSelection();
  assert.equal(pressed(map), 0);
  assert.equal(chart.getAttribute('strike'), null);
  for (const view of [map, chart]) assert.equal(view.shadowRoot.querySelector('.read').hasAttribute('aria-live'), false);
  map.highlight(cell);
  chart.show(contract);
  map.clearLinkedSelection();
  chart.clearLinkedSelection();
  assert.equal(pressed(map), 1);
  assert.equal(chart.getAttribute('strike'), '105');
  for (const view of [map, chart]) assert.equal(view.shadowRoot.querySelector('.read').getAttribute('aria-live'), 'polite');
});

test('a pick sent before matching feeds arrive applies to both cards', async t => {
  const map = new SignalHeatmap(), chart = new SignalContracts();
  const drawing = draw(t, map, grid);
  const plotting = draw(t, chart, history);
  map.highlight({ ...cell, symbol });
  chart.show({ ...contract, symbol });
  await Promise.all([drawing, plotting]);
  assert.equal(pressed(map), 1);
  assert.equal(chart.getAttribute('strike'), '105');
});

test('only a mismatched history names its returned symbol when reading a point with the keyboard', async t => {
  const point = async returned => {
    const chart = await draw(t, new SignalContracts(), { ...history, symbol: returned });
    chart.shadowRoot.querySelector('.chart').dispatchEvent({ type: 'keydown', key: 'ArrowLeft', preventDefault() {} });
    return chart.shadowRoot.querySelector('.read').textContent;
  };
  const exact = await point(symbol);
  assert.ok(exact.includes('Market') && !exact.includes(symbol));
  assert.equal(await point('zQfMa'), 'zQfMa, ' + exact);
});

const fromHistory = { fromHistory: true };
for (const [missing, change] of [
  ['strike', { row: 110 }],
  ['expiry', { column: '2027-02-19' }],
  ['panel', { panel: 'put' }],
]) {
  test(`a missing ${missing} clears a history highlight after a refresh without moving focus`, async t => {
    const map = new SignalHeatmap();
    const loading = draw(t, map, grid);
    map.highlight({ ...cell, symbol }, fromHistory);
    await loading;
    await draw(t, map, grid);
    assert.equal(pressed(map), 1);
    const focused = map.shadowRoot.querySelector('.cell');
    focused.focus();
    map.highlight({ ...cell, symbol, ...change }, fromHistory);
    assert.equal(pressed(map), 0);
    assert.ok(map.shadowRoot.activeElement === focused);
    map.highlight({ ...cell, symbol }, fromHistory);
    assert.equal(pressed(map), 1);
  });
}

test('missing history coordinates leave direct picks and independent highlights alone', async t => {
  const map = await draw(t, new SignalHeatmap(), grid);
  const misses = [{ ...cell, symbol, row: 110 }, { ...cell, symbol, panel: 'put' }];
  map.shadowRoot.querySelector('.cell').click();
  assert.equal(pressed(map), 1);
  for (const miss of misses) map.highlight(miss, fromHistory);
  assert.equal(pressed(map), 1);
  for (const target of [cell, { ...cell, symbol }]) {
    map.highlight({ ...cell, symbol }, fromHistory);
    map.highlight(target);
    for (const miss of misses) map.highlight(miss, fromHistory);
    assert.equal(pressed(map), 1);
  }
});

test('an independent request for a missing panel or strike leaves a history highlight alone', async t => {
  const map = await draw(t, new SignalHeatmap(), grid);
  map.highlight({ ...cell, symbol }, fromHistory);
  map.highlight({ ...cell, symbol, panel: 'put' });
  assert.equal(pressed(map), 1);
  map.highlight({ ...cell, symbol, row: 110 });
  assert.equal(pressed(map), 1);
});

for (const [returned, requested] of [[symbol, 'zqfma'], ['zqfma', symbol], [symbol, 'OTHER'], ['OTHER', symbol]]) {
  test(`a history pick for ${requested} leaves local choices on a map returning ${returned}`, async t => {
    const feed = { ...grid, symbol: returned };
    const map = await draw(t, new SignalHeatmap(), feed);
    for (const local of ['direct', 'standalone']) {
      if (local === 'direct') map.shadowRoot.querySelector('.cell').click();
      else map.highlight({ ...cell, row: 100 });
      await draw(t, map, feed);
      const selected = map.shadowRoot.querySelectorAll('.cell').find(c => c.getAttribute('aria-pressed') === 'true');
      assert.ok(selected);
      selected.focus();
      map.highlight({ ...cell, symbol: requested }, fromHistory);
      assert.equal(selected.getAttribute('aria-pressed'), 'true');
      assert.equal(pressed(map), 1);
      assert.ok(map.shadowRoot.activeElement === selected);
    }
  });
}

test('a mismatched history symbol clears a previous history selection silently', async t => {
  const map = await draw(t, new SignalHeatmap(), grid);
  map.highlight({ ...cell, symbol }, fromHistory);
  await draw(t, map, grid);
  assert.equal(pressed(map), 1);
  map.highlight({ ...cell, symbol: 'zqfma' }, fromHistory);
  assert.equal(pressed(map), 0);
  assert.equal(map.shadowRoot.querySelector('.read').hasAttribute('aria-live'), false);
});

for (const panel of ['call', 'put']) {
  const target = { ...cell, panel, symbol };
  const other = { ...target, panel: panel === 'call' ? 'put' : 'call' };
  const feed = value => ({
    ...grid,
    panels: ['call', 'put'].map(key => ({
      ...grid.panels[0], key, label: key === 'call' ? 'Calls' : 'Puts',
      values: [[1], [key === panel ? value : 2]],
    })),
  });

  test(`a null ${panel} clears only the previous history highlight and a zero can be selected on retry`, async t => {
    const map = new SignalHeatmap();
    map.setAttribute('panel', 'all');
    await draw(t, map, feed(null));
    map.highlight(other, fromHistory);
    await draw(t, map, feed(null));
    assert.equal(pressed(map), 1);
    const focused = map.shadowRoot.querySelector('.cell');
    focused.focus();
    map.highlight(target, fromHistory);
    assert.equal(pressed(map), 0);
    assert.ok(map.shadowRoot.activeElement === focused);
    const read = map.shadowRoot.querySelector('.read');
    assert.equal(read.hasAttribute('aria-live'), false);
    await draw(t, map, feed(0));
    assert.equal(pressed(map), 0);
    map.highlight(target, fromHistory);
    assert.equal(pressed(map), 1);
    assert.equal(read.getAttribute('aria-live'), 'polite');
  });

  test(`a queued null ${panel} pick clears silently during a redraw`, async t => {
    const map = new SignalHeatmap();
    map.setAttribute('panel', 'all');
    await draw(t, map, feed(null));
    map.highlight(other, fromHistory);
    assert.equal(pressed(map), 1);
    map.setAttribute('panel', other.panel);
    map.highlight(target, fromHistory);
    await Promise.resolve();
    assert.equal(pressed(map), 0);
    assert.equal(map.shadowRoot.querySelector('.read').hasAttribute('aria-live'), false);
  });

  test(`a selected history ${panel} becoming null on refresh clears silently`, async t => {
    const map = new SignalHeatmap();
    map.setAttribute('panel', 'all');
    const loading = draw(t, map, feed(0));
    map.highlight(target, fromHistory);
    await loading;
    assert.equal(pressed(map), 1);
    await draw(t, map, feed(null));
    assert.equal(pressed(map), 0);
    assert.equal(map.shadowRoot.querySelector('.read').hasAttribute('aria-live'), false);
  });

  test(`a null history ${panel} leaves direct and independent selections in place`, async t => {
    const map = new SignalHeatmap();
    map.setAttribute('panel', 'all');
    await draw(t, map, feed(0));
    for (const local of ['direct', 'standalone', 'symbol']) {
      if (local === 'direct') map.shadowRoot.querySelector('.cell').click();
      else map.highlight(local === 'standalone' ? { ...target, symbol: undefined } : target);
      assert.equal(pressed(map), 1);
      await draw(t, map, feed(null));
      const selected = map.shadowRoot.querySelectorAll('.cell').find(c => c.getAttribute('aria-pressed') === 'true');
      assert.ok(selected);
      selected.focus();
      map.highlight(target, fromHistory);
      assert.ok(map.shadowRoot.activeElement === selected);
      assert.equal(selected.getAttribute('aria-pressed'), 'true');
      await draw(t, map, feed(0));
    }
  });
}
