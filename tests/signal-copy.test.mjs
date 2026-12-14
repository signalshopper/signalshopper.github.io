import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const read = (file) => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const json = (file) => JSON.parse(read(file));
const moduleAt = (file) => import('data:text/javascript,' + encodeURIComponent(read(file)));
const { kindName } = await moduleAt('signals/src/kinds.js');
const { DELIVERY_SIGNALS } = await moduleAt('signals/src/deliveries.js');
const { KINDS } = await moduleAt('assets/try-data.js');
const providers = json('signals/providers.json').providers;

test('the same two reader names follow the original feed, account and delivery identifiers', () => {
  for (const [key, id, title] of [
    ['trades', 'normalized-profit', 'Historical Trade Performance'],
    ['health', 'symbol-health', 'Model Health'],
  ]) {
    const display = kindName(key);
    assert.equal(display.toLowerCase(), title.toLowerCase());
    assert.equal(DELIVERY_SIGNALS[id].title, title);
    assert.equal(KINDS.find((kind) => kind.id === key).name, title);
    assert.ok(read('quantitative-signals/index.html').split('data-card="' + id + '"')[1].split('</h2>')[0].includes(title));
    assert.ok(read('quantitative-signals/store.html').includes(title));
    assert.ok(read('signals/src/page-states.js').includes(key + ": '" + display + "'"));
    assert.ok(read('host/index.html').includes('>' + display + '</button>'));
    assert.equal(providers.find((provider) => provider.id === 'demo-' + id).kind, display);
  }
});

test('demo descriptions agree in the provider list and the individual feeds', () => {
  for (const id of ['dealer-gamma', 'probability-zones', 'normalized-profit', 'symbol-health', 'expected-move']) {
    const item = providers.find((provider) => provider.id === 'demo-' + id);
    const manifest = json('signals/providers/' + item.id + '/provider.json');
    assert.equal(item.name, manifest.name);
    assert.equal(item.description, manifest.description);
    assert.match(item.description, /invented numbers/i);
  }
});

test('every sample Dealer Gamma chart explains both possible hedging effects', () => {
  const folder = 'signals/providers/demo-dealer-gamma/';
  const files = readdirSync(new URL('../' + folder, import.meta.url));
  const demo = providers.find(({ id }) => id === 'demo-dealer-gamma');
  for (const symbol of demo.symbols) {
    for (const view of ['profile', 'grid']) {
      const file = view + '-' + symbol + '.json';
      assert.ok(files.includes(file));
      const { legend } = json(folder + file);
      assert.match(legend.positive, /hedging may slow/i);
      assert.match(legend.negative, /hedging may amplify/i);
    }
  }
  assert.match(json(folder + 'ranked-buy.json').meaning, /may slow/);
  assert.match(json(folder + 'ranked-sell.json').meaning, /may amplify/);
});
