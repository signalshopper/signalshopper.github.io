// A small stand-in for a browser's document, in which the real views are drawn by the tests that import it. Importing
// it puts its document, fetch and custom elements in place of the browser's; import it before the views.
//
// It lays nothing out: where a test needs places on the screen it says them itself, in world.layout. What the
// feeds answer, by the end of the address, is world.answers; a test changes it between loads.
//
// Node 18 runs every file under test/ as a test file, this one too: on its own it has no tests and passes.

/** What a test says of the world: node -> { rect, clientWidth, clientHeight } or null, the feeds' answers, and how far the page has scrolled in how tall a window. */
export const world = { layout: () => null, answers: {}, window: { scrollY: 0, innerHeight: 0 } };

const watching = new Set();
/** Tell every view that watches its size that the layout changed. */
export function resized() { for (const observer of watching) observer.run([]); }

export const focus = { node: null, options: null };

// As in a browser: an element that leaves the page, or a part of the page that holds it, loses the keyboard, even
// when it is put straight back. A view holds it in its own shadow root, so the walk up goes from a shadow root to
// its host: a card taken out whole takes the keyboard with it. Where the keyboard goes then is the page itself,
// which no view's root names.
function lose(node) {
  for (let at = focus.node; at; at = at.parentNode ?? (at instanceof ShadowRoot ? at.host : null)) {
    if (at === node) { focus.node = null; return; }
  }
}

/** A selector of the kinds the views use: tags, classes, [name] and [name="value"], :focus-within, " " and ">". */
function parse(selector) {
  return selector.split(',').map((one) => {
    const steps = [];
    let joint = ' ';
    for (const token of one.trim().split(/\s*(>)\s*|\s+/).filter(Boolean)) {
      if (token === '>') { joint = '>'; continue; }
      const step = { joint, tag: '', classes: [], attrs: [], within: false };
      for (const [, tag] of token.matchAll(/^([a-z][a-z0-9-]*)/gi)) step.tag = tag.toLowerCase();
      for (const [, name] of token.matchAll(/\.([\w-]+)/g)) step.classes.push(name);
      for (const [, name, value] of token.matchAll(/\[([\w-]+)(?:="([^"]*)")?\]/g)) step.attrs.push([name, value]);
      step.within = token.includes(':focus-within');
      steps.push(step);
      joint = ' ';
    }
    return steps;
  });
}

function fits(node, step) {
  if (!(node instanceof Element)) return false;
  if (step.tag && node.localName !== step.tag) return false;
  if (!step.classes.every((name) => node.classList.contains(name))) return false;
  if (!step.attrs.every(([name, value]) => node.hasAttribute(name) && (value === undefined || node.getAttribute(name) === value))) return false;
  if (step.within) {
    let at = focus.node;
    while (at && at !== node) at = at.parentNode;
    if (!at) return false;
  }
  return true;
}

function matchSteps(node, steps, i = steps.length - 1) {
  if (!fits(node, steps[i])) return false;
  if (i === 0) return true;
  if (steps[i].joint === '>') return Boolean(node.parentNode) && matchSteps(node.parentNode, steps, i - 1);
  for (let up = node.parentNode; up; up = up.parentNode) if (matchSteps(up, steps, i - 1)) return true;
  return false;
}

export class Node {
  constructor() { Object.assign(this, { parentNode: null, childNodes: [], heard: {} }); }
  // As in a browser: anything that is not a node, null included, becomes a text node of String(value).
  #adopt(items) {
    return items.map((item) => {
      const node = item instanceof Node ? item : new Text(String(item));
      node.remove();
      node.parentNode = this;
      return node;
    });
  }
  append(...items) { this.childNodes.push(...this.#adopt(items)); }
  prepend(...items) { this.childNodes.unshift(...this.#adopt(items)); }
  replaceChildren(...items) { for (const old of this.childNodes) { lose(old); old.parentNode = null; } this.childNodes = []; this.append(...items); }
  before(...items) { const list = this.parentNode.childNodes; list.splice(list.indexOf(this), 0, ...this.parentNode.#adopt(items)); }
  after(...items) { const list = this.parentNode.childNodes; list.splice(list.indexOf(this) + 1, 0, ...this.parentNode.#adopt(items)); }
  remove() { const list = this.parentNode?.childNodes; if (list) { lose(this); list.splice(list.indexOf(this), 1); } this.parentNode = null; }
  // As in a browser: before `next`, or last when there is none.
  insertBefore(node, next) { if (next) next.before(node); else this.append(node); return node; }
  get firstChild() { return this.childNodes[0] ?? null; }
  get lastChild() { return this.childNodes.at(-1) ?? null; }
  contains(node) { for (let at = node; at; at = at.parentNode) if (at === this) return true; return false; }
  #elements() { return this.childNodes.filter((one) => one instanceof Element); }
  // Live, as a browser's is: a list read before the children change reads them as they are now.
  get children() {
    return new Proxy([], { get: (_, key) => { const list = this.#elements(); const value = list[key]; return typeof value === 'function' ? value.bind(list) : value; } });
  }
  get firstElementChild() { return this.#elements()[0] ?? null; }
  get lastElementChild() { return this.#elements().at(-1) ?? null; }
  #sibling(step) {
    const list = this.parentNode ? this.parentNode.#elements() : [];
    return list[list.indexOf(this) + step] ?? null;
  }
  get previousElementSibling() { return this.#sibling(-1); }
  get nextElementSibling() { return this.#sibling(1); }
  get textContent() { return this.childNodes.map((one) => one.textContent).join(''); }
  set textContent(words) { this.replaceChildren(...(String(words ?? '') ? [String(words)] : [])); }
  getRootNode() { let at = this; while (at.parentNode) at = at.parentNode; return at; }
  get isConnected() { const root = this.getRootNode(); return root.host ? root.host.isConnected : root.connected === true; }
  #all() { return this.#elements().flatMap((one) => [one, ...one.#all()]); }
  querySelectorAll(selector) { const lists = parse(selector); return this.#all().filter((one) => lists.some((steps) => matchSteps(one, steps))); }
  querySelector(selector) { return this.querySelectorAll(selector)[0] ?? null; }
  addEventListener(type, run) { (this.heard[type] ??= []).push(run); }
  removeEventListener(type, run) { this.heard[type] = (this.heard[type] || []).filter((one) => one !== run); }
  dispatchEvent(event) { for (const run of this.heard[event.type] || []) run.call(this, event); return true; }
}

export class Text extends Node {
  constructor(data) { super(); this.data = data; }
  get textContent() { return this.data; }
  set textContent(words) { this.data = String(words); }
}

const REFLECTED = ['title', 'value', 'href', 'target', 'rel', 'type'];
const FOCUSABLE = ['button', 'a', 'input', 'select', 'textarea', 'summary'];

export class Element extends Node {
  constructor(tag) {
    super();
    Object.assign(this, { localName: tag.toLowerCase(), attributes: new Map(), style: {}, scrollLeft: 0, scrollTop: 0 });
    for (const name of REFLECTED) {
      // A view that has a property of that name of its own (a picker's "value") keeps it, as in a browser.
      if (name in this) continue;
      Object.defineProperty(this, name, { get: () => this.getAttribute(name) ?? '', set: (value) => this.setAttribute(name, value) });
    }
  }
  setAttribute(name, value) { this.attributes.set(name, String(value)); }
  getAttribute(name) { return this.attributes.get(name) ?? null; }
  hasAttribute(name) { return this.attributes.has(name); }
  removeAttribute(name) { this.attributes.delete(name); }
  toggleAttribute(name, on = !this.hasAttribute(name)) { if (on) this.setAttribute(name, ''); else this.removeAttribute(name); return on; }
  get className() { return this.getAttribute('class') ?? ''; }
  set className(value) { this.setAttribute('class', value); }
  get classList() {
    const names = () => this.className.split(/\s+/).filter(Boolean);
    const set = (list) => { this.className = list.join(' '); };
    return {
      contains: (name) => names().includes(name),
      add: (...more) => set([...new Set([...names(), ...more])]),
      remove: (...less) => set(names().filter((one) => !less.includes(one))),
      toggle: (name, on = !names().includes(name)) => { set(on ? [...new Set([...names(), name])] : names().filter((one) => one !== name)); return on; },
    };
  }
  get dataset() {
    const name = (key) => `data-${String(key).replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`;
    return new Proxy({}, {
      get: (_, key) => this.getAttribute(name(key)) ?? undefined,
      set: (_, key, value) => { this.setAttribute(name(key), value); return true; },
    });
  }
  get hidden() { return this.hasAttribute('hidden'); }
  set hidden(on) { this.toggleAttribute('hidden', Boolean(on)); }
  get tabIndex() {
    const said = Number.parseInt(this.getAttribute('tabindex'), 10);
    return Number.isInteger(said) ? said : FOCUSABLE.includes(this.localName) ? 0 : -1;
  }
  set tabIndex(value) { this.setAttribute('tabindex', String(value)); }
  get parentElement() { return this.parentNode instanceof Element ? this.parentNode : null; }
  closest(selector) { for (let at = this; at instanceof Element; at = at.parentNode) if (at.matches(selector)) return at; return null; }
  matches(selector) { return parse(selector).some((steps) => matchSteps(this, steps)); }
  focus(options = {}) {
    focus.node = this;
    focus.options = options;
    this.dispatchEvent(new Event('focus'));
  }
  blur() { if (focus.node === this) focus.node = null; }
  click() { this.dispatchEvent(new Event('click')); }
  getBoundingClientRect() { return world.layout(this)?.rect ?? { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 }; }
  get clientWidth() { return world.layout(this)?.clientWidth ?? 0; }
  get clientHeight() { return world.layout(this)?.clientHeight ?? 0; }
  scrollTo(left, top) { Object.assign(this, { scrollLeft: left, scrollTop: top }); }
  scrollBy(left, top) { this.scrollLeft += left; this.scrollTop += top; }
}

class ShadowRoot extends Node {
  constructor(host) { super(); this.host = host; }
  get activeElement() { return focus.node?.isConnected && focus.node.getRootNode() === this ? focus.node : null; }
  elementFromPoint() { return null; }
}

class HTMLElement extends Element {
  constructor() { super('view'); this.connected = false; }
  get isConnected() { return this.connected; }
  attachShadow() { this.shadowRoot = new ShadowRoot(this); return this.shadowRoot; }
}

const stand = {
  HTMLElement,
  getComputedStyle: (node) => node.style,
  // An observer of size hears nothing by itself: a test that changes the layout calls resized().
  ResizeObserver: class { constructor(run) { this.run = run; } observe() { watching.add(this); } unobserve() {} disconnect() { watching.delete(this); } },
  customElements: { define: (tag, made) => { stand.customElements[tag] = made; }, get: (tag) => stand.customElements[tag] },
  // A frame is the next turn, and does not keep the process alive. A page that scrolls says where it is in
  // world.window: { scrollY, innerHeight }. Nobody here has asked for less motion.
  requestAnimationFrame: (run) => { const timer = setTimeout(run, 0); timer.unref?.(); return timer; },
  cancelAnimationFrame: (timer) => clearTimeout(timer),
  matchMedia: () => ({ matches: false }),
  document: {
    documentElement: new Element('html'),
    baseURI: 'https://site.example/signals/', hidden: false, addEventListener() {}, removeEventListener() {},
    createElement: (tag) => new Element(tag), createElementNS: (space, tag) => new Element(tag),
    createTextNode: (words) => new Text(words),
    // A range's box is where a test says the contents of its node are: world.layout(node).contents.
    createRange: () => {
      let node = null;
      return {
        selectNodeContents(one) { node = one; },
        getBoundingClientRect: () => world.layout(node)?.contents ?? { left: 0, right: 0, top: 0, bottom: 0, width: 0 },
      };
    },
  },
  fetch: async (url) => {
    const name = String(url).split('/').pop();
    const answer = await world.answers[name];
    if (!answer) return { ok: false, status: 500, json: async () => ({}), text: async () => '' };
    return { ok: true, status: 200, json: async () => structuredClone(answer), text: async () => JSON.stringify(answer) };
  },
};

// A dialog opens and closes, as a browser's does.
stand.HTMLDialogElement = class {};
Element.prototype.showModal = function showModal() { this.setAttribute('open', ''); };
Element.prototype.close = function close() { this.removeAttribute('open'); this.dispatchEvent(new Event('close')); };
Object.assign(globalThis, stand);
for (const name of ['scrollY', 'innerHeight']) Object.defineProperty(globalThis, name, { get: () => world.window[name], configurable: true });
