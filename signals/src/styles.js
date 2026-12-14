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
.state { color: var(--_muted); padding: 18px 0; }
.error { color: var(--_sell); padding: 12px 0 4px; }
.error ul { margin: 6px 0 0; padding-left: 18px; color: var(--_muted); font-size: 13px; }
.held { display: flex; align-items: center; gap: 8px 14px; flex-wrap: wrap; }
.signin {
  font: inherit; font-size: 13px; font-weight: 600; color: var(--_text); background: var(--_soft);
  border: 1px solid var(--_line); border-radius: 8px; padding: 4px 14px; text-decoration: none; cursor: pointer;
}
.signin:hover { border-color: var(--_text); }
.signin:focus-visible { outline: 2px solid var(--_focus); outline-offset: 1px; }
.sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
`;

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

/** Show a loading error inside a component, with up to five format problems listed. */
export function errorBlock(error) {
  if (error?.held) return heldBlock(error);
  const box = el('div', { class: 'error', role: 'alert' }, el('div', { text: error.message || 'Something went wrong loading this feed.' }));
  const details = Array.isArray(error.details) ? error.details : [];
  if (details.length) {
    const list = el('ul');
    details.slice(0, 5).forEach((line) => list.append(el('li', { text: line })));
    if (details.length > 5) list.append(el('li', { text: `and ${details.length - 5} more.` }));
    box.append(list);
  }
  return box;
}
