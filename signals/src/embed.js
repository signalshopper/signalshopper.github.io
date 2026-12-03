// One script for other sites: loading it registers <signal-top10> and <signal-heatmap>.
//
//   <script type="module" src="https://YOUR-SITE/src/embed.js"></script>
//   <signal-top10 provider="acme"></signal-top10>
//   <signal-heatmap provider="acme" symbol="SPY"></signal-heatmap>

export { SignalTop10 } from './signal-top10.js';
export { SignalHeatmap } from './signal-heatmap.js';
