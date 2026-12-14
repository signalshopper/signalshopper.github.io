// Test data for the "Try it" page (/quantitative-signals/try.html).
//
// A visitor picks symbols and sees what their page could look like. Every figure is made here, by chance,
// inside limits that keep it believable for its kind. Nothing is read from a provider's feed and nothing
// is sent anywhere, so no market figure is ever shown: the page says so beside every symbol.
//
// The figures are not made to flatter. A test night can show a symbol off the list, a model outside its
// healthy range, and trades that lost money, about as often as the limits below say.
//
// `random` is a function that answers a number from 0 up to 1, as Math.random does. A test passes its own.

/** The limits, in one place. Change a number here and both the figures and the words on the page follow. */
export const LIMITS = {
  move: { low: 0.1, high: 3 }, // the day's move, percent, up or down
  pricing: { listed: 0.4, rankLow: 1, rankHigh: 10, gapLow: 15, gapHigh: 45 }, // gap: model against market, percent
  gamma: { turnLow: 0.5, turnHigh: 4, reach: 5 }, // where dealer gamma turns, percent from the last price
  zones: { weekLow: 1, weekHigh: 4, monthLow: 1.6, monthHigh: 2.4 }, // the month's range is the week's times this
  trades: { count: 12, wonLow: 4, wonHigh: 8, gainLow: 10, gainHigh: 150, lossLow: 10, lossHigh: 100 }, // percent of cost. With these, about one test night in four loses on average
  health: { days: 30, limit: 18, low: 5, high: 25, outside: 0.15 }, // model error, percent of the market's price
};

/** The kinds of signal the page shows, in order, with the limits in words. */
export const KINDS = [
  { id: 'pricing', name: 'Pricing Engine', limits: `On the top 10 about four nights in ten. A rank from ${LIMITS.pricing.rankLow} to ${LIMITS.pricing.rankHigh}. The model ${LIMITS.pricing.gapLow}% to ${LIMITS.pricing.gapHigh}% above the market for a buy, below it for a sell.` },
  { id: 'gamma', name: 'Dealer Gamma', limits: `Positive or negative, with even odds. It turns ${LIMITS.gamma.turnLow}% to ${LIMITS.gamma.turnHigh}% from the last price: below it when positive, above it when negative.` },
  { id: 'zones', name: 'Probability Zones', limits: `Even odds of holding within ${LIMITS.zones.weekLow}% to ${LIMITS.zones.weekHigh}% each side for the week. The month's range is ${LIMITS.zones.monthLow} to ${LIMITS.zones.monthHigh} times as wide.` },
  { id: 'trades', name: 'Historical Trade Performance', limits: `${LIMITS.trades.count} past trades. ${LIMITS.trades.wonLow} to ${LIMITS.trades.wonHigh} made money, ${LIMITS.trades.gainLow}% to ${LIMITS.trades.gainHigh}% of their cost. The rest lost ${LIMITS.trades.lossLow}% to ${LIMITS.trades.lossHigh}% of it.` },
  { id: 'health', name: 'Model Health', limits: `The model's error over ${LIMITS.health.days} days, between ${LIMITS.health.low}% and ${LIMITS.health.high}%. Healthy below ${LIMITS.health.limit}%, which it is about six nights in seven.` },
];

/** What the day's move keeps to, in words. */
export const MOVE_LIMITS = `Up or down by ${LIMITS.move.low}% to ${LIMITS.move.high}%.`;

const round = (value, places = 1) => Number(value.toFixed(places));

/** One symbol's test figures for one press of the button. */
export function makeTry(symbol, random = Math.random) {
  const between = (low, high, places = 1) => round(low + random() * (high - low), places);
  const whole = (low, high) => Math.min(high, low + Math.floor(random() * (high - low + 1)));
  const chance = (share) => random() < share;

  const move = { up: chance(0.5), size: between(LIMITS.move.low, LIMITS.move.high) };

  // Pricing Engine: is a contract of this symbol among the ten furthest from the market tonight?
  const listed = chance(LIMITS.pricing.listed);
  const pricing = listed
    ? { listed, side: chance(0.5) ? 'buy' : 'sell', rank: whole(LIMITS.pricing.rankLow, LIMITS.pricing.rankHigh), gap: between(LIMITS.pricing.gapLow, LIMITS.pricing.gapHigh, 0) }
    : { listed };

  // Dealer gamma: positive above the level where it turns, negative below it. So when it is positive at the
  // last price, the level is below the last price.
  const positive = chance(0.5);
  const turn = between(LIMITS.gamma.turnLow, LIMITS.gamma.turnHigh);
  const turnAt = positive ? -turn : turn; // percent from the last price
  const levels = [];
  for (let at = -LIMITS.gamma.reach; at <= LIMITS.gamma.reach; at += 1) {
    const far = Math.abs(at - turnAt);
    const size = Math.min(1, (0.15 + far / (LIMITS.gamma.reach * 2)) * (0.7 + random() * 0.6));
    levels.push({ at, value: round(at > turnAt ? size : -size, 2) });
  }
  const gamma = { positive, turn, levels };

  const week = between(LIMITS.zones.weekLow, LIMITS.zones.weekHigh);
  const zones = { week, month: round(week * (LIMITS.zones.monthLow + random() * (LIMITS.zones.monthHigh - LIMITS.zones.monthLow))) };

  // Trades: each one's profit as a percent of what it cost. A bought contract can lose all of its cost.
  const won = whole(LIMITS.trades.wonLow, LIMITS.trades.wonHigh);
  const results = [];
  for (let at = 0; at < LIMITS.trades.count; at += 1) {
    results.push(at < won ? between(LIMITS.trades.gainLow, LIMITS.trades.gainHigh, 0) : -between(LIMITS.trades.lossLow, LIMITS.trades.lossHigh, 0));
  }
  for (let at = results.length - 1; at > 0; at -= 1) { // shuffled, so the winners are not all first
    const other = Math.floor(random() * (at + 1));
    [results[at], results[other]] = [results[other], results[at]];
  }
  const trades = { results, won, average: round(results.reduce((sum, one) => sum + one, 0) / results.length, 0) };

  // Health: a level for the month with a little movement day to day. Inside or outside follows from the last day.
  const drifted = chance(LIMITS.health.outside);
  const level = drifted ? between(LIMITS.health.limit + 1, LIMITS.health.high - 3) : between(LIMITS.health.low + 2, LIMITS.health.limit - 4);
  const days = [];
  for (let at = 0; at < LIMITS.health.days; at += 1) {
    days.push(round(Math.min(LIMITS.health.high, Math.max(LIMITS.health.low, level + (random() - 0.5) * 6))));
  }
  const latest = days[days.length - 1];
  const health = { days, latest, limit: LIMITS.health.limit, inside: latest < LIMITS.health.limit };

  return { symbol, move, pricing, gamma, zones, trades, health };
}

/** A symbol as a visitor may type it: letters first, then letters, digits or a dot, six at most. Empty if it is not one. */
export function cleanSymbol(text) {
  const symbol = String(text || '').trim().toUpperCase();
  return /^[A-Z][A-Z0-9.]{0,5}$/.test(symbol) ? symbol : '';
}
