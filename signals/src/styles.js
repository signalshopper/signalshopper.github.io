import { emphasisParts } from './emphasis.js';

// Styles shared by both components. They follow the reader's light or dark setting unless the element
// carries theme="light" or theme="dark". A host page can also restyle them by setting the --ss-* variables.

export const BASE_CSS = `
:host {
  --_bg: var(--ss-bg, #ffffff);
  --_text: var(--ss-text, #1b1b1a);
  --_muted: var(--ss-muted, #66655f);
  --_line: var(--ss-line, rgba(0, 0, 0, 0.12));
  --_soft: var(--ss-soft, rgba(0, 0, 0, 0.05));
  --_buy: var(--ss-buy, #2f7d1c);
  --_sell: var(--ss-sell, #b8322f);
  --_buy-rgb: var(--ss-buy-rgb, 76, 154, 42);
  --_sell-rgb: var(--ss-sell-rgb, 214, 69, 65);
  --_focus: var(--ss-focus, #2b6fd6);
  display: block;
  box-sizing: border-box;
  font-family: var(--ss-font, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif);
  font-size: 14px;
  line-height: 1.4;
  color: var(--_text);
  background: var(--_bg);
  border: 1px solid var(--_line);
  border-radius: 12px;
  padding: 16px 20px;
}
@media (prefers-color-scheme: dark) {
  :host(:not([theme="light"])) {
    --_bg: var(--ss-bg, #1c1c1b);
    --_text: var(--ss-text, #ecebe6);
    --_muted: var(--ss-muted, #a3a29b);
    --_line: var(--ss-line, rgba(255, 255, 255, 0.14));
    --_soft: var(--ss-soft, rgba(255, 255, 255, 0.07));
    --_buy: var(--ss-buy, #8fd070);
    --_sell: var(--ss-sell, #f08a86);
    --_focus: var(--ss-focus, #7fb0f5);
  }
}
:host([theme="dark"]) {
  --_bg: var(--ss-bg, #1c1c1b);
  --_text: var(--ss-text, #ecebe6);
  --_muted: var(--ss-muted, #a3a29b);
  --_line: var(--ss-line, rgba(255, 255, 255, 0.14));
  --_soft: var(--ss-soft, rgba(255, 255, 255, 0.07));
  --_buy: var(--ss-buy, #8fd070);
  --_sell: var(--ss-sell, #f08a86);
  --_focus: var(--ss-focus, #7fb0f5);
}
*, *::before, *::after { box-sizing: border-box; }
[hidden] { display: none !important; }
.head { display: flex; align-items: baseline; gap: 4px 12px; flex-wrap: wrap; margin-bottom: 6px; }
/* The Symbols wrapper supplies one heading, timestamp and provider link for the chart. */
:host([data-symbol-panel]) > .head > :is(.title, .sub),
:host([data-symbol-panel]) > .foot .source { display: none; }
:host([data-symbol-panel]) > .head { margin-bottom: 0; }
.title { font-size: 15px; font-weight: 600; margin: 0; }
.sub { color: var(--_muted); font-size: 13px; }
/* What the thing is, beside its name, and under them the card's own numbers read in one sentence. */
.what { font-size: 13px; }
.says { font-size: 13px; margin: 0 0 6px; }
:host([compact]) .what { display: none; }
:host([compact]) .says { font-size: 12px; line-height: 1.4; margin-bottom: 4px; }
/* The model line, at the foot of a card (src/model-line.js): which model made the card's numbers, as one chip. The
   chip is the label and the name. Where there is more to say, what the model was priced on and a link, the chip is
   a <summary> and a press opens it. It wraps inside the card, a long name too. A small card has no source line and
   so has none of this; nor has a card with no feed in. */
.priced { color: var(--_muted); font-size: 13px; margin: 8px 0 0; overflow-wrap: anywhere; }
.priced .by { display: inline-flex; flex-wrap: wrap; align-items: baseline; gap: 0 7px; max-width: 100%; border: 1px solid var(--_line); border-radius: 8px; padding: 3px 9px; background: var(--_soft); }
.priced .by .k { font-size: 12px; }
.priced .by b { color: var(--_text); font-weight: 600; }
.priced summary.by { cursor: pointer; list-style: none; }
.priced summary.by::-webkit-details-marker { display: none; }
/* The mark that says the chip opens: a small arrow, down when shut and up when open. */
.priced summary.by::after { content: ""; align-self: center; width: 6px; height: 6px; margin: 0 1px 3px 2px; border-right: 1.5px solid var(--_text); border-bottom: 1.5px solid var(--_text); transform: rotate(45deg); }
.priced[open] summary.by::after { margin-bottom: -3px; transform: rotate(225deg); }
.priced summary.by:focus-visible { outline: 2px solid var(--_focus); outline-offset: 2px; }
.priced .rest { margin: 6px 0 0; }
/* A link under the chip is in the link colour, as every link on a card is: an underline in the text's own colour is
   a sentence's subject and action, and the two are not to be taken for each other. */
.priced a { color: var(--_focus); text-decoration: underline; text-underline-offset: 2px; }
.priced a:focus-visible { outline: 2px solid var(--_focus); outline-offset: 1px; }
:host([compact]) .priced, div:has(> .state:only-child, > .error:only-child) ~ .priced { display: none; }
.grow { flex: 1; }
.seg { display: inline-flex; border: 1px solid var(--_line); border-radius: 8px; overflow: hidden; }
.seg button {
  font: inherit; font-size: 13px; color: var(--_text); background: transparent;
  border: 0; border-left: 1px solid var(--_line); padding: 3px 12px; cursor: pointer;
}
.seg button:first-child { border-left: 0; }
.seg button[aria-pressed="true"] { background: var(--_soft); font-weight: 600; }
.seg button:hover { background: var(--_soft); }
button:focus-visible, select:focus-visible { outline: 2px solid var(--_focus); outline-offset: 1px; }
.foot { color: var(--_muted); font-size: 12px; margin-top: 10px; display: flex; gap: 14px; flex-wrap: wrap; align-items: center; }
.symbol-mismatch:not(:empty) { margin: 0 0 8px; overflow-wrap: anywhere; color: var(--_text); }
.state { color: var(--_muted); padding: 18px 0; }
.feed-issue { overflow-wrap: anywhere; margin: 6px 0; padding: 8px 12px; border-left: 3px solid var(--_sell); border-radius: 4px; background: var(--_soft); font-size: 13px; }
.feed-issue summary { cursor: pointer; color: var(--_text); font-weight: 600; padding: 4px 0; }
.feed-issue summary:focus-visible { outline: 2px solid var(--_focus); outline-offset: 2px; }
.feed-issue p { margin: 5px 0; color: var(--_text); }
.feed-issue ul { padding-left: 18px; }
.error { color: var(--_sell); padding: 12px 0 4px; }
.error ul { margin: 6px 0 0; padding-left: 18px; color: var(--_muted); font-size: 13px; }
.held { display: flex; align-items: center; gap: 8px 14px; flex-wrap: wrap; }
.signin {
  font: inherit; font-size: 13px; font-weight: 600; color: var(--_text); background: var(--_soft);
  border: 1px solid var(--_line); border-radius: 8px; padding: 4px 14px; text-decoration: none; cursor: pointer;
}
.signin:hover { border-color: var(--_text); }
.signin:focus-visible { outline: 2px solid var(--_focus); outline-offset: 1px; }
/* A sentence's subject and action (src/emphasis.js). A link is underlined too: this line is in the text's own
   colour, heavier and set lower, and the words are not a link's colour, so the two are not taken for each other. */
u { text-decoration: underline solid currentColor; text-decoration-thickness: 2px; text-underline-offset: 3px; text-decoration-skip-ink: none; }
/* A page that heads this view itself (its kind, its provider, the symbol, "as of") sets "headed": the view
   then says none of them a second time. Whatever else its head holds, a control say, stays, and so does the
   heading of anything the view opens over the page (the zones "Explain" sheet): only its own top head is meant. */
:host([headed]) > .head > .title, :host([headed]) > .head > .what, :host([headed]) > .head > .sub { display: none; }
:host([headed]) > .head:not(:has(> :not(.title, .what, .sub, .grow))) { display: none; }
.sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
`;

/**
 * A sentence as nodes, its marked subject and action underlined (src/emphasis.js). The underline is a <u>:
 * a screen reader reads the words as it reads the rest. Everything is put in as text, never as HTML.
 */
export function marked(text) {
  return emphasisParts(text).map((part) => {
    if (!part.strong) return document.createTextNode(part.text);
    const strong = document.createElement('u');
    strong.textContent = part.text;
    return strong;
  });
}

/** The line under a card's heading that reads its numbers. Empty text hides it. */
export function say(node, text) {
  node.replaceChildren(...marked(text || ''));
  node.hidden = !text;
}

/** Build an element with text content, never HTML: feed text comes from outside and must not be parsed. */
export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null) continue;
    if (key === 'class') node.className = value;
    else if (key === 'text') node.textContent = value;
    else node.setAttribute(key, value);
  }
  for (const child of children) {
    if (child !== null && child !== undefined) node.append(child);
  }
  return node;
}

// A feed that is held in the database alone and cannot be shown now (FeedHeld of src/feed.js): one plain
// line, and a Sign in button when signing in is what it takes. It is a state of the view, not a fault.
function heldBlock(error) {
  const box = el('div', { class: 'state held', role: 'status' }, el('span', { text: error.message }));
  const address = typeof error.signIn === 'function' ? error.signIn() : '';
  if (address) {
    const link = el('a', { class: 'signin', href: address, text: 'Sign in' });
    // The page's address can change while the line is up (another symbol is chosen): come back to where it is now.
    link.addEventListener('click', () => { link.href = error.signIn() || address; });
    box.append(link);
  }
  return box;
}

// Keep provider text inert and complete, including format errors beyond the first five.
function issue(heading, guidance, errors) {
  const box = el('details', { class: 'feed-issue' },
    el('summary', {}, el('span', { role: 'status', text: heading })), el('p', { text: guidance }));
  for (const error of errors) {
    if (error?.message) box.append(el('p', { text: error.message }));
    if (Array.isArray(error?.details) && error.details.length) {
      box.append(el('ul', {}, ...error.details.map((text) => el('li', { text }))));
    }
  }
  return box;
}

export function errorBlock(error) {
  if (error?.held) return heldBlock(error);
  return issue('Signal unavailable · Try reloading', 'If this continues, share the symbol and provider with support.', [error]);
}

// The warning sits outside the redrawn body. Check focus just before removing it:
// the reader may have moved elsewhere while the request was pending.
export function clearRefreshIssue(body, controls, fallback) {
  const focused = body.previousElementSibling?.matches('.refresh-issue:focus-within');
  refreshIssue(body);
  if (!focused) return;
  const pressed = controls.hidden ? null : controls.querySelector('button[aria-pressed="true"]');
  const target = pressed || body.querySelector(fallback) || body;
  // A fixed list has no switch. Its table can take focus without adding a Tab stop.
  if (target.tabIndex < 0) target.tabIndex = -1;
  target.focus({ preventScroll: true });
}

// A redraw replaces the buttons and lines a reader may have focus on. Each such item carries a key that is the same
// for the same item in the next drawing ("data-focus"), and may carry its place ("data-focus-near"), such as the
// third line of a list. Read what has focus before the redraw, and put it back after: on the same item, or on the
// one in its place when that item is gone. Nothing is put back when nothing keyed had focus.
export function heldFocus(root) {
  const active = root.activeElement;
  const key = active?.getAttribute?.('data-focus');
  return key ? { key, near: active.getAttribute('data-focus-near') } : null;
}

export function putFocusBack(root, held) {
  if (!held) return;
  const items = [...root.querySelectorAll('[data-focus]')];
  // A list may hold the same item twice, so the same item in the same place comes first.
  const same = (one) => one.getAttribute('data-focus') === held.key;
  const near = (one) => Boolean(held.near) && one.getAttribute('data-focus-near') === held.near;
  const item = items.find((one) => same(one) && near(one)) || items.find(same) || items.find(near);
  item?.focus({ preventScroll: true });
}

// A row of buttons that is drawn again while a reader may have focus on one of them. An item that stays is left
// where it is, never taken out and put back, so focus stays on the button the reader pressed. Each item carries its
// key ("data-keep"). `keys` is the items wanted, in order; `build` makes the item for a key that is not there yet.
// An item whose key is no longer wanted is taken out. One that stays moves only when the order itself has changed.
export function keepItems(box, keys, build) {
  const have = new Map();
  for (const item of [...box.children]) {
    const key = item.getAttribute('data-keep');
    if (keys.includes(key) && !have.has(key)) have.set(key, item);
    else item.remove();
  }
  let last = null;
  for (const key of keys) {
    let item = have.get(key);
    const here = last ? last.nextElementSibling : box.firstElementChild;
    if (!item) {
      item = build(key);
      item.setAttribute('data-keep', key);
    }
    if (item !== here) {
      if (last) last.after(item);
      else box.prepend(item);
    }
    last = item;
  }
}

// Keep the warning outside the chart body. Zooming, sorting or changing a heat map tab redraws
// that body without confirming anything. Only the winning load may clear a failed refresh.
export function refreshIssue(body, errors = [], scope = '') {
  const previous = body.previousElementSibling;
  const old = previous?.classList.contains('refresh-issue') ? previous : null;
  const host = body.getRootNode().host;
  host?.toggleAttribute('data-refresh-issue', errors.length > 0);
  if (!errors.length) return old?.remove();
  const next = issue('Refresh failed' + (scope ? ' · ' + scope : '') + ' · Earlier data shown',
    'Reload to check again. Confirm the signal time before using these values.', errors);
  next.classList.add('refresh-issue');
  if (!old) return body.before(next);
  if (old.textContent === next.textContent) return;
  // Preserve focus and the reader’s disclosure choice on escalation.
  old.querySelector('summary span').textContent = next.querySelector('summary span').textContent;
  while (old.children.length > 1) old.lastElementChild.remove();
  old.append(...Array.from(next.children).slice(1));
}
