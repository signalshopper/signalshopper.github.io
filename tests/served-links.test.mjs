// No served page links to a file that is not there.
//
// tests/signals-whole.test.mjs holds the views whole: every file a script names is there. This holds the same for the
// addresses a visitor is sent to. A page whose link points at a file that is gone still draws, and no other test here
// notices: when the install of 19 December 2026 was read, the Provider API page of the site's main before it was put
// back, with its two links to the models page that the install takes away, and every test still passed.
//
// What is read, in every file of the site but the site's own tests at the top and the folders no visitor is served:
// - In a page (.html): each address in an attribute that names a file: href, src, srcset, poster, action, formaction,
//   and the data of an <object>. Nothing inside an HTML comment.
// - In a script (.js, .mjs): each address of a page written out whole in quotes, from the top of the site or on its
//   own domain, that ends in ".html" or "/", such as '/quantitative-signals/store.html'. An address in a script that
//   starts "./" or "../" is taken by the browser from the page that runs the script, not from the script, so it is
//   not read here. A view names a file beside it with new URL('...', import.meta.url), which
//   tests/signals-whole.test.mjs holds.
// - In a JSON file under signals/: each "about" address on the site's own domain. The format holds "about" to an
//   address that starts "https://", and a card draws it as the link "About this model".
//
// An address that starts with a scheme, such as "https:", or with "//", is on another site, unless it is on the site's
// own domain, which CNAME names. One that starts with "#" or "?" is on its own page. One with "{" or "}" in it is
// filled in by a script. None of these is read. Any other address is a file here: from the top of the site when it
// starts "/", else beside the page. A folder is there when it holds index.html. A name is matched as it is written,
// capitals and all, as GitHub Pages matches it, and not as a computer's disk may.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, posix, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const SITE = join(dirname(fileURLToPath(import.meta.url)), '..');

// Folders no visitor is served. The site's own tests, at the top only, are not pages: a test may write an address as
// an example. A served folder of that name, deeper down, is read like any other.
const SKIP = new Set(['.git', '.github', '.claude', 'node_modules']);
const SKIP_AT_THE_TOP = new Set(['tests']);

function filesUnder(site, folder = site) {
  const found = [];
  for (const name of readdirSync(folder).sort()) {
    if (SKIP.has(name)) continue;
    const path = join(folder, name);
    if (statSync(path).isDirectory()) found.push(...filesUnder(site, path));
    else found.push(relative(site, path).split(sep).join('/'));
  }
  return found;
}

const asPattern = (words) => words.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The path from the top of the site that an address names, or null when it names no file here. */
function fileOf(address, from, domain) {
  let path = address.trim();
  if (!path || path.startsWith('#') || path.startsWith('?') || /[{}]/.test(path)) return null;
  const own = domain && new RegExp(`^(?:https?:)?//(?:www\\.)?${asPattern(domain)}(?=[/?#]|$)`, 'i').exec(path);
  if (own) path = path.slice(own[0].length) || '/';
  else if (/^[a-z][a-z0-9+.-]*:/i.test(path) || path.startsWith('//')) return null;
  path = path.split(/[?#]/)[0];
  try { path = decodeURIComponent(path); } catch { /* read as it is written */ }
  if (path.startsWith('/')) return posix.normalize(path).slice(1);
  return posix.normalize(posix.join(posix.dirname(from), path));
}

function addressesInPage(page) {
  const found = [];
  const words = page.replace(/<!--[\s\S]*?-->/g, '');
  for (const [, tag, attributes] of words.matchAll(/<([a-z][a-z0-9-]*)\b([^>]*)>/gi)) {
    for (const [, name, double, single] of attributes.matchAll(/\b(href|src|srcset|poster|action|formaction|data)\s*=\s*(?:"([^"]*)"|'([^']*)')/gi)) {
      if (name.toLowerCase() === 'data' && tag.toLowerCase() !== 'object') continue;
      const value = double ?? single;
      if (name.toLowerCase() === 'srcset') found.push(...value.split(',').map((one) => one.trim().split(/\s+/)[0]).filter(Boolean));
      else found.push(value);
    }
  }
  return found;
}

function addressesInScript(script, domain) {
  const own = domain ? new RegExp(`^(?:https?:)?//(?:www\\.)?${asPattern(domain)}(?=[/?#]|$)`, 'i') : null;
  const found = [];
  for (const [, , words] of script.matchAll(/(["'`])([^"'`\n]*)\1/g)) {
    if (!(words.startsWith('/') && !words.startsWith('//')) && !(own && own.test(words))) continue;
    if (/[\s{}$<>*\\]/.test(words)) continue;
    const path = words.split(/[?#]/)[0];
    if (path.endsWith('.html') || (path.endsWith('/') && path.length > 1) || (own && own.test(words))) found.push(words);
  }
  return found;
}

function aboutsIn(json, domain) {
  if (!domain) return [];
  const own = new RegExp(`^https?://(?:www\\.)?${asPattern(domain)}(?=[/?#]|$)`, 'i');
  const found = [];
  const walk = (value) => {
    if (Array.isArray(value)) value.forEach(walk);
    else if (value && typeof value === 'object') {
      for (const [key, inner] of Object.entries(value)) {
        if (key === 'about' && typeof inner === 'string' && own.test(inner)) found.push(inner);
        else walk(inner);
      }
    }
  };
  walk(JSON.parse(json));
  return found;
}

/** Every link read: [{ from, address, wants, there }], each path written from the top of the site. */
function linked(site = SITE) {
  const files = filesUnder(site);
  const served = new Set(files);
  const domain = existsSync(join(site, 'CNAME')) ? readFileSync(join(site, 'CNAME'), 'utf8').trim() : null;
  const there = (wants) => {
    if (wants === '..' || wants.startsWith('../')) return false;
    const path = wants.replace(/\/$/, '').replace(/^\.$/, '');
    return served.has(path) || served.has(path ? `${path}/index.html` : 'index.html');
  };
  const out = [];
  for (const from of files) {
    if (SKIP_AT_THE_TOP.has(from.split('/')[0]) && from.includes('/')) continue;
    let addresses;
    if (from.endsWith('.html')) addresses = addressesInPage(readFileSync(join(site, from), 'utf8'));
    else if (/\.m?js$/.test(from)) addresses = addressesInScript(readFileSync(join(site, from), 'utf8'), domain);
    else if (from.endsWith('.json') && from.startsWith('signals/')) addresses = aboutsIn(readFileSync(join(site, from), 'utf8'), domain);
    else continue;
    for (const address of addresses) {
      const wants = fileOf(address, from, domain);
      if (wants !== null) out.push({ from, address, wants: wants === '.' ? '' : wants, there: there(wants) });
    }
  }
  return out;
}

const missing = (site) => linked(site).filter((one) => !one.there)
  .map(({ from, address, wants }) => `${from} links to "${address}", and ${wants || '/'} is not there.`);

test('no served page links to a file that is not there', () => {
  assert.deepEqual(missing(), []);
});

test('the reading finds the links it is there to hold, on this site', () => {
  const all = linked();
  const has = (from, wants) => all.some((one) => one.from === from && one.wants === wants && one.there);
  // A page's stylesheet, and a page's link to another page.
  assert.ok(has('host/index.html', 'assets/publisher.css'));
  assert.ok(has('signals/docs/index.html', 'quantitative-signals/live.html'));
  // A script that writes a page's address, as the site's header does.
  assert.ok(has('assets/site-header.js', 'quantitative-signals/store.html'));
  // Nothing links to the models page, which left the site with the install of 19 December 2026.
  assert.deepEqual(all.filter((one) => /(^|\/)models\.html$/.test(one.wants)), []);
  assert.ok(all.length > 200, `${all.length} links were read`);
});

test('the reading tells each kind of link to a file that is not there, and leaves the rest', (t) => {
  const made = mkdtempSync(join(tmpdir(), 'served-links-'));
  t.after(() => rmSync(made, { recursive: true, force: true }));
  const write = (name, words) => { mkdirSync(dirname(join(made, name)), { recursive: true }); writeFileSync(join(made, name), words); };
  write('CNAME', 'site.example\n');
  write('index.html', [
    '<a href="/here.html">here</a> <a href="/gone.html">gone</a> <a href="#top">top</a>',
    '<a href="https://elsewhere.example/gone.html">elsewhere</a> <a href="https://site.example/also-gone.html">own</a>',
    '<a href="https://www.site.example/">own, the top</a> <a href="folder/">folder</a> <a href="empty/">empty</a>',
    '<img srcset="/here.png 1x, /gone.png 2x"> <object data="/gone.svg"></object> <x-tag data="1"></x-tag>',
    '<!-- <a href="/commented.html">not served</a> --> <a href="/Here.html">capitals</a> <a href="?next=1">same page</a>',
  ].join('\n'));
  write('here.html', '');
  write('here.png', '');
  write('folder/index.html', '');
  write('empty/note.txt', '');
  // The case this test was written for: a page that still links to the models page, after the page is gone.
  write('signals/docs/index.html', '<a href="models.html">The models page</a> <a href="../../here.html">up</a>');
  write('tests/a.test.mjs', "const page = '/gone-in-a-test.html';\n");
  write('pages/tests/b.html', '<a href="/gone-deeper.html">read</a>');
  write('assets/page.js', [
    "go('/gone-from-a-script.html?x=1'); go('./beside.html'); go(`/${where}.html`);",
    "go('/here.html'); go('/'); go('/data.json'); go('<a href=\"/gone-in-words.html\">');",
  ].join('\n'));
  write('signals/providers/p/feed.json', JSON.stringify({
    pricedBy: { name: 'Demo model (made-up)', about: 'https://site.example/signals/docs/models.html#m1' },
    other: { about: 'https://elsewhere.example/m' },
  }));
  write('.github/c.html', '<a href="/gone-in-github.html">not served</a>');
  assert.deepEqual(missing(made), [
    'assets/page.js links to "/gone-from-a-script.html?x=1", and gone-from-a-script.html is not there.',
    'assets/page.js links to "/gone-in-words.html", and gone-in-words.html is not there.',
    'index.html links to "/gone.html", and gone.html is not there.',
    'index.html links to "https://site.example/also-gone.html", and also-gone.html is not there.',
    'index.html links to "empty/", and empty/ is not there.',
    'index.html links to "/gone.png", and gone.png is not there.',
    'index.html links to "/gone.svg", and gone.svg is not there.',
    'index.html links to "/Here.html", and Here.html is not there.',
    'pages/tests/b.html links to "/gone-deeper.html", and gone-deeper.html is not there.',
    'signals/docs/index.html links to "models.html", and signals/docs/models.html is not there.',
    'signals/providers/p/feed.json links to "https://site.example/signals/docs/models.html#m1", and signals/docs/models.html is not there.',
  ]);
  // The ones that are there are read too, and a folder with index.html is there.
  const read = linked(made);
  for (const wants of ['here.html', 'here.png', 'folder/', '']) assert.ok(read.some((one) => one.wants === wants && one.there), wants);
});
