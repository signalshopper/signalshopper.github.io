// All choices, dates and replies are invented. No sender, network or database.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { Script } from 'node:vm';

// Run the browser code with a fresh clock and document per case. These scripts use
// named imports only. Resolve them here so the VM has no loader, network or storage.
const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const dependencies = {
  './notice-ui.js': read('assets/notice-ui.js'),
  '/signals/src/deliveries.js': read('signals/src/deliveries.js'),
  '/signals/src/desk.js': "const SIGN_IN_EVENT = 'fixture';",
  './email-notice.js': "function notice() { return {subject:'Fixture',text:'Preview'}; }",
  './email-ledger.js': "function ledger() { throw Error('No ledger'); }",
};
const declarations = source => source.replace(/^export (?=const |function )/gm, '');
const source = read('assets/my-signals-email.js').replace(
  /^import \{([^}]+)\} from ['"]([^'"]+)['"];$/gm,
  (_, names, id) => {
    assert.ok(Object.hasOwn(dependencies, id), 'Unexpected dependency: ' + id);
    return `const {${names}} = (() => {\n${declarations(dependencies[id])}\nreturn {${names}};\n})();`;
  },
);
const ui = new Script(`'use strict';\n${declarations(source)}\nmountEmail;`, { filename:'my-signals-email.js' });

const stop = 'Unsubscribe and cancel pending emails';
const refresh = 'Refresh status';
const choice = { id:'evening', signal:'buys', at:'update', symbol:'', confirmed:true, combine:false };
const second = { ...choice, id:'morning', signal:'sells', at:'0830' };
const saved = {
  enabled:true, ready:false, allowed:true, saved:1, choices:[choice], history:[],
};
const off = { ...saved, saved:0, choices:[] };
const blocked = { ...off, enabled:false, allowed:false };
const history = status => [{ status, count:1, due:'2026-03-06T23:15:00Z' }];
const settle = () => new Promise(resolve => setImmediate(resolve));

// Where a test asks for a window, every part that is drawn stands 20 high under the one before it. A part that is not
// drawn measures 0, as in a browser. Elsewhere nothing has a place. The styles count for one thing here: once the room
// beside Send now is kept, it is as high without its words as with them.
let view = null, focused = null;
const HIGH = 20;
function place(node) {
  let y = view ? view.above - view.scroll : 0, found;
  const walk = one => {
    if (one.hidden) return;
    const from = y, inside = one.children.filter(child => child instanceof Element);
    if (one.className === 'mail-answer' && one.parent?.parent?.dataset.answered === 'yes') y += 2*HIGH;
    else if (inside.length) inside.forEach(walk);
    else if (one.textContent) y += HIGH;
    y = Math.max(y, from + (parseFloat(one.style.minHeight) || 0));
    if (one === node) found = {top:from,bottom:y};
  };
  if (view) walk(view.root);
  return found;
}

class Element {
  constructor(tag) { this.tag = tag; }
  attributes = {};
  children = [];
  style = {};
  dataset = {};
  events = {};
  own(nodes) { for (const node of nodes) if (node instanceof Element) node.parent = this; return nodes; }
  append(...nodes) { this.children.push(...this.own(nodes)); }
  replaceChildren(...nodes) { this.children = this.own(nodes); }
  getClientRects() { const at = place(this); return at ? [at] : []; }
  getBoundingClientRect() { return place(this) || {top:0,bottom:0}; }
  get offsetHeight() { const {top,bottom} = this.getBoundingClientRect(); return bottom - top; }
  contains(node) { for (let one = node; one; one = one.parent) if (one === this) return true; return false; }
  get textContent() { return this.children.map(n => n instanceof Element ? n.textContent : n).join(''); }
  set textContent(value) { this.replaceChildren(value); }
  setAttribute(name, value) { this.attributes[name] = value; }
  removeAttribute(name) { delete this.attributes[name]; }
  addEventListener(name, fn) { this.events[name] = fn; }
  add(option) { if (!this.children.length) this.value = option.value; this.append(option); }
  matches(selector) {
    return selector.split(',').includes(this.tag) || (!!this.className && selector === '.' + this.className)
      || (selector === '[role=status]' && this.role === 'status');
  }
  closest(selector) { for (let one = this; one; one = one.parent) if (one.matches(selector)) return one; return null; }
  querySelectorAll(selector) {
    return this.children.filter(n => n instanceof Element)
      .flatMap(n => [...(n.matches(selector) ? [n] : []), ...n.querySelectorAll(selector)]);
  }
  focus(options) { focused = {node:this,options}; }
  querySelector(selector) {
    if (selector === 'fieldset select') return this.querySelector('fieldset')?.querySelector('select');
    return this.querySelectorAll(selector)[0];
  }
}

async function mount(initial, { waitForLoad = false, waitForReader = false, restored = false, scroll, hash = '', at, readyState = 'complete' } = {}) {
  let now = Date.parse('2026-03-06T23:14:59Z');
  view = focused = null;
  const timers = new Map(), events = {};
  let identity = {id:'fixture'}, ids = 0;
  function deferReader() {
    const lookup = {};
    identity = new Promise((resolve,reject) => Object.assign(lookup,{resolve,reject}));
    return lookup;
  }
  const lookup = waitForReader ? deferReader() : {};
  async function advance(ms) {
    now += ms;
    for (const [fn, due] of timers) {
      if (due > now) continue;
      timers.delete(fn);
      fn();
    }
    await settle();
  }
  class Clock extends Date {
    constructor(...args) { super(...(args.length ? args : [now])); }
    static now() { return now; }
  }
  const root = new Element('details'), title = new Element('summary');
  const body = new Element('div'), status = new Element('p');
  body.className = 'email-body';
  status.role = 'status';
  root.id = 'signal-email';
  root.hidden = true;
  root.append(title, body, status);
  if (scroll !== undefined) {
    root.open = true;
    view = {root,above:100,scroll};
  }
  if (restored) {
    root.hidden = false;
    title.textContent = 'Old title';
    status.textContent = 'Old confirmation';
    body.append('Old settings');
  }
  const card = new Element('section'), slot = new Element('div');
  card.dataset.card = 'five-buys';
  slot.className = 'signal-body';
  card.append(slot);
  const document = {
    readyState, body:new Element('body'), createElement:tag => new Element(tag),
    querySelectorAll:q => q === '.signal-card[data-card]' ? [card] : [],
    addEventListener(type, fn) { events[type] = fn; },
  };
  document.activeElement = at || document.body;
  const location = { hash, reload() {} };
  const mountEmail = ui.runInNewContext({
    Date:Clock,
    Option:class { constructor(label,value) { this.value=value; this.label=label; } },
    crypto:{ randomUUID:() => 'fixture-' + (++ids) },
    document,
    setTimeout(fn, ms) { timers.set(fn, now + ms); return fn; },
    clearTimeout(fn) { timers.delete(fn); },
    addEventListener(type, fn) { events[type] = fn; },
    location,
    innerHeight:400,
    get scrollY() { return view?.scroll || 0; },
    scrollBy({top,behavior}) {
      assert.equal(behavior, 'instant');
      view.scroll = Math.max(0, view.scroll + top);
    },
  });
  const calls = [];
  const desk = {
    who:async () => identity,
    deliveryEmail(reader, action, data) {
      return new Promise((resolve, reject) => calls.push({reader, action, data:{...data}, resolve, reject}));
    },
  };
  const api = mountEmail(root, desk);
  api.symbol('DEMO');
  const button = label => body.querySelectorAll('button').find(n => n.textContent === label);
  const click = label => {
    const node = button(label);
    assert.ok(!root.hidden && node && !node.disabled, 'Control unavailable: ' + label);
    node.events.click();
  };
  const reply = async answer => { calls.at(-1).resolve(answer); await settle(); };
  const actions = () => calls.map(c => c.action);
  await settle();
  assert.deepEqual(actions(), waitForReader ? [] : ['state']);
  if (!waitForLoad && !waitForReader) await reply(initial);
  return { root, title, body, status, calls, actions, button, click, reply, timers, advance,
    finishReader:lookup.resolve, lookup, deferReader, document, shortcut:slot.querySelector('button'),
    symbol:api.symbol, restore:(persisted=true)=>events.pageshow({persisted}), storage:events.storage,
    now:() => now,
    suspend(ms) { now += ms; },
    go(to) { location.hash = to; events.hashchange(); },
    async loaded() { document.readyState = 'complete'; events.load?.(); await advance(0); },
    async resume(event) { await events[event]?.(); await settle(); },
    async switchReader(event = 'storage') { identity = {id:'other'}; await events[event](); await settle(); },
    nextWeekday() { now = Date.parse('2026-03-09T22:15:01Z'); },
  };
}

test('delayed opt-out clears the previous message and ignores rapid competing clicks', async () => {
  const ui = await mount(saved);
  const stopButton = ui.button(stop), remove = ui.button('Remove');
  ui.click(stop);
  stopButton.events.click();
  remove.events.click();
  assert.deepEqual(ui.actions(), ['state','stop']);
  assert.equal(ui.body.attributes['aria-busy'], 'true');
  assert.ok(stopButton.disabled && remove.disabled);
  assert.match(ui.status.textContent, /waiting|pending/i);
  await ui.reply(off);
  assert.match(ui.title.textContent, /Off/);
  assert.equal(ui.button(stop), undefined);
});

test('an unchanged stop reply is not a cancellation receipt', async () => {
  const ui = await mount(saved);
  ui.click(stop);
  await ui.reply(saved);
  assert.match(ui.status.textContent, /not confirmed/i);
  assert.ok(ui.button(stop));
  assert.deepEqual(ui.actions(), ['state','stop']);
});

for (const stage of ['queued','retry','sending']) {
  test(stage + ' in a stop reply remains unconfirmed', async () => {
    const ui = await mount(saved);
    ui.click(stop);
    await ui.reply({ ...off, history:history(stage) });
    assert.match(ui.status.textContent, /not confirmed/i);
    assert.doesNotMatch(ui.title.textContent, /\bOff\b/);
    assert.ok(ui.button(stop));
  });

  test('blocked with only ' + stage + ' outstanding still has a visible opt-out', async () => {
    const ui = await mount({ ...blocked, history:history(stage) });
    ui.click(stop);
    await ui.reply(blocked);
    assert.deepEqual(ui.actions(), ['state','stop']);
    assert.doesNotMatch(ui.body.textContent, /Saved choices remain/);
    assert.match(ui.title.textContent, /Off/);
    assert.equal(ui.button(stop), undefined);
  });
}

test('a blocked reader can clear retained choices without replaying them', async () => {
  const ui = await mount({ ...blocked, saved:1 });
  ui.click(stop);
  await ui.reply(blocked);
  assert.match(ui.title.textContent, /Off/);
  assert.doesNotMatch(ui.body.textContent, /Saved choices remain/);
  assert.equal(ui.button(stop), undefined);
  assert.deepEqual(ui.actions(), ['state','stop']);
});

test('a lost acknowledgement requires a fresh read and never repeats stop', async () => {
  const ui = await mount(saved);
  ui.click(stop);
  ui.calls.at(-1).reject(new Error('Lost response'));
  await settle();
  assert.match(ui.status.textContent, /not confirmed/i);
  ui.click('Check again');
  await ui.reply(off);
  assert.match(ui.title.textContent, /Off/);
  assert.deepEqual(ui.actions(), ['state','stop','state']);
});

test('a stale removal reply still showing the selected choice is unconfirmed', async () => {
  const ui = await mount(saved);
  ui.click('Remove');
  await ui.reply(saved);
  assert.match(ui.status.textContent, /not confirmed/i);
  assert.deepEqual(ui.calls[1].data, {id:'evening'});
});

test('removing one choice keeps its sibling across the next synthetic weekday refresh', async () => {
  const ui = await mount({ ...saved, saved:2, choices:[choice, second] });
  ui.click('Remove');
  const kept = { ...saved, choices:[second] };
  await ui.reply(kept);
  assert.equal(ui.status.textContent, 'Choice removed.');
  ui.nextWeekday();
  ui.click(refresh);
  await ui.reply(kept);
  assert.match(ui.body.textContent, /5 Sells/);
  assert.doesNotMatch(ui.body.textContent, /5 Buys/);
  assert.deepEqual(ui.actions(), ['state','remove','state']);
});

test('rapid subscribe then stop stays off on the next synthetic publication readback', async () => {
  const ui = await mount({ ...saved, ready:true, choices:[{...choice, confirmed:false}] });
  const pick = ui.button('Subscribe');
  ui.click('Subscribe');
  pick.events.click();
  assert.deepEqual(ui.actions(), ['state','subscribe']);
  assert.equal(ui.calls[1].data.confirm, true);
  await ui.reply({ ...saved, ready:true });
  assert.match(ui.status.textContent, /Subscription confirmed/);
  ui.click(stop);
  assert.doesNotMatch(ui.status.textContent, /Subscription confirmed/);
  await ui.reply(off);
  ui.nextWeekday();
  ui.click(refresh);
  await ui.reply({ ...off, history:history('cancelled') });
  assert.match(ui.title.textContent, /Off/);
  assert.equal(ui.body.querySelector('.email-times'), undefined);
  assert.equal(ui.button(stop), undefined);
  assert.deepEqual(ui.actions(), ['state','subscribe','stop','state']);
});

test('later replay of a previously saved choice is surfaced without resubscribing', async () => {
  const ui = await mount(saved);
  ui.click(stop);
  await ui.reply(off);
  ui.nextWeekday();
  ui.click(refresh);
  await ui.reply(saved);
  assert.match(ui.title.textContent, /1 scheduled/);
  assert.doesNotMatch(ui.status.textContent, /cancelled/i);
  assert.deepEqual(ui.actions(), ['state','stop','state']);
});

for (const stage of ['queued','retry','sending']) {
  test('a refresh revealing only ' + stage + ' retains blocked cancellation and no scheduling form', async () => {
    const ui = await mount({ ...blocked, saved:1 });
    ui.click(refresh);
    await ui.reply({ ...blocked, history:history(stage) });
    assert.equal(ui.root.hidden, false);
    assert.match(ui.title.textContent, /pending/i);
    assert.ok(ui.button(stop));
    assert.ok(ui.button(refresh));
    assert.equal(ui.button('Subscribe to email'), undefined);
    assert.equal(ui.body.querySelector('.mail-recent'), undefined);
    ui.click(stop);
    await ui.reply(blocked);
    ui.nextWeekday();
    ui.click(refresh);
    await ui.reply({ ...blocked, history:history('cancelled') });
    assert.equal(ui.root.hidden, true);
    assert.equal(ui.button(stop), undefined);
    assert.deepEqual(ui.actions(), ['state','state','stop','state']);
  });
}

for (const stage of ['cancelled','expired','failed','accepted','delivered']) {
  test('no saved choices and ' + stage + ' history alone do not reveal blocked controls', async () => {
    const ui = await mount({ ...blocked, history:history(stage) });
    assert.equal(ui.root.hidden, true);
    assert.equal(ui.button(stop), undefined);
    assert.deepEqual(ui.actions(), ['state']);
  });
}

test('an incomplete stop reply never presents a different action as the outcome', async () => {
  const ui = await mount(saved);
  ui.click(stop);
  await ui.reply({ limited:true });
  assert.match(ui.status.textContent, /not confirmed/i);
  assert.ok(ui.button('Check again'));
  ui.click('Check again');
  await ui.reply(saved);
  assert.ok(ui.button(stop));
  assert.deepEqual(ui.actions(), ['state','stop','state']);
});

test('a retained unconfirmed choice is distinguishable from an empty schedule', async () => {
  const ui = await mount({ ...saved, choices:[{...choice,confirmed:false}] });
  assert.doesNotMatch(ui.title.textContent, /\bOff\b/);
  assert.ok(ui.button(stop));
  assert.equal(ui.body.querySelector('.email-times'), undefined);
});

test('an inconsistent zero count does not hide retained choices or acknowledge cancellation', async () => {
  const ui = await mount(saved);
  ui.click(stop);
  await ui.reply({ ...off, choices:[choice] });
  assert.match(ui.status.textContent, /not confirmed/i);
  assert.doesNotMatch(ui.title.textContent, /\bOff\b/);
  assert.ok(ui.button(stop));
});

for (const arrival of ['load', 'refresh']) {
  test('blocked on ' + arrival + ' with an inconsistent zero count retains only minimal cancellation controls', async () => {
    const inconsistent = { ...blocked, choices:[choice], history:history('failed') };
    const ui = await mount(arrival === 'load' ? inconsistent : { ...blocked, saved:1 });
    if (arrival === 'refresh') {
      ui.click(refresh);
      await ui.reply(inconsistent);
    }
    assert.equal(ui.root.hidden, false);
    assert.doesNotMatch(ui.title.textContent, /Off|scheduled|to review/);
    assert.doesNotMatch(ui.body.textContent, /5 Buys|Recent emails|Failed/);
    assert.deepEqual(ui.body.querySelectorAll('button').map(node => node.textContent), [stop, refresh]);
    ui.click(stop);
    await ui.reply(blocked);
    assert.equal(ui.button(stop), undefined);
  });
}

test('blocked pending-only cancellation does not reveal unrelated history totals', async () => {
  const ui = await mount({ ...blocked, history:[...history('retry'), ...history('bounced'), ...history('failed')] });
  assert.equal(ui.root.hidden, false);
  assert.doesNotMatch(ui.title.textContent, /to review|\d/);
  assert.match(ui.title.textContent, /pending/i);
  assert.doesNotMatch(ui.body.textContent, /Bounced|Failed|Recent email/);
  assert.deepEqual(ui.body.querySelectorAll('button').map(node => node.textContent), [stop, refresh]);
});

// Use the actual schedule form. A change after consent must require another tick.
function optInEvening(ui) {
  const form = ui.body.querySelector('fieldset');
  const [signal, , time] = form.querySelectorAll('select');
  const [combine, consent] = form.querySelectorAll('input');
  const submit = ui.button('Subscribe to email');
  assert.ok(submit.disabled && !consent.checked);
  signal.value = choice.signal;
  signal.onchange();
  combine.checked = false;
  combine.onchange();
  consent.checked = true;
  consent.onchange();
  assert.equal(submit.disabled, false);
  time.value = choice.at;
  time.onchange();
  assert.ok(submit.disabled && !consent.checked);
  const before = ui.calls.length;
  submit.events.click();
  assert.equal(ui.calls.length, before);
  consent.checked = true;
  consent.onchange();
  ui.click('Subscribe to email');
  assert.equal(ui.calls.length, before + 1);
  assert.deepEqual(ui.calls.at(-1).data, {
    signal:'buys', symbol:'', at:'update', combine:false, confirm:true,
  });
}

test('a delayed stop with a lost reply needs a fresh read and new consent before a later subscription', async () => {
  const ui = await mount({ ...saved, ready:true });
  ui.click(stop);
  await settle();
  assert.ok(ui.button(refresh).disabled);
  assert.ok(ui.button('Subscribe to email').disabled);
  assert.deepEqual(ui.actions(), ['state','stop']);
  ui.calls.at(-1).reject(new Error('Lost stop reply'));
  await settle();
  assert.match(ui.status.textContent, /not confirmed/i);
  assert.equal(ui.button('Subscribe to email'), undefined);
  ui.click('Check again');
  await ui.reply({ ...off, ready:true });
  assert.match(ui.title.textContent, /Off/);
  assert.deepEqual(ui.actions(), ['state','stop','state']);
  optInEvening(ui);
  await ui.reply(saved);
  ui.nextWeekday();
  ui.click(refresh);
  await ui.reply(saved);
  assert.match(ui.title.textContent, /1 scheduled/);
  assert.deepEqual(ui.actions(), ['state','stop','state','subscribe','state']);
});

for (const retained of [false, true]) {
  test('lost subscription reply, later read shows ' + (retained ? 'one choice' : 'off') + ' without replay', async () => {
    const ui = await mount({ ...off, ready:true });
    optInEvening(ui);
    ui.calls.at(-1).reject(new Error('Lost subscription reply'));
    await settle();
    assert.match(ui.status.textContent, /Subscription not confirmed/i);
    assert.equal(ui.button('Subscribe to email'), undefined);
    const result = { ...(retained ? saved : off), ready:true };
    ui.click('Check again');
    await ui.reply(result);
    assert.match(ui.title.textContent, retained ? /1 scheduled/ : /Off/);
    assert.ok(ui.button('Subscribe to email').disabled);
    ui.nextWeekday();
    ui.click(refresh);
    await ui.reply(result);
    assert.match(ui.title.textContent, retained ? /1 scheduled/ : /Off/);
    assert.equal(!!ui.button(stop), retained);
    assert.ok(ui.button('Subscribe to email').disabled);
    assert.deepEqual(ui.actions(), ['state','subscribe','state','state']);
  });
}

// Ambiguous replies must never prove the queue is empty or identify a row to remove.
function checkRecovery(ui) {
  assert.equal(ui.root.hidden, false);
  assert.doesNotMatch(ui.title.textContent, /Off|scheduled|to review/);
  assert.match(ui.status.textContent, /not confirmed/i);
  assert.doesNotMatch(ui.status.textContent, /Choice removed|No saved choices/);
  assert.deepEqual(ui.body.querySelectorAll('button').map(b => b.textContent), [stop, refresh]);
  assert.doesNotMatch(ui.body.textContent, /5 Buys|Recent emails|Bounced/);
}

for (const [kind, rows] of [
  ['null row', [null]], ['malformed row', ['cancelled']], ['missing list', undefined], ['malformed list', {}],
]) {
  test(kind + ' history cannot confirm stop and leaves a safe blocked recovery view', async () => {
    const ui = await mount(saved);
    ui.click(stop);
    await ui.reply({ ...off, history:rows });
    checkRecovery(ui);
    ui.click(refresh);
    await ui.reply({ ...blocked, history:rows });
    checkRecovery(ui);
    ui.click(stop);
    await ui.reply(blocked);
    assert.match(ui.title.textContent, /Off/);
    assert.deepEqual(ui.actions(), ['state','stop','state','stop']);
  });
}

// A status this page doesn't recognise is shown, not locked down. It still counts
// as outstanding, so it can never confirm a stop.
const unknownStatuses = [
  ['unknown', history('unclassified')], ['missing', [{count:1}]],
  ['wrong status type', [{status:['queued'], count:1, due:'2026-03-06T23:15:00Z'}]],
  ['inherited key', history('toString')],
  ['mixed results', [...history('delivered'), ...history('unknown')]],
];
for (const [kind, rows] of unknownStatuses) {
  test(kind + ' status cannot confirm stop and keeps cancellation visible', async () => {
    const ui = await mount(saved);
    ui.click(stop);
    await ui.reply({ ...off, history:rows });
    assert.match(ui.status.textContent, /not confirmed/i);
    assert.doesNotMatch(ui.status.textContent, /No saved choices/);
    assert.doesNotMatch(ui.title.textContent, /\bOff\b|Status uncertain/);
    assert.ok(ui.button(stop));
    ui.click(refresh);
    await ui.reply({ ...blocked, history:rows });
    assert.equal(ui.root.hidden, false);
    assert.match(ui.title.textContent, /pending/i);
    assert.deepEqual(ui.body.querySelectorAll('button').map(b => b.textContent), [stop, refresh]);
    ui.click(stop);
    await ui.reply(blocked);
    assert.match(ui.title.textContent, /Off/);
    assert.deepEqual(ui.actions(), ['state','stop','state','stop']);
  });

  test(kind + ' status on a read shows the full panel', async () => {
    const ui = await mount({ ...saved, ready:true, history:rows });
    assert.doesNotMatch(ui.title.textContent, /Status uncertain/);
    assert.match(ui.title.textContent, /1 scheduled/);
    assert.equal(ui.status.textContent, '');
    for (const label of [stop, 'Remove', 'Send now', 'Subscribe to email', refresh]) assert.ok(ui.button(label), label);
    assert.ok(ui.body.querySelector('.mail-recent'));
    if (kind !== 'wrong status type') assert.match(ui.body.textContent, /Status unknown/);
  });
}

test('fresh blocked view with unknown history reveals cancellation and refresh only', async () => {
  const ui = await mount({ ...blocked, history:[...history('bounced'), {count:1}] });
  assert.equal(ui.root.hidden, false);
  assert.match(ui.title.textContent, /pending/i);
  assert.doesNotMatch(ui.title.textContent, /Off|scheduled|to review|Status uncertain/);
  assert.doesNotMatch(ui.body.textContent, /Bounced|Recent emails|Status unknown/);
  assert.deepEqual(ui.body.querySelectorAll('button').map(b => b.textContent), [stop, refresh]);
  ui.click(refresh);
  await ui.reply(blocked);
  assert.equal(ui.root.hidden, true);
  assert.deepEqual(ui.actions(), ['state','state']);
});

for (const [kind, remaining] of [
  ['missing ID', [{ ...second, id:undefined }]],
  ['empty ID', [{ ...second, id:'' }]],
  ['blank ID', [{ ...second, id:'  ' }]],
  ['object ID', [{ ...second, id:{value:'morning'} }]],
  ['padded ID', [{ ...second, id:' morning' }]],
  ['null row', [null]],
  ['duplicate IDs', [second, second]],
  ['different ID', [{ ...second, id:'unexpected' }]],
]) {
  test(kind + ' after removal keeps the outcome uncertain until a fresh read', async () => {
    const ui = await mount({ ...saved, saved:2, choices:[choice, second] });
    ui.click('Remove');
    await ui.reply({ ...saved, saved:remaining.length, choices:remaining });
    checkRecovery(ui);
    ui.click(refresh);
    await ui.reply({ ...saved, choices:[second] });
    assert.match(ui.body.textContent, /5 Sells/);
    assert.deepEqual(ui.actions(), ['state','remove','state']);
  });
}

test('an unidentified choice cannot offer individual edits or removal on initial load', async () => {
  const ui = await mount({ ...saved, ready:true, canEdit:true, choices:[{...choice, id:null}] });
  checkRecovery(ui);
  ui.click(stop);
  await ui.reply(off);
  assert.match(ui.title.textContent, /Off/);
  assert.deepEqual(ui.actions(), ['state','stop']);
});

test('unknown history prevents a removal receipt even with the correct sibling', async () => {
  const ui = await mount({ ...saved, saved:2, choices:[choice, second] });
  ui.click('Remove');
  await ui.reply({ ...saved, choices:[second], history:history('constructor') });
  assert.notEqual(ui.status.textContent, 'Choice removed.');
  assert.match(ui.status.textContent, /pending or of unknown status/);
  assert.match(ui.body.textContent, /5 Sells/);
  assert.doesNotMatch(ui.body.textContent, /5 Buys/);
  assert.ok(ui.button(stop));
  assert.deepEqual(ui.actions(), ['state','remove']);
});

for (const stage of ['queued','retry','sending']) {
  test(stage + ' history after removal keeps the receipt hedged and cancellation visible', async () => {
    const ui = await mount({ ...saved, saved:2, choices:[choice, second] });
    ui.click('Remove');
    await ui.reply({ ...saved, choices:[second], history:history(stage) });
    assert.notEqual(ui.status.textContent, 'Choice removed.');
    assert.ok(ui.button(stop));
  });
}

test('a removal where another choice also vanished is confirmed', async () => {
  const third = { ...second, id:'later', at:'0930' };
  const ui = await mount({ ...saved, saved:3, choices:[choice, second, third] });
  ui.click('Remove');
  await ui.reply({ ...saved, choices:[third], history:history('cancelled') });
  assert.equal(ui.status.textContent, 'Choice removed.');
  assert.match(ui.title.textContent, /1 scheduled/);
  ui.click('Remove');
  await ui.reply({ ...off, history:history('cancelled') });
  assert.equal(ui.status.textContent, 'Choice removed.');
  assert.match(ui.title.textContent, /Off/);
  assert.deepEqual(ui.calls.map(c => c.data.id), [undefined, 'evening', 'later']);
});

test('a removal reply that adds a choice is not confirmed', async () => {
  const ui = await mount({ ...saved, saved:2, choices:[choice, second] });
  ui.click('Remove');
  const added = { ...second, id:'new' };
  await ui.reply({ ...saved, saved:2, choices:[second, added] });
  checkRecovery(ui);
});

test('saved differing from the choice list on a read shows the full panel', async () => {
  for (const count of [0, 3]) {
    const ui = await mount({ ...saved, ready:true, saved:count, choices:[choice, second] });
    assert.doesNotMatch(ui.title.textContent, /Status uncertain|\bOff\b/);
    assert.match(ui.title.textContent, /2 scheduled/);
    assert.equal(ui.body.querySelectorAll('button').filter(b => b.textContent === 'Remove').length, 2);
    for (const label of [stop, 'Send now', 'Subscribe to email', refresh]) assert.ok(ui.button(label), label);
  }
});

test('saved differing from the choice list cannot confirm stop', async () => {
  for (const reply of [{ ...off, saved:1 }, { ...off, choices:[choice] }]) {
    const ui = await mount(saved);
    ui.click(stop);
    await ui.reply(reply);
    assert.match(ui.status.textContent, /not confirmed/i);
    assert.doesNotMatch(ui.title.textContent, /\bOff\b/);
    assert.ok(ui.button(stop));
  }
});

test('a numeric choice id round-trips through Remove unchanged', async () => {
  const numbered = { ...choice, id:7 }, other = { ...second, id:0 };
  const ui = await mount({ ...saved, saved:2, choices:[numbered, other] });
  assert.doesNotMatch(ui.title.textContent, /Status uncertain/);
  ui.click('Remove');
  assert.deepEqual(ui.calls[1].data, {id:7});
  assert.equal(typeof ui.calls[1].data.id, 'number');
  await ui.reply({ ...saved, choices:[other] });
  assert.equal(ui.status.textContent, 'Choice removed.');
});

test('a numeric id still listed as text after removal is not confirmed', async () => {
  const ui = await mount({ ...saved, choices:[{ ...choice, id:7 }] });
  ui.click('Remove');
  await ui.reply({ ...saved, choices:[{ ...choice, id:'7' }] });
  checkRecovery(ui);
});

test('ids with spaces or punctuation are passed back as they came', async () => {
  const odd = { ...choice, id:' row 1/a ' };
  const ui = await mount({ ...saved, choices:[odd] });
  assert.match(ui.title.textContent, /1 scheduled/);
  ui.click('Remove');
  assert.deepEqual(ui.calls[1].data, {id:' row 1/a '});
});

for (const [kind, choices] of [
  ['missing', [{ ...choice, id:undefined }]], ['empty', [{ ...choice, id:'' }]],
  ['non-finite', [{ ...choice, id:NaN }]], ['boolean', [{ ...choice, id:true }]],
  ['duplicate', [choice, { ...second, id:'evening' }]],
  ['duplicate across types', [{ ...choice, id:7 }, { ...second, id:'7' }]],
]) {
  test('a ' + kind + ' choice id on a read still locks down to cancellation', async () => {
    const ui = await mount({ ...saved, saved:choices.length, choices });
    checkRecovery(ui);
    assert.match(ui.title.textContent, /Status uncertain/);
    assert.equal(ui.button('Remove'), undefined);
  });
}

test('reordered identifiable siblings and a known outcome still confirm removal', async () => {
  const third = { ...second, id:'later', at:'0930' };
  const ui = await mount({ ...saved, saved:3, choices:[choice, second, third] });
  ui.click('Remove');
  await ui.reply({ ...saved, saved:2, choices:[third, second], history:history('cancelled') });
  assert.equal(ui.status.textContent, 'Choice removed.');
  assert.match(ui.title.textContent, /2 scheduled/);
  assert.deepEqual(ui.actions(), ['state','remove']);
});

// Advance invented time without sleeping.
function checkTimeout(ui) {
  assert.equal(ui.body.attributes['aria-busy'], undefined);
  assert.equal(ui.timers.size, 0);
  assert.match(ui.status.textContent, /timed out/i);
  assert.doesNotMatch(ui.title.textContent, /Off|scheduled/);
  assert.ok(ui.body.querySelectorAll('button').every(b => !b.disabled));
}

for (const [name, initial] of [
  ['active', {...saved, ready:true}],
  ['blocked pending', {...blocked, history:history('sending')}],
  ['unknown', {...blocked, history:history('unknown')}],
]) {
  test(name + ' refresh times out with minimal cancellation and manual readback', async () => {
    const ui = await mount(initial);
    assert.equal(ui.timers.size, 0);
    ui.click(refresh);
    await ui.advance(19_999);
    assert.equal(ui.body.attributes['aria-busy'], 'true');
    assert.ok(ui.button(stop).disabled && ui.button(refresh).disabled);
    ui.button(refresh).events.click();
    ui.button(stop).events.click();
    await ui.advance(1);
    checkTimeout(ui);
    checkRecovery(ui);
    await ui.advance(60_000);
    assert.deepEqual(ui.actions(), ['state','state']);
    ui.click(refresh);
    await ui.reply(off);
    assert.match(ui.title.textContent, /Off/);
    assert.equal(ui.timers.size, 0);
    assert.deepEqual(ui.actions(), ['state','state','state']);
  });
}

test('two timed out reads after uncertain stop ignore late success and rejection', async () => {
  const ui = await mount(saved);
  ui.click(stop);
  await ui.reply({...off, history:history('unknown')});
  for (let retry = 0; retry < 2; retry++) {
    ui.click(refresh);
    await ui.advance(20_000);
    checkTimeout(ui);
    checkRecovery(ui);
  }
  ui.click(refresh);
  ui.calls[2].resolve(off);
  await settle();
  assert.equal(ui.body.attributes['aria-busy'], 'true');
  assert.equal(ui.timers.size, 1);
  assert.ok(ui.button(refresh).disabled && ui.button(stop).disabled);
  ui.button(stop).events.click();
  await ui.reply(saved);
  ui.calls[3].reject(new Error('Late failure'));
  await settle();
  assert.match(ui.title.textContent, /1 scheduled/);
  assert.equal(ui.status.textContent, '');
  assert.equal(ui.timers.size, 0);
  assert.deepEqual(ui.actions(), ['state','stop','state','state','state']);
});

test('a late read cannot unlock a newer stop before its own deadline', async () => {
  const ui = await mount(saved);
  ui.click(refresh);
  await ui.advance(20_000);
  checkRecovery(ui);
  ui.click(stop);
  assert.equal(ui.timers.size, 1);
  ui.calls[1].resolve(off);
  await ui.advance(19_999);
  assert.equal(ui.body.attributes['aria-busy'], 'true');
  assert.ok(ui.button(stop).disabled && ui.button(refresh).disabled);
  assert.match(ui.status.textContent, /waiting/i);
  await ui.reply(saved);
  assert.match(ui.status.textContent, /not confirmed/i);
  assert.deepEqual(ui.actions(), ['state','state','stop']);
});

test('denied refresh keeps Check again and a timed out check offers reads only', async () => {
  const ui = await mount(saved);
  ui.click(refresh);
  ui.calls[1].reject(new Error('Denied'));
  await settle();
  assert.equal(ui.timers.size, 0);
  assert.doesNotMatch(ui.status.textContent, /timed out/i);
  assert.equal(ui.button(stop), undefined);
  ui.click('Check again');
  await ui.advance(20_000);
  checkTimeout(ui);
  assert.equal(ui.button(stop), undefined);
  ui.click('Check again');
  await ui.reply(saved);
  assert.ok(ui.button(stop));
  assert.deepEqual(ui.actions(), ['state','state','state','state']);
});

for (const stage of ['first read','empty schedule','lost stop']) {
  test(stage + ' timeout offers only manual readback until a valid reply', async () => {
    const ui = await mount(stage === 'lost stop' ? saved : off, {waitForLoad:stage === 'first read'});
    if (stage === 'lost stop') {
      ui.click(stop);
      ui.calls[1].reject(new Error('Lost'));
      await settle();
      ui.click('Check again');
    } else if (stage === 'empty schedule') ui.click(refresh);
    const late = ui.calls.at(-1);
    await ui.advance(20_000);
    checkTimeout(ui);
    assert.deepEqual(ui.body.querySelectorAll('button').map(b => b.textContent), ['Check again']);
    ui.click('Check again');
    await ui.reply(off);
    late.resolve(saved);
    await settle();
    assert.match(ui.title.textContent, /Off/);
    assert.equal(ui.button(stop), undefined);
    assert.deepEqual(ui.actions(), stage === 'lost stop' ? ['state','stop','state','state']
      : stage === 'first read' ? ['state','state'] : ['state','state','state']);
  });
}

test('a late reader lookup cannot start a status request after timeout', async () => {
  const ui = await mount(null, {waitForReader:true});
  await ui.advance(20_000);
  checkTimeout(ui);
  ui.finishReader({id:'fixture'});
  await settle();
  assert.deepEqual(ui.actions(), []);
  ui.click('Check again');
  await settle();
  await ui.reply(saved);
  assert.deepEqual(ui.actions(), ['state']);
  assert.ok(ui.button(stop));
});

test('reader lookup and initial status share one deadline', async () => {
  const ui = await mount(null, {waitForReader:true});
  await ui.advance(15_000);
  ui.finishReader({id:'fixture'});
  await settle();
  assert.deepEqual(ui.actions(), ['state']);
  await ui.advance(4_999);
  assert.equal(ui.body.attributes['aria-busy'], 'true');
  await ui.advance(1);
  checkTimeout(ui);
  await ui.reply(saved);
  assert.equal(ui.button(stop), undefined);
  assert.ok(ui.button('Check again'));
});

test('reader change retires a pending refresh through timeout and late success', async () => {
  const ui = await mount(saved);
  ui.click(refresh);
  await ui.switchReader();
  await ui.advance(20_000);
  await ui.reply(saved);
  assert.equal(ui.root.hidden, true);
  assert.equal(ui.body.textContent, '');
  assert.equal(ui.status.textContent, '');
  assert.equal(ui.timers.size, 0);
  assert.deepEqual(ui.actions(), ['state','state']);
});

function readOnly(ui) {
  assert.equal(ui.root.hidden, false);
  assert.equal(ui.body.attributes['aria-busy'], undefined);
  assert.equal(ui.timers.size, 0);
  assert.match(ui.status.textContent, /not confirmed/i);
  assert.doesNotMatch(ui.root.textContent, /Off|scheduled|Choice removed|No saved choices|5 Buys|private detail/i);
  assert.deepEqual(ui.body.querySelectorAll('button').map(b=>b.textContent), ['Check again']);
  assert.ok(!ui.button('Check again').disabled);
}

for (const event of ['focus','pageshow','visibilitychange']) {
  for (const operation of [refresh,stop]) {
    test(event + ' observes elapsed time for ' + operation + ' before a delayed timer runs', async () => {
      const ui = await mount(saved);
      ui.click(operation);
      ui.suspend(19_999);
      await ui.resume(event);
      assert.equal(ui.body.attributes['aria-busy'], 'true');
      ui.suspend(1);
      await ui.resume(event);
      checkTimeout(ui);
      if (operation === stop) readOnly(ui);
      else checkRecovery(ui);
      await ui.reply(off);
      checkTimeout(ui);
      assert.deepEqual(ui.actions(), ['state',operation === stop ? 'stop' : 'state']);
    });
  }
}

for (const operation of [refresh,stop]) {
  for (const result of ['late success','late error']) {
    test(operation + ' ignores ' + result + ' even before a suspended timer fires', async () => {
      const ui = await mount(saved);
      ui.click(operation);
      ui.suspend(120_000);
      if (result === 'late error') ui.calls[1].reject(new Error('private detail'));
      else ui.calls[1].resolve(off);
      await settle();
      checkTimeout(ui);
      if (operation === stop) readOnly(ui);
      else checkRecovery(ui);
      ui.click(operation === stop ? 'Check again' : refresh);
      await ui.reply(saved);
      assert.match(ui.title.textContent, /scheduled/);
      assert.deepEqual(ui.actions(), ['state',operation === stop ? 'stop' : 'state','state']);
    });
  }
}

test('a late initial reader lookup cannot start a status call while the timer is suspended', async () => {
  const ui = await mount(null, {waitForReader:true});
  ui.suspend(20_000);
  ui.finishReader({id:'fixture'});
  await settle();
  checkTimeout(ui);
  readOnly(ui);
  assert.deepEqual(ui.actions(), []);
});

for (const action of ['stop','remove','subscribe','replace','now']) {
  test(action + ' may remain unsettled for a day with only manual status checks available', async () => {
    const ui = await mount({...saved,ready:true,canEdit:true,choices:[{...choice,confirmed:action!=='subscribe'}]});
    if (action === 'replace') {
      ui.click('Edit');
      const consent=ui.body.querySelectorAll('input').at(-1);
      consent.checked=true;
      consent.onchange();
    }
    const label={stop,remove:'Remove',subscribe:'Subscribe',replace:'Save changes',now:'Send now'}[action];
    const previous=ui.button(label);
    ui.click(label);
    previous.events.click();
    await ui.advance(19_999);
    assert.equal(ui.body.attributes['aria-busy'], 'true');
    assert.ok(previous.disabled);
    await ui.advance(1);
    checkTimeout(ui);
    readOnly(ui);
    await ui.advance(86_400_000);
    previous.events.click();
    assert.deepEqual(ui.actions(), ['state',action]);
    ui.click('Check again');
    await ui.reply({...off,ready:true});
    readOnly(ui);
    ui.calls[1].resolve(off);
    await settle();
    readOnly(ui);
    previous.events.click();
    ui.click('Check again');
    await ui.reply(off);
    assert.match(ui.title.textContent, /Off/);
    assert.deepEqual(ui.actions(), ['state',action,'state','state']);
  });
}

for (const result of ['active','off','unknown','denied','timeout']) {
  test('a read begun before stop settlement stays read-only on ' + result, async () => {
    const ui = await mount(saved);
    ui.click(stop);
    await ui.advance(20_000);
    readOnly(ui);
    ui.click('Check again');
    ui.calls[1].reject(new Error('private detail'));
    await settle();
    assert.equal(ui.body.attributes['aria-busy'],'true');
    assert.equal(ui.timers.size,1);
    if (result==='timeout') await ui.advance(20_000);
    else if (result==='denied') { ui.calls[2].reject(new Error('private detail')); await settle(); }
    else await ui.reply(result==='active'?saved:result==='off'?off:{...blocked,history:history('unknown')});
    readOnly(ui);
    ui.click('Check again');
    if (result==='timeout') { ui.calls[2].resolve(saved); await settle(); }
    assert.equal(ui.body.attributes['aria-busy'],'true');
    await ui.reply(off);
    assert.match(ui.title.textContent,/Off/);
    assert.deepEqual(ui.actions(), ['state','stop','state','state']);
  });
}

for (const event of ['pageshow','storage']) {
  test(event + ' reader retirement wins over suspended stop and delayed status replies', async () => {
    const ui = await mount(saved);
    ui.click(stop);
    ui.suspend(120_000);
    await ui.switchReader(event);
    await ui.resume('focus');
    await ui.reply(saved);
    assert.equal(ui.root.hidden,true);
    assert.equal(ui.body.textContent,'');
    assert.equal(ui.status.textContent,'');
    assert.deepEqual(ui.actions(),['state','stop']);
  });
}

test('each press of Send now is a request of its own, after an uncertain one too', async () => {
  const available = {...off, ready:true};
  const ui = await mount(available);
  const oldButton = ui.button('Send now');
  ui.click('Send now');
  assert.deepEqual(ui.calls[1].data, {request:'fixture-1',confirm:true});
  ui.suspend(120_000);
  await ui.resume('visibilitychange');
  readOnly(ui);
  await ui.resume('focus');
  await ui.resume('pageshow');
  oldButton.events.click();
  assert.deepEqual(ui.actions(), ['state','now']);
  ui.click('Check again');
  await ui.advance(20_000);
  readOnly(ui);
  ui.click('Check again');
  await ui.reply(available);
  readOnly(ui);
  ui.calls[1].resolve(available);
  await settle();
  readOnly(ui);
  ui.click('Check again');
  await ui.reply(available);
  assert.equal(ui.status.textContent,'');
  assert.deepEqual(ui.actions(), ['state','now','state','state','state']);
  ui.click('Send now');
  assert.deepEqual(ui.calls[5].data,{request:'fixture-2',confirm:true});
  await ui.reply(available);
  ui.click('Send now');
  assert.deepEqual(ui.calls[6].data,{request:'fixture-3',confirm:true});
  await ui.reply(available);
  assert.deepEqual(ui.actions(), ['state','now','state','state','state','now','now']);
});

function concealed(ui) {
  assert.equal(ui.root.hidden,true);
  assert.equal(ui.body.textContent,'');
  assert.equal(ui.status.textContent,'');
  assert.equal(ui.title.textContent,'Email updates');
  assert.equal(ui.shortcut.hidden,true);
}

test('the ordinary first pageshow preserves a pending initial lookup', async () => {
  const ui = await mount(null,{waitForReader:true,restored:true});
  concealed(ui);
  await ui.restore(false);
  ui.finishReader({id:'fixture'});
  await settle();
  assert.deepEqual(ui.actions(),['state']);
  await ui.reply(saved);
  assert.match(ui.title.textContent,/scheduled/);
});

for (const outcome of ['resolve','reject']) {
  test('an interrupted lookup cannot ' + outcome + ' into a newer manual check', async () => {
    const ui = await mount(null,{waitForReader:true});
    ui.root.hidden = false;
    ui.title.textContent = 'Old title';
    ui.body.append('Old content');
    const previous = [...ui.timers.keys()];
    const showing = ui.restore();
    concealed(ui);
    await showing;
    await settle();
    readOnly(ui);
    const current = ui.deferReader();
    ui.click('Check again');
    if (outcome === 'resolve') ui.finishReader({id:'previous'});
    else ui.lookup.reject(new Error('private detail'));
    for (const timer of previous) timer();
    await settle();
    concealed(ui);
    assert.deepEqual(ui.actions(),[]);
    assert.equal(ui.timers.size,1);
    current.resolve({id:'current'});
    await settle();
    assert.equal(ui.calls[0].reader,'current');
    await ui.reply(off);
    assert.match(ui.title.textContent,/Off/);
    assert.deepEqual(ui.actions(),['state']);
  });
}

for (const outcome of ['reject','missing','slow']) {
  test('interrupted lookup with ' + outcome + ' follow-up cannot reveal the original panel', async () => {
    const ui = await mount(null,{waitForReader:true});
    await ui.restore();
    await settle();
    const fresh = ui.deferReader();
    ui.click('Check again');
    if (outcome === 'reject') fresh.reject(new Error('private detail'));
    if (outcome === 'missing') fresh.resolve(null);
    if (outcome === 'slow') { await ui.advance(20_000); fresh.resolve({id:'late'}); }
    ui.finishReader({id:'previous'});
    await settle();
    assert.deepEqual(ui.actions(),[]);
    if (outcome === 'missing') return concealed(ui);
    readOnly(ui);
    const next = ui.deferReader();
    ui.click('Check again');
    next.resolve({id:'fresh'});
    await settle();
    assert.equal(ui.calls[0].reader,'fresh');
    await ui.reply(off);
    assert.deepEqual(ui.actions(),['state']);
  });
}

for (const action of [stop,refresh,'Remove']) {
  test('an old ' + action + ' result cannot reactivate controls during a restore', async () => {
    const ui = await mount({...saved,ready:true});
    const old = ui.button(action);
    ui.click(action);
    const lookup = ui.deferReader();
    const showing = ui.restore();
    concealed(ui);
    ui.symbol('SAMPLE');
    ui.shortcut.events.click();
    await ui.reply({...saved,ready:true});
    old.events.click();
    concealed(ui);
    assert.equal(ui.calls.length,2);
    lookup.resolve({id:'fixture'});
    await showing;
    readOnly(ui);
    ui.click('Check again');
    await ui.reply(off);
    assert.match(ui.title.textContent,/Off/);
    assert.equal(ui.calls.length,3);
    assert.equal(ui.calls[2].action,'state');
  });
}

test('a settled identity check cannot unlock writes during an outstanding stop', async () => {
  const ui = await mount(saved);
  ui.click(stop);
  const check = ui.deferReader();
  const showing = ui.restore();
  check.resolve({id:'fixture'});
  await showing;
  assert.equal(ui.body.attributes['aria-busy'],'true');
  assert.equal(ui.button(stop),undefined);
  await ui.advance(20_000);
  readOnly(ui);
  ui.click('Check again');
  ui.calls[1].resolve(off);
  await ui.reply(saved);
  readOnly(ui);
  ui.click('Check again');
  await ui.reply(off);
  assert.match(ui.title.textContent,/Off/);
  assert.deepEqual(ui.actions(),['state','stop','state','state']);
});

for (const event of ['restore','storage']) {
  test('timed out ' + event + ' verification demands a fresh status after manual retry', async () => {
    const ui = await mount(saved);
    ui.click(stop);
    await ui.reply(off);
    assert.match(ui.status.textContent,/No saved/);
    const earlier = ui.deferReader();
    const waiting = ui[event]();
    concealed(ui);
    await ui.advance(20_000);
    await waiting;
    readOnly(ui);
    const latest = ui.deferReader();
    ui.click('Check again');
    earlier.resolve({id:'wrong'});
    await settle();
    concealed(ui);
    latest.resolve({id:'fixture'});
    await settle();
    assert.deepEqual(ui.actions(),['state','stop','state']);
    assert.doesNotMatch(ui.root.textContent,/Off|No saved/);
    await ui.reply(saved);
    assert.match(ui.title.textContent,/scheduled/);
    assert.equal(ui.status.textContent,'');
  });
}

test('a genuine restore cannot revive a cached confirmation', async () => {
  const ui = await mount(saved);
  ui.click(stop);
  await ui.reply(off);
  await ui.restore();
  readOnly(ui);
  assert.deepEqual(ui.actions(),['state','stop']);
  ui.click('Check again');
  await ui.reply(saved);
  assert.match(ui.title.textContent,/scheduled/);
});

for (const outcome of ['failed','missing','other','same']) {
  test('overlapping restores accept only the last reader check, ' + outcome, async () => {
    const ui = await mount({...saved,ready:true});
    const first = ui.deferReader();
    const previous = ui.restore();
    const timers = [...ui.timers.keys()];
    const last = ui.deferReader();
    const current = ui.restore();
    first.resolve({id:'fixture'});
    for (const timer of timers) timer();
    await previous;
    concealed(ui);
    assert.equal(ui.timers.size,1);
    if (outcome === 'failed') last.reject(new Error('private detail'));
    else last.resolve(outcome === 'missing' ? null : {id:outcome === 'same' ? 'fixture' : 'other'});
    await current;
    ui.symbol('SAMPLE');
    if (outcome === 'same') readOnly(ui);
    else concealed(ui);
    assert.deepEqual(ui.actions(),['state']);
    assert.equal(ui.timers.size,0);
  });
}

for (const moved of [true,false]) {
  test('unrelated storage keeps an edit and respects ' + (moved ? 'moved' : 'original') + ' focus', async () => {
    const ui = await mount({...saved,ready:true,canEdit:true});
    ui.click('Edit');
    const form = ui.body.querySelector('fieldset');
    const [combine,consent] = form.querySelectorAll('input');
    combine.checked=true;
    combine.onchange();
    consent.checked=true;
    consent.onchange();
    ui.document.activeElement=consent;
    consent.focus=()=>{ui.document.activeElement=consent;};
    const verification=ui.deferReader();
    const checking=ui.storage();
    concealed(ui);
    const outside=new Element('button');
    ui.document.activeElement=moved?outside:ui.document.body;
    verification.resolve({id:'fixture'});
    await checking;
    assert.equal(ui.document.activeElement,moved?outside:consent);
    assert.ok(ui.body.querySelector('fieldset')===form);
    assert.ok(combine.checked && consent.checked && !ui.button('Save changes').disabled);
    assert.deepEqual(ui.actions(),['state']);
  });
}

// ---------- A link to this part, such as the one at the foot of an email ----------
const LINK = '#signal-email';
const arrived = ui => !ui.root.hidden && !!ui.root.open && focused?.node === ui.title;
const left = ui => !ui.root.open && focused === null;

test('a link to this part opens it as soon as it is shown, once, and gives its title the keyboard', async () => {
  const ui = await mount(saved, {hash:LINK,waitForLoad:true});
  assert.ok(ui.root.hidden && left(ui), 'nothing is opened before it is there');
  await ui.reply(saved);
  assert.ok(arrived(ui));
  assert.ok(!focused.options?.preventScroll, 'the browser brings the title into sight where it is not');
  // From here on it is the reader's: closed, it stays closed.
  ui.root.open = false;
  focused = null;
  ui.symbol('SAMPLE');
  ui.click(refresh);
  await ui.reply(saved);
  await ui.restore(); // Back to the page: the part is hidden for a moment and shown again.
  assert.ok(!ui.root.hidden && left(ui));
});

test('no other address opens it', async () => {
  for (const hash of ['','#','#signal','#signal-email-2','#symbol','#Signal-Email','#SIGNAL-EMAIL','#signal%2Demail','#signal-email%20']) {
    assert.ok(left(await mount(saved, {hash})), hash);
  }
});

test('a link opens it also when the settings could not be read, so that Check again is there', async () => {
  const ui = await mount(saved, {hash:LINK,waitForLoad:true});
  ui.calls[0].reject(new Error('Unreached'));
  await settle();
  assert.ok(arrived(ui) && ui.button('Check again'));
});

test('a reader who is at something else by the time it is shown is left there, then and later', async () => {
  const typing = await mount(saved, {hash:LINK,at:new Element('select')});
  assert.ok(left(typing));
  const own = new Element('header'), inOwn = new Element('a'); // the page's own heading, and not the site's header
  own.append(inOwn);
  assert.ok(left(await mount(saved, {hash:LINK,at:inOwn})));
  const past = await mount(saved, {hash:LINK,scroll:101,waitForLoad:true});
  past.root.open = false;
  await past.reply(saved);
  assert.ok(left(past));
  for (const ui of [typing,past]) {
    ui.document.activeElement = ui.document.body;
    ui.symbol('SAMPLE');
    await ui.restore();
    assert.ok(!ui.root.hidden && left(ui));
  }
  const still = await mount(saved, {hash:LINK,scroll:100,waitForLoad:true});
  still.root.open = false;
  await still.reply(saved);
  assert.ok(arrived(still), 'a title that is still in sight is not past');
});

test('for a reader who is at a link of the site\'s header by then the part opens, and the keyboard stays where it is', async () => {
  const header = new Element('header'), home = new Element('a');
  header.className = 'site-header';
  header.append(home);
  const ui = await mount(saved, {hash:LINK,at:home});
  assert.ok(!ui.root.hidden && ui.root.open);
  assert.equal(focused, null, 'the keyboard is not moved');
  assert.equal(ui.document.activeElement, home);
  // Once: closed by the reader, it stays closed.
  ui.root.open = false;
  await ui.restore();
  assert.ok(!ui.root.hidden && left(ui));
  // Past the part, the reader is left there all the same.
  const past = await mount(saved, {hash:LINK,at:home,scroll:101,waitForLoad:true});
  past.root.open = false;
  await past.reply(saved);
  assert.ok(left(past));
});

test('where the browser takes the keyboard off the title while the page loads, the title has it back once the page has loaded', async () => {
  // Safari does so when it goes to the part by itself. In these tests that is the page with the keyboard on it again.
  const taken = async options => {
    const ui = await mount(saved, {hash:LINK,readyState:'interactive',...options});
    assert.ok(arrived(ui) && !focused.options?.preventScroll);
    focused = null;
    await ui.advance(1000);
    assert.equal(focused, null, 'not before the page has loaded');
    return ui;
  };
  const ui = await taken();
  await ui.loaded();
  assert.ok(arrived(ui));
  assert.equal(focused.options.preventScroll, true, 'the page stays where it is');
  // A reader who has gone somewhere else by then is left there.
  const typing = await taken();
  typing.document.activeElement = new Element('select');
  await typing.loaded();
  assert.equal(focused, null);
  const past = await taken({scroll:0});
  view.scroll = 900;
  await past.loaded();
  assert.equal(focused, null);
  // One who was elsewhere from the first is not brought here either.
  const home = new Element('a'), header = new Element('header');
  header.className = 'site-header';
  header.append(home);
  const waiting = await mount(saved, {hash:LINK,at:home,readyState:'interactive'});
  waiting.document.activeElement = waiting.document.body;
  await waiting.loaded();
  assert.equal(focused, null);
});

test('a browser that goes to the part by itself keeps room over it, and the site\'s header stands before it on the page', () => {
  const room = Number(read('assets/my-signals-email.css').match(/^#signal-email \{[^}]*scroll-margin-top: (\d+)px;/)?.[1]);
  assert.ok(room >= 8 && room <= 24, String(room));
  const page = read('quantitative-signals/index.html');
  const header = page.indexOf('<header class="site-header"'), end = page.indexOf('</header>', header), part = page.indexOf('<details id="signal-email"');
  assert.ok(header > 0 && end > header && part > end);
});

test('a link pressed on the page itself is followed at once, wherever the reader is', async () => {
  const ui = await mount(saved, {scroll:900});
  ui.root.open = false;
  ui.document.activeElement = new Element('a');
  ui.go('#symbol');
  assert.ok(left(ui));
  ui.go(LINK);
  assert.ok(arrived(ui));
  // Before the part is there the last address counts.
  const early = await mount(saved, {waitForLoad:true});
  early.go(LINK);
  await early.reply(saved);
  assert.ok(arrived(early));
  const away = await mount(saved, {hash:LINK,waitForLoad:true});
  away.go('#symbol');
  await away.reply(saved);
  assert.ok(left(away));
});

test('a link opens nothing for a reader who has no email part', async () => {
  const ui = await mount(blocked, {hash:LINK});
  assert.ok(ui.root.hidden && left(ui));
});

test('the ring of the open title, which a link shows at once, lies inside the title\'s own strip', () => {
  const css = read('assets/my-signals-email.css');
  const wide = Number(css.match(/#signal-email :focus-visible \{ outline: (\d+)px solid/)[1]);
  const inside = -Number(css.match(/#signal-email\[open\] > summary:focus-visible \{ outline-offset: (-?\d+)px; \}/)?.[1]);
  // From the strip's edge to its letters there are 12 px on a phone, and 14 elsewhere.
  assert.ok(inside >= wide && inside <= 8, String(inside));
});

test('the address is the part\'s own on the page, and a sign-in on the way comes back to it', async () => {
  assert.match(read('quantitative-signals/index.html'), /<details id="signal-email" hidden>/);
  const load = text => import('data:text/javascript;base64,' + Buffer.from(text).toString('base64'));
  const {signInAddress} = await load(read('signals/src/source.js').match(/export function signInAddress\([\s\S]+?\n\}/)[0]);
  const {wayBack} = await load(read('assets/sign-in-way-back.js'));
  const address = signInAddress({pathname:'/quantitative-signals/',search:'',hash:LINK}, '/sign-in.html');
  const asked = new URL(address, 'https://signalshopper.com').searchParams.get('next');
  assert.equal(wayBack({asked}, {origin:'https://signalshopper.com',pathname:'/sign-in.html'}), '/quantitative-signals/' + LINK);
});

// ---------- A press answers at once, and one request is followed by itself ----------
const PRESSED = '2026-03-06T23:14:59Z';
const free = {...off, ready:true, canEdit:true};
const once = (status, more = {}) => ({status, count:0, due:PRESSED, ...more});
const asked = (status = 'queued', more) => ({...free, history:[once(status,more)]});
const words = (ui, name) => ui.body.querySelectorAll('.' + name).map(node => node.textContent).join('');
const beside = ui => ui.body.querySelector('.mail-answer').textContent;
const answers = ui => ui.body.querySelectorAll('.mail-said').map(node => node.textContent).filter(Boolean);
const CAPTION = 'One-time email requested. Progress updates below.';
const foot = ui => ui.body.querySelector('.mail-foot').querySelector('small').textContent.replace('\u00a0',' ');
const steps = ui => ui.body.querySelectorAll('li').map(node => node.className.replace('mail-step is-','') + ' ' + node.querySelector('b').textContent
  + (node.attributes['aria-current'] ? ' *' : ''));
const held = ui => ui.button('Send now').attributes['aria-disabled'] === 'true';
async function follow(reply = asked(), start = free) {
  const ui = await mount(start);
  ui.click('Send now');
  await ui.reply(reply);
  return ui;
}
// A refusal by the database, and the answer to the read that follows it.
async function refuse(ui, read = free) {
  await ui.reply({limited:true});
  await ui.reply(read);
}

test('a press of Send now is answered in the same moment, beside the button, and cannot be pressed twice', async () => {
  const ui = await mount(free);
  const send = ui.button('Send now');
  ui.click('Send now');
  assert.equal(send.dataset.busy, 'yes');
  assert.ok(send.disabled && ui.button(refresh).disabled);
  assert.equal(ui.title.textContent, 'Email updates · Requesting');
  assert.equal(beside(ui), 'Waiting for confirmation.');
  assert.equal(ui.status.textContent, 'Waiting for confirmation.');
  send.events.click();
  assert.deepEqual(ui.actions(), ['state','now']);
  await ui.reply(asked());
  assert.equal(ui.button('Send now'), send, 'the same button stays');
  assert.equal(send.dataset.busy, undefined);
  assert.ok(!send.disabled);
  assert.equal(ui.title.textContent, 'Email updates · Email pending');
  assert.match(beside(ui), /^One-time email requested\. Progress updates below\.Next request possible at \d+:20 [AP]M\.$/);
  assert.equal(ui.status.dataset.placed, 'yes', 'the status line is announced and not shown twice');
});

for (const [name, label, start] of [
  ['subscribe','Subscribe',{...saved,ready:true,choices:[{...choice,confirmed:false}]}],
  ['remove','Remove',saved], ['stop',stop,saved],
]) {
  test('a press of ' + label + ' is answered in the same moment too', async () => {
    const ui = await mount(start);
    const pressed = ui.button(label);
    ui.click(label);
    assert.equal(pressed.dataset.busy, 'yes');
    assert.equal(ui.title.textContent, 'Email updates · Change pending');
    assert.deepEqual(answers(ui), ['Waiting for confirmation.']);
    assert.deepEqual(ui.actions(), ['state',name]);
  });
}

test('the page keeps the limits: a held press asks nothing, and the hold ends by itself after five minutes', async () => {
  const ui = await follow(asked('delivered'));
  assert.ok(held(ui));
  ui.click('Send now');
  assert.deepEqual(ui.actions(), ['state','now']);
  assert.match(ui.status.textContent, /^Send now is on hold\. Wait five minutes between requests\. The limit is three in 24 hours\.$/);
  assert.match(beside(ui), /^Send now is on hold/);
  await ui.advance(299_999);
  assert.ok(held(ui));
  await ui.advance(1);
  assert.ok(!held(ui));
  assert.equal(words(ui,'mail-next'), '');
  assert.deepEqual(ui.actions(), ['state','now'], 'the hold ends without asking');
  ui.click('Send now');
  assert.deepEqual(ui.calls.at(-1).data, {request:'fixture-2',confirm:true});
});

test('three one-time requests in 24 hours hold the next until the first of them is a day old; scheduled email does not count', async () => {
  const day = [1,8,20].map(hours => once('delivered',{due:new Date(Date.parse(PRESSED)-hours*3_600_000).toISOString()}));
  const two = await mount({...free,history:[...day.slice(0,2),{...day[2],count:1}]});
  assert.ok(!held(two));
  const three = await mount({...free,history:day});
  assert.ok(held(three));
  assert.match(words(three,'mail-next'), /^Next request possible at .+\.$/);
  await three.advance(4*3_600_000);
  assert.ok(!held(three));
});

test('a refusal by the database is said beside the button, and the panel stays', async () => {
  const ui = await mount(free);
  ui.click('Send now');
  await refuse(ui);
  assert.match(beside(ui), /^Send now is on hold/);
  assert.equal(ui.title.textContent, 'Email updates · Off');
  assert.ok(!ui.button('Send now').disabled);
});

test('a refusal is said at once, and then the request that holds the button is shown, until its hold ends', async () => {
  const ui = await mount(free);
  ui.click('Send now');
  await ui.reply({limited:true});
  assert.match(beside(ui), /^Send now is on hold/);
  assert.deepEqual(ui.actions(), ['state','now','state']);
  assert.ok(ui.button('Send now').disabled && ui.button(refresh).disabled, 'nothing else is asked meanwhile');
  assert.equal(ui.title.textContent, 'Email updates · Off', 'the title is as it was before the press');
  assert.ok(!ui.body.querySelector('.mail-progress').hidden, 'the steps stay in their place');
  assert.deepEqual(steps(ui), ['later Requested','later Sending','later Service accepted','later Mail server receipt'], 'and none is lit: nothing was requested');
  // Made two minutes earlier, on another device or by a press whose answer was lost.
  await ui.reply(asked('sending',{due:'2026-03-06T23:12:59Z'}));
  assert.match(beside(ui), /^Send now is on hold\..+ 24 hours\.Next request possible at \d+:18 [AP]M\.$/);
  assert.equal(steps(ui)[1], 'now Sending *');
  assert.equal(ui.title.textContent, 'Email updates · Email pending');
  assert.match(foot(ui), / · Checks every 20 seconds$/);
  assert.ok(held(ui) && !ui.button('Send now').disabled);
  await ui.advance(180_000);
  assert.ok(!held(ui));
  assert.equal(beside(ui), CAPTION, 'the sentence of the hold went with it');
});

test('while the page reads why a press was refused, it says nothing of a request on its way, whatever it said before', async () => {
  for (const [start, said] of [[{...saved,ready:true}, 'Email updates · 1 scheduled'], [{...saved,ready:true,history:history('queued')}, 'Email updates · 1 scheduled'],
    [asked('delivered',{due:'2026-03-06T22:14:59Z'}), 'Email updates · Off']]) {
    const ui = await mount(start), card = ui.body.querySelector('.mail-part mail-once'), send = ui.button('Send now');
    assert.equal(ui.title.textContent, said);
    ui.click('Send now');
    assert.equal(ui.title.textContent, 'Email updates · Requesting');
    assert.equal(steps(ui)[0], 'asked Requested');
    await ui.reply({limited:true});
    assert.equal(ui.title.textContent, said);
    assert.ok(steps(ui).every(step => /^later /.test(step)), steps(ui).join(', '));
    assert.ok(ui.body.querySelectorAll('li').every(item => !item.attributes['aria-current'] && item.dataset.happened === 'no'));
    // The page is still asking, and the steps keep the room they have.
    assert.equal(send.dataset.busy, 'yes');
    assert.deepEqual([card.dataset.request,card.dataset.live], ['yes','yes']);
    assert.equal(ui.body.querySelector('.mail-outcome').querySelector('p').textContent, '');
  }
});

for (const [why, read, gone] of [
  ['requests are not ready', {...free,ready:false}, false],
  ['requests are switched off', {...saved,enabled:false}, false],
  ['the reader is not allowed email', {...free,allowed:false}, true],
]) {
  test('the sentence of the hold goes with Send now, when the read after a refusal says that ' + why, async () => {
    const ui = await mount(free);
    ui.click('Send now');
    await ui.reply({limited:true});
    assert.match(beside(ui), /^Send now is on hold/);
    await ui.reply(read);
    assert.equal(ui.button('Send now'), undefined);
    assert.equal(ui.status.textContent, '');
    assert.doesNotMatch([ui.title,ui.body].map(node => node.textContent).join(' '), /on hold/);
    assert.equal(ui.root.hidden, gone, 'a reader with no such part sees none');
  });
}

test('the sentence of the hold stays beside Send now, when the read after a refusal brings a choice made elsewhere', async () => {
  const ui = await mount(free);
  ui.click('Send now');
  await ui.reply({limited:true});
  await ui.reply({...saved,ready:true});
  assert.equal(ui.title.textContent, 'Email updates · 1 scheduled', 'the part was drawn anew');
  assert.ok(ui.button('Send now'));
  assert.match(beside(ui), /^Send now is on hold\. .+ 24 hours\.$/);
  assert.match(ui.status.textContent, /^Send now is on hold/);
});

test('while a request is unsettled no second change goes out, whatever asks for it', async () => {
  const ui = await mount({...saved,ready:true});
  const controls = ['Send now','Remove',stop].map(label => ui.button(label));
  assert.ok(controls.every(Boolean));
  ui.click('Send now');
  await ui.advance(20_000); // its wait is over, and its own answer still out
  assert.ok(ui.button('Check again') && !ui.button('Send now'));
  // The controls from before are off the page by then, and disabled. Were one pressed all the same, nothing would go out.
  for (const control of controls) {
    control.disabled = false;
    control.events.click();
  }
  assert.deepEqual(ui.actions(), ['state','now']);
  // Once it is settled the page is read again, and a change can go out.
  ui.calls[1].resolve(asked());
  await settle();
  ui.click('Check again');
  await ui.reply({...saved,ready:true});
  ui.click(stop);
  assert.deepEqual(ui.actions(), ['state','now','state','stop']);
});

const lacking = name => Object.fromEntries(Object.entries(free).filter(([key]) => key !== name));
for (const [how, end] of [
  ['is lost', ui => ui.calls.at(-1).reject(new Error('Unreached'))],
  ['runs out of time', ui => ui.advance(20_000)],
  ['is not whole', ui => ui.reply({enabled:true})],
  ...['enabled','ready','allowed','saved'].map(name => ['lacks "' + name + '" alone', ui => ui.reply(lacking(name))]),
  ['holds a row that cannot be read', ui => ui.reply({...free,history:[null]})],
]) {
  test('a refusal still stands when the read that follows it ' + how, async () => {
    // The hold of an older request ended while the tab was away, and its timer has not run yet.
    const ui = await mount(asked('delivered',{due:'2026-03-06T23:10:00Z'}));
    assert.ok(held(ui));
    ui.suspend(1000);
    ui.click('Send now');
    await ui.reply({limited:true});
    await end(ui);
    await settle();
    assert.deepEqual(ui.actions(), ['state','now','state']);
    assert.match(beside(ui), /^Send now is on hold/);
    assert.equal(steps(ui).at(-1), 'done Mail server receipt *', 'the panel is as it was');
    assert.ok(!ui.button('Send now').disabled && !ui.button(refresh).disabled);
  });
}

test('a sign-in that changes while a refusal is read has the last word', async () => {
  const ui = await mount(free), other = await mount(free);
  for (const one of [ui,other]) {
    one.click('Send now');
    await one.reply({limited:true});
  }
  await ui.storage();
  await ui.reply(asked());
  assert.equal(ui.status.textContent, 'Email settings not confirmed. Check again.');
  assert.ok(ui.button('Check again') && !ui.button('Send now'));
  await other.switchReader();
  await other.reply(asked());
  concealed(other);
});

// The database's rules for Send now, as its recorded function has them. A number it has taken before adds nothing.
// Otherwise it takes one request in five minutes and three in 24 hours. Each one it takes is one email, on its way within
// a second.
function database(ui, then = 'delivered') {
  const sent = [];
  function answer({action, data}) {
    const at = ui.now(), within = ms => sent.filter(one => at - one.at < ms).length;
    if (action === 'now' && !sent.some(one => one.request === data.request)) {
      if (within(300_000) || within(86_400_000) > 2) return {limited:true};
      sent.unshift({request:data.request,at});
    }
    return {...free,history:sent.map(one => once(at - one.at < 1000 ? 'queued' : then,{due:new Date(one.at).toISOString()}))};
  }
  // Answers the newest call, and each one that an answer brings.
  async function serve() {
    for (let n = 0; n < ui.calls.length;) {
      n = ui.calls.length;
      await ui.reply(answer(ui.calls.at(-1)));
    }
  }
  return {sent, answer, serve};
}

const HOLD = 'Send now is on hold. Wait five minutes between requests. The limit is three in 24 hours.';
for (const [first, arrives, wait, emails, says, minute] of [
  ['got through, and its hold is over', 'before', 300_000, 2, CAPTION, 19],
  ['got through, and it still holds', 'before', 299_999, 1, HOLD, 14],
  ['never arrived', 'never', 0, 1, CAPTION, 14],
  ['arrived after the page had looked, just now', 'after', 299_999, 1, HOLD, 14],
  ['arrived after the page had looked, five minutes ago', 'after', 300_000, 2, CAPTION, 19],
]) {
  test('after a lost answer the next press says truly whether it asked for an email: the first request ' + first, async () => {
    // The first email may have its receipt by then, or still wait for it.
    for (const then of ['delivered','accepted']) {
      const ui = await mount(free), mail = database(ui,then);
      ui.click('Send now');
      const lost = ui.calls.at(-1);
      if (arrives === 'before') mail.answer(lost);
      lost.reject(new Error('Unreached'));
      await settle();
      assert.equal(ui.status.textContent, 'One-time request not confirmed. Check again before retrying.');
      ui.click('Check again');
      await mail.serve();
      if (arrives === 'after') mail.answer(lost);
      assert.equal(held(ui), arrives === 'before');
      let asks = ui.calls.length;
      await ui.advance(wait);
      if (ui.calls.length > asks) await mail.serve();
      const before = mail.sent.length;
      asks = ui.calls.length;
      ui.click('Send now');
      if (ui.calls.length > asks) await mail.serve();
      assert.equal(mail.sent.length, emails);
      assert.equal(ui.status.textContent, says);
      assert.equal(says === CAPTION, mail.sent.length === before + 1, 'said to be requested when it was, and only then');
      // The steps are those of the newest request, whichever press made it.
      assert.match(ui.body.querySelector('li').querySelector('small').textContent, new RegExp(':' + minute + ' '));
    }
  });
}

test('one press is one email, however often its call arrives and however long after', async () => {
  const ui = await mount(free), mail = database(ui), send = ui.button('Send now');
  ui.click('Send now');
  send.events.click();
  assert.deepEqual(ui.actions(), ['state','now']);
  const [, press] = ui.calls;
  mail.answer(press);
  await ui.reply(mail.answer(press));
  assert.equal(ui.status.textContent, CAPTION);
  await ui.advance(300_000);
  mail.answer(press);
  assert.equal(mail.sent.length, 1);
  ui.click('Send now');
  await mail.serve();
  assert.equal(mail.sent.length, 2, 'and the next press is the next email');
});

test('a request is read again every 20 seconds, one read at a time, until the mail server has it', async () => {
  const ui = await follow();
  assert.match(foot(ui), /^Last checked .+ · Checks every 20 seconds$/);
  await ui.advance(19_999);
  assert.equal(ui.calls.length, 2);
  await ui.advance(1);
  assert.deepEqual(ui.actions(), ['state','now','state']);
  assert.deepEqual(ui.calls[2].data, {});
  assert.equal(ui.body.attributes['aria-busy'], undefined, 'a quiet read locks nothing');
  assert.ok(!ui.button(refresh).disabled);
  await ui.advance(19_000);
  assert.equal(ui.calls.length, 3, 'none begins while one is out');
  const before = foot(ui);
  await ui.reply(asked('sending'));
  assert.notEqual(foot(ui), before);
  await ui.advance(20_000);
  await ui.reply(asked('accepted',{accepted_at:PRESSED}));
  assert.match(foot(ui), /every 20 seconds/, 'accepted is not the end');
  await ui.advance(20_000);
  await ui.reply(asked('delivered',{accepted_at:PRESSED,delivered_at:PRESSED}));
  assert.match(foot(ui), /^Last checked [^·]+$/);
  await ui.advance(3_600_000);
  assert.equal(ui.calls.length, 5);
  assert.equal(ui.timers.size, 0);
});

for (const final of ['delivered','cancelled','expired','failed','bounced','complained','suppressed']) {
  test('the reads stop at ' + final, async () => {
    const ui = await follow();
    await ui.advance(20_000);
    await ui.reply(asked(final));
    await ui.advance(3_600_000);
    assert.equal(ui.calls.length, 3);
  });
}

test('the reads stop fifteen minutes after the press, with one last read, and the page says so', async () => {
  const ui = await follow();
  let reads = 0;
  for (let second = 0; second < 1_200; second++) {
    await ui.advance(1_000);
    if (ui.calls.length > 2 + reads) { reads++; await ui.reply(asked()); }
  }
  assert.equal(reads, 45);
  assert.equal(ui.timers.size, 0);
  assert.match(foot(ui), / · Automatic checks ended\. Refresh status to check again\.$/);
  assert.deepEqual(steps(ui), ['done Requested','stopped Send status overdue *','later Service accepted','later Mail server receipt']);
  ui.click(refresh);
  await ui.reply(asked());
  await ui.advance(3_600_000);
  assert.equal(ui.calls.length, 2 + 45 + 1, 'a check by hand starts no new round');
});

test('no read is made while the tab is hidden, and one is made on return', async () => {
  const ui = await follow();
  ui.document.hidden = true;
  await ui.resume('visibilitychange');
  assert.equal(ui.timers.size, 0);
  await ui.advance(300_000);
  assert.equal(ui.calls.length, 2);
  ui.document.hidden = false;
  await ui.resume('visibilitychange');
  assert.ok(!held(ui), 'the wait ended while the tab was away');
  await ui.advance(0);
  assert.equal(ui.calls.length, 3);
  await ui.reply(asked('delivered'));
  assert.equal(steps(ui).at(-1), 'done Mail server receipt *');
});

test('a read answered after the tab was hidden sets no next one until it is seen again', async () => {
  const ui = await follow();
  await ui.advance(20_000);
  ui.document.hidden = true;
  await ui.resume('visibilitychange');
  await ui.reply(asked('sending'));
  assert.equal(ui.timers.size, 0);
  ui.document.hidden = false;
  await ui.resume('visibilitychange');
  await ui.advance(20_000);
  assert.equal(ui.calls.length, 4);
});

test('a tab hidden past the fifteen minutes makes one read on return and no more', async () => {
  const ui = await follow();
  ui.document.hidden = true;
  await ui.resume('visibilitychange');
  await ui.advance(7_200_000);
  ui.document.hidden = false;
  await ui.resume('visibilitychange');
  await ui.advance(0);
  await ui.reply(asked());
  await ui.advance(3_600_000);
  assert.equal(ui.calls.length, 3);
});

test('a request found on opening the page is followed; one from hours ago and a scheduled email are not', async () => {
  const fresh = await mount(asked());
  await fresh.advance(20_000);
  assert.equal(fresh.calls.length, 2);
  for (const row of [once('queued',{due:'2026-03-06T20:00:00Z'}), {...once('queued'),count:1}]) {
    const ui = await mount({...free,history:[row]});
    await ui.advance(600_000);
    assert.equal(ui.calls.length, 1);
  }
});

test('three reads without an answer end the automatic checks and leave the panel as it was', async () => {
  const ui = await follow();
  for (let n = 0; n < 3; n++) {
    await ui.advance(20_000);
    if (n === 0) { ui.calls.at(-1).reject(new Error('private detail')); await settle(); }
    else if (n === 1) await ui.reply({enabled:true});
    else await ui.advance(20_000);
  }
  await ui.advance(600_000);
  assert.equal(ui.calls.length, 5);
  assert.match(foot(ui), /Automatic checks ended/);
  assert.equal(steps(ui)[0], 'now Requested *');
  assert.ok(ui.button(stop) && ui.button('Send now'));
  assert.doesNotMatch(ui.root.textContent, /private detail/);
});

test('a quiet read leaves an unfinished schedule and an open preview alone', async () => {
  const ui = await follow();
  const form = ui.body.querySelector('fieldset'), sample = ui.body.querySelector('.email-sample');
  const consent = form.querySelectorAll('input')[1];
  consent.checked = true;
  consent.onchange();
  await ui.advance(20_000);
  await ui.reply({...asked('sending'),saved:1,choices:[choice]});
  assert.equal(ui.body.querySelector('fieldset'), form);
  assert.equal(ui.body.querySelector('.email-sample'), sample);
  assert.ok(consent.checked && !ui.button('Subscribe to email').disabled);
  assert.equal(steps(ui)[1], 'now Sending *');
  assert.doesNotMatch(ui.body.textContent, /5 Buys · /);
});

test('a quiet read that finds email closed redraws the panel, even over an unfinished schedule', async () => {
  const ui = await follow();
  const consent = ui.body.querySelector('fieldset').querySelectorAll('input')[1];
  consent.checked = true;
  consent.onchange();
  await ui.advance(20_000);
  await ui.reply({...asked(),enabled:false,ready:false});
  assert.equal(ui.button('Send now'), undefined);
  assert.equal(ui.body.querySelector('fieldset'), undefined);
  assert.ok(ui.button(stop) && ui.button(refresh));
  assert.equal(ui.timers.size, 0);
});

test('a quiet read that a press overtakes is thrown away', async () => {
  const ui = await follow();
  await ui.advance(20_000);
  const quiet = ui.calls.at(-1);
  ui.click(stop);
  assert.deepEqual(ui.actions(), ['state','now','state','stop']);
  await ui.reply({...free,history:[once('cancelled')]});
  assert.equal(steps(ui)[1], 'stopped Cancelled *');
  quiet.resolve(asked('sending'));
  await settle();
  assert.equal(steps(ui)[1], 'stopped Cancelled *');
  assert.equal(ui.title.textContent, 'Email updates · Off');
  assert.equal(ui.button(stop), undefined);
  assert.deepEqual(answers(ui), ['No saved choices or pending emails shown.'], 'and nothing says that progress is coming');
});

test('a reader change during a quiet read conceals the panel, and its late answer restores nothing', async () => {
  const ui = await follow();
  await ui.advance(20_000);
  await ui.switchReader();
  await ui.reply(asked('delivered'));
  concealed(ui);
  await ui.advance(600_000);
  assert.equal(ui.calls.length, 3);
  assert.equal(ui.timers.size, 0);
});

test('unrelated storage during the wait keeps the progress and goes on reading', async () => {
  const ui = await follow();
  await ui.storage();
  await settle();
  assert.equal(steps(ui)[0], 'now Requested *');
  assert.match(beside(ui), /^One-time email requested/);
  await ui.advance(20_000);
  assert.equal(ui.calls.length, 3);
});

for (const [status, more, expected] of [
  ['queued', {}, ['now Requested *','later Sending','later Service accepted','later Mail server receipt']],
  ['sending', {}, ['done Requested','now Sending *','later Service accepted','later Mail server receipt']],
  ['retry', {}, ['done Requested','now Sending *','later Service accepted','later Mail server receipt']],
  ['accepted', {accepted_at:PRESSED}, ['done Requested','done Sending','now Service accepted *','later Mail server receipt']],
  ['delivered', {accepted_at:PRESSED,delivered_at:PRESSED}, ['done Requested','done Sending','done Service accepted','done Mail server receipt *']],
  ['cancelled', {}, ['done Requested','stopped Cancelled *','later Service accepted','later Mail server receipt']],
  ['expired', {}, ['done Requested','stopped Expired *','later Service accepted','later Mail server receipt']],
  ['failed', {}, ['done Requested','stopped Failed *','later Service accepted','later Mail server receipt']],
  ['suppressed', {}, ['done Requested','done Sending','stopped Stopped by email service *','later Mail server receipt']],
  ['bounced', {accepted_at:PRESSED}, ['done Requested','done Sending','done Service accepted','stopped Bounced *']],
  ['complained', {accepted_at:PRESSED}, ['done Requested','done Sending','done Service accepted','stopped Marked as spam *']],
  ['something-new', {}, ['done Requested','stopped Status unknown *','later Service accepted','later Mail server receipt']],
  ['accepted', {accepted_at:PRESSED,due:'2026-03-06T22:44:59Z'}, ['done Requested','done Sending','done Service accepted','stopped Receipt overdue *']],
]) {
  test('the steps at ' + status + (more.due ? ', 30 minutes on' : ''), async () => {
    const ui = await mount(asked(status,more));
    assert.deepEqual(steps(ui), expected);
  });
}

test('each step is announced once, and an unchanged read announces nothing', async () => {
  const ui = await follow();
  await ui.advance(20_000);
  await ui.reply(asked());
  assert.match(ui.status.textContent, /^One-time email requested/);
  await ui.advance(20_000);
  await ui.reply(asked('accepted',{accepted_at:PRESSED}));
  assert.equal(ui.status.textContent, 'Awaiting delivery receipt. The email service accepted this request. Delivery to the receiving server is still unconfirmed.');
  assert.equal(ui.status.dataset.placed, 'yes');
  assert.deepEqual(answers(ui), [CAPTION], 'the steps show it, so nothing is said twice');
  assert.equal(ui.body.querySelector('.mail-answer').querySelector('.mail-said').dataset.kind, 'wait', 'and their caption is quiet again');
  await ui.advance(20_000);
  await ui.reply(asked('failed',{accepted_at:PRESSED}));
  assert.equal(ui.status.textContent, 'Failed. Delivery was not confirmed.');
  assert.equal(ui.status.dataset.kind, 'review');
  assert.deepEqual(answers(ui), []);
});

test('Refresh status shows it is busy, keeps the panel and the keyboard\'s place, and gives a new time', async () => {
  const ui = await follow();
  const node = ui.button(refresh), before = foot(ui);
  ui.document.activeElement = node;
  let given = 0;
  node.focus = () => { given++; };
  ui.click(refresh);
  assert.equal(node.dataset.busy, 'yes');
  ui.document.activeElement = ui.document.body; // what a browser does when the button is disabled
  await ui.advance(5_000);
  await ui.reply(asked());
  assert.equal(ui.button(refresh), node);
  assert.equal(node.dataset.busy, undefined);
  assert.equal(given, 1);
  assert.notEqual(foot(ui), before);
});

test('a device clock that is behind does not lengthen the hold', async () => {
  const ui = await follow(asked('delivered',{due:'2026-03-06T23:44:59Z'}));
  await ui.advance(299_999);
  assert.ok(held(ui));
  await ui.advance(1);
  assert.ok(!held(ui));
});

test('a saved schedule\'s title also says that a one-time email is pending', async () => {
  const ui = await mount({...saved,ready:true,history:[once('queued')]});
  assert.equal(ui.title.textContent, 'Email updates · 1 scheduled · Email pending');
});

test('the page\'s status line is one polite live region, above the panel it speaks for', () => {
  const page = read('quantitative-signals/index.html');
  assert.match(page, /<summary>Email updates<\/summary>\s*<p role="status" aria-live="polite"><\/p>\s*<div class="email-body"><\/div>/);
  const css = read('assets/my-signals-email.css');
  assert.match(css, /prefers-reduced-motion:reduce/);
  assert.doesNotMatch(css.match(/#signal-email \[role=status\]\[data-placed\][^}]+\}/)[0], /display:\s*none|visibility/);
});

// ---------- Nothing the reader is at moves ----------
const top = node => place(node)?.top;
const plain = {...asked(),history:[]};
const accepted = asked('accepted',{accepted_at:PRESSED});
const other = {status:'bounced',count:1,due:'2026-03-06T20:15:00Z'};

test('Send now and the steps keep their place in the window through a whole request', async () => {
  const ui = await mount(free,{scroll:0});
  const send = ui.button('Send now'), at = top(send);
  ui.click('Send now');
  assert.equal(top(send), at, 'at the press');
  await ui.reply(asked());
  assert.ok(ui.button(stop), 'the Unsubscribe row has arrived above');
  assert.equal(view.scroll, HIGH);
  assert.equal(top(send), at);
  const line = ui.body.querySelector('.mail-progress'), first = top(line);
  for (const answer of [asked('sending'),{...accepted,history:[...accepted.history,other]},asked('delivered')]) {
    await ui.advance(20_000);
    await ui.reply(answer);
    assert.deepEqual([top(send),top(line)], [at,first]);
  }
  assert.equal(ui.button(stop), undefined);
  assert.equal(view.scroll, 0);
});

test('from the press on there is room for the longest words, beside the button and under the steps', async () => {
  const ui = await mount(free), css = read('assets/my-signals-email.css');
  ui.click('Send now');
  assert.equal(ui.body.querySelector('.mail-part mail-once').dataset.request, 'yes');
  const beside = ui.body.querySelector('.mail-answer').dataset.room, under = ui.body.querySelector('.mail-outcome').dataset;
  await ui.reply({limited:true});
  assert.equal(beside, ui.status.textContent, 'the hold is the longest answer');
  assert.match(css, /\[data-request=yes\] \.mail-answer::before \{\s*content:attr\(data-room\)[^}]+visibility:hidden/);
  for (const [name,status] of [['room','accepted'],['more','delivered']]) {
    const said = (await mount(asked(status))).body.querySelector('.mail-outcome').querySelector('p').textContent;
    assert.equal(under[name], said);
    assert.match(css, new RegExp('\\.mail-outcome::(before|after) \\{ content:attr\\(data-' + name + '\\); visibility:hidden \\}'));
  }
});

test('room is kept under the steps while their words can still change, and not taken away while they are watched', async () => {
  const live = ui => ui.body.querySelector('.mail-part mail-once').dataset.live;
  for (const final of ['delivered','failed','cancelled']) assert.equal(live(await mount(asked(final))), undefined, final);
  assert.equal(live(await mount(asked('queued',{due:'2026-03-06T22:54:59Z'}))), 'yes', 'a check by hand can still change it');
  const ui = await mount(free);
  ui.click('Send now');
  assert.equal(live(ui), 'yes');
  await ui.reply(asked());
  await ui.advance(20_000);
  await ui.reply(asked('delivered'));
  assert.equal(live(ui), 'yes');
  // The line of the last check too, by an unseen copy of the most it says.
  assert.equal(ui.body.querySelector('.mail-foot').dataset.room.replace('\u00a0',' '),
    'Last checked 12:00:00 PM · Automatic checks ended. Refresh status to check again.');
  assert.match(read('assets/my-signals-email.css'), /\[data-live\] \.mail-foot::before \{ content:attr\(data-room\); visibility:hidden \}/);
});

test('closed on a phone, the title keeps a row of its own once a request was watched, so the page under it stays', async () => {
  for (const state of [free,asked('delivered')]) assert.equal((await mount(state)).root.dataset.watched, undefined);
  const ui = await mount(asked());
  assert.equal(ui.root.dataset.watched, 'yes');
  await ui.advance(20_000);
  await ui.reply(asked('delivered'));
  assert.equal(ui.title.textContent, 'Email updates · Off');
  assert.equal(ui.root.dataset.watched, 'yes');
  assert.match(read('assets/my-signals-email.css'), /@media \(max-width:540px\) \{ #signal-email\[data-watched\] \{ flex-basis:100% \} \}/);
});

test('at the top of the page, the room of a row that leaves is kept, so what is under it stays', async () => {
  const ui = await mount(asked(),{scroll:0});
  const send = ui.button('Send now'), at = top(send);
  await ui.advance(20_000);
  await ui.reply(accepted);
  assert.equal(ui.button(stop), undefined);
  assert.equal(view.scroll, 0);
  assert.equal(top(send), at);
  assert.equal(ui.body.querySelector('.mail-top').style.minHeight, 2*HIGH+'px');
});

test('the control with the keyboard keeps its place when Send now is out of sight', async () => {
  const ui = await mount(asked(),{scroll:300});
  assert.ok(top(ui.button('Send now')) < 0);
  const select = ui.document.activeElement = ui.body.querySelector('select'), at = top(select);
  await ui.advance(20_000);
  await ui.reply({...accepted,history:[...accepted.history,other]});
  assert.equal(top(select), at);
  assert.notEqual(view.scroll, 300);
});

test('a reader who is past the panel does not see the page under it move', async () => {
  const ui = await mount(asked(),{scroll:0});
  view.scroll = 80 + place(ui.root).bottom - 100; // under the recent emails, whose newest line has nothing folded
  const below = place(ui.root).bottom;
  await ui.advance(20_000);
  await ui.reply({...accepted,history:[...accepted.history,other]});
  assert.equal(place(ui.root).bottom, below);
});

test('a part that is not drawn is never taken for the one the reader is at', async () => {
  const ui = await mount({...plain,saved:1,choices:[choice]},{scroll:0});
  ui.click('Edit');
  const form = () => ui.body.querySelector('fieldset');
  view.scroll = top(form()) - 50;
  assert.ok(top(ui.button('Send now')) < 0 && ui.body.querySelector('.mail-progress').hidden);
  const consent = form().querySelectorAll('input')[1], at = top(form());
  consent.checked = true;
  consent.onchange();
  ui.click('Save changes');
  await ui.reply({...plain,saved:2,choices:[second,choice]});
  assert.ok(ui.button('Subscribe to email'), 'the pressed button has gone');
  assert.equal(top(form()), at);
});

test('a row of the schedule whose button was pressed stays where it was', async () => {
  const open = {...choice,confirmed:false}, ui = await mount({...plain,saved:2,choices:[open,{...second,confirmed:false}]},{scroll:100});
  const row = () => ui.body.querySelector('.mail-line'), at = top(row());
  ui.click('Subscribe');
  assert.equal(top(row()), at);
  await ui.reply({...plain,saved:2,choices:[choice,{...second,confirmed:false}]});
  assert.equal(ui.body.querySelectorAll('.email-times').length, 1, 'the day has arrived above it');
  assert.equal(top(row()), at);
});

// ---------- The steps ----------
test('from the press to the end the same four items change in their place', async () => {
  const ui = await mount(free);
  const progress = ui.body.querySelector('.mail-progress');
  assert.equal(progress.hidden, true);
  ui.click('Send now');
  const items = ui.body.querySelectorAll('li');
  const looks = () => items.map(item => item.dataset.happened).join(' ');
  assert.equal(progress.hidden, false);
  assert.deepEqual(steps(ui), ['asked Requested','later Sending','later Service accepted','later Mail server receipt']);
  assert.equal(looks(), 'no no no no', 'nothing is claimed before the answer');
  assert.equal(words(ui,'mail-outcome'), '');
  const seen = [];
  for (const [n,answer] of [asked(),asked('sending'),accepted,asked('delivered',{accepted_at:PRESSED,delivered_at:PRESSED})].entries()) {
    if (n) await ui.advance(20_000);
    await ui.reply(answer);
    seen.push(looks());
    assert.ok(ui.body.querySelectorAll('li').every((item,at) => item === items[at]));
    assert.equal(items.filter(item => item.attributes['aria-current']).length, 1);
  }
  assert.deepEqual(seen, ['yes no no no','yes no no no','yes yes yes no','yes yes yes yes']);
});

test('a refused press takes the steps away again, or gives back the request before it', async () => {
  const none = await mount(free);
  none.click('Send now');
  await refuse(none);
  assert.equal(none.body.querySelector('.mail-progress').hidden, true);
  const earlier = asked('delivered',{due:'2026-03-06T22:14:59Z'}), before = await mount(earlier);
  before.click('Send now');
  assert.equal(steps(before)[0], 'asked Requested');
  await refuse(before,earlier);
  assert.equal(steps(before).at(-1), 'done Mail server receipt *');
});

test('the mark moves only while the page checks by itself', async () => {
  const ui = await mount(free), checks = () => ui.body.querySelector('.mail-part mail-once').dataset.checks;
  assert.equal(checks(), '');
  ui.click('Send now');
  assert.equal(checks(), '');
  await ui.reply(asked());
  assert.equal(checks(), 'checking');
  for (let n = 0; n < 3; n++) {
    await ui.advance(20_000);
    await ui.reply(null);
  }
  assert.equal(checks(), 'ended');
  ui.click(refresh);
  await ui.reply(asked('delivered'));
  assert.equal(checks(), '');
  const css = read('assets/my-signals-email.css');
  assert.equal(css.match(/mail-breathe/g).length, 2, 'its keyframes and one use');
  assert.match(css, /\[data-checks=checking\] \.mail-step\.is-now::before \{ animation:mail-breathe/);
  assert.match(css, /@media \(prefers-reduced-motion:reduce\) \{[^}]+\.mail-step\.is-now::before \{ animation:none!important \}/);
});

for (const [status, more, under, full] of [
  ['queued', {}, 'Queued. Waiting for the sender.', 'Waiting for the sender. Refresh status before requesting another email.'],
  ['sending', {}, 'Sending. Wait for the result before requesting another email.', 'Wait for the result before requesting another email.'],
  ['retry', {}, 'Retry pending. The sender will try again.', 'The sender will try again. Refresh status before making another request.'],
  ['queued', {due:'2026-03-06T22:59:59Z'}, 'The usual send window has passed.', 'The usual send window has passed. Refresh status before making another request.'],
  ['accepted', {}, 'Awaiting delivery receipt. The email service accepted this request. Delivery to the receiving server is still unconfirmed.',
    'The email service accepted this request. Delivery to the receiving server is still unconfirmed.'],
  ['accepted', {due:'2026-03-06T22:44:59Z'}, 'The provider accepted this email. No delivery receipt is recorded yet.',
    'The provider accepted this email. No delivery receipt is recorded yet. Refresh status before trying again.'],
  ['delivered', {}, 'Delivered to mail server. Check your inbox and junk folder. The receipt confirms acceptance by your mail server only.',
    'Check your inbox and junk folder. The receipt confirms acceptance by your mail server only.'],
  ['cancelled', {}, 'This request was cancelled. Check your current schedule before making another request.',
    'This request was cancelled. Check your current schedule before making another request.'],
  ['expired', {}, 'The send window closed. Review the publication time.', 'The send window closed. Open My Signals to review the publication time.'],
  ['failed', {}, 'Delivery was not confirmed.', 'Delivery was not confirmed. Check My Signals before requesting another email.'],
  ['bounced', {}, 'The mail server returned this email. Check your address and contact support before resuming.',
    'The mail server returned this email. Check your address and contact support before resuming.'],
  ['complained', {}, 'Email to this address was stopped. Contact support if the report was unintended.',
    'Email to this address was stopped. Contact support if the report was unintended.'],
  ['suppressed', {}, 'Email to this address was stopped. Contact support to review it.', 'Email to this address was stopped. Contact support to review it.'],
  ['something-new', {}, 'Check your inbox before trying again.', 'Refresh status. Check your inbox before trying again.'],
]) {
  test('the sentence under the steps at ' + status + (more.due ? ', overdue' : '') + ', and the full one in Recent emails where no steps are drawn', async () => {
    const ui = await mount(asked(status,more)), said = ui.body.querySelector('.mail-outcome').querySelector('p');
    assert.equal(said.textContent, under);
    assert.doesNotMatch(under, /Refresh status|My Signals/);
    const recent = one => one.body.querySelector('.mail-recent');
    assert.equal(recent(ui).querySelectorAll('details').length, 0, 'the steps say it, so its line in Recent emails does not open');
    assert.match(recent(ui).querySelector('.mail-one').textContent, /^One-time · .+ · Mar 6, 2026, /);
    const shut = await mount({...asked(status,more),saved:1,choices:[choice],ready:false});
    assert.equal(shut.body.querySelector('.mail-progress'), undefined);
    assert.ok(recent(shut).querySelectorAll('p').some(line => line.textContent === full));
    const stopped = steps(ui).some(step => step.startsWith('stopped'));
    assert.equal(said.dataset.kind, stopped ? 'review' : status === 'delivered' ? 'good' : '');
    assert.equal(ui.body.querySelector('.mail-review').hidden, true, 'a failure of this request is said once, by the steps');
    assert.equal(/ · 1 to review$/.test(ui.title.textContent), stopped && status !== 'cancelled');
  });
}

test('every other failure stays in the box, and one-time failures too where no steps are drawn', async () => {
  const older = once('expired',{due:'2026-03-06T21:14:59Z'});
  const ui = await mount({...free,history:[once('failed'),older,other]});
  assert.equal(ui.title.textContent, 'Email updates · Off · 3 to review');
  assert.deepEqual(ui.body.querySelector('.mail-review').querySelectorAll('summary').map(line => line.textContent),
    ['One-time · Expired','Scheduled · Bounced']);
  const closed = await mount({...saved,history:[once('failed')]});
  assert.deepEqual(closed.body.querySelector('.mail-review').querySelectorAll('summary').map(line => line.textContent), ['One-time · Failed']);
});

// ---------- The title ----------
for (const [name, start, title, cancel] of [
  ['queued', asked(), 'Email pending', true],
  ['accepted, not yet received', accepted, 'Email pending', false],
  ['received', asked('delivered'), 'Off', false],
  ['failed', asked('failed'), 'Off · 1 to review', false],
  ['accepted, its checks over', asked('accepted',{due:'2026-03-06T22:54:59Z'}), 'Off', false],
  ['accepted, beside a schedule', {...accepted,saved:1,choices:[choice]}, '1 scheduled · Email pending', true],
  ['queued, email paused', {...asked(),saved:1,choices:[choice],enabled:false,ready:false}, 'Paused · Email pending', true],
  ['queued, choices not confirmed', {...asked(),saved:1,choices:[{...choice,confirmed:false}]}, 'Saved choices · Email pending', true],
]) {
  test('the title with a one-time request ' + name, async () => {
    const ui = await mount(start);
    assert.equal(ui.title.textContent, 'Email updates · ' + title);
    assert.equal(!!ui.button(stop), cancel, 'Unsubscribe shows for what it can cancel, as before');
  });
}

test('the title says a request is pending until its checks have ended', async () => {
  const ui = await follow(accepted);
  assert.equal(ui.title.textContent, 'Email updates · Email pending');
  for (let n = 0; n < 3; n++) {
    assert.equal(ui.title.textContent, 'Email updates · Email pending');
    await ui.advance(20_000);
    await ui.reply(null);
  }
  assert.match(foot(ui), /Automatic checks ended/);
  assert.equal(ui.title.textContent, 'Email updates · Off');
});

// ---------- What a wait looks like, and where its answer goes ----------
test('only the pressed button shows the wait; the rest wait with their looks, and all are given back as they were', async () => {
  const ui = await mount({...plain,saved:1,choices:[choice]});
  const controls = ui.body.querySelectorAll('button,input,select'), send = ui.button('Send now');
  const before = controls.map(node => !!node.disabled);
  assert.ok(before.includes(true) && before.includes(false));
  ui.click('Send now');
  assert.ok(controls.every(node => node.disabled));
  assert.deepEqual(controls.filter(node => node.dataset.busy), [send]);
  assert.deepEqual(controls.map(node => node.dataset.waits !== 'yes'), before, 'one that was off already is not marked');
  await ui.reply({...asked(),saved:1,choices:[choice]});
  assert.deepEqual(controls.map(node => !!node.disabled), before);
  assert.ok(controls.every(node => !node.dataset.waits && !node.dataset.busy));
});

test('the wait marks the panel\'s body as busy, never the status line, which a screen reader must hear', async () => {
  const ui = await mount(free);
  ui.click('Send now');
  assert.equal(ui.body.attributes['aria-busy'], 'true');
  assert.equal(ui.root.attributes['aria-busy'], undefined);
  assert.equal(ui.status.attributes['aria-busy'], undefined);
  assert.equal(ui.body.querySelectorAll('[role=status]').length, 0);
  await ui.reply(asked());
  assert.equal(ui.body.attributes['aria-busy'], undefined);
});

test('amber is for what takes something away or was refused; a normal wait is quiet', async () => {
  for (const [label, kind] of [['Send now','wait'],['Remove','review'],[stop,'review']]) {
    const ui = await mount({...plain,saved:1,choices:[choice]});
    ui.click(label);
    assert.equal(ui.status.dataset.kind, kind, label);
  }
});

test('the last check and Refresh status stand under the steps, or at the foot of the panel when there are none', async () => {
  const ui = await mount(free), line = ui.body.querySelector('.mail-foot'), again = ui.button(refresh);
  const inside = name => ui.body.querySelector(name).contains(line);
  assert.ok(inside('.mail-end') && !inside('.mail-under'));
  ui.click('Send now');
  assert.ok(inside('.mail-under') && !ui.body.querySelector('.mail-end').children.length);
  await refuse(ui);
  assert.ok(inside('.mail-end') && !ui.body.querySelector('.mail-under').children.length);
  assert.equal(ui.button(refresh), again);
});

test('the steps keep a quiet caption after a reload, and none stands without them', async () => {
  const caption = ui => ui.body.querySelector('.mail-answer').querySelector('.mail-said');
  const ui = await mount(asked());
  assert.deepEqual([caption(ui).textContent,caption(ui).dataset.kind], [CAPTION,'wait']);
  assert.equal(ui.status.textContent, '', 'nobody pressed, so nothing is announced');
  assert.equal(caption(await mount(free)).textContent, '');
});

// ---------- "Progress updates below." stands only while it is true ----------
const room = ui => ui.body.querySelector('.mail-part mail-once').dataset.answered;
const speaks = ui => [ui.title,ui.status,ui.body].map(node => node.textContent).join(' ');
for (const [status, more, spoken] of [
  ['delivered', {}, 'Delivered to mail server. Check your inbox and junk folder. The receipt confirms acceptance by your mail server only.'],
  ['cancelled', {}, 'Cancelled. This request was cancelled. Check your current schedule before making another request.'],
  ['expired', {}, 'Expired. The send window closed. Review the publication time.'],
  ['failed', {}, 'Failed. Delivery was not confirmed.'],
  ['bounced', {}, 'Bounced. The mail server returned this email. Check your address and contact support before resuming.'],
  ['complained', {}, 'Marked as spam. Email to this address was stopped. Contact support if the report was unintended.'],
  ['suppressed', {}, 'Stopped by email service. Email to this address was stopped. Contact support to review it.'],
]) {
  test('at ' + status + ' the place beside Send now is empty again: after the wait, at once, and on opening', async () => {
    const waited = await follow();
    assert.equal(answers(waited)[0], CAPTION);
    await waited.advance(20_000);
    await waited.reply(asked(status,more));
    // The answer to the press can already hold the end, when the same press reached the database before.
    const atOnce = await follow(asked(status,more));
    for (const ui of [waited,atOnce]) {
      assert.deepEqual(answers(ui), []);
      assert.equal(ui.status.textContent, spoken, 'told once, in the words under the steps');
      assert.equal(ui.status.dataset.placed, 'yes');
      assert.match(beside(ui), /^Next request possible at \d+:20 [AP]M\.$/, 'the hold is still said');
      assert.equal(room(ui), 'yes', 'its room stays, so nothing moves');
    }
    const opened = await mount(asked(status,more));
    assert.deepEqual([answers(opened),opened.status.textContent,room(opened)], [[],'',undefined], 'no words, and no room kept for them');
  });
}

test('when the checks end with no outcome, the place beside Send now is empty and the steps\' words are told', async () => {
  // Fifteen minutes with nothing sent, and nothing new said in all that time.
  const over = await follow();
  for (let n = 0; n < 45; n++) {
    assert.equal(answers(over)[0], CAPTION);
    await over.advance(20_000);
    await over.reply(asked());
  }
  assert.match(foot(over), /Automatic checks ended/);
  assert.deepEqual([answers(over),over.status.textContent,over.status.dataset.kind],
    [[],'Send status overdue. The usual send window has passed.','review']);
  // Three checks without an answer.
  const lost = await follow();
  for (let n = 0; n < 3; n++) {
    assert.equal(answers(lost)[0], CAPTION);
    await lost.advance(20_000);
    await lost.reply(null);
  }
  assert.match(foot(lost), /Automatic checks ended/);
  assert.deepEqual([answers(lost),lost.status.textContent], [[],'Queued. Waiting for the sender.']);
  // And on opening the page on one that waits for a check by hand.
  const opened = await mount(asked('queued',{due:'2026-03-06T22:54:59Z'}));
  assert.deepEqual([answers(opened),opened.status.textContent,room(opened)], [[],'',undefined]);
});

test('nothing says "below" where no steps are drawn', async () => {
  for (const closed of [{enabled:false,ready:false},{ready:false}]) {
    const later = await follow();
    await later.advance(20_000);
    await later.reply({...asked(),...closed});
    const atOnce = await follow({...asked(),...closed});
    for (const ui of [later,atOnce]) {
      assert.equal(ui.body.querySelector('.mail-progress'), undefined);
      assert.doesNotMatch(speaks(ui), /updates below/);
      assert.equal(ui.status.textContent, 'Queued. Waiting for the sender.');
      assert.equal(ui.status.dataset.placed, undefined, 'the status line itself shows it');
    }
  }
  // An account whose email was taken away sees no history, and its panel leaves when nothing is on its way.
  const gone = {allowed:false,enabled:false,ready:false,owner:false};
  const waiting = await follow(asked(), {...free,owner:false});
  await waiting.advance(20_000);
  await waiting.reply({...asked(),...gone});
  assert.equal(waiting.status.textContent, '');
  assert.ok(waiting.button(stop) && !waiting.root.hidden);
  const over = await follow(asked(), {...free,owner:false});
  await over.advance(20_000);
  await over.reply({...asked('delivered'),...gone});
  assert.equal(over.root.hidden, true);
});

test('a press that is answered without its request in the history is still answered', async () => {
  const ui = await follow(free);
  assert.equal(answers(ui)[0], CAPTION);
});

test('a change that only time has made is told once too, and the status line never keeps an old one', async () => {
  // Found on opening the page: nobody pressed, and the last check finds it overdue.
  const found = await mount(asked());
  for (let n = 0; n < 45; n++) {
    assert.equal(found.status.textContent, '');
    await found.advance(20_000);
    await found.reply(asked());
  }
  assert.equal(found.status.textContent, 'Send status overdue. The usual send window has passed.');
  // Accepted, and half an hour later the reader comes back to the window, or presses Refresh status.
  const back = await follow();
  await back.advance(20_000);
  await back.reply(accepted);
  assert.match(back.status.textContent, /^Awaiting delivery receipt\. /);
  back.document.hidden = true;
  await back.resume('visibilitychange');
  await back.advance(1_800_000);
  back.document.hidden = false;
  await back.resume('visibilitychange');
  assert.equal(back.status.textContent, 'Receipt overdue. The provider accepted this email. No delivery receipt is recorded yet.');
  const late = await mount(accepted);
  for (let n = 0; n < 45; n++) { await late.advance(20_000); await late.reply(accepted); }
  assert.equal(late.status.textContent, '');
  await late.advance(900_000);
  late.click(refresh);
  await late.reply(accepted);
  assert.match(late.status.textContent, /^Receipt overdue\. /);
});

test('the room beside Send now comes with the first words, stays through a redraw, and on a phone is not there before', async () => {
  const ui = await mount(asked('delivered'));
  assert.equal(room(ui), undefined);
  ui.click('Send now');
  assert.match(beside(ui), /^Send now is on hold/);
  assert.equal(room(ui), 'yes', 'for the sentence of a hold too');
  const waited = await follow({...asked(),saved:1,choices:[choice]});
  waited.click(stop);
  await waited.reply({...free,history:[once('cancelled')]});
  assert.equal(steps(waited)[1], 'stopped Cancelled *');
  assert.equal(room(waited), 'yes', 'the steps stay where they were when Unsubscribe is answered');
  const phone = read('assets/my-signals-email.css').match(/@media \(max-width:540px\) \{\n([\s\S]*?)\n\}/g).at(-1);
  assert.match(phone, /\[data-request=yes\] \.mail-answer::before \{ content:attr\(data-room\) \}/);
  assert.match(phone, /\[data-request=yes\]:not\(\[data-answered\]\) \.mail-answer::before \{ content:none \}/);
});

test('no style for a pointer that rests on a button reaches a Send now that is on hold', () => {
  const css = read('assets/my-signals-email.css').replace(/\/\*[\s\S]*?\*\//g, '');
  const rests = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(([, , body]) => /background|color/.test(body))
    .flatMap(([, list]) => list.split(',')).map(one => one.trim()).filter(one => /button|mail-send/.test(one) && /:(hover|active)/.test(one.replace(/:not\(:(hover|active)\)/g, '')));
  assert.ok(rests.length, 'the buttons still answer a pointer');
  for (const one of rests) assert.match(one, /:not\(\[aria-disabled=true\]\)/, one);
  assert.match(css, /#signal-email button\[aria-disabled=true\] \{ background:#23334c; color:#b5c6d8; cursor:default \}/);
});

test('the sentence of a hold goes when the hold ends', async () => {
  // To the quiet words when the request is still followed, and to nothing when it is over.
  for (const [status,left] of [['delivered',''],['sending',CAPTION]]) {
    const ui = await mount(asked(status));
    ui.click('Send now');
    assert.match(beside(ui), /^Send now is on hold/);
    await ui.advance(300_000);
    assert.ok(!held(ui));
    assert.equal(beside(ui), left);
    assert.equal(ui.status.textContent, '');
  }
});

for (const [label, start, answer, words] of [
  ['Remove', {...plain,saved:1,choices:[choice]}, plain, 'Choice removed.'],
  [stop, {...plain,saved:1,choices:[choice]}, plain, 'No saved choices or pending emails shown.'],
  ['Send now', free, null, 'Check again'],
]) {
  test('when the answer to ' + label + ' takes the button away, the keyboard goes to ' + words, async () => {
    const ui = await mount(start), node = ui.button(label);
    ui.document.activeElement = node;
    ui.click(label);
    ui.document.activeElement = ui.document.body; // what a browser does when the button is disabled
    await ui.reply(answer);
    assert.equal(focused.node.textContent, words);
    assert.equal(focused.options.preventScroll, true);
  });
}

test('a reader who has moved on keeps the keyboard\'s place', async () => {
  const ui = await mount(free);
  ui.document.activeElement = ui.button('Send now');
  ui.click('Send now');
  ui.document.activeElement = new Element('a');
  await ui.reply(asked());
  assert.equal(focused, null);
});

// ---------- What the panel promises, and what stands between two sends ----------
test('coming back to the window while a read is out starts no second one', async () => {
  const ui = await follow();
  await ui.advance(20_000);
  assert.equal(ui.calls.length, 3);
  for (const event of ['focus','visibilitychange']) {
    await ui.resume(event);
    await ui.advance(1_000);
  }
  assert.equal(ui.calls.length, 3);
  await ui.reply(asked());
  await ui.advance(20_000);
  assert.equal(ui.calls.length, 4);
});

test('while a check is out no press goes through, even on a button that is not disabled', async () => {
  const ui = await mount(free), send = ui.button('Send now');
  ui.click(refresh);
  send.disabled = false;
  send.events.click();
  assert.deepEqual(ui.actions(), ['state','state']);
  await ui.reply(free);
  ui.click('Send now');
  assert.deepEqual(ui.actions(), ['state','state','now']);
});

test('the limits, what an email never holds, and what saving replaces are said in these words', async () => {
  const ui = await mount({...plain,saved:1,choices:[choice]});
  ui.click('Edit');
  const all = ui.body.querySelectorAll('p,small').map(node => node.textContent);
  for (const words of [
    'Email is optional. Your reminders link to My Signals. Symbols, signal names and figures stay on the signed-in page.',
    'Request a link without subscribing. Up to three requests per 24 hours, five minutes apart.',
    'Saving replaces this choice and cancels any pending email that includes it. Other schedules stay in place.',
  ]) assert.ok(all.includes(words), words);
  assert.equal(ui.button(stop).textContent, 'Unsubscribe and cancel pending emails');
});

test('the schedule of an update for one symbol says when it is sent, and no other schedule does', async () => {
  const words = 'An update for one symbol is sent only when the latest run holds it.';
  const ui = await mount(free);
  const beside = () => ui.body.querySelector('.schedule-preview').querySelectorAll('small').filter(node => node.textContent === words).length;
  const [signal, , at] = ui.body.querySelector('fieldset').querySelectorAll('select');
  const pick = (control, value) => { control.value = value; control.onchange(); };
  for (const id of ['dealer-gamma','probability-zones','normalized-profit','symbol-health','heatmap']) {
    pick(signal, id);
    for (const time of ['update','0830']) {
      pick(at, time);
      assert.equal(beside(), 1, id + ' at ' + time);
    }
  }
  for (const id of ['top-10','buys','sells']) {
    pick(signal, id);
    assert.equal(beside(), 0, id + ' covers every symbol');
  }
  // Once in the panel, however many choices are saved, and where the reader edits a choice for one symbol.
  const one = {...choice,id:'one',signal:'heatmap',symbol:'DEMO'};
  const kept = await mount({...plain,saved:2,choices:[one,{...one,id:'two',at:'0830'}]});
  kept.click('Edit');
  assert.equal(kept.body.textContent.split(words).length - 1, 1);
  // On a line of its own, and no line of the fine print runs the panel's whole width.
  assert.match(read('assets/my-signals-email.css'), /\.schedule-preview small \{ display:block; max-width:80ch;/);
  // Nothing is promised where no schedule can be made.
  const shut = await mount(blocked);
  assert.equal(shut.body.textContent.includes(words), false);
});

test('every control of the panel is at least 44 px high', () => {
  const rules = [...read('assets/my-signals-email.css').matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([,on,rule]) => [on.trim(),rule]);
  const heights = kind => rules.filter(([on]) => kind.test(on)).flatMap(([on,rule]) =>
    [...rule.matchAll(/min-height:\s*([\d.]+)(px)?/g)].map(([,px]) => [on,Number(px)]));
  for (const kind of [/summary(?![\w-])/,/button(?![\w-])/,/select(?![\w-])/,/label(?![\w-])/,/\.schedule-email$/]) {
    const found = heights(kind);
    assert.ok(found.length, String(kind));
    for (const [on,px] of found) assert.ok(px >= 44, on + ' is ' + px);
  }
});

// ---------- Each time is said once ----------
/** Draws in another time zone than this computer's. */
async function inZone(zone, draw) {
  const own = process.env.TZ;
  process.env.TZ = zone;
  try { return await draw(); } finally {
    if (own === undefined) delete process.env.TZ;
    else process.env.TZ = own;
  }
}

test('a saved time is given in the reader\'s own time alone, and in New York\'s too only where the day is another', async () => {
  const kept = {...free,saved:2,choices:[second,{...choice,confirmed:false}]};
  const row = async zone => inZone(zone, async () => {
    const ui = await mount(kept), said = ui.body.querySelectorAll('.mail-line').map(node => node.children[0].textContent);
    assert.equal(said[1], 'Pricing Engine 5 Buys · After evening publication · Off until confirmed');
    ui.click('Edit');
    assert.equal(ui.body.querySelector('legend').textContent, 'Edit ' + said[0]);
    return said[0];
  });
  assert.equal(await row('America/Chicago'), 'Pricing Engine 5 Sells · Weekdays, 7:30 AM CDT'); // the next is Monday, after the clocks change
  assert.equal(await row('America/New_York'), 'Pricing Engine 5 Sells · Weekdays, 8:30 AM EDT');
  assert.match(await row('Pacific/Auckland'), /^Pricing Engine 5 Sells · Weekdays, 8:30 AM ET · 1:30 AM /, 'Tuesday to Saturday there');
});

test('both times stay in the list of times, and the next one is given once, with its day', async () => {
  await inZone('America/Chicago', async () => {
    const ui = await mount(free), [, , at] = ui.body.querySelector('fieldset').querySelectorAll('select');
    assert.equal(at.children[1].label, '7:30 AM CDT · 8:30 AM ET');
    at.value = '0830';
    at.onchange();
    assert.equal(ui.body.querySelector('.schedule-preview').querySelector('b').textContent, 'Next weekday slot · Mon, Mar 9, 7:30 AM CDT');
  });
});

test('Recent emails names no zone in its heading, gives the minute, and opens every email but the one with steps', async () => {
  await inZone('America/Chicago', async () => {
    const older = once('delivered',{due:'2026-03-06T21:14:59Z',accepted_at:'2026-03-06T21:15:30Z',delivered_at:'2026-03-06T21:16:30Z'});
    const ui = await mount({...accepted,history:[...accepted.history,older,other]}), recent = ui.body.querySelector('.mail-recent');
    assert.equal(recent.querySelector('summary').textContent, 'Recent emails');
    assert.deepEqual(recent.querySelectorAll('.mail-one').map(line => line.textContent), ['One-time · Awaiting delivery receipt · Mar 6, 2026, 5:14 PM CST']);
    assert.deepEqual(recent.querySelectorAll('details').map(fold => fold.querySelector('summary').textContent),
      ['One-time · Delivered to mail server · Mar 6, 2026, 3:14 PM CST','Scheduled · Bounced · Mar 6, 2026, 2:15 PM CST']);
    assert.match(recent.textContent, /Service accepted Mar 6, 2026, 3:15 PM CST/);
    assert.equal(ui.body.querySelector('.mail-review').querySelector('small').textContent, 'Due Mar 6, 2026, 2:15 PM CST');
    // A day later the page draws no steps for it, so its line opens like the rest.
    await ui.advance(86_400_000);
    ui.click(refresh);
    await ui.reply({...accepted,history:[...accepted.history,older,other]});
    assert.equal(recent.querySelectorAll('.mail-one').length, 0);
    assert.equal(ui.body.querySelector('.mail-recent').querySelectorAll('details').length, 3);
  });
  // The owners compare the ledger's times with other records, so there the second stays.
  assert.match(read('assets/email-ledger.js'), /stamp as date/);
  assert.match(read('assets/notice-ui.js'), /stamp\(value, seconds = true\)/);
});
