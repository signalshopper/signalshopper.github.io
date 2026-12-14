import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const page = name => readFileSync(new URL('../' + name, import.meta.url), 'utf8');
const html = page('quantitative-signals/signals-agreement.html');
const copy = html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
const store = page('quantitative-signals/store.html');
const home = page('index.html');

test('the homepage and Store lead to the agreement and readers can return to current prices', () => {
  assert.match(home, /href="\/quantitative-signals\/signals-agreement\.html"/);
  assert.match(store, /href="signals-agreement\.html"/);
  assert.match(html, /href="store\.html"/);
  assert.doesNotMatch(copy, /\$[\d,]+/);
  assert.ok(home.includes(html.match(/href="mailto:[^"]+"/)[0]));
});

test('the agreement describes the same four choices as the Store', () => {
  const plans = [...html.matchAll(/<dt>([^<]+)<\/dt>\s*<dd>([^<]+)<\/dd>/g)];
  assert.equal(plans.length, 4);
  for (const [,name] of plans) assert.ok(store.includes('<h3>' + name + '</h3>'));
  const terms = Object.fromEntries(plans.map(([,name,term]) => [name,term]));
  assert.match(terms['Free trial'], /one desk.*any or all four signals.*30 days.*without a charge/i);
  assert.match(terms['Single signal'], /One desk.*one signal.*one year/);
  assert.match(terms['Full suite'], /One desk.*all four signals.*one year/);
  assert.match(terms['Firm-wide'], /several desks at one firm.*written agreement/i);
});

test('a request incurs no charge and paid terms belong to the written agreement', () => {
  assert.match(copy, /site takes no payment/);
  assert.match(copy, /paid licence starts.*agree to in writing/);
  assert.match(copy, /annually in US dollars per desk/);
  assert.match(copy, /written agreement sets the renewal process.*refund/);
  assert.doesNotMatch(copy, /daily delivery|daily rate|instant generation|one-time charge|personal trading|no refunds|continued use/i);
  assert.match(copy, /may not send them to clients or anyone outside those desks/);
  assert.match(copy, /simulated trades/);
  assert.match(copy, /risk of loss/);
});
