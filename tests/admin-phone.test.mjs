// The admin page on a phone (assets/admin-page.css, assets/admin-page.js), and who may open the page.
// What a browser must show is in the pull request's pictures. These are the parts that need no browser:
// the phone's rules stay inside the phone's width, the phone adds no word to the page, the page
// is drawn for an owner alone, and nothing about a machine is written into the page's files.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const text = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const css = text('../assets/admin-page.css');
const js = text('../assets/admin-page.js');
const html = text('../admin/index.html');
const load = (source) => import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);

// The body of each @media block, by its condition, and the rules outside every block.
function blocks(sheet) {
  const found = [];
  let outside = '';
  let at = 0;
  while (at < sheet.length) {
    const media = sheet.indexOf('@media', at);
    if (media < 0) { outside += sheet.slice(at); break; }
    outside += sheet.slice(at, media);
    const open = sheet.indexOf('{', media);
    let depth = 1;
    let end = open + 1;
    while (depth && end < sheet.length) { if (sheet[end] === '{') depth += 1; if (sheet[end] === '}') depth -= 1; end += 1; }
    found.push({ when: sheet.slice(media + 6, open).trim(), body: sheet.slice(open + 1, end - 1) });
    at = end;
  }
  return { found, outside: outside.replace(/\/\*[\s\S]*?\*\//g, '') };
}
const { found, outside } = blocks(css);
const phone = found.filter((one) => one.when === '(max-width: 700px)');
const rule = (body, selector) => {
  const at = body.indexOf(`${selector} {`);
  return at < 0 ? '' : body.slice(at, body.indexOf('}', at));
};

test('the phone has one block of rules, for 700px and narrower', () => {
  assert.equal(phone.length, 1);
});

test('wider than a phone, the two new parts draw nothing', () => {
  // The chips' group lends its chips to the row around it, and the way back is not drawn.
  assert.match(outside, /\.chips \{ display: contents; \}/);
  assert.match(outside, /\.back \{ display: none; \}/);
  assert.doesNotMatch(outside, /:has\(/, 'the full-screen panel is for a phone only');
  assert.doesNotMatch(outside, /position: fixed;[^}]*\.panel|\.panel[^{]*\{[^}]*position: fixed/);
});

test('on a phone, everything to press is at least 44px high, and form text is 16px', () => {
  const body = phone[0].body;
  assert.match(rule(body, 'button'), /min-height: 44px/);
  const fields = body.slice(body.indexOf('input[type="search"], input[type="date"]'));
  assert.match(fields.slice(0, fields.indexOf('}')), /font-size: 16px; min-height: 44px/);
  // The buttons that are words in a card open the whole card, so the card is what is pressed.
  assert.match(body, /\.c-who > button\.name::after, \.lics \.row > :first-child > button\.name::after \{[^}]*position: absolute; inset: 0;/);
});

test('on a phone, an open panel fills the screen, its way back stays in sight, and Block comes last', () => {
  const body = phone[0].body;
  assert.match(body, /body:has\(\.main\.with-panel\) \.site-header/);
  assert.match(rule(body, '.panel-head'), /position: sticky; top: 0;/);
  assert.match(rule(body, '.close'), /display: none/);
  assert.match(rule(body, '.back'), /display: inline-flex/);
  assert.match(rule(body, '.panel > .danger'), /order: 10/);
});

test('the phone adds no word to the page', () => {
  // The way back is an arrow, named "Close" as the × is. "By" is the History list's own column head: on a
  // phone the heads are not drawn, so the word stands beside the name it heads.
  assert.match(js, /const back = \(heard\) => button\('‹', heard, \{ class: 'back', 'aria-label': 'Close', 'data-key': 'back' \}\);/);
  assert.match(js, /button\('×', \(\) => toList\(\{ open: '', said: null \}\), \{ class: 'close', 'aria-label': 'Close'/);
  assert.match(js, /\['When', 'Who it was done to', 'What', 'By', 'Note'\]/);
  assert.match(js, /el\('span', \{ class: 'only-phone', text: 'By ' \}\), line\.by/);
  assert.equal((js.match(/back\(\(\) => toList\(/g) || []).length, 2, 'a way back in the person panel and in the licence panel');
  // Every word the page can show is one main's page shows too.
  assert.doesNotMatch(js, /'Back'/);
});

test('on a phone the keyboard goes to the open panel, and back to the card that was opened; wider, nothing moves', () => {
  const toPanel = js.slice(js.indexOf('function toPanel('), js.indexOf('function toList('));
  const toList = js.slice(js.indexOf('function toList('), js.indexOf('function open('));
  assert.match(toPanel, /if \(!PHONE\.matches \|\| !panelShown\(\)\) return;[\s\S]*keyed\('back'\)\?\.focus\(\{ preventScroll: true \}\);/);
  assert.match(toList, /const from = state\.tab === 'licences' \? `lic-\$\{state\.lic\}` : `row-\$\{state\.open\}`;\n  set\(change\);\n  if \(!PHONE\.matches\) return;\n  window\.scrollTo\(0, listAt\);\n  keyed\(from\)\?\.focus\(\{ preventScroll: true \}\);/);
  // The cards' own keys, which the way back looks for.
  assert.ok(js.includes("'data-key': `row-${one.email}`") && js.includes("'data-key': `lic-${one.id}`"));
  assert.match(js, /const PHONE = window\.matchMedia\('\(max-width: 700px\)'\);/);
});

test('the questions that ask first are kept as they were', () => {
  for (const words of ['`Make ${one.email} an owner?`', '`Block ${one.email}?`', '`Unblock ${one.email}?`', '`End ${held.firm}’s licence?`', '`Start ${held.firm}’s licence again?`']) {
    assert.ok(js.includes(words), words);
  }
  assert.match(js, /if \(role === 'owner' && one\.role !== 'owner' && state\.box\?\.kind !== 'owner'\) return set\(\{ box: \{ kind: 'owner' \} \}\);/);
});

test('the page draws its lists only for an owner, and says so to anyone else', async () => {
  // The order in the page: who is signed in, their role, and the lists only when the role is owner.
  const asked = js.indexOf('const role = await desk.accessRole();');
  const refused = js.indexOf("if (role !== 'owner') return set({ gate: 'no' });");
  const read = js.indexOf('const lists = await read();', asked);
  assert.ok(asked > 0 && refused > asked && read > refused);
  assert.ok(js.includes('This page is for SignalShopper’s owners'));
  assert.ok(js.includes('and that account is not an owner. If it should be, ask an owner to make it one.'));
  // The database's own no, at the lists, is the same page.
  const { gateFor } = await load(text('../assets/admin-rules.js'));
  assert.deepEqual(gateFor({ status: 403, message: 'permission denied' }), { gate: 'no', words: '' });
  assert.deepEqual(gateFor({ status: 403 }, true), { gate: 'no', words: '' });
  assert.equal(gateFor({ status: 401 }).gate, 'out');
});

test('nothing about a machine is written into the admin page', () => {
  for (const [name, words] of [['admin/index.html', html], ['assets/admin-page.css', css], ['assets/admin-page.js', js]]) {
    assert.doesNotMatch(words, /\b\d{1,3}(\.\d{1,3}){3}\b/, `${name}: an address`);
    assert.doesNotMatch(words, /\b[a-z0-9-]+\.(local|lan|internal)\b/i, `${name}: a machine's name`);
    assert.doesNotMatch(words, /\b([0-9a-f]{2}:){5}[0-9a-f]{2}\b/i, `${name}: a hardware address`);
    assert.doesNotMatch(words, /mac-mini|ssh |\.ssh\//i, `${name}: a machine`);
  }
});
