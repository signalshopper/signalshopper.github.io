// One script for other sites: loading it registers <signal-top10>, <signal-heatmap>, <signal-profile>, <signal-zones>,
// <signal-trades>, <signal-health>, <signal-moves>, <signal-notes> and <signal-contracts>.
//
//   <script type="module" src="https://YOUR-SITE/src/embed.js"></script>
//   <signal-top10 provider="acme"></signal-top10>
//   <signal-heatmap provider="acme" symbol="SPY"></signal-heatmap>
//   <signal-profile provider="acme" symbol="SPY"></signal-profile>
//   <signal-zones provider="acme" symbol="SPY"></signal-zones>
//   <signal-trades provider="acme" symbol="SPY"></signal-trades>
//   <signal-health provider="acme" symbol="SPY"></signal-health>
//   <signal-moves provider="acme" symbol="SPY"></signal-moves>
//   <signal-notes provider="acme" symbol="SPY"></signal-notes>
//   <signal-contracts provider="acme" symbol="SPY"></signal-contracts>
//
// A provider held in the site's database alone ("live": "only") is read through the gate, with the account's page key on each view:
//
//   <signal-heatmap provider="acme" symbol="SPY" page-key="sspage_…"></signal-heatmap>
//
// The key is sent in a header to the gate alone, for that provider alone (src/gate.js). A sample needs no key.

export { SignalTop10 } from './signal-top10.js';
export { SignalHeatmap } from './signal-heatmap.js';
export { SignalProfile } from './signal-profile.js';
export { SignalZones } from './signal-zones.js';
export { SignalTrades } from './signal-trades.js';
export { SignalHealth } from './signal-health.js';
export { SignalMoves } from './signal-moves.js';
export { SignalNotes } from './signal-notes.js';
export { SignalContracts } from './signal-contracts.js';
export { SignalWatchlist } from './signal-watchlist.js';
