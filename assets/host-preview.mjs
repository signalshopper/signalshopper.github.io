// The page for providers, its sample cards: where the Ranked list card goes and which side it shows.
// No page is in this file, so a test can run it.

/** The width from which the sample cards stand two to a row (assets/publisher.css turns to one column at 860 and under). */
export const TWO_TO_A_ROW = '(min-width: 861px)';

/**
 * A sample with a heat map has the list beside it, one side at a time with the view's own switch.
 * A sample with no heat map leaves the list alone in its row. Where two cards fit side by side, the list then
 * goes across the row and shows both sides next to each other, so half a row is not left empty.
 * On a narrow screen the cards are one to a row already, and two lists would only make the card twice as long.
 *
 *   alone   no heat map card is beside the list
 *   roomy   the screen is wide enough for two cards to a row
 *   side    the side the reader last chose with the list's own switch: "buy" or "sell"
 *
 * Returns { across, side }: whether the card spans the row, and the side to show. A reader's own choice of
 * "sell" comes back when the list is one list again. Anything else is read as "buy".
 */
export function listPlace({ alone, roomy, side }) {
  const across = Boolean(alone && roomy);
  if (across) return { across, side: 'both' };
  return { across, side: side === 'sell' ? 'sell' : 'buy' };
}
