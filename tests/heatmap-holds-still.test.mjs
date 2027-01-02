// The symbol page's Heat map holds still under whatever points at it (plan item symbol-page-heat-map-holds-still). The
// line over the map reads the largest gap and nothing else, so it keeps its height and the map under it does not
// move; the details of a cell are in a small panel, in the card's own words: beside the pointer that hovers over the
// cell, or over the cell a finger tapped. Every other page keeps the line as it was. On every page nothing is written
// between a finger's touch and its click: a line that grew then moved the map, and the click fell on another cell.
//
// The real view is drawn in the stand-in document from the demo provider's feed, whose numbers are made up. No
// figure here is from a market. The stand-in lays nothing out: where a test needs places on the screen it says them.
//
// This test is the front end's own, brought here with the script it holds. It differs from the front end's in how the
// scripts are loaded: the site's package.json does not mark .js files as modules, so they are copied into a folder that does.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { world, Element } from './stand-in-document.mjs';

const scripts = mkdtempSync(join(tmpdir(), 'heatmap-holds-still-'));
const load = (name) => import(pathToFileURL(join(scripts, name)));
cpSync(new URL('../signals/src/', import.meta.url), scripts, { recursive: true });
writeFileSync(join(scripts, 'package.json'), '{"type":"module"}');
const { SignalHeatmap } = await load('signal-heatmap.js');
const { BASE_CSS } = await load('styles.js');
rmSync(scripts, { recursive: true, force: true });

const read = (path) => JSON.parse(readFileSync(new URL(`../signals/${path}`, import.meta.url), 'utf8'));
const SOURCE = readFileSync(new URL('../signals/src/signal-heatmap.js', import.meta.url), 'utf8');
const FEED = read('providers/demo-made-up/grid-QQQ.json');

/** The same feed with new figures in every cell that has a value: a gap five points wider and a model a dollar up. */
function renewed(feed) {
  const next = structuredClone(feed);
  for (const panel of next.panels) {
    panel.values = panel.values.map((row) => row.map((value) => (value === null ? null : Math.round((value + 0.05) * 10000) / 10000)));
    if (panel.model) panel.model = panel.model.map((row) => row.map((model) => (typeof model === 'number' ? Math.round((model + 1) * 100) / 100 : model)));
  }
  return next;
}

// What the reader points with: a mouse, which hovers, or a phone's finger, which cannot.
let hovers = true;
globalThis.matchMedia = (query) => ({ matches: query === '(hover: hover)' ? hovers : false });
globalThis.innerWidth = 1024;
world.window.innerHeight = 768;

// The small panel is 220 by 70 unless a test says its words take more room, and the window's right edge squeezes
// it where it stands, as a browser lays it out. A cell, and the map's own box, are where a test says, and the card is as
// wide as the window unless a test says less. The page has no scroll bar unless a test gives it one: then the page's own
// box is narrower, or lower, than the window.
let tipSize = { width: 220, height: 70 };
let cellBox = null;
let mapBox = null;
let buttonsBox = null; // the card's own buttons, over the map
let listsBox = null; // the top lists
let rowBox = null; // a line of them, or what gives each line's and each heading's own
const WHOLE = { left: 0, top: 0, right: 1024, bottom: 768, width: 1024, height: 768 };
let cardBox = WHOLE;
let bodyWide = 0; // the width the card has for its map, where a test turns the phone
let page = null;
world.layout = (node) => {
  if (node.classList?.contains('tip')) {
    const left = Number.parseFloat(node.style.left) || 0, top = Number.parseFloat(node.style.top) || 0;
    const width = Math.max(0, Math.min(tipSize.width, (page?.clientWidth || globalThis.innerWidth) - left));
    const { height } = tipSize;
    return { rect: { left, top, right: left + width, bottom: top + height, width, height } };
  }
  if (node.classList?.contains('cell') && cellBox) return { rect: cellBox };
  if (node.classList?.contains('opts') && buttonsBox) return { rect: buttonsBox };
  if (node.classList?.contains('tops') && listsBox) return { rect: listsBox };
  if (typeof rowBox === 'function' ? /^(tr|h3)$/.test(node.localName) : node.localName === 'tr' && rowBox) return { rect: typeof rowBox === 'function' ? rowBox(node) : rowBox };
  if (node.classList?.contains('panels') && mapBox) return { rect: mapBox };
  if (node instanceof SignalHeatmap) return { rect: cardBox };
  if (node.classList?.contains('body') && bodyWide) return { clientWidth: bodyWide };
  if (node === document.documentElement && page) return page;
  return null;
};

// The page keeps its listeners as a browser does, by kind, listener and whether it listens on the way down, so that
// a test can scroll the page itself and see who still hears it.
const pageHeard = [];
const onTheWayDown = (options) => Boolean(typeof options === 'object' ? options?.capture : options);
document.addEventListener = (type, run, options) => { pageHeard.push({ type, run, capture: onTheWayDown(options) }); };
document.removeEventListener = (type, run, options) => {
  const at = pageHeard.findIndex((one) => one.type === type && one.run === run && one.capture === onTheWayDown(options));
  if (at >= 0) pageHeard.splice(at, 1);
};
const scrollsHeard = () => pageHeard.filter((one) => one.type === 'scroll');
const scrollPage = () => { for (const one of scrollsHeard()) one.run({ type: 'scroll' }); };
const lifts = () => pageHeard.filter((heard) => heard.type === 'pointerup');

const drawn = [];
afterEach(() => {
  for (const view of drawn.splice(0)) { view.connected = false; view.disconnectedCallback(); }
  hovers = true;
  tipSize = { width: 220, height: 70 };
  cellBox = null;
  mapBox = buttonsBox = listsBox = rowBox = null;
  cardBox = WHOLE;
  bodyWide = 0;
  page = null;
});

/** Draw a heat map as the symbol page does, or as another page does, and wait for its feed. */
async function draw({ symbolPage = true, more = {} } = {}) {
  world.answers = { 'grid-QQQ.json': FEED };
  const view = new SignalHeatmap();
  drawn.push(view);
  view.connected = true;
  const attributes = { src: 'grid-{symbol}.json', symbol: 'QQQ', panel: 'all', top: '5', headed: '', ...more };
  if (symbolPage) attributes['data-symbol-panel'] = '';
  for (const [name, value] of Object.entries(attributes)) if (value !== null) view.setAttribute(name, value);
  const done = new Promise((resolve) => view.addEventListener('ss-loaded', resolve));
  view.connectedCallback();
  let timer;
  const late = new Promise((_, fail) => { timer = setTimeout(() => fail(new Error('the feed did not come in')), 2000); });
  try {
    await Promise.race([done, late]);
  } finally {
    clearTimeout(timer);
  }
  return view;
}

const line = (view) => view.shadowRoot.querySelector('.read');
const valued = (view) => view.shadowRoot.querySelectorAll('.cell').filter((one) => !one.classList.contains('none'));
const tip = (view) => view.shadowRoot.querySelector('.tip');
const cells = (view) => view.shadowRoot.querySelectorAll('.cell');
const map = (view) => view.shadowRoot.querySelector('.panels');
// What a box says, part by part, with the dots the page draws between the parts.
const said = (box) => box.children.map((part) => part.textContent).join(' · ');

/**
 * A browser tells of a frame a script moves as of one the reader scrolls: a `scroll` at the frame, a moment later,
 * heard on the way down by the card. The stand-in's own scrollTo only moves it. Gives back what puts it as it was.
 */
function framesTellOfScrolls() {
  const { scrollTo } = Element.prototype;
  Element.prototype.scrollTo = function (left, top) {
    scrollTo.call(this, left, top);
    let root = this;
    while (root.parentNode) root = root.parentNode;
    setTimeout(() => root.dispatchEvent({ type: 'scroll', target: this }), 0);
  };
  return () => { Element.prototype.scrollTo = scrollTo; };
}
const aMoment = () => new Promise((resolve) => setTimeout(resolve, 20));

/** A finger, or a mouse, presses something in the card, 100 from the window's left. */
function press(view, node, pointerType = 'touch') {
  for (const type of ['pointerover', 'pointerdown']) {
    view.shadowRoot.dispatchEvent({ type, pointerType, target: node, clientX: 100, clientY: 120 });
  }
}

/** And lets go of it again, as the page hears it. A press that turned into a scroll never gets here. */
function lift(nodes, pointerType = 'touch') {
  for (const one of lifts()) one.run({ type: 'pointerup', pointerType, composedPath: () => [...nodes, document] });
}

/** The focus a press gives. What had it is told first, and no browser rings it: it does not match :focus-visible. */
function focusByPress(node) {
  const had = node.getRootNode().activeElement;
  if (had && had !== node) had.dispatchEvent({ type: 'blur' });
  node.matches = (selector) => (selector === ':focus-visible' ? false : Element.prototype.matches.call(node, selector));
  node.focus();
}

/**
 * A finger's tap, told in a browser's order: the finger's own events; then a mouse's coming, which a browser sends for
 * pages made for a mouse; then the focus of the press, which Safari gives no button; then the click. `says` is what the
 * click calls its pointer (CLICKS). `between` runs just before the click: by then a browser has settled what the click
 * falls on. `trembles` is how far from where it came down the finger strays.
 */
function tap(view, node, { focused = true, says = 'touch', between = () => {}, trembles = [] } = {}) {
  press(view, node);
  if (node.closest('.panels')) {
    const finger = fingerOver(view, node);
    for (const by of [...trembles, 0]) finger('pointermove', node, 100 + by);
    finger('pointerup', node, 100);
  }
  lift([node, view.shadowRoot, view]);
  node.dispatchEvent({ type: 'mouseenter' });
  if (focused) focusByPress(node);
  between();
  node.dispatchEvent(says === null ? { type: 'click' } : { type: 'click', pointerType: says });
}
// What browsers call the pointer of a click that a finger's tap makes: Chrome a finger, Safari on a phone a mouse, and a
// browser whose click is no pointer event nothing.
const CLICKS = ['touch', 'mouse', null];
const isUp = (view) => !tip(view).hidden;
const place = (view) => [tip(view).style.left, tip(view).style.top];
const pressed = (cell) => cell.getAttribute('aria-pressed') === 'true';
/** The cells with the thick ring that the largest gap has at rest. A chosen cell's ring comes with its aria-pressed. */
const ringed = (view) => cells(view).filter((cell) => cell.classList.contains('peak'));
/** Where a cell is on the screen, 40 by 20 unless said. */
const boxAt = (left, top, width = 40, height = 20) => ({ left, top, right: left + width, bottom: top + height, width, height });
/** The feed comes again, as it does by itself after a while. */
async function again(view, feed) {
  world.answers = { 'grid-QQQ.json': feed };
  const done = new Promise((resolve) => view.addEventListener('ss-loaded', resolve, { once: true }));
  view.renew();
  await done;
}

/** A pointer comes onto a cell, or onto something in it, and moves there: the events a browser sends. */
function point(view, cell, x, y, { pointerType = 'mouse', on = cell } = {}) {
  cell.dispatchEvent({ type: 'mouseenter' });
  map(view).dispatchEvent({ type: 'pointermove', target: on, pointerType, clientX: x, clientY: y });
}

test('on the symbol page the line over the map holds still as a mouse crosses every cell, and each is read at the pointer', async () => {
  const view = await draw();
  const before = line(view).textContent;
  assert.match(before, /^Largest: /);
  const all = cells(view);
  assert.ok(all.length > 50, 'a whole map');
  assert.ok(all.some((one) => one.classList.contains('none')) && all.some((one) => !one.classList.contains('none')), 'cells with a value and with none');
  for (const [i, cell] of all.entries()) {
    point(view, cell, 100 + (i % 9) * 30, 120);
    assert.equal(line(view).textContent, before, 'the line over the map is as it was');
    assert.equal(tip(view).hidden, false, 'the small panel is up');
    // In the card's own words: what a screen reader hears for the cell, part by part, and nothing more.
    assert.equal(said(tip(view)), cell.getAttribute('aria-label'));
  }
  // The name of the cell on its own line, then the rest, as the pinned bar has them.
  assert.ok(tip(view).firstElementChild.classList.contains('d-name'));

  // Over the number in a cell, the cell is read.
  const valued = all.find((one) => one.querySelector('.num'));
  point(view, valued, 200, 200, { on: valued.querySelector('.num') });
  assert.equal(said(tip(view)), valued.getAttribute('aria-label'));

  // Off the cells, and off the map, the panel goes. The line never moved.
  map(view).dispatchEvent({ type: 'pointermove', target: view.shadowRoot.querySelector('.col'), pointerType: 'mouse', clientX: 50, clientY: 50 });
  assert.equal(tip(view).hidden, true);
  point(view, valued, 200, 200);
  map(view).dispatchEvent({ type: 'mouseleave' });
  assert.equal(tip(view).hidden, true);
  assert.equal(tip(view).textContent, '');
  assert.equal(line(view).textContent, before);
});

test('the small panel is beside the pointer, and on its other side where the window ends', async () => {
  const view = await draw();
  const [cell] = cells(view).filter((one) => !one.classList.contains('none'));
  point(view, cell, 100, 120);
  assert.deepEqual([tip(view).style.left, tip(view).style.top], ['114px', '134px']);
  // Near the right edge and the bottom of a 1024 by 768 window: to the left of the pointer and above it.
  point(view, cell, 1000, 740);
  assert.deepEqual([tip(view).style.left, tip(view).style.top], [`${1000 - 14 - 220}px`, `${740 - 14 - 70}px`]);
  // In a window too small for it on either side of the pointer, it keeps off the window's edge.
  globalThis.innerWidth = 300;
  world.window.innerHeight = 100;
  try {
    point(view, cell, 150, 50);
    assert.deepEqual([tip(view).style.left, tip(view).style.top], ['8px', '8px']);
  } finally {
    globalThis.innerWidth = 1024;
    world.window.innerHeight = 768;
  }
});

test('the panel is measured at its whole width, not as the window squeezes it where it stood', async () => {
  const view = await draw();
  const [cell] = valued(view);
  // In a window 1440 wide the panel fits to the right of a pointer at 1000: it stands at 1014.
  globalThis.innerWidth = 1440;
  try {
    point(view, cell, 1000, 120);
    assert.equal(tip(view).style.left, '1014px');
  } finally {
    globalThis.innerWidth = 1024;
  }
  // The window is now 1024 wide. Where the panel stood, it would be squeezed to 10 wide. At its whole width it does
  // not fit to the right of a pointer at 900, so it goes to the left.
  point(view, cell, 900, 120);
  assert.equal(tip(view).style.left, `${900 - 14 - 220}px`);
});

test('choosing a cell and moving with the keys leave the line as it was; the chosen cell is still said to the page', async () => {
  const view = await draw();
  const before = line(view).textContent;
  const chosen = [];
  view.addEventListener('ss-select', (event) => chosen.push(event.detail));
  const [cell] = cells(view).filter((one) => !one.classList.contains('none'));
  cell.click();
  assert.equal(cell.getAttribute('aria-pressed'), 'true', 'the cell is chosen');
  assert.equal(chosen.length, 1, 'and the page hears it, so the contract history draws it');
  assert.equal(line(view).textContent, before);

  // With the keys, the panel is beside the cell in focus, and goes with the focus.
  cellBox = { left: 300, top: 200, right: 340, bottom: 220, width: 40, height: 20 };
  const next = cells(view).filter((one) => !one.classList.contains('none'))[3];
  next.focus();
  assert.equal(line(view).textContent, before);
  assert.equal(tip(view).hidden, false);
  assert.equal(said(tip(view)), next.getAttribute('aria-label'));
  assert.deepEqual([tip(view).style.left, tip(view).style.top], ['334px', '224px']);
  next.dispatchEvent({ type: 'blur' });
  assert.equal(tip(view).hidden, true);
});

test("a click's focus leaves the panel at the pointer: only the keys' focus puts it beside the cell", async () => {
  const view = await draw();
  cellBox = { left: 300, top: 200, right: 340, bottom: 220, width: 40, height: 20 };
  const [cell] = valued(view);
  point(view, cell, 100, 120);
  // A click focuses the cell too, but a browser draws no focus ring for it: it does not match :focus-visible.
  cell.matches = (selector) => (selector === ':focus-visible' ? false : Element.prototype.matches.call(cell, selector));
  cell.focus();
  assert.equal(tip(view).hidden, false);
  assert.deepEqual([tip(view).style.left, tip(view).style.top], ['114px', '134px'], 'at the pointer, not beside the cell');
});

test("a key's focus puts the panel up on the symbol page, on a screen that cannot hover too, and on no other page", async () => {
  cellBox = { left: 300, top: 200, right: 340, bottom: 220, width: 40, height: 20 };
  const other = await draw({ symbolPage: false });
  const [one] = valued(other);
  one.focus();
  assert.equal(said(line(other)), one.getAttribute('aria-label'), 'the line reads it, as before');
  assert.equal(tip(other).hidden, true, 'on another page');
  // A tablet with a keyboard: the line keeps to the largest gap there too, so the panel is where the cell is read.
  hovers = false;
  const tablet = await draw();
  const before = line(tablet).textContent;
  const [two] = valued(tablet);
  two.focus();
  assert.equal(line(tablet).textContent, before);
  assert.equal(said(tip(tablet)), two.getAttribute('aria-label'));
  assert.deepEqual(place(tablet), ['334px', '224px'], 'beside the cell, as elsewhere');
  // Enter chooses it, and the panel stays where it is.
  two.dispatchEvent({ type: 'click', pointerType: '' });
  assert.equal(pressed(two), true);
  assert.deepEqual(place(tablet), ['334px', '224px']);
});

test('a blur takes the panel away only from the cell it speaks for', async () => {
  const view = await draw();
  cellBox = { left: 300, top: 200, right: 340, bottom: 220, width: 40, height: 20 };
  const [one, , two] = valued(view);
  one.focus();
  assert.equal(said(tip(view)), one.getAttribute('aria-label'), 'beside the cell in focus');
  // The mouse comes onto another cell: the panel speaks for that one now.
  point(view, two, 100, 120);
  assert.equal(said(tip(view)), two.getAttribute('aria-label'));
  // The focus leaves the first cell. The panel stays with the cell under the pointer.
  one.dispatchEvent({ type: 'blur' });
  assert.equal(tip(view).hidden, false);
  assert.equal(said(tip(view)), two.getAttribute('aria-label'));
});

test('a map drawn again with new figures under a resting pointer: the panel takes the new words, where it is', async () => {
  const view = await draw();
  const at = cells(view).findIndex((one) => !one.classList.contains('none'));
  point(view, cells(view)[at], 300, 300);
  const old = said(tip(view));
  const place = [tip(view).style.left, tip(view).style.top];
  world.answers = { 'grid-QQQ.json': renewed(FEED) };
  const done = new Promise((resolve) => view.addEventListener('ss-loaded', resolve));
  view.renew();
  await done;
  const now = cells(view)[at];
  assert.notEqual(now.getAttribute('aria-label'), old, 'the cell reads new figures');
  assert.equal(tip(view).hidden, false);
  assert.equal(said(tip(view)), now.getAttribute('aria-label'), 'and so does the panel');
  assert.deepEqual([tip(view).style.left, tip(view).style.top], place, 'in the same place');
  assert.match(line(view).textContent, /^Largest: /);
});

test('a map drawn again with longer words under a resting pointer puts the panel, at its new size, beside the same point', async () => {
  const view = await draw();
  const at = cells(view).findIndex((one) => !one.classList.contains('none'));
  // At 220 by 70 the panel fits below and to the right of a pointer at 760, 660 in a 1024 by 768 window.
  point(view, cells(view)[at], 760, 660);
  assert.deepEqual([tip(view).style.left, tip(view).style.top], [`${760 + 14}px`, `${660 + 14}px`]);
  // The new figures' words take more room: 300 by 110 would end at 1074 and 784, past the window's edges. Drawn
  // again, the map measures the panel anew and puts it above and to the left of the same point.
  tipSize = { width: 300, height: 110 };
  world.answers = { 'grid-QQQ.json': renewed(FEED) };
  const done = new Promise((resolve) => view.addEventListener('ss-loaded', resolve));
  view.renew();
  await done;
  assert.equal(said(tip(view)), cells(view)[at].getAttribute('aria-label'), 'the panel reads the new figures');
  assert.deepEqual([tip(view).style.left, tip(view).style.top], [`${760 - 14 - 300}px`, `${660 - 14 - 110}px`]);
});

test('a map drawn again without the cell under a resting pointer takes the panel away', async () => {
  const view = await draw();
  const isPut = (cell) => / put, /.test(cell.getAttribute('aria-label'));
  const put = valued(view).find(isPut);
  point(view, put, 300, 300);
  assert.equal(tip(view).hidden, false);
  // The feed comes again without its puts.
  world.answers = { 'grid-QQQ.json': { ...FEED, panels: FEED.panels.filter((panel) => panel.key !== 'put') } };
  const done = new Promise((resolve) => view.addEventListener('ss-loaded', resolve));
  view.renew();
  await done;
  assert.equal(cells(view).some(isPut), false, 'the puts are gone');
  assert.ok(valued(view).length > 0, 'the calls are drawn');
  assert.equal(tip(view).hidden, true);
  assert.equal(tip(view).textContent, '');
});

test('a map scrolled in its frame and drawn again keeps the panel up at a resting pointer; a scroll after takes it away', async () => {
  const asItWas = framesTellOfScrolls();
  try {
    const view = await draw();
    // The reader scrolled the map 40 to the side in its frame, then rested the pointer on a cell.
    view.shadowRoot.querySelector('.wrap').scrollLeft = 40;
    const at = cells(view).findIndex((one) => !one.classList.contains('none'));
    point(view, cells(view)[at], 300, 300);
    const again = async (feed) => {
      world.answers = { 'grid-QQQ.json': feed };
      const done = new Promise((resolve) => view.addEventListener('ss-loaded', resolve, { once: true }));
      view.renew();
      await done;
      return view.shadowRoot.querySelector('.wrap');
    };
    // Drawn again: the redraw puts the new frame back at 40, and the browser tells of that a moment later.
    let frame = await again(renewed(FEED));
    await aMoment();
    assert.equal(frame.scrollLeft, 40, 'the frame is where the reader had it');
    assert.equal(tip(view).hidden, false, 'nothing moved from under the pointer: the panel stays');
    assert.equal(said(tip(view)), cells(view)[at].getAttribute('aria-label'));
    // The reader scrolls the frame: the cells move from under the panel, and it goes.
    frame.scrollLeft = 80;
    view.shadowRoot.dispatchEvent({ type: 'scroll', target: frame });
    assert.equal(tip(view).hidden, true);
    // Drawn again at 80 under a resting pointer, and the reader scrolls on before the browser has told of the put-back:
    // the scroll it tells of is the reader's, and the panel goes.
    point(view, cells(view)[at], 300, 300);
    frame = await again(FEED);
    assert.equal(tip(view).hidden, false);
    frame.scrollLeft = 120;
    await aMoment();
    assert.equal(tip(view).hidden, true);
  } finally {
    asItWas();
  }
});

test("the redraw's mark on a frame it put back goes with the scroll it was for: a scroll that ends there again takes the panel away", async () => {
  const asItWas = framesTellOfScrolls();
  try {
    const view = await draw();
    // The reader scrolled the map 40 to the side in its frame, then rested the pointer on a cell.
    view.shadowRoot.querySelector('.wrap').scrollLeft = 40;
    const at = cells(view).findIndex((one) => !one.classList.contains('none'));
    point(view, cells(view)[at], 300, 300);
    // Drawn again: the redraw puts the new frame back at 40, and the browser tells of that a moment later.
    world.answers = { 'grid-QQQ.json': renewed(FEED) };
    const done = new Promise((resolve) => view.addEventListener('ss-loaded', resolve, { once: true }));
    view.renew();
    await done;
    await aMoment();
    const frame = view.shadowRoot.querySelector('.wrap');
    assert.equal(frame.scrollLeft, 40);
    assert.equal(tip(view).hidden, false, 'the put-back was told of, and the panel stayed');
    // The reader then scrolls the frame away and back, and the browser tells of it once, with the frame at 40 again:
    // just where the redraw put it. The cells moved under the panel all the same, and the mark was for the redraw's
    // own scroll, which is done. The panel goes.
    frame.scrollLeft = 90;
    frame.scrollLeft = 40;
    view.shadowRoot.dispatchEvent({ type: 'scroll', target: frame });
    assert.equal(tip(view).hidden, true, 'a later scroll that ends where the redraw put the frame is the reader\'s');
    // The mark is a place both across and down. The frame is now at 40 across and 25 down, with the pointer rested
    // again. Drawn again, and the reader scrolls on down before the browser has told of the put-back: the frame is
    // at 40 across still, but not where the redraw put it, so the scroll told of is the reader's, and the panel goes.
    frame.scrollTop = 25;
    point(view, cells(view)[at], 300, 300);
    world.answers = { 'grid-QQQ.json': FEED };
    const again = new Promise((resolve) => view.addEventListener('ss-loaded', resolve, { once: true }));
    view.renew();
    await again;
    const next = view.shadowRoot.querySelector('.wrap');
    assert.deepEqual([next.scrollLeft, next.scrollTop], [40, 25], 'put back both ways');
    assert.equal(tip(view).hidden, false);
    next.scrollTop = 60;
    await aMoment();
    assert.equal(tip(view).hidden, true, 'a scroll down from where the redraw put the frame');
  } finally {
    asItWas();
  }
});

test('a scroll inside the card or of the page takes the panel away; a map taken off the page no longer hears the page', async () => {
  const view = await draw();
  const [cell] = valued(view);
  point(view, cell, 100, 120);
  view.shadowRoot.dispatchEvent({ type: 'scroll' });
  assert.equal(tip(view).hidden, true, 'a scroll inside the card');
  point(view, cell, 100, 120);
  assert.equal(scrollsHeard().length, 1, 'the map hears the page scroll, and no map drawn before it still does');
  scrollPage();
  assert.equal(tip(view).hidden, true, 'a scroll of the page');
  view.connected = false;
  view.disconnectedCallback();
  drawn.splice(drawn.indexOf(view), 1);
  assert.equal(scrollsHeard().length, 0, 'taken off the page, it no longer listens');
});

test('in a window with a scroll bar the panel keeps clear of the bar', async () => {
  // A 1024-wide window whose scroll bar takes 15: the page's own box is 1009 wide.
  page = { clientWidth: 1009, clientHeight: 768 };
  const view = await draw();
  const [cell] = valued(view);
  // To the right of the pointer the panel would end at 770 + 14 + 220 = 1004, past 1009 - 8: so it goes to the left.
  point(view, cell, 770, 120);
  assert.deepEqual([tip(view).style.left, tip(view).style.top], [`${770 - 14 - 220}px`, '134px']);
  // Without the bar it fits on the right, as before.
  page = { clientWidth: 1024, clientHeight: 768 };
  point(view, cell, 771, 120);
  assert.deepEqual([tip(view).style.left, tip(view).style.top], [`${771 + 14}px`, '134px']);
});

test('in a window with a scroll bar along its foot the panel keeps above the bar', async () => {
  // A 768-high window whose scroll bar along the foot takes 15: the page's own box is 753 high.
  page = { clientWidth: 1024, clientHeight: 753 };
  const view = await draw();
  const [cell] = valued(view);
  // Below the pointer the panel would end at 670 + 14 + 70 = 754, past 753 - 8: so it goes above.
  point(view, cell, 100, 670);
  assert.deepEqual([tip(view).style.left, tip(view).style.top], ['114px', `${670 - 14 - 70}px`]);
  // Without the bar it fits below, as before.
  page = { clientWidth: 1024, clientHeight: 768 };
  point(view, cell, 100, 670);
  assert.deepEqual([tip(view).style.left, tip(view).style.top], ['114px', `${670 + 14}px`]);
});

test("nothing is written in the line between a finger's touch and its click, on any page, so the click falls on the cell touched", async () => {
  for (const symbolPage of [true, false]) {
    for (const [hovering, says] of [false, true].flatMap((one) => CLICKS.map((name) => [one, name]))) {
      hovers = hovering;
      const where = `${symbolPage ? 'the symbol page' : 'another page'}, ${hovering ? 'a touch screen that can hover too' : 'a phone'}, a click of ${says}`;
      const view = await draw({ symbolPage });
      const largest = line(view).textContent;
      assert.match(largest, /^Largest: /);
      const [one, two] = valued(view);
      const empty = cells(view).find((cell) => cell.classList.contains('none'));
      let looked = 0;
      // With a focus before the click, as Chrome gives, and without one, as Safari does.
      for (const [cell, focused] of [[one, true], [two, false], [empty, true]]) {
        const before = line(view).textContent;
        tap(view, cell, { focused, says, between: () => { looked += 1; assert.equal(line(view).textContent, before, where); } });
        assert.equal(pressed(cell), cell !== empty, `${where}: the cell touched is the one chosen`);
        // After the click: every other page reads the cell in the line. The symbol page never does.
        if (symbolPage) assert.equal(line(view).textContent, largest, where);
        else assert.equal(said(line(view)), cell.getAttribute('aria-label'), where);
      }
      assert.equal(looked, 3);
      // The finger next taps off the map. The browser first tells the map that a mouse left it: nothing is written.
      const before = line(view).textContent;
      map(view).dispatchEvent({ type: 'mouseleave' });
      assert.equal(line(view).textContent, before, where);
      assert.equal(pressed(two), true, `${where}: the chosen cell stays chosen`);
      // A tap on the chosen cell lets go of it, and the line goes back to the largest gap.
      tap(view, two, { says });
      if (symbolPage) tap(view, two, { says }); // its panel had gone to the empty cell, and came back first
      assert.equal(pressed(two), false, where);
      assert.equal(line(view).textContent, largest, where);
    }
  }
});

test("nor when the finger taps a line of the table or of the top list", async () => {
  hovers = false;
  for (const symbolPage of [true, false]) {
    for (const [list, more, says] of [['.sheet', { table: '' }], ['.tops', {}]].flatMap((one) => CLICKS.map((name) => [...one, name]))) {
      const view = await draw({ symbolPage, more });
      const where = `${list}, ${symbolPage ? 'the symbol page' : 'another page'}, a click of ${says}`;
      const rows = view.shadowRoot.querySelectorAll(`${list} tbody tr`);
      assert.ok(rows.length >= 5, `${where}: ${rows.length} lines`);
      const largest = line(view).textContent;
      for (const row of [rows[3], rows[1]]) {
        const before = line(view).textContent;
        let looked = false;
        tap(view, row, { focused: false, says, between: () => { looked = true; assert.equal(line(view).textContent, before, where); } });
        assert.equal(looked, true);
        assert.deepEqual(rows.filter((one) => one.classList.contains('on')), [row], `${where}: the line touched is the one chosen`);
        assert.equal(line(view).textContent === largest, symbolPage, `${where}: only another page's line reads it`);
      }
      // A mouse rests on a line of it, which another page's line reads. A finger then taps something else: the browser
      // tells of the mouse's leave before the click, and nothing is written.
      const chosen = line(view).textContent;
      view.shadowRoot.dispatchEvent({ type: 'pointerover', pointerType: 'mouse', target: rows[4] });
      rows[4].dispatchEvent({ type: 'mouseenter' });
      const rested = line(view).textContent;
      assert.equal(rested === chosen, symbolPage, where);
      press(view, view.shadowRoot.querySelector('.chip'));
      (list === '.tops' ? rows[4] : rows[4].parentNode).dispatchEvent({ type: 'mouseleave' });
      assert.equal(line(view).textContent, rested, where);
      // A second tap on the chosen line lets go of it, on the symbol page while its panel is in sight.
      view.shadowRoot.elementFromPoint = () => tip(view);
      tap(view, rows[1], { focused: false, says });
      assert.deepEqual([rows[1].classList.contains('on'), line(view).textContent], [false, largest], where);
    }
  }
});

test("on the symbol page a finger's tap puts the cell's detail in the panel over the cell, and the row beside the cell stays free", async () => {
  for (const [hovering, says] of [false, true].flatMap((one) => CLICKS.map((name) => [one, name]))) {
    hovers = hovering;
    const view = await draw();
    const [one, two, three] = valued(view);
    // The panel is 220 by 70, the window 1024 by 768. A cell 40 by 20 at 300, 400: the panel is over its middle, with
    // the cell's own height and 10 more between them.
    cellBox = boxAt(300, 400);
    tap(view, one, { says });
    assert.equal(said(tip(view)), one.getAttribute('aria-label'), `in the words a screen reader hears for the cell; a click of ${says}`);
    assert.deepEqual(place(view), [`${320 - 110}px`, `${400 - 20 - 10 - 70}px`]);
    // At either side it stays inside the card, and so under the page's strip, which is as wide, when the page scrolls.
    cardBox = { left: 31, top: 200, right: 993, bottom: 760, width: 962, height: 560 };
    cellBox = boxAt(50, 400);
    tap(view, two, { says });
    assert.equal(said(tip(view)), two.getAttribute('aria-label'));
    assert.equal(place(view)[0], '31px');
    cellBox = boxAt(940, 400);
    tap(view, three, { says });
    assert.equal(place(view)[0], `${993 - 220}px`);
    cardBox = WHOLE;
    // With no room over it, it is under the cell, and the row under the cell stays free.
    cellBox = boxAt(300, 90);
    tap(view, one, { says });
    assert.deepEqual(place(view), ['210px', `${110 + 20 + 10}px`]);
  }
});

test("the finger's panel is as wide as the card at most, and never wider than 360; a mouse's keeps its own width", async () => {
  const view = await draw();
  const [one, two] = valued(view);
  tap(view, one);
  assert.equal(tip(view).style.maxWidth, '360px');
  cardBox = { left: 12.3, top: 200, right: 362.8, bottom: 760, width: 350.5, height: 560 };
  tap(view, two);
  assert.equal(tip(view).style.maxWidth, '350.5px');
  view.shadowRoot.dispatchEvent({ type: 'pointerover', pointerType: 'mouse', target: one });
  point(view, one, 100, 120);
  assert.equal(tip(view).style.maxWidth, '', "the style sheet's");
});

test("the finger's panel does not cover what the page keeps at the top of the window", async () => {
  hovers = false;
  const view = await draw();
  const [one, two] = valued(view);
  const asked = [];
  let there = document.createElement('div'); // the page's strip
  view.elementFromPoint = (x, y) => { asked.push([x, y, isUp(view)]); return there; };
  cellBox = boxAt(300, 160);
  tap(view, one);
  assert.deepEqual(asked, [[320, 60, false]], 'asked where the panel would begin, with the panel itself out of the way');
  assert.deepEqual(place(view), ['210px', `${180 + 30}px`], 'under the cell');
  assert.equal(isUp(view), true);
  // Where the card itself is there, over the cell.
  there = view;
  tap(view, two);
  assert.deepEqual(place(view), ['210px', '60px']);
});

test("the finger's panel does not cover the card's own buttons: over a cell of the first rows it comes closer, or goes under", async () => {
  hovers = false;
  const view = await draw();
  const [one, two, three] = valued(view);
  buttonsBox = { left: 0, top: 260, right: 300, bottom: 290, width: 300, height: 30 };
  cellBox = boxAt(300, 385); // its place is 285, five under the buttons' lower edge
  tap(view, one);
  assert.deepEqual(place(view), ['210px', '293px']);
  cellBox = boxAt(300, 365); // 295 is as low as it can come over this one, and is clear of them
  tap(view, two);
  assert.deepEqual(place(view), ['210px', `${385 + 30}px`], 'no room between the buttons and the cell');
  cellBox = boxAt(300, 400); // far enough down: where it was
  tap(view, three);
  assert.deepEqual(place(view), ['210px', '300px']);
});

/** What the window shows at a point of the card: `seen` says which of the card's parts are in sight. */
const sees = (view, seen) => { view.shadowRoot.elementFromPoint = () => seen.find((part) => !part.hidden) ?? null; };

test("a finger's tap on a line of a top list puts its cell's detail over the cell while that is in sight, and else by the line", async () => {
  for (const says of CLICKS) {
    hovers = false;
    const view = await draw();
    const lists = view.shadowRoot.querySelector('.tops');
    const rows = lists.querySelectorAll('tbody tr');
    const chosen = [];
    view.addEventListener('ss-select', (event) => chosen.push(event.detail));
    const cellOf = (row) => cells(view).find((cell) => row.querySelector('button').getAttribute('aria-label').endsWith(`: ${cell.getAttribute('aria-label')}`));
    const on = () => rows.filter((row) => row.classList.contains('on'));
    mapBox = { left: 21, top: 100, right: 354, bottom: 560, width: 333, height: 460 };
    cellBox = boxAt(300, 400);
    listsBox = { left: 21, top: 580, right: 354, bottom: 760, width: 333, height: 180 };
    rowBox = { left: 21, top: 640, right: 354, bottom: 664, width: 333, height: 24 };
    const largest = line(view).textContent;

    // The cell is in sight: the panel is over it, as a tap on the cell itself puts it.
    const first = cellOf(rows[1]);
    sees(view, [first]);
    tap(view, rows[1], { focused: false, says });
    assert.equal(said(tip(view)), first.getAttribute('aria-label'));
    assert.equal(tip(view).parentNode, map(view));
    assert.deepEqual(place(view), [`${210 - 21}px`, `${300 - 100}px`]);
    assert.deepEqual([pressed(first), on(), chosen.length], [true, [rows[1]], 1]);

    // Another line, whose cell the reader does not see: the panel is by the line, over it, and in the lists.
    const second = cellOf(rows[3]);
    sees(view, []);
    tap(view, rows[3], { focused: false, says });
    assert.equal(said(tip(view)), second.getAttribute('aria-label'));
    assert.equal(tip(view).parentNode, lists);
    assert.deepEqual(place(view), [`${Math.round(21 + (333 - 220) / 2) - 21}px`, `${640 - 24 - 70 - 580}px`]);
    assert.deepEqual([pressed(second), pressed(first), on(), chosen.length], [true, false, [rows[3]], 2]);
    assert.equal(line(view).textContent, largest, 'the line over the map holds still');

    // The next tap on the line puts the panel away and lets go of the cell.
    sees(view, [tip(view)]);
    tap(view, rows[3], { focused: false, says });
    assert.deepEqual([isUp(view), pressed(second), on(), chosen.length], [false, false, [], 2]);

    // The cell was tapped on the map, and the reader has scrolled to the lists: its line puts the panel by the line,
    // and does not put away one the reader cannot see. Back at the map, a tap on the cell has it over the cell.
    tap(view, second, { says });
    sees(view, []);
    tap(view, rows[3], { focused: false, says });
    assert.deepEqual([isUp(view), pressed(second), tip(view).parentNode], [true, true, lists]);
    tap(view, second, { says });
    assert.deepEqual([isUp(view), pressed(second), tip(view).parentNode], [true, true, map(view)]);

    // A tap on anything else takes it away, and leaves the choice.
    tap(view, rows[1], { focused: false, says });
    assert.equal(tip(view).parentNode, lists);
    lift([document.createElement('p')]);
    assert.deepEqual([isUp(view), pressed(first)], [false, true]);
  }
});

test("a panel in the top lists is placed from them, and is as wide as its words", () => {
  assert.match(SOURCE, /\n:host\(\[data-symbol-panel\]\) \.tops \{ position: relative; \}/);
  // Each list is a box whose words do not widen it. The panel, put in beside them, is no such box.
  assert.match(SOURCE, /\n\.tops > div \{ container: tops \/ inline-size; \}/);
  assert.match(SOURCE, /\n\.tops > \.tip \{ container-type: normal; \}/);
});

test("a panel by a line of a top list stays by it through a redraw, and goes with a line that is gone", async () => {
  hovers = false;
  const view = await draw();
  const lists = view.shadowRoot.querySelector('.tops');
  const rows = () => lists.querySelectorAll('tbody tr');
  sees(view, []);
  rowBox = { left: 0, top: 640, right: 1024, bottom: 664, width: 1024, height: 24 };
  tap(view, rows()[0], { focused: false });
  const old = said(tip(view));
  await again(view, renewed(FEED));
  const row = rows().find((one) => one.classList.contains('on'));
  assert.ok(row, 'the line is still in its list');
  assert.equal(tip(view).parentNode, lists);
  assert.equal(isUp(view), true);
  assert.notEqual(said(tip(view)), old);
  assert.ok(row.querySelector('button').getAttribute('aria-label').endsWith(said(tip(view))));
  // A feed in which that gap has closed: its cell is on the map still, and its line in no list.
  const [, r, c] = /(\d+) call, (.+?) ·/.exec(row.querySelector('button').getAttribute('aria-label')) ?? [];
  const closed = structuredClone(FEED);
  const calls = closed.panels.find((panel) => panel.key === 'call');
  const at = [calls.rows.indexOf(Number(r)), closed.columns.findIndex((day) => new Date(`${day}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }) === c)];
  assert.ok(at[0] >= 0 && at[1] >= 0);
  calls.values[at[0]][at[1]] = 0.001;
  await again(view, closed);
  assert.equal(isUp(view), false, 'the line has left its list');
  sees(view, []);
  tap(view, rows()[0], { focused: false });
  assert.equal(isUp(view), true);
  view.setAttribute('panel', 'put'); // the calls go, and their list with them
  view.attributeChangedCallback();
  await aMoment();
  assert.equal(rows().length, 5);
  assert.equal(isUp(view), false);
});

/** The keys take the focus from one part of the card to another: the first is told where it goes. */
function focusByKeys(from, to) {
  from.dispatchEvent({ type: 'blur', relatedTarget: to });
  to.matches = (selector) => (selector === ':focus-visible' ? true : Element.prototype.matches.call(to, selector));
  to.focus();
}
/** Enter on a line's button: a click that no pointer made. */
const enter = (row) => row.dispatchEvent({ type: 'click', detail: 0, pointerType: '' });

test("a panel by a line goes when the keys take the focus from the line's button, or bring it to another line's", async () => {
  hovers = false;
  const view = await draw();
  const rows = view.shadowRoot.querySelectorAll('.tops tbody tr'), button = (n) => rows[n].querySelector('button');
  const chosen = () => rows.map((row, n) => (row.classList.contains('on') ? n : -1)).filter((n) => n >= 0);
  sees(view, []);
  rowBox = { left: 0, top: 640, right: 1024, bottom: 664, width: 1024, height: 24 };
  button(4).focus();
  enter(rows[4]);
  assert.equal(isUp(view), true);
  focusByKeys(button(4), button(3)); // Shift+Tab, to a line that the panel covers
  assert.deepEqual([isUp(view), chosen()], [false, [4]], 'the panel is gone, and the choice stays');

  // Over the cell, while that is in sight: it goes with the line's focus too.
  const cell = cells(view).find((one) => button(2).getAttribute('aria-label').endsWith(`: ${one.getAttribute('aria-label')}`));
  sees(view, [cell]);
  button(2).focus();
  enter(rows[2]);
  assert.equal(tip(view).parentNode, map(view));
  focusByKeys(button(2), button(1));
  assert.equal(isUp(view), false);

  // A finger put it up beside the button, which has no focus to lose. The keys then come to another line.
  sees(view, []);
  tap(view, rows[1], { focused: false });
  assert.equal(isUp(view), true);
  button(0).focus();
  assert.equal(isUp(view), false);
});

test('a line\'s focus that goes to no other part leaves the panel to the tap: the next one on the line puts it away', async () => {
  hovers = false;
  const view = await draw();
  const row = view.shadowRoot.querySelectorAll('.tops tbody tr')[3], button = row.querySelector('button');
  sees(view, []);
  tap(view, row);
  button.focus();
  assert.equal(isUp(view), true);
  sees(view, [tip(view)]);
  button.dispatchEvent({ type: 'blur', relatedTarget: null }); // the finger comes down on the line beside its button
  assert.equal(isUp(view), true);
  tap(view, row, { focused: false });
  assert.deepEqual([isUp(view), row.classList.contains('on')], [false, false]);
});

test('Escape puts the panel away, by a line and by a cell, and leaves the focus and the choice', async () => {
  hovers = false;
  const view = await draw();
  const escape = (node) => view.shadowRoot.dispatchEvent({ type: 'keydown', key: 'Escape', target: node });
  const row = view.shadowRoot.querySelectorAll('.tops tbody tr')[4], button = row.querySelector('button');
  sees(view, []);
  button.focus();
  enter(row);
  view.shadowRoot.dispatchEvent({ type: 'keydown', key: 'a', target: button });
  assert.equal(isUp(view), true, 'another key leaves it');
  escape(button);
  assert.deepEqual([isUp(view), row.classList.contains('on'), view.shadowRoot.activeElement === button], [false, true, true]);

  // A cell the keys came to, and one that a finger tapped.
  const [one, two] = valued(view);
  one.matches = (selector) => (selector === ':focus-visible' ? true : Element.prototype.matches.call(one, selector));
  one.focus();
  assert.equal(isUp(view), true);
  escape(one);
  assert.deepEqual([isUp(view), view.shadowRoot.activeElement === one], [false, true]);
  tap(view, two);
  assert.equal(isUp(view), true);
  escape(two);
  assert.deepEqual([isUp(view), pressed(two)], [false, true]);
});

test('Escape puts a finger\'s panel away when the focus is nowhere in the card, as after a tap on a line', async () => {
  hovers = false;
  const view = await draw();
  const heard = () => pageHeard.filter((one) => one.type === 'keydown');
  const press = (key) => { for (const one of heard()) one.run({ type: 'keydown', key, target: document.documentElement }); };
  const row = view.shadowRoot.querySelectorAll('.tops tbody tr')[4];
  sees(view, []);
  tap(view, row, { focused: false });
  assert.deepEqual([isUp(view), view.shadowRoot.activeElement], [true, null]);
  press('a');
  assert.equal(isUp(view), true, 'another key leaves it');
  press('Escape');
  assert.deepEqual([isUp(view), row.classList.contains('on')], [false, true], 'the choice stays');
  // A card that is off the page hears no key of it.
  view.connected = false;
  view.disconnectedCallback();
  assert.equal(heard().length, 0);
});

test('a panel by a line covers every other line and heading whole or not at all, over the line and under it', async () => {
  hovers = false;
  const view = await draw();
  const lists = view.shadowRoot.querySelector('.tops');
  // Two lists, one under the other: a heading of 18, a line of names of 21, and five lines of 23, with 6 between the lists.
  const parts = [...lists.querySelectorAll('h3, tr')];
  let from = 0;
  const layOut = (top) => { from = top; };
  const placed = new Map();
  let y = 0;
  for (const list of lists.children) {
    for (const part of [list.querySelector('h3'), ...list.querySelectorAll('tr')]) {
      const height = part.localName === 'h3' ? 18 : part.querySelector('th') ? 21 : 23;
      placed.set(part, [y, height]);
      y += height;
    }
    y += 6;
  }
  rowBox = (node) => { const [top, height] = placed.get(node) ?? [0, 0]; return { left: 20, right: 350, width: 330, top: from + top, bottom: from + top + height, height }; };
  assert.equal(placed.size, parts.length);
  const rows = [...lists.querySelectorAll('tbody tr')];
  sees(view, []);
  for (const [at, side] of [[300, 'over'], [-60, 'under']]) {
    for (const words of [54, 69, 87]) {
      for (const n of side === 'over' ? [2, 3, 4, 7, 9] : [2, 3, 4]) {
        layOut(at);
        tipSize = { width: 220, height: words };
        listsBox = { left: 20, top: from, right: 350, bottom: from + y, width: 330, height: y };
        tap(view, rows[n], { focused: false });
        const top = from + Number.parseFloat(tip(view).style.top), foot = top + Number.parseFloat(tip(view).style.minHeight);
        const about = `${side}, words of ${words}, line ${n}: ${top} to ${foot}`;
        const own = rowBox(rows[n]);
        assert.ok(foot - top >= words, about);
        assert.ok(side === 'over' ? foot <= own.top - own.height + 1 : top >= own.bottom + own.height - 1, `${about}, the next line is free`);
        for (const part of parts) {
          const { top: a, bottom: b } = rowBox(part);
          assert.ok(b <= top + 1 || a >= foot - 1 || (a >= top - 1 && b <= foot + 1), `${about} cuts ${a} to ${b}`);
        }
        sees(view, [tip(view)]);
        tap(view, rows[n], { focused: false }); // and away again
        sees(view, []);
      }
    }
  }
});

test("a mouse's click on a line of a top list puts up no panel, and takes a finger's away", async () => {
  const view = await draw();
  const rows = view.shadowRoot.querySelectorAll('.tops tbody tr');
  sees(view, []);
  tap(view, rows[0], { focused: false });
  assert.equal(isUp(view), true);
  press(view, rows[1], 'mouse');
  lift([rows[1], view.shadowRoot, view], 'mouse');
  rows[1].dispatchEvent({ type: 'click', pointerType: 'mouse' });
  assert.deepEqual([isUp(view), rows[1].classList.contains('on')], [false, true]);
});

test('a second tap on the cell puts its panel away and lets go of the cell; one put away before comes back first', async () => {
  hovers = false;
  for (const says of CLICKS) {
    const view = await draw();
    const chosen = [];
    view.addEventListener('ss-select', (event) => chosen.push(event.detail));
    const [one] = valued(view);
    tap(view, one, { says });
    assert.deepEqual([pressed(one), isUp(view), chosen.length], [true, true, 1]);
    lift([document.createElement('p')]);
    assert.deepEqual([pressed(one), isUp(view)], [true, false], 'a tap elsewhere takes the panel, and not the choice');
    tap(view, one, { says });
    assert.deepEqual([pressed(one), isUp(view), chosen.length], [true, true, 1], 'the panel is back, and nothing is chosen anew');
    tap(view, one, { says });
    assert.deepEqual([pressed(one), isUp(view), chosen.length], [false, false, 1]);
  }
});

test('a cell with no value is told by a tap and not chosen, and the next tap on it puts the panel away', async () => {
  hovers = false;
  const view = await draw();
  const chosen = [];
  view.addEventListener('ss-select', (event) => chosen.push(event.detail));
  const [one] = valued(view);
  const empty = cells(view).find((cell) => cell.classList.contains('none'));
  tap(view, one);
  tap(view, empty);
  assert.equal(said(tip(view)), empty.getAttribute('aria-label'));
  assert.deepEqual([pressed(empty), pressed(one), chosen.length], [false, true, 1], 'the chosen cell stays chosen');
  tap(view, empty);
  assert.deepEqual([isUp(view), pressed(one)], [false, true]);
});

test('a tap on the panel itself puts it away, and chooses nothing under it', async () => {
  hovers = false;
  const view = await draw();
  const [one] = valued(view);
  tap(view, one);
  // The panel lies over cells. The browser tells of the finger's press, then that a mouse left the map; were the panel
  // gone by then, the click would fall on the cell it covered.
  press(view, tip(view));
  lift([tip(view), view.shadowRoot, view]);
  map(view).dispatchEvent({ type: 'mouseleave' });
  assert.equal(isUp(view), true, 'still there for the click');
  tip(view).dispatchEvent({ type: 'click', pointerType: 'touch' });
  assert.deepEqual([isUp(view), pressed(one)], [false, true], 'the cell stays chosen');
  assert.match(SOURCE, /\n\.tip\.tapped \{[^}]*pointer-events: auto;/, "a finger's panel catches its own tap");
});

test("a tap on anything but a cell takes a finger's panel away, once the finger lifts; a tap on another cell leaves that to its click", async () => {
  hovers = false;
  const view = await draw();
  const [one, two] = valued(view);
  const inCard = [view.shadowRoot, view];
  tap(view, one);
  // A press alone takes nothing away: it may be the start of a scroll.
  press(view, view.shadowRoot.querySelector('.row'));
  assert.equal(isUp(view), true);
  lift([two, ...inCard]);
  assert.equal(said(tip(view)), one.getAttribute('aria-label'), 'another cell');
  lift([view.shadowRoot.querySelector('.row'), ...inCard]);
  assert.equal(isUp(view), false, 'a strike beside the map');
  tap(view, two);
  lift([document.createElement('p')]);
  assert.equal(isUp(view), false, 'anything else on the page');
  tap(view, one);
  lift([document.createElement('p')], 'mouse');
  assert.equal(isUp(view), false, "a mouse's click too");
  // Another map on the page has its own panel.
  const other = await draw();
  tap(view, two);
  lift([valued(other)[0], other.shadowRoot, other]);
  assert.equal(isUp(view), false, 'a cell of another map');
  // A mouse's panel is the pointer's: a click takes none away.
  hovers = true;
  view.shadowRoot.dispatchEvent({ type: 'pointerover', pointerType: 'mouse', target: one });
  point(view, one, 100, 120);
  lift([document.createElement('p')], 'mouse');
  assert.equal(isUp(view), true);
  // Off the page the map listens no more.
  const before = lifts().length;
  other.connected = false;
  other.disconnectedCallback();
  drawn.splice(drawn.indexOf(other), 1);
  assert.equal(lifts().length, before - 1);
});

test("a finger's panel lies in the map and goes with its cell: the page's scroll leaves it, and a scroll of the map in its frame takes it away", async () => {
  hovers = false;
  const view = await draw();
  const [one, two] = valued(view);
  // The map's box begins at 21, 262. The cell is at 300, 400, so the panel is to be at 210, 300 in the window.
  mapBox = { left: 21, top: 262, right: 354, bottom: 900, width: 333, height: 638 };
  cellBox = boxAt(300, 400);
  tap(view, one);
  assert.equal(tip(view).parentNode, map(view), 'in the map');
  assert.deepEqual(place(view), [`${210 - 21}px`, `${300 - 262}px`]);
  const rule = SOURCE.match(/\n\.tip\.tapped \{([^}]*)\}/)?.[1] ?? '';
  assert.match(rule, /position: absolute/);
  assert.match(SOURCE, /\n:host\(\[data-symbol-panel\]\) \.panels \{ position: relative; \}/);
  scrollPage();
  assert.equal(isUp(view), true, 'the page takes it along');
  view.shadowRoot.dispatchEvent({ type: 'scroll' });
  assert.equal(isUp(view), false, 'the cells moved from under it');
  // It slides under what a page keeps at the top of the window: the strip, and the bar on this folder's own page.
  const layer = Number(/z-index: (\d+)/.exec(rule)?.[1]);
  const bars = [readFileSync(new URL('../signals/src/signal-view-strip.js', import.meta.url), 'utf8'), readFileSync(new URL('../signals/src/page.css', import.meta.url), 'utf8')]
    .flatMap((text) => [...text.matchAll(/position: sticky; top: 0; z-index: (\d+)/g)].map((found) => Number(found[1])));
  assert.equal(bars.length, 2);
  assert.ok(layer >= 1 && bars.every((bar) => layer < bar), `${layer} under ${bars}`);
  // A mouse's panel is out of the map again, in the window, at the pointer.
  tap(view, two);
  hovers = true;
  view.shadowRoot.dispatchEvent({ type: 'pointerover', pointerType: 'mouse', target: one });
  point(view, one, 100, 120);
  assert.equal(tip(view).parentNode, view.shadowRoot);
  assert.deepEqual(place(view), ['114px', '134px']);
});

test("a finger's panel stays up through a redraw, reads the new figures, and goes where its cell is now, on the same side of it", async () => {
  hovers = false;
  const view = await draw();
  const at = cells(view).findIndex((one) => !one.classList.contains('none'));
  mapBox = { left: 0, top: 300, right: 1024, bottom: 900, width: 1024, height: 600 };
  cellBox = boxAt(300, 400);
  tap(view, cells(view)[at]);
  assert.deepEqual(place(view), ['210px', `${300 - 300}px`]);
  const old = said(tip(view));
  // A browser tells the cell in focus of its going, when the redraw takes it off the page.
  const body = map(view).parentNode;
  const { replaceChildren } = body;
  let told = 0;
  body.replaceChildren = (...nodes) => {
    const held = view.shadowRoot.activeElement;
    if (held && !told) { told += 1; held.dispatchEvent({ type: 'blur' }); }
    replaceChildren.apply(body, nodes);
    cellBox = boxAt(300, 440); // the new feed has two rows more over this one
  };
  await again(view, renewed(FEED));
  assert.equal(told, 1, 'the cell had the focus');
  const now = cells(view)[at];
  assert.notEqual(now.getAttribute('aria-label'), old);
  assert.equal(said(tip(view)), now.getAttribute('aria-label'));
  assert.deepEqual(place(view), ['210px', `${440 - 30 - 70 - 300}px`]);
  assert.equal(pressed(now), true);
  // The reader scrolled on, so that there is no room over the cell in the window any more. Drawn again, the panel keeps
  // its side: nothing the reader did asks for a move.
  mapBox = { ...mapBox, top: 0 };
  body.replaceChildren = (...nodes) => { replaceChildren.apply(body, nodes); cellBox = boxAt(300, 60); };
  await again(view, FEED);
  assert.deepEqual(place(view), ['210px', `${60 - 30 - 70}px`]);
});

test("a phone turned: a finger's panel goes where its cell went, on the side with room there, and a mouse's stays at the pointer", async () => {
  hovers = false;
  let sized = null;
  globalThis.ResizeObserver = class { constructor(run) { sized = run; } observe() {} disconnect() {} };
  try {
    const view = await draw();
    const [one, two] = valued(view);
    cellBox = boxAt(300, 400);
    tap(view, one);
    cellBox = boxAt(600, 200);
    sized();
    assert.deepEqual(place(view), [`${620 - 110}px`, `${200 - 30 - 70}px`]);
    const words = one.getAttribute('aria-label');
    assert.equal(said(tip(view)), words);
    // The cell is by the window's top now. While only the map's height is new the panel keeps its side; with another
    // width the phone was turned, and it goes where there is room.
    cellBox = boxAt(600, 60);
    sized();
    assert.equal(place(view)[1], `${60 - 30 - 70}px`);
    for (const [width, top] of [[770, 60], [333, 400]]) {
      bodyWide = width;
      cellBox = boxAt(600, top);
      sized();
      assert.equal(place(view)[1], `${top === 60 ? 80 + 30 : 400 - 30 - 70}px`, `${width} wide`);
      cellBox = boxAt(600, 60);
      sized();
      assert.equal(place(view)[1], `${top === 60 ? 80 + 30 : 60 - 30 - 70}px`, `${width} wide still`);
      assert.equal(said(tip(view)), words);
    }
    // With no panel up, none comes.
    lift([document.createElement('p')]);
    sized();
    assert.equal(isUp(view), false);
    view.shadowRoot.dispatchEvent({ type: 'pointerover', pointerType: 'mouse', target: two });
    point(view, two, 100, 120);
    sized();
    assert.deepEqual(place(view), ['114px', '134px']);
  } finally {
    delete globalThis.ResizeObserver;
  }
});

test('another symbol, or a feed taken down, takes the panel with it', async () => {
  hovers = false;
  const view = await draw();
  tap(view, valued(view)[0]);
  assert.equal(isUp(view), true);
  world.answers = {};
  view.setAttribute('symbol', 'SPY');
  view.attributeChangedCallback();
  await aMoment();
  assert.equal(isUp(view), false);
  assert.equal(tip(view).textContent, '');
});

test('a mouse that comes after a finger is told by its own events, and its panel is at the pointer', async () => {
  const view = await draw();
  const before = line(view).textContent;
  const [one, two] = valued(view);
  cellBox = boxAt(300, 400);
  tap(view, one);
  assert.equal(tip(view).classList.contains('tapped'), true);
  view.shadowRoot.dispatchEvent({ type: 'pointerover', pointerType: 'mouse', target: two });
  point(view, two, 100, 120);
  assert.equal(said(tip(view)), two.getAttribute('aria-label'));
  assert.deepEqual(place(view), ['114px', '134px']);
  assert.equal(tip(view).classList.contains('tapped'), false, 'and the pointer never lands on it');
  map(view).dispatchEvent({ type: 'mouseleave' });
  assert.equal(isUp(view), false, 'its leave takes the panel away');
  assert.equal(line(view).textContent, before);
  // A mouse's click, and a key's, choose, and put up nothing of their own where a pointer can hover.
  two.dispatchEvent({ type: 'click', pointerType: 'mouse' });
  assert.deepEqual([pressed(two), isUp(view)], [true, false]);
  one.dispatchEvent({ type: 'click', pointerType: '' });
  assert.deepEqual([pressed(one), isUp(view)], [true, false]);
  // On every other page the line reads what the mouse is on again, after a finger too.
  const other = await draw({ symbolPage: false });
  const [three, four] = valued(other);
  tap(other, three);
  other.shadowRoot.dispatchEvent({ type: 'pointerover', pointerType: 'mouse', target: four });
  four.dispatchEvent({ type: 'mouseenter' });
  assert.equal(said(line(other)), four.getAttribute('aria-label'));
  map(other).dispatchEvent({ type: 'mouseleave' });
  assert.equal(said(line(other)), three.getAttribute('aria-label'), 'and goes back to the chosen cell');
});

test("where nothing can hover, a screen reader's click and a pen's put up the panel as a finger's does", async () => {
  hovers = false;
  // The keys and a screen reader send a click alone: no pointer comes over the card before it, so none is a mouse's. A
  // pen comes and presses first, and Safari calls its click a mouse's too.
  for (const [came, says] of [[null, ''], [null, 'mouse'], [null, null], ['pen', 'pen'], ['pen', 'mouse'], ['pen', null]]) {
    const view = await draw();
    const [one] = valued(view);
    if (came) press(view, one, came);
    one.dispatchEvent(says === null ? { type: 'click' } : { type: 'click', pointerType: says });
    assert.equal(pressed(one), true);
    assert.equal(said(tip(view)), one.getAttribute('aria-label'), `came ${came}, a click of ${JSON.stringify(says)}`);
  }
  // A mouse used with such a screen, as with a tablet's trackpad, has its panel at the pointer: its click moves nothing.
  const view = await draw();
  const [one] = valued(view);
  view.shadowRoot.dispatchEvent({ type: 'pointerover', pointerType: 'mouse', target: one });
  point(view, one, 100, 120);
  one.dispatchEvent({ type: 'click', pointerType: 'mouse' });
  assert.deepEqual([pressed(one), isUp(view), ...place(view)], [true, true, '114px', '134px']);
  one.dispatchEvent({ type: 'click', pointerType: 'mouse' });
  assert.deepEqual([pressed(one), isUp(view), ...place(view)], [false, true, '114px', '134px'], 'the pointer is still on the cell');
});

test("where nothing can hover, one press of a key or a screen reader lets go of a chosen cell, its panel up or away; a finger's and a pen's have the panel back first", async () => {
  hovers = false;
  // What a press by the keys or a screen reader sends: a click alone, with no clicks counted. It names no pointer, or it
  // is no pointer event at all.
  for (const says of ['', null]) {
    const press = (cell) => cell.dispatchEvent(says === null ? { type: 'click', detail: 0 } : { type: 'click', detail: 0, pointerType: says });
    for (const focused of [true, false]) {
      const view = await draw();
      const before = line(view).textContent;
      const [one, two] = valued(view);
      const how = `a click of ${JSON.stringify(says)}, ${focused ? 'in' : 'out of'} focus`;
      if (focused) one.focus();
      press(one);
      assert.deepEqual([pressed(one), isUp(view)], [true, true], `chosen: ${how}`);
      press(one);
      assert.deepEqual([pressed(one), isUp(view)], [false, false], `let go of, with its panel: ${how}`);
      press(one);
      // Put away: by the page's scroll where the focus put it up, else by a tap beside the map.
      if (focused) { one.dispatchEvent({ type: 'blur' }); one.focus(); scrollPage(); }
      lift([line(view), view.shadowRoot, view]);
      assert.deepEqual([pressed(one), isUp(view)], [true, false], `chosen, its panel away: ${how}`);
      press(one);
      assert.deepEqual([pressed(one), isUp(view)], [false, false], `let go of at once: ${how}`);
      press(two);
      assert.deepEqual([pressed(two), said(tip(view))], [true, two.getAttribute('aria-label')], `another is chosen: ${how}`);
      assert.equal(line(view).textContent, before);
    }
  }
  // On such a screen a finger or a pen comes first, and its click is counted. An older browser names neither.
  for (const [came, says] of [['touch', 'touch'], ['touch', 'mouse'], ['touch', null], ['pen', 'pen'], ['pen', 'mouse'], ['pen', null]]) {
    const view = await draw();
    const [one] = valued(view);
    const how = `came ${came}, a click of ${JSON.stringify(says)}`;
    const tapIt = () => { press(view, one, came); one.dispatchEvent(says === null ? { type: 'click', detail: 1 } : { type: 'click', detail: 1, pointerType: says }); };
    tapIt();
    lift([line(view), view.shadowRoot, view], came);
    assert.deepEqual([pressed(one), isUp(view)], [true, false], how);
    tapIt();
    assert.deepEqual([pressed(one), isUp(view)], [true, true], `the panel is back first: ${how}`);
    tapIt();
    assert.deepEqual([pressed(one), isUp(view)], [false, false], `and then the cell is let go: ${how}`);
  }
});

/**
 * A finger that came down on a cell moves over the map, or is let go. A browser tells that to the cell it first touched;
 * the map asks what is under it now.
 */
function fingerOver(view, first) {
  return (type, cell, clientX, clientY = 120) => {
    view.shadowRoot.elementFromPoint = () => cell;
    map(view).dispatchEvent({ type, target: first, pointerType: 'touch', clientX, clientY });
  };
}

test('a finger that slides over the map reads each cell it passes in the line on another page; on the symbol page a slide is a scroll', async () => {
  for (const symbolPage of [false, true]) {
    const view = await draw({ symbolPage });
    const largest = line(view).textContent;
    const chosen = [];
    view.addEventListener('ss-select', (event) => chosen.push(event.detail));
    const [one, two] = valued(view);
    const empty = cells(view).find((cell) => cell.classList.contains('none'));
    const finger = fingerOver(view, one);
    press(view, one);
    if (symbolPage) {
      for (const [cell, x] of [[one, 112], [two, 150]]) finger('pointermove', cell, x);
      finger('pointerup', two, 150);
      assert.deepEqual([line(view).textContent, isUp(view), chosen.length], [largest, false, 0]);
      continue;
    }
    finger('pointermove', one, 110);
    assert.equal(said(line(view)), one.getAttribute('aria-label'), 'the cell under the finger is in the line');
    finger('pointermove', two, 150);
    assert.equal(said(line(view)), two.getAttribute('aria-label'), 'and then the next');
    finger('pointermove', one, 104);
    assert.equal(said(line(view)), one.getAttribute('aria-label'), 'and the first again, where the slide began');
    // The cell it lifts from is chosen, and stays in the line.
    finger('pointermove', two, 150);
    finger('pointerup', two, 150);
    assert.equal(pressed(two), true);
    assert.equal(chosen.length, 1);
    assert.equal(said(line(view)), two.getAttribute('aria-label'));
    // A slide to the left that ends on a cell with no value chooses nothing: the line goes back to the chosen cell.
    press(view, one);
    finger('pointermove', empty, 90);
    assert.equal(said(line(view)), empty.getAttribute('aria-label'));
    finger('pointerup', empty, 90);
    assert.equal(chosen.length, 1);
    assert.equal(said(line(view)), two.getAttribute('aria-label'));
  }
});

test('a finger that trembles in its tap, or goes up or down, slides over nothing: the line keeps its words, and the click chooses', async () => {
  const view = await draw({ symbolPage: false });
  const [one, two] = valued(view);
  const largest = line(view).textContent;
  const finger = fingerOver(view, one);
  press(view, one);
  for (const [x, y] of [[101, 120], [103, 122], [96, 119], [109, 118], [91, 121], [100, 170], [108, 40]]) {
    finger('pointermove', y > 125 ? two : one, x, y);
    assert.equal(line(view).textContent, largest, `${x}, ${y}`);
  }
  finger('pointerup', one, 101);
  assert.equal(line(view).textContent, largest);
  tap(view, one);
  assert.deepEqual([pressed(one), said(line(view))], [true, one.getAttribute('aria-label')]);
});

test('a tap on the map after one on a line of the top list is a tap of its own: it chooses the cell it touches', async () => {
  for (const symbolPage of [false, true]) for (const trembles of [[], [2, -1]]) {
    const view = await draw({ symbolPage });
    tap(view, view.shadowRoot.querySelectorAll('.tops tbody tr')[2], { focused: false });
    const first = cells(view).find(pressed);
    const [two] = valued(view).filter((cell) => cell !== first);
    assert.ok(first && two);
    const says = line(view).textContent;
    tap(view, two, { trembles, between: () => assert.equal(line(view).textContent, says, 'nothing is written before the click') });
    assert.deepEqual([pressed(first), pressed(two)], [false, true]);
    assert.equal(said(symbolPage ? tip(view) : line(view)), two.getAttribute('aria-label'));
    // A slide that came before is over too: the next tap is no part of it.
    if (symbolPage) continue;
    const finger = fingerOver(view, two);
    press(view, two);
    finger('pointermove', first, 140);
    finger('pointerup', first, 140);
    assert.equal(pressed(first), true);
    const now = line(view).textContent;
    press(view, two);
    finger('pointermove', two, 102);
    assert.equal(line(view).textContent, now);
  }
});

test('a slide that the browser then takes for a scroll leaves no words behind, and chooses nothing', async () => {
  const view = await draw({ symbolPage: false });
  const [one, two] = valued(view);
  const largest = line(view).textContent;
  const bar = view.shadowRoot.querySelector('.float'); // the bar the live page pins to the top of a phone's window
  const finger = fingerOver(view, one);
  press(view, one);
  finger('pointermove', two, 130);
  assert.deepEqual([said(line(view)), bar.classList.contains('on')], [two.getAttribute('aria-label'), true]);
  finger('pointercancel', two, 130);
  assert.deepEqual([line(view).textContent, bar.classList.contains('on'), pressed(two)], [largest, false, false]);
  // With a cell chosen, the line goes back to that one.
  tap(view, one);
  press(view, two);
  finger('pointermove', two, 130);
  assert.equal(said(line(view)), two.getAttribute('aria-label'));
  finger('pointercancel', two, 130);
  assert.deepEqual([said(line(view)), pressed(one), pressed(two)], [one.getAttribute('aria-label'), true, false]);
  // A scroll that began no slide touches nothing.
  const kept = line(view).children[0];
  press(view, two);
  finger('pointermove', two, 102, 150);
  finger('pointercancel', two, 102, 150);
  assert.equal(line(view).children[0], kept);
});

test('one thick ring stands on the map at a time: the chosen cell takes it from the largest, and gives it back when it is let go', async () => {
  for (const pointer of ['touch', 'mouse']) {
    for (const symbolPage of [true, false]) {
      for (const top of ['5', null]) {
        hovers = pointer === 'mouse';
        const where = `${pointer}, ${symbolPage ? 'the symbol page' : 'another page'}, ${top ? 'five numbered' : 'none numbered'}`;
        const view = await draw({ symbolPage, more: { top } });
        // A tap, or a mouse that comes, clicks and goes again.
        const choose = (cell) => {
          if (pointer === 'touch') { tap(view, cell); return; }
          press(view, cell, 'mouse');
          cell.dispatchEvent({ type: 'mouseenter' });
          cell.dispatchEvent({ type: 'click', pointerType: 'mouse' });
          map(view).dispatchEvent({ type: 'mouseleave' });
        };
        const [largest, ...others] = ringed(view);
        assert.equal(others.length, 0, where);
        assert.equal(largest.getAttribute('aria-label'), line(view).title, `${where}: at rest it is on the cell the line names`);
        const reads = line(view).textContent;
        // Another cell: one that is numbered too, where some are.
        const other = valued(view).find((cell) => cell !== largest && cell.classList.contains('top') === Boolean(top));
        if (pointer === 'mouse') {
          press(view, other, 'mouse');
          other.dispatchEvent({ type: 'mouseenter' });
          // On another page the line reads the cell under the mouse, and the ring goes with the words "Largest: ".
          assert.deepEqual(ringed(view), symbolPage ? [largest] : [], `${where}: a mouse that only passes`);
          map(view).dispatchEvent({ type: 'mouseleave' });
          assert.deepEqual(ringed(view), [largest], `${where}: and is gone again`);
        }
        choose(other);
        assert.deepEqual([pressed(other), ringed(view).length], [true, 0], where);
        assert.equal(largest.classList.contains('top'), Boolean(top), `${where}: a numbered cell keeps its fine ring, and no other has one`);
        if (symbolPage) assert.equal(line(view).textContent, reads, `${where}: the line still names the largest`);
        // The panel is put away: the cell is still the chosen one, and still the only one with a thick ring.
        lift([document.createElement('p')]);
        assert.deepEqual([pressed(other), ringed(view).length], [true, 0], where);
        // The largest itself has one ring too, the chosen cell's, and its own again once it is let go.
        choose(largest);
        assert.deepEqual([pressed(largest), ringed(view).length], [true, 0], where);
        choose(largest);
        assert.equal(pressed(largest), false, where);
        assert.deepEqual(ringed(view), [largest], where);
      }
    }
  }
});

test('the thick ring through a redraw: a chosen cell that is drawn again keeps it, and one that is gone gives it back', async () => {
  hovers = false;
  const view = await draw();
  const choice = () => cells(view).filter(pressed);
  // Chosen from outside, as the page does for a contract picked in its history card.
  const put = FEED.panels[1];
  const r = put.values.findIndex((row) => row.some((value) => value !== null));
  const c = put.values[r].findIndex((value) => value !== null);
  view.highlight({ panel: put.key, row: put.rows[r], column: FEED.columns[c] });
  assert.deepEqual([choice().length, ringed(view).length], [1, 0]);
  await again(view, renewed(FEED));
  assert.deepEqual([choice().length, ringed(view).length], [1, 0]);
  // The next feed has no such strike. Nothing is chosen any more, and the ring is on the cell the line names.
  const without = structuredClone(FEED);
  for (const panel of without.panels) {
    const at = panel.rows.indexOf(put.rows[r]);
    if (at < 0) continue;
    for (const name of ['rows', 'values', 'market', 'model', 'asOf']) panel[name]?.splice(at, 1);
  }
  await again(view, without);
  assert.deepEqual([choice().length, ringed(view).map((cell) => cell.getAttribute('aria-label'))], [0, [line(view).title]]);
});

test('a cell chosen in the panel that is not on show leaves the largest one on show its thick ring', async () => {
  hovers = false;
  const [one, other] = FEED.panels.map((panel) => panel.key);
  const view = await draw({ more: { panel: one } });
  const turnTo = async (panel) => { view.setAttribute('panel', panel); view.attributeChangedCallback(); await aMoment(); };
  tap(view, valued(view)[0]);
  assert.deepEqual([cells(view).filter(pressed).length, ringed(view).length], [1, 0]);
  await turnTo(other);
  assert.deepEqual([cells(view).filter(pressed).length, ringed(view).length], [0, 1]);
  await turnTo(one);
  assert.deepEqual([cells(view).filter(pressed).length, ringed(view).length], [1, 0], 'it is still the chosen one');
});

/**
 * What the card's own style sheet gives one part of it, for a card with these attributes on this screen: of the rules
 * that hold there the one a browser takes, the more exact name before the later one. It reads a part's name alone and
 * after :host(...), with [this] and :not([that]).
 */
function styled(css, part, property, attributes, { width, finger }) {
  const asked = { 'hover: none': finger, 'pointer: coarse': finger, 'prefers-color-scheme: dark': true };
  const holds = (media) => media.split(',').some((screen) => [...screen.matchAll(/\(([^)]+)\)/g)].every(([, ask]) => {
    const [name, value] = ask.split(': ');
    if (name === 'max-width') return width <= Number.parseFloat(value);
    if (name === 'min-width') return width >= Number.parseFloat(value);
    assert.ok(ask in asked, `the sheet asks a screen for "${ask}", which this test does not know`);
    return asked[ask];
  }));
  let [won, weighed] = [undefined, 0];
  const read = (rules) => {
    for (const [, names, body] of rules.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      const value = body.match(new RegExp(`(?:^|;)\\s*${property}: ([^;]+)`))?.[1];
      if (value === undefined) continue;
      for (const name of names.split(',')) {
        const found = name.trim().match(new RegExp(`^(?::host\\((.+)\\) )?\\.${part}$`));
        if (!found) continue;
        const wants = [...(found[1] ?? '').matchAll(/(:not\()?\[([\w-]+)\]/g)];
        if (!wants.every(([, not, attribute]) => attributes.includes(attribute) === !not)) continue;
        const weight = 1 + (found[1] ? 1 + wants.length : 0);
        if (weight >= weighed) [won, weighed] = [value.trim(), weight];
      }
    }
  };
  const plain = css.replace(/\/\*[\s\S]*?\*\//g, '');
  for (const [, media, inside, rule] of plain.matchAll(/@media ([^{]+)\{((?:[^{}]*\{[^{}]*\})*)\s*\}|([^{}@]+\{[^{}]*\})/g)) {
    if (rule) read(rule);
    else if (holds(media)) read(inside);
  }
  return won;
}

test('under a finger no row of the map is lower than 24, however wide the screen, and a frame that fills a height has the room', async () => {
  const own = await draw();
  const css = own.shadowRoot.querySelector('style').textContent;
  const phones = [320, 375, 430, 700];
  const wider = [700.5, 768, 812, 1024, 1366];
  const rows = (attributes, width, finger) => styled(css, 'grid', 'grid-auto-rows', attributes, { width, finger });
  const frame = (attributes, width, finger) => styled(css, 'wrap', 'min-height', attributes, { width, finger });
  // The symbol page's map, and any other that has its own height.
  for (const attributes of [['data-symbol-panel', 'headed', 'top'], ['panel']]) {
    for (const width of [...phones, ...wider]) assert.equal(rows(attributes, width, true), '24px', `a finger, ${width} wide`);
    for (const width of phones) assert.equal(rows(attributes, width, false), '24px', `a narrow window, ${width} wide, as it was`);
    for (const width of wider) assert.equal(rows(attributes, width, false), '20px', `a mouse, ${width} wide, as it was`);
  }
  // The live page's map fills a height. On a phone it is as high as its rows. On a wider screen it goes on filling, with
  // no row under 24, and its frame is high enough for them: it does not scroll inside itself for that.
  const live = ['fill', 'float', 'top'];
  for (const width of phones) assert.deepEqual([rows(live, width, true), styled(css, 'grid', 'height', live, { width, finger: true })], ['24px', 'auto']);
  for (const width of wider) {
    assert.deepEqual([rows(live, width, true), rows(live, width, false)], ['minmax(24px, 1fr)', 'minmax(16px, 1fr)'], `${width} wide`);
    const gap = Number.parseFloat(styled(css, 'grid', 'gap', live, { width, finger: true }));
    const padding = Number.parseFloat(styled(css, 'wrap', 'padding', live, { width, finger: true }));
    for (const [finger, row] of [[true, 24], [false, 16]]) {
      const [, each, more] = frame(live, width, finger).match(/^calc\(var\(--lines\) \* (\d+)px \+ (\d+)px\)$/);
      for (const lines of [8, 19, 24]) assert.ok(lines * each + Number(more) >= lines * row + (lines - 1) * gap + 2 * padding, `${lines} lines of ${row}, ${width} wide`);
    }
  }
  // A small card is a picture of the map, and keeps its own rows.
  for (const width of [375, 1024]) assert.deepEqual([rows(['compact', 'fill'], width, true), frame(['compact', 'fill'], width, true)], ['11px', '0']);
  // The frame is told its lines where the map fills a height, two dozen at most, and nowhere else.
  const told = (view) => view.shadowRoot.querySelector('.wrap').getAttribute('style');
  assert.equal(told(own), null);
  assert.equal(told(await draw({ symbolPage: false, more: { fill: '', compact: '' } })), null);
  const lines = new Set(FEED.panels.flatMap((panel) => panel.rows)).size + 2;
  assert.equal(told(await draw({ symbolPage: false, more: { fill: '' } })), `--lines: ${Math.min(lines, 24)}`);
});

test("no shared style reaches the small panel: the names of its classes are the card's own", async () => {
  const view = await draw();
  tap(view, valued(view)[0]);
  const names = tip(view).className.split(' ');
  assert.equal(names.length, 2, "its own and the finger's");
  for (const name of names) assert.doesNotMatch(BASE_CSS, new RegExp(`\\.${name}(?![\\w-])`), name);
});

test('on every other page the line reads the cell under the pointer, as before, and no panel is put up', async () => {
  const view = await draw({ symbolPage: false });
  const [cell] = cells(view).filter((one) => !one.classList.contains('none'));
  point(view, cell, 100, 120);
  assert.equal(said(line(view)), cell.getAttribute('aria-label'));
  assert.equal(tip(view).hidden, true);
});

test('the small panel never catches the pointer, sits over the page, and is not read twice', async () => {
  const rule = SOURCE.match(/\n\.tip \{([^}]*)\}/)?.[1] ?? '';
  assert.match(rule, /pointer-events: none/);
  assert.match(rule, /position: fixed/);
  // Its widest is the window without the scroll bar: a fixed panel's 100%, not 100vw, which counts the bar.
  assert.match(rule, /max-width: min\(300px, calc\(100% - 16px\)\)/);
  assert.doesNotMatch(rule, /vw/);
  const view = await draw();
  assert.equal(tip(view).getAttribute('aria-hidden'), 'true');
  assert.equal(tip(view).hidden, true, 'nothing is pointed at yet');
});

test('no line of the small panel ends with a dot: a part that ends a line keeps its dot unseen, so nothing moves', async () => {
  const view = await draw();
  const [cell] = valued(view).filter((one) => one.getAttribute('aria-label').split(' · ').length >= 4);
  assert.ok(cell, 'a cell with a name and at least three parts after it');
  // The panel lays out as a browser does at its widest: the name on a line of its own, then two parts on the second
  // line, and the rest on the third. Each part is 16 high, and a line starts 16 below the one before it.
  const onLine = [0, 1, 1, 2, 2, 2];
  const before = world.layout;
  world.layout = (node) => {
    const parts = node.parentNode?.classList?.contains('tip') ? node.parentNode.children : null;
    const at = parts ? parts.indexOf(node) : -1;
    if (at < 0) return before(node);
    const top = 6 + 16 * onLine[at];
    return { rect: { left: 9, top, right: 109, bottom: top + 16, width: 100, height: 16 } };
  };
  try {
    point(view, cell, 100, 120);
    const parts = tip(view).children;
    const ends = parts.map((part) => part.classList.contains('d-end'));
    // The name ends the first line and the third part ends the second: each is marked. The second part, with a part
    // after it on its own line, and the fourth, are not.
    assert.deepEqual(ends.slice(0, 4), [true, false, true, false]);
    assert.equal(said(tip(view)), cell.getAttribute('aria-label'), 'the words are the same');
    // The mark hides the dot and keeps its room: the parts do not move up into a line that had no room for them.
    const rule = SOURCE.match(/\n\.tip \.d-part\.d-end::after \{([^}]*)\}/)?.[1] ?? '';
    assert.match(rule, /visibility: hidden/);
    assert.doesNotMatch(rule, /content|display/);
    // Moved, and laid out on one line, the marks go.
    onLine.fill(1, 1);
    point(view, cell, 300, 120);
    assert.deepEqual(tip(view).children.slice(1, -1).map((part) => part.classList.contains('d-end')), tip(view).children.slice(1, -1).map(() => false));
  } finally {
    world.layout = before;
  }
});

// On every other page the line over the map reads the cell that is pointed at. It keeps the room of all that it can say, laid
// under it out of sight in the same place of one grid, so it is as tall for one cell as for the next and the map stays put.
const room = (view) => view.shadowRoot.querySelector('.room');
const roomSays = (view) => room(view).children.map((one) => one.textContent);
test('on another page a card, full or small, keeps room over the map for every line that it can say', async () => {
  for (const more of [{}, { compact: '' }]) {
    const view = await draw({ symbolPage: false, more });
    const says = roomSays(view), lines = new Set(says);
    assert.match(line(view).textContent, /^Largest: /);
    assert.equal(lines.has(line(view).textContent), true, 'the largest gap has its room');
    for (const cell of cells(view)) {
      cell.dispatchEvent({ type: 'mouseenter' });
      assert.doesNotMatch(line(view).textContent, /^Largest: /);
      assert.equal(lines.has(line(view).textContent), true, line(view).textContent);
      // Each part has the letters of the line itself, or its room would be another's.
      const twin = room(view).children[says.indexOf(line(view).textContent)];
      assert.deepEqual(twin.children.map((part) => part.className), line(view).children.map((part) => part.className));
      assert.equal(twin.className, 'read');
    }
    assert.deepEqual(roomSays(view), says, 'and it does not change under a pointer');
    assert.equal(room(view).parentNode, line(view).parentNode);
    assert.equal(room(view).getAttribute('aria-hidden'), 'true');
    assert.equal(room(view).querySelectorAll('[aria-live]').length, 0);
  }
});

test('a call kept while looking at puts still has room when the mouse leaves and a put takes its place', async () => {
  const feed = structuredClone(FEED);
  const [calls, puts] = feed.panels;
  calls.rows = calls.rows.map((row) => `Example of a longer row label for the first panel only ${row}`);
  for (const more of [{}, { compact: '' }, { table: '' }]) {
    const view = await draw({ symbolPage: false, more: { panel: calls.key, ...more } });
    await again(view, feed);
    const first = () => 'table' in more ? view.shadowRoot.querySelector('tbody tr') : valued(view)[0];
    first().click();
    const call = line(view).textContent;
    assert.match(call, /longer row label/);
    view.setAttribute('panel', puts.key);
    view.attributeChangedCallback();
    await aMoment();
    const roomBefore = roomSays(view);
    const put = first();
    put.dispatchEvent({ type: 'mouseenter' });
    assert.notEqual(line(view).textContent, call);
    (map(view) || put.parentNode).dispatchEvent({ type: 'mouseleave' });
    assert.equal(line(view).textContent, call);
    assert.ok(roomBefore.includes(call), 'the previous panel’s choice has room');
    tap(view, put);
    assert.notEqual(line(view).textContent, call);
    assert.ok(roomBefore.includes(line(view).textContent));
    assert.deepEqual(roomSays(view), roomBefore, 'the previous line still holds its space');
  }
});

test('a strike shown only to line up the two panels has room for its No value detail', async () => {
  const feed = structuredClone(FEED);
  const calls = feed.panels[0];
  const missing = calls.rows[0];
  for (const name of ['rows', 'values', 'market', 'model', 'asOf']) calls[name]?.shift();
  for (const more of [{}, { compact: '' }]) {
    const view = await draw({ symbolPage: false, more });
    await again(view, feed);
    const blanks = cells(view).filter((cell) => cell.getAttribute('aria-label').includes(`${missing} call`));
    assert.equal(blanks.length, feed.columns.length);
    const lines = new Set(roomSays(view));
    for (const blank of blanks) {
      blank.dispatchEvent({ type: 'mouseenter' });
      assert.match(line(view).textContent, /No value/);
      assert.ok(lines.has(line(view).textContent), line(view).textContent);
    }
  }
});

test('new figures make the room anew, and a card with no feed keeps none of the last one', async () => {
  const view = await draw({ symbolPage: false });
  const before = roomSays(view);
  world.answers = { 'grid-QQQ.json': renewed(FEED) };
  const come = new Promise((resolve) => view.addEventListener('ss-loaded', resolve));
  view.refresh();
  await Promise.resolve();
  assert.deepEqual(roomSays(view), [], 'while the other feed is on its way');
  await come;
  assert.equal(roomSays(view).length, before.length);
  assert.notDeepEqual(roomSays(view), before);
});

test("the symbol page's line reads one thing alone, and keeps no room for another", async () => {
  assert.deepEqual(roomSays(await draw()), []);
});

test('the room is laid out where the line can wrap, over itself and out of sight, and nowhere else', () => {
  const css = SOURCE.slice(SOURCE.indexOf('const CSS'), SOURCE.indexOf('class SignalHeatmap'));
  assert.match(css, /\n\.line \{ display: contents; \}\n\.room \{ display: none; \}\n/);
  const phone = css.match(/\n@media \(max-width: 700px\) \{\n[\s\S]*?\n\}/)[0];
  const one = 'display: grid; grid-template-columns: minmax(0, 1fr);';
  for (const rule of [
    `  :host(:not([data-symbol-panel])) .line { ${one} flex: 1 1 100%; min-width: 0; order: 3; }`,
    `  :host(:not([data-symbol-panel])) .room { ${one} visibility: hidden; }`,
    '  .line > *, .room > * { grid-area: 1 / 1; }',
  ]) assert.ok(phone.includes(`\n${rule}\n`), rule);
  for (const rule of [
    `:host([compact]) .line { ${one} flex: 1 1 100%; min-width: 0; }`,
    `:host([compact]) .room { ${one} visibility: hidden; }`,
    ':host([compact]) :is(.line, .room) > * { grid-area: 1 / 1; }',
  ]) assert.ok(css.includes(`\n${rule}\n`), rule);
});

test('the bar that a mouse only passing over the map puts up has no button to tab to, and one that stays has', async () => {
  // A page that slides under a mouse at rest passes its cells under it, and the bar comes and goes with them. A
  // Shift+Tab in that moment would go to the bar's button and be left with nowhere to be once the bar is gone.
  const view = await draw({ symbolPage: false });
  const bar = view.shadowRoot.querySelector('.float'), close = bar.querySelector('button');
  const map = view.shadowRoot.querySelector('.panels');
  const [one, two] = [cells(view)[5], cells(view)[6]];
  const said = () => [bar.classList.contains('on'), close.tabIndex];
  const mouse = (node, type, more = {}) => node.dispatchEvent(Object.assign(new Event(type), more));

  mouse(one, 'mouseenter');
  assert.deepEqual(said(), [true, -1], 'a mouse passes over a cell');
  mouse(map, 'mouseleave');
  assert.equal(bar.classList.contains('on'), false, 'and is gone again');

  mouse(one, 'mouseenter');
  mouse(one, 'click', { pointerType: 'mouse' });
  assert.deepEqual(said(), [true, 0], 'a cell is chosen: its bar stays, and can be closed by the keys');
  mouse(two, 'mouseenter');
  assert.deepEqual(said(), [true, 0], 'a mouse over another cell: the bar stays for the chosen one after it');
  mouse(map, 'mouseleave');
  assert.deepEqual(said(), [true, 0], 'the mouse is gone, the chosen cell is not');

  one.click(); // by the keys: no mouse is on the map to take the bar away
  assert.deepEqual([one.getAttribute('aria-pressed'), ...said()], ['false', true, 0], 'let go of by the keys: the bar is still up, and can be closed');
  close.click();
  assert.equal(bar.classList.contains('on'), false);

  mouse(two, 'mouseenter');
  one.focus(); // come to by the keys, with the mouse still there
  assert.deepEqual(said(), [true, 0], 'a cell the keys came to: the bar is about that one, and can be closed');
});

for (const where of ['map', 'table', 'top list']) {
  test(`a second mouse click without moving over the ${where} leaves only a temporary bar`, async () => {
    const view = await draw({ symbolPage: false, more: { float: '', table: where === 'table' ? '' : null } });
    const bar = view.shadowRoot.querySelector('.float'), close = bar.querySelector('button');
    const target = where === 'map' ? valued(view)[0]
      : view.shadowRoot.querySelector(where === 'table' ? '.sheet tbody tr' : '.tops tbody tr');
    const area = where === 'map' ? map(view) : where === 'table' ? target.parentNode : target;
    const chosen = () => where === 'map' ? pressed(target) : target.classList.contains('on');
    const state = () => [chosen(), bar.classList.contains('on'), close.tabIndex];
    const escape = () => view.shadowRoot.dispatchEvent({ type: 'keydown', key: 'Escape' });
    const click = (detail) => target.dispatchEvent({ type: 'click', pointerType: 'mouse', detail });

    target.dispatchEvent({ type: 'mouseenter' });
    click(1);
    assert.deepEqual(state(), [true, true, 0], 'a deliberate selection stays');
    click(2);
    assert.deepEqual(state(), [false, true, -1], 'the resting mouse alone keeps the detail visible');
    escape();
    assert.equal(bar.classList.contains('on'), false);

    click(1);
    escape();
    assert.deepEqual(state(), [true, true, 0], 'Escape leaves the choice in place');
    click(1);
    area.dispatchEvent({ type: 'mouseleave' });
    assert.equal(bar.classList.contains('on'), false);

    // A browser can also count two separate clicks, and older ones omit the pointer type.
    target.dispatchEvent({ type: 'mouseenter' });
    for (let i = 0; i < 2; i++) target.dispatchEvent({ type: 'click', detail: 1 });
    assert.deepEqual(state(), [false, true, -1]);
    area.dispatchEvent({ type: 'mouseleave' });
    assert.equal(bar.classList.contains('on'), false);

    if (where !== 'table') {
      press(view, target, 'mouse');
      click(1);
      target.dispatchEvent({ type: 'click', detail: 0, pointerType: '' });
      escape();
      assert.deepEqual(state(), [false, true, 0], 'the keyboard leaves a reachable Close button');
      close.click();
    }
    tap(view, target);
    escape();
    assert.deepEqual(state(), [true, true, 0]);
    tap(view, target);
    assert.deepEqual(state().slice(0, 2), [false, false], 'a second tap closes the detail');
  });
}

test('a mouse that rests on the map or the table keeps the bar up, and Escape puts it away, wherever the focus is', async () => {
  // No key can close a bar whose button is no stop for Tab, and in the table the keys can choose nothing. So Escape does.
  const real = document.addEventListener, onPage = [];
  document.addEventListener = (type, run) => { if (type === 'keydown') onPage.push(run); };
  try {
    for (const attributes of [{}, { table: '' }]) {
      const where = 'table' in attributes ? 'the table' : 'the map';
      onPage.length = 0;
      const view = await draw({ symbolPage: false, more: attributes });
      const bar = view.shadowRoot.querySelector('.float'), close = bar.querySelector('button'), read = view.shadowRoot.querySelector('.read');
      const under = 'table' in attributes ? view.shadowRoot.querySelectorAll('tbody tr') : cells(view);
      const said = () => [bar.classList.contains('on'), close.tabIndex];
      const key = (name) => Object.assign(new Event('keydown'), { key: name });
      const inCard = (name) => view.shadowRoot.dispatchEvent(key(name)), elsewhere = (name) => onPage.forEach((run) => run(key(name)));
      for (const press of [inCard, elsewhere]) {
        under[1].dispatchEvent(new Event('mouseenter'));
        assert.deepEqual(said(), [true, -1], `${where}: a mouse rests on it`);
        const line = read.textContent;
        press('a');
        assert.equal(bar.classList.contains('on'), true, `${where}: another key leaves it`);
        press('Escape');
        assert.equal(bar.classList.contains('on'), false, `${where}: Escape puts it away`);
        assert.equal(read.textContent, line, `${where}: the line over the map still tells what the mouse is on`);
      }
      // A chosen cell's bar is the reader's own: its button closes it, and Escape leaves the choice as it was.
      under[1].click();
      inCard('Escape');
      assert.deepEqual(said(), [true, 0], `${where}: a chosen cell keeps its bar`);
    }
  } finally {
    document.addEventListener = real;
  }
});

test('a finger\'s tap on a cell with no value leaves a bar that the keys can close: no mouse will take it away', async () => {
  const view = await draw({ symbolPage: false });
  const bar = view.shadowRoot.querySelector('.float'), empty = cells(view).find((cell) => cell.classList.contains('none'));
  view.shadowRoot.dispatchEvent(Object.assign(new Event('pointerdown'), { pointerType: 'touch', clientX: 0 }));
  empty.dispatchEvent(new Event('mouseenter')); // a browser tells a finger's tap as a mouse too
  empty.dispatchEvent(Object.assign(new Event('click'), { pointerType: 'touch', detail: 1 }));
  assert.deepEqual([bar.classList.contains('on'), bar.querySelector('button').tabIndex, view.shadowRoot.querySelector('.cell[aria-pressed="true"]')], [true, 0, null]);
});
