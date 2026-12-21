// The one set of drawings the Providers page and the Symbols page use: a small icon and a larger preview of each
// kind of view.
//
// The provider picker shows the small icon beside each provider (src/signal-provider-picker.js). The view strip
// shows the preview on each tile, and the small icon where there is little room (src/signal-view-strip.js). The
// two are one drawing at two sizes: the icon is its preview with the detail taken out, so a reader who has seen
// one knows the other. Runs in the browser, and in Node for the lists alone.
//
// Each drawing is a few paths, drawn as lines. A path may carry marks:
//   wash, soft, mid, full   also filled: barely, lightly, half, nearly solid
//   bare    not drawn as a line: a fill alone
//   faint   a thin dashed line: a zero line, a limit
//   heavy   a thicker line: a heading, the bars of a list
//   thin    a thinner line: the cells of a table, a candle's wick
//   pill    a short thick line with round ends: a figure's coloured background in a list
//   dim     fainter: the lower rows of a list
// A small icon is one colour, that of the text round it: at its size more colours are mud. A preview is a small
// picture of its card and has the card's own colours, by each path's `tone` (see PREVIEWS).

/** The box every small icon is drawn in. */
export const ICON_BOX = '0 0 24 24';
/** The box every preview is drawn in. */
export const PREVIEW_BOX = '0 0 96 48';

/**
 * The small icons. One for each kind of view, by its key (src/kinds.js), for a desk's own notes, and for the
 * Symbols page's own card of where two models differ:
 *   ranked     the bars of a list, longest first        grid       a table's cells, some filled
 *   contracts  two lines that run together              profile    a curve that dips under a zero line and rises over it
 *   zones      a cone that opens to the right           moves      a price, then the band it is expected in
 *   trades     steps that climb                         health     a pulse
 *   notes      a heading and lines of writing           desk       a pencil
 *   differ     one line that parts in two, and the gap between the two measured
 * and five that are no view: `spread` (a jumpy line over a calm one) and `flow` (bars each way from a line), two
 * kinds of signal a provider can say it publishes, `feed` (a plug) for a feed the reader added, `add` for the
 * row that adds one, and `other` for a kind with no drawing of its own.
 */
export const ICONS = {
  ranked: [{ d: 'M4.5 7h.5M4.5 12h.5M4.5 17h.5M9 7h11M9 12h8M9 17h5', heavy: true }],
  grid: [
    { d: 'M4 4h7v7H4ZM13 13h7v7h-7Z', soft: true, bare: true },
    { d: 'M4 4h7v7H4ZM13 4h7v7h-7ZM4 13h7v7H4ZM13 13h7v7h-7Z' },
  ],
  contracts: [{ d: 'M3 8l5 2 5-3 5 3 3-2M3 17l5-1 5 2 5-3 3 1' }],
  profile: [
    { d: 'M3 12h18', faint: true },
    { d: 'M3 12.5c2.5 0 3.5 5.5 6 5.5 2.8 0 3-12 6-12 2.6 0 3.5 6 6 6' },
  ],
  zones: [
    { d: 'M4 12 20 5v14Z' },
    { d: 'M4 12 20 9.5v5Z', soft: true },
  ],
  moves: [
    { d: 'M3 14l3.5-3 3 2 3.5-5' },
    { d: 'M15 7h6v10h-6Z', soft: true, bare: true },
    { d: 'M15 7h6M15 17h6' },
  ],
  trades: [{ d: 'M3.5 19h4v-4H12v-4.5h4.5V6H21' }],
  health: [{ d: 'M3 12h4l2.5-6 4 12 2.5-6h5' }],
  notes: [
    { d: 'M5 6h8', heavy: true },
    { d: 'M5 11h14M5 15h12M5 19h7' },
  ],
  desk: [{ d: 'M5 19l1.5-5L16 4.5l3.5 3.5L10 17.5Z' }],
  differ: [
    { d: 'M3 12h5c4 0 4-5.5 8-5.5h5M8 12c4 0 4 5.5 8 5.5h5' },
    { d: 'M18 9.5v5', faint: true },
  ],
  spread: [{ d: 'M3 9l3-4 3 6 3-6 3 6 3-6 3 4M3 18l3-1.5 3 2 3-2 3 2 3-2 3 1.5' }],
  flow: [
    { d: 'M3 12h18', faint: true },
    { d: 'M6 11V6M11 11V8M20 11V5M15.5 13v5', heavy: true },
  ],
  feed: [{ d: 'M9 3.5v5M15 3.5v5M6.5 8.5h11v3a5.5 5.5 0 0 1-11 0v-3ZM12 17v3.5' }],
  add: [{ d: 'M12 6v12M6 12h12' }],
  other: [{ d: 'M5 19v-4M10 19v-9M15 19v-6M20 19V5' }],
};

/**
 * The previews: each kind of view, a desk's own notes and the card of where two models differ, drawn larger, by
 * the same keys as the icons. A preview is a small picture of its card, in the card's own colours. A path's
 * `tone` says which:
 *   ink    the page's text colour, for the main line: white on a dark page, near-black on a light one
 *   up     the cards' green      down   the cards' red      mut    the page's quiet grey
 *   above  the Heat map's own colour for a cell above zero      below  its colour for a cell below zero
 * and a path with no tone is the accent colour. Green and red mean above and below, buying and selling, on these
 * pages, so a preview has them only where its card does, and never one without the other. The Heat map has a pair
 * of its own for its two sides, and its preview has that pair and no green or red. The card of where two models
 * differ says how far apart two prices are and never which is right, and has neither: nor has its preview.
 */
export const PREVIEWS = {
  ranked: [
    { d: 'M8 10h14M8 20h14M8 30h14M8 40h14M52 10h14M52 20h14M52 30h14M52 40h14', heavy: true, tone: 'ink' },
    { d: 'M29.5 10h12M29.5 20h9', pill: true, tone: 'up' },
    { d: 'M29.5 30h6M29.5 40h3', pill: true, dim: true, tone: 'up' },
    { d: 'M73.5 10h12M73.5 20h9', pill: true, tone: 'down' },
    { d: 'M73.5 30h6M73.5 40h3', pill: true, dim: true, tone: 'down' },
  ],
  grid: [
    { d: 'M20 7h12v10H20ZM48 19h12v10H48ZM76 19h12v10H76ZM76 31h12v10H76Z', full: true, bare: true, tone: 'above' },
    { d: 'M6 7h12v10H6ZM62 7h12v10H62ZM6 19h12v10H6ZM34 19h12v10H34ZM20 31h12v10H20ZM62 31h12v10H62Z', mid: true, bare: true, tone: 'above' },
    { d: 'M48 7h12v10H48ZM20 19h12v10H20ZM48 31h12v10H48Z', full: true, bare: true, tone: 'below' },
    { d: 'M34 7h12v10H34ZM76 7h12v10H76ZM62 19h12v10H62ZM6 31h12v10H6ZM34 31h12v10H34Z', mid: true, bare: true, tone: 'below' },
    { d: 'M48 19h12v10H48Z', tone: 'ink' },
  ],
  contracts: [
    { d: 'M6 30l14-4 14 3 14-8 14 2 14-6 14-3v-2l-14 6-14 2-14 8-14-2-14 6-14 2Z', soft: true, bare: true },
    { d: 'M6 30l14-4 14 3 14-8 14 2 14-6 14-3', tone: 'ink' },
    { d: 'M6 34l14-2 14-6 14 2 14-8 14-2 14-6' },
    { d: 'M87.4 12a2.6 2.6 0 1 0 5.2 0a2.6 2.6 0 1 0-5.2 0Z', full: true, bare: true },
  ],
  profile: [
    { d: 'M49 6h10v36H49Z', wash: true, bare: true },
    { d: 'M6 26c10 0 14 15 26 15 8 0 11-8 14-15Z', mid: true, bare: true, tone: 'down' },
    { d: 'M46 26c4-10 7-20 14-20 12 0 16 20 30 20Z', mid: true, bare: true, tone: 'up' },
    { d: 'M6 26h84', faint: true, tone: 'mut' },
    { d: 'M6 26c10 0 14 15 26 15 8 0 11-8 14-15 4-10 7-20 14-20 12 0 16 20 30 20', tone: 'ink' },
    { d: 'M54 6v36', thin: true, dim: true, tone: 'ink' },
  ],
  zones: [
    { d: 'M42 22 90 5v9Z', soft: true, bare: true, tone: 'up' },
    { d: 'M42 22 90 14v8Z', mid: true, bare: true, tone: 'up' },
    { d: 'M42 22h48v9Z', mid: true, bare: true, tone: 'down' },
    { d: 'M42 22 90 31v12Z', soft: true, bare: true, tone: 'down' },
    { d: 'M10.7 27v14M16.7 23v15M22.7 25v12M28.7 19v14M34.7 16v12M42 6v36', thin: true, tone: 'mut' },
    { d: 'M9 30h3.5v8H9ZM21 28h3.5v6H21Z', full: true, bare: true, tone: 'down' },
    { d: 'M15 26h3.5v9H15ZM27 22h3.5v9H27ZM33 19h3.5v7H33Z', full: true, bare: true, tone: 'up' },
    { d: 'M42 22h48', tone: 'ink' },
  ],
  moves: [
    { d: 'M58 10h32v24H58Z', wash: true, bare: true, tone: 'ink' },
    { d: 'M54 22h36', faint: true, tone: 'mut' },
    { d: 'M58 10h32', tone: 'up' },
    { d: 'M58 34h32', tone: 'down' },
    { d: 'M6 30l8-6 8 4 8-10 8 6 8-4 8 2', tone: 'ink' },
    { d: 'M51.4 22a2.6 2.6 0 1 0 5.2 0a2.6 2.6 0 1 0-5.2 0Z', full: true, bare: true, tone: 'ink' },
  ],
  trades: [
    { d: 'M6 38h12v-6h14v-5h12v4h12V20h14v-8h20v30H6Z', soft: true, bare: true, tone: 'up' },
    { d: 'M6 38h12v-6h14v-5h12v4h12V20h14v-8h20', tone: 'ink' },
    { d: 'M41.4 31a2.6 2.6 0 1 0 5.2 0a2.6 2.6 0 1 0-5.2 0Z', full: true, bare: true, tone: 'down' },
    { d: 'M87.2 12a2.8 2.8 0 1 0 5.6 0a2.8 2.8 0 1 0-5.6 0Z', full: true, bare: true, tone: 'up' },
  ],
  health: [
    { d: 'M6 11h84', faint: true, tone: 'mut' },
    { d: 'M6 30h18l6-14 10 24 8-16 6 6h34', tone: 'ink' },
    { d: 'M37.4 40a2.6 2.6 0 1 0 5.2 0a2.6 2.6 0 1 0-5.2 0Z', full: true, bare: true, tone: 'down' },
    { d: 'M85 30a3 3 0 1 0 6 0a3 3 0 1 0-6 0Z', full: true, bare: true, tone: 'up' },
  ],
  notes: [
    { d: 'M8 8v32', heavy: true },
    { d: 'M15 11h30', heavy: true, tone: 'ink' },
    { d: 'M15 21h66M15 29h58M15 37h36', tone: 'mut' },
    { d: 'M65 11h6', pill: true, tone: 'up' },
    { d: 'M80 11h6', pill: true, tone: 'down' },
  ],
  desk: [
    { d: 'M10 13h34', heavy: true, tone: 'ink' },
    { d: 'M10 23h28M10 32h20', tone: 'mut' },
    { d: 'M58 40l4-13 18-18 9 9-18 18Z', soft: true },
    { d: 'M76 13l9 9' },
  ],
  differ: [
    { d: 'M30 24c14 0 18-12 30-12h30v24H60c-12 0-16-12-30-12Z', wash: true, bare: true },
    { d: 'M78 12v24', faint: true, tone: 'mut' },
    { d: 'M30 24c14 0 18 12 30 12h30' },
    { d: 'M6 24h24c14 0 18-12 30-12h30', tone: 'ink' },
    { d: 'M75.4 36a2.6 2.6 0 1 0 5.2 0a2.6 2.6 0 1 0-5.2 0Z', full: true, bare: true },
    { d: 'M75.4 12a2.6 2.6 0 1 0 5.2 0a2.6 2.6 0 1 0-5.2 0Z', full: true, bare: true, tone: 'ink' },
  ],
};

const SVG = 'http://www.w3.org/2000/svg';
const MARKS = ['wash', 'soft', 'mid', 'full', 'bare', 'faint', 'heavy', 'thin', 'pill', 'dim'];

/**
 * The styles a drawing needs, for the element that shows it: put them in its own style sheet. `selector` says
 * where the drawings are, and may name several places ("a svg, b svg"): each rule holds for all of them.
 *
 * A tone is a colour that element names: --_ink, --_up, --_down, --_mut, and --_above and --_below for the Heat
 * map's two sides. Where it names none, the colour round the drawing, so a drawing is never without one.
 */
export const drawingCss = (selector) => `
:is(${selector}) path { fill: none; stroke: currentColor; stroke-width: 1.7; stroke-linecap: round; stroke-linejoin: round; }
:is(${selector}) .wash { fill: currentColor; fill-opacity: 0.1; }
:is(${selector}) .soft { fill: currentColor; fill-opacity: 0.28; }
:is(${selector}) .mid { fill: currentColor; fill-opacity: 0.45; }
:is(${selector}) .full { fill: currentColor; fill-opacity: 0.9; }
:is(${selector}) .bare { stroke: none; }
:is(${selector}) .faint { stroke-width: 1; stroke-dasharray: 2 2.5; }
:is(${selector}) .heavy { stroke-width: 2.6; }
:is(${selector}) .thin { stroke-width: 1; }
:is(${selector}) .pill { stroke-width: 5; }
:is(${selector}) .dim { opacity: 0.55; }
:is(${selector}) .ink { color: var(--_ink, currentColor); }
:is(${selector}) .up { color: var(--_up, currentColor); }
:is(${selector}) .down { color: var(--_down, currentColor); }
:is(${selector}) .mut { color: var(--_mut, currentColor); }
:is(${selector}) .above { color: var(--_above, currentColor); }
:is(${selector}) .below { color: var(--_below, currentColor); }
`;

/** A drawing as a node, hidden from a screen reader: the words beside it say what it is. Everything is made as a node. */
export function drawing(box, shapes, name = '') {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', box);
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  if (name) svg.setAttribute('class', name);
  for (const shape of shapes) {
    const path = document.createElementNS(SVG, 'path');
    path.setAttribute('d', shape.d);
    const marks = [...MARKS.filter((mark) => shape[mark]), ...(shape.tone ? [shape.tone] : [])];
    if (marks.length) path.setAttribute('class', marks.join(' '));
    svg.append(path);
  }
  return svg;
}

/** A small icon, by its key. A key nobody has drawn has the plain icon. */
export const iconNode = (key) => drawing(ICON_BOX, ICONS[key] || ICONS.other);

/** A preview, by its key. A key with no preview has the plain icon's lines, in the middle of the preview's box. */
export const previewNode = (key) => (PREVIEWS[key] ? drawing(PREVIEW_BOX, PREVIEWS[key]) : drawing('-36 -12 96 48', ICONS[key] || ICONS.other));
