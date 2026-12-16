import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read=name=>readFileSync(new URL('../'+name,import.meta.url),'utf8');
test('The header links the Lab for everyone, and its page asks a visitor to sign in and comes back',()=>{
  assert.match(read('assets/site-header.js'),/\{ id: 'lab', text: 'Signal Lab', href: '\/quantitative-signals\/lab\.html' \}/);
  const page=read('quantitative-signals/lab.html');
  assert.match(page,/data-current="lab" data-slim data-private/);
  assert.match(page,/sign-in\.html\?next=%2Fquantitative-signals%2Flab\.html/);
  assert.doesNotMatch(page,/id="ss-desk"|<iframe/);
});
test('My Signals links only the supported synthetic instruments',()=>{
  const page=read('quantitative-signals/index.html');
  assert.match(page,/<a [^>]*hidden[^>]*id="open-lab"[^>]*href="lab\.html"/);
  const js=read('assets/my-signals-page.js');
  assert.match(js,/!signedIn \|\| !\['SPY', 'QQQ'\]\.includes\(now.symbol\)/);
  assert.match(js,/lab\.html\?symbol=/);
});
