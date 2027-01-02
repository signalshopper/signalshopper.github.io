// <signal-heatmap provider="acme" symbol="SPY" panel="all"></signal-heatmap>
// Shows a provider's grid feed as a heat map: rows by columns (strike by expiry for options),
// blue where the value is positive and orange where it is negative.
//   panel="all"    every panel on screen. Two panels with numeric rows (calls and puts) are drawn as one map:
//                  calls, the strikes, puts, so a strike is one row across both. On a screen too narrow for
//                  that, one panel sits over the other.
//   panel="call"   one panel with a switch; without the attribute the first panel shows
//   top="5"        number the five largest gaps of each panel on the map and list them under it. Needs a feed
//                  that gives both prices ("market" and "model").
//   measure="money" colour and rank by the gap in money (model less market, times the feed's "contractSize")
//                  and not by the feed's own value. Needs both prices too.
//   table          start in the table view: every cell with a value on a line, to sort by any heading and to save
//                  as a CSV file. The reader switches between the map and the table with the "Table" switch.
//   age            write each cell's age in it, in place of its number. Needs a feed that says when its cells
//                  were calculated (an "asOf" table on a panel); the reader switches with the "Age" switch.
//   fill           stretch the rows to the height the page gives the element
//   float          on a narrow or touch screen, pin the detail of the chosen cell to the top of the window,
//                  and let a finger slide across the cells to read them one after another
//   compact        a small version for a card: no frame, no title, short rows, no numbers or lists
//   page-says      what the page's own head names for this view, set by the page before it points the view at a
//                  provider (src/app.js): "provider", "symbol", or both. The card then keeps those words out of
//                  sight, in their place, for a screen reader. Without it the card says all of it in sight.
//
// One colour scale covers every panel and both colours: the same strength is the same size of gap wherever it
// is, and the line under the map says what the strongest colour stands for. Cells hold their number where
// there is room. A dot is a cell with no value, and a dashed line is the last price when the feed gives "last".
// For a feed that says when each cell was calculated, a cell more than an hour old has a mark in its corner, and
// the detail of a cell gives its age: how long before the grid's own "asOf" it was calculated.
//
// The line over the map reads the cell under the pointer; with nothing pointed at it shows the selected cell,
// or the largest gap. On the symbol page (data-symbol-panel) it reads the largest gap alone, and the cell pointed at
// or tapped has its detail in a small panel, so that the map holds still. The reader's own choice of measure, of the
// top list and of the table view is kept in their browser.

import {
  loadGrid, refreshDelay, gridHeads, shortDate, longDate, formatMoney, formatValue, formatAsOf, formatGap, formatAge, valueHeading,
  gridHasTimes, gridAge, gridOld, gridHasPrices, gridMeasure, gridMoney, gridScale, gridTop, gridPlace, gridRows, sortGridRows, gridSheet,
} from './feed.js';
import { csvCell } from './chart.js';
import { drawModelLine } from './model-line.js';
import { resolveSource, pushed, RENEW_RETRY_MS } from './source.js';
import { BASE_CSS, el, errorBlock, refreshIssue, clearRefreshIssue, heldFocus, putFocusBack, say } from './styles.js';
import { kindName, kindWords, kindWhat } from './kinds.js';
import { readGrid, gridCellName, gridSplit } from './readings.js';

const CSS = `
${BASE_CSS}
/* The map's two sides have a pair of their own: blue above zero and orange below. A reader who cannot tell red from
   green still tells the two apart, and the two differ in lightness too. Each stands at 4.5:1 or more on the card, and
   so does a cell's number on the strongest colour. A host page sets the pair with --ss-heat-up, --ss-heat-down and
   their -rgb forms. The cards' green and red (--ss-buy, --ss-sell) do not reach it, and a feed's warning keeps the
   cards' red. */
:host {
  --_up: var(--ss-heat-up, #17518f);
  --_down: var(--ss-heat-down, #c2410c);
  --_up-rgb: var(--ss-heat-up-rgb, 42, 133, 200);
  --_down-rgb: var(--ss-heat-down-rgb, 232, 105, 42);
}
@media (prefers-color-scheme: dark) {
  :host(:not([theme="light"])) {
    --_up: var(--ss-heat-up, #3fa0e0);
    --_down: var(--ss-heat-down, #ffab80);
    --_up-rgb: var(--ss-heat-up-rgb, 37, 112, 159);
    --_down-rgb: var(--ss-heat-down-rgb, 194, 83, 28);
  }
}
:host([theme="dark"]) {
  --_up: var(--ss-heat-up, #3fa0e0);
  --_down: var(--ss-heat-down, #ffab80);
  --_up-rgb: var(--ss-heat-up-rgb, 37, 112, 159);
  --_down-rgb: var(--ss-heat-down-rgb, 194, 83, 28);
}
.head > .seg button:focus-visible { outline-offset: -2px; }
.head { flex-wrap: nowrap; min-height: 22px; }
.head .title, .head .sub { flex: none; }
.read { flex: 1; min-width: 0; font-size: 13px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
/* Where the line over the map can wrap, it keeps the room of the tallest thing it can say, so the map stays where it is when a
   cell takes the line and when it lets go. All that it can say lies under it, out of sight, in the same place of one grid: the
   browser gives that place the height of the tallest, at any width and in any letters. Where the line is one line at any length they are not laid out. */
.line { display: contents; }
.room { display: none; }
:host([data-symbol-panel]) .head { flex-wrap: wrap; margin-bottom: 6px; }
:host([data-symbol-panel]) .read { white-space: normal; min-width: min(100%, 195px); flex-basis: 0; order: 0; min-height: 0; }
/* On the symbol page the line breaks between groups, never inside one that fits: the cell's name, then the measure, then
   the money and the age together. With no room on one line all but the name goes to the second, and where that is too
   long the money and the age go to a third. Each group has its dot in a strip at its left, and the line's own strip is
   cut away, so a group that starts a line shows none.
   Beside the card's buttons the line asks for the room of its widest group: with less, the buttons go under it. A group
   that is wider than the whole card goes on under itself, in lines of about one length, so its number is not left alone. */
:host([data-symbol-panel]) .read:not(.idle) { --_dot: 0.8em; display: flex; flex-basis: min-content; max-width: calc(100% + var(--_dot)); margin-left: calc(-1 * var(--_dot)); clip-path: inset(0 0 0 var(--_dot)); }
:host([data-symbol-panel]) .read:not(.idle), .d-rest { flex-wrap: wrap; }
.d-rest { display: flex; min-width: 0; }
.d-group { width: max-content; max-width: 100%; min-width: 0; text-wrap: balance; padding-left: var(--_dot); }
.d-group::before { content: "·"; display: inline-block; width: var(--_dot); margin-left: calc(-1 * var(--_dot)); text-align: center; color: var(--_muted); font-weight: 400; }
/* The first group always starts the line, so its dot is never seen. It is no dot at all: a screen reader would read it. */
.read > .d-group::before { content: ""; }
:host(:not([compact])) .cell.peak { box-shadow: inset 0 0 0 2px var(--_text); }
:host(:not([compact])) .read .d-tone { font-weight: 600; }
/* On every card but a small one a bar split at zero shows what the sentence says, which is kept for a screen reader. Each part
   of the bar sits beside the words for its side, so its colour is not the only sign of which side it is. */
.split { display: grid; grid-template-columns: auto minmax(48px, 1fr) auto; align-items: center; gap: 2px 8px; margin: 0 0 8px; font-size: 12.5px; font-variant-numeric: tabular-nums; }
.split[hidden] { display: none; }
.split .bar { display: flex; gap: 1px; height: 8px; border-radius: 4px; overflow: hidden; }
.split .bar i { display: block; min-width: 3px; }
.split .bar .below { background: var(--_down); }
.split .bar .zero { background: var(--_muted); }
.split .bar .above { background: var(--_up); }
.split .mid { grid-column: 2; text-align: center; color: var(--_muted); font-size: 11.5px; }
/* The one mark of what a new feed can change, where it stands among words that never do: a quiet tinted box behind the
   value, the same on every card. It is no underline, takes no press and no focus, and tells a screen reader nothing new.
   The value is one box: where the line has no room for it, the whole of it goes to the next line, and it is never cut in two. */
.v { color: var(--_text); background: var(--_soft); border-radius: 3px; padding: 0 3px; white-space: nowrap; }
.read.idle { color: var(--_muted); }
.d-lead { color: var(--_muted); }
.d-name { font-weight: 600; }
.d-tone.buy { color: var(--_up); }
.d-tone.sell { color: var(--_down); }
.d-part + .d-part::before { content: " · "; color: var(--_muted); font-weight: 400; }
.opts { flex: none; display: inline-flex; align-items: center; gap: 6px; }
.chip {
  font: inherit; font-size: 13px; color: var(--_text); background: transparent;
  border: 1px solid var(--_line); border-radius: 8px; padding: 3px 10px; cursor: pointer;
}
.chip:hover { background: var(--_soft); }
.chip[aria-pressed="true"] { border-color: var(--_focus); background: var(--_soft); font-weight: 600; }
.body { min-height: 0; }
.panels { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 260px), 1fr)); gap: 12px 28px; }
.panel { min-width: 0; display: flex; flex-direction: column; }
.panel h3 { margin: 0 0 2px; font-size: 13px; font-weight: 600; }
.wrap { overflow: auto; padding: 2px; }
.grid { display: grid; gap: 2px; font-size: 12px; font-variant-numeric: tabular-nums; min-width: min-content; grid-auto-rows: 20px; }
.lab { color: var(--_muted); white-space: nowrap; display: flex; align-items: center; padding-right: 4px; }
.col { justify-content: center; padding: 0 2px; }
/* Columns too narrow for "Dec 10": the day, under its month where the month starts (gridHeads). */
.grid.stack { grid-template-rows: 26px; }
.grid.mirror.stack { grid-template-rows: min-content 26px; }
.grid.stack .col { flex-direction: column; justify-content: flex-end; line-height: 1.1; padding: 0; }
.grid.stack .col .over { font-size: 9px; }
.grid.stack .corner { align-items: flex-end; line-height: 1.1; }
.corner { font-size: 11px; }
.ptitle { font-size: 13px; font-weight: 600; display: flex; align-items: center; }
.grid.mirror .lab.row, .grid.mirror .corner { justify-content: center; padding: 0 8px; }
.cell {
  position: relative; min-width: 0; border: 0; padding: 0; border-radius: 3px; cursor: pointer; background: var(--_soft);
  font: inherit; font-size: 11px; line-height: 1; color: var(--_text); overflow: hidden; white-space: nowrap;
  display: flex; align-items: center; justify-content: center;
}
.cell .num { display: none; }
.cell .rank { font-weight: 700; }
.grid.roomy .cell { justify-content: flex-end; padding: 0 5px; }
.grid.roomy .cell .num { display: inline; }
.grid.roomy .cell .rank { margin-right: auto; }
.grid.ages .cell .num { display: inline; }
.grid.ages:not(.roomy) .cell .rank { display: none; }
/* A cell calculated more than an hour before the grid was made: a mark in its corner. */
.cell.old::before {
  content: ""; position: absolute; top: 0; right: 0; width: 0; height: 0;
  border-top: 6px solid var(--_text); border-left: 6px solid transparent; opacity: 0.75;
}
.cell.top { box-shadow: inset 0 0 0 1px var(--_text); }
.cell.none { background: transparent; cursor: default; }
.cell.none::after { content: ""; width: 3px; height: 3px; border-radius: 50%; background: var(--_muted); opacity: 0.55; }
/* A cell at exactly zero is on neither side: no tint, and fine lines of the quiet ink across the card, so it never
   looks like either side's colour, even where its number is hidden. The host page's soft colour does not reach it.
   Where its number shows, the number stands on the card's own colour, clear of the lines. */
.cell.zero { background: repeating-linear-gradient(135deg, var(--_muted) 0 1px, transparent 1px 6px); }
.cell.zero .num { background: var(--_bg); padding: 1px 3px; margin-right: -3px; border-radius: 2px; }
.cell[aria-pressed="true"] { outline: 2px solid var(--_text); outline-offset: 0; }
.cell.hot { outline: 2px solid var(--_focus); outline-offset: 0; }
/* The last price: a dashed line across the strikes, with the price at its right end. */
.lastline { position: relative; pointer-events: none; min-width: 0; }
.lastline i { position: absolute; left: 0; right: 0; top: calc(var(--at) * 100%); border-top: 1px dashed var(--_text); }
.lastline span {
  position: absolute; left: 3px; top: calc(var(--at) * 100%); transform: translateY(-50%);
  background: var(--_text); color: var(--_bg); border-radius: 3px; padding: 0 4px;
  font-size: 11px; line-height: 15px; white-space: nowrap;
}
.swatch { display: inline-block; width: 12px; height: 12px; border-radius: 3px; vertical-align: -2px; margin-right: 6px; }
.ramp .swatch { margin-right: 1px; }
.ramp .swatch:last-of-type { margin-right: 6px; }
.key { display: inline-block; vertical-align: middle; margin-right: 6px; }
.key.dot { width: 3px; height: 3px; border-radius: 50%; background: var(--_muted); opacity: 0.55; }
.key.dash { width: 16px; border-top: 1px dashed var(--_text); }
.key.corner { width: 0; height: 0; border-top: 7px solid var(--_text); border-left: 7px solid transparent; opacity: 0.75; vertical-align: 1px; }
.tops td.age, .sheet td.age { color: var(--_muted); }
.d-old, .tops td.old, .sheet td.old { color: var(--_text); font-weight: 600; }
.key.box { width: 12px; height: 12px; border-radius: 3px; box-shadow: inset 0 0 0 1px var(--_text); vertical-align: -2px; }
.notice { margin: 0 0 8px; padding: 8px 10px; border-left: 3px solid var(--_sell); border-radius: 4px; background: var(--_soft); color: var(--_text); font-size: 12.5px; line-height: 1.45; max-width: 90ch; }
.notice[hidden] { display: none; }
.foot { margin-top: 6px; }

.tops { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 320px), 1fr)); gap: 6px 28px; margin-top: 10px; }
.tops > div { container: tops / inline-size; }
.tops h3 { margin: 0 0 2px; font-size: 13px; font-weight: 600; }
.tops h3 span { color: var(--_muted); font-weight: 400; }
.tops .scroll { overflow-x: auto; }
.tops table { width: 100%; border-collapse: collapse; font-size: 13px; font-variant-numeric: tabular-nums; }
.tops th { color: var(--_muted); font-size: 11px; font-weight: 400; text-align: right; padding: 1px 6px; white-space: nowrap; }
/* The feed names the measure, and a long name wraps rather than push the two gap columns out of the card: at any
   width, since two lists side by side are each half a tablet wide. It stays on one line wherever it has the room.
   The heading is named by its class and not by its place: a feed that gives times adds an Age heading after it. */
.tops th.measure { white-space: normal; }
.tops th.money { white-space: normal; } /* wider than every figure under it: in a list short of room it takes two lines */
.tops td { text-align: right; padding: 2px 6px; border-top: 1px solid var(--_line); white-space: nowrap; }
.tops th.l, .tops td.l { text-align: left; }
.tops th:first-child, .tops td:first-child { padding-left: 0; }
.tops th:last-child, .tops td:last-child { padding-right: 0; }
.tops tbody tr { cursor: pointer; }
.tops tbody tr:hover, .tops tbody tr.on { background: var(--_soft); }
.tops tbody tr.on td:first-child button { background: var(--_text); color: var(--_bg); }
.tops td button {
  font: inherit; font-size: 11px; font-weight: 700; color: var(--_text); background: transparent; cursor: pointer;
  border: 0; border-radius: 3px; box-shadow: inset 0 0 0 1px var(--_text); min-width: 18px; height: 18px; padding: 0 4px;
}
.tops .buy { color: var(--_up); }
.tops .sell { color: var(--_down); }
.tops .used { font-weight: 600; }
/* Each list adapts to the room it is given, not to the screen: two side by side are each half a tablet wide. Its columns
   close up first. Then the age goes, which is in the detail of the cell too. */
@container tops (max-width: 440px) {
  .tops table { font-size: 12px; }
  .tops th, .tops td { padding-left: 3px; padding-right: 3px; }
}
@container tops (max-width: 380px) {
  .tops .age { display: none; }
}
/* A browser that knows no rule for a box's own width goes by the screen, as every browser did until December 2026. */
@supports not (container-type: inline-size) {
  @media (max-width: 700px) {
    .tops table { font-size: 12px; }
    .tops th, .tops td { padding-left: 3px; padding-right: 3px; }
    .tops .age { display: none; }
  }
}
/* A sum is shown whole or not at all: its first figures alone read as a smaller sum. A list whose table is wider than
   the list even so, on a phone of 320, is marked "short" by the view, which measures it. It leaves out the measure it is
   not ranked by, the money or the gap. One still too narrow is "shorter", and leaves out the model's price as well. The
   detail of each cell has all three. */
.tops .short:not(.by-money) .money, .tops .short.by-money .measure, .tops .shorter .model { display: none; }

/* The table view: every cell on a line, in a frame that scrolls under headings that stay put. */
.sheet { overflow: auto; max-height: 560px; border: 1px solid var(--_line); border-radius: 8px; }
.sheet table { width: 100%; border-collapse: collapse; font-size: 13px; font-variant-numeric: tabular-nums; }
.sheet th { position: sticky; top: 0; z-index: 1; background: var(--_bg); padding: 0; text-align: right; white-space: nowrap; box-shadow: inset 0 -1px 0 var(--_line); }
.sheet th button {
  font: inherit; font-size: 12px; color: var(--_muted); background: transparent; border: 0; cursor: pointer;
  width: 100%; padding: 6px 8px; text-align: inherit; white-space: nowrap;
}
.sheet th button:hover { color: var(--_text); }
.sheet th[aria-sort] button { color: var(--_text); font-weight: 600; }
.sheet td { text-align: right; padding: 3px 8px; border-top: 1px solid var(--_line); white-space: nowrap; }
.sheet th.l, .sheet th.l button, .sheet td.l { text-align: left; }
.sheet tbody tr { cursor: pointer; }
.sheet tbody tr:hover, .sheet tbody tr.on { background: var(--_soft); }
.sheet tbody tr.on td:first-child { box-shadow: inset 2px 0 0 var(--_text); }
.sheet .buy { color: var(--_up); }
.sheet .sell { color: var(--_down); }
.sheet .used { font-weight: 600; }
.tools { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 12px; margin-top: 8px; font-size: 12px; color: var(--_muted); }
.swatch.buy { background: var(--_up); }
.swatch.sell { background: var(--_down); }

.float {
  position: fixed; top: 0; left: 0; right: 0; z-index: 1000;
  display: none; align-items: flex-start; gap: 8px;
  padding: calc(8px + env(safe-area-inset-top, 0px)) 12px 8px;
  background: var(--_bg); color: var(--_text);
  border-bottom: 1px solid var(--_line); box-shadow: 0 4px 14px rgba(0, 0, 0, 0.3);
  font-size: 13px; line-height: 1.35;
}
.float .f-text { flex: 1; min-width: 0; }
.float .d-name { display: block; font-size: 14px; }
.float .d-name + .d-part::before { content: none; }
.float button { flex: none; font: inherit; font-size: 20px; line-height: 1; color: var(--_muted); background: transparent; border: 0; padding: 2px 8px; cursor: pointer; }
/* On the symbol page the map holds still under whatever points at it: the details of the cell under the pointer, in
   focus from the keys, or tapped by a finger, are in a small panel beside it, which a pointer never lands on. Its
   widest is the window less the scroll bar: a fixed panel's 100%, where 100vw would count the bar. */
.tip {
  position: fixed; left: 0; top: 0; z-index: 1000; pointer-events: none;
  max-width: min(300px, calc(100% - 16px)); padding: 6px 9px;
  background: var(--_bg); color: var(--_text);
  border: 1px solid var(--_line); border-radius: 8px; box-shadow: 0 4px 14px rgba(0, 0, 0, 0.3);
  font-size: 12.5px; line-height: 1.4;
}
/* A finger's panel lies in the map, by the cell it was put up for, or in the top lists, by the line that was tapped while
   its cell was out of sight. It goes
   where that goes: when a notice over the map moves it, and when the page scrolls, under every bar a page keeps at the
   top of the window. A tap on the panel is for the panel, not for the cell it covers. */
:host([data-symbol-panel]) .panels { position: relative; }
:host([data-symbol-panel]) .tops { position: relative; }
.tops > .tip { container-type: normal; } /* a list's box takes its width from outside, and the panel's is its words' */
.tip.tapped { position: absolute; z-index: 1; width: max-content; pointer-events: auto; font-size: 13px; align-content: center; }
.tip .d-name { display: block; }
/* Each part kept whole: a line of the panel ends between two parts, and the dot there is not drawn. */
.tip .d-part:not(.d-name) { display: inline-block; }
.tip .d-part + .d-part::before { content: none; }
.tip .d-part:not(.d-name):not(:last-child)::after { content: "\\00a0·\\00a0"; color: var(--_muted); font-weight: 400; }
/* A part that ends a line keeps its dot's room, so nothing moves up into it, but the dot is not drawn. */
.tip .d-part.d-end::after { visibility: hidden; }
.tip .d-tone { font-weight: 600; }
/* The pinned bar is for screens that scroll under a finger: narrow ones, and phones held sideways. */
@media (max-width: 700px), (hover: none) and (pointer: coarse) {
  :host([float]) .float.on { display: flex; }
  :host([float]) .grid { touch-action: pan-y; }
}
@media (max-width: 700px) {
  :host(:not([compact])) { padding: 12px 12px; }
  .head { flex-wrap: wrap; }
  .read { flex-basis: 100%; white-space: normal; min-height: 2.7em; order: 3; }
  :host(:not([data-symbol-panel])) .line { display: grid; grid-template-columns: minmax(0, 1fr); flex: 1 1 100%; min-width: 0; order: 3; }
  :host(:not([data-symbol-panel])) .room { display: grid; grid-template-columns: minmax(0, 1fr); visibility: hidden; }
  .line > *, .room > * { grid-area: 1 / 1; }
  .col { font-size: 10px; }
  /* Rows a finger can hit, at their own height: a phone page scrolls, so there is no height to fill. */
  :host(:not([compact])) .grid, :host([fill]:not([compact])) .grid { height: auto; grid-auto-rows: 24px; }
  :host([fill]) .panels { grid-auto-rows: auto; }
  /* No room for the age beside the prices: it is in the detail of the cell. */
  .sheet .age { display: none; }
  .sheet { max-height: 70vh; }
  .sheet table { font-size: 12px; }
  /* The feed names the measure, and a long name wraps rather than push the table out of its frame. */
  .sheet th button { padding: 6px 2px; font-size: 11px; white-space: normal; }
  .sheet th { vertical-align: bottom; }
  .sheet td { padding: 3px 2px; }
  .sheet th:first-child button, .sheet td:first-child { padding-left: 4px; }
  .sheet th:last-child button, .sheet td:last-child { padding-right: 4px; }
  .sheet .long { display: none; }
}
@media (max-width: 400px) {
  .sheet table { font-size: 11.5px; }
}

:host([fill]) { display: flex; flex-direction: column; min-height: 0; }
:host([fill]) .body { flex: 1; display: flex; flex-direction: column; }
:host([fill]) .panels { flex: 1; min-height: 0; grid-auto-rows: minmax(0, 1fr); }
:host([fill]) .panel { min-height: 0; }
:host([fill]) .wrap { flex: 1; min-height: 0; }
:host([fill]:not([compact])) .wrap { min-height: calc(var(--lines) * 18px + 6px); }
:host([fill]) .grid { height: 100%; grid-auto-rows: minmax(16px, 1fr); }
/* The table takes the height the page gives the element, and no more than its own limit where the page gives none. */
:host([fill]) .sheet { flex: 0 1 auto; min-height: 0; }
/* Rows a finger can hit on a wider screen too, where a finger is what points: a tablet, or a phone on its side. A map that
   fills a height goes on filling it, and no row of it is lower than that. */
@media (min-width: 700.02px) and (hover: none) and (pointer: coarse) {
  :host(:not([compact])) .grid { grid-auto-rows: 24px; }
  :host([fill]:not([compact])) .grid { grid-auto-rows: minmax(24px, 1fr); }
  :host([fill]:not([compact])) .wrap { min-height: calc(var(--lines) * 26px + 6px); }
}

:host([compact]) { border: 0; border-radius: 0; padding: 0; background: transparent; }
:host([compact]) .title, :host([compact]) .sub, :host([compact]) .source, :host([compact]) .opts, :host([compact]) .full { display: none; }
:host([compact]) .head { flex-wrap: wrap; min-height: 36px; align-items: flex-start; margin-bottom: 4px; }
:host([compact]) .read { flex-basis: 100%; white-space: normal; font-size: 12px; line-height: 1.4; }
:host([compact]) .line { display: grid; grid-template-columns: minmax(0, 1fr); flex: 1 1 100%; min-width: 0; }
:host([compact]) .room { display: grid; grid-template-columns: minmax(0, 1fr); visibility: hidden; }
:host([compact]) :is(.line, .room) > * { grid-area: 1 / 1; }
:host([compact]) .panels { grid-template-columns: repeat(auto-fit, minmax(min(100%, 130px), 1fr)); gap: 8px 10px; }
:host([compact]) .panel h3 { font-size: 12px; }
:host([compact]) .grid { grid-auto-rows: 11px; font-size: 10px; gap: 1px; }
:host([compact]) .col { position: relative; }
:host([compact]) .col > span { position: absolute; width: max-content; pointer-events: none; overflow: hidden; text-overflow: ellipsis; }
:host([compact]) .cell { border-radius: 2px; }
:host([compact]) .foot { font-size: 11px; gap: 4px 10px; }
/* A page that heads this view has said whose it is and as of when: the line under the map does not say it again. */
:host([headed]) .source { display: none; }
/* A page whose own head names the symbol (its picker) tells the card so ("page-says", src/app.js): the symbol beside the
   card's name is then out of sight, and kept in its place for a screen reader, by the rule of the cards' ".sr". The line
   under the map leaves out the provider the same way, where the head names it (sourceLine).
   Only once a feed is drawn ("drawn", put on by the redraw and taken off by a new load): a card that is loading, or that
   says nothing is published, that it was refused or that the feed is broken, names its symbol in sight, as it did. */
:host([page-says~="symbol"]) .head > .sub.drawn { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
`;

const DEFAULT_LEGEND = { positive: 'Model above market', negative: 'Model below market' };

// The card's line of whose figures these are and as of when. A page whose own head names the provider or the symbol
// tells the card so ("page-says", src/app.js). What the head has said is then out of sight here and kept, in its
// place, for a screen reader: the line's words, read out, are the ones it had. The time is a value a new feed changes,
// and carries the cards' one mark for that. A card that stands alone, on another site or as a small card, is told
// nothing, and says all of it in sight. Each part is { is, text } or, for a value after fixed words, { lead, value }.
function sourceLine(node, host, parts) {
  const said = new Set((host.getAttribute('page-says') || '').split(/\s+/).filter(Boolean));
  const out = [];
  let kept = null; // the words now being kept for a screen reader alone
  let shown = 0;
  const keep = (text) => {
    if (!kept) out.push(kept = el('span', { class: 'sr' }));
    kept.textContent += text;
  };
  parts.filter((part) => part.text || part.value).forEach((part, index) => {
    const dot = index ? ' · ' : '';
    if (said.has(part.is)) return keep(dot + part.text);
    // A dot stands between two parts in sight, never before the first of them.
    if (dot && !shown) keep(dot);
    kept = null;
    shown += 1;
    if (part.value) out.push((shown > 1 ? dot : '') + part.lead, el('span', { class: 'v', text: part.value }));
    else out.push((shown > 1 ? dot : '') + part.text);
  });
  node.replaceChildren(...out);
  // With nothing of it left in sight the line takes no room, and is still read.
  const own = node.className.split(' ').filter((name) => name && name !== 'sr').join(' ');
  node.className = out.length && !shown ? `${own} sr` : own;
}

// "102 below zero" as nodes: the count, which a new feed can change, on the cards' mark for that, and the words after it
// plain. The words are those of gridSplit (src/readings.js), whole and in their order. Words that start with no count stay as they are.
function counted(words) {
  const [, count, rest] = /^([\d,.]+)(\s.*)$/.exec(words) || [];
  return count ? [el('span', { class: 'v', text: count }), rest] : [words];
}
const PREFS_KEY = 'signalshopper.heatmap';
const STRONGEST = 0.85; // the fullest colour still leaves the number on it readable
const FAINTEST = 0.08; // the smallest gap still shows which side it is on
const ROOM_FOR_NUMBER = 44; // a cell this wide holds its number
const sameRow = (a, b) => String(a) === String(b);
const canHover = () => typeof matchMedia !== 'function' || matchMedia('(hover: hover)').matches;
const prompt = () => (canHover() ? 'Hover or select a cell for the detail' : 'Tap a cell for the detail');
const isNumber = (v) => typeof v === 'number' && Number.isFinite(v);
// An option under a dollar is quoted to more than two places: $0.0052, not $0.01.
const price = (v) => (v < 1 ? `$${v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 4 })}` : formatMoney(v));
// A cell's details part by part, as the card writes them: in the line over the map, the pinned bar and the small panel.
const detailParts = (d) => [
  el('span', { class: 'd-part d-name', text: d.name }),
  el('span', { class: `d-part d-tone ${d.tone}`, text: d.label }),
  d.value ? el('span', { class: 'd-part', text: d.value }) : null,
  d.money ? el('span', { class: 'd-part', text: d.money }) : null,
  d.prices ? el('span', { class: 'd-part', text: d.prices }) : null,
  d.age ? el('span', { class: d.old ? 'd-part d-old' : 'd-part', text: d.age }) : null,
].filter(Boolean);
// The same parts in the groups that the symbol page's line keeps whole: the name with what leads it, then the measure, and
// the money with the age. A map with ages and no money has the age with the measure: it says nothing on a line of its own.
const detailGroups = (d, lead) => {
  const [name, tone, ...tail] = detailParts(d);
  const group = (...parts) => el('span', { class: 'd-group' }, ...parts);
  const rest = tail.length > (d.age ? 1 : 0) ? [group(tone), group(...tail)] : [group(tone, ...tail)];
  return [group(lead, name), el('span', { class: 'd-rest' }, ...rest)];
};
// The parts of the small panel that end a line, marked so that no line of it ends with a dot. The mark hides the dot
// and keeps its room, so the panel lays out the same with it and without it.
const markLineEnds = (box) => {
  const parts = [...box.children];
  for (const [i, part] of parts.entries()) {
    const next = parts[i + 1];
    const here = part.getBoundingClientRect();
    part.classList.toggle('d-end', Boolean(next) && next.getBoundingClientRect().top >= here.top + here.height / 2);
  }
};
const TIP_GAP = 14; // the small panel's distance from the pointer
const TIP_EDGE = 8; // and the least from the window's edge
const TIP_LIFT = 10; // and a finger's panel's from the row beside the cell it tapped, which stays free
const TIP_NEAR = 3; // or the least, where the card's buttons are close over the map
const TIP_WIDEST = 360; // a finger's panel: wider, and so lower, it covers fewer of the rows a finger may want next
const SLIDE = 10; // how far sideways a finger goes before it slides: less is how it trembles in a tap
// Focus a reader moved with the keys, not with a click: the one the browser rings.
const fromKeys = (node) => {
  try {
    return node.matches(':focus-visible');
  } catch {
    return true;
  }
};
// An age short enough for a cell: "8m", "3h", "2d".
const shortAge = (ms) => {
  const minutes = Math.floor(ms / 60000);
  return minutes < 60 ? `${minutes}m` : minutes < 1440 ? `${Math.floor(minutes / 60)}h` : `${Math.floor(minutes / 1440)}d`;
};
const level = (v) => (Number.isInteger(v) ? String(v) : v.toFixed(2));

// Choose the grid's one Tab stop before replacing the old cells. Only restore focus if a cell had it.
export function gridFocus(active, cells, info) {
  const focused = info.get(active);
  // Arrow keys can leave focus away from the selection. Follow the contract, even if its position changed.
  const match = focused && cells.find((cell) => {
    const next = info.get(cell);
    return next.panel.key === focused.panel.key && sameRow(next.label, focused.label) && next.column === focused.column;
  });
  // If it disappeared, prefer the selection, then a value. Even an all-empty grid has named "No value" cells.
  const start = match || cells.find((cell) => cell.getAttribute('aria-pressed') === 'true')
    || cells.find((cell) => !cell.classList.contains('none')) || cells[0];
  if (!start) return;
  start.tabIndex = 0;
  if (!focused) return;

  const { scrollLeft, scrollTop } = active.closest('.wrap');
  const panels = active.closest('.grid')?.getAttribute('data-panels');
  return () => {
    start.focus({ preventScroll: true });
    // The frame was replaced too. Keep its position if it holds the same panels: the reader may have scrolled away
    // from the cursor. One map that became two, or two that became one, is laid out otherwise.
    const frame = start.closest('.wrap');
    const same = start.closest('.grid')?.getAttribute('data-panels') === panels;
    if (same) {
      frame.scrollLeft = scrollLeft;
      frame.scrollTop = scrollTop;
      if (match) return;
    }
    // The cursor's cell is gone and another took its place, or it is in another frame: move just enough to show it.
    const { left, top } = frame.getBoundingClientRect();
    const box = start.getBoundingClientRect();
    const shift = (near, far, size) => Math.min(0, near - 2) || Math.max(0, far + 2 - size);
    frame.scrollBy(shift(box.left - left, box.right - left, frame.clientWidth),
      shift(box.top - top, box.bottom - top, frame.clientHeight));
  };
}

// What the reader chose here before (the measure, whether the top list shows, and the map or the table), kept
// in their own browser.
function readPrefs() {
  try {
    const saved = JSON.parse(localStorage.getItem(PREFS_KEY) || '{}');
    return saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : {};
  } catch {
    return {};
  }
}

function writePrefs(prefs) {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Private windows can refuse storage. The choice still holds until the page is closed.
  }
}

export class SignalHeatmap extends HTMLElement {
  static observedAttributes = ['provider', 'providers', 'src', 'symbol', 'panel', 'top', 'measure', 'table', 'age'];

  #root = this.attachShadow({ mode: 'open' });
  #seg = el('span', { class: 'seg', role: 'group', 'aria-label': 'Panel' });
  #opts = el('span', { class: 'opts' });
  #symbol = el('span', { class: 'sub' });
  #read = el('span', { class: 'read idle', 'aria-live': 'polite', text: prompt() });
  #room = el('span', { class: 'room', 'aria-hidden': 'true' }); // all that the line can say, for its height alone
  #says = el('p', { class: 'says', hidden: '' });
  #split = el('div', { class: 'split', 'aria-hidden': 'true', hidden: '' }); // on the Symbols page, the sentence shown
  #notice = el('p', { class: 'notice', role: 'note', hidden: '' }); // the feed's own warning about itself, over the map
  #body = el('div', { class: 'body' });
  #tops = el('div', { class: 'tops' });
  #foot = el('div', { class: 'foot' });
  #floatText = el('div', { class: 'f-text' });
  #float = el('div', { class: 'float', role: 'status' });
  #close = el('button', { type: 'button', 'aria-label': 'Close detail' }, el('span', { 'aria-hidden': 'true', text: '×' }));
  // The small panel at the pointer. Its words are the cell's own name for a screen reader, so it is not read twice.
  #tip = el('div', { class: 'tip', 'aria-hidden': 'true', hidden: '' });
  #tipKey = ''; // "panel:r:c" of the cell the small panel is for
  #tipPoint = null; // the point it was put beside: the pointer, or the middle of the cell in focus. None for a finger's
  #tipUnder = false; // a finger's is under its cell, for want of room over it
  #tipByRow = false; // a finger's is by its line of a top list, whose cell was out of sight
  #wide = 0; // the map's width when the card last heard of a new size
  #pointer = ''; // what last came over, pressed or moved on the card: "mouse", "pen" or "touch"
  #putBack = new WeakMap(); // frame -> [left, top], where a redraw put it back as the reader had it
  // A scroll moves the cells from under the panel, and takes it away. A browser also tells of a frame that a redraw
  // put back where the reader had it, but nothing moved from under the pointer then: that one leaves the panel up.
  #scrolled = (event) => {
    const frame = event?.target;
    const back = frame ? this.#putBack.get(frame) : undefined;
    if (back) {
      this.#putBack.delete(frame);
      if (frame.scrollLeft === back[0] && frame.scrollTop === back[1]) return;
    }
    this.#tipOff();
  };
  // The page's own scroll takes a finger's panel along with its cell.
  #pageScrolled = (event) => { if (this.#tipPoint) this.#scrolled(event); };
  // A finger's panel goes when something is tapped or clicked that is no cell of this map, no line of its top lists and
  // not the panel itself.
  // A press that turns into a scroll does not end here: the browser takes it over.
  #pressEnds = (event) => {
    if (!this.#tipKey || this.#tipPoint) return;
    if (!event.composedPath().some((node) => node === this.#tip || this.#info.has(node) || this.#lines.has(node))) this.#tipOff();
  };
  // Escape puts the panel away, whatever put it up. The focus stays, and so does the choice. It is heard on the page too: a
  // finger's tap on a line of a top list leaves the focus nowhere in the card, and so does a mouse that only points.
  // The bar that only a mouse keeps up goes too (#show): its button is no stop for Tab, and a mouse at rest never leaves.
  #escaped = (event) => {
    if (event.key !== 'Escape') return;
    if (this.#tipKey) this.#tipOff();
    if (this.#close.tabIndex < 0) this.#float.classList.remove('on');
  };
  #lines = new WeakSet(); // the lines of the top lists
  #info = new WeakMap(); // cell -> { panel, label, column, r, c, value, detail }
  #cells = new Map(); // "panel:r:c" -> the cell on screen
  #topRows = new Map(); // "panel:r:c" -> its row in the top list
  #prefs = readPrefs();
  #feed = null;
  #providerName = '';
  #sort = null; // { field, order }: the heading the reader ordered the table by; none yet, largest gap first
  #selected = null; // { key, r, c }: panel key and indexes into that panel's rows and the feed's columns
  #peak = null; // cell matching the summary on the Symbols page
  #largest = null; // the detail of the largest gap on screen, read out when nothing else is
  #pending = null;
  #hot = null; // the cell a sliding finger is on, or the one of the top list's line that was come over
  #from = 0; // where a finger came down, from the window's left
  #slides = false; // and whether it has slid since
  #slidAt = -Infinity; // Suppress a trailing click only after a finger has actually slid.
  #restoring = false; // focus is being put back after a redraw: it shows and pins nothing
  #loadedKey = '';
  #request = 0;
  #queued = false;
  #timer = 0;
  #due = null; // the clock last asked for, [key, delay]: kept while the view is off the page, and set again when it is put back
  #mirrorable = false; // two numeric panels are on screen, so they can be one map
  #mirrored = false; // they are drawn as one
  #need = 0; // the width one map needs
  #lastNumber = null; // the last price's number in the key, kept for a screen reader alone while its tag on the map is in the frame
  #watch = typeof ResizeObserver === 'function' ? new ResizeObserver(() => this.#sized()) : null;

  constructor() {
    super();
    this.#close.addEventListener('click', () => this.#clear());
    this.#float.append(this.#floatText, this.#close);
    this.#root.append(
      el('style', { text: CSS }),
      el('div', { class: 'head' },
        el('h2', { class: 'title', text: kindName('grid') }),
        el('span', { class: 'what', text: kindWhat('grid') }),
        this.#symbol,
        el('span', { class: 'line' }, this.#read, this.#room),
        this.#opts,
        this.#seg),
      this.#says,
      this.#split,
      this.#notice,
      this.#body,
      this.#tops,
      this.#foot,
      this.#float,
      this.#tip,
    );
    // A map that scrolls in its own frame: a scroll does not come out of the card, so it is heard here.
    this.#root.addEventListener('scroll', this.#scrolled, true);
    this.#tip.addEventListener('click', () => this.#tipOff());
    this.#root.addEventListener('keydown', this.#escaped);
    // Heard on the way down, so it is known before the part under the pointer hears of it.
    for (const type of ['pointerover', 'pointerdown', 'pointermove']) {
      this.#root.addEventListener(type, (event) => { if (event.pointerType) this.#pointer = event.pointerType; }, true);
    }
    this.#root.addEventListener('pointerdown', (event) => {
      this.#from = event.clientX;
      this.#slides = false;
    }, true);
  }

  connectedCallback() {
    this.#watch?.observe(this.#body);
    document.addEventListener('scroll', this.#pageScrolled, { capture: true, passive: true });
    document.addEventListener('pointerup', this.#pressEnds);
    document.addEventListener('keydown', this.#escaped);
    this.#schedule();
    // Put back on the page with its feed in, this view keeps what it holds and does not load again. So the clock it
    // had when it was taken off, or was owed by a feed that came while it was off, is set again here: an open view
    // does not stop reading. A view whose address changed meanwhile loads afresh, and that load sets its own.
    if (this.#due) this.#again(...this.#due);
  }

  disconnectedCallback() {
    this.#watch?.disconnect();
    document.removeEventListener('scroll', this.#pageScrolled, { capture: true });
    document.removeEventListener('pointerup', this.#pressEnds);
    document.removeEventListener('keydown', this.#escaped);
    this.#tipOff();
    clearTimeout(this.#timer);
  }

  attributeChangedCallback() { if (this.isConnected) this.#schedule(); }

  // A feed that gives "refreshSeconds" is read again after that long. The grid on screen stays up
  // while the new one loads, and stays if the new one fails; nothing is fetched while the page is hidden,
  // and nothing by the clock while the provider's new runs are pushed to the page (src/runs.js). A view that is
  // off the page sets no clock: a feed that was on the way when it was taken off asks for no more. The clock it
  // would have set is kept (#due), for the view may be put back.
  #again(key, delay) {
    clearTimeout(this.#timer);
    if (delay && this.isConnected) this.#timer = setTimeout(() => (document.hidden || pushed(this) ? this.#again(key, delay) : this.#load(key, delay)), delay);
    this.#due = delay ? [key, delay] : null;
  }

  /** Load again from the same feed. */
  refresh() {
    this.#loadedKey = '';
    this.#schedule();
  }

  /**
   * Load again and keep what is on screen until the new feed is in. Called when the provider shows a new
   * run (src/runs.js). A view with nothing on screen loads as it would at the start.
   */
  renew() {
    if (this.#feed && this.#loadedKey) this.#load(this.#loadedKey, RENEW_RETRY_MS);
    else this.refresh();
  }

  /**
   * Select the cell for a panel, row and column, for example { panel: "call", row: 390, column: "2023-01-05" }.
   * Without a panel the first one is used. If the feed is still loading, the cell is selected when it
   * arrives. An unknown cell is ignored.
   */
  highlight(target) {
    this.#pending = target;
    if (this.#feed && !this.#queued) this.#applyPending(true);
  }

  #schedule() {
    if (this.#queued) return;
    this.#queued = true;
    queueMicrotask(() => {
      this.#queued = false;
      this.#update();
    });
  }

  // Changing only the panel, the measure, the top list or the view redraws from the feed already loaded; anything else fetches again.
  #update() {
    const key = ['provider', 'providers', 'src', 'symbol'].map((name) => this.getAttribute(name) ?? '').join('|');
    if (key === this.#loadedKey && this.#feed) {
      this.#applyPending(false);
      this.#render();
    } else {
      this.#load(key);
    }
  }

  async #load(key, quiet = 0) {
    const request = ++this.#request;
    clearTimeout(this.#timer);
    this.#due = null; // a load is on the way, and sets the clock when it ends
    const symbol = this.getAttribute('symbol') || '';
    if (!quiet) {
      refreshIssue(this.#body);
      this.#feed = null;
      this.#selected = null;
      this.#peak = null;
      this.#largest = null;
      this.#room.replaceChildren();
      this.#symbol.textContent = symbol;
      this.#symbol.classList.remove('drawn'); // no feed is drawn now: the symbol is in sight whatever the page's head says
      this.#seg.replaceChildren();
      this.#opts.replaceChildren();
      this.#tops.replaceChildren();
      this.#foot.replaceChildren();
      this.#notice.hidden = true;
      this.#tipOff();
      this.#show(null);
      say(this.#says, ''); // nothing to read until a feed is in; a load that fails leaves it so
      this.#drawSplit(null);
      this.#body.replaceChildren(el('div', { class: 'state', text: 'Loading…' }));
    }
    try {
      if (!symbol) throw Object.assign(new Error('No symbol chosen. Set a "symbol" on this element.'), { details: [] });
      const source = await resolveSource(this, 'grid');
      const feed = await loadGrid(source.template, symbol, source.base, source.live);
      if (request !== this.#request) return;
      // A quiet reload keeps the selected cell, found again by its labels in case rows or columns moved.
      const old = this.#feed;
      const held = this.#selected && old?.panels.find((p) => p.key === this.#selected.key);
      let kept = null;
      if (held) {
        const panel = feed.panels.find((p) => p.key === held.key);
        const r = panel ? panel.rows.findIndex((row) => sameRow(row, held.rows[this.#selected.r])) : -1;
        const c = feed.columns.indexOf(old.columns[this.#selected.c]);
        if (r >= 0 && c >= 0) kept = { key: panel.key, r, c };
      }
      this.#selected = kept;
      this.#feed = feed;
      drawModelLine(this.#symbol, feed);
      this.#providerName = source.name;
      this.#loadedKey = key;
      this.removeAttribute('empty');
      this.#applyPending(false);
      // A refresh of the same symbol keeps the reader's place. Another symbol starts afresh, as a new load does.
      const same = old?.symbol === feed.symbol;
      this.#render(quiet && same, !same);
      clearRefreshIssue(this.#body, this.#seg, '.cell[tabindex="0"], .sheet');
      this.dispatchEvent(new CustomEvent('ss-loaded', { detail: { kind: 'grid', feed } }));
      this.#again(key, refreshDelay([feed]));
    } catch (error) {
      if (request !== this.#request) return;
      // A feed that is no longer there for this reader is taken down. Any other failure leaves the view as it is.
      if (quiet && error.gone && this.#feed) return this.#load(key);
      if (quiet) {
        refreshIssue(this.#body, [error]);
        return this.#again(key, quiet);
      }
      this.#loadedKey = '';
      this.#body.replaceChildren(errorBlock(error));
      this.#again(key, error.retry); // only a feed held in the database alone says when to look again
      this.toggleAttribute('empty', true); // no map to draw: a page gives the view no more room than its one line
    }
  }

  #applyPending(redraw) {
    const target = this.#pending;
    if (!target || !this.#feed) return;
    this.#pending = null;
    const panels = this.#feed.panels;
    const panel = target.panel === undefined || target.panel === null ? panels[0] : panels.find((p) => p.key === target.panel);
    const r = panel ? panel.rows.findIndex((row) => sameRow(row, target.row)) : -1;
    const c = this.#feed.columns.indexOf(target.column);
    if (r < 0 || c < 0) return;
    this.#selected = { key: panel.key, r, c };
    if (this.getAttribute('panel') !== 'all' && this.#shown()[0] !== panel) {
      this.setAttribute('panel', panel.key); // triggers its own redraw
    } else if (redraw) {
      this.#render();
    }
  }

  #shown() {
    const wanted = this.getAttribute('panel');
    if (wanted === 'all') return this.#feed.panels;
    return [this.#feed.panels.find((p) => p.key === wanted) || this.#feed.panels[0]];
  }

  // The measure in use: money only for a feed that gives both prices. A card follows its attribute alone.
  #measure() {
    if (!gridHasPrices(this.#feed)) return 'value';
    const chosen = this.hasAttribute('compact') ? null : this.#prefs.measure;
    return (chosen ?? this.getAttribute('measure')) === 'money' ? 'money' : 'value';
  }

  // How many of each panel's largest gaps to number and list: none unless asked, and none on a card.
  #topCount() {
    if (this.hasAttribute('compact') || !gridHasPrices(this.#feed)) return 0;
    const on = this.#prefs.top ?? this.hasAttribute('top');
    return on ? this.#topSize() : 0;
  }

  // The table and not the map: the reader's choice, else the attribute. A card is always a map.
  #tabled() {
    return !this.hasAttribute('compact') && Boolean(this.#prefs.table ?? this.hasAttribute('table'));
  }

  // Each cell's age written in it, in place of its number: for a feed that gives the times, on the map only.
  #aged() {
    return !this.hasAttribute('compact') && gridHasTimes(this.#feed) && Boolean(this.#prefs.age ?? this.hasAttribute('age'));
  }

  #topSize() {
    const asked = Number.parseInt(this.getAttribute('top'), 10);
    return asked > 0 ? Math.min(asked, 20) : 5;
  }

  #choose(change) {
    Object.assign(this.#prefs, change);
    writePrefs(this.#prefs);
    this.#render();
  }

  #render(renewing = false, fresh = false) {
    const feed = this.#feed;
    // Focus on a switch, a line of a top list, or the table or one of its buttons goes back to the same one after
    // the redraw. Another symbol starts afresh.
    const held = fresh ? null : heldFocus(this.#root);
    // What the provider says a reader should know before acting on this grid. It is shown on the small card too.
    this.#notice.textContent = feed.notice || '';
    this.#notice.hidden = !feed.notice;
    say(this.#says, readGrid(feed, { named: !this.hasAttribute('headed') }));
    this.#drawSplit(this.hasAttribute('compact') ? null : gridSplit(feed), this.#says.textContent);
    const shown = this.#shown();
    const all = this.getAttribute('panel') === 'all';
    const compact = this.hasAttribute('compact');
    const legend = feed.legend || DEFAULT_LEGEND;
    const measure = this.#measure();
    const scale = gridScale(feed, measure);
    const tabled = this.#tabled();
    const count = tabled ? 0 : this.#topCount();
    const tops = count ? gridTop(feed, measure, count) : {};
    const ranks = new Map();
    for (const [key, list] of Object.entries(tops)) list.forEach((top, i) => ranks.set(`${key}:${top.r}:${top.c}`, i + 1));
    const timed = !compact && gridHasTimes(feed);
    const aged = !tabled && this.#aged();
    const ctx = { measure, scale, ranks, timed, aged, allCells: [] };
    this.#symbol.textContent = feed.symbol;
    this.#symbol.classList.add('drawn');
    this.#cells.clear();

    // Panel switch (Calls / Puts). Not needed when every panel is on screen or there is only one.
    this.#seg.hidden = all || feed.panels.length < 2;
    // Keep the focused button in place when switching panels or refreshing the same set.
    const buttons = this.#seg.children;
    if (buttons.length !== feed.panels.length || feed.panels.some((panel, i) => panel.key !== buttons[i].value)) {
      this.#seg.replaceChildren(...feed.panels.map(({ key }) => {
        const button = el('button', { type: 'button', value: key });
        button.addEventListener('click', () => this.setAttribute('panel', key));
        return button;
      }));
    }
    feed.panels.forEach((panel, i) => {
      buttons[i].textContent = panel.label;
      buttons[i].setAttribute('aria-pressed', String(panel === shown[0]));
    });
    this.#options(measure, count, tabled, aged);

    if (tabled) {
      this.#mirrorable = false;
      this.#mirrored = false;
      this.#topRows.clear();
      this.#tops.replaceChildren();
      // A refresh keeps the table where the reader scrolled it.
      const frame = renewing ? this.#body.querySelector('.sheet') : null;
      const scroll = frame ? [frame.scrollLeft, frame.scrollTop] : null;
      this.#sheet(shown, measure);
      if (scroll) this.#body.querySelector('.sheet').scrollTo(...scroll);
      this.#readLargest(shown, measure);
      this.#legend(legend, scale, measure, 0, null, true, timed);
      putFocusBack(this.#root, held);
      return;
    }

    // Numeric rows (strikes) read highest at the top, like an option chain. When several panels are
    // shown they share one list of rows, so the same strike sits on the same line in each.
    const numeric = shown.every((p) => p.rows.every((row) => typeof row === 'number'));
    const shared = numeric ? [...new Set(shown.flatMap((p) => p.rows))].sort((a, b) => b - a) : null;

    // Two numeric panels are one map when there is room: the first panel, the rows, the second panel.
    const longest = Math.max(3, ...(shared || []).map((row) => String(row).length));
    const tag = shared && gridPlace(shared, feed.last) !== null ? level(feed.last).length * 6.6 + 12 : 0;
    this.#mirrorable = !compact && Boolean(shared) && shown.length === 2;
    this.#need = longest * 7 + 20 + tag + 2 * feed.columns.length * 24;
    const width = this.#body.clientWidth;
    this.#mirrored = this.#mirrorable && (!width || width >= this.#need);

    // Where the element is stretched to a height ("fill"), the map still keeps the height its rows need,
    // up to two dozen of them; past that it scrolls inside its own frame.
    const filling = this.hasAttribute('fill') && !compact;
    const wrap = (grid, lines) => el('div', { class: 'wrap', style: filling ? `--lines: ${Math.min(lines, 24)}` : null }, grid);
    let blocks;
    if (this.#mirrored) {
      blocks = [el('div', { class: 'panel' }, wrap(this.#grid(shown, shared, ctx), shared.length + 2))];
    } else {
      blocks = shown.map((panel) => {
        const labels = shared || panel.rows;
        const block = el('div', { class: 'panel' });
        if (shown.length > 1) block.append(el('h3', { text: panel.label }));
        block.append(wrap(this.#grid([panel], labels, ctx), labels.length + 1));
        return block;
      });
    }

    const restoreFocus = gridFocus(fresh ? null : this.#root.activeElement, ctx.allCells, this.#info);
    // A reader may still be looking at a scrolled map, with or without a cell in focus. Keep the same panels in place.
    const offsets = new Map();
    if (renewing) {
      for (const grid of this.#body.querySelectorAll('.wrap > .grid')) {
        const { scrollLeft, scrollTop } = grid.parentElement;
        if (scrollLeft || scrollTop) offsets.set(grid.dataset.panels, [scrollLeft, scrollTop]);
      }
    }
    const panels = el('div', { class: 'panels' }, ...blocks);
    // A finger's panel stays: the finger's next tap, on the panel too, tells the map that a mouse left.
    panels.addEventListener('mouseleave', () => {
      if (this.#tipPoint) this.#tipOff();
      this.#over(this.#selectedDetail());
    });
    panels.addEventListener('pointermove', (event) => {
      this.#slide(event);
      this.#follow(event);
    });
    panels.addEventListener('pointerup', (event) => this.#slideEnd(event));
    // The browser takes the finger for a scroll: the words of a slide that had begun go again.
    panels.addEventListener('pointercancel', () => {
      this.#cool();
      if (this.#slides) this.#show(this.#selectedDetail());
    });
    // A browser tells the cell in focus that it goes, and its panel would go with it.
    const told = this.#tipKey, byRow = this.#tipByRow;
    this.#body.replaceChildren(panels);
    this.#roomy();
    if (!byRow) this.#tipAgain(told);

    this.#readLargest(shown, measure, { allCells: ctx.allCells });
    this.#topLists(shown, tops, measure);
    if (byRow) this.#tipAgain(told, false, true);
    this.#legend(legend, scale, measure, count, shared, false, timed);
    // A web font of the page that comes in after the map is drawn has wider labels: whether the map scrolls is read again then.
    document.fonts?.ready?.then(() => this.#lastKept());
    if (offsets.size) {
      for (const grid of panels.querySelectorAll('.wrap > .grid')) {
        const offset = offsets.get(grid.dataset.panels);
        if (!offset) continue;
        this.#putBack.set(grid.parentElement, offset);
        grid.parentElement.scrollTo(...offset);
      }
    }
    // Putting focus back is not a choice of the reader's: the cell's focus handler must not show or pin its detail.
    this.#restoring = true;
    try {
      restoreFocus?.();
    } finally {
      this.#restoring = false;
    }
    putFocusBack(this.#root, held);
  }

  // On every card but a small one: the cells each side of zero as one bar, its two counts at its ends, in place of the sentence.
  // The sentence stays, out of sight, for a screen reader, and is the bar's title. The largest gap it named is on the
  // line above the map, and its cell is ringed. With no bar the sentence is on show.
  #drawSplit(split, sentence = '') {
    this.#says.className = split ? 'says sr' : 'says';
    this.#split.hidden = !split;
    if (!split) {
      this.#split.replaceChildren();
      this.#split.removeAttribute('title');
      return;
    }
    this.#split.setAttribute('title', sentence);
    const part = (key, count) => {
      if (!count) return null;
      const one = el('i', { class: key });
      one.style.flexGrow = String(count);
      return one;
    };
    this.#split.replaceChildren(
      el('span', { class: 'end below' }, ...counted(split.words.below)),
      el('span', { class: 'bar' }, part('below', split.below), part('zero', split.zero), part('above', split.above)),
      el('span', { class: 'end above' }, ...counted(split.words.above)),
      ...(split.zero ? [el('span', { class: 'mid' }, ...counted(split.words.zero))] : []));
  }

  // With nothing pointed at or selected, the line over the map reads the largest gap on screen.
  #readLargest(shown, measure, { allCells } = {}) {
    const first = this.#first(shown, measure);
    this.#peak = first && !this.hasAttribute('compact')
      ? this.#cells.get(`${first.panel.key}:${first.top.r}:${first.top.c}`) : null;
    this.#largest = first ? this.#detail(first.panel, first.panel.rows[first.top.r], first.top.r, first.top.c) : null;
    const selected = this.#selectedDetail();
    this.#keepRoom(shown, allCells, selected);
    this.#show(selected);
  }

  // Everything that the line over the map can say: the largest gap, and each cell. All of it, and not the longest alone, since
  // letters and digits differ in width: a line of fewer signs can take a line more. The symbol page's line reads the largest
  // gap and nothing else, and needs none.
  #keepRoom(shown, allCells, selected) {
    if (this.#still()) return;
    // The map also draws blank cells where a strike occurs in only one panel. The table uses the feed's own rows.
    const cells = allCells
      ? allCells.map((cell) => this.#words(this.#info.get(cell).detail, true))
      : shown.flatMap((panel) => panel.rows.flatMap((row, r) => panel.values[r].map((_, c) => this.#words(this.#detail(panel, row, r, c), true))));
    // A selection from another panel comes back when the pointer leaves. Keep its room until the next redraw.
    if (selected && !shown.some((panel) => panel.key === this.#selected.key)) cells.push(this.#words(selected, true));
    this.#room.replaceChildren(...[this.#largest ? this.#words(this.#largest, false) : [prompt()], ...cells]
      .map((words) => el('span', { class: 'read' }, ...words)));
  }

  // The line's words for one cell: a cell that is pointed at or chosen, or the largest gap with what leads it.
  #words(read, pointed) {
    // The legend explains the colours. Keep the headline numeric until a cell is chosen.
    let summary = read;
    if (!pointed && !this.hasAttribute('compact') && read.value) {
      const gamma = this.#feed.valueName?.toLowerCase() === 'dealer gamma';
      const label = gamma ? read.value.replace(/^dealer gamma /i, '').replace(/^([+-]?)([0-9,.]+) \$M$/, '$1$$$2M') : read.value;
      summary = { ...read, label, value: '', prices: '' };
    }
    const lead = pointed ? null : el('span', { class: 'd-lead', text: 'Largest: ' });
    return this.#still() ? detailGroups(summary, lead) : [lead, ...detailParts(summary)].filter(Boolean);
  }

  // The largest gap of the panels on show, the #1: { panel, top: { r, c, size } }, or none.
  #first(shown, measure) {
    const firsts = gridTop(this.#feed, measure, 1);
    return shown
      .map((panel) => ({ panel, top: firsts[panel.key][0] }))
      .filter((one) => one.top)
      .sort((a, b) => Math.abs(b.top.size) - Math.abs(a.top.size))[0];
  }

  // The reader's switches: the top list and what the colours measure, for a feed that gives both prices, and
  // the map or the table.
  #options(measure, count, tabled, aged) {
    this.#opts.replaceChildren();
    const feed = this.#feed;
    if (this.hasAttribute('compact')) return;
    const view = el('button', {
      type: 'button', class: 'chip', text: 'Table', 'aria-pressed': String(tabled), 'data-focus': 'table',
      title: tabled ? 'Back to the map' : 'Every cell on a line, to sort and to save as a CSV file',
    });
    view.addEventListener('click', () => {
      this.#choose({ table: !tabled });
      this.#opts.querySelector('.chip.view')?.focus();
    });
    view.classList.add('view');
    // The age switch is for the map: the table has the age as a column of its own.
    const age = el('button', {
      type: 'button', class: 'chip', text: 'Age', 'aria-pressed': String(aged), 'data-focus': 'age',
      title: aged ? 'Back to the numbers' : 'Write in each cell how long before this grid was made it was calculated',
    });
    age.addEventListener('click', () => {
      this.#choose({ age: !aged });
      this.#opts.querySelector('.chip.age')?.focus();
    });
    age.classList.add('age');
    const ages = gridHasTimes(feed) && !tabled ? [age] : [];
    if (!gridHasPrices(feed)) {
      this.#opts.append(...ages, view);
      return;
    }
    const size = this.#topSize();
    const top = el('button', {
      type: 'button', class: 'chip', text: `Top ${size}`, 'aria-pressed': String(count > 0), 'data-focus': 'top',
      title: `Number the ${size} largest gaps of each panel on the map and list them under it`,
    });
    top.addEventListener('click', () => this.#choose({ top: !count }));
    const each = feed.contractSize ? ' a contract' : '';
    const by = el('span', { class: 'seg', role: 'group', 'aria-label': 'Colour by' });
    const choices = [
      ['value', feed.valueFormat === 'number' ? feed.valueUnit || '#' : '%', `Colour and rank by the ${feed.valueName || 'gap'}`],
      ['money', '$', `Colour and rank by the gap in dollars${each}`],
    ];
    for (const [key, text, title] of choices) {
      const button = el('button', { type: 'button', text, title, 'aria-label': title, 'aria-pressed': String(measure === key), 'data-focus': `measure-${key}` });
      button.addEventListener('click', () => this.#choose({ measure: key }));
      by.append(button);
    }
    this.#opts.append(...(tabled ? [] : [top]), by, ...ages, view);
  }

  // The table view: every cell with a value of the panels on show, a line each. A heading orders the lines by
  // its column; until the reader picks one, the largest gap under the measure in use comes first.
  #sheet(shown, measure) {
    const feed = this.#feed;
    const prices = gridHasPrices(feed);
    const each = feed.contractSize ? ' a contract' : '';
    const name = feed.valueName || 'gap';
    const columns = [
      shown.length > 1 ? ['panel', 'Panel', 'l'] : null,
      ['column', feed.columnLabel || 'Column', 'l'],
      ['row', feed.rowLabel || 'Row', ''],
      prices ? ['market', 'Market', ''] : null,
      prices ? ['model', 'Model', ''] : null,
      ['value', name.charAt(0).toUpperCase() + name.slice(1), ''],
      prices ? ['money', '$', '', `The model's price less the market's${feed.contractSize ? `, times ${feed.contractSize}` : ''}`, each] : null,
      gridHasTimes(feed) ? ['age', 'Age', 'age', 'How long before this grid was made the cell was calculated'] : null,
    ].filter(Boolean);
    const chosen = this.#sort && columns.some(([field]) => field === this.#sort.field) ? this.#sort : null;
    const sort = chosen || { field: measure === 'money' ? 'money' : 'value', order: 'size' };
    const lines = sortGridRows(gridRows(feed, shown.map((panel) => panel.key)), sort.field, sort.order);

    const head = el('tr');
    // A heading's longer wording ("a contract") is dropped on a narrow screen, where it would push its column out of the frame.
    for (const [field, label, side, title, long] of columns) {
      const on = sort.field === field;
      const how = !on ? '' : sort.order === 'size' ? 'largest first, either side' : sort.order === 'up' ? 'lowest first' : 'highest first';
      const button = el('button', {
        type: 'button', title: [title, on ? `Ordered by this column, ${how}` : 'Order by this column'].filter(Boolean).join('. '),
        'data-focus': `order-${field}`,
      }, label, long ? el('span', { class: 'long', text: long }) : null, on ? ` ${sort.order === 'up' ? '↑' : '↓'}` : null);
      button.addEventListener('click', () => {
        const text = field === 'panel' || field === 'column';
        const order = this.#sort?.field === field ? (this.#sort.order === 'down' ? 'up' : 'down') : on && sort.order === 'size' ? 'down' : text ? 'up' : 'down';
        this.#sort = { field, order };
        this.#render();
        this.#body.querySelector('th[aria-sort] button')?.focus();
      });
      const th = el('th', { scope: 'col', class: side }, button);
      if (on) th.setAttribute('aria-sort', sort.order === 'up' ? 'ascending' : 'descending');
      head.append(th);
    }

    const tone = (n) => (n > 0 ? 'buy' : n < 0 ? 'sell' : '');
    const body = el('tbody');
    for (const line of lines) {
      const panel = feed.panels.find((p) => p.key === line.panel);
      const key = `${line.panel}:${line.r}:${line.c}`;
      const cells = {
        panel: () => el('td', { class: 'l', text: line.label }),
        column: () => el('td', { class: 'l', title: longDate(line.column), text: shortDate(line.column) }),
        row: () => el('td', { text: String(line.row) }),
        market: () => el('td', { text: line.market === null ? '–' : price(line.market) }),
        model: () => el('td', { text: line.model === null ? '–' : price(line.model) }),
        value: () => el('td', { class: `${tone(line.value)}${measure === 'value' ? ' used' : ''}`, text: formatValue(line.value, feed.valueFormat, feed.valueUnit) }),
        money: () => el('td', { class: `${tone(line.money)}${measure === 'money' ? ' used' : ''}`, text: formatGap(line.money) }),
        age: () => el('td', { class: gridOld(line.age) ? 'age old' : 'age', title: line.asOf ? `Calculated ${formatAsOf(line.asOf)}` : undefined, text: formatAge(line.age) }),
      };
      const row = el('tr', { class: this.#isSelected(panel, line.r, line.c) ? 'on' : '' }, ...columns.map(([field]) => cells[field]()));
      row.addEventListener('click', (event) => this.#select(panel, line.r, line.c, event));
      row.addEventListener('mouseenter', () => this.#over(this.#detail(panel, line.row, line.r, line.c)));
      this.#topRows.set(key, row);
      body.append(row);
    }
    body.addEventListener('mouseleave', () => this.#over(this.#selectedDetail()));

    const save = el('button', { type: 'button', class: 'chip', text: 'Download as CSV', 'data-focus': 'csv' });
    save.addEventListener('click', () => {
      const text = gridSheet(feed, lines).map((line) => line.map(csvCell).join(',')).join('\n');
      const link = el('a', { href: URL.createObjectURL(new Blob([`${text}\n`], { type: 'text/csv' })), download: `${feed.symbol} heat map.csv` });
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    });
    const what = shown.length < feed.panels.length ? ` of ${shown[0].label.toLowerCase()}` : '';
    const order = sort.field === 'age' ? (sort.order === 'up' ? 'newest first' : 'oldest first')
      : sort.order === 'size' ? 'largest first' : sort.order === 'up' ? 'lowest first' : 'highest first';
    const sorted = columns.find(([field]) => field === sort.field);
    const by = `${sorted[1]}${sorted[4] || ''}`;
    this.#body.replaceChildren(
      el('div', { class: 'sheet', tabindex: '0', role: 'region', 'aria-label': `${feed.symbol} ${kindWords('grid')} as a table`, 'data-focus': 'sheet' },
        el('table', {}, el('thead', {}, head), body)),
      el('div', { class: 'tools' },
        el('span', { text: `${lines.length.toLocaleString('en-US')} ${lines.length === 1 ? 'line' : 'lines'}${what}, by ${by.toLowerCase()}, ${order}` }),
        el('span', { class: 'grow' }),
        save));
  }

  // One grid: a single panel with its row labels on the left, or two panels either side of shared row labels.
  #grid(panels, labels, ctx) {
    const feed = this.#feed;
    const compact = this.hasAttribute('compact');
    const mirror = panels.length === 2;
    const columns = feed.columns.length;
    const track = `repeat(${columns}, minmax(${compact ? 12 : mirror ? 22 : 26}px, 1fr))`;
    const starts = mirror ? [1, columns + 2] : [2];
    const labelColumn = mirror ? columns + 1 : 1;
    const headRows = mirror ? 2 : 1;
    const at = (node, row, column, span = 1) => {
      node.style.gridRow = String(row);
      node.style.gridColumn = span > 1 ? `${column} / span ${span}` : String(column);
      return node;
    };

    // The last price, when the rows are numbers and it falls among them.
    const numeric = labels.every((label) => typeof label === 'number');
    const place = numeric ? gridPlace(labels, feed.last) : null;
    const tagText = place !== null && !compact ? level(feed.last) : '';
    const tagColumn = starts[starts.length - 1] + columns;

    const grid = el('div', {
      class: mirror ? 'grid mirror' : 'grid', role: 'grid',
      'data-panels': JSON.stringify(panels.map((panel) => panel.key)),
      'aria-label': `${feed.symbol} ${panels.map((panel) => panel.label).join(' and ')}`,
    });
    grid.style.gridTemplateColumns = (mirror ? `${track} max-content ${track}` : `max-content ${track}`)
      + (tagText ? ` ${Math.round(tagText.length * 6.6 + 12)}px` : '');

    if (mirror) {
      grid.append(el('div', { role: 'row', style: 'display: contents' },
        ...panels.map((panel, b) => at(el('div', { class: 'ptitle', role: 'columnheader', 'aria-colspan': String(columns), text: panel.label }), 1, starts[b], columns))));
    }
    const heads = (b) => feed.columns.map((c, i) => at(el('div', {
      class: 'lab col', role: 'columnheader', title: longDate(c), 'aria-label': longDate(c), text: compact ? '' : shortDate(c),
    }), headRows, starts[b] + i));
    const corner = at(el('div', { class: 'lab corner', role: 'columnheader', text: feed.rowLabel || '' }), headRows, labelColumn);
    grid.append(el('div', { role: 'row', style: 'display: contents' },
      ...(mirror ? [...heads(0), corner, ...heads(1)] : [corner, ...heads(0)])));

    const cells = [];
    labels.forEach((label, line) => {
      const gridRow = headRows + 1 + line;
      const rowHead = at(el('div', { class: 'lab row', role: 'rowheader', text: String(label) }), gridRow, labelColumn);
      cells.push([]);
      const made = panels.map((panel, b) => {
        const r = panel.rows.findIndex((row) => sameRow(row, label));
        return feed.columns.map((_, c) => {
          const cell = at(this.#cell(panel, label, r, c, ctx), gridRow, starts[b] + c);
          const index = cells[line].length;
          cell.addEventListener('keydown', (event) => this.#move(event, cells, line, index));
          cells[line].push(cell);
          ctx.allCells.push(cell);
          return cell;
        });
      });
      grid.append(el('div', { role: 'row', style: 'display: contents' },
        ...(mirror ? [...made[0], rowHead, ...made[1]] : [rowHead, ...made[0]])));
    });

    if (place !== null) {
      const row = Math.min(labels.length - 1, Math.floor(place));
      const style = `--at: ${(place - row).toFixed(3)}`;
      for (const start of starts) {
        grid.append(at(el('div', { class: 'lastline', 'aria-hidden': 'true', style }, el('i')), headRows + 1 + row, start, columns));
      }
      if (tagText) grid.append(at(el('div', { class: 'lastline', 'aria-hidden': 'true', style }, el('span', { text: tagText })), headRows + 1 + row, tagColumn));
    }
    return grid;
  }

  #cell(panel, label, r, c, ctx) {
    const feed = this.#feed;
    const value = r < 0 ? null : panel.values[r][c];
    const size = r < 0 ? null : gridMeasure(feed, panel, r, c, ctx.measure);
    const detail = this.#detail(panel, label, r, c);
    const cell = el('button', { type: 'button', class: 'cell', role: 'gridcell', 'aria-label': detail.text, tabindex: '-1' });
    if (value === null) {
      cell.classList.add('none');
    } else if (size) {
      const strength = FAINTEST + (STRONGEST - FAINTEST) * Math.min(1, Math.abs(size) / ctx.scale.full);
      cell.style.background = `rgba(var(${size > 0 ? '--_up-rgb' : '--_down-rgb'}), ${strength.toFixed(2)})`;
    } else if (size === 0) {
      cell.classList.add('zero');
    }
    const key = `${panel.key}:${r}:${c}`;
    const rank = ctx.ranks.get(key);
    if (rank) {
      cell.classList.add('top');
      cell.append(el('span', { class: 'rank', text: String(rank) }));
    }
    const age = ctx.timed && r >= 0 && value !== null ? gridAge(feed, panel, r, c) : null;
    if (gridOld(age)) cell.classList.add('old');
    if (ctx.aged) {
      if (age !== null) cell.append(el('span', { class: 'num', text: shortAge(age) }));
    } else if (isNumber(size)) {
      cell.append(el('span', { class: 'num', text: this.#short(size, ctx.measure) }));
    }
    const selected = this.#selected;
    cell.setAttribute('aria-pressed', String(Boolean(selected && selected.key === panel.key && selected.r === r && selected.c === c)));
    this.#info.set(cell, { panel, label, column: feed.columns[c], r, c, value, detail });
    if (r >= 0) this.#cells.set(key, cell);
    cell.addEventListener('mouseenter', () => this.#over(detail));
    cell.addEventListener('focus', () => {
      if (this.#restoring) return;
      // Focus from the keys puts the small panel beside the cell. A click's focus leaves it at the pointer.
      const keys = fromKeys(cell);
      if (keys) this.#show(detail);
      else this.#over(detail);
      if (keys && this.#still()) {
        const box = cell.getBoundingClientRect();
        this.#tipAt(detail, box.left + box.width / 2, box.top + box.height / 2, key);
      }
    });
    cell.addEventListener('blur', () => { if (this.#tipKey === key) this.#tipOff(); });
    cell.addEventListener('click', (event) => {
      if (performance.now() - this.#slidAt <= 400) return;
      if (this.#byFinger(event)) this.#tapped(cell, event);
      else if (value !== null) this.#select(panel, r, c, event);
    });
    return cell;
  }

  // A size as it is written in a cell: no sign (the colour says which side), and as few figures as will do.
  #short(size, measure) {
    const abs = Math.abs(size);
    if (measure === 'money') return `$${abs.toFixed(abs < 10 ? 1 : 0)}`;
    if (this.#feed.valueFormat === 'number') return abs.toLocaleString('en-US', { maximumFractionDigits: abs < 10 ? 1 : 0 });
    return `${Math.round(abs * 100)}%`;
  }

  // A card has one line for at most seven labels. Keep each column's accessible name
  // and title even when its visible label has to give way to the next one.
  #compactHeads(grid, heads) {
    const every = Math.ceil(heads.length / 7);
    const mid = Math.floor(heads.length / 2);
    // The selected cell's date and the #1's are always written, each in place of the evenly spaced one nearest it.
    // When the two would touch, the reader's own choice is written, and the date the #1 took the place of comes back
    // if it has room.
    const kept = new Set([this.#selected?.c, this.#first(this.#shown(), this.#measure())?.top.c].filter((c) => heads[c]));
    const picked = new Set();
    const taken = new Map(); // an evenly spaced column -> the kept one in its place
    for (let i = 0; i < heads.length; i += every) picked.add(i);
    for (const c of kept) {
      if (picked.has(c)) continue;
      const near = [...picked].filter((i) => !kept.has(i)).sort((a, b) => Math.abs(a - c) - Math.abs(b - c))[0];
      picked.delete(near);
      picked.add(c);
      taken.set(near, c);
    }
    for (const head of heads) head.replaceChildren();
    const date = (i) => {
      const label = el('span', { text: shortDate(this.#feed.columns[i]) });
      heads[i].replaceChildren(label);
      return { label, column: i };
    };
    const labels = [...picked].sort((a, b) => a - b).map(date);
    const bounds = grid.getBoundingClientRect();
    if (!bounds.width || !heads.length) return;
    // The dates given up are measured too, for when the kept one in their place gives way.
    labels.push(...[...taken.keys()].map(date));
    labels.sort((a, b) => a.column - b.column);
    const corner = document.createRange();
    corner.selectNodeContents(grid.querySelector('.corner'));
    const left = Math.max(bounds.left, corner.getBoundingClientRect().right + 1);
    // Allow a small nudge near the edges. Never put a date over the wrong column. A date that is kept and needs
    // more starts at its column's left edge instead, or ends at the room's right edge, still over its own column.
    const boxes = labels.map(({ label, column }) => {
      const rect = label.getBoundingClientRect();
      const head = label.parentElement.getBoundingClientRect();
      const at = (want) => Math.min(Math.max(want, left), bounds.right - rect.width);
      let x = at(rect.left);
      let fits = Math.abs(x - rect.left) <= head.width / 4;
      if (!fits && kept.has(column)) {
        x = at(head.left);
        fits = x <= head.left && x + rect.width >= head.right;
      }
      return { label, column, x, end: x + rect.width, offset: x - head.left, fits: fits && x >= left };
    });
    const fitting = boxes.filter((box) => box.fits);
    // Which dates are written, first to last: the kept ones in their order, the first and the last, then the rest
    // from the left. A date that would touch one already written gives way. A date given up stays out while the
    // kept one in its place is written.
    const written = [];
    const write = (box) => {
      if (box && written.every((one) => box.end + 1 <= one.x || one.end + 1 <= box.x)) written.push(box);
    };
    for (const c of kept) write(fitting.find((box) => box.column === c));
    const open = fitting.filter((box) => !written.some((one) => one.column === taken.get(box.column)));
    const last = open.at(-1);
    for (const box of new Set([open[0], last, ...open])) write(box);
    boxes.forEach(({ label, offset }, i) => {
      if (written.includes(boxes[i])) label.style.left = `${offset}px`;
      else label.remove();
    });
    // For an unusually long series of names, keep one centered, ellipsized cue.
    if (!last) {
      const cue = el('span', { text: shortDate(this.#feed.columns[mid]) });
      cue.style.maxWidth = `${100 * (2 * Math.min(mid, heads.length - 1 - mid) + 1)}%`;
      heads[mid].replaceChildren(cue);
    }
  }

  // The headings over the columns, in the room a column has: in full, or the day under its month. Read off
  // the page and not worked out, since the width of a column depends on the layout the map ended up in.
  #heads() {
    if (!this.#feed) return;
    const columns = this.#feed.columns;
    this.#body.querySelectorAll('.grid').forEach((grid) => {
      const heads = [...grid.querySelectorAll('.lab.col')];
      if (this.hasAttribute('compact')) return this.#compactHeads(grid, heads);
      const cell = grid.querySelector('.cell');
      const room = cell ? cell.getBoundingClientRect().width : 0;
      if (!heads.length || !room) return;
      const written = gridHeads(columns, room + 2, (parseFloat(getComputedStyle(heads[0]).fontSize) || 12) * 0.55);
      const stack = written.some((head) => head.over);
      grid.classList.toggle('stack', stack);
      heads.forEach((head, i) => {
        const { over, text } = written[i % columns.length];
        head.replaceChildren(...(stack ? [el('span', { class: 'over', text: over }), el('span', { text })] : [text]));
      });
    });
  }

  // Cells hold their number where there is room for it.
  #roomy() {
    this.#heads();
    const cell = this.#body.querySelector('.cell');
    const roomy = !this.hasAttribute('compact') && Boolean(cell) && cell.getBoundingClientRect().width >= ROOM_FOR_NUMBER;
    const aged = this.#aged();
    this.#body.querySelectorAll('.grid').forEach((grid) => {
      grid.classList.toggle('roomy', roomy);
      grid.classList.toggle('ages', aged);
    });
  }

  // The element changed size: two panels become one map or part again, and the numbers come and go.
  #sized() {
    this.#topsRoom();
    if (!this.#feed || !this.#body.querySelector('.grid')) return;
    const width = this.#body.clientWidth;
    // A little slack, so that a scroll bar coming and going does not flip the layout back and forth.
    const fits = this.#mirrored ? width >= this.#need : width >= this.#need + 16;
    if (this.#mirrorable && width && fits !== this.#mirrored) this.#render();
    else this.#roomy();
    this.#lastKept();
    // A phone turned: the cells are elsewhere, in the map and in the window, and a finger's panel takes its side anew.
    if (!this.#tipPoint) this.#tipAgain(this.#tipKey, width !== this.#wide);
    this.#wide = width;
  }

  // The largest gaps of each panel on screen, as a table a panel. Choosing a row selects its cell.
  #topLists(shown, tops, measure) {
    const feed = this.#feed;
    this.#topRows.clear();
    this.#tops.replaceChildren();
    const each = feed.contractSize ? ' a contract' : '';
    const timed = gridHasTimes(feed);
    // The unit is said once, in the heading, and each line holds its number alone: "+1.39 vol pts" on every line is
    // wider than a phone has room for, and it cut the money column beside it.
    const valueHead = valueHeading(feed);
    for (const panel of shown) {
      const list = tops[panel.key];
      if (!list?.length) continue;
      const head = el('tr', {},
        el('th', { class: 'l', text: '#' }),
        el('th', { class: 'l', text: feed.columnLabel || 'Column' }),
        el('th', { text: feed.rowLabel || 'Row' }),
        el('th', { text: 'Market' }),
        el('th', { class: 'model', text: 'Model' }),
        el('th', { class: 'measure', text: valueHead }),
        el('th', { class: 'money', text: `$${each}`, title: `The model's price less the market's${feed.contractSize ? `, times ${feed.contractSize}` : ''}` }),
        timed ? el('th', { class: 'age', text: 'Age', title: 'How long before this grid was made the cell was calculated' }) : null);
      const body = el('tbody');
      list.forEach((top, i) => {
        const key = `${panel.key}:${top.r}:${top.c}`;
        const detail = this.#detail(panel, panel.rows[top.r], top.r, top.c);
        const value = panel.values[top.r][top.c];
        const money = gridMoney(feed, panel, top.r, top.c);
        const age = gridAge(feed, panel, top.r, top.c);
        const stamp = panel.asOf?.[top.r]?.[top.c];
        const tone = (n) => (n > 0 ? 'buy' : n < 0 ? 'sell' : '');
        // Its key is the cell's, by its labels, and its place is its line in this panel's list.
        const pick = el('button', {
          type: 'button', text: String(i + 1), 'aria-label': `${i + 1}: ${detail.text}`,
          'data-focus': JSON.stringify(['top', panel.key, String(panel.rows[top.r]), feed.columns[top.c]]),
          'data-focus-near': JSON.stringify(['top', panel.key, i]),
        });
        // A finger's panel lies over other lines. It goes when the focus leaves its line's button for another part, or
        // comes to another line's, which it may cover. A finger elsewhere on the line, or a map drawn again, moves the
        // focus to no other part.
        pick.addEventListener('blur', (event) => { if (event.relatedTarget && this.#tipKey === key && !this.#tipPoint) this.#tipOff(); });
        pick.addEventListener('focus', () => { if (this.#tipByRow && this.#tipKey !== key && !this.#restoring) this.#tipOff(); });
        const row = el('tr', { class: this.#isSelected(panel, top.r, top.c) ? 'on' : '' },
          el('td', { class: 'l' }, pick),
          el('td', { class: 'l', title: longDate(feed.columns[top.c]), text: shortDate(feed.columns[top.c]) }),
          el('td', { text: String(panel.rows[top.r]) }),
          el('td', { text: price(panel.market[top.r][top.c]) }),
          el('td', { class: 'model', text: price(panel.model[top.r][top.c]) }),
          el('td', { class: `measure ${tone(value)}${measure === 'value' ? ' used' : ''}`, text: formatValue(value, feed.valueFormat) }),
          el('td', { class: `money ${tone(money)}${measure === 'money' ? ' used' : ''}`, text: formatGap(money) }),
          timed ? el('td', { class: gridOld(age) ? 'age old' : 'age', title: stamp ? `Calculated ${formatAsOf(stamp)}` : undefined, text: formatAge(age) }) : null);
        row.addEventListener('click', (event) => {
          const finger = this.#byFinger(event), cell = this.#cells.get(key);
          if (finger && cell && this.#still()) {
            this.#tapped(cell, event, row);
            return;
          }
          if (this.#tipKey && !this.#tipPoint) this.#tipOff(); // a finger's, when a mouse now chooses
          this.#select(panel, top.r, top.c, event);
        });
        row.addEventListener('mouseenter', () => {
          this.#cool();
          this.#hot = this.#cells.get(key) || null;
          this.#hot?.classList.add('hot');
          this.#over(detail);
        });
        row.addEventListener('mouseleave', () => {
          this.#cool();
          this.#over(this.#selectedDetail());
        });
        this.#topRows.set(key, row);
        this.#lines.add(row);
        body.append(row);
      });
      const by = measure === 'money' ? `by $${each}` : `by ${feed.valueName || 'gap'}`;
      this.#tops.append(el('div', { class: measure === 'money' ? 'by-money' : '' },
        el('h3', {}, `Top ${list.length} ${panel.label.toLowerCase()} `, el('span', { text: by })),
        el('div', { class: 'scroll' }, el('table', {}, el('thead', {}, head), body))));
    }
    this.#topsRoom();
    // A web font of the page that comes in after the lists are drawn has wider words: they are measured again then.
    document.fonts?.ready?.then(() => this.#topsRoom());
  }

  // A sum is shown whole or not at all. Each list is measured with every column it has by its rules. One whose table
  // is still wider than the list is marked "short", and measured again: still too wide, it is "shorter". The rules then
  // leave a measure out of it, and the model's price. Measured anew each time, so a list that gets its room back shows
  // them again.
  #topsRoom() {
    for (const list of this.#tops.children) {
      list.classList.remove('short', 'shorter');
      const frame = list.querySelector('.scroll'), table = list.querySelector('table');
      if (!frame || !table) continue;
      for (const mark of ['short', 'shorter']) {
        if (!(table.offsetWidth > frame.clientWidth)) break;
        list.classList.add(mark);
      }
    }
  }

  // Under the map: what the two colours mean, what the strongest colour stands for, and the marks.
  #legend(legend, scale, measure, count, shared, tabled = false, timed = false) {
    const feed = this.#feed;
    const source = el('span', { class: 'source' });
    sourceLine(source, this, [{ is: 'provider', text: this.#providerName }, { lead: 'as of ', value: feed.asOf ? formatAsOf(feed.asOf) : '' }]);
    this.#lastNumber = null;
    if (tabled) {
      // A table has no strengths of colour: the two colours of its figures are all there is to explain.
      this.#foot.replaceChildren(
        el('span', {}, el('span', { class: 'swatch buy' }), legend.positive),
        el('span', {}, el('span', { class: 'swatch sell' }), legend.negative),
        el('span', { class: 'grow' }), source);
      return;
    }
    const ramp = (rgb, label, steps) => el('span', { class: 'ramp' },
      ...steps.map((step) => el('span', { class: 'swatch', style: `background: rgba(var(${rgb}), ${(FAINTEST + (STRONGEST - FAINTEST) * step).toFixed(2)})` })), label);
    const strongest = measure === 'money'
      ? `$${scale.full.toLocaleString('en-US')}${feed.contractSize ? ' a contract' : ''}`
      : formatValue(scale.full, feed.valueFormat, feed.valueUnit).replace(/^\+/, '');
    const more = scale.largest > scale.full ? ' or more' : '';
    const parts = [
      ramp('--_up-rgb', legend.positive, [1, 0.6, 0.25]),
      ramp('--_down-rgb', legend.negative, [0.25, 0.6, 1]),
    ];
    if (scale.largest > 0) {
      parts.push(el('span', { class: 'full', title: 'The same strength of colour is the same size in every panel and in both colours' },
        'Strongest colour: ', el('span', { class: 'v', text: strongest }), more || null));
    }
    if (!this.hasAttribute('compact')) {
      const empty = feed.panels.some((panel) => panel.values.some((line) => line.includes(null)))
        || this.#body.querySelector('.cell.none');
      if (empty) parts.push(el('span', {}, el('span', { class: 'key dot' }), 'no value'));
      // The last price is written once in sight: on the map, at the right end of its dashed line, on every panel. The
      // key says what the dashed line is. That tag is not read by a screen reader, so the number stays here for one.
      // Where a map scrolls in its frame the tag can be out of it, so the key then has the number in sight (#lastKept).
      if (shared && gridPlace(shared, feed.last) !== null) {
        this.#lastNumber = el('span', { class: 'sr', text: ` ${level(feed.last)}` });
        parts.push(el('span', {}, el('span', { class: 'key dash' }), 'last price', this.#lastNumber));
      }
      if (count) parts.push(el('span', {}, el('span', { class: 'key box' }), `top ${count}`));
      if (timed) parts.push(el('span', { title: 'Calculated more than an hour before this grid was made' }, el('span', { class: 'key corner' }), 'over 1h old'));
    }
    this.#foot.replaceChildren(...parts, el('span', { class: 'grow' }), source);
    this.#lastKept();
  }

  // The last price's number is in sight once, on the map. A map that is wider or taller than its frame scrolls inside it,
  // and its tag, at the right end of the dashed line, can then be outside the frame: on a phone, a grid of sixteen
  // expiries has every panel's tag there. So while any map scrolls in its frame the key says the number in sight, as it
  // did before, and no reader is left without it. Read off the page and not worked out, as the room for the cells'
  // numbers is, and read again when the card changes size. It does not follow the reader's scrolling: the key holds still.
  #lastKept() {
    if (!this.#lastNumber) return;
    const scrolls = [...this.#body.querySelectorAll('.wrap')]
      .some((frame) => frame.scrollWidth > frame.clientWidth || frame.scrollHeight > frame.clientHeight);
    this.#lastNumber.className = scrolls ? '' : 'sr';
  }

  /**
   * The detail for one cell, in parts, so it can be laid out in the title line and in the floating bar:
   *   name    "SPY 390 call, Jan 5"
   *   tone    "buy" or "sell" (the colour of the cell), or "" for none
   *   label   what that colour means, from the feed's legend
   *   value   "gap -98%"
   *   money   "-$25 a contract", when the feed gives both prices
   *   prices  "market $0.26, model $0.01", when the feed gives them
   *   age     "12m old", when the feed says when the cell was calculated; `old` is true past an hour
   *   text    all of it on one line
   */
  #detail(panel, rowLabel, r, c) {
    const feed = this.#feed;
    const detail = { name: gridCellName(feed, panel, rowLabel, c), tone: '', label: '', value: '', money: '', prices: '', age: '', old: false };
    const value = r < 0 ? null : panel.values[r][c];
    if (value === null) {
      detail.label = 'No value';
    } else {
      const legend = feed.legend || DEFAULT_LEGEND;
      // The colour follows the measure in use, as the cell's does.
      const size = gridMeasure(feed, panel, r, c, this.#measure()) ?? value;
      detail.tone = size > 0 ? 'buy' : size < 0 ? 'sell' : '';
      detail.label = size > 0 ? legend.positive : size < 0 ? legend.negative : 'Neutral';
      detail.value = `${feed.valueName || 'gap'} ${formatValue(value, feed.valueFormat, feed.valueUnit)}`;
      const market = panel.market?.[r]?.[c];
      const model = panel.model?.[r]?.[c];
      if (isNumber(market) && isNumber(model)) {
        detail.money = `${formatGap(gridMoney(feed, panel, r, c))}${feed.contractSize ? ' a contract' : ''}`;
        detail.prices = `market ${price(market)}, model ${price(model)}`;
      }
      const age = this.hasAttribute('compact') ? null : gridAge(feed, panel, r, c);
      if (age !== null) {
        detail.age = `${formatAge(age)} old`;
        detail.old = gridOld(age);
      }
    }
    detail.text = [detail.name, detail.label, detail.value, detail.money, detail.prices, detail.age].filter(Boolean).join(' · ');
    return detail;
  }

  // Put a detail in the title line and in the bar that a narrow screen pins to the top of the window.
  // With no detail the title line reads the largest gap on screen; the pinned bar is for a chosen cell only.
  // On the symbol page the title line reads the largest gap and nothing else, so it keeps its height and the map
  // under it holds still: a cell's details are in the small panel, beside the pointer or over the cell a finger tapped.
  // `passing` says that a mouse over the map put the detail up. With no cell chosen the bar then goes as the mouse does,
  // and a page that slides under a mouse at rest does both. Its button is no stop for Tab then: it would take a
  // Shift+Tab from the control before it, and the keyboard would be nowhere once the bar has gone. Escape closes it.
  #show(detail, { passing = false } = {}) {
    const line = this.#still() ? null : detail;
    // One thick ring stands on the map at a time: the chosen cell's, or the largest one's while no cell on it is chosen.
    this.#peak?.classList.toggle('peak', !line && !this.#cells.has(this.#chosenKey()));
    const read = line || this.#largest;
    this.#read.classList.toggle('idle', !read);
    if (read) {
      this.#read.replaceChildren(...this.#words(read, Boolean(line)));
      this.#read.title = read.text;
    } else {
      this.#read.textContent = prompt();
      this.#read.removeAttribute('title');
    }
    if (detail) this.#floatText.replaceChildren(...detailParts(detail));
    this.#float.classList.toggle('on', Boolean(detail));
    this.#close.tabIndex = passing && !this.#selected ? -1 : 0;
  }

  // What is passed over is told only where something hovers. A browser sends a finger's tap the mouse's events too, and
  // sends them before the click: a line written then could grow and move what is under it, so that the click fell on
  // the cell above the one tapped, or on none.
  #over(detail) {
    if (this.#pointer !== 'touch') this.#show(detail, { passing: true });
  }

  // The symbol page's map holds still, whatever points at it.
  #still() {
    return this.hasAttribute('data-symbol-panel');
  }

  // Whether a finger chose. A click names its pointer, but not every browser's can be believed: Safari on a phone calls
  // the click of a finger's tap a mouse's, and an older one names none. A mouse, like a finger, comes over the card and
  // presses before it clicks, so of these two what came last is asked. On a screen that cannot hover, a pen, the keys
  // and a screen reader choose as a finger does: no pointer rests there.
  #byFinger(event) {
    const named = event?.pointerType;
    const pointer = typeof named !== 'string' || named === 'mouse' ? this.#pointer : named;
    return pointer === 'touch' || (pointer !== 'mouse' && !canHover());
  }

  // Where the map holds still, the small panel follows a pointer that hovers over the cells: a mouse or a pen. Off
  // the cells it goes. A finger's is put up by its tap (#tapped).
  #follow(event) {
    if (event.pointerType === 'touch' || !this.#still()) return;
    const cell = event.target?.closest?.('.cell');
    const info = cell ? this.#info.get(cell) : null;
    if (info) this.#tipAt(info.detail, event.clientX, event.clientY, `${info.panel.key}:${info.r}:${info.c}`);
    else this.#tipOff();
  }

  // The small panel with a cell's details, below and to the right of a point, or on the other side of it where the
  // window ends there.
  #tipAt(detail, x, y, key, fresh = false) {
    this.#tip.style.maxWidth = '';
    const { width, height, wide, high } = this.#tipSays(this.#root, detail, key, [x, y], fresh);
    const left = wide && x + TIP_GAP + width > wide - TIP_EDGE ? Math.max(TIP_EDGE, x - TIP_GAP - width) : x + TIP_GAP;
    const top = high && y + TIP_GAP + height > high - TIP_EDGE ? Math.max(TIP_EDGE, y - TIP_GAP - height) : y + TIP_GAP;
    this.#tipTo(left, top);
  }

  // The same panel for a finger: over the cell it tapped, where the hand does not cover it, and as near its middle as
  // the card's two sides let it be. The row between them stays in reach, for a finger that hit the wrong one. Under the
  // cell where there is no room over it in the window, or where what the page keeps at the window's top would cover it,
  // as the symbol page's strip would. A map drawn again keeps it on the side it is on. Given a line of a top list, it is
  // put by that line in the same way, the next line free between them, and it covers each other line whole or not at all.
  // Over a cell of the map's first rows it comes closer to the cell rather than cover the card's own buttons, and goes
  // under the cell where that is not enough.
  #tipOver(cell, again = false, row = null) {
    const { panel, r, c, detail } = this.#info.get(cell);
    const home = row ? this.#tops : cell.closest('.panels'), card = this.getBoundingClientRect();
    this.#tipByRow = Boolean(row);
    this.#tip.style.maxWidth = `${Math.min(TIP_WIDEST, card.width)}px`;
    const { width, height } = this.#tipSays(home, detail, `${panel.key}:${r}:${c}`, null, again);
    const box = (row || cell).getBoundingClientRect();
    const middle = box.left + (box.width - width) / 2;
    const left = Math.max(card.left, Math.min(middle, card.right - width));
    const lift = box.height + TIP_LIFT;
    const buttons = this.#opts.getBoundingClientRect();
    const clear = buttons.height ? buttons.bottom + TIP_NEAR : -Infinity;
    const nearest = box.top - TIP_NEAR - height;
    let over = Math.max(box.top - lift - height, Math.min(clear, nearest)), under = box.bottom + lift;
    let tall = null; // by a line: how high it is over it, and under it
    if (row) {
      const parts = [...home.querySelectorAll('tr, h3')].map((part) => part.getBoundingClientRect())
        .filter((part) => part.height && part.left < left + width && part.right > left);
      // An edge that would cut a line, or a heading, goes on to its far side.
      const edge = (y, side) => parts.find((part) => part.top < y - 1 && part.bottom > y + 1)?.[side] ?? y;
      const foot = edge(box.top - box.height, 'top');
      over = edge(foot - height, 'top');
      under = edge(box.bottom + box.height, 'bottom');
      tall = [foot - over, edge(under + height, 'bottom') - under];
    }
    if (!again) {
      this.#tip.hidden = true; // for the one question: what is there without it?
      const there = this.getRootNode().elementFromPoint?.(left + width / 2, over) ?? this;
      this.#tip.hidden = false;
      this.#tipUnder = over < TIP_EDGE || (row ? over : nearest) < clear || there !== this;
    }
    const from = home.getBoundingClientRect();
    this.#tipTo(left - from.left, (this.#tipUnder ? under : over) - from.top);
    if (tall) this.#tip.style.minHeight = `${Math.round(tall[Number(this.#tipUnder)])}px`;
  }

  // The panel's words, and its size: measured where the window does not squeeze it, since by the window's edge it would
  // wrap, and seem narrower than it is. `home` is what it lies in, and `point` what it is put beside: none for a finger's.
  #tipSays(home, detail, key, point, fresh) {
    const tip = this.#tip;
    this.#tipIn(home);
    if (fresh || key !== this.#tipKey || tip.hidden) tip.replaceChildren(...detailParts(detail));
    this.#tipKey = key;
    this.#tipPoint = point;
    tip.classList.toggle('tapped', !point);
    tip.hidden = false;
    tip.style.minHeight = '';
    this.#tipTo(0, 0);
    const { width, height } = tip.getBoundingClientRect();
    // The window as the page has it, without its scroll bars: a panel that reached their edge would go under them.
    const { clientWidth, clientHeight } = document.documentElement;
    return { width, height, wide: clientWidth || globalThis.innerWidth || 0, high: clientHeight || globalThis.innerHeight || 0 };
  }

  #tipTo(left, top) {
    this.#tip.style.left = `${Math.round(left)}px`;
    this.#tip.style.top = `${Math.round(top)}px`;
    markLineEnds(this.#tip);
  }

  #tipIn(home) {
    if (this.#tip.parentNode !== home) home.append(this.#tip);
  }

  #tipOff() {
    this.#tipIn(this.#root);
    this.#tipKey = '';
    this.#tipByRow = false;
    this.#tip.hidden = true;
    this.#tip.replaceChildren();
  }

  // A map drawn again: the panel reads the cell as it is now, beside the same point under a resting pointer, or at the
  // cell a finger tapped, wherever in the map that is now. A cell that is gone takes its panel with it.
  #tipAgain(key = this.#tipKey, turned = false, byRow = this.#tipByRow) {
    if (!key) return;
    const cell = this.#cells.get(key);
    const info = this.#info.get(cell);
    const row = byRow ? this.#topRows.get(key) : null;
    if (!info || (byRow && !row)) this.#tipOff();
    else if (this.#tipPoint) this.#tipAt(info.detail, ...this.#tipPoint, key, true);
    else this.#tipOver(cell, !turned, row);
  }

  // Whether the reader sees the middle of a part of this card: in the window, and under nothing the page keeps over it.
  #inSight(part) {
    if (!this.#root.elementFromPoint) return true;
    const { left, top, width, height } = part.getBoundingClientRect();
    return part.contains(this.#root.elementFromPoint(left + width / 2, top + height / 2) ?? null);
  }

  #selectedDetail() {
    const selected = this.#selected;
    const panel = selected && this.#feed?.panels.find((p) => p.key === selected.key);
    return panel ? this.#detail(panel, panel.rows[selected.r], selected.r, selected.c) : null;
  }

  // The chosen cell's key among the cells on screen, or none.
  #chosenKey() {
    const selected = this.#selected;
    return selected ? `${selected.key}:${selected.r}:${selected.c}` : '';
  }

  #isSelected(panel, r, c) {
    const selected = this.#selected;
    return Boolean(selected && selected.key === panel.key && selected.r === r && selected.c === c);
  }

  // Show which cell is selected, on the map and in the top lists.
  #mark() {
    const key = this.#chosenKey();
    this.#root.querySelectorAll('.cell[aria-pressed="true"]').forEach((cell) => cell.setAttribute('aria-pressed', 'false'));
    this.#cells.get(key)?.setAttribute('aria-pressed', 'true');
    this.#topRows.forEach((row, rowKey) => row.classList.toggle('on', rowKey === key));
    // A card writes the selected cell's date over its column.
    if (this.hasAttribute('compact')) this.#heads();
  }

  // A finger tapped a cell. Where the map holds still its panel goes up, and the next tap on the cell puts it away and
  // lets go of the cell; one that was put away before comes back first. Elsewhere the line reads the cell. A cell with
  // no value is told, and not chosen. A press that no pointer made, by the keys or by a screen reader, lets go of a
  // chosen cell at once: nothing would say that its panel came back.
  // A tap on a line of a top list is a tap on its cell, and the panel goes up where the reader is: over the cell while
  // that is in sight, and else by the line. One left up out of sight is put up anew, and not put away unseen.
  #tapped(cell, event, row = null) {
    const pointed = event.detail !== 0; // no clicks counted: no pointer made it
    const { panel, r, c, value, detail } = this.#info.get(cell);
    const still = this.#still();
    const up = still && this.#tipKey === `${panel.key}:${r}:${c}` && (!(row || this.#tipByRow) || this.#inSight(this.#tip));
    const chosen = this.#isSelected(panel, r, c);
    if (value === null) this.#show(detail);
    else if (!still || up || !chosen || !pointed) this.#select(panel, r, c, event);
    if (!still) return;
    if (!up && (pointed || !chosen)) {
      if (row) this.#tipOff(); // it may lie over the cell that is looked for
      this.#tipOver(cell, false, row && !this.#inSight(cell) ? row : null);
    } else if (chosen || value === null) this.#tipOff();
  }

  #select(panel, r, c, event) {
    const feed = this.#feed;
    const again = this.#isSelected(panel, r, c);
    this.#selected = again ? null : { key: panel.key, r, c };
    this.#mark();
    // After a second click only the resting pointer keeps the detail up. A key's click counts zero,
    // even when the last pointer was a mouse, so leave Close in reach of the keys then.
    const hide = again && this.#byFinger(event);
    const passing = again && !hide && Boolean(event.detail ?? event.pointerType);
    this.#show(hide ? null : this.#detail(panel, panel.rows[r], r, c), { passing });
    if (again) return;
    this.dispatchEvent(new CustomEvent('ss-select', {
      bubbles: true,
      composed: true,
      detail: {
        symbol: feed.symbol, panel: panel.key, row: panel.rows[r], column: feed.columns[c],
        value: panel.values[r][c], market: panel.market?.[r]?.[c] ?? null, model: panel.model?.[r]?.[c] ?? null,
        money: gridMoney(feed, panel, r, c),
      },
    }));
  }

  #clear() {
    this.#selected = null;
    this.#mark();
    this.#show(null);
  }

  // A finger sliding across the cells shows each one's detail as it passes, and selects the cell it lifts from. It slides
  // once it has gone a little way sideways. No finger holds quite still in a tap, and words written for that could move
  // the cell from under it before its click; up or down, it scrolls the page. Not on the symbol page: a slide there is
  // the page's too.
  #slide(event) {
    if (event.pointerType !== 'touch' || this.#still()) return;
    if (!this.#slides && Math.abs(event.clientX - this.#from) < SLIDE) return;
    this.#slides = true;
    const cell = this.#root.elementFromPoint(event.clientX, event.clientY);
    const info = this.#info.get(cell);
    if (!info || cell === this.#hot) return;
    this.#cool();
    this.#hot = cell;
    cell.classList.add('hot');
    this.#show(info.detail);
  }

  #slideEnd(event) {
    const cell = this.#slides ? this.#hot : null; // a tap on a line of the top list leaves its cell lit: no slide
    this.#cool();
    if (event.pointerType !== 'touch' || !cell) return;
    const info = this.#info.get(cell);
    this.#slidAt = performance.now(); // the tap that may follow belongs to this slide
    if (info.value === null) {
      this.#show(this.#selectedDetail());
    } else if (cell.getAttribute('aria-pressed') !== 'true') {
      this.#select(info.panel, info.r, info.c, event);
    }
  }

  #cool() {
    this.#hot?.classList.remove('hot');
    this.#hot = null;
  }

  // Arrow keys move between cells; only one cell is in the tab order at a time.
  #move(event, cells, line, c) {
    const step = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[event.key];
    if (!step) return;
    const next = cells[line + step[0]]?.[c + step[1]];
    if (!next) return;
    event.preventDefault();
    cells[line][c].tabIndex = -1;
    next.tabIndex = 0;
    next.focus();
  }
}

if (!customElements.get('signal-heatmap')) customElements.define('signal-heatmap', SignalHeatmap);
