// What the provider picker lists, which icon each kind of signal has, and where a typed letter goes.
//
// The picker itself is an element (src/signal-provider-picker.js). Everything it has to work out is here, as plain
// functions with no page under them, so it can be tested without one. Runs in the browser and in Node.

// A provider says its kind in its own words ("Pricing engine", "Dealer gamma"). The icon goes by a word of it,
// so a kind written a little differently ("Options pricing") still has its icon. The first that fits is taken.
// The icons are the pages' one set (src/icons.js). A kind that is known by one view has that view's icon: a
// pricing engine the heat map's, dealer gamma the profile's. Two kinds have no view of their own, and an icon each.
const BY_WORD = [
  [/pric/, 'grid'],
  [/gamma/, 'profile'],
  [/zone|probabilit/, 'zones'],
  [/trade|performance|back-?test/, 'trades'],
  [/health/, 'health'],
  [/\bmoves?\b/, 'moves'],
  [/\bnotes?\b/, 'notes'],
  [/volatil|\bvol\b/, 'spread'],
  [/\bflow\b/, 'flow'],
];

/** The icon a provider has in the picker: a key of ICONS (src/icons.js). A feed the reader added has the plug. */
export function providerIcon(provider) {
  if (provider?.custom) return 'feed';
  const kind = typeof provider?.kind === 'string' ? provider.kind.toLowerCase() : '';
  return BY_WORD.find(([word]) => word.test(kind))?.[1] ?? 'other';
}

/**
 * The picker's rows, each `{ id, name, kind, icon }`: the providers, those of one kind together, the kinds in the
 * order they first come in the list. `kind` is the kind of signal as the provider says it, "Your feeds" for a
 * feed the reader added, and "Other signals" for a provider that says none. `label` gives a provider's name as
 * the page writes it (providerLabel, src/page-states.js); without it each has its own name.
 */
export function providerRows(providers, label = (provider) => provider.name) {
  const kinds = new Map();
  for (const provider of providers || []) {
    const kind = provider.custom ? 'Your feeds' : provider.kind || 'Other signals';
    if (!kinds.has(kind)) kinds.set(kind, []);
    kinds.get(kind).push({ id: provider.id, name: label(provider), kind, icon: providerIcon(provider) });
  }
  return [...kinds.values()].flat();
}

/**
 * Where typed letters take the marked row: the number of the next row after `from` whose name starts with them,
 * round to the first again, or, when no name starts with them, whose name has a word that does. While the row
 * marked still fits more than one letter it stays. Returns `from` when nothing fits. Capitals do not matter.
 */
export function typedRow(rows, typed, from = -1) {
  const letters = String(typed ?? '').toLowerCase();
  const names = (rows || []).map((row) => String(row?.name ?? '').toLowerCase());
  if (!letters || !names.length) return from;
  const starts = (name) => name.startsWith(letters);
  const holds = (name) => name.split(/\s+/).some((word) => word.startsWith(letters));
  const fits = names.some(starts) ? starts : holds;
  if (letters.length > 1 && from >= 0 && fits(names[from] ?? '')) return from;
  for (let step = 1; step <= names.length; step += 1) {
    const at = (Math.max(from, -1) + step) % names.length;
    if (fits(names[at])) return at;
  }
  return from;
}
