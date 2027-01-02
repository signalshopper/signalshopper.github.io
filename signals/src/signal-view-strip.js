// <signal-view-strip></signal-view-strip>
// The view strip of the Providers page and of the Symbols page: one tile for each card the page shows, side by
// side in the page's order.
// A press on a tile jumps to that card. It stays at the top of the window while the page scrolls under it, and
// marks the tile of the card in view. More tiles than fit slide sideways.
//
//   strip.tiles = [{ key, name }, ...]          what it lists (stripTiles, src/view-strip.js). A tile may also say
//                                               `icon`, which drawing it has where its key is not a kind of view,
//                                               and `by`, whose card it is, where two tiles have one name
//   strip.current = 'zones';                    the key of the card in view: its tile is marked
//   strip.addEventListener('jump', ...)         the reader pressed a tile: event.detail.key says which
//
// A tile is a preview of its card over the card's name: a small picture of the card in the card's own colours,
// its main line white on a dark page and near-black on a light one. Where there is little room, on a phone or in
// a short window, it is the small icon of the same drawing, in one colour, beside the name (src/icons.js),
// and whose card it is stands under the name. The page does the jumping: the strip only asks.
//
// For a keyboard each tile is a button, in the page's order. For a screen reader the strip is a landmark, "On
// this page", and the tile of the card in view is the current one (aria-current). The arrows at its ends are for
// a pointer alone: they slide the tiles and are hidden from a screen reader, who goes through the tiles themselves.
//
// It takes the page's own colours where the page has them (--bg, --card, --text, --muted, --line, --soft, --focus
// and --blue), so it needs no line in the page's style sheet. A page can set the --ss-* variables over them.
// The Heat map's preview alone has the map's own two colours. A page with one fixed look gives the strip the
// attribute it gives its Heat map, theme="light" or theme="dark", and the preview takes that look's pair.
// It is the pages' own and is not in embed.js.

import { el } from './styles.js';
import { drawing, drawingCss, iconNode, previewNode } from './icons.js';

const CSS = `
:host {
  --_page: var(--ss-page, var(--bg, Canvas));
  --_bg: var(--ss-bg, var(--card, Canvas));
  --_text: var(--ss-text, var(--text, CanvasText));
  --_muted: var(--ss-muted, var(--muted, GrayText));
  --_line: var(--ss-line, var(--line, rgba(128, 128, 128, 0.4)));
  --_soft: var(--ss-soft, var(--soft, rgba(128, 128, 128, 0.14)));
  --_focus: var(--ss-focus, var(--focus, Highlight));
  --_accent: var(--ss-accent, var(--blue, var(--_focus)));
  --_ink: var(--_text); --_mut: var(--_muted);
  --_up: var(--ss-buy, var(--green, #2f7d1c)); --_down: var(--ss-sell, var(--red, #b8322f));
  display: block; box-sizing: border-box; flex: none; min-width: 0; position: sticky; top: 0; z-index: 20; font: inherit;
}
/* A preview's green and red are the cards' own where the page names them. Where it names none, the cards' own
   two for a dark screen. */
@media (prefers-color-scheme: dark) {
  :host { --_up: var(--ss-buy, var(--green, #8fd070)); --_down: var(--ss-sell, var(--red, #f08a86)); }
}
/* The Heat map's preview is drawn in the map's own pair, blue above zero and orange below: the cards' green and
   red do not reach it. It is the pair of the map's light look, or of its dark look on a dark screen or where the page
   says theme="dark", as the map itself chooses. A host page sets the pair with --ss-heat-up and --ss-heat-down, as it
   does for the map. */
:host { --_above: var(--ss-heat-up, #17518f); --_below: var(--ss-heat-down, #c2410c); }
@media (prefers-color-scheme: dark) {
  :host(:not([theme="light"])) { --_above: var(--ss-heat-up, #3fa0e0); --_below: var(--ss-heat-down, #ffab80); }
}
:host([theme="dark"]) { --_above: var(--ss-heat-up, #3fa0e0); --_below: var(--ss-heat-down, #ffab80); }
:host([hidden]) { display: none; }
*, *::before, *::after { box-sizing: border-box; }
[hidden] { display: none !important; }
nav { position: relative; padding: 6px 0; }
/* Once the page has scrolled under it, it stands on the page's own colour with a line beneath. */
:host([stuck]) nav { background: var(--_page); box-shadow: 0 1px 0 var(--_line), 0 12px 18px -14px rgba(0, 0, 0, 0.5); }
.rail { display: flex; gap: 8px; overflow-x: auto; overscroll-behavior-x: contain; scrollbar-width: none; scroll-padding-inline: 44px; padding: 2px; }
.rail::-webkit-scrollbar { display: none; }
.tile {
  flex: none; width: 128px; margin: 0; padding: 7px 7px 6px; font: inherit; color: var(--_text); background: var(--_bg);
  border: 1px solid var(--_line); border-radius: 10px; cursor: pointer; text-align: left;
  display: flex; flex-direction: column; gap: 6px;
}
.tile:hover { border-color: var(--_accent); }
.tile:focus-visible { outline: 2px solid var(--_focus); outline-offset: 1px; }
.tile[aria-current="true"] { border-color: var(--_accent); box-shadow: inset 0 0 0 1px var(--_accent); }
/* The small icon sits on a tint of the accent. The preview is a picture with colours of its own, on a quiet well. */
.ico { color: var(--_accent); background: var(--_soft); }
.pre { color: var(--_accent); background: var(--_page); }
@supports (background: color-mix(in srgb, red 10%, transparent)) {
  .ico { background: color-mix(in srgb, var(--_accent) 16%, transparent); }
  .pre { background: color-mix(in srgb, var(--_page) 62%, var(--_bg)); }
}
.pre { display: block; border-radius: 6px; }
.pre svg { display: block; width: 100%; height: auto; aspect-ratio: 2 / 1; }
.ico { display: none; flex: none; width: 26px; height: 26px; border-radius: 7px; place-items: center; }
.ico svg { width: 18px; height: 18px; }
${drawingCss('.pre svg, .ico svg')}
/* A name of two lines at most, and every tile as tall as one with two. */
.name {
  font-size: 12px; font-weight: 600; line-height: 1.3; min-height: 2.6em; overflow: hidden;
  display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; line-clamp: 2;
}
/* Whose card it is, where two tiles have one name: a quiet second line, in the room of the name's own second. */
.by { display: block; margin-top: -5px; font-size: 11px; line-height: 1.3; color: var(--_muted); overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.tile.told .name { min-height: 0; -webkit-line-clamp: 1; line-clamp: 1; }
/* The arrows: a pointer's way along the tiles. Each fades the tiles under it into the page. */
.go {
  position: absolute; top: 0; bottom: 0; width: 40px; margin: 0; padding: 0; border: 0; cursor: pointer;
  color: var(--_text); display: grid; place-items: center;
}
.go.back { left: 0; background: linear-gradient(to right, var(--_page) 35%, transparent); }
.go.on { right: 0; background: linear-gradient(to left, var(--_page) 35%, transparent); }
.go svg { width: 22px; height: 22px; padding: 5px; border-radius: 50%; background: var(--_bg); border: 1px solid var(--_line); fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
.go:hover svg { border-color: var(--_accent); }
/* A finger has no arrows: it slides the tiles. Where more of them follow, the tiles themselves fade out at that end, so
   that two that happen to fill the strip do not look like all there are. The fade is of the tiles and not a colour over
   them, since the page behind the strip is not one colour. It ends 24px in, and is weak where a name can stand: a
   tile's own edge is 12px wide. */
@media (pointer: coarse) {
  .go { display: none; }
  .rail { --_fade: transparent, rgba(0, 0, 0, 0.8) 12px, #000 24px; }
  .rail.on { -webkit-mask-image: linear-gradient(to left, var(--_fade)); mask-image: linear-gradient(to left, var(--_fade)); }
  .rail.back { -webkit-mask-image: linear-gradient(to right, var(--_fade)); mask-image: linear-gradient(to right, var(--_fade)); }
  .rail.back.on {
    -webkit-mask-image: linear-gradient(to left, var(--_fade)), linear-gradient(to right, var(--_fade)); -webkit-mask-composite: source-in;
    mask-image: linear-gradient(to left, var(--_fade)), linear-gradient(to right, var(--_fade)); mask-composite: intersect;
  }
}
/* Little room, on a phone or in a short window: a tile is its small icon beside its name, on one line. */
@media (max-width: 640px), (max-height: 620px) {
  /* A tile is drawn 38px high and answers a tap on 46: the room round it answers too. That room was the strip's own,
     over and under the rail, which cuts off what stands out of it. Inside the rail it makes the strip no taller. */
  nav { padding: 0; }
  .rail { padding-block: 8px; }
  .tile::after { content: ""; position: absolute; inset: -5px; }
  .tile:last-child::after { right: -3px; } /* no further than the rail's end, or the tiles would slide by it */
  .tile { position: relative; width: auto; flex-direction: row; align-items: center; gap: 7px; padding: 5px 11px 5px 5px; border-radius: 10px; }
  .pre { display: none; }
  .ico { display: grid; }
  .name { min-height: 0; max-width: 16em; white-space: nowrap; text-overflow: ellipsis; display: block; }
  /* Whose card it is goes under the name, not beside it, to keep the tile narrow. The two lines and the space
     round them come to the height of a tile with a name alone: the strip stays at the top of the window, and is no
     taller for them. A provider's name stands whole there, up to 16em: one that ends in dots may not tell two
     providers apart. The two sample pricing labels fit between the arrows even on a phone 320px wide. */
  .tile.told { display: grid; grid-template-columns: auto auto; column-gap: 7px; row-gap: 0; padding-block: 4px; }
  .told .ico { grid-row: 1 / 3; }
  .told .name { line-height: 15px; }
  .told .by { margin-top: 0; max-width: 16em; line-height: 13px; }
}
/* Two long provider names can end exactly at the edge, hiding the next tile.
   Save space around their icons, keeping the label width and tap areas intact. */
@media (pointer: coarse) and (max-width: 640px) {
  .rail { --_fade: transparent, rgba(0, 0, 0, 0.85) 5px, #000 16px; }
  .tile.told { column-gap: 3px; padding-inline: 2px 4px; }
  /* At either end the rail has just 2px for the focus ring. */
  .tile:focus-visible { outline-offset: 0; }
  .told .ico { width: 20px; height: 20px; border-radius: 6px; }
  .told .ico svg { width: 16px; height: 16px; }
}
@media (prefers-reduced-motion: reduce) { .rail { scroll-behavior: auto; } }
`;

export class SignalViewStrip extends HTMLElement {
  #root = this.attachShadow({ mode: 'open' });
  #rail = el('div', { class: 'rail' });
  #back = el('button', { type: 'button', class: 'go back', tabindex: '-1', 'aria-hidden': 'true', hidden: '' }, drawing('0 0 10 10', [{ d: 'M6.5 1.5 3 5l3.5 3.5' }]));
  #on = el('button', { type: 'button', class: 'go on', tabindex: '-1', 'aria-hidden': 'true', hidden: '' }, drawing('0 0 10 10', [{ d: 'M3.5 1.5 7 5 3.5 8.5' }]));
  #tiles = []; // the tiles on show, in order: { key, icon, node, name, by }
  #current = '';
  #sized = null;
  #seen = null;

  constructor() {
    super();
    this.#root.append(el('style', { text: CSS }), el('nav', { 'aria-label': 'On this page' }, this.#rail, this.#back, this.#on));
    this.#rail.addEventListener('scroll', () => this.#ends());
    // A tile the keyboard comes to stands whole. A browser can leave the tiles where they are once a part of it shows.
    // At once, and also where it stands already: that ends a slide under way, which would carry it off. A pointer's press
    // moves nothing, since the tile would go from under it.
    this.#rail.addEventListener('focusin', (event) => {
      const tile = this.#tiles.find((one) => one.node === event.target);
      if (tile?.node.matches(':focus-visible')) this.#rail.scrollTo({ left: this.#clear(tile.node) ?? this.#rail.scrollLeft, behavior: 'instant' });
    });
    this.#back.addEventListener('click', () => this.#slide(-1));
    this.#on.addEventListener('click', () => this.#slide(1));
  }

  connectedCallback() {
    // With no tiles yet it takes no room. That is said here and not as it is made: a browser refuses an element
    // whose making gives it an attribute.
    if (!this.#tiles.length) this.hidden = true;
    // The arrows follow the room there is, and the strip knows when the page has scrolled under it.
    if (!this.#sized) {
      this.#sized = new ResizeObserver(() => this.#ends());
      this.#sized.observe(this.#rail);
    }
    if (!this.#seen && globalThis.IntersectionObserver) {
      // At the top of the window its first line is over the edge by the margin below. Lower down, all of it is in.
      this.#seen = new IntersectionObserver(([entry]) => {
        this.toggleAttribute('stuck', entry.intersectionRatio < 1 && entry.boundingClientRect.top < 1);
      }, { rootMargin: '-1px 0px 0px 0px', threshold: 1 });
      this.#seen.observe(this);
    }
  }

  disconnectedCallback() {
    this.#sized?.disconnect();
    this.#seen?.disconnect();
    this.#sized = this.#seen = null;
  }

  /** The tiles listed, in the page's order: { key, name }. With none, the strip takes no room. */
  get tiles() {
    return this.#tiles.map(({ key, icon, name, by }) => ({ key, name: name.textContent, ...(icon !== key ? { icon } : {}), ...(by.textContent ? { by: by.textContent } : {}) }));
  }
  set tiles(list) {
    const tiles = (Array.isArray(list) ? list : [])
      .filter((tile) => tile && typeof tile.key === 'string' && tile.key && typeof tile.name === 'string' && tile.name)
      .map(({ key, name, icon, by }) => ({ key, name, icon: typeof icon === 'string' && icon ? icon : key, by: typeof by === 'string' ? by : '' }));
    this.hidden = !tiles.length;
    // The same cards with another heading: the words change and the tiles stay, so a focus on one is not lost.
    if (tiles.length === this.#tiles.length && tiles.every((tile, at) => tile.key === this.#tiles[at].key && tile.icon === this.#tiles[at].icon)) {
      tiles.forEach((tile, at) => this.#say(this.#tiles[at], tile));
      this.#ends(); // another name can be wider, and the strip's own size does not tell of it
      return;
    }
    this.#tiles = tiles.map((tile) => {
      const { key, icon } = tile;
      const name = el('span', { class: 'name' });
      const by = el('span', { class: 'by', hidden: '' });
      const node = el('button', { type: 'button', class: 'tile' }, el('span', { class: 'pre' }, previewNode(icon)), el('span', { class: 'ico' }, iconNode(icon)), name, by);
      node.addEventListener('click', () => this.dispatchEvent(new CustomEvent('jump', { detail: { key }, bubbles: true, composed: true })));
      const made = { key, icon, node, name, by };
      this.#say(made, tile);
      return made;
    });
    this.#rail.replaceChildren(...this.#tiles.map((tile) => tile.node));
    this.#mark();
    this.#ends();
  }

  /** The key of the card in view. Its tile is marked, and brought into sight along the strip. */
  get current() { return this.#tiles.some((tile) => tile.key === this.#current) ? this.#current : ''; }
  set current(key) {
    const next = typeof key === 'string' ? key : '';
    if (next === this.#current) return;
    this.#current = next;
    this.#mark();
    const tile = this.#tiles.find((one) => one.key === next);
    if (!tile) return;
    // Along the strip only: the page itself is not moved.
    const to = this.#clear(tile.node);
    if (to !== null) this.#rail.scrollTo({ left: to, behavior: 'smooth' });
  }

  // Where the tiles are slid to for one of them to stand whole, clear of the arrows. Nothing where it does already.
  #clear({ offsetLeft: left, offsetWidth: wide }) {
    const { scrollLeft: from, clientWidth: room } = this.#rail;
    if (left < from + 44) return left - 44;
    return left + wide > from + room - 44 ? left + wide - room + 44 : null;
  }

  // A tile's words: its card's name and, where two tiles have one name, whose card it is. A screen reader hears
  // the two apart, as it hears them of the card itself.
  #say(made, { name, by }) {
    if (made.name.textContent !== name) made.name.textContent = name;
    if (made.by.textContent !== by) made.by.textContent = by;
    made.by.hidden = !by;
    made.node.classList.toggle('told', Boolean(by));
    if (by) made.node.setAttribute('aria-label', `${name}, ${by}`);
    else made.node.removeAttribute('aria-label');
  }

  #mark() {
    for (const tile of this.#tiles) {
      if (tile.key === this.#current) tile.node.setAttribute('aria-current', 'true');
      else tile.node.removeAttribute('aria-current');
    }
  }

  // An arrow shows only where there are tiles out of sight on its side. So does the fade a finger has in its place.
  #ends() {
    const { scrollLeft: from, clientWidth: room, scrollWidth: all } = this.#rail;
    this.#back.hidden = !(from > 2);
    this.#on.hidden = !(from + room < all - 2);
    this.#rail.classList.toggle('back', !this.#back.hidden);
    this.#rail.classList.toggle('on', !this.#on.hidden);
  }

  #slide(way) {
    this.#rail.scrollBy({ left: way * Math.max(140, this.#rail.clientWidth * 0.7), behavior: 'smooth' });
  }
}

if (!customElements.get('signal-view-strip')) customElements.define('signal-view-strip', SignalViewStrip);
