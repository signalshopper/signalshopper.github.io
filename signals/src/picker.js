// What the symbol picker lists, what a typed filter leaves of it, and where an arrow key goes.
//
// The picker itself is an element (src/signal-picker.js). Everything it has to work out is here, as plain
// functions with no page under them, so it can be tested without one. Runs in the browser and in Node.

/**
 * Whether a name on a symbol list is a group and not one ticker. A ticker is written in capitals, with digits
 * and marks at most ("SPY", "BRK.B", "ES=F", "^VIX"). A name with a small letter in it ("Megacaps", "Sectors")
 * is a heat map whose rows are names: several tickers under one heading. The list itself does not say which
 * is which, so the way it is written is all there is to go by.
 */
export const isGroup = (symbol) => /\p{Ll}/u.test(String(symbol));

/**
 * The picker's list in the parts it is shown in, each `{ key, label, symbols }`, empty parts left out:
 *   watched   the symbols on the reader's watch list, in the order they were starred
 *   symbols   the other single tickers, in the list's order
 *   groups    the other groups, in the list's order
 * A symbol is in one part only, so a watched one is not listed a second time further down.
 */
export function pickerSections(symbols, watched = []) {
  const listed = [...new Set((symbols || []).filter((symbol) => typeof symbol === 'string' && symbol))];
  const starred = (watched || []).filter((symbol) => listed.includes(symbol));
  const rest = listed.filter((symbol) => !starred.includes(symbol));
  return [
    { key: 'watched', label: 'Watching', symbols: [...new Set(starred)] },
    { key: 'symbols', label: 'Symbols', symbols: rest.filter((symbol) => !isGroup(symbol)) },
    { key: 'groups', label: 'Groups', symbols: rest.filter(isGroup) },
  ].filter((section) => section.symbols.length);
}

/**
 * The symbols a typed filter leaves, best first: the one typed exactly, then those that start with it, then
 * those that hold it anywhere. Capitals do not matter and spaces round the text are dropped. Nothing typed
 * leaves the list as it is.
 */
export function filterSymbols(symbols, query) {
  const typed = String(query ?? '').trim().toLowerCase();
  if (!typed) return [...symbols];
  const rank = (symbol) => {
    const name = symbol.toLowerCase();
    return name === typed ? 0 : name.startsWith(typed) ? 1 : name.includes(typed) ? 2 : 3;
  };
  return symbols
    .map((symbol, order) => ({ symbol, order, rank: rank(symbol) }))
    .filter((one) => one.rank < 3)
    .sort((a, b) => a.rank - b.rank || a.order - b.order)
    .map((one) => one.symbol);
}

/**
 * Where an arrow key takes the marked option. The options are numbered from 0 through the parts in order.
 * Each part is laid out as its own grid: `parts` gives, for each, how many options it has and how many sit
 * in a row (`[{ count, columns }]`). Returns the new number, or the old one where there is nowhere to go.
 *   ArrowRight, ArrowLeft   the next and the one before, through the parts, stopping at the ends
 *   ArrowDown, ArrowUp      the option under or over it, into the next part's first row or the last row of
 *                           the one before, keeping to the same column where that row is long enough
 *   Home, End               the first and the last of all
 * With nothing marked (-1), a key that moves forward marks the first option and one that moves back the last.
 */
export function pickerMove(parts, index, key) {
  const grids = (parts || []).filter((part) => part.count > 0).map((part) => ({ count: part.count, columns: Math.max(1, Math.floor(part.columns) || 1) }));
  const total = grids.reduce((sum, grid) => sum + grid.count, 0);
  if (!total) return -1;
  const forward = ['ArrowRight', 'ArrowDown', 'Home'].includes(key);
  const back = ['ArrowLeft', 'ArrowUp', 'End'].includes(key);
  if (!forward && !back) return index;
  if (key === 'Home') return 0;
  if (key === 'End') return total - 1;
  if (!(index >= 0 && index < total)) return forward ? 0 : total - 1;
  if (key === 'ArrowRight') return Math.min(total - 1, index + 1);
  if (key === 'ArrowLeft') return Math.max(0, index - 1);

  // Which part the marked option is in, and where in it.
  let part = 0;
  let start = 0;
  while (index >= start + grids[part].count) {
    start += grids[part].count;
    part += 1;
  }
  const { count, columns } = grids[part];
  const at = index - start;
  const column = at % columns;
  if (key === 'ArrowDown') {
    if (at + columns < count) return index + columns;
    // A last row shorter than the one over it: its last option is the nearest one down.
    if (Math.floor(at / columns) < Math.floor((count - 1) / columns)) return start + count - 1;
    const next = grids[part + 1];
    return next ? start + count + Math.min(column, next.columns - 1, next.count - 1) : index;
  }
  if (at - columns >= 0) return index - columns;
  const before = grids[part - 1];
  if (!before) return index;
  const lastRow = Math.floor((before.count - 1) / before.columns) * before.columns;
  return start - before.count + Math.min(lastRow + Math.min(column, before.columns - 1), before.count - 1);
}

/** What the picker tells a screen reader after a filter: "6 symbols", "1 symbol", or that nothing matches. */
export function pickerCount(count, query = '') {
  if (count) return `${count} symbol${count === 1 ? '' : 's'}`;
  const typed = String(query).trim();
  return typed ? `No symbol matches “${typed}”.` : 'No symbols to choose from.';
}
