// The "Feeds & embed" window of the Providers page: who it is for and what it gets them, said before any
// address or code.
//
// Most people who open it came to read signals, and have no use for it. So its first line says they can close
// it. Then two boxes, one for each half: what a feed is for and what an embed is for, each with one example.
// Each box opens with a small picture of which way things go, with a label under each end: for a feed, your
// files and then this page; for an embed, these cards and then your page.
// Then one line on what works today. The addresses and the snippet come last, each behind a fold that is shut
// until it is asked for.
//
// For a provider whose feeds are held in the site's database alone (`"live": "only"`, the house provider), the snippet's
// fold is left out (showSnippet): pasted on another website, its snippet draws only boxes that ask the reader to sign
// in. The owner's yes, 20 December 2026.
//
// The words and the pictures are the owner's, approved from pictures on 19 December 2026. They are drawn by this script and not
// typed into a page, so that every page that has the window says the same, whatever it was written with: the
// script already names the button and the window that way (PLUG_NAME in src/page-states.js). A page gives the
// places the script fills (the provider's description, its addresses, the snippet and the buttons) and may give
// a line of links for a provider. Headings and hints an earlier page wrote around them are taken out.

import { drawing, drawingCss } from './icons.js';

/** The words of the window, as the owner approved them. A box's `labels` stand under the two ends of its picture. */
export const PLUG_WORDS = {
  lead: { first: 'Most readers can close this.', rest: 'Everything you need to read these signals is already on this page.' },
  uses: [
    {
      name: 'Feed',
      who: 'for providers',
      labels: ['your files', 'this page'],
      does: 'You price options or run a signal of your own. Publish it as files in this format and it is drawn here, beside the others.',
      example: 'Example: a small desk runs its own volatility model, writes the files every five minutes, and its Top 10 appears in the Providers list.',
    },
    {
      name: 'Embed',
      who: 'for your own website',
      labels: ['these cards', 'your page'],
      does: 'Paste one snippet and these same cards show on your web page or desk screen, and stay current.',
      example: 'Example: a provider shows its own Top 10 and heat map on its own website, drawn the same way as here.',
    },
  ],
  today: 'Works today with the sample providers, and with any provider that publishes its own files. SignalShopper’s own signals are shown only here, to signed-in accounts.',
  folds: { feed: 'Feed: this provider’s addresses', embed: 'Embed: the snippet to paste' },
  paste: 'Paste this into any web page to show the same views there.',
};

// ---- The two pictures ---------------------------------------------------------------------------------------------
//
// Each is drawn as the pages' other small drawings are (src/icons.js): a few paths, as lines, with the same marks
// and tones, so the Top 10 and the heat map in them are the ones on the Providers page's tiles. Left to right: what
// goes in, an arrow, and where it is shown.

/** The box both pictures are drawn in. */
export const SCENE_BOX = '0 0 240 64';

const card = (x, y, w, h) => `M${x + 5} ${y}h${w - 10}a5 5 0 0 1 5 5v${h - 10}a5 5 0 0 1-5 5H${x + 5}a5 5 0 0 1-5-5V${y + 5}a5 5 0 0 1 5-5Z`;
const arrow = (x, y, length) => `M${x} ${y}h${length}M${x + length - 7} ${y - 6}l7 6-7 6`;
/** A heat map's cells, four across and three down from the corner given: one path for each of four shades. */
function heat(x, y, w, h, stepX, stepY) {
  const shade = (which) => [0, 1, 2, 3].flatMap((i) => [0, 1, 2].map((j) => ((i + 2 * j) % 4 === which ? `M${x + i * stepX} ${y + j * stepY}h${w}v${h}H${x + i * stepX}Z` : ''))).join('');
  return [
    { d: shade(0), full: true, bare: true, tone: 'up' },
    { d: shade(1), mid: true, bare: true, tone: 'up' },
    { d: shade(2), full: true, bare: true, tone: 'down' },
    { d: shade(3), mid: true, bare: true, tone: 'down' },
  ];
}

/** The pictures, by box: `feed` is two sheets of files, an arrow and a Top 10; `embed` is a heat map, an arrow and a web page with the heat map in it. */
export const SCENES = {
  feed: [
    { d: 'M24 8h17l9 9v29H24Z', wash: true, tone: 'mut' },
    { d: 'M14 15h17l9 9v30H14ZM31 15v9h9', wash: true, tone: 'ink' },
    { d: 'M19 31h15M19 37h15M19 43h15M19 49h9', thin: true, tone: 'mut' },
    { d: arrow(64, 34, 34), tone: 'mut' },
    { d: card(114, 5, 116, 54), wash: true, tone: 'ink' },
    { d: 'M123 17h13M123 27h13M123 37h13M123 47h13M177 17h13M177 27h13M177 37h13M177 47h13', heavy: true, tone: 'ink' },
    { d: 'M144.5 17h20M144.5 27h15', pill: true, tone: 'up' },
    { d: 'M144.5 37h10M144.5 47h6', pill: true, dim: true, tone: 'up' },
    { d: 'M198.5 17h20M198.5 27h15', pill: true, tone: 'down' },
    { d: 'M198.5 37h10M198.5 47h6', pill: true, dim: true, tone: 'down' },
  ],
  embed: [
    { d: card(10, 11, 62, 44), wash: true, tone: 'ink' },
    ...heat(17, 18, 10, 8, 13, 11),
    { d: arrow(84, 34, 30), tone: 'mut' },
    // A web page: its frame and the bar across its top, three dots, lines of writing, and the card in it.
    { d: `${card(126, 3, 106, 58)}M126 15h106`, tone: 'ink' },
    { d: 'M133 9h.1M139 9h.1M145 9h.1', heavy: true, tone: 'mut' },
    { d: 'M134 24h36M134 31h28M134 38h36M134 45h22M134 52h30', thin: true, tone: 'mut' },
    { d: card(178, 21, 47, 34), wash: true, tone: 'ink' },
    ...heat(183, 26, 7.5, 6, 10.5, 8.5),
  ],
};

let styled = null; // the document the drawings' rules were last put in

/**
 * A box's picture with its two labels under it. It is hidden from a screen reader, labels and all: the box's own
 * sentence says the same in words, and two labels read with no arrow between them say nothing.
 */
function figure(key, labels) {
  // The rules that draw a path as a line, with its marks and tones, are the drawings' own: once in a page.
  if (styled !== document && document.head) {
    document.head.append(make('style', { textContent: drawingCss('.plug-scene') }));
    styled = document;
  }
  const box = make('div', { className: 'plug-figure' }, drawing(SCENE_BOX, SCENES[key], 'plug-scene'),
    make('div', { className: 'plug-labels' }, ...labels.map((label) => make('span', { textContent: label }))));
  box.setAttribute('aria-hidden', 'true');
  return box;
}

const make = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children.filter((child) => child !== null && child !== undefined && child !== ''));
  return node;
};

const drawn = new WeakSet();
const snippetFolds = new WeakMap(); // a window set out -> the fold that holds its snippet
const snippetLeftOut = new WeakSet(); // a window not yet set out whose snippet's fold is to be left out

/**
 * Show the window's snippet fold, or leave it out, for the provider on show: left out for a provider whose feeds are
 * held in the site's database alone, whose snippet, pasted on another website, draws only boxes that ask the reader
 * to sign in. A window not set out yet takes it when it is. A fold left out is shut, so it opens shut when it comes
 * back. Like drawPlug, it never throws: true says the fold is as asked.
 */
export function showSnippet(dialog, shown) {
  try {
    if (!dialog) return false;
    const fold = snippetFolds.get(dialog);
    if (!fold) {
      if (shown) snippetLeftOut.delete(dialog);
      else snippetLeftOut.add(dialog);
      return false;
    }
    fold.hidden = !shown;
    if (!shown) fold.removeAttribute('open');
    return true;
  } catch (fault) {
    try { console.error(fault); } catch { /* no console to say it in */ }
    return false;
  }
}

/**
 * Set the window out. `dialog` is the window; `about`, `addresses` and `snippet` are the places the page fills
 * for the provider on show; `actions` is the row that holds the Copy button; `remove` is the button that takes
 * away a feed the reader added, if the page has one.
 *
 * After it: the window's heading, the first line, the two boxes with their pictures, the line on today, a fold with the provider's
 * description, addresses and links, a fold with the snippet and its Copy button, and under both the Remove
 * button, so that a reader who added a feed need open nothing to take it away. Both folds are shut, and are shut
 * again each time the window closes, so that it opens the same every time. Doing it twice changes nothing.
 *
 * It never throws: the page that calls it draws everything else a visitor came for. Whatever is new is made
 * before anything of the page's is touched, so a fault in the making leaves the window as the page wrote it; the
 * fault is said in the console, and the answer is false. True says the window is set out.
 */
export function drawPlug(parts) {
  try {
    return setOut(parts || {});
  } catch (fault) {
    try { console.error(fault); } catch { /* no console to say it in */ }
    return false;
  }
}

function setOut({ dialog, about, addresses, snippet, actions, remove = null }) {
  if (!dialog) return false;
  if (drawn.has(dialog)) return true;
  const mine = [about, addresses, snippet, actions];
  if (mine.some((place) => !place)) throw new Error('The Feeds & embed window is missing a place the page fills.');

  // First, all that is new.
  const lead = make('p', { className: 'plug-lead' }, make('strong', { textContent: PLUG_WORDS.lead.first }), ` ${PLUG_WORDS.lead.rest}`);
  const uses = make('div', { className: 'plug-uses' }, ...PLUG_WORDS.uses.map((use, i) => make('div', { className: 'plug-use' },
    figure(i ? 'embed' : 'feed', use.labels),
    make('h3', {}, use.name, make('span', { textContent: ` · ${use.who}` })),
    make('p', { textContent: use.does }),
    make('p', { className: 'plug-example', textContent: use.example }),
  )));
  const today = make('p', { className: 'hint', textContent: PLUG_WORDS.today });
  const feed = make('details', { className: 'plug-fold' }, make('summary', { textContent: PLUG_WORDS.folds.feed }));
  const embed = make('details', { className: 'plug-fold' }, make('summary', { textContent: PLUG_WORDS.folds.embed }),
    make('p', { className: 'hint', textContent: PLUG_WORDS.paste }));
  embed.hidden = snippetLeftOut.has(dialog);
  // A page's line of links for a provider is the paragraph, straight inside the window, that holds a link.
  const links = [...dialog.children].find((node) => node.localName === 'p' && !mine.includes(node) && node.querySelector('a')) || null;
  // What an earlier page wrote around the places: its two headings and their hints.
  const stale = [...dialog.children].filter((node) => !mine.includes(node) && node !== links
    && (node.localName === 'h3' || (node.localName === 'p' && node.classList.contains('hint') && !node.getAttribute('id'))));

  // Then the page's own: only moves from here on.
  drawn.add(dialog);
  snippetFolds.set(dialog, embed);
  for (const node of stale) node.remove();
  feed.append(...[about, addresses, links].filter(Boolean));
  embed.append(snippet, actions);
  dialog.append(lead, uses, today, feed, embed);
  if (remove) {
    remove.classList.add('plug-remove');
    dialog.append(remove);
  }
  // A fold a reader opened is shut when the window closes, however it closes: the next reader of it, or the same
  // one, meets who it is for first, with no address or code on show.
  dialog.addEventListener('close', () => { for (const fold of [feed, embed]) fold.removeAttribute('open'); });
  return true;
}
