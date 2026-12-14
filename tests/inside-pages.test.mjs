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

test('compact titles lead directly into the page tools', () => {
  for (const [page, title, control] of [
    [read('quantitative-signals/live.html'), 'Providers', 'id="provider"'],
    [read('quantitative-signals/symbol.html'), 'Symbols', 'id="symbol"'],
    [store, 'Store', 'aria-controls="pricing-engine"'],
    [host, 'Check your feed', 'id="check-form"'],
  ]) {
    const start = page.indexOf('<h1>' + title + '</h1>');
    const end = page.indexOf(control, start);
    assert.ok(start >= 0 && end > start, title);
    assert.doesNotMatch(page.slice(start, end), /<p[ >]/);
  }
});

test('each Store example keeps the feature list optional and its trial outside the disclosure', () => {
  const features = store.split('<article class="feature"').slice(1);
  assert.equal(features.length, 4);
  for (const feature of features) {
    const article = feature.split('</article>')[0];
    assert.match(article, /<details>\s*<summary>What’s included<\/summary>[\s\S]+?<\/details>[\s\S]+?data-trial=/);
  }
});
