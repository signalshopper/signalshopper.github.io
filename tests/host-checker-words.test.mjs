// The page for providers, "Check your feed": what the page itself says around the checker.
// The checker's own lines and its summary are written by signals/src/checker.js, an installed copy of the front
// end's file, and are tested there. This file holds the page's half: the line under the box, the next step the
// checker shows after a pass, and the styles both lean on.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';

const at = (path) => new URL(`../${path}`, import.meta.url);
const page = readFileSync(at('host/index.html'), 'utf8');
const css = readFileSync(at('assets/publisher.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const section = page.slice(page.indexOf('<section id="check">'), page.indexOf('</section>', page.indexOf('<section id="check">')));
/** The declarations of the one rule with exactly this selector. */
function rule(selector) {
  const found = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((one) => one[1].trim() === selector);
  assert.equal(found.length, 1, `one rule for ${selector}`);
  return found[0][2];
}

test('under the box, one line says what to paste and that the check runs in the reader\'s browser', () => {
  const hint = '<p class="check-hint">Paste the address of your provider file. Your browser reads it, then every file it points to. Nothing is sent to us.</p>';
  assert.equal(page.split(hint).length, 2, 'the line, once');
  assert.ok(section.indexOf('</form>') < section.indexOf(hint) && section.indexOf(hint) < section.indexOf('<ul id="check-out"'), 'after the box, before the results');
});

test('the page sends nothing home: no script of its own posts, and it loads no script from another site', () => {
  assert.doesNotMatch(page, /sendBeacon|XMLHttpRequest|method:\s*['"]POST/);
  for (const [, src] of page.matchAll(/<script[^>]*\ssrc="([^"]+)"/g)) assert.match(src, /^\//, `${src} is this site's own`);
});

test('the next step is the page\'s, starts hidden, and is handed to the checker', () => {
  const next = '<p class="check-next" id="check-next" hidden>Next: <a href="/quantitative-signals/live.html">add your feed on the Providers page</a> to see it drawn.</p>';
  assert.equal(section.split(next).length, 2, 'the next step, once, in the section');
  assert.ok(existsSync(at('quantitative-signals/live.html')), 'the page it points to is there');
  assert.match(readFileSync(at('quantitative-signals/live.html'), 'utf8'), /Add your own feed/, 'and that page has the form the line speaks of');
  assert.match(page, /mountChecker\(\{[^}]*out: \$\('check-out'\)[^}]*next: \$\('check-next'\)[^}]*\}\)/);
});

test('the summary and the next step can be hidden: no style of the page gives either a display of its own', () => {
  for (const selector of ['.check-sum', '.check-next']) assert.doesNotMatch(rule(selector), /display\s*:/, selector);
  assert.doesNotMatch(css, /\.check-(sum|next)[^{}]*\{[^}]*display\s*:/);
});

test('the styles the checker\'s words lean on are there: a pass and a failure look different, and a file\'s name stands out', () => {
  assert.notEqual(rule('.check-sum.ok'), rule('.check-sum.bad'));
  assert.match(rule('.check-sum.ok b'), /var\(--green\)/);
  assert.match(rule('.check-sum.bad b'), /var\(--red\)/);
  assert.match(rule('.check-sum'), /overflow-wrap:\s*anywhere/, 'a long address wraps on a phone');
  assert.match(rule('#check-out .check-file'), /font-weight:\s*600/);
  rule('#check-out .check-kind');
  rule('.check-hint');
});
