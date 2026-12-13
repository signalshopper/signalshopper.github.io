// The kinds of view, and the one name each has wherever a reader meets it.
//
// A kind is one feed of the format, by its key in a provider entry ("zones"), and the element that draws it.
// Its name is what the card is headed, what its chip and its panel on the symbol page are called, what the
// "Add your own feed" form and the Provider API page call it, and what a screen reader hears. Every place
// reads the name from here, so a thing has one name. Runs in the browser and in Node.
//
// The keys, the elements' tags, the feed format and the addresses are a contract with providers and with
// links people have saved. They are not names and do not change with them.

/**
 * Each kind of view: `tag` is the element that draws it and `name` the one name a reader sees, in sentence
 * case and clear on its own. There is no short form: a chip carries the whole name.
 */
export const KINDS = {
  ranked: { tag: 'signal-top10', name: 'Top 10' },
  grid: { tag: 'signal-heatmap', name: 'Heat map' },
  profile: { tag: 'signal-profile', name: 'Profile' },
  zones: { tag: 'signal-zones', name: 'Probability zones' },
  trades: { tag: 'signal-trades', name: 'Historical normalized profit' },
  health: { tag: 'signal-health', name: 'Symbol health' },
  moves: { tag: 'signal-moves', name: 'Expected move' },
  notes: { tag: 'signal-notes', name: 'Symbol notes' },
  contracts: { tag: 'signal-contracts', name: 'Contract history' },
};

/** A kind's name, as a reader sees it. Empty for a key that is not a kind. */
export const kindName = (key) => KINDS[key]?.name || '';

/** A kind's name inside a sentence: "probability zones". */
export const kindWords = (key) => kindName(key).toLowerCase();

/**
 * What a top 10 card is headed when it lists another number of entries: "Top 5". The name is "Top 10", and
 * the number follows the card's own limit.
 */
export const topName = (limit = 10) => kindName('ranked').replace('10', String(limit));

/**
 * What a profile card is headed. A profile feed names its own values ("dealer gamma"), so the card says which
 * profile it is: "Dealer gamma profile". The kind's name is still in it, whole, and a feed that names nothing
 * is headed "Profile". A value already called a profile ("volume profile") is not called one twice.
 */
export function profileName(valueName) {
  const own = typeof valueName === 'string' ? valueName.trim() : '';
  if (!own) return kindName('profile');
  const text = /\bprofile$/i.test(own) ? own : `${own} ${kindWords('profile')}`;
  return text.charAt(0).toUpperCase() + text.slice(1);
}
