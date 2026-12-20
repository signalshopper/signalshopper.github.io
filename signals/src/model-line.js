// The model line: one chip at the foot of a card that says which model made the card's numbers, and opens to what
// it was priced on. "Priced by: Demo model (made-up), fitted to this symbol's own option prices".
//
// It is read from the card's own feed ("pricedBy", src/feed.js) and from nowhere else: a card is never given
// its provider's model. A feed that says nothing of a model gets no line and no gap where one would be.
// The line says who priced a number. It never says what to do about it, and a test holds that.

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
 * model, and is empty when the feed gives none: the opened chip then has no link. The name is always plain words. "external" says the link leaves the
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

/** The words of the link to read more about a model, under an opened chip. */
const ABOUT_MODEL = 'About this model';

/**
 * Draw the line at the foot of the card that holds "anchor" (a card's source line), or take it away. The one call
 * a view makes, each time it has a feed in. Everything is put in as text, never as HTML.
 *
 * The line is a chip: the label and the model's name, which is all a reader scanning the card needs. What the model
 * was priced on, and the link to read more, wait behind a press on the chip: it is a <details>, so a press, a tap
 * and the keyboard all open it. A line with a name and nothing more is a chip that does not open.
 * A screen reader is given the whole line as it was written, "Priced by: {name}, {priced on}", as the chip's own
 * words; the same words drawn under the opened chip are not read a second time.
 */
export function drawModelLine(anchor, feed) {
  const head = anchor.closest('.head') ?? anchor;
  const card = head.parentNode;
  const old = [...(card?.children ?? [])].find((one) => one.classList.contains('priced')) ?? null;
  const line = modelLine(feed);
  if (!line || !card) return old?.remove();
  const more = Boolean(line.on || line.href);
  const part = (tag, props, ...kids) => {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(props)) {
      if (key === 'text') node.textContent = value; else node.setAttribute(key, value);
    }
    node.append(...kids);
    return node;
  };
  const chip = part(more ? 'summary' : 'span', { class: 'by' },
    part('span', { class: 'k', text: line.label }), part('span', { class: 'sr', text: ': ' }), part('b', { text: line.name }),
    ...(line.on ? [part('span', { class: 'sr', text: `, ${line.on}` })] : []));
  const node = part(more ? 'details' : 'p', { class: 'priced' }, chip);
  if (more) {
    const rest = part('p', { class: 'rest' });
    if (line.on) rest.append(part('span', { 'aria-hidden': 'true', text: line.on }));
    if (line.href) {
      const link = part('a', { href: line.href, text: ABOUT_MODEL });
      if (line.external) Object.assign(link, { target: '_blank', rel: 'noopener noreferrer' });
      rest.append(line.on ? ' \u00b7 ' : '', link);
    }
    node.append(rest);
    // A new run draws the chip again: one the reader had opened stays open.
    if (old?.localName === 'details' && old.hasAttribute('open')) node.setAttribute('open', '');
  }
  if (old) { old.before(node); old.remove(); return; }
  // Under everything the card draws, and over the bar a narrow screen pins to the window.
  const float = [...card.children].find((one) => one.classList.contains('float'));
  if (float) float.before(node); else card.append(node);
}
