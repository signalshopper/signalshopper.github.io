// The My Signals page (/quantitative-signals/index.html): which view each card draws, and for whom.
//
// The page has eight cards. Five show one symbol and follow the page's one picker. Three are ranked
// lists that cover every symbol. What a card is pointed at depends on who is looking:
//
//   signed in    SignalShopper's own provider, whose feeds are held in the database for signed-in people.
//                The symbols on offer are those of the run it shows (the provider list as
//                signals/src/source.js hands it on).
//   signed out   a sample provider, with invented numbers, and the card says "Sample data". Nothing is
//                pointed at SignalShopper's own provider, so nothing is asked of the database.
//
// The deciding is here, as plain functions with no page and no network, so it runs in Node as well
// (tests/my-signals.test.mjs). assets/my-signals-page.js draws what plan() gives and decides nothing.
// This file imports nothing.

/** SignalShopper's own provider, by its id in signals/providers.json. */
export const HOUSE = 'signalshopper';

/**
 * The eight cards, in the page's order. `id` is the card's data-card in the page.
 *   kind       the feed's key in a provider entry
 *   tag        the element that draws it
 *   bySymbol   the card shows one symbol and follows the picker
 *   middle     a view taller than its card is cut around its middle, where the last price is
 *   attrs      what the view is told beside its provider and symbol
 *   sample     the sample provider a signed-out visitor is shown
 */
export const CARDS = [
  { id: 'dealer-gamma', kind: 'profile', tag: 'signal-profile', bySymbol: true, sample: 'demo-dealer-gamma' },
  { id: 'probability-zones', kind: 'zones', tag: 'signal-zones', bySymbol: true, sample: 'demo-probability-zones' },
  { id: 'normalized-profit', kind: 'trades', tag: 'signal-trades', bySymbol: true, sample: 'demo-normalized-profit' },
  { id: 'symbol-health', kind: 'health', tag: 'signal-health', bySymbol: true, sample: 'demo-symbol-health' },
  { id: 'heatmap', kind: 'grid', tag: 'signal-heatmap', bySymbol: true, middle: true, sample: 'demo-made-up' },
  { id: 'top-10', kind: 'ranked', tag: 'signal-top10', attrs: { side: 'buy' }, sample: 'demo-made-up' },
  { id: 'five-buys', kind: 'ranked', tag: 'signal-top10', attrs: { side: 'buy', limit: '5', fixed: '' }, sample: 'demo-made-up' },
  { id: 'five-sells', kind: 'ranked', tag: 'signal-top10', attrs: { side: 'sell', limit: '5', fixed: '' }, sample: 'demo-made-up' },
];

/** The words of a view, for a card's note: "heat map". */
const KIND_WORDS = { profile: 'profile', zones: 'probability zones', trades: 'historical trade performance', health: 'model health', grid: 'heat map', ranked: 'ranked list' };

const symbolsOf = (provider) => (Array.isArray(provider?.symbols) ? provider.symbols.filter((symbol) => typeof symbol === 'string' && symbol) : []);

// A card's link to the Providers page, which shows everything its provider publishes.
function providersLink(provider, symbol) {
  const query = `provider=${encodeURIComponent(provider)}`;
  return `live.html?${query}${symbol ? `&symbol=${encodeURIComponent(symbol)}` : ''}`;
}

/**
 * What the page shows: { mode, signIn, house, runLine, symbols, symbol, missed, cards }.
 *   providers   the provider list, as listedProviders (signals/src/source.js) gives it
 *   locked      whether SignalShopper's own provider is locked to the one looking: it is for signed-in
 *               people and nobody is signed in (lockedOut, signals/src/source.js)
 *   asked       the symbol the address named
 *   watched     the reader's watch list. Its first symbol on offer is shown when the address names none
 *
 *   mode      'real' when the cards show SignalShopper's own provider, 'sample' when they show samples
 *   signIn    whether the page says to sign in: the real signals are there, and locked to this visitor
 *   house     SignalShopper's own entry in the list, or null when the list has none
 *   runLine   the provider whose run the page's line reads. Empty when no line is drawn and nothing is read
 *   symbols   what the picker offers
 *   symbol    the symbol on show
 *   missed    the symbol the address named, when it is not on offer
 *   cards     for each of CARDS: { ...card, provider, symbol, isSample, href, note }. `provider` is empty for
 *             a card with nothing to show. `note` says when a sample card shows another symbol than the one picked.
 */
export function plan(providers, { locked = false, asked = '', watched = [] } = {}) {
  const list = Array.isArray(providers) ? providers.filter((provider) => provider && typeof provider.id === 'string') : [];
  const byId = (id) => list.find((provider) => provider.id === id) || null;
  const house = byId(HOUSE);
  const real = Boolean(house) && !locked;
  // A sample is a provider the list itself marks as one. Anything else is never shown as a sample.
  const sampleOf = (card) => {
    const provider = byId(card.sample);
    return provider && provider.sample === true && provider[card.kind] ? provider : null;
  };

  // The symbols on offer: the house's own, or those of the first by-symbol card's sample.
  const lead = CARDS.find((card) => card.bySymbol);
  const symbols = real ? symbolsOf(house) : symbolsOf(sampleOf(lead));
  const wanted = typeof asked === 'string' ? asked : '';
  const kept = Array.isArray(watched) ? watched : [];
  const symbol = symbols.includes(wanted) ? wanted : kept.find((one) => symbols.includes(one)) || symbols[0] || '';
  const missed = wanted && wanted !== symbol ? wanted : '';

  const cards = CARDS.map((card) => {
    const provider = real ? house : sampleOf(card);
    if (!provider) return { ...card, provider: '', symbol: '', isSample: !real, href: '', note: '' };
    let shown = '';
    let note = '';
    if (card.bySymbol) {
      const own = symbolsOf(provider);
      // The house is asked for the symbol picked. A sample that does not list it shows its own first symbol, and says so.
      shown = real || own.includes(symbol) ? symbol : own[0] || '';
      if (!real && shown && symbol && shown !== symbol) note = `The sample has no ${KIND_WORDS[card.kind]} for ${symbol}, so ${shown} is shown.`;
    }
    return { ...card, provider: provider.id, symbol: shown, isSample: !real, href: providersLink(provider.id, shown), note };
  });

  return { mode: real ? 'real' : 'sample', signIn: Boolean(house) && locked, house, runLine: real ? house.id : '', symbols, symbol, missed, cards };
}
