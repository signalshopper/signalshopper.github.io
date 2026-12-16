// The real form runs with invented inputs in a VM. Only the in-memory transport is available.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const page = readFileSync(new URL('../assets/trial-request.js', import.meta.url), 'utf8');
const settle = () => new Promise(resolve => setImmediate(resolve));

// Only the dialog controls used by the real form. No HTML renderer or browser.
class Element {
  constructor(tag) { this.tag = tag; }
  children = [];
  events = {};
  value = '';
  hidden = false;
  classList = { add() {}, remove() {}, toggle() {} };
  append(child) { this.children.push(child); }
  replaceChildren(...children) { this.children = children; }
  setAttribute(key, value) { this[key] = key === 'hidden' ? true : value; }
  getAttribute(key) { return this[key]; }
  removeAttribute(key) { delete this[key]; }
  addEventListener(name, handler) { this.events[name] = handler; }
  focus() {}
  showModal() { this.open = true; }
  close() { this.open = false; this.events.close(); }
  querySelectorAll(selector) {
    const matches = node => selector === node.tag || selector === '.' + node.className ||
      selector === 'input[value="' + node.value + '"]' && node.tag === 'input';
    return this.children.filter(c => c instanceof Element)
      .flatMap(c => [...(matches(c) ? [c] : []), ...c.querySelectorAll(selector)]);
  }
  querySelector(selector) { return this.querySelectorAll(selector)[0]; }
}

const response = (status, data) => ({
  status, ok: status >= 200 && status < 300, json: async () => data,
});

// Leave the selected POST pending so the test can simulate loss, cancellation or a reply.
async function start(legacy, byEmail = true, website = '', answers = {}) {
  const calls = [], timers = new Set(), prompts = [];
  const expected = legacy ? ['/request', '/trial'] : ['/request'];
  let allowRetry = false;
  function transport(url, options) {
    const call = { url, method: options.method, body: JSON.parse(options.body), redirect: options.redirect, signal: options.signal };
    calls.push(call);
    if (legacy && calls.length === 1) return Promise.resolve(response(404, { error: 'not found' }));
    return new Promise((resolve, reject) => { call.reply = resolve; call.reject = reject; });
  }

  const window = { confirm(text) { prompts.push(text); return allowRetry; } }, body = new Element('body');
  const document = {
    body, head: new Element('head'), documentElement: { style: {} },
    createElement: tag => new Element(tag), querySelector: () => null, addEventListener() {},
  };
  runInNewContext(page, {
    window, document, URL, AbortController, fetch: transport,
    location: new URL('http://localhost/'), navigator: { language: 'en' }, innerWidth: 800, innerHeight: 600,
    setTimeout(fn) { timers.add(fn); return fn; }, clearTimeout(fn) { timers.delete(fn); },
  });
  window.SignalShopperTrial.open('evaluation');
  const dialog = body.querySelector('dialog'), form = dialog.querySelector('form');
  const fields = { name: 'Fixture', email: ['fixture', 'desk.invalid'].join('@'), role: 'Test',
    firm: 'Example', firmKind: 'Other', message: 'Invented request', website };
  Object.assign(fields, answers);
  const controls = ['input', 'select', 'textarea'].flatMap(tag => form.querySelectorAll(tag))
    .filter(node => Object.hasOwn(fields, node.name));
  for (const control of controls) control.value = fields[control.name];
  const choice = form.querySelector('input[value="By email"]');
  choice.checked = byEmail;
  const go = form.querySelectorAll('button').find(b => b.type === 'submit');
  const submit = () => form.events.submit({ preventDefault() {} });
  submit();
  await settle();
  const checkPaths = () => assert.deepEqual(calls.map(c => c.method + ' ' + c.url), expected.map(p => 'POST http://localhost:8788' + p));
  checkPaths();
  assert.equal(go.disabled, true);
  assert.deepEqual(calls[0].body.delivery, byEmail ? ['By email'] : []);

  async function finished(success) {
    await settle();
    checkPaths();
    assert.equal(timers.size, 0);
    assert.equal(go.disabled, false);
    assert.equal(form.querySelector('.sst-body').inert, false);
    assert.equal(form.hidden, success);
    const done = dialog.querySelector('.sst-done');
    assert.equal(done.hidden, !success);
    if (success) assert.match(done.querySelector('p').children[0], /Your free trial request is with us/);
    else {
      for (const control of controls) assert.equal(control.value, fields[control.name]);
      assert.equal(choice.checked, byEmail);
    }
    return form.querySelector('.sst-said').textContent;
  }
  return { dialog, form, calls, submit, prompts, fields, finished, pending: calls.at(-1),
    expectFallback() { expected.push('/trial'); },
    reopen: () => window.SignalShopperTrial.open('evaluation'),
    timeout() {
      assert.equal(timers.size, 1);
      for (const timer of [...timers]) { timers.delete(timer); timer(); }
    },
    async retry() {
      allowRetry = true;
      expected.push('/request');
      submit();
      await settle();
      checkPaths();
    },
  };
}

const warning = /^We could not confirm whether your request reached us\..+to check before sending it again\.$/;
const duplicate = /previous request may have reached us.+could create a duplicate.+Send another request\?/;
const missingBody = { ...response(200), async json() { throw new Error('Interrupted body'); } };

test('only the legacy route can confirm a bare ok receipt', async () => {
  const current = await start(false);
  current.pending.reply(response(200, { ok: true }));
  assert.match(await current.finished(false), warning);

  const legacy = await start(true);
  legacy.pending.reply(response(200, { ok: true }));
  await legacy.finished(true);
});

test('an unticked preference stays absent', async () => {
  const f = await start(false, false);
  f.pending.reply(response(200, { ok: true, took: 2 }));
  await f.finished(true);
});

test('the warning receives focus on loss, reopening and declining a retry', async () => {
  const f = await start(false);
  const status = f.form.querySelector('.sst-said');
  assert.equal(status.getAttribute('tabindex'), '-1');
  assert.equal(status.getAttribute('role'), 'status');
  const focused = [];
  status.focus = () => focused.push(status.textContent);
  f.pending.reject(new Error('Reply lost'));
  assert.match(await f.finished(false), warning);
  f.dialog.close();
  f.reopen();
  f.submit();
  assert.match(await f.finished(false), warning);
  assert.deepEqual(focused, Array(3).fill(status.textContent));
  assert.equal(f.prompts.length, 1);
});

for (const legacy of [false, true]) {
  const route = legacy ? 'after a 404 on /request' : 'on /request';
  test('a populated hidden field ' + route + ' cannot confirm a request', async () => {
    for (const answer of [{ ok: true }, { ok: true, took: 2 }]) {
      const f = await start(legacy, true, 'fixture');
      assert.equal(f.pending.body.website, 'fixture');
      f.pending.reply(response(200, answer));
      assert.match(await f.finished(false), warning);
      f.submit();
      assert.match(await f.finished(false), warning);
      assert.equal(f.prompts.length, 1);
    }
  });

  test('successful submission ' + route + ' keeps the preference and note', async () => {
    const f = await start(legacy);
    assert.equal(f.calls[0].body.message, 'Invented request');
    if (legacy) {
      assert.equal(f.pending.body.form, undefined);
      assert.equal(f.pending.body.message, 'Kind of firm: Other\nWants them: By email\n\nInvented request');
    }
    f.pending.reply(response(200, { ok: true, took: 2 }));
    await f.finished(true);
    assert.deepEqual(f.prompts, []);
    assert.ok(f.calls.every(c => c.redirect === 'error'));
  });

  test('pending submission ' + route + ' ignores duplicate submit and prevents closing', async () => {
    const f = await start(legacy);
    let prevented = false;
    f.dialog.events.cancel({ preventDefault() { prevented = true; } });
    assert.ok(prevented);
    f.submit();
    f.pending.reply(response(200, { ok: true, took: 2 }));
    await f.finished(true);
    assert.deepEqual(f.prompts, []);
  });

  test('a field error ' + route + ' is displayed beside the relevant field', async () => {
    const f = await start(legacy);
    f.pending.reply(response(400, { field: 'firm', error: 'Check this firm.' }));
    await f.finished(false);
    const error = f.form.querySelectorAll('p').find(e => e.id === 'ss-trial-firm-err');
    assert.equal(error.textContent, 'Check this firm.');
  });

  test('429 ' + route + ' asks the visitor to wait', async () => {
    const f = await start(legacy);
    f.pending.reply(response(429, { error: 'too many requests' }));
    assert.match(await f.finished(false), /Too many requests.*try again in a minute/);
  });

  for (const [name, outcome] of [
    ['202 accepted', response(202, { ok: true })],
    ['202 with a receipt body', response(202, { ok: true, took: 2 })],
    ['contradictory 200', response(200, { ok: true, error: 'not sent' })],
    ['error alongside a receipt', response(200, { ok: true, took: 2, error: 'not sent' })],
    ['pending outcome', response(200, { ok: true, took: 2, pending: true })],
    ['invalid receipt version', response(200, { ok: true, took: '2' })],
    ['explicit 502 not sent', response(502, { error: 'not sent' })],
    ['empty 502', response(502, {})],
    ['malformed 502', { ...response(502), async json() { throw new SyntaxError('Incomplete JSON'); } }],
    ['500 not sent', response(500, { error: 'not sent' })],
    ['503 with a success body', response(503, { ok: true })],
    ['504 without a body', response(504, null)],
  ]) {
    test(name + ' ' + route + ' waits for confirmation before any retry', async () => {
      const f = await start(legacy);
      const status = f.form.querySelector('.sst-said');
      let focused = false;
      status.focus = () => { focused = true; };
      f.pending.reply(outcome);
      assert.match(await f.finished(false), warning);
      assert.ok(focused);
      assert.deepEqual(f.prompts, []);
      f.submit(); // Decline. The original POST count and all fields must stay unchanged.
      assert.match(await f.finished(false), warning);
      assert.equal(f.prompts.length, 1);
      assert.match(f.prompts[0], duplicate);
      await f.retry(); // Accept a fresh prompt for one new submission.
      assert.equal(f.prompts.length, 2);
      assert.match(f.prompts[1], duplicate);
      assert.deepEqual(f.calls.at(-1).body, f.calls[0].body);
      f.calls.at(-1).reply(response(200, { ok: true, took: 2 }));
      await f.finished(true);
    });
  }

  for (const [name, outcome] of [
    ['lost reply', null], ['unreadable body', missingBody], ['missing receipt', response(200, {})],
    ['string instead of a boolean', response(200, { ok: 'true' })],
  ]) {
    test(name + ' ' + route + ' leaves the outcome unconfirmed and never resubmits', async () => {
      const f = await start(legacy);
      if (outcome) f.pending.reply(outcome);
      else f.pending.reject(new Error('Reply lost after POST'));
      assert.match(await f.finished(false), warning);
    });
  }

  test('timeout ' + route + ' releases the form and ignores a late reply', async () => {
    const f = await start(legacy);
    f.timeout(); // The fake transport deliberately ignores abort.
    assert.ok(f.pending.signal.aborted);
    assert.match(await f.finished(false), warning);
    f.pending.reply(legacy ? response(200, { ok: true, took: 2 }) : response(404));
    assert.match(await f.finished(false), warning);
  });

  test('a late success body ' + route + ' cannot overwrite a pending manual retry', async () => {
    const f = await start(legacy);
    let finishBody;
    f.pending.reply({ ...response(200), json: () => new Promise(resolve => { finishBody = resolve; }) });
    await settle();
    f.timeout();
    assert.match(await f.finished(false), warning);
    await f.retry();
    const retry = f.calls.at(-1);
    finishBody({ ok: true, took: 2 });
    await settle();
    assert.equal(f.form.hidden, false);
    assert.equal(f.form.querySelector('.sst-body').inert, true);
    assert.equal(retry.signal.aborted, false);
    retry.reply(response(200, { ok: true, took: 2 }));
    await f.finished(true);
  });

  test('a lost reply ' + route + ' requires explicit permission even after editing and reopening', async () => {
    const f = await start(legacy);
    f.pending.reject(new Error('No reply'));
    assert.match(await f.finished(false), warning);
    const message = f.form.querySelector('textarea');
    message.value = f.fields.message = 'Edited note';
    message.events.input();
    f.form.querySelectorAll('button').find(b => b.textContent === 'Cancel').events.click();
    assert.equal(f.dialog.open, false);
    f.reopen();
    assert.match(await f.finished(false), warning);
    f.submit(); // Decline the prompt.
    assert.match(await f.finished(false), warning);
    assert.equal(f.prompts.length, 1);
    assert.match(f.prompts[0], duplicate);
    await f.retry();
    assert.equal(f.prompts.length, 2);
    assert.equal(f.calls.at(-1).body.message, 'Edited note');
    f.calls.at(-1).reply(response(200, { ok: true, took: 2 }));
    await f.finished(true);
  });
}

test('a second 404 is terminal', async () => {
  const f = await start(true);
  f.pending.reply(response(404));
  assert.match(await f.finished(false), /did not send/i);
});

test('a redirected 404 cannot establish that the first request was rejected', async () => {
  const f = await start(false);
  f.pending.reply({ ...response(404), redirected: true });
  assert.match(await f.finished(false), warning);
});

// All lengths below include the older form's field labels, separators and line breaks.
const normalPrefix = 'Kind of firm: Other\nWants them: By email\n\n';
const shorten = /backup request was not sent.*1,000.*shorten.*optional.*try again/i;

test('a combined note at the limit keeps line breaks, the selected preference and a final emoji', async () => {
  const message = 'x'.repeat(1000 - normalPrefix.length - 4) + 'a\n🌱';
  const f = await start(true, true, '', { message });
  assert.equal(f.pending.body.message.length, 1000);
  assert.equal(f.pending.body.message, normalPrefix + message);
  f.pending.reply(response(200, { ok: true }));
  await f.finished(true);
});

test('an extra code unit blocks the older request, then a shorter edit fits without changing preferences', async () => {
  const message = 'x'.repeat(1000 - normalPrefix.length - 1) + '🌱';
  const f = await start(false, true, '', { message });
  const status = f.form.querySelector('.sst-said');
  let focused = false;
  status.focus = () => { focused = true; };
  f.pending.reply(response(404));
  assert.match(await f.finished(false), shorten);
  assert.ok(focused);
  assert.equal(f.pending.body.message, message);
  const note = f.form.querySelector('textarea');
  note.value = f.fields.message = 'Shorter\n🌱';
  note.events.input();
  await f.retry();
  assert.equal(f.prompts.length, 0);
  f.expectFallback();
  f.calls.at(-1).reply(response(404));
  await settle();
  assert.equal(f.calls.at(-1).body.message, normalPrefix + note.value);
  f.calls.at(-1).reply(response(200, { ok: true }));
  await f.finished(true);
});

for (const selected of [false, true]) {
  test('long optional answers alone block fallback with email preference ' + selected, async () => {
    const answers = { profile: 'p'.repeat(200), firmSite: 'f'.repeat(200), based: 'b'.repeat(100),
      symbols: 's'.repeat(200), today: 't'.repeat(200), heard: 'h'.repeat(100), message: '' };
    const f = await start(false, selected, '', answers);
    f.pending.reply(response(404));
    assert.match(await f.finished(false), shorten);
    assert.equal(f.prompts.length, 0);
    assert.equal(f.pending.body.heard, answers.heard);
  });
}

test('the primary form keeps a full note and separate answers even when their sum is too long', async () => {
  const message = 'x'.repeat(1000);
  const f = await start(false, true, '', { message });
  assert.equal(f.pending.body.message, message);
  assert.deepEqual(f.pending.body.delivery, ['By email']);
  f.pending.reply(response(200, { ok: true, took: 2 }));
  await f.finished(true);
});

test('an oversized retry cannot dismiss the uncertainty of a previous request', async () => {
  const f = await start(false, true, '', { message: 'x'.repeat(1000) });
  f.pending.reject(new Error('Reply lost'));
  assert.match(await f.finished(false), warning);
  await f.retry();
  f.calls.at(-1).reply(response(404));
  const text = await f.finished(false);
  assert.match(text, shorten);
  assert.match(text, /earlier request may have reached us/i);
  await f.retry();
  assert.equal(f.prompts.length, 2);
  f.calls.at(-1).reply(response(200, { ok: true, took: 2 }));
  await f.finished(true);
});
