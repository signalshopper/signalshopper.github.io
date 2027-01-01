// Item 20, the private app: what OUR code does on its side, tested here with invented people and stubbed answers.
//   node --test tests/
//
// The private app's own code is not in this repository and is not tested here. These tests cover the site code
// that works with it:
//   1. the header and the Signal Lab page, for each role (owner, team, guest, no role, signed out)
//   2. signing out: what it ends, and what it leaves alone
//   3. the sign-in page's "Cloudflare Access" pass-through (site 76): which words reach the reader, and what never does
//   4. two updates in a row, as a reader is told of them: the newest is shown, once each
//
// Every person, token, key, address and answer below is invented. Addresses use the reserved ".invalid" ending.
// Nothing here reaches a network: every request is answered by a stub.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, writeFileSync, cpSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import vm from 'node:vm';

const root = new URL('../', import.meta.url);
const read = (path) => readFileSync(new URL(path, root), 'utf8');

// The site's package.json does not mark .js files as modules. The account's modules are copied as they are, at
// the start of each run, into a folder that does, and imported from there. A change to them is a change here.
//
// The copy is taken away as soon as they are in, pass or fail: nothing they load reads a file later. (A top-level
// after() took it away before. Node 20.0.0 never runs one, so every run there left a copy in the temporary folder.)
const copy = mkdtempSync(join(tmpdir(), 'private-app-our-side-'));
globalThis.Element ??= class {}; // signal-run-line.js defines an element. There is no page here, and it is not drawn.
const [deskModule, { createRuns }, { createRunLine, NEW_MS }] = await (async () => {
  try {
    cpSync(new URL('signals/src/', root), copy, { recursive: true });
    writeFileSync(join(copy, 'package.json'), '{"type":"module"}');
    return [
      await import(pathToFileURL(join(copy, 'desk.js'))),
      await import(pathToFileURL(join(copy, 'runs.js'))),
      await import(pathToFileURL(join(copy, 'signal-run-line.js'))),
    ];
  } finally {
    rmSync(copy, { recursive: true, force: true });
  }
})();

// What holds that. With the taking away left out, every other test here still passes, and each run leaves a copy.
test('the copy of the modules is gone from the temporary folder once they are in', () => {
  assert.ok(copy.startsWith(join(tmpdir(), 'private-app-our-side-')), 'the copy had a folder of its own in the temporary folder');
  assert.equal(existsSync(copy), false, 'the copy is still there');
  assert.equal(typeof deskModule, 'object');
  assert.equal(typeof createRuns, 'function');
  assert.equal(typeof createRunLine, 'function');
  assert.equal(typeof NEW_MS, 'number');
});

// ---------- invented people ----------
const at = (name) => [name, 'example.invalid'].join('@'); // no real address is written in this file
const PEOPLE = {
  owner: { id: 'u-owner', email: at('owner'), token: 'invented-token-owner', role: 'owner' },
  team: { id: 'u-team', email: at('team'), token: 'invented-token-team', role: 'team' },
  guest: { id: 'u-guest', email: at('guest'), token: 'invented-token-guest', role: 'guest' },
  'no role': { id: 'u-none', email: at('nobody'), token: 'invented-token-none', role: null },
  'signed out': null,
};
const SITE = 'https://our-site.invalid';
const DB = 'https://db.invalid';
const KEY = 'invented-publishable-key';
const settle = async () => { for (let i = 0; i < 30; i += 1) await new Promise((done) => setImmediate(done)); };

// ---------- a small stand-in for a page: only what these scripts touch ----------
class Node {
  constructor(tag, attrs = {}) {
    this.localName = tag;
    this.children = [];
    this.parent = null;
    this.attrs = new Map();
    this.dataset = {};
    this.listeners = {};
    this.hidden = false;
    this.disabled = false;
    this.value = '';
    this.own = '';
    for (const [name, value] of Object.entries(attrs)) this.setAttribute(name, value);
  }
  get id() { return this.attrs.get('id') || ''; }
  get className() { return this.attrs.get('class') || ''; }
  set className(value) { this.attrs.set('class', String(value)); }
  get href() { return this.attrs.get('href') ?? ''; }
  set href(value) { this.attrs.set('href', String(value)); }
  get title() { return this.attrs.get('title') ?? ''; }
  set title(value) { this.attrs.set('title', String(value)); }
  get src() { return this.attrs.get('src') ?? ''; }
  set src(value) { this.attrs.set('src', String(value)); }
  get classList() {
    const node = this;
    const list = () => node.className.split(/\s+/).filter(Boolean);
    return {
      contains: (name) => list().includes(name),
      add: (...names) => { node.className = [...new Set([...list(), ...names])].join(' '); },
      remove: (...names) => { node.className = list().filter((one) => !names.includes(one)).join(' '); },
      toggle(name, on = !list().includes(name)) { if (on) this.add(name); else this.remove(name); return on; },
    };
  }
  setAttribute(name, value) {
    value = String(value);
    if (name === 'hidden') this.hidden = true;
    else if (name === 'disabled') this.disabled = true;
    else this.attrs.set(name, value);
    if (name.startsWith('data-')) this.dataset[name.slice(5).replace(/-(\w)/g, (_, c) => c.toUpperCase())] = value;
  }
  getAttribute(name) { return name === 'hidden' ? (this.hidden ? '' : null) : this.attrs.get(name) ?? null; }
  hasAttribute(name) { return name === 'hidden' ? this.hidden : this.attrs.has(name); }
  removeAttribute(name) {
    if (name === 'hidden') this.hidden = false;
    this.attrs.delete(name);
    if (name.startsWith('data-')) delete this.dataset[name.slice(5)];
  }
  toggleAttribute(name) {
    if (this.hasAttribute(name)) { this.removeAttribute(name); return false; }
    this.setAttribute(name, '');
    return true;
  }
  append(...nodes) {
    for (const node of nodes) {
      if (node == null) continue;
      if (typeof node !== 'string') { node.remove(); node.parent = this; }
      this.children.push(node);
    }
  }
  prepend(...nodes) {
    const was = this.children;
    this.children = [];
    this.append(...nodes);
    this.children.push(...was);
  }
  replaceChildren(...nodes) {
    for (const child of this.children) if (typeof child !== 'string') child.parent = null;
    this.children = [];
    this.own = '';
    this.append(...nodes);
  }
  remove() {
    if (!this.parent) return;
    this.parent.children = this.parent.children.filter((child) => child !== this);
    this.parent = null;
  }
  get textContent() {
    return this.children.length ? this.children.map((c) => (typeof c === 'string' ? c : c.textContent)).join('') : this.own;
  }
  set textContent(value) { this.replaceChildren(); this.own = String(value); }
  addEventListener(type, handler) { (this.listeners[type] ||= []).push(handler); }
  fire(type, more = {}) {
    for (const handler of this.listeners[type] || []) handler({ type, target: this, preventDefault() {}, ...more });
  }
  focus() {}
  select() {}
  cloneNode() {
    const twin = new Node(this.localName);
    twin.attrs = new Map(this.attrs);
    twin.dataset = { ...this.dataset };
    twin.hidden = this.hidden;
    twin.own = this.own;
    twin.append(...this.children.map((c) => (typeof c === 'string' ? c : c.cloneNode())));
    return twin;
  }
  matches(selector) {
    if (selector.startsWith('#')) return this.id === selector.slice(1);
    if (selector.startsWith('.')) return this.classList.contains(selector.slice(1));
    const attr = /^\[([\w-]+)\]$/.exec(selector);
    if (attr) return this.hasAttribute(attr[1]);
    return this.localName === selector;
  }
  closest(selector) {
    for (let node = this; node; node = node.parent) if (node.matches(selector)) return node;
    return null;
  }
  querySelectorAll(selector) {
    const found = [];
    const walk = (node) => {
      for (const child of node.children) {
        if (typeof child === 'string') continue;
        if (child.matches(selector)) found.push(child);
        walk(child);
      }
    };
    walk(this);
    return found;
  }
  querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
}

// What a browser keeps, as a plain map.
function keeper(start = {}) {
  const map = new Map(Object.entries(start));
  return { map, getItem: (k) => (map.has(k) ? map.get(k) : null), setItem: (k, v) => map.set(k, String(v)), removeItem: (k) => map.delete(k) };
}

// A window: its page, its address, its storage and its clock. Timers are held and run only when a test says.
function browser({ href, body, local = {}, session = {}, referrer = '' }) {
  const listeners = {};
  const timers = new Map();
  let next = 1;
  const went = [];
  const location = new URL(href);
  Object.assign(location, {
    assign: (to) => went.push(['assign', String(to)]),
    replace: (to) => went.push(['replace', String(to)]),
    reload: () => went.push(['reload']),
  });
  const document = {
    body,
    referrer,
    hidden: false,
    createElement: (tag) => new Node(tag),
    getElementById: (id) => body.querySelector('#' + id),
    querySelector: (selector) => body.querySelector(selector),
    querySelectorAll: (selector) => body.querySelectorAll(selector),
    addEventListener() {},
    dispatchEvent() { return true; },
  };
  const window = {
    document, location, went, timers,
    localStorage: keeper(local),
    sessionStorage: keeper(session),
    history: { state: null, replaceState(state, title, to) { location.href = new URL(to, location.href).href; } },
    URL, URLSearchParams, AbortController, Promise, Error, Symbol, Map, Set, JSON, console,
    CustomEvent: class { constructor(type, init = {}) { this.type = type; this.detail = init.detail; } },
    Event: class { constructor(type) { this.type = type; } },
    setTimeout: (run, wait) => { timers.set(next, { run, wait }); return next++; },
    clearTimeout: (id) => timers.delete(id),
    setInterval: (run, wait) => { timers.set(next, { run, wait, every: true }); return next++; },
    clearInterval: (id) => timers.delete(id),
    addEventListener: (type, handler) => { (listeners[type] ||= []).push(handler); },
    removeEventListener() {},
    dispatch: (type, event = {}) => { for (const handler of listeners[type] || []) handler({ type, ...event }); },
  };
  window.window = window;
  return vm.createContext(window);
}

// Runs one of the site's page scripts as it is in the repository, in that window. Its imports are handed to it
// (`imports`); its exports come back. Only the import and export words are changed, nothing else.
function runPage(path, window, imports = {}) {
  const names = [];
  const source = read(path)
    .replace(/^import\s*\{([^}]*)\}\s*from\s*'([^']+)';/gm, (_, list, from) => `const {${list.replace(/\s+as\s+/g, ': ')}} = __imports[${JSON.stringify(from)}];`)
    .replace(/^export\s+((?:async\s+)?function|const|let|class)\s+(\w+)/gm, (_, kind, name) => { names.push(name); return `${kind} ${name}`; })
    .replace(/\bimport\((\w+)\)/g, '__imports[$1]');
  assert.doesNotMatch(source, /^\s*(import|export)\s/m, `${path} has an import or export this test cannot hand over: read the test again`);
  for (const [name, module] of Object.entries(imports)) if (!module) delete imports[name];
  const missing = new Proxy(imports, { get: (all, name) => { if (!(name in all)) throw new Error(`no stand-in for ${String(name)}`); return all[name]; } });
  return vm.runInContext(`(async (__imports) => {\n${source}\n;return { ${names.join(', ')} };\n})`, window)(missing);
}

// The page's own markup: every element with an id, as the HTML writes it, hidden or not.
function markup(path) {
  const body = new Node('body');
  for (const [, tag, attrs] of read(path).matchAll(/<(\w+)((?:\s[^>]*)?\sid="[^"]+"[^>]*)>/g)) {
    const node = new Node(tag.toLowerCase());
    for (const [, name, , value = ''] of attrs.matchAll(/([\w-]+)(="([^"]*)")?/g)) node.setAttribute(name, value);
    const text = new RegExp(`id="${node.id}"[^>]*>([^<]*)<`).exec(read(path));
    if (text) node.own = text[1];
    body.append(node);
  }
  return body;
}

// A stubbed database and sign-in service, answering as `answers` says. Every request is written down.
function service(answers = {}) {
  const calls = [];
  const reply = (status, body) => ({ ok: status >= 200 && status < 300, status, text: async () => (body === undefined ? '' : typeof body === 'string' ? body : JSON.stringify(body)) });
  async function fetch(address, init = {}) {
    const url = new URL(address);
    const path = url.pathname + url.search;
    calls.push({ origin: url.origin, path, method: init.method || 'GET', headers: { ...init.headers }, body: init.body });
    const answer = answers[url.pathname] ?? answers[path];
    if (typeof answer === 'function') return answer(init);
    if (answer) return reply(...answer);
    if (url.pathname === '/auth/v1/settings') return reply(200, { external: { email: true, google: true } });
    if (url.pathname === '/rest/v1/rpc/ss_join') return reply(200, {});
    if (url.pathname === '/auth/v1/logout') return reply(204);
    return reply(404, { message: 'not stubbed' });
  }
  return { calls, fetch, reply };
}

// The site's own account code (signals/src/desk.js), pointed at the stub.
const deskModuleWith = (stub) => ({
  ...deskModule,
  createDesk: (settings) => deskModule.createDesk({ ...settings, fetch: stub.fetch }),
});
const DESK_CONFIG = { DESK: { url: DB, key: KEY, signIn: '/sign-in.html' } };
const savedSession = (person) => JSON.stringify({
  url: DB, access_token: person.token, refresh_token: 'invented-refresh-' + person.id,
  expires_at: Math.floor(Date.now() / 1000) + 3600, user: { id: person.id, email: person.email },
});

// ======================================================================================================
// 1. By role: the header and the Signal Lab page
// ======================================================================================================

// A desk that answers as the invented person would: who they are, and the role the database gives them.
function roleDesk(person, asked = []) {
  return {
    configured: true,
    who: async () => (person ? { id: person.id, email: person.email } : null),
    token: async () => person?.token || null,
    panelRole: async () => { asked.push('panelRole'); return null; },
    accessRole: async () => { asked.push('accessRole'); return person ? person.role : null; },
    signOut: async () => { asked.push('signOut'); },
  };
}

async function header(person, { privatePage = true } = {}) {
  const body = new Node('body');
  const head = new Node('header', { class: 'site-header', 'data-site-header': '', 'data-current': 'lab', 'data-slim': '' });
  if (privatePage) head.setAttribute('data-private', '');
  body.append(head);
  const window = browser({ href: SITE + '/quantitative-signals/lab.html', body });
  const asked = [];
  const desk = roleDesk(person, asked);
  const made = await runPage('assets/site-header.js', window, {
    '/signals/src/desk.js': { createDesk: () => desk },
    '/signals/src/desk-config.js': DESK_CONFIG,
  });
  await settle();
  const links = head.querySelector('.sh-links').querySelectorAll('a').map((a) => a.textContent);
  const hrefs = head.querySelectorAll('a').map((a) => a.href);
  return { head, links, hrefs, asked, window, made };
}

for (const [name, person] of Object.entries(PEOPLE)) {
  test(`header, ${name}: what it shows, and that it links to no other host`, async () => {
    const { head, links, hrefs, asked } = await header(person);
    const account = head.querySelector('.sh-account').textContent;
    // The Signal Lab link is for everybody, signed in or not.
    assert.ok(links.includes('Signal Lab'));
    // Admin is drawn for the owner alone. Team, guest and no role are told nothing about it.
    assert.equal(links.includes('Admin'), name === 'owner', `Admin link for ${name}`);
    if (!person) {
      assert.equal(links.includes('My Signals'), false);
      assert.match(account, /Sign in/);
      assert.match(account, /Start free trial/);
      assert.ok(!asked.includes('accessRole'), 'nobody signed in: the role is not asked');
    } else {
      assert.equal(links[0], 'My Signals');
      assert.match(account, new RegExp(`Signed in as${person.email.replace('.', '\\.')}`));
      assert.match(account, /Sign out/);
      assert.doesNotMatch(account, /Sign in|Start free trial/);
      assert.ok(asked.includes('accessRole'));
    }
    // No word of the private app, and no link off this site: every link is a path here or a place on this page.
    assert.doesNotMatch(head.textContent, /private app|Cloudflare|Access/i);
    for (const href of hrefs) assert.match(href, /^(\/|#)/, `${href} stays on this site`);
  });
}

test('header: an owner role that arrives after the person signed out draws no Admin link', async () => {
  const body = new Node('body');
  const head = new Node('header', { 'data-site-header': '', 'data-current': 'lab' });
  body.append(head);
  const window = browser({ href: SITE + '/quantitative-signals/lab.html', body });
  let person = PEOPLE.owner;
  let answer;
  const desk = { ...roleDesk(person), who: async () => (person ? { id: person.id, email: person.email } : null), accessRole: () => new Promise((done) => { answer = done; }) };
  await runPage('assets/site-header.js', window, { '/signals/src/desk.js': { createDesk: () => desk }, '/signals/src/desk-config.js': DESK_CONFIG });
  await settle();
  person = null; // signed out in another tab
  window.dispatch('storage', { key: 'signalshopper.desk', newValue: null });
  await settle();
  answer('owner');
  await settle();
  const links = head.querySelectorAll('a').map((a) => a.textContent);
  assert.ok(!links.includes('Admin'));
  assert.ok(links.includes('Sign in'));
});

// ---- What the header tells a page, and when. A page hears a "signalshopper:account" event and reads the header's
// `account`. The header asks the database once about each person it shows: whether the Engine is theirs. While that
// first question is open it does not know, and it said "not on the list" all the same whenever another look of its own
// ended first (the second read of site 153). Live Operations then told a person who IS on the list that Engine access
// is required. Here the site's real header is run, and every word it says to a page is written down as it is said.

// The header on a page, with a desk whose answers the test gives one at a time: `people` is who each reading of the
// session finds, and each question about the Engine stays open until the test answers it.
async function headerTelling(first) {
  const body = new Node('body');
  const head = new Node('header', { 'data-site-header': '', 'data-current': 'live' });
  body.append(head);
  const window = browser({ href: SITE + '/quantitative-signals/operations.html', body });
  const said = [];
  // The word is the made-up window's own object: it is written down as plain text and read back, so it can be compared here.
  window.document.dispatchEvent = (event) => { if (event.type === 'signalshopper:account') said.push(JSON.parse(JSON.stringify(event.detail))); return true; };
  const open = [], readings = [];
  const page = {
    head, window, said, person: first, holdReading: false,
    // Another window saved something, and this one hears of it.
    async saved() { window.dispatch('storage', { key: 'signalshopper.desk' }); await settle(); },
    // The oldest open question about the Engine is answered, or refused.
    async answer(role) { open.shift().done(role); await settle(); },
    async refuse(error) { open.shift().fail(error); await settle(); },
    // The oldest reading of the session that was held comes back.
    async read() { readings.shift()(); await settle(); },
    links: () => head.querySelector('.sh-links').querySelectorAll('a').map((a) => a.textContent),
    // The limits the header has set on its questions and not taken back, and one of them run out.
    limits: () => [...window.timers].filter(([, timer]) => timer.wait === 9000),
    async limit(which = 0) { const [id, timer] = page.limits()[which]; window.timers.delete(id); timer.run(); await settle(); },
  };
  const desk = {
    configured: true,
    who: async () => {
      const found = page.person;
      if (page.holdReading) await new Promise((done) => readings.push(done));
      return found ? { id: found.id, email: found.email } : null;
    },
    panelRole: () => new Promise((done, fail) => open.push({ done, fail })),
    accessRole: async () => null,
    signOut: async () => {},
  };
  page.made = await runPage('assets/site-header.js', window, { '/signals/src/desk.js': { createDesk: () => desk }, '/signals/src/desk-config.js': DESK_CONFIG });
  await settle();
  return page;
}
const word = (person, listed) => ({ email: person ? person.email : '', listed, known: true, unanswered: false });

test('header: while its first question about a person is open it says nothing of them, however often it looks; the answer brings its word', async () => {
  const page = await headerTelling(PEOPLE.team);
  assert.deepEqual(page.said, []);
  // Another window saves something, twice, and another part of this page says that the sign-in changed.
  await page.saved();
  await page.saved();
  page.window.dispatch('signalshopper:sign-in');
  page.window.dispatch('pageshow', { persisted: true });
  await settle();
  assert.deepEqual(page.said, [], 'not "not on the list": it does not know yet');
  assert.equal(page.made.account.known, false);
  assert.equal(page.made.account.email, PEOPLE.team.email, 'that somebody is signed in can be read, as before');
  await page.answer('reader');
  assert.deepEqual(page.said, [word(PEOPLE.team, true)], 'one word, and the right one');
  assert.ok(page.links().includes('Live Operations'));
});

test('header: a reading of the session that comes back late, after another look has asked the database, says nothing either', async () => {
  // At the page's load this window is still reading its own sign-in, which must be made new. Another window saves:
  // the header's second look finds the person and asks. Then the first reading comes back.
  const page = await headerTelling(PEOPLE.team);
  page.holdReading = true;
  await page.saved(); // a look whose reading is held
  page.holdReading = false;
  await page.read();
  assert.deepEqual(page.said, []);
  await page.answer('sender');
  assert.deepEqual(page.said, [word(PEOPLE.team, true)]);
});

test('header: an answer about a person who is no longer shown says nothing; their own answer speaks for whoever is shown now', async () => {
  const page = await headerTelling(PEOPLE.team);
  page.person = PEOPLE.guest; // somebody else signs in, in another window
  await page.saved();
  assert.deepEqual(page.said, []);
  await page.answer('reader'); // the first person's answer comes late
  assert.deepEqual(page.said, [], 'the second person is not called "not on the list" by the first one\'s answer');
  assert.equal(page.links().includes('Live Operations'), false, 'and is drawn no link by it');
  await page.answer(null); // the second person's own
  assert.deepEqual(page.said, [word(PEOPLE.guest, false)]);
});

test('header: a sign-out while the question is open is said at once, and once', async () => {
  const page = await headerTelling(PEOPLE.team);
  page.person = null;
  await page.saved();
  assert.deepEqual(page.said, [word(null, false)]);
  await page.answer('reader');
  assert.deepEqual(page.said, [word(null, false)], 'the late answer adds nothing');
  assert.ok(page.links().includes('Live Operations') === false);
});

test('header: a question that fails brings its word too, and a sign-in the service no longer takes is said as nobody', async () => {
  const failed = await headerTelling(PEOPLE.team);
  await failed.saved();
  assert.deepEqual(failed.said, []);
  await failed.refuse(new Error('no answer'));
  assert.deepEqual(failed.said, [word(PEOPLE.team, false)]);
  const ended = await headerTelling(PEOPLE.team);
  await ended.refuse(Object.assign(new Error('signed out'), { signedOut: true }));
  assert.deepEqual(ended.said, [word(null, false)]);
});

test('header: once the database has answered, each look says who is signed in again, as pages lean on', async () => {
  const page = await headerTelling(PEOPLE.team);
  await page.answer('reader');
  await page.saved();
  await page.saved();
  assert.deepEqual(page.said, [word(PEOPLE.team, true), word(PEOPLE.team, true), word(PEOPLE.team, true)]);
  // And a visitor is said at once: nothing is asked of the database about nobody.
  const visitor = await headerTelling(null);
  assert.deepEqual(visitor.said, [word(null, false)]);
});

// ---- The header's own record, read between two words (the Fable read of site 167, its first should-fix, and that
// draft's design pass, its third improvement). While the first question about a NEW person was open, the record went on
// holding what had been found out of the person shown before, under the new person's address. A page that reads it
// between two words, as Live Operations does at each half minute, then read of one person what was known of another.

// What a page reads when it reads the record itself, as plain text read back.
const record = (page) => JSON.parse(JSON.stringify(page.made.account));
const unknown = (person) => ({ email: person.email, listed: false, known: false, unanswered: false });

test('header: somebody else is shown after a person on the list: the record says their address and nothing known of them, until their own answer', async () => {
  const page = await headerTelling(PEOPLE.team);
  await page.answer('reader');
  assert.deepEqual(record(page), word(PEOPLE.team, true));
  page.person = PEOPLE.guest; // somebody else signs in, in another window
  await page.saved();
  assert.deepEqual(record(page), unknown(PEOPLE.guest), 'not "on the list": that was found out of the person before');
  // Another look while their question is open leaves the record so, and says nothing.
  await page.saved();
  page.window.dispatch('signalshopper:sign-in');
  await settle();
  assert.deepEqual(record(page), unknown(PEOPLE.guest));
  assert.deepEqual(page.said, [word(PEOPLE.team, true)], 'nothing is said of them before their answer');
  await page.answer(null);
  assert.deepEqual(record(page), word(PEOPLE.guest, false));
  assert.deepEqual(page.said, [word(PEOPLE.team, true), word(PEOPLE.guest, false)], 'and the word is the record');
});

test('header: somebody on the list is shown after a person who is not: the record does not say "known, and not on the list" of them', async () => {
  const page = await headerTelling(PEOPLE.guest);
  await page.answer(null);
  assert.deepEqual(record(page), word(PEOPLE.guest, false));
  page.person = PEOPLE.team;
  await page.saved();
  assert.deepEqual(record(page), unknown(PEOPLE.team), 'a page that reads it now waits, and does not say that Engine access is required');
  await page.answer('reader');
  assert.deepEqual(record(page), word(PEOPLE.team, true));
});

test('header: the record of a new person is not written by an answer about the person before, and a visitor is known at once', async () => {
  const page = await headerTelling(PEOPLE.team);
  assert.deepEqual(record(page), unknown(PEOPLE.team), 'at the page\'s load, as before');
  page.person = PEOPLE.guest;
  await page.saved();
  assert.deepEqual(record(page), unknown(PEOPLE.guest));
  await page.answer('reader'); // the first person's answer comes late
  assert.deepEqual(record(page), unknown(PEOPLE.guest), 'it says nothing of the second person');
  page.person = null; // and they sign out before their own answer
  await page.saved();
  assert.deepEqual(record(page), word(null, false));
  await page.answer(null);
  assert.deepEqual(record(page), word(null, false), 'the late answer changes nothing');
});

// ---- The header's question has a limit (the Fable read of site 167, its second should-fix; the design pass on site
// 168, its fifth point). A question that never answered left the header silent about that person until the page was
// loaded again. After nine seconds it now says, once, that it has not been answered: the record's `unanswered`.
// It does not say "not on the list", which nobody has found out. The question stays open, and its answer speaks.

const unanswered = (person) => ({ email: person.email, listed: false, known: false, unanswered: true });

test('header: a question not answered in nine seconds is said once as not answered, never as "not on the list", and nothing more is asked', async () => {
  const page = await headerTelling(PEOPLE.team);
  assert.equal(page.limits().length, 1, 'one limit, on the one question');
  assert.deepEqual(page.said, []);
  await page.limit();
  assert.deepEqual(page.said, [unanswered(PEOPLE.team)]);
  assert.deepEqual(record(page), unanswered(PEOPLE.team), 'and the word is the record');
  assert.equal(page.links().includes('Live Operations'), false, 'no link is drawn by it');
  assert.equal(page.limits().length, 0, 'it is said once: no second limit is set');
  // Later looks find the same person, whose question is still open: nothing is said, and the record stays.
  await page.saved();
  page.window.dispatch('signalshopper:sign-in');
  page.window.dispatch('pageshow', { persisted: true });
  await settle();
  assert.deepEqual(page.said, [unanswered(PEOPLE.team)]);
  assert.deepEqual(record(page), unanswered(PEOPLE.team));
  assert.equal(page.limits().length, 0);
});

test('header: an answer that comes after the limit still brings its word, and a refusal too', async () => {
  for (const [late, then, link] of [['reader', word(PEOPLE.team, true), true], [null, word(PEOPLE.team, false), false]]) {
    const page = await headerTelling(PEOPLE.team);
    await page.limit();
    await page.answer(late);
    assert.deepEqual(page.said, [unanswered(PEOPLE.team), then]);
    assert.deepEqual(record(page), then, 'known now, and no longer "not answered"');
    assert.equal(page.links().includes('Live Operations'), link);
  }
  const page = await headerTelling(PEOPLE.team);
  await page.limit();
  await page.refuse(Object.assign(new Error('gone'), { signedOut: true }));
  assert.deepEqual(page.said, [unanswered(PEOPLE.team), word(null, false)], 'a sign-in the service no longer takes is said as nobody, as before');
});

test('header: an answer in time takes its limit back, so nothing is said later', async () => {
  const page = await headerTelling(PEOPLE.team);
  await page.answer('reader');
  assert.equal(page.limits().length, 0);
  assert.deepEqual(page.said, [word(PEOPLE.team, true)]);
  // And a question that fails in time does the same.
  const other = await headerTelling(PEOPLE.guest);
  await other.refuse(new Error('no'));
  assert.equal(other.limits().length, 0);
  assert.deepEqual(other.said, [word(PEOPLE.guest, false)]);
});

test('header: the limit of a person who is no longer shown says nothing, and the next person has a limit of their own', async () => {
  const page = await headerTelling(PEOPLE.team);
  const first = page.limits()[0];
  page.person = PEOPLE.guest; // somebody else signs in, in another window
  await page.saved();
  assert.equal(page.limits().length, 1, 'the first person\'s limit is taken back, and the second person\'s is set');
  assert.notEqual(page.limits()[0][0], first[0]);
  // The first limit, were it to run all the same, says nothing of the second person.
  first[1].run();
  await settle();
  assert.deepEqual(page.said, []);
  assert.deepEqual(record(page), unknown(PEOPLE.guest));
  await page.limit();
  assert.deepEqual(page.said, [unanswered(PEOPLE.guest)]);
  // The first person's answer, very late, changes nothing; nor does the second person's own limit run twice.
  await page.answer('reader');
  assert.deepEqual(page.said, [unanswered(PEOPLE.guest)]);
  assert.deepEqual(record(page), unanswered(PEOPLE.guest));
  // A sign-out after the limit is said at once, and the record forgets "not answered".
  page.person = null;
  await page.saved();
  assert.deepEqual(record(page), word(null, false));
  assert.deepEqual(page.said, [unanswered(PEOPLE.guest), word(null, false)]);
});

test('header: "not answered" was said of one person; somebody else is shown: the record does not say it of them', async () => {
  const page = await headerTelling(PEOPLE.team);
  await page.limit();
  assert.deepEqual(record(page), unanswered(PEOPLE.team));
  page.person = PEOPLE.guest;
  await page.saved();
  assert.deepEqual(record(page), unknown(PEOPLE.guest), 'their own nine seconds have only begun');
  assert.deepEqual(page.said, [unanswered(PEOPLE.team)], 'and nothing is said of them yet');
  assert.equal(page.limits().length, 1);
});

test('header: a visitor is asked nothing, so no limit is set for them', async () => {
  const page = await headerTelling(null);
  assert.equal(page.limits().length, 0);
  assert.deepEqual(page.said, [word(null, false)]);
});

// The Lab page asks the Lab's Worker, with the person's token, and draws what the Worker answers.
// These are invented Worker outcomes. The page cannot tell why an account has no current team role.
const SCOPE = 'a'.repeat(64);
const LAB_PEOPLE = { ...PEOPLE };
for (const name of ['expired guest', 'blocked owner', 'blocked team', 'licence only', 'unconfirmed', 'expired session']) {
  const key = name.replaceAll(' ', '-');
  LAB_PEOPLE[name] = { id: 'u-' + key, email: at(key), token: 'invented-token-' + key, role: null };
}
const TEAM_ONLY = { status: 403, body: { only: 'team' } };
const WORKER = {
  owner: 200, team: 200, guest: TEAM_ONLY, 'no role': TEAM_ONLY,
  'expired guest': TEAM_ONLY, 'blocked owner': TEAM_ONLY, 'blocked team': TEAM_ONLY, 'licence only': TEAM_ONLY,
  unconfirmed: 403, 'expired session': 401,
};

async function labPage(person, answers = WORKER, desk = roleDesk(person)) {
  const body = markup('quantitative-signals/lab.html');
  const main = new Node('main');
  body.append(main);
  const window = browser({ href: SITE + '/quantitative-signals/lab.html?symbol=SPY', body });
  const calls = [];
  window.fetch = async (address, init) => {
    calls.push({ address: String(address), init });
    const token = init.headers.Authorization.replace('Bearer ', '');
    const who = Object.entries(LAB_PEOPLE).find(([, one]) => one?.token === token)?.[0];
    const answer = typeof answers === 'function' ? answers(address) : answers[who];
    const status = answer.status ?? answer;
    const html = '<!doctype html><title>invented</title>';
    return {
      ok: status === 200, status,
      json: async () => (status === 200 ? { scope: SCOPE, html } : answer.body ?? { error: 'refused ' + token }),
    };
  };
  await runPage('assets/lab-page.js', window, {
    './site-header.js': { theDesk: async () => desk },
    '/signals/src/desk-config.js': { DESK: { key: KEY } },
  });
  await settle();
  const text = (id) => body.querySelector('#' + id);
  return { body, main, window, calls, status: text('status').textContent, signin: text('signin'), retry: text('retry'), back: text('back'), desk };
}

function labActions(page, expected) {
  assert.equal(page.body.querySelector('#message').hidden, false);
  assert.equal(page.body.querySelector('iframe'), null);
  const visible = [page.signin, page.retry, page.back].filter(node => !node.hidden);
  assert.deepEqual(visible.map(node => node.textContent), expected);
  if (!page.back.hidden) assert.equal(page.back.getAttribute('href'), '/quantitative-signals/index.html');
  if (!page.signin.hidden) assert.equal(page.signin.href, '/sign-in.html?next=' + encodeURIComponent('/quantitative-signals/lab.html?symbol=SPY'));
}

for (const [name, person] of Object.entries(LAB_PEOPLE)) {
  test(`Signal Lab page, ${name}: asks only with the person's own token, and says what the Worker answered`, async () => {
    const page = await labPage(person);
    if (!person) {
      assert.equal(page.calls.length, 0, 'signed out: nothing is asked of the Worker');
      assert.equal(page.status, 'Signal Lab is for the SignalShopper team for now. Sign in with an account that is on the team.');
      labActions(page, ['Sign in to open Signal Lab']);
      return;
    }
    assert.equal(page.calls.length, 1);
    const { address, init } = page.calls[0];
    assert.match(address, /^https:\/\/[^/]+\/workspace$/);
    // The same request for every role: the page sends no role, only the person's own token and the public key.
    assert.deepEqual({ ...init.headers }, { Authorization: 'Bearer ' + person.token, apikey: KEY });
    assert.equal(init.credentials, 'omit');
    assert.equal(init.redirect, 'error');
    assert.equal(init.referrerPolicy, 'no-referrer');
    const frame = page.main.querySelector('iframe');
    if (WORKER[name] === 200) {
      assert.ok(frame, 'let in: the Lab is loaded');
      assert.equal(frame.hidden, true, 'and kept hidden until the Lab says it is mounted');
      assert.equal(new URL(frame.src).origin, new URL(address).origin, 'from the Worker that answered');
      assert.equal(page.status, 'Opening your simulated workspace…');
    } else {
      assert.equal(frame, null, 'refused: nothing is loaded');
      if (name === 'unconfirmed' || name === 'expired session') {
        assert.equal(page.status, 'Sign in with a verified SignalShopper account to use this simulated workspace.');
        labActions(page, ['Sign in to open Signal Lab']);
      } else {
        assert.equal(page.status, 'Signal Lab is for the SignalShopper team for now. You are signed in, but this account is not on the team.');
        labActions(page, ['Try again', 'Back to My Signals']);
      }
      // markup() stores each element separately, so inspect the status and controls directly.
      const shown = [page.status, page.signin.href, page.back.href, page.signin.textContent, page.retry.textContent, page.back.textContent].join(' ');
      for (const value of [person.id, person.email, person.token]) {
        assert.ok(!shown.includes(value), 'no account identifiers in the refusal');
      }
      assert.doesNotMatch(page.status, /refused|invented-token/, 'the Worker\'s own words are not shown');
    }
  });
}

test('Signal Lab page: a failing Worker shows fixed words, never its own error or the token', async () => {
  const page = await labPage(PEOPLE.team, () => 500);
  assert.equal(page.status, 'Signal Lab is down right now. That is on our side, not your connection or your account. Try again in a few minutes.');
  assert.equal(page.retry.hidden, false);
  assert.equal(page.signin.hidden, true);
});

// ======================================================================================================
// 2. Signing out
// ======================================================================================================

test('sign-out ends this browser\'s session only: one local logout, nothing else forgotten, no Access logout', async () => {
  const stub = service();
  const person = PEOPLE.team;
  const storage = keeper({ 'signalshopper.desk': savedSession(person), 'another.page.key': 'kept' });
  const desk = deskModule.createDesk({ url: DB, key: KEY, fetch: stub.fetch, storage });
  await desk.signOut();
  assert.equal(storage.getItem('signalshopper.desk'), null, 'the session is forgotten here');
  assert.equal(storage.getItem('another.page.key'), 'kept', 'nothing else this browser keeps is touched');
  assert.deepEqual(stub.calls.map((c) => `${c.method} ${c.origin}${c.path}`), [`POST ${DB}/auth/v1/logout?scope=local`],
    'one request: the sign-in service is told to end this session only (scope=local), not every session the person has');
  assert.equal(stub.calls[0].headers.Authorization, 'Bearer ' + person.token);
  // Nothing here signs anyone out of Cloudflare Access: that session is the app's and Access's, not this code's.
  for (const call of stub.calls) assert.doesNotMatch(call.path, /cdn-cgi|access/i);
});

test('sign-out with the service unreachable still forgets the session in this browser', async () => {
  const storage = keeper({ 'signalshopper.desk': savedSession(PEOPLE.owner) });
  const desk = deskModule.createDesk({ url: DB, key: KEY, fetch: async () => { throw new TypeError('fetch failed'); }, storage });
  await desk.signOut();
  assert.equal(storage.getItem('signalshopper.desk'), null);
});

for (const privatePage of [true, false]) {
  test(`header Sign out on a ${privatePage ? 'page for signed-in people' : 'page anyone may read'}: ${privatePage ? 'goes to the front page' : 'reloads the page'}`, async () => {
    const { head, asked, window } = await header(PEOPLE.owner, { privatePage });
    const out = head.querySelectorAll('button').find((b) => b.textContent === 'Sign out');
    out.fire('click');
    await settle();
    assert.equal(asked.filter((a) => a === 'signOut').length, 1);
    assert.deepEqual(window.went, privatePage ? [['assign', '/']] : [['reload']]);
  });
}

test('Signal Lab page: signing out in another tab takes the Lab down and asks the person to sign in', async () => {
  let person = PEOPLE.owner;
  const desk = { ...roleDesk(person), who: async () => (person ? { id: person.id, email: person.email } : null), token: async () => person?.token || null };
  const page = await labPage(PEOPLE.owner, WORKER, desk);
  assert.ok(page.main.querySelector('iframe'));
  person = null;
  page.window.dispatch('storage', { key: 'signalshopper.desk', newValue: null });
  await settle();
  assert.equal(page.main.querySelector('iframe'), null, 'the Lab is gone from the page');
  assert.equal(page.body.querySelector('#status').textContent, 'Signal Lab is for the SignalShopper team for now. Sign in with an account that is on the team.');
  assert.equal(page.calls.length, 1, 'and nothing more is asked of the Worker');
});

// ======================================================================================================
// 3. The sign-in page's "Cloudflare Access" pass-through
// ======================================================================================================

async function signInPage({ href = SITE + '/sign-in.html', answers = {}, local = {} } = {}) {
  const body = markup('sign-in.html');
  const stub = service(answers);
  const window = browser({ href, body, local });
  await runPage('assets/sign-in.js', window, {
    '/signals/src/desk.js': deskModuleWith(stub),
    '/signals/src/desk-config.js': DESK_CONFIG,
    '/assets/sign-in-way-back.js': await import(`data:text/javascript;base64,${Buffer.from(read('assets/sign-in-way-back.js').replace(/here = location/g, 'here = globalThis.__here')).toString('base64')}`)
      .then((way) => ({ sitePath: (v) => way.sitePath(v, new URL(href)), wayBack: (o) => way.wayBack(o, new URL(href)) })),
  });
  await settle();
  const said = () => body.querySelector('#said');
  async function signIn(email = at('reader'), password = 'invented-password') {
    body.querySelector('#email').value = email;
    body.querySelector('#password').value = password;
    body.querySelector('#enter').fire('submit');
    await settle();
    return said().textContent;
  }
  return { body, window, stub, said, signIn };
}

const token = ['eyJhbGciOiJIUzI1NiJ9', 'eyJzdWIiOiJpbnZlbnRlZCJ9', 'aW52ZW50ZWQtc2lnbmF0dXJl'].join('.'); // an invented token
const address = [203, 0, 113, 7].join('.'); // invented, in the range kept for documentation
const login = ['https:', '', 'team.invalid', 'cdn-cgi', 'access', 'login'].join('/'); // invented

// What a refusal says, and what the reader must be shown: [what the service answered, what the reader sees].
const SHOWN = [
  ['Access words, plain', [403, { message: 'Cloudflare Access did not let this sign-in through.' }], 'Cloudflare Access did not let this sign-in through.'],
  ['wrong password', [400, { error_code: 'invalid_credentials', msg: 'Invalid login credentials' }], 'Sign-in failed. Check your email and password.'],
  ['too many tries', [429, { msg: 'rate limit' }], 'Too many tries. Wait a minute and try again.'],
  ['a raw server error', [500, { message: 'relation "auth.users" does not exist at line 1' }], 'Sign-in not confirmed. Check your connection and try again.'],
  ['a refusal naming a token', [401, { msg: 'invalid JWT ' + token }], 'Sign-in not confirmed. Check your connection and try again.'],
  ['no connection', () => { throw new TypeError('fetch failed'); }, 'Sign-in not confirmed. Check your connection and try again.'],
];
for (const [name, answer, words] of SHOWN) {
  test(`sign-in page, ${name}: the reader is shown "${words}"`, async () => {
    const page = await signInPage({ answers: { '/auth/v1/token': answer } });
    assert.equal(await page.signIn(), words);
    assert.equal(page.said().getAttribute('role'), 'alert');
    assert.deepEqual(page.window.went, [], 'the person stays on the page');
  });
}

// Words that carry "Cloudflare Access", or "Too many tries", and something no reader should be shown with them.
const NEVER = [
  ['an email address', 'Cloudflare Access denied ' + at('someone-else'), at('someone-else')],
  ['a token', 'Cloudflare Access session ' + token + ' has expired', 'eyJ'],
  ['an address to go to', 'Cloudflare Access: sign in again at ' + login, '://'],
  ['a machine address', 'Cloudflare Access refused ' + address, address],
  ['markup', 'Cloudflare Access <img src=x onerror=alert(1)>', '<img'],
  ['a raw error, several lines long', 'Cloudflare Access\nTypeError: x is undefined\n    at worker.js:1:1', 'TypeError'],
  ['an address beside "Too many tries"', 'Too many tries from ' + address, address],
];
for (const [name, words, secret] of NEVER) {
  test(`sign-in page, Access pass-through with ${name}: the reader is not shown it`, async () => {
    const page = await signInPage({ answers: { '/auth/v1/token': [403, { message: words }] } });
    const shown = await page.signIn();
    assert.ok(!shown.includes(secret), `shown: ${JSON.stringify(shown)}`);
    assert.match(shown, /Cloudflare Access|Too many tries/, 'it still says what stopped the sign-in, in plain words');
  });
}

test('sign-in page, back from Google: Access words pass, anything else is put in the page\'s own words', async () => {
  const cases = [
    ['Cloudflare Access did not let this sign-in through.', 'Google sign-in did not finish: Cloudflare Access did not let this sign-in through.'],
    ['access_denied', 'Google sign-in cancelled. You can try again.'],
    ['Server error: ' + token, 'Google sign-in not confirmed. Check your connection and try again.'],
  ];
  for (const [error, words] of cases) {
    const href = SITE + '/sign-in.html?' + new URLSearchParams({ error: 'server_error', error_description: error });
    const page = await signInPage({ href, local: { 'signalshopper.desk.google': 'invented-verifier' } });
    assert.equal(page.said().textContent, words);
    assert.doesNotMatch(page.window.location.href, /error/, 'the address is cleaned');
  }
});

test('sign-in page, back from Google with Access words that carry an address: the address is not shown', async () => {
  const href = SITE + '/sign-in.html?' + new URLSearchParams({ error: 'server_error', error_description: 'Cloudflare Access: go to ' + login });
  const page = await signInPage({ href, local: { 'signalshopper.desk.google': 'invented-verifier' } });
  assert.ok(!page.said().textContent.includes('://'), page.said().textContent);
});

test('sign-in page, Sign out: forgets the session, says so, and stays on the page', async () => {
  const page = await signInPage({ local: { 'signalshopper.desk': savedSession(PEOPLE.guest) } });
  assert.equal(page.body.querySelector('#in').hidden, false, 'signed in, the page shows it');
  page.body.querySelector('#leave').fire('click');
  await settle();
  assert.equal(page.window.localStorage.getItem('signalshopper.desk'), null);
  assert.equal(page.said().textContent, 'You are signed out.');
  assert.equal(page.said().getAttribute('role'), 'status');
  assert.deepEqual(page.window.went, []);
  assert.deepEqual(page.stub.calls.filter((c) => c.path.startsWith('/auth/v1/logout')).map((c) => c.path), ['/auth/v1/logout?scope=local']);
});

// ======================================================================================================
// 4. Two updates in a row
// ======================================================================================================

// The page's one listener for new runs (signals/src/runs.js), with an invented socket and held timers.
function listener(row) {
  const sockets = [];
  class Socket { constructor(address) { this.address = address; this.sent = []; sockets.push(this); } send(text) { this.sent.push(JSON.parse(text)); } close() {} }
  let tellPage = () => {};
  const runs = createRuns({
    url: DB, key: KEY, token: async () => PEOPLE.team.token, row, WebSocket: Socket,
    page: { hidden: () => false, listen: (tell) => { tellPage = tell; } },
    timers: { set: () => 1, clear() {} },
  });
  const hear = (frame) => sockets[0].onmessage({ data: JSON.stringify(frame) });
  return { runs, sockets, hear, seen: () => tellPage('seen') };
}

test('runs: two new runs in a row tell the page twice, once each, and a stale read cannot bring the older back', async () => {
  let reading = { run: 'run-1' };
  let held = null;
  const row = async () => (held ? held.promise : reading);
  const { runs, sockets, hear, seen } = listener(row);
  const told = [];
  runs.follow('house', () => told.push('told'));
  await settle();
  sockets[0].onopen();
  await settle();
  const topic = 'realtime:ss-feed-house';
  const join = sockets[0].sent.find((frame) => frame[3] === 'phx_join');
  hear([join[0], join[1], topic, 'phx_reply', { status: 'ok' }]);
  hear([null, null, topic, 'system', { status: 'ok', extension: 'postgres_changes' }]);
  await settle();
  assert.equal(told.length, 0, 'the run the page opened with is not news');
  const push = (run) => hear([null, null, topic, 'postgres_changes', { data: { type: 'UPDATE', record: { run } } }]);

  push('run-2');
  assert.equal(told.length, 1, 'the first update is told once');
  // A read of the row begins, and is slow. Meanwhile the second update is pushed.
  let answer;
  held = { promise: new Promise((done) => { answer = done; }) };
  seen();
  await settle();
  push('run-3');
  assert.equal(told.length, 2, 'the second update is told once');
  push('run-3');
  assert.equal(told.length, 2, 'the same run pushed again is not told again');
  // The slow read answers with the run before. It is dropped: the page is not told of an older run as news.
  answer({ run: 'run-2' });
  held = null;
  await settle();
  assert.equal(told.length, 2, 'a stale read is not a third update');
});

// The run line (signals/src/signal-run-line.js): "New run" for each update, with the newest run's time.
test('run line: two new runs in a row show "New run" for each, once, and the newest is the one on show', async () => {
  const base = Date.parse('2026-12-15T16:00:00Z'); // an invented Tuesday, mid-morning on the Central clock
  let clock = base;
  const timers = new Map();
  let id = 0;
  const shown = [{ run: 'run-1', shown_at: new Date(base - 60000).toISOString() }];
  const states = [];
  const line = createRunLine({
    provider: { id: 'house', name: 'Invented house', symbols: ['AAA', 'BBB'] },
    live: { only: true, signedIn: () => true, shown: async () => shown.at(-1) },
    symbols: async () => ['AAA', 'BBB'],
    draw: (state) => states.push(state),
    now: () => clock,
    timers: { set: (run, wait) => { timers.set(++id, { run, wait }); return id; }, clear: (one) => timers.delete(one) },
  });
  await settle();
  assert.equal(states.at(-1).run, 'run-1');
  assert.equal(states.at(-1).fresh, false, 'the run the page opened with is not called new');

  for (const [run, minutes] of [['run-2', 2], ['run-3', 3]]) {
    clock = base + minutes * 60000;
    shown.push({ run, shown_at: new Date(clock - 5000).toISOString() });
    line.renew();
    await settle();
  }
  const last = states.at(-1);
  assert.equal(last.run, 'run-3', 'the newest run is on show');
  assert.equal(last.fresh, true, 'and called new');
  assert.equal(last.said.run, 'run-3', 'a screen reader is told of the newest');
  // Each run is said once: the line hands on one "said" per run, in order, and never an older one again.
  const said = states.filter(Boolean).map((s) => s.said?.run).filter(Boolean).filter((run, i, all) => run !== all[i - 1]);
  assert.deepEqual(said, ['run-2', 'run-3']);
  assert.match(last.said.words, /^New run, put up at /);
  // "New run" comes down a minute after the newest arrived, and only one clock is set to take it down.
  const fades = [...timers.values()].filter((t) => t.wait === NEW_MS);
  assert.equal(fades.length, 1);
  clock += NEW_MS;
  fades[0].run();
  assert.equal(states.at(-1).fresh, false);
  line.stop();
});
