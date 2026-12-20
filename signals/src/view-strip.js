// What the view strip of the Providers page and of the Symbols page lists, and which card is in view.
//
// The strip itself is an element (src/signal-view-strip.js). What it has to work out is here, as plain functions
// with no layout under them, so it can be tested without a browser. Runs in the browser and in Node. What a page
// does with its strip as it scrolls and on a press is in src/view-strip-wiring.js.

import { kindName } from './kinds.js';

// What a desk's own notes are headed (src/signal-desk-notes.js). It is no kind of feed, so it is not in kinds.js.
const DESK_NAME = 'Your desk’s notes';

/**
 * The strip's tiles, each `{ key, name }`: one for each card the page shows, in the order given, which is the
 * page's. `views` is `[key, element]` pairs: a kind's key (src/kinds.js), or "desk" for a desk's own notes, and
 * the card's element, or nothing where the host page left that card out. A hidden card has no tile.
 *
 * A tile is named as its card heads itself: the first heading the card wrote, so "Dealer gamma profile" and not
 * "Profile" once the feed is in. Until a card has written one, its kind's name. So the strip adds no word of its
 * own to the page. One card alone needs no way to jump to it: the strip then has no tiles.
 *
 * A page that heads its cards itself, and may show several of one kind, says so in a third place of the pair,
 * `{ name, icon, by }`. The Symbols page does: a card there is a provider's view of the symbol, so the page can
 * show two heat maps, and its key is then the card's own and not a kind's.
 *   name   the heading the page wrote over the card
 *   icon   which drawing the tile has (src/icons.js): the card's kind, where its key is not one
 *   by     whose card it is, as the card's own head says it. A tile says it only where another tile on show has
 *          the same name, so two heat maps are told apart and a card alone of its name stays as short as it was.
 */
export function stripTiles(views) {
  const tiles = [];
  for (const [key, view, said] of views || []) {
    if (!view || view.hidden) continue;
    const wrote = (typeof said?.name === 'string' && said.name.trim()) || view.shadowRoot?.querySelector('h2.title')?.textContent.trim();
    const tile = { key, name: wrote || (key === 'desk' ? DESK_NAME : kindName(key)) };
    if (said?.icon) tile.icon = said.icon;
    if (said?.by) tile.by = said.by;
    tiles.push(tile);
  }
  for (const tile of tiles) {
    if (tile.by && !tiles.some((other) => other !== tile && other.name === tile.name)) delete tile.by;
  }
  return tiles.length > 1 ? tiles : [];
}

/**
 * The key of the card in view: the first that is not wholly above `line`, the height just under the strip. With
 * every card above it, the last. `boxes` is each card's `{ key, top, bottom }` in the page's order, measured from
 * the top of the window, as `line` is. Empty where there are no cards.
 *
 * The last cards of a page can be too short to be brought up to the line. So at the end of the page (`atEnd`) the
 * card the reader asked for (`asked`) is the one in view, when it is under the line.
 *
 * Cards can sit side by side, as on the Symbols page on a wide screen: two of them are then at the line at once,
 * and the first is the left one. So the card the reader asked for is the one in view for as long as it is at the
 * line itself, whichever card is beside it.
 */
export function tileInView(boxes, line, { atEnd = false, asked = '' } = {}) {
  const cards = boxes || [];
  if (!cards.length) return '';
  const first = cards.findIndex((card) => card.bottom > line);
  if (first < 0) return cards[cards.length - 1].key;
  const wanted = asked ? cards.findIndex((card) => card.key === asked) : -1;
  if (wanted >= 0 && cards[wanted].top <= line && cards[wanted].bottom > line) return asked;
  if (atEnd && wanted > first) return asked;
  return cards[first].key;
}
