import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const store = read('quantitative-signals/store.html');
const host = read('host/index.html');
const providers = JSON.parse(read('signals/providers.json')).providers;

test('the four pages share navigation and load their page styles after the common theme', () => {
  for (const [route, current, css] of [
    ['quantitative-signals/live.html', 'live', 'research'],
    ['quantitative-signals/symbol.html', 'symbols', 'research'],
    ['quantitative-signals/store.html', 'store', 'store'],
    ['host/index.html', 'host', 'publisher'],
  ]) {
    const html = read(route);
    assert.ok(html.includes('data-site-header data-current="' + current + '"'));
    assert.equal((html.match(/<h1>/g) || []).length, 1);
    const shared = html.indexOf('/assets/inside.css');
    assert.ok(shared > 0 && shared < html.indexOf('/assets/' + css + '.css'));
    assert.ok(read('assets/' + css + '.css').length);
  }
});

test('each Store choice opens the corresponding trial with a real sample link for the displayed chart', () => {
  const buttons = [...store.matchAll(/<button[^>]*aria-controls="([^"]+)"[^>]*>([^<]+)<\/button>/g)];
  assert.deepEqual(buttons.map(match => match[2]), ['Pricing Engine', 'Dealer Gamma', 'Probability Zones', 'Volatility Pack']);
  const keys = { heatmap: 'grid', profile: 'profile', zones: 'zones', moves: 'moves' };
  for (const [,id,label] of buttons) {
    const article = store.split('<article class="feature" id="' + id + '">')[1].split('</article>')[0];
    assert.ok(article.includes('data-trial="evaluation" data-trial-signal="' + label + '"'));
    assert.match(article, /Sample data/);
    const [,tag,provider,symbol] = article.match(/<template><signal-(\w+) provider="([^"]+)" symbol="([^"]+)"/);
    const source = providers.find(item => item.id === provider);
    assert.equal(source.sample, true);
    assert.ok(source.symbols.includes(symbol));
    const file = source[keys[tag]].replace('{symbol}', symbol);
    assert.equal(JSON.parse(read('signals/' + file)).symbol, symbol);
    assert.ok(article.includes('live.html?provider=' + provider + '&amp;symbol=' + symbol));
  }
});

test('the provider checker starts with a public example and offers only sample feeds in the preview', () => {
  assert.equal((host.match(/id="check-form"/g) || []).length, 1);
  assert.ok(host.indexOf('id="check-form"') < host.indexOf('id="preview"'));
  assert.match(host, /href="\/signals\/providers\/demo-made-up\/provider.json" id="sample-link"/);
  const feeds = [...host.matchAll(/data-provider="([^"]+)" data-symbol="([^"]+)"/g)];
  assert.equal(feeds.length, 7);
  for (const [, id, symbol] of feeds) {
    const feed = providers.find(entry => entry.id === id);
    assert.equal(feed.sample, true);
    assert.ok(feed.symbols.includes(symbol));
  }
});
