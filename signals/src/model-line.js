// The model line: one line under a card's source line that says which model made the card's numbers and what
// it was priced on. "Priced by: Demo model (made-up), fitted to this symbol's own option prices".
//
// It is read from the card's own feed ("pricedBy", src/feed.js) and from nowhere else: a card is never given
// its provider's model. A feed that says nothing of a model gets no line and no gap where one would be.
// The line says who priced a number. It never says what to do about it (test/model-line.test.mjs).

import { pricedBy } from './feed.js';

/**
 * The line's label on each kind of card. "Priced by" on a card of prices; "Model" on a card whose numbers are
 * about a model, or are a model's and are not prices. A kind that is not here draws no line: dealer gamma
 * (profile), whose curve is not a model's price and whose "method" already says how it is made.
 */
export const MODEL_LABELS = {
  ranked: 'Priced by',
  grid: 'Priced by',
  contracts: 'Priced by',
  zones: 'Priced by',
  trades: 'Priced by',
  health: 'Model',
  moves: 'Model',
  notes: 'Model',
};

const kindOf = (feed) => /^signalshopper\.([a-z]+)\/\d+$/.exec(feed?.format ?? '')?.[1] ?? '';

/**
 * A feed in, the line's words and its link out, or null when the card draws no line.
 * { label, name, on, href, external, text }: "href" is the feed's own "about", a page of the provider's about its
 * model, and is empty when the feed gives none: the name is then plain words. "external" says the link leaves the
 * site (it opens in a new tab), and "text" is the whole line as a reader reads it. A model's "id" makes no link.
 * Given a list of feeds (the top 10's two sides) it answers only when every feed says the same.
 */
export function modelLine(feed) {
  if (Array.isArray(feed)) {
    const lines = feed.filter(Boolean).map((one) => modelLine(one));
    const same = lines.length > 0 && lines.every((line) => line && line.text === lines[0].text && line.href === lines[0].href);
    return same ? lines[0] : null;
  }
  const label = MODEL_LABELS[kindOf(feed)];
  const by = pricedBy(feed);
  if (!label || !by) return null;
  return {
    label, name: by.name, on: by.on, href: by.about, external: Boolean(by.about),
    text: `${label}: ${by.name}${by.on ? `, ${by.on}` : ''}`,
  };
}

/**
 * Draw the line under the head that holds "anchor" (a card's source line), or take it away. The one call a
 * view makes, each time it has a feed in. Everything is put in as text, never as HTML.
 */
export function drawModelLine(anchor, feed) {
  const head = anchor.closest('.head') ?? anchor;
  const old = head.nextElementSibling?.classList.contains('priced') ? head.nextElementSibling : null;
  const line = modelLine(feed);
  if (!line) return old?.remove();
  const node = old ?? document.createElement('p');
  node.className = 'priced';
  let name = line.name;
  if (line.href) {
    name = document.createElement('a');
    name.href = line.href;
    name.textContent = line.name;
    if (line.external) Object.assign(name, { target: '_blank', rel: 'noopener noreferrer' });
  }
  node.replaceChildren(`${line.label}: `, name, line.on ? `, ${line.on}` : '');
  if (!old) head.after(node);
}
