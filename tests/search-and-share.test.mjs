// What a search engine and a link preview are told about each page.
//   node --test tests/
//
// Every page of the site is on one of the four lists below, so a new page cannot be forgotten:
//   LISTED         a page for everybody. It is in sitemap.xml, and it has one title, one description and one
//                  canonical address, which is the address the sitemap gives.
//   HELD_BACK      a page for everybody that is left out of sitemap.xml until a change of its own gives it its head
//                  and moves it to LISTED. Until then it is read as before: nothing shuts it, and nothing in its
//                  head keeps it from a search engine.
//   KEPT_OUT       a page for signed-in people, or the door to them. Its head says "noindex".
//   OUT_OF_SEARCH  a page for everybody that the owner keeps out of search, by the answer of 20 December 2026: the
//                  notes' three pages and the old API page. Its head says "noindex", and nothing offers it to a
//                  search engine.
// Two shorter lists say what waits. A page comes off one of them in the change that gives it what it waits for:
// the test fails if a page on the list has the thing already.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { ICO_SIZES, PICTURES, draw } from '../.github/make-icons.mjs';

const SITE = 'https://signalshopper.com';
const root = new URL('../', import.meta.url);
const there = (path) => existsSync(new URL(path, root));
const bytes = (path) => readFileSync(new URL(path, root));
const read = (path) => readFileSync(new URL(path, root), 'utf8');

/** Each page for everybody, and the one address it is to be known by. */
const LISTED = {
  'index.html': '/',
  'quantitative-signals/live.html': '/quantitative-signals/live.html',
  'quantitative-signals/symbol.html': '/quantitative-signals/symbol.html',
  'quantitative-signals/try.html': '/quantitative-signals/try.html',
  'quantitative-signals/signals-agreement.html': '/quantitative-signals/signals-agreement.html',
  'host/index.html': '/host/',
  'game/index.html': '/game/',
};

/**
 * Pages for everybody left out of the sitemap until a change of their own gives each its head, and the address each
 * goes back to. So they have no canonical address, preview or icon lines yet.
 */
const HELD_BACK = {
  'quantitative-signals/store.html': '/quantitative-signals/store.html',
  'signals/docs/index.html': '/signals/docs/', // signals/ comes whole by an install, so its head is added where the views are kept
};

const KEPT_OUT = [
  'account.html',
  'admin/index.html',
  'sign-in.html',
  'quantitative-signals/index.html',
  'quantitative-signals/lab.html',
  'quantitative-signals/operations.html',
  'quantitative-signals/panel.html',
];

/** The notes' three pages and the old API page, kept out of search by the owner's answer of 20 December 2026. */
const OUT_OF_SEARCH = [
  'quantitative-signals/api-documentation.html',
  'qualitative-signals/index.html',
  'qualitative-signals/wordmap.html',
  'qualitative-signals/messages/FW__Premarket_Trading_Notes__Thursday,_January_23.html',
];

/** Listed pages with no description yet: the agreement page, whose line waits for the lawyer, by the owner's answer. */
const WORDS_WAIT = [
  'quantitative-signals/signals-agreement.html',
];

/** Pages whose icon lines are not this file's to hold: the two held back, and the forwarded message, which is not built on the site's header. */
const ICONS_LEFT = [...Object.keys(HELD_BACK), ...OUT_OF_SEARCH.filter((path) => /\/messages\//.test(path))];

/** The first build's two folders. They left the site with site 125, and their 13 addresses answer 404. */
const FIRST_BUILD = ['/src/', '/public/'];

/** The preview tags of a listed page, each once. og:description is there when the page has a description. */
const PREVIEW_TAGS = ['og:description', 'og:image', 'og:image:height', 'og:image:width', 'og:site_name', 'og:title', 'og:type', 'og:url', 'twitter:card'];

/** The company that publishes the site, as the site's own agreement page names it. */
const COMPANY = 'SignalShopper LLC';

function pages(folder = '') {
  return readdirSync(new URL(folder || '.', root), { withFileTypes: true }).flatMap((entry) => {
    if (entry.name.startsWith('.') || entry.name === 'node_modules') return [];
    const path = folder + entry.name;
    return entry.isDirectory() ? pages(path + '/') : path.endsWith('.html') ? [path] : [];
  });
}

/** The tags of a page's head, each as its name and its attributes. */
function head(path) {
  const html = read(path);
  const inside = html.slice(html.search(/<head[\s>]/i), html.search(/<\/head>/i));
  const tags = [...inside.matchAll(/<(meta|link)\b([^>]*)>/gi)].map(([, tag, rest]) => ({
    tag: tag.toLowerCase(),
    ...Object.fromEntries([...rest.matchAll(/([\w:-]+)\s*=\s*"([^"]*)"/g)].map(([, key, value]) => [key.toLowerCase(), value])),
  }));
  const meta = (key, value) => tags.filter((tag) => tag.tag === 'meta' && tag[key] === value).map((tag) => tag.content);
  return {
    html,
    tags,
    titles: [...inside.matchAll(/<title[^>]*>([^<]*)<\/title>/gi)].map((match) => match[1]),
    descriptions: meta('name', 'description'),
    robots: meta('name', 'robots'),
    canonicals: tags.filter((tag) => tag.tag === 'link' && tag.rel === 'canonical').map((tag) => tag.href),
    icons: tags.filter((tag) => tag.tag === 'link' && ['icon', 'apple-touch-icon', 'manifest'].includes(tag.rel)),
    property: (name) => meta('property', name),
    named: (name) => meta('name', name),
  };
}

const one = (found, what) => {
  assert.equal(found.length, 1, `${what}: ${found.length} found, and one is wanted`);
  return found[0];
};

/**
 * The lines of a page's head that keep it from a search engine: any meta line whose content, read as a list
 * split by commas, says "noindex" or "none", whatever the line is named. An engine reads a line under its own
 * name ("googlebot", "bingbot") as well as "robots". A sentence that only holds the word "none" is not such a list.
 */
const shutOut = (page) => page.tags.filter((tag) => tag.tag === 'meta'
  && (tag.content || '').split(',').some((word) => /^(noindex|none)$/i.test(word.trim())));

/** The names of a page's preview tags, whichever attribute carries the name. */
const previewTags = (page) => page.tags
  .filter((tag) => tag.tag === 'meta' && /^(og|twitter):/i.test(tag.property || tag.name || ''))
  .map((tag) => (tag.property || tag.name).toLowerCase());

/** A PNG file's size and, when asked, its dots as RGBA. Only the kind .github/make-icons.mjs writes is unpacked. */
function png(file, { dots = false } = {}) {
  assert.equal(file.subarray(1, 4).toString('latin1'), 'PNG');
  const width = file.readUInt32BE(16);
  const height = file.readUInt32BE(20);
  if (!dots) return { width, height };
  assert.deepEqual([...file.subarray(24, 29)], [8, 6, 0, 0, 0], '8 bits a channel, RGBA, not interlaced');
  const data = [];
  for (let at = 8; at < file.length;) {
    const length = file.readUInt32BE(at);
    if (file.subarray(at + 4, at + 8).toString('latin1') === 'IDAT') data.push(file.subarray(at + 8, at + 8 + length));
    at += length + 12;
  }
  const rows = inflateSync(Buffer.concat(data));
  const pixels = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    const start = y * (width * 4 + 1);
    assert.equal(rows[start], 0, 'each row is written as it is');
    pixels.set(rows.subarray(start + 1, start + 1 + width * 4), y * width * 4);
  }
  return { width, height, pixels };
}

/** The PNG files inside an .ico file, by size. */
function ico(file) {
  return Array.from({ length: file.readUInt16LE(4) }, (_, i) => {
    const at = 6 + 16 * i;
    return { size: file[at], file: file.subarray(file.readUInt32LE(at + 12), file.readUInt32LE(at + 12) + file.readUInt32LE(at + 8)) };
  });
}

test('every page is on one list, and on one only', () => {
  const lists = [...Object.keys(LISTED), ...Object.keys(HELD_BACK), ...KEPT_OUT, ...OUT_OF_SEARCH];
  assert.equal(new Set(lists).size, lists.length, 'a page is on two lists');
  const found = pages();
  for (const path of found) assert.ok(lists.includes(path), `${path} is on no list`);
  for (const path of lists) assert.ok(found.includes(path), `${path} is on a list and is not a page of the site`);
  for (const path of WORDS_WAIT) assert.ok(path in LISTED, `${path} waits and is not listed`);
});

test('each listed page has one title, one description and one canonical address, and may be indexed', () => {
  for (const [path, address] of Object.entries(LISTED)) {
    const page = head(path);
    assert.ok(one(page.titles, `${path}, title`).trim());
    assert.deepEqual(page.robots, [], `${path} is listed, so it says nothing against being indexed`);
    assert.deepEqual(shutOut(page), [], `${path} is listed, so no line in its head keeps it from any search engine`);
    if (WORDS_WAIT.includes(path)) assert.deepEqual(page.descriptions, [], `${path} has a description now, so it comes off WORDS_WAIT`);
    else assert.ok(one(page.descriptions, `${path}, description`).trim());
    assert.equal(one(page.canonicals, `${path}, canonical address`), SITE + address);
  }
  const titles = Object.keys(LISTED).map((path) => head(path).titles[0]);
  assert.equal(new Set(titles).size, titles.length, 'two listed pages have the same title');
});

test('a page held back is out of the sitemap until it is mended, and is read as before', () => {
  const map = read('sitemap.xml');
  for (const [path, address] of Object.entries(HELD_BACK)) {
    const page = head(path);
    assert.equal(address, '/' + path.replace(/(^|\/)index\.html$/, '$1'), `${path}: the address it goes back to`);
    assert.ok(!map.includes(`<loc>${SITE}${address}</loc>`), `${path} is held back, and the sitemap lists it`);
    assert.deepEqual(page.robots, [], `${path} is held back, not kept out, so it has no robots line`);
    assert.deepEqual(shutOut(page), [], `${path} is held back, not kept out, so nothing in its head keeps it from a search engine`);
    assert.deepEqual(page.canonicals, [], `${path} has a canonical address now: its head is another change's, so it moves back to LISTED with it`);
    assert.deepEqual(previewTags(page), [], `${path} has preview tags now: its head is another change's, so it moves back to LISTED with them`);
  }
});

test('a page the owner keeps out of search says noindex, once, and nothing offers it to a search engine', () => {
  const map = read('sitemap.xml');
  for (const path of OUT_OF_SEARCH) {
    const page = head(path);
    assert.deepEqual(page.robots, ['noindex'], `${path} is kept out of search, so its head says noindex, once`);
    assert.deepEqual(page.canonicals, [], `${path} is kept out of search, so it names no address to be known by`);
    for (const address of ['/' + path, '/' + path.replace(/(^|\/)index\.html$/, '$1')]) {
      assert.ok(!map.includes(`<loc>${SITE}${address}</loc>`), `${path} is kept out of search, and the sitemap lists it`);
    }
  }
});

test('the sitemap lists the listed pages and nothing else', () => {
  const map = read('sitemap.xml');
  const named = [...map.matchAll(/<loc>([^<]*)<\/loc>/g)].map((match) => match[1]);
  assert.deepEqual([...named].sort(), Object.values(LISTED).map((address) => SITE + address).sort());
  assert.equal((map.match(/<url>/g) || []).length, named.length);
  // An address that ends in "/" is a folder's index.html, and any other is the file itself.
  for (const [path, address] of Object.entries(LISTED)) assert.equal(address, '/' + path.replace(/(^|\/)index\.html$/, '$1'));
});

test('no page for signed-in people may be indexed', () => {
  for (const path of KEPT_OUT) {
    const page = head(path);
    assert.match(one(page.robots, `${path}, robots`), /\bnoindex\b/);
    assert.deepEqual(page.canonicals, [], `${path} is kept out, so it names no address to be known by`);
    assert.ok(!read('sitemap.xml').includes(`/${path}<`), `${path} is kept out and is in the sitemap`);
  }
  // The site's own two marks of a page for signed-in people: data-private on its header, and a link the
  // header draws only for somebody signed in (assets/site-header.js).
  for (const path of pages()) {
    if (/<header[^>]*\bdata-private\b/.test(read(path))) assert.ok(KEPT_OUT.includes(path), `${path} is marked data-private and is not kept out`);
  }
  const header = read('assets/site-header.js');
  const behind = [
    ...[...header.matchAll(/href: '([^']+)', signedIn: true/g)].map((match) => match[1]),
    ...['OPERATIONS', 'ENGINE', 'ADMIN'].map((name) => header.match(new RegExp(`const ${name} = \\{[^}]*href: '([^']+)'`))[1]),
    ...['SIGN_IN', 'ACCOUNT', 'AFTER_HOME'].map((name) => header.match(new RegExp(`const ${name} = '([^']+)'`))[1]),
  ];
  assert.equal(behind.length >= 7, true);
  for (const href of behind) {
    const path = href.slice(1) + (href.endsWith('/') ? 'index.html' : '');
    assert.ok(KEPT_OUT.includes(path), `the header leads signed-in people to ${href}, and ${path} is not kept out`);
  }
});

/** Whether a rule of robots.txt fits an address: it is the start of the address, '*' is anything, and '$' at its end is the address's end. */
function fits(rule, address) {
  const plain = (part) => part.replace(/[.+?^{}()|[\]\\]/g, '\\$&');
  const end = rule.endsWith('$');
  return new RegExp('^' + (end ? rule.slice(0, -1) : rule).split('*').map(plain).join('.*') + (end ? '$' : '')).test(address);
}

/** robots.txt as its lines and its Disallow rules. There are only Disallow rules, so an address is shut when any rule fits it. */
function robots() {
  const lines = read('robots.txt').split('\n').map((line) => line.replace(/#.*/, '').trim()).filter(Boolean);
  const rules = lines.filter((line) => /^disallow:/i.test(line)).map((line) => line.slice(9).trim()).filter(Boolean);
  return { lines, rules, shut: (address) => rules.some((rule) => fits(rule, address)) };
}

function files(folder) {
  return readdirSync(new URL(folder, root), { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? files(folder + entry.name + '/') : [folder + entry.name]);
}

test('robots.txt lets a reader fetch every page and what a page loads, and keeps it from the tests and the leftovers', () => {
  const { lines, rules, shut } = robots();
  assert.deepEqual(lines.filter((line) => /^user-agent:/i.test(line)), ['User-agent: *']);
  assert.deepEqual(lines.filter((line) => /^sitemap:/i.test(line)), [`Sitemap: ${SITE}/sitemap.xml`]);
  assert.equal(lines.length, rules.length + 2, 'a line that is not a rule, the reader or the sitemap');
  // A page that says "noindex" must be fetched for that to be read, so no page at all is shut.
  for (const path of pages()) {
    assert.equal(shut('/' + path), false, `${path} is shut by robots.txt`);
    assert.equal(shut('/' + path.replace(/(^|\/)index\.html$/, '$1')), false, `${path} is shut by robots.txt`);
  }
  for (const path of [...files('assets/'), ...files('signals/'), 'favicon.ico', 'sitemap.xml', 'site.webmanifest']) {
    if (path !== 'assets/favicon-base64.txt') assert.equal(shut('/' + path), false, `${path} is shut, and a page may load it`);
  }
  for (const path of [...files('tests/'), 'README.md', 'package.json', 'qualitative-signals/generate_wordmap.py']) {
    assert.equal(shut('/' + path), true, `${path} is not a page, and robots.txt does not keep a reader from it`);
  }
  // Each rule still names something that is there.
  const all = files('').filter((path) => !path.startsWith('.'));
  for (const rule of rules) assert.ok(all.some((path) => fits(rule, '/' + path)), `${rule} names nothing that is there`);
});

test('robots.txt, the sitemap and the canonical addresses name only what the site has, and nothing of the first build', () => {
  const map = read('sitemap.xml');
  const addresses = [
    ...[...map.matchAll(/<loc>([^<]*)<\/loc>/g)].map((match) => match[1]),
    ...pages().flatMap((path) => [...head(path).canonicals, ...head(path).property('og:url')]),
  ];
  assert.ok(addresses.length > 0);
  for (const address of addresses) {
    assert.ok(address.startsWith(SITE + '/'), `${address} is not an address of the site`);
    const path = address.slice(SITE.length + 1);
    assert.ok(there(path === '' || path.endsWith('/') ? path + 'index.html' : path), `${address} is not a page of the site`);
  }
  for (const named of [...addresses.map((address) => address.slice(SITE.length)), ...robots().rules]) {
    for (const folder of FIRST_BUILD) assert.ok(!named.startsWith(folder), `${named} names ${folder}, which left the site`);
  }
});

test('a link preview repeats the page’s own title and description, and shows the share picture', () => {
  const picture = png(bytes('assets/share.png'));
  assert.deepEqual(picture, { width: 1200, height: 630 });
  for (const path of Object.keys(LISTED)) {
    const page = head(path);
    // Every preview tag is one this test holds, so each says only what the page says or what the site is.
    const wanted = PREVIEW_TAGS.filter((name) => name !== 'og:description' || page.descriptions.length > 0);
    assert.deepEqual([...previewTags(page)].sort(), wanted, `${path}: a preview tag this test does not hold, or one missing`);
    assert.equal(one(page.property('og:title'), `${path}, og:title`), page.titles[0]);
    assert.deepEqual(page.property('og:description'), page.descriptions, `${path}: the preview's description is the page's own, or neither is there`);
    assert.equal(one(page.property('og:url'), `${path}, og:url`), page.canonicals[0]);
    assert.equal(one(page.property('og:type'), `${path}, og:type`), 'website');
    assert.equal(one(page.property('og:site_name'), `${path}, og:site_name`), 'SignalShopper');
    assert.equal(one(page.property('og:image'), `${path}, og:image`), `${SITE}/assets/share.png`);
    assert.equal(one(page.property('og:image:width'), path), String(picture.width));
    assert.equal(one(page.property('og:image:height'), path), String(picture.height));
    assert.equal(one(page.named('twitter:card'), `${path}, twitter:card`), 'summary_large_image');
  }
  for (const path of [...KEPT_OUT, ...OUT_OF_SEARCH]) {
    assert.doesNotMatch(read(path), /(property|name)="(og|twitter):/i, `${path} is not listed, so it has no preview tags`);
  }
});

test('every page names the same icons, and each icon file is the size it is said to be', () => {
  const wanted = [
    { tag: 'link', rel: 'icon', href: '/favicon.ico', sizes: '32x32' },
    { tag: 'link', rel: 'icon', type: 'image/svg+xml', href: '/assets/favicon.svg' },
    { tag: 'link', rel: 'icon', type: 'image/png', sizes: '96x96', href: '/assets/icon-96.png' },
    { tag: 'link', rel: 'apple-touch-icon', href: '/assets/apple-touch-icon.png' },
    { tag: 'link', rel: 'manifest', href: '/site.webmanifest' },
  ];
  for (const path of pages().filter((page) => !ICONS_LEFT.includes(page))) assert.deepEqual(head(path).icons, wanted, path);
  for (const path of ICONS_LEFT.filter(there)) assert.notDeepEqual(head(path).icons, wanted, `${path} has the icon lines now, so it comes off its list`);

  assert.deepEqual(ico(bytes('favicon.ico')).map((entry) => [entry.size, png(entry.file).width, png(entry.file).height]), ICO_SIZES.map((size) => [size, size, size]));
  assert.deepEqual(ICO_SIZES, [16, 32, 48]);
  assert.deepEqual(png(bytes('assets/icon-96.png')), { width: 96, height: 96 });
  assert.deepEqual(png(bytes('assets/apple-touch-icon.png')), { width: 180, height: 180 });

  const manifest = JSON.parse(read('site.webmanifest'));
  assert.equal(manifest.name, 'SignalShopper');
  assert.equal(manifest.start_url, '/');
  assert.equal(manifest.display, 'browser', 'a page put on a phone’s home screen opens in the browser, as it does today');
  assert.deepEqual(manifest.icons.map((icon) => icon.sizes).sort(), ['192x192', '512x512', '512x512']);
  for (const icon of manifest.icons) {
    const { width, height } = png(bytes(icon.src.slice(1)));
    assert.equal(`${width}x${height}`, icon.sizes, icon.src);
    assert.equal(icon.type, 'image/png');
  }
});

test('the icon files and the share picture are what .github/make-icons.mjs draws', () => {
  const same = (file, spec, what) => {
    const got = png(file, { dots: true });
    assert.deepEqual([got.width, got.height], [spec.width, spec.height], what);
    assert.ok(Buffer.from(got.pixels).equals(Buffer.from(draw(spec))), `${what} is not what the maker draws: run node .github/make-icons.mjs`);
  };
  for (const [path, spec] of Object.entries(PICTURES)) same(bytes(path), spec, path);
  for (const { size, file } of ico(bytes('favicon.ico'))) same(file, { width: size, height: size, box: [0, 0, size], round: 7 }, `favicon.ico at ${size}`);
});

test('the home page tells a search engine the site’s name, its other spelling and its company, and nothing more', () => {
  const home = read('index.html');
  const blocks = [...home.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((match) => JSON.parse(match[1]));
  const data = one(blocks, 'index.html, structured data');
  assert.equal(data['@context'], 'https://schema.org');
  const [company, site] = data['@graph'];
  assert.equal(data['@graph'].length, 2);
  // No price, offer, rating, review, result or description: only who publishes the site and what it is called.
  assert.deepEqual(Object.keys(company).sort(), ['@id', '@type', 'alternateName', 'legalName', 'logo', 'name', 'url']);
  assert.deepEqual(Object.keys(site).sort(), ['@id', '@type', 'alternateName', 'name', 'publisher', 'url']);
  assert.deepEqual([company['@type'], site['@type']], ['Organization', 'WebSite']);
  for (const thing of [company, site]) {
    assert.equal(thing.name, 'SignalShopper');
    assert.equal(thing.alternateName, 'Signal Shopper');
    assert.equal(thing.url, SITE + '/');
  }
  assert.deepEqual(site.publisher, { '@id': company['@id'] });
  assert.ok(there(company.logo.replace(SITE + '/', '')), 'the logo is a file of the site');
  // The company's name is the one the site's own agreement page gives, whole, and that page gives it no other way.
  assert.equal(company.legalName, COMPANY);
  const agreement = read('quantitative-signals/signals-agreement.html');
  const named = [...agreement.matchAll(/SignalShopper[\s,]+(?:L\.L\.C\.|LLC|Inc|Ltd|Corp|Corporation|Company)\b/g)].map((match) => match[0]);
  assert.ok(named.length > 0, 'the agreement page names the company');
  assert.deepEqual([...new Set(named)], [COMPANY], 'the agreement page names the company as the structured data does, and in no other way');
  for (const path of pages().filter((page) => page !== 'index.html')) assert.doesNotMatch(read(path), /application\/ld\+json/, path);
});
