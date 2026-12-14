// Keep the homepage and Store consistent with the reader API status and pricing model coverage.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const page = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const home = page('index.html');
const store = page('quantitative-signals/store.html');
const words = html => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');

test('both pricing tables describe site access and a pricing trade record', () => {
  for (const html of [home,store]) {
    const copy = words(html);
    assert.match(copy, /30 days/i);
    assert.match(copy, /Pricing Engine.{0,25}trade record/i);
    assert.match(copy, /Access on this site/i);
    assert.doesNotMatch(copy, /API delivery|delivered by API|history to back-test|historical data for backtesting|all histories|every track record|every listed expiry|every listed option/i);
    for (const price of ['$24,000','$60,000']) assert.ok(copy.includes(price));
  }
  assert.match(store,/href="api-documentation.html"/);
  assert.match(page('quantitative-signals/api-documentation.html'), /Not open yet/);
});

test('trial requests keep the same form identifiers and use the same name on each page', () => {
  for (const html of [home,store,page('quantitative-signals/try.html')]) {
    assert.match(html, /data-trial="evaluation"/);
    assert.match(html, /free trial/i);
    assert.doesNotMatch(html, /free plan/i);
    assert.match(html, /src="\/assets\/trial-request.js"/);
  }
  assert.match(page('assets/trial-request.js'), /id: 'evaluation', name: 'Free trial'/);
});

test('the notes archive has a contact path instead of an unconnected email form', () => {
  const archive = page('qualitative-signals/index.html');
  assert.match(archive, /href="\/#contact"/);
  assert.match(home, /id="contact"/);
  assert.doesNotMatch(archive, /<form class="subscription-form"/);
});
