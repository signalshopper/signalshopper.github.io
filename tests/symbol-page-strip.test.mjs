// The view strip on the Symbols page (src/symbol-page.js, src/view-strip-wiring.js): one tile for each card the
// page shows, in the page's order, the card in view marked, a press that brings its card up under the strip, and the
// page kept clear under the strip, so what the browser brings into view is not behind it.
// The page runs here in the small stand-in for a browser's document, on a host page shaped as the site's is: a bar
// with the symbol's picker and a Views button, the panels, and a desk's own notes under them.
//
// Every provider, symbol, feed, name and number here is invented for the test. None is market data.
//
// The stand-in lays nothing out: where the page reads a place on the screen, the test says it (world.layout), and
// where it reads how far the page has scrolled, the test says that too (world.window).
//
// This test is the front end's own, brought here with the script it holds. It differs from the front end's in how the
// scripts are loaded: the site's package.json does not mark .js files as modules, so they are copied into a folder that does.

import test from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { world, focus, Element, resized } from './stand-in-document.mjs';

const scripts = mkdtempSync(join(tmpdir(), 'symbol-page-strip-'));
const load = (one) => import(pathToFileURL(join(scripts, one)));
cpSync(new URL('../signals/src/', import.meta.url), scripts, { recursive: true });
writeFileSync(join(scripts, 'package.json'), '{"type":"module"}');
const { DESK } = await load('desk-config.js');
const { SIGN_IN_EVENT } = await load('desk.js');

// ---- An invented host page --------------------------------------------------------------------------------------

const body = new Element('body');
body.connected = true;
const byId = {};
function put(parent, tag, id, props = {}) {
  const node = Object.assign(new Element(tag), props);
  if (id) { node.setAttribute('id', id); byId[id] = node; }
  parent.append(node);
  return node;
}
// The bar: the symbol's picker, its star, the expected move and the Views button, as the site writes it.
const bar = put(body, 'div', '', { className: 'strip' });
const row = put(bar, 'div', '', { className: 'row chooser' });
put(row, 'signal-picker', 'symbol');
put(row, 'button', 'watch');
put(row, 'span', 'move');
const picker = put(row, 'details', 'view-picker');
put(put(picker, 'summary'), 'span', 'view-count');
const show = put(picker, 'div', 'show');
for (const id of ['page-error', 'empty', 'runs', 'why', 'locked']) put(body, 'div', id);
const panels = put(body, 'main', 'panels');
put(body, 'div', 'why-foot');
const desk = put(body, 'signal-desk-notes', 'desk', { hidden: true });

const kept = new Map();
const heard = {}; // what the page listens for on the window: scroll, resize, a sign-in
const went = []; // each card the page brought into view, and how
Element.prototype.scrollIntoView = function scrollIntoView(options) { went.push({ id: this.dataset.id || this.getAttribute('id'), options, margin: this.style.scrollMarginTop }); };
Object.assign(document, { body, title: 'Symbols', getElementById: (id) => byId[id] ?? null });
Object.defineProperty(document, 'activeElement', { get: () => (focus.node?.isConnected ? focus.node : body) });
Object.defineProperty(body, 'activeElement', { get: () => document.activeElement }); // here the page's root node is its body
Object.assign(globalThis, {
  window: { addEventListener() {} },
  addEventListener: (type, run) => { (heard[type] ??= []).push(run); },
  dispatchEvent: (event) => { for (const run of heard[event.type] || []) run(event); return true; },
  location: { href: 'https://site.example/signals/symbol.html', search: '' },
  history: { replaceState() {} },
  localStorage: { getItem: (key) => kept.get(key) ?? null, setItem: (key, value) => { kept.set(key, String(value)); }, removeItem: (key) => { kept.delete(key); } },
});
// The site keeps 18 pixels clear at the top of the window of its own accord (scroll-padding-top).
document.documentElement.style.scrollPaddingTop = '18px';

// ---- Invented providers and feeds -------------------------------------------------------------------------------

// INVA: two invented heat maps (one name, two providers), zones and a profile. INVB: one heat map and the zones.
// INVC: one heat map alone.
world.answers['providers.json'] = {
  format: 'signalshopper.providers/1',
  providers: [
    { id: 'inv-one', name: 'Invented provider one (made-up numbers)', sample: true, grid: 'providers/inv-one/grid-{symbol}.json', profile: 'providers/inv-one/profile-{symbol}.json', symbols: ['INVA', 'INVB', 'INVC'] },
    { id: 'inv-two', name: 'Invented provider two (made-up numbers)', sample: true, grid: 'providers/inv-two/grid-{symbol}.json', symbols: ['INVA'] },
    { id: 'inv-zones', name: 'Invented zones (made-up numbers)', sample: true, zones: 'providers/inv-zones/zones-{symbol}.json', symbols: ['INVA', 'INVB'] },
  ],
};

// The stand-in makes a plain element of any tag. The page makes its strip with document.createElement, so here,
// and for the strip alone, it is given the real one, made as a browser makes a custom element.
const { SignalViewStrip } = await load('signal-view-strip.js');
const makeElement = document.createElement;
document.createElement = (tag) => {
  if (tag !== 'signal-view-strip') return makeElement(tag);
  const made = new SignalViewStrip();
  made.localName = tag;
  return made;
};
await load('symbol-page.js');
rmSync(scripts, { recursive: true, force: true });
document.createElement = makeElement;
const settle = () => new Promise((resolve) => { setTimeout(resolve, 0); });
for (let i = 0; i < 50 && !panels.children.length; i += 1) await settle();
const frame = async () => { await settle(); await settle(); };

const strip = body.querySelector('signal-view-strip');
strip.connected = true; // the page has put it in, so it is on the page
const tiles = () => [...strip.shadowRoot.querySelectorAll('button.tile')].map((tile) => {
  const by = tile.querySelector('.by');
  return by.hidden ? tile.querySelector('.name').textContent : `${tile.querySelector('.name').textContent} · ${by.textContent}`;
});
const tile = (n) => strip.shadowRoot.querySelectorAll('button.tile')[n];
const panel = (id) => panels.querySelector(`[data-id="${id}"]`);
const order = () => [...panels.children].map((one) => one.dataset.id);
const chip = (key) => show.querySelector(`[data-view="${key}"]`);

/** Another symbol, with every view on show. */
async function choose(symbol) {
  kept.delete('signalshopper.symbolPage');
  byId.symbol.value = symbol;
  byId.symbol.dispatchEvent({ type: 'change' });
  await frame();
}

/** Someone signs in on this page, or out, as the page's own sign-in says it. */
async function signIn(on) {
  if (on) kept.set('signalshopper.desk', JSON.stringify({ url: DESK.url, access_token: 'invented-token', refresh_token: 'invented-again', expires_at: 4102444800, user: { id: 'invented-reader' } }));
  else kept.delete('signalshopper.desk');
  globalThis.dispatchEvent({ type: SIGN_IN_EVENT });
  await frame();
}

// ---- Where it is, and the tiles of each state -------------------------------------------------------------------

test('the strip sits just over the panels, under the bar, the run lines and a locked provider\'s card, and the bar stands over it', () => {
  assert.equal(strip.localName, 'signal-view-strip');
  assert.equal(strip.id, 'view-strip');
  assert.equal(strip.nextElementSibling, panels);
  assert.equal(strip.previousElementSibling, byId.locked);
  // The bar's own lists, the symbol's and the Views, open downwards over the tiles, not behind them.
  assert.equal(bar.style.zIndex, '21');
});

test('signed out: a tile for each panel in the page\'s order, named as its head says, and none for a desk\'s notes', async () => {
  await signIn(false);
  assert.deepEqual(order(), ['grid:inv-one', 'grid:inv-two', 'zones:inv-zones', 'profile:inv-one']);
  // Two heat maps have one name: each tile says whose it is, as its panel's head does. A card alone of its name
  // says no more than its name.
  assert.deepEqual(tiles(), ['Heat map · Invented provider one', 'Heat map · Invented provider two', 'Probability zones', 'Profile']);
  assert.deepEqual(strip.tiles.map((one) => one.key), order());
  // A screen reader hears the two apart.
  assert.equal(tile(0).getAttribute('aria-label'), 'Heat map, Invented provider one');
  assert.equal(tile(2).hasAttribute('aria-label'), false);
  // A tile's drawing is its card's kind, though its key is the card's own.
  assert.deepEqual(strip.tiles.map((one) => one.icon), ['grid', 'grid', 'zones', 'profile']);
  assert.equal(strip.hidden, false);
});

test('signed in: a desk\'s own notes have a tile too, where the card is, under the panels', async () => {
  await signIn(true);
  desk.hidden = false;
  desk.dispatchEvent({ type: 'ss-desk' });
  await frame();
  assert.deepEqual(tiles(), ['Heat map · Invented provider one', 'Heat map · Invented provider two', 'Probability zones', 'Profile', 'Your desk’s notes']);
  assert.equal(strip.tiles.at(-1).key, 'desk');
  // A site with no desks draws no notes: no tile.
  desk.setAttribute('off', '');
  desk.dispatchEvent({ type: 'ss-desk' });
  await frame();
  assert.deepEqual(tiles().at(-1), 'Profile');
  desk.removeAttribute('off');
  desk.dispatchEvent({ type: 'ss-desk' });
  await frame();
  await signIn(false);
  assert.deepEqual(tiles().at(-1), 'Profile');
});

test('a card hidden by its × or its chip has no tile, and has it back when it is shown again', async () => {
  panel('zones:inv-zones').querySelector('.close').click();
  await frame();
  assert.deepEqual(tiles(), ['Heat map · Invented provider one', 'Heat map · Invented provider two', 'Profile']);
  // Both heat maps go with their one chip. The profile is left alone: one card needs no strip.
  chip('grid').click();
  await frame();
  assert.deepEqual(tiles(), []);
  assert.equal(strip.hidden, true);
  chip('grid').click();
  chip('zones').click();
  await frame();
  assert.deepEqual(tiles(), ['Heat map · Invented provider one', 'Heat map · Invented provider two', 'Probability zones', 'Profile']);
});

test('a card that has read its feed is named anew, and one whose feed could not be read keeps its tile and its kind\'s name', async () => {
  const profile = panel('profile:inv-one').querySelector('signal-profile');
  profile.dispatchEvent({ type: 'ss-loaded', detail: { kind: 'profile', feeds: [{ symbol: 'INVA', valueName: 'invented gamma', asOf: '2026-12-03T21:00:00Z' }] } });
  await frame();
  assert.equal(tiles().at(-1), 'Invented gamma profile');
  // The zones' feed never came in: its panel is still on the page, with the words the view writes for a fault,
  // and its tile is named as its head is.
  assert.equal(tiles()[2], 'Probability zones');
  // A feed of another symbol, come in late, renames nothing.
  profile.dispatchEvent({ type: 'ss-loaded', detail: { kind: 'profile', feeds: [{ symbol: 'INVB', valueName: 'another value' }] } });
  await frame();
  assert.equal(tiles().at(-1), 'Invented gamma profile');
});

test('another symbol: the tiles follow its cards, and a name no longer shared says no more than itself', async () => {
  await choose('INVB');
  assert.deepEqual(tiles(), ['Heat map', 'Probability zones', 'Profile']);
  assert.deepEqual(strip.tiles.map((one) => one.key), ['grid:inv-one', 'zones:inv-zones', 'profile:inv-one']);
  // One card and one alone needs no way to jump to it: no strip.
  await choose('INVC');
  assert.deepEqual(order(), ['grid:inv-one', 'profile:inv-one']);
  assert.equal(strip.hidden, false);
  chip('profile').click();
  await frame();
  assert.equal(strip.hidden, true);
  chip('profile').click();
  await choose('INVA');
  assert.equal(tiles().length, 4);
});

// ---- The card in view, and a press ------------------------------------------------------------------------------

// A layout of the page scrolled down: the strip stuck at the top of the window, 124 pixels tall (54 as a row of
// icons), and the cards in two columns as the site lays them out on a wide screen, the first two side by side.
function laidOut(tops, scrollY = 2000, tall = 124.2) {
  const boxes = new Map([[strip, { top: 0, bottom: tall, height: tall }]]);
  for (const [id, [top, bottom]] of Object.entries(tops)) boxes.set(panel(id), { top, bottom, height: bottom - top });
  boxes.set(bar, { top: -100, bottom: -40, height: 60 });
  world.layout = (node) => (boxes.has(node) ? { rect: boxes.get(node) } : null);
  world.window = { scrollY, innerHeight: 900 };
  document.documentElement.scrollHeight = 6000;
}
const scrolled = async () => { for (const run of heard.scroll || []) run(); await frame(); };
const clear = () => document.documentElement.style.scrollPaddingTop; // what the page keeps clear at the top

test('the tile of the card in view is marked as the page scrolls, and of two cards side by side the left one', async () => {
  laidOut({ 'grid:inv-one': [-900, -40], 'grid:inv-two': [-24, 700], 'zones:inv-zones': [716, 1400], 'profile:inv-one': [716, 1300] });
  await scrolled();
  assert.equal(strip.current, 'grid:inv-two');
  laidOut({ 'grid:inv-one': [-1700, -840], 'grid:inv-two': [-824, -100], 'zones:inv-zones': [120, 800], 'profile:inv-one': [120, 700] }, 2800);
  await scrolled();
  assert.equal(strip.current, 'zones:inv-zones');
});

test('a press on a tile brings its card up just under the strip, moves the focus to it and marks it, beside another card too', async () => {
  went.length = 0;
  tile(3).click();
  await frame();
  const last = went.at(-1);
  assert.equal(last.id, 'profile:inv-one');
  assert.deepEqual(last.options, { behavior: 'smooth', block: 'start' });
  // Under the strip, not behind it: the page keeps the strip's 124.2 pixels rounded up and 12 under it clear at the
  // top, so the card needs no margin of its own, and has none (the site gives a card one of 10 pixels).
  assert.equal(clear(), `${125 + 12}px`);
  assert.equal(last.margin, '0px');
  assert.equal(focus.node, panel('profile:inv-one'));
  assert.equal(focus.options.preventScroll, true);
  // The page has brought it there: the profile is beside the zones, at the line, and its tile is the one marked.
  // It lands at 137.4, as it does in a browser: the strip's fraction of a pixel is below the line, not over it.
  laidOut({ 'grid:inv-one': [-1700, -840], 'grid:inv-two': [-824, -100], 'zones:inv-zones': [137.4, 800], 'profile:inv-one': [137.4, 700] }, 2800);
  await scrolled();
  assert.equal(strip.current, 'profile:inv-one');
  // Once the page has come to rest, the reader scrolls up by hand: the mark is the page's own again.
  await new Promise((resolve) => { setTimeout(resolve, 200); });
  laidOut({ 'grid:inv-one': [-1660, -800], 'grid:inv-two': [-784, -60], 'zones:inv-zones': [177.4, 840], 'profile:inv-one': [177.4, 740] }, 2760);
  await scrolled();
  assert.equal(strip.current, 'zones:inv-zones');
  // And down again by hand, the two back at the line: the reader moved the page, so of the two the left one.
  laidOut({ 'grid:inv-one': [-1700, -840], 'grid:inv-two': [-824, -100], 'zones:inv-zones': [137.4, 800], 'profile:inv-one': [137.4, 700] }, 2800);
  await scrolled();
  assert.equal(strip.current, 'zones:inv-zones');
});

test('the Views list\'s arrow goes to a panel as its tile does, under the strip and not behind it', async () => {
  went.length = 0;
  show.querySelectorAll('.view-option').find((option) => option.querySelector('[data-view="zones"]')).querySelector('.jump').click();
  await frame();
  assert.equal(went.at(-1).id, 'zones:inv-zones');
  assert.equal(went.at(-1).margin, '0px');
  assert.equal(focus.node, panel('zones:inv-zones'));
  assert.equal(picker.open, false);
});

test('a host page that keeps its bar at the top of the window has the strip stay under the bar, and a card under the two', async () => {
  bar.style.position = 'sticky';
  laidOut({ 'grid:inv-one': [-900, -40], 'grid:inv-two': [-24, 700], 'zones:inv-zones': [716, 1400], 'profile:inv-one': [716, 1300] });
  went.length = 0;
  tile(2).click();
  await frame();
  // The bar is 60 tall: the strip stays 60 down, and the card is brought 60 lower. The press came before the page
  // had caught up with the bar, so the card's margin makes up the 60; after it, the page keeps the 60 clear too.
  assert.equal(strip.style.top, '60px');
  assert.equal(went.at(-1).margin, '60px');
  assert.equal(clear(), `${60 + 125 + 12}px`);
  tile(3).click();
  await frame();
  assert.equal(went.at(-1).margin, '0px');
  bar.style.position = '';
  await scrolled();
  assert.equal(strip.style.top, '');
  assert.equal(clear(), `${125 + 12}px`);
});

// ---- The page kept clear under the strip --------------------------------------------------------------------------

test('while the strip is on show, the page keeps it and 12 pixels under it clear at the top of the window, and with no strip what it kept before', async () => {
  laidOut({ 'grid:inv-one': [-900, -40], 'grid:inv-two': [-24, 700], 'zones:inv-zones': [716, 1400], 'profile:inv-one': [716, 1300] });
  await scrolled();
  // What the browser brings into view of its own accord, such as a control the reader tabs to up the page, it
  // brings under this, and so under the strip.
  assert.equal(clear(), `${125 + 12}px`);
  // One card on show: no strip, and the site's own 18 pixels again.
  await choose('INVC');
  chip('profile').click();
  await frame();
  assert.equal(strip.hidden, true);
  assert.equal(clear(), '18px');
  chip('profile').click();
  await frame();
  assert.equal(strip.hidden, false);
  assert.equal(clear(), `${125 + 12}px`);
  await choose('INVA');
});

test('as a row of icons the strip is lower, and the page keeps less clear; a strip the page empties itself takes its space with it', async () => {
  // A narrow or a short window: the strip turns to icons, and its size is heard.
  laidOut({ 'grid:inv-one': [-900, -40], 'grid:inv-two': [-24, 700], 'zones:inv-zones': [716, 1400], 'profile:inv-one': [716, 1300] }, 2000, 54);
  resized();
  await frame();
  assert.equal(clear(), `${54 + 12}px`);
  // The Providers page empties its strip itself, for a locked provider and for the licence's panel (src/app.js).
  strip.tiles = [];
  resized();
  await frame();
  assert.equal(strip.hidden, true);
  assert.equal(clear(), '18px');
  laidOut({ 'grid:inv-one': [-900, -40], 'grid:inv-two': [-24, 700], 'zones:inv-zones': [716, 1400], 'profile:inv-one': [716, 1300] });
  await choose('INVA');
  assert.equal(strip.hidden, false);
  assert.equal(clear(), `${125 + 12}px`);
});

// ---- Tab after a press ------------------------------------------------------------------------------------------

// The stand-in has no Tab key. tab() moves the focus as Chromium does, where both readers of 19 December measured it:
// in the page's order; into a card drawn in its own shadow root; past what is hidden, disabled or in a closed list;
// and past every control of a card drawn in its own shadow root while that card has a negative tabindex, unless the
// focus is in that card now. A card the focus leaves hears it (blur), as in Chromium: a card drawn in its own shadow
// root hears it when the focus leaves the whole card, not when it goes from the card into its own controls there.
const CONTROLS = ['button', 'a', 'input', 'select', 'textarea', 'summary'];
const within = (node, box) => { for (let at = node; at; at = at.parentNode ?? at.host) if (at === box) return true; return false; };
function walk() {
  const all = [];
  const go = (node, skipped) => {
    let kids = node.childNodes.filter((one) => one instanceof Element);
    if (node.localName === 'details' && !node.hasAttribute('open')) kids = kids.filter((one) => one.localName === 'summary');
    for (const one of kids) {
      if (one.hidden) continue;
      const said = one.hasAttribute('tabindex') ? one.tabIndex : null;
      const control = CONTROLS.includes(one.localName) && (one.localName !== 'a' || one.hasAttribute('href'));
      all.push({ node: one, stop: !skipped && !one.hasAttribute('disabled') && (said === null ? control : said >= 0) });
      if (one.shadowRoot) go(one.shadowRoot, skipped || (said !== null && said < 0 && !within(focus.node, one)));
      else go(one, skipped);
    }
  };
  go(body, false);
  return all;
}
const stops = () => walk().filter((one) => one.stop).map((one) => one.node);
function tab(back = false) {
  const all = walk();
  const from = focus.node;
  const at = all.findIndex((one) => one.node === from);
  const step = back ? -1 : 1;
  let next = null;
  for (let i = 1; i <= all.length && !next; i += 1) {
    const one = all[(((at < 0 ? (back ? 0 : -1) : at) + step * i) % all.length + all.length) % all.length];
    if (one.stop) next = one.node;
  }
  // A move into a card's own shadow root is not heard by the card; any other move away from it is.
  const behind = (node, host) => { for (let at = node; at; at = at.parentNode ?? at.host) if (at.host === host) return true; return false; };
  if (from && !behind(next, from)) from.dispatchEvent(new Event('blur'));
  for (let up = from; up; up = up.parentNode ?? up.host) if (up.host && !behind(next, up.host)) up.host.dispatchEvent(new Event('blur'));
  next.focus();
}
/** A whole lap: as many presses as the page has stops, each stop as its place on a page just loaded (-1: none). */
function lap(fresh, back = false) {
  const seen = [];
  for (let i = 0; i < fresh.length; i += 1) { tab(back); seen.push(fresh.indexOf(focus.node)); }
  return seen;
}
/** The same lap on a page just loaded, from the stop at `from`. */
const turn = (fresh, from, back = false) => fresh.map((_, i) => ((from + (back ? -1 : 1) * (i + 1)) % fresh.length + fresh.length) % fresh.length);

test('after a press on a tile, a whole lap of Tab and one of Shift+Tab each reach every control, a card drawn in its own shadow root\'s too', async () => {
  await signIn(true);
  desk.hidden = false;
  // On the site a desk's notes are drawn in their own shadow root (src/signal-desk-notes.js). Here they are given
  // one, with two invented controls, as the Providers page's cards all are.
  HTMLElement.prototype.attachShadow.call(desk);
  const notes = ['one', 'two'].map((name) => Object.assign(document.createElement('button'), { className: `invented-${name}` }));
  desk.shadowRoot.append(...notes);
  desk.dispatchEvent({ type: 'ss-desk' });
  await frame();
  assert.equal(strip.tiles.at(-1).key, 'desk');
  const fresh = stops();
  for (const note of notes) assert.ok(fresh.includes(note));

  for (const [n, card] of [[strip.tiles.length - 1, desk], [2, panel('zones:inv-zones')]]) {
    card.removeAttribute('tabindex'); // as on a page just loaded
    assert.deepEqual(stops(), fresh);
    tile(n).focus();
    tile(n).click();
    await frame();
    assert.equal(focus.node, card);
    // While the focus is on it, the card keeps what lets it hold the focus: in a browser, without it the focus
    // would fall back to the page. It is not a stop of its own.
    assert.equal(card.getAttribute('tabindex'), '-1');
    // The first Tab goes into the card, as before the mend.
    tab();
    const first = fresh.indexOf(focus.node);
    assert.equal(fresh[first], card === desk ? notes[0] : fresh.find((one) => within(one, card)));
    // On from there, a whole lap of Tab, then one of Shift+Tab: each reaches every control, in the order of a page
    // just loaded, the card's own as well.
    assert.deepEqual(lap(fresh), turn(fresh, first));
    assert.deepEqual(lap(fresh, true), turn(fresh, first, true));
    assert.equal(card.hasAttribute('tabindex'), false);
    // And from the press straight back up the page with Shift+Tab, a lap the other way.
    tile(n).focus();
    tile(n).click();
    await frame();
    assert.equal(focus.node, card);
    tab(true);
    const before = fresh.indexOf(focus.node);
    assert.ok(before >= 0);
    assert.deepEqual(lap(fresh, true), turn(fresh, before, true));
    assert.deepEqual(lap(fresh), turn(fresh, before));
    assert.equal(card.hasAttribute('tabindex'), false);
  }
  // A card with a tabindex of its own keeps it: the strip takes off only what it gave.
  const own = panel('profile:inv-one');
  own.setAttribute('tabindex', '-1');
  tile(3).focus();
  tile(3).click();
  await frame();
  assert.equal(focus.node, own);
  tab();
  tab(true);
  tab(true);
  assert.equal(own.getAttribute('tabindex'), '-1');
  own.removeAttribute('tabindex');
  await signIn(false);
});

// ---- Shift+Tab while a press still slides the page ----------------------------------------------------------------

// The stand-in neither lays a page out nor slides it. Here the page is laid out as the site lays it out on a wide
// screen, the strip stuck at the top, and a smooth scrollIntoView slides it as Chromium does: a little each frame, most
// of the way early on, so the page is still on its way 0.35 to 0.65 s after the press. A scroll the page asks for on
// the way ends the slide where it is, as the CSSOM View says and Chromium does, a scroll of nothing too. A control of a
// card stands 40 pixels above the card's foot and is 27 tall, as a heat map's "Priced by" does. As in a browser, the
// window hears a focusin when the focus moves: from the control, or for one in a shadow root from the outermost
// element that holds that root. A move from a card into its own shadow root is heard on that root and not by the
// window, as in a browser, where the card is then both where the focus went and where it came from. A desk's notes
// stand under the panels, with a control 40 pixels above their foot as well.
test('a Shift+Tab while a press still slides the page ends the slide where it is, so the control it reaches stays in sight under the strip', async () => {
  const TALL = 124.2; // the strip
  let kept = 0; // what the page keeps over it: its own bar, where a part of this test has one
  let bar = byId.symbol;
  while (bar.parentElement && bar.parentElement !== body) bar = bar.parentElement;
  const PAGE = { 'grid:inv-one': [1100, 1960], 'grid:inv-two': [1976, 2700], 'zones:inv-zones': [2716, 3400], 'profile:inv-one': [2716, 3300], desk: [3416, 3900] };
  const keyOf = (node) => (node === desk ? 'desk' : node.dataset?.id);
  const cardOf = (node) => { for (let at = node; at; at = at.parentNode ?? at.host) if (PAGE[keyOf(at)]) return at; return null; };
  world.layout = (node) => {
    if (node === strip) return { rect: { top: kept, bottom: kept + TALL, height: TALL } };
    if (node === bar) return { rect: { top: 0, bottom: kept, height: kept } };
    if (node.getRootNode().host === strip) return { rect: { top: kept + 8, bottom: kept + 110, height: 102 } }; // a tile
    const card = cardOf(node);
    if (!card) return null;
    const [top, bottom] = PAGE[keyOf(card)];
    const [from, to] = node === card ? [top, bottom] : [bottom - 40, bottom - 13];
    return { rect: { top: from - scrollY, bottom: to - scrollY, height: to - from } };
  };
  world.window = { scrollY: 1300, innerHeight: 900 };
  document.documentElement.scrollHeight = 6000;
  let slide = []; // the places the page has yet to pass, a frame each
  let asked = 0; // the scrolls the page asked for by itself
  const place = (y) => { world.window.scrollY = y; for (const run of heard.scroll || []) run(); };
  const onward = async (frames = 99) => { for (let i = 0; i < frames && slide.length; i += 1) { place(slide.shift()); await settle(); } };
  const recorded = Element.prototype.scrollIntoView;
  const focused = Element.prototype.focus;
  // As in a browser, a button shows its focus when the keyboard brought it, and not when a pointer pressed it.
  const matched = Element.prototype.matches;
  let byKeys = true;
  Element.prototype.matches = function matches(selector) { return selector === ':focus-visible' ? focus.node === this && byKeys : matched.call(this, selector); };
  Element.prototype.scrollIntoView = function scrollIntoView(options) {
    recorded.call(this, options);
    const to = PAGE[keyOf(this)][0] - parseFloat(this.style.scrollMarginTop || 0) - parseFloat(clear());
    const from = scrollY;
    slide = options?.behavior === 'smooth' ? Array.from({ length: 12 }, (_, i) => Math.round(from + (to - from) * (1 - (1 - (i + 1) / 12) ** 3))) : [to];
  };
  const outermost = (node) => { let seen = node; for (let at = node; at; at = at.parentNode ?? at.host) if (at.host) seen = at.host; return seen; };
  Element.prototype.focus = function focusing(options) {
    const from = focus.node;
    focused.call(this, options);
    // The browser's own scroll to a control that takes the focus, as Chromium makes it, ends a slide where it is.
    if (!options?.preventScroll) slide = [];
    const root = this.getRootNode();
    if (root.host && root.host === from) root.dispatchEvent({ type: 'focusin', target: this });
    if (from && from !== this && outermost(from) === outermost(this)) return;
    for (const run of heard.focusin || []) run({ type: 'focusin', target: outermost(this), composedPath: () => [this] });
  };
  globalThis.scrollBy = (x, y) => { asked += 1; slide = []; place(scrollY + y); };
  const at = (key) => strip.tiles.findIndex((one) => one.key === key);
  const press = async (key) => { tile(at(key)).focus(); tile(at(key)).click(); await settle(); };
  const rest = () => new Promise((resolve) => { setTimeout(resolve, 200); }); // the page is taken to have arrived
  try {
    await rest(); // the presses of the tests above have arrived
    await scrolled();
    assert.equal(clear(), `${125 + 12}px`);

    // A press on the zones' tile: the page slides from 1300 towards 2579, where the zones are just under the strip.
    await press('zones:inv-zones');
    assert.equal(slide.at(-1), 2716 - 137);
    await onward(6);
    // Half the frames on, the reader goes back up the page with Shift+Tab, to the last control of the heat map above.
    tab(true);
    const control = focus.node;
    assert.ok(within(control, panel('grid:inv-two')));
    const there = scrollY;
    assert.ok(there > 1300 && there < 2579, `the page is still on its way, at ${there}`);
    await onward();
    // The slide ended where it was, and the control is in sight under the strip, not behind it nor out of the window.
    const { top, bottom } = control.getBoundingClientRect();
    assert.ok(top >= TALL && bottom <= 900, `the focused control stands at ${top} to ${bottom}; the strip ends at ${TALL}`);
    assert.equal(scrollY, there);
    assert.equal(asked, 1);
    // One slide, ended once: a second Shift+Tab before the page is taken to be at rest asks for nothing more.
    tab(true);
    assert.equal(asked, 1);
    await rest();

    // A Tab on into the card's own controls, while the page slides. The browser's own scroll to the control ends the
    // slide where it is; two frames on, the page asks for it again from there, and the card arrives.
    world.window.scrollY = 1300;
    await scrolled();
    await press('zones:inv-zones');
    await onward(6);
    tab();
    assert.ok(within(focus.node, panel('zones:inv-zones')));
    const stopped = scrollY;
    await frame();
    await frame();
    assert.ok(slide.length && scrollY === stopped, 'the slide is asked for again from where it stopped');
    await onward();
    assert.equal(scrollY, 2716 - 137);
    assert.equal(asked, 1);
    await rest();

    // Once the page is at rest, a Shift+Tab asks for no scroll: the browser brings the control under the strip itself.
    tab(true);
    tab(true);
    assert.equal(asked, 1);

    // Another card asked for on the way, with no move of the focus first: the new slide is not ended by the focus its
    // own card takes, and goes on to that card.
    world.window.scrollY = 1300;
    await scrolled();
    await press('zones:inv-zones');
    await onward(4);
    strip.dispatchEvent({ type: 'jump', detail: { key: 'profile:inv-one' } });
    assert.equal(focus.node, panel('profile:inv-one'));
    await onward();
    assert.equal(scrollY, 2716 - 137);
    assert.equal(asked, 1);
    await rest();

    // As Chrome does, the page can be further along than it tells the script: the slide ends some pixels past where the
    // script saw the page, a frame later, with the control's top behind the strip. Two frames on the control is asked
    // for, and stands whole under the strip.
    const brought = []; // the controls asked for
    const slid = Element.prototype.scrollIntoView;
    const ends = globalThis.scrollBy;
    let past = 0; // how many pixels further along the page is
    globalThis.scrollBy = (x, y) => { ends(x, y); requestAnimationFrame(() => place(scrollY + past)); };
    Element.prototype.scrollIntoView = function scrollIntoView(options) {
      if (PAGE[keyOf(this)]) { slid.call(this, options); return; }
      brought.push({ control: this, options });
      const box = this.getBoundingClientRect();
      if (box.top < parseFloat(clear())) place(scrollY - (parseFloat(clear()) - box.top));
      else if (box.bottom > innerHeight) place(scrollY + (box.bottom - innerHeight));
    };
    // A press on the zones' tile, and a Shift+Tab half way: the slide ends with the control `top` pixels down the window.
    const caught = async (top) => {
      world.window.scrollY = 1300;
      await scrolled();
      await press('zones:inv-zones');
      await onward(6);
      past = 0;
      tab(true);
      const last = focus.node;
      past = last.getBoundingClientRect().top - top;
      return last;
    };
    try {
      let last = await caught(100);
      await frame();
      await frame();
      await frame();
      assert.deepEqual(brought.map((one) => one.control === last && one.options), [{ behavior: 'auto', block: 'nearest' }]);
      assert.ok(last.getBoundingClientRect().top >= TALL, `the focused control stands at ${last.getBoundingClientRect().top}; the strip ends at ${TALL}`);
      await rest();

      // Carried out of the window above the strip, it is brought back the same way.
      brought.length = 0;
      last = await caught(-60);
      await frame();
      await frame();
      await frame();
      assert.equal(brought.length, 1);
      assert.ok(last.getBoundingClientRect().top >= TALL);
      await rest();

      // Left under the window's foot, as in a short window, it is brought up into it the same way.
      brought.length = 0;
      last = await caught(innerHeight + 15);
      await frame();
      await frame();
      await frame();
      assert.equal(brought.length, 1, 'a control under the window\'s foot is asked for');
      assert.ok(last.getBoundingClientRect().bottom <= innerHeight);
      await rest();

      // Its box just under the strip and its ring behind it: it is brought clear, ring and all.
      brought.length = 0;
      last = await caught(TALL + 3);
      await frame();
      await frame();
      await frame();
      assert.equal(brought.length, 1, 'a ring behind the strip');
      assert.ok(last.getBoundingClientRect().top - 4 >= TALL);
      await rest();

      // A pointer pressed that control instead: the page stays, so the release finds the control that was pressed.
      brought.length = 0;
      byKeys = false;
      last = await caught(TALL + 3);
      await frame();
      await frame();
      await frame();
      assert.equal(brought.length, 0, 'a press does not move the page');
      assert.ok(Math.abs(last.getBoundingClientRect().top - (TALL + 3)) < 1);
      byKeys = true;
      await rest();

      // A control drawn in a card's own shadow root, as every view's are: it is known there as the one in focus.
      const drawn = document.createElement('div');
      panel('grid:inv-two').append(drawn);
      HTMLElement.prototype.attachShadow.call(drawn);
      drawn.shadowRoot.append(document.createElement('button'));
      brought.length = 0;
      last = await caught(100);
      assert.equal(last.getRootNode(), drawn.shadowRoot);
      await frame();
      await frame();
      await frame();
      assert.deepEqual(brought.map((one) => one.control === last), [true], 'a control in a shadow root');
      assert.ok(last.getBoundingClientRect().top >= TALL);
      await rest();
      drawn.remove();

      // The page keeps a bar of its own over the strip. A control wholly behind that bar, and so not behind the strip, is
      // brought into sight. One that is in the bar is in sight there, and is not asked for.
      bar.style.position = 'sticky';
      kept = 75;
      await scrolled();
      assert.equal(clear(), `${75 + 125 + 12}px`);
      brought.length = 0;
      last = await caught(35);
      await frame();
      await frame();
      await frame();
      assert.equal(brought.length, 1, 'a control behind the bar');
      assert.ok(last.getBoundingClientRect().top >= 75 + TALL);
      await rest();
      brought.length = 0;
      last = await caught(35);
      last.getRootNode().elementFromPoint = () => last; // it is what the window shows there
      await frame();
      await frame();
      await frame();
      delete last.getRootNode().elementFromPoint;
      assert.equal(brought.length, 0, 'a control that is seen there');
      await rest();
      bar.style.position = '';
      kept = 0;
      await scrolled();

      // In sight under the strip, it is left where the reader saw it.
      brought.length = 0;
      await caught(300);
      await frame();
      await frame();
      await frame();
      assert.equal(brought.length, 0, 'a control in sight is not moved');
      await rest();

      // A new press before the two frames are over: the page slides to its card, and the control is not asked for.
      await caught(100);
      strip.dispatchEvent({ type: 'jump', detail: { key: 'profile:inv-one' } });
      await frame();
      await frame();
      await frame();
      assert.equal(brought.length, 0, 'a new press is not held up');
      await onward();
      await rest();

      // The focus moved on before the two frames are over: the control it left is not asked for.
      last = await caught(100);
      tab(true);
      await frame();
      await frame();
      await frame();
      assert.equal(brought.some((one) => one.control === last), false, 'a control the focus has left is not asked for');
      await rest();

      // Back into the strip itself, which is always in sight: a tile is not asked for.
      brought.length = 0;
      world.window.scrollY = 1300;
      await scrolled();
      await press('zones:inv-zones');
      await onward(6);
      tile(0).focus();
      await frame();
      await frame();
      await frame();
      assert.equal(brought.length, 0, 'a tile is not asked for');
      await rest();
    } finally {
      globalThis.scrollBy = ends;
      Element.prototype.scrollIntoView = slid;
      asked = 1;
    }

    // Each guard of the slide asked for again after a plain Tab, held by a part of its own.
    const slides = () => went.length; // the slides the page asked for, each press's own as well

    // Only once the page has stopped: a press with no Tab asks for its slide once, and not again on the way, though
    // the card's own focus moves the focus into the card.
    world.window.scrollY = 1300;
    await scrolled();
    let before = slides();
    await press('zones:inv-zones');
    await onward();
    assert.equal(scrollY, 2716 - 137);
    assert.equal(slides() - before, 1, 'one slide for one press');
    await rest();

    // Only while the card has not arrived: a Tab into the card once the slide has brought it, before the page is taken
    // to be at rest, asks for no slide.
    world.window.scrollY = 1300;
    await scrolled();
    await press('zones:inv-zones');
    await onward();
    assert.equal(scrollY, 2716 - 137);
    before = slides();
    tab();
    assert.ok(within(focus.node, panel('zones:inv-zones')));
    await frame();
    await frame();
    assert.equal(slides(), before, 'no slide for a card already in place');
    await rest();

    // Only when the control stays in the window: in a card too tall for that, a Tab into it on the way leaves the page
    // where the browser's own scroll to the control stopped it. Had the slide gone on, the control would stand from
    // 1081 to 1108 pixels down a window 900 tall, out of sight.
    const zones = PAGE['zones:inv-zones'];
    PAGE['zones:inv-zones'] = [2716, 3700];
    try {
      world.window.scrollY = 1300;
      await scrolled();
      await press('zones:inv-zones');
      await onward(6);
      before = slides();
      tab();
      assert.ok(within(focus.node, panel('zones:inv-zones')));
      const short = scrollY;
      await frame();
      await frame();
      assert.equal(slides(), before, 'no slide that would take the control out of the window');
      assert.equal(slide.length, 0);
      assert.equal(scrollY, short);
    } finally {
      PAGE['zones:inv-zones'] = zones;
    }
    await rest();

    // Heard on the card's own shadow root: a desk's notes are drawn in one, as every card of the Providers page is. A
    // Tab from the desk's notes into their own controls on the way is not heard by the window, and the slide is asked
    // for again from where the browser stopped it all the same, so the notes arrive.
    await signIn(true);
    desk.hidden = false;
    if (!desk.shadowRoot) {
      HTMLElement.prototype.attachShadow.call(desk);
      desk.shadowRoot.append(Object.assign(document.createElement('button'), { className: 'invented-one' }));
    }
    desk.dispatchEvent({ type: 'ss-desk' });
    await frame();
    try {
      assert.equal(strip.tiles.at(-1).key, 'desk');
      world.window.scrollY = 1300;
      await scrolled();
      await press('desk');
      assert.equal(focus.node, desk);
      await onward(6);
      tab();
      assert.ok(focus.node !== desk && within(focus.node, desk));
      const there = scrollY;
      await frame();
      await frame();
      assert.ok(slide.length && scrollY === there, 'the slide is asked for again from where it stopped, for a card in its own shadow root');
      await onward();
      assert.equal(scrollY, 3416 - 137);
      assert.equal(asked, 1);
      await rest();
    } finally {
      desk.hidden = true;
      await signIn(false);
      desk.dispatchEvent({ type: 'ss-desk' });
      await frame();
    }
  } finally {
    Element.prototype.scrollIntoView = recorded;
    Element.prototype.focus = focused;
    Element.prototype.matches = matched;
    delete globalThis.scrollBy;
    focus.node = null;
  }
});

test('a finger\'s tap beside the strip\'s tiles neither focuses nor opens a link behind it, and every other press goes through', async () => {
  await choose('INVA');
  const card = panel('zones:inv-zones');
  const link = document.createElement('a'); // a link of a card, just under the strip or behind it
  card.append(link);
  // What the page has at the finger's own point. Chrome names the link nearest the finger as what is touched, from the
  // first event on, so the events alone do not tell where the finger was. Seen in Chrome, at 768 and at 375 wide.
  let under = null;
  const asked = [];
  const before = body.elementFromPoint;
  body.elementFromPoint = (x, y) => { asked.push([x, y]); return under; };
  const told = (type, target, more = {}) => {
    const event = { type, target, stopped: 0, kept: 0, preventDefault() { this.kept += 1; }, stopPropagation() { this.stopped += 1; }, ...more };
    for (const run of heard[type] || []) run(event);
    return event;
  };
  const touch = (there, target) => {
    under = there;
    told('pointerdown', target);
    told('touchstart', target, { changedTouches: [{ clientX: 150, clientY: 123 }] });
  };
  /** A press as a browser tells it: the hit at the finger's point (null for no hit, undefined for a mouse) and the target. */
  const pressed = (there, target, detail = 1) => {
    if (there !== undefined) touch(there, target);
    else told('pointerdown', target);
    // The browser focuses the control on mousedown, before the click. A card may bring it into view then.
    const down = told('mousedown', target, { detail });
    if (!down.kept && target === link) {
      link.focus();
      link.scrollIntoView();
    }
    const { kept: held, stopped } = told('click', target, { detail });
    assert.equal(down.kept, held, 'the press that gives focus and its click are stopped together');
    assert.equal(down.stopped, held, 'the card never hears the stopped press');
    assert.equal(held, stopped, 'a press is stopped whole or not at all');
    return held ? 'stopped' : 'through';
  };
  try {
    // The browser gives the tap to the link nearest the finger, though the finger came down on the strip.
    byId.watch.focus();
    const moves = went.length;
    assert.equal(pressed(strip, link), 'stopped');
    assert.equal(document.activeElement, byId.watch);
    assert.equal(went.length, moves, 'nothing brought into view');
    assert.deepEqual(asked, [[150, 123]], 'it asks the page about the finger\'s own point');
    assert.equal(pressed(strip, link), 'stopped', 'and the next one too');
    assert.equal(told('click', link, { detail: 1 }).kept, 0, 'the tap is spent');
    touch(strip, link);
    assert.equal(told('click', link, { detail: 1 }).kept, 1, 'a click without a mousedown is still stopped');
    // A tap on a tile, or beside it and given to it, is the strip's own: the window hears the strip.
    assert.equal(pressed(strip, strip), 'through');
    // A finger on the card presses the card, right after a tap on the strip too, and at the strip's very edge.
    assert.equal(pressed(link, link), 'through');
    assert.equal(document.activeElement, link);
    assert.equal(went.length, moves + 1);
    assert.equal(pressed(card, link), 'through');
    // A finger that slid the tiles along pressed nothing. What comes after it is no part of it.
    touch(strip, link);
    assert.equal(pressed(undefined, link), 'through', 'a mouse');
    touch(strip, link);
    assert.equal(told('click', link, { detail: 0 }).kept, 0, 'a key, or a script');
    // A touch with no hit, or no way to ask, still presses what the browser chose.
    assert.equal(pressed(null, link), 'through');
    delete body.elementFromPoint;
    assert.equal(pressed(strip, link), 'through');
    assert.equal(pressed(strip, strip), 'through');
  } finally {
    link.remove();
    if (before) body.elementFromPoint = before; else delete body.elementFromPoint;
  }
});
