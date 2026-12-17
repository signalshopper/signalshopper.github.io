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

class Element {
  constructor(tag) { this.tag = tag; }
  attributes = {};
  children = [];
  style = {};
  dataset = {};
  events = {};
  append(...nodes) { this.children.push(...nodes); }
  replaceChildren(...nodes) { this.children = nodes; }
  get textContent() { return this.children.map(n => n instanceof Element ? n.textContent : n).join(''); }
  set textContent(value) { this.replaceChildren(value); }
  setAttribute(name, value) { this.attributes[name] = value; }
  removeAttribute(name) { delete this.attributes[name]; }
  addEventListener(name, fn) { this.events[name] = fn; }
  add(option) { if (!this.children.length) this.value = option.value; this.append(option); }
  querySelectorAll(selector) {
    return this.children.filter(n => n instanceof Element).flatMap(n => {
      const hit = selector.split(',').includes(n.tag) || (n.className && selector === '.' + n.className)
        || (selector === '[role=status]' && n.role === 'status');
      return [...(hit ? [n] : []), ...n.querySelectorAll(selector)];
    });
  }
  focus() {}
  querySelector(selector) {
    if (selector === 'fieldset select') return this.querySelector('fieldset')?.querySelector('select');
    return this.querySelectorAll(selector)[0];
  }
}

async function mount(initial, { waitForLoad = false, waitForReader = false, restored = false } = {}) {
  let now = Date.parse('2026-03-06T23:14:59Z');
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
  root.hidden = true;
  root.append(title, body, status);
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
    body:new Element('body'), createElement:tag => new Element(tag),
    querySelectorAll:q => q === '.signal-card[data-card]' ? [card] : [],
    addEventListener(type, fn) { events[type] = fn; },
  };
  const mountEmail = ui.runInNewContext({
    Date:Clock,
    Option:class { constructor(label,value) { this.value=value; } },
    crypto:{ randomUUID:() => 'fixture-' + (++ids) },
    document,
    setTimeout(fn, ms) { timers.set(fn, now + ms); return fn; },
    clearTimeout(fn) { timers.delete(fn); },
    addEventListener(type, fn) { events[type] = fn; },
    location:{ reload() {} },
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
    suspend(ms) { now += ms; },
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
  assert.equal(ui.root.attributes['aria-busy'], 'true');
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
  assert.equal(ui.root.attributes['aria-busy'], undefined);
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
    assert.equal(ui.root.attributes['aria-busy'], 'true');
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
  assert.equal(ui.root.attributes['aria-busy'], 'true');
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
  assert.equal(ui.root.attributes['aria-busy'], 'true');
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
  assert.equal(ui.root.attributes['aria-busy'], 'true');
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
  assert.equal(ui.root.attributes['aria-busy'], undefined);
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
      assert.equal(ui.root.attributes['aria-busy'], 'true');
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
    assert.equal(ui.root.attributes['aria-busy'], 'true');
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
    assert.equal(ui.root.attributes['aria-busy'],'true');
    assert.equal(ui.timers.size,1);
    if (result==='timeout') await ui.advance(20_000);
    else if (result==='denied') { ui.calls[2].reject(new Error('private detail')); await settle(); }
    else await ui.reply(result==='active'?saved:result==='off'?off:{...blocked,history:history('unknown')});
    readOnly(ui);
    ui.click('Check again');
    if (result==='timeout') { ui.calls[2].resolve(saved); await settle(); }
    assert.equal(ui.root.attributes['aria-busy'],'true');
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

test('an uncertain one-time request keeps its ID until an explicit timely receipt', async () => {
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
  assert.deepEqual(ui.calls[5].data,ui.calls[1].data);
  await ui.reply(available);
  ui.click('Send now');
  assert.deepEqual(ui.calls[6].data,{request:'fixture-2',confirm:true});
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
  assert.equal(ui.root.attributes['aria-busy'],'true');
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
