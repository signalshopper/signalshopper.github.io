// One script for other sites: loading it registers <signal-top10>, <signal-heatmap>, <signal-profile> and <signal-zones>.
//
//   <script type="module" src="https://YOUR-SITE/src/embed.js"></script>
//   <signal-top10 provider="acme"></signal-top10>
//   <signal-heatmap provider="acme" symbol="SPY"></signal-heatmap>
//   <signal-profile provider="acme" symbol="SPY"></signal-profile>
//   <signal-zones provider="acme" symbol="SPY"></signal-zones>

export { SignalTop10 } from './signal-top10.js';
export { SignalHeatmap } from './signal-heatmap.js';
export { SignalProfile } from './signal-profile.js';
export { SignalZones } from './signal-zones.js';
