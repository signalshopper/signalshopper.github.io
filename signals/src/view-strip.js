// What the view strip of the Providers page lists, and which card is in view.
//
// The strip itself is an element (src/signal-view-strip.js). What it has to work out is here, as plain functions
// with no layout under them, so it can be tested without a browser. Runs in the browser and in Node.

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
 */
export function stripTiles(views) {
  const tiles = [];
  for (const [key, view] of views || []) {
    if (!view || view.hidden) continue;
    const said = view.shadowRoot?.querySelector('h2.title')?.textContent.trim();
    tiles.push({ key, name: said || (key === 'desk' ? DESK_NAME : kindName(key)) });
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
 */
export function tileInView(boxes, line, { atEnd = false, asked = '' } = {}) {
  const cards = boxes || [];
  if (!cards.length) return '';
  const first = cards.findIndex((card) => card.bottom > line);
  if (first < 0) return cards[cards.length - 1].key;
  if (atEnd && asked && cards.findIndex((card) => card.key === asked) > first) return asked;
  return cards[first].key;
}
