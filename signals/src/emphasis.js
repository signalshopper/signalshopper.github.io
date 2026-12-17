// The subject and the action of a sentence, marked so a card can underline them.
//
// A sentence that says something happened names who or what did it and what it did. The pages underline
// those two, so a reader's eye lands on them first: "__Dealers__ long gamma: their __hedging may slow moves__".
// The mark is two underscores each side of the words. It is the only mark there is: nothing else in the text
// is read as anything but text, and no HTML is ever parsed.
//
// The pages' own sentences are written with the marks (src/readings.js). Text from a feed is shown as its
// provider wrote it. It is underlined only where the provider put the marks in, and only in the fields the
// format says take them (docs/feed-format.md, "Emphasis"). Runs in the browser and in Node.

// A mark opens at the start of the text or after a space or an opening bracket or quote, and is followed by a
// word. It closes after a word, and before the end, a space or punctuation. So "a__b", "__ __" and a lone "__"
// are text, as are the underscores inside a name such as "snake__case".
const MARK = /(^|[\s(\[“"'‘])__(?=\S)([^_\n]|_(?!_))+?__(?=$|[\s.,;:!?)\]”"'’·])/g;

/**
 * A sentence as the pieces a page draws: `[{ text, strong }]`, in order, where `strong` pieces are the ones
 * to underline. Text with no mark is one piece. Text that is not a string is no pieces.
 */
export function emphasisParts(text) {
  if (typeof text !== 'string' || !text) return [];
  const parts = [];
  const push = (piece, strong) => {
    if (!piece) return;
    const last = parts[parts.length - 1];
    if (last && last.strong === strong) last.text += piece;
    else parts.push({ text: piece, strong });
  };
  let at = 0;
  for (const match of text.matchAll(MARK)) {
    const lead = match[1];
    const words = match[0].slice(lead.length + 2, -2);
    if (/\s$/.test(words)) continue; // "__a __" closes after a space: it is text
    push(text.slice(at, match.index) + lead, false);
    push(words, true);
    at = match.index + match[0].length;
  }
  push(text.slice(at), false);
  return parts;
}

/** A sentence without its marks, for a place that takes text alone: a screen reader's label, a tooltip, a file. */
export const plainText = (text) => emphasisParts(text).map((part) => part.text).join('');

/** Words marked as a sentence's subject or action. Words that hold a mark of their own, or nothing, are left as they are. */
export const mark = (words) => {
  const text = String(words ?? '');
  return text.trim() && !text.includes('__') && !text.includes('\n') ? `__${text.trim()}__` : text;
};
