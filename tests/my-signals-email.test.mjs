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
  querySelector(selector) { return this.querySelectorAll(selector)[0]; }
}

async function mount(initial) {
  let now = Date.parse('2026-03-06T23:14:59Z');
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
  const mountEmail = ui.runInNewContext({
    Date:Clock,
    Option:class { constructor(label,value) { this.value=value; } },
    document:{ createElement:tag => new Element(tag), querySelectorAll:() => [], addEventListener() {} },
    addEventListener() {},
  });
  const calls = [];
  const desk = {
    who:async () => ({ id:'fixture' }),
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
  assert.deepEqual(actions(), ['state']);
  await reply(initial);
  return { root, title, body, status, calls, actions, button, click, reply,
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
  ['unknown', history('unclassified')], ['missing', [{count:1}]], ['null row', [null]],
  ['wrong status type', [{status:['queued']}]], ['inherited key', history('toString')],
  ['malformed row', ['cancelled']], ['missing list', undefined], ['malformed list', {}],
  ['mixed results', [...history('delivered'), ...history('unknown')]],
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

test('fresh blocked view with unknown history reveals cancellation and refresh only', async () => {
  const ui = await mount({ ...blocked, history:[...history('bounced'), {count:1}] });
  checkRecovery(ui);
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
  ['no sibling', []],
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
  checkRecovery(ui);
  assert.deepEqual(ui.actions(), ['state','remove']);
});

test('reordered identifiable siblings and a known outcome still confirm removal', async () => {
  const third = { ...second, id:'later', at:'0930' };
  const ui = await mount({ ...saved, saved:3, choices:[choice, second, third] });
  ui.click('Remove');
  await ui.reply({ ...saved, saved:2, choices:[third, second], history:history('cancelled') });
  assert.equal(ui.status.textContent, 'Choice removed.');
  assert.match(ui.title.textContent, /2 scheduled/);
  assert.deepEqual(ui.actions(), ['state','remove']);
});
