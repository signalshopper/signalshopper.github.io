// What a page does with its view strip (src/signal-view-strip.js): it gives the strip the cards now shown, says
// which card is in view as the page scrolls, brings a card up under the strip when its tile is pressed, and keeps
// what the browser brings into view of its own accord under the strip, not behind it.
//
// The Providers page (src/app.js) and the Symbols page (src/symbol-page.js) do exactly this, so it is written
// once, here. What is worked out is in src/view-strip.js, as plain functions. This is the part that reads the
// layout and moves the page, so it runs in a browser, and in Node only in a stand-in for one.

import { stripTiles, tileInView } from './view-strip.js';

/** How far under the strip a card is brought, in pixels. */
export const UNDER = 12;

// How far a control's focus ring reaches out of its box, in pixels: 2 of line and at most 2 between (src/styles.js).
const RING = 4;

// How long after the page last moved a jump is taken to have arrived, in milliseconds.
const ARRIVED_MS = 150;

/**
 * Wire a page's strip to its cards. Answers `{ draw, mark, jump }`.
 *
 * `strip` is the page's <signal-view-strip>.
 * `cards()` answers the cards the strip may have a tile for, in the page's order, as `stripTiles` reads them:
 * `[key, element]` pairs, the element nothing where the page left that card out or it has no tile.
 * `above()` answers how many pixels another thing of the page keeps at the top of the window while the page
 * scrolls: a bar of the page's own that stays there. The strip then stays under it, not over it. A page with no
 * such thing leaves it out.
 *
 *   draw()      the strip's tiles are the cards now shown, each named as it heads itself. Call it when a card
 *               comes, goes or heads itself anew.
 *   mark()      says to the strip which card is in view, and keeps the page clear under it: once a frame at
 *               most, however often the page scrolls
 *   jump(key)   brings that card up under the strip and moves the focus to it. Answers whether there was such a
 *               card to go to. A press on a tile does this by itself.
 */
export function wireStrip(strip, { cards, above = () => 0 }) {
  // What the page keeps clear at the top of the window: the host page's own (the site's 18 pixels), or, while the
  // strip is on show, the strip and the space under it (keepClear). The browser adds it to a card's margin.
  const kept = () => parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
  // A reader who asked their system for less motion is taken to a card at once, not slid to it.
  const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const shown = () => cards().filter(([, view]) => view && !view.hidden);
  let asked = ''; // the card a tile was last pressed for, until the reader scrolls back up the page
  let lastScroll = 0;
  let marking = 0;
  let travelling = 0; // a timer, while the page is on its way to the card that was asked for
  let sliding = null; // that card, until the page comes to rest or the focus leaves it on the way
  const heardInside = new WeakSet(); // the cards whose own shadow root is listened to for a move of the focus

  // The strip stays under what the page keeps at the top, and says how much that is.
  function place() {
    const over = Math.max(0, Math.ceil(Number(above()) || 0));
    const top = over ? `${over}px` : '';
    if (strip.style.top !== top) strip.style.top = top;
    return over;
  }

  // While the strip is on show, the page keeps the strip and the space under it clear at the top of the window. So
  // what the browser brings into view of its own accord is under the strip and not behind it: a control the reader
  // tabs to, back up the page as well as down it, or a place on the page a link goes to. It is where a press brings
  // a card. With no strip on show, the page keeps what it kept before.
  const root = document.documentElement;
  const own = root.style.scrollPaddingTop;
  function keepClear() {
    const clear = strip.hidden ? own : `${place() + Math.ceil(strip.getBoundingClientRect().height) + UNDER}px`;
    if (root.style.scrollPaddingTop !== clear) root.style.scrollPaddingTop = clear;
  }

  // The page moves by itself on its way to a card that was asked for, up the page as well as down. Only once it
  // has come to rest is a move up the page the reader's own.
  function travel() {
    clearTimeout(travelling);
    travelling = setTimeout(() => { travelling = 0; sliding = null; lastScroll = scrollY; }, ARRIVED_MS);
    travelling?.unref?.();
  }

  function mark() {
    if (marking) return;
    marking = requestAnimationFrame(() => {
      marking = 0;
      keepClear(); // and the strip in its place
      if (strip.hidden) return;
      if (!travelling && scrollY < lastScroll - 1) asked = '';
      lastScroll = scrollY;
      // A card is brought to a whole number of pixels under the strip (jump), and the strip can be a fraction of
      // one tall: the line is rounded up the same way, so a card brought there is at the line and not just under it.
      const line = Math.ceil(strip.getBoundingClientRect().bottom) + UNDER + 1;
      const boxes = shown().map(([key, view]) => {
        const { top, bottom } = view.getBoundingClientRect();
        return { key, top, bottom };
      });
      const atEnd = innerHeight + scrollY >= document.documentElement.scrollHeight - 2;
      strip.current = tileInView(boxes, line, { atEnd, asked });
    });
  }

  function draw() {
    strip.tiles = stripTiles(cards());
    mark();
  }

  function jump(key) {
    const view = shown().find(([one]) => one === key)?.[1];
    if (!view) return false;
    asked = key;
    travel();
    // Under the strip, not behind it, and under what the page keeps over the strip. The page keeps that much clear
    // already (keepClear), so the margin is none, and it takes the place of one the card has of its own. It is more
    // only before the page has caught up with the strip.
    view.style.scrollMarginTop = `${Math.max(0, place() + Math.ceil(strip.getBoundingClientRect().height) + UNDER - kept())}px`;
    sliding = view; // before the card takes the focus, so its own focus does not end its slide
    // A move of the focus from the card into its own shadow root is heard there, and not by the window.
    if (view.shadowRoot && !heardInside.has(view)) {
      heardInside.add(view);
      view.shadowRoot.addEventListener('focusin', (event) => { if (sliding === view) goOn(view, event.composedPath?.()[0] ?? event.target); });
    }
    view.scrollIntoView({ behavior: calm() ? 'auto' : 'smooth', block: 'start' });
    // The focus goes with the reader, so the next Tab is inside the card and a screen reader reads on from it.
    // A card takes the focus only with a tabindex of -1, and keeps it only while the focus is in the card: a browser
    // leaves out of the Tab order every control of a card drawn in its own shadow root whose tabindex is -1, so
    // once the reader moves on, the card's controls are in the Tab order again, as on a page just loaded.
    if (!view.hasAttribute('tabindex')) {
      view.setAttribute('tabindex', '-1');
      view.addEventListener('blur', function given() {
        view.removeEventListener('blur', given);
        view.removeAttribute('tabindex');
      });
    }
    view.focus({ preventScroll: true });
    mark();
    return true;
  }

  strip.addEventListener('jump', (event) => jump(event.detail.key));
  addEventListener('scroll', () => { if (travelling) travel(); mark(); }, { passive: true });
  // The slide a press starts ends where it is once the focus leaves the card on the way, by a Shift+Tab back up the
  // page for one. The browser brings the control that takes the focus into view, or finds it in view already, and the
  // slide would carry it on, up behind the strip or out of the window. Any scroll the page asks for ends a slide, a
  // scroll of nothing too. A control in a card's own shadow root reaches the window as the card, or as an element in it.
  addEventListener('focusin', (event) => {
    if (!sliding) return;
    if (sliding.contains(event.target)) { goOn(sliding, event.composedPath?.()[0] ?? event.target); return; }
    sliding = null;
    scrollBy(0, 0);
    if (!strip.contains(event.target)) keepInSight(event.composedPath?.()[0] ?? event.target);
  });
  // Chrome can have the page further along than it tells the script: the slide ends where the page is, 63 and 187
  // pixels on in two that were measured, and the control's top can be behind the strip there, or the whole of it behind
  // what the page keeps over the strip. In a short window, a phone on its side, a slide can stop with the control under
  // the window's foot. Two frames on, once the page has stopped, such a control is brought into sight with its ring,
  // unless the focus has moved on. A new press moves it. Only for the keyboard's focus: a control that a pointer has
  // pressed is where the reader saw it, and a page that moved before the release would take the press away from it.
  function keepInSight(control) {
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (!control.matches(':focus-visible')) return;
      const { top, bottom } = control.getBoundingClientRect(), under = strip.getBoundingClientRect();
      const behindStrip = top - RING < under.bottom && bottom > under.top;
      const unseen = top < place() && !onTop(control); // behind the page's own bar, or out of the window above
      if (behindStrip || unseen || bottom > innerHeight) control.scrollIntoView({ behavior: 'auto', block: 'nearest' });
    }));
  }
  // Whether the middle of a control is there to be seen: a control in the page's own bar is, and one behind the bar is not.
  function onTop(control) {
    const { left, top, width, height } = control.getBoundingClientRect();
    return control.contains(control.getRootNode().elementFromPoint?.(left + width / 2, top + height / 2) ?? null);
  }
  // A plain Tab on into the card's own controls while the page slides. The browser brings the control into view as the
  // focus moves, and that scroll of its own can end the slide where it is, short of the card. If the page has stopped
  // two frames on, the slide is asked for again from there, so the card arrives, but only when the control will
  // still be in sight once it has.
  function goOn(view, control) {
    // The card's own focus, as a press gives it, scrolls nothing: the page is still on its way two frames on.
    requestAnimationFrame(() => {
      const y = scrollY;
      requestAnimationFrame(() => {
        if (sliding !== view || scrollY !== y) return;
        const to = place() + Math.ceil(strip.getBoundingClientRect().height) + UNDER;
        const card = view.getBoundingClientRect(), { bottom } = control.getBoundingClientRect();
        if (Math.abs(card.top - to) <= 1) return; // arrived
        if (to + (bottom - card.top) > innerHeight) return; // the control would leave the window
        view.scrollIntoView({ behavior: calm() ? 'auto' : 'smooth', block: 'start' });
      });
    });
  }
  // A finger is wide, so a browser gives a tap that lands on nothing to press to the nearest link or button within the
  // finger's reach. For a tap in the strip's own space that can be a link of the card behind it, or just under it. So
  // where a finger comes down on the strip, a press that the browser then gives to something else is stopped. Chrome names
  // that link as what is touched too, so the page is asked what is at the finger's own point. A mouse, a key and a
  // script press what they press.
  let fingerOnStrip = false;
  addEventListener('pointerdown', () => { fingerOnStrip = false; }, { capture: true, passive: true });
  addEventListener('touchstart', (event) => {
    const finger = event.changedTouches?.[0];
    fingerOnStrip = Boolean(finger) && strip.contains(strip.getRootNode().elementFromPoint?.(finger.clientX, finger.clientY) ?? null);
  }, { capture: true, passive: true });
  // The browser gives the control focus on mousedown. By the click the page may already have moved to show it.
  // Stop both parts of the same press, keeping the finger's place until the click.
  function guardTap(event) {
    if (!fingerOnStrip || !event.detail) return;
    if (event.type === 'click') fingerOnStrip = false;
    if (strip.contains(event.target)) return;
    event.preventDefault();
    event.stopPropagation();
  }
  addEventListener('mousedown', guardTap, { capture: true });
  addEventListener('click', guardTap, { capture: true });
  addEventListener('resize', mark);
  // The strip's size changes as its tiles do, as it goes and comes, and as it turns from pictures to icons.
  if (typeof ResizeObserver === 'function') new ResizeObserver(() => mark()).observe(strip);
  return { draw, mark, jump };
}
