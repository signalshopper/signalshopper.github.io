// The Lab's "Copy link" gives an address of this site, with the view after the #. The Signal Lab page hands that view on to the Lab.
//   node --test tests/*.test.mjs
//
// A view is a symbol, a step, a kind of candle and the open panes, each from the Lab's own list. Only a text that the Lab
// itself writes for a view is handed on, letter for letter. Everything else after the # stays here, as before.
//
// The page's script (assets/lab-page.js) runs here as it is in the repository, in a small stand-in for a window. The Lab is
// not in this repository and nothing here reaches a network. Every person, token, key and answer is invented.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const SCRIPT = read('assets/lab-page.js'), PAGE = read('quantitative-signals/lab.html');
const { sitePath } = await import(`data:text/javascript;base64,${Buffer.from(read('assets/sign-in-way-back.js')).toString('base64')}`);

const SITE = 'https://signalshopper.com', LAB = 'https://lab.signalshopper.com/', PATH = '/quantitative-signals/lab.html';
const MEMBER = { id: 'u-invented-member', email: ['member', 'example.invalid'].join('@'), token: 'invented-token-member' };
const KEY = 'invented-publishable-key';
const settle = async () => { for (let i = 0; i < 30; i += 1) await new Promise((done) => setImmediate(done)); };

// The lists of the Lab's link to a view, version 1, as the Lab's own page on it gives them. Its studies are written small, with hyphens.
const SYMBOLS = ['SPY', 'QQQ'], STEPS = ['1m', '5m', '15m', '30m'], CANDLES = ['candles', 'heikin-ashi'];
const STUDIES = ['model-edge', 'rsi-14', 'macd', 'atr-14', 'option-premium', 'spread-cost', 'persistence', 'model-agreement'];
const each = (...lists) => lists.reduce((rows, list) => rows.flatMap((row) => list.map((one) => [...row, one])), [[]]);
/** Every link the Lab writes: volume, one study, option, and book or quote, joined by "+" in that order, or none. */
const LINKS = each(SYMBOLS, STEPS, CANDLES, ['volume', ''], [...STUDIES.map((study) => 'study.' + study), ''], ['option', ''], ['book', 'quote', ''])
  .map(([symbol, step, candles, ...panes]) => ['v1', symbol, step, candles, panes.filter(Boolean).join('+') || 'none'].join('/'));
const ONE = 'v1/QQQ/15m/heikin-ashi/volume+study.model-edge+book';

// A window with the page's own elements, an address, and a person or nobody. Timers are held and never run.
function open(address, { person = MEMBER, answer = 200, said, page = PAGE } = {}) {
  const element = (tag) => {
    const node = { localName: tag, hidden: false, textContent: '', attrs: {}, children: [], gone: false,
      setAttribute(name, value) { node.attrs[name] = String(value); }, append(child) { node.children.push(child); child.parent = node; },
      remove() { node.gone = true; node.parent.children = node.parent.children.filter((child) => child !== node); } };
    if (tag === 'iframe') node.contentWindow = { location: { replace: (to) => handed.push(String(to)) }, postMessage: (data, to) => posted.push([data, to]) };
    return node;
  };
  const handed = [], posted = [], asked = [], replaced = [], listeners = {};
  const ids = Object.fromEntries([...page.matchAll(/<(\w+) id="(\w+)"( hidden)?/g)].map(([, tag, id, hidden]) => [id, Object.assign(element(tag), { hidden: !!hidden })]));
  ids.signin.href = /id="signin" hidden href="([^"]+)"/.exec(PAGE)[1];
  const main = element('main');
  const window = {
    location: new URL(address), history: { state: { invented: 1 }, replaceState(state, title, to) { const next = new URL(to, window.location); if (next.origin !== window.location.origin) throw Error('SecurityError: another origin'); replaced.push([state, to]); window.location = next; } }, URL, URLSearchParams, AbortController, Error, encodeURIComponent,
    document: { querySelector: (selector) => (selector === 'main' ? main : ids[selector.slice(1)] ?? (page === PAGE ? assert.fail('the page has no ' + selector) : null)), createElement: element },
    fetch: async (to, init) => { asked.push({ to: String(to), init }); return { ok: answer === 200, status: answer, json: async () => said ?? ({ scope: 'a'.repeat(64), html: '<!doctype html><title>invented</title>' }) }; },
    setTimeout: () => 1, clearTimeout() {}, setInterval: () => 1,
    addEventListener: (type, handler) => { (listeners[type] ||= []).push(handler); },
  };
  window.window = window;
  const desk = { configured: true, who: async () => (person ? { id: person.id, email: person.email } : null), token: async () => person?.token ?? null };
  const source = SCRIPT.replace(/^import \{[^}]*\} from '[^']+';$/gm, '');
  assert.doesNotMatch(source, /^\s*(import|export)\s/m, 'the script has an import or an export that this test does not hand over');
  const ran = vm.runInContext(`(async (theDesk, DESK) => {\n${source}\n})`, vm.createContext(window))(async () => desk, { key: KEY });
  /** The address in the bar changes after its # alone, as when a link is pasted there or the back button is pressed. */
  const goes = async (hash) => { window.location.hash = hash; for (const handler of listeners.hashchange || []) handler({ type: 'hashchange' }); await settle(); };
  /** The Lab's frame says that the Lab stands open, as frame.html does once it has written the page. */
  const mounts = (other) => { const [frame] = main.children.filter((child) => child.localName === 'iframe'); for (const handler of listeners.message) handler({ origin: LAB.slice(0, -1), source: frame.contentWindow, data: 'signal-lab-mounted', ...other }); };
  const says = async (type, event = { type }) => { for (const handler of listeners[type] || []) handler(event); await settle(); };
  return { ran, window, main, ids, handed, posted, asked, replaced, goes, mounts, says, frames: () => main.children.filter((child) => child.localName === 'iframe') };
}
async function opened(address, how) { const page = open(address, how); await page.ran; await settle(); return page; }
/** The address the Lab is opened at, for a member who is let in. */
async function frameAt(address) { const page = await opened(address); assert.equal(page.frames().length, 1, address); return page.frames()[0].src; }
/** Where the sign-in link leads back to, for a visitor who is not signed in. */
async function wayBackAt(address) { const page = await opened(address, { person: null }); return new URL(page.ids.signin.href, SITE).searchParams.get('next'); }

// What somebody might put after the # to carry another address, a script or a word of their own through to the Lab.
const LONG = '#view=v1/SPY/5m/candles/' + 'volume+'.repeat(200000);
const NOT_VIEWS = [
  '#javascript:alert(1)', '#view=javascript:alert(1)', '#view=//other.invalid/x', '#//other.invalid', '#view=https://other.invalid/v1/SPY/5m/candles/none',
  '#view=v1/SPY/5m/candles/none#view=v1/QQQ/15m/candles/none', '#view=v1/QQQ/15m/candles/none#lab-08', '#lab-08#view=v1/QQQ/15m/candles/none',
  '#view=v1%2FQQQ%2F15m%2Fcandles%2Fnone', '#view%3Dv1/QQQ/15m/candles/none', '#%23view=v1/QQQ/15m/candles/none', '#view=v1/QQQ/15m/candles/volume%2Bbook',
  '#view=v1/QQQ/15m/candles/none%00', '#view=v1/QQQ/15m/candles/none%0A', '#view=v1/QQQ/15m/candles/none?site=app', '#view=v1/QQQ/15m/candles/none&site=app',
  '#view=v1/QQQ/15m/candles/none/../../workspace', '#view=v1/QQQ/15m/candles/%3Cimg%20src=x%20onerror=alert(1)%3E', '#view=v1/QQQ/15m/candles/no%20ne',
  '#view=v1/qqq/15m/candles/none', '#view=v1/QQQ/15m/candles/book+volume', '#view=v1/QQQ/15m/candles/volume+', '#view=v1/QQQ/15m/candles/+volume',
  '#view=v1/QQQ/15m/candles/volume+volume', '#view=v1/QQQ/15m/candles/book+quote', '#view=v1/QQQ/15m/candles/study.my-own', '#view=v1/QQQ/15m/candles/study.macd+study.rsi-14',
  '#view=v1/QQQ/15m/candles/', '#view=v1/QQQ/15m/candles', '#view=v1/QQQ/15m/candles/none/', '#view=/v1/QQQ/15m/candles/none', '#view=v1/QQQ/2m/candles/none',
  '#view=v1/QQQ/15/candles/none', '#view=v1/IWM/15m/candles/none', '#view=v1/QQQ/15m/renko/none', '#view=v2/QQQ/15m/candles/none', '#VIEW=v1/QQQ/15m/candles/none',
  '#view=v1/__proto__/5m/candles/none', '#view=', '#view', '#signal=v1/SPY/5m/x', '#' + MEMBER.token, '#lab-10', '#lab-00', '#lab-08x', LONG,
];

test('every link the Lab writes for a view is handed to the Lab, letter for letter: all 1,728', async () => {
  assert.equal(LINKS.length, 1728);
  assert.equal(new Set(LINKS).size, 1728);
  assert.ok(LINKS.includes(ONE));
  for (const link of LINKS) assert.equal(await frameAt(SITE + PATH + '#view=' + link), LAB + '#view=' + link);
});

test('a view goes beside what the address names before its #, and from the www site too', async () => {
  assert.equal(await frameAt(SITE + PATH + '?symbol=QQQ#view=' + ONE), LAB + '?symbol=QQQ#view=' + ONE);
  assert.equal(await frameAt('https://www.signalshopper.com' + PATH + '#view=' + ONE), LAB + '?site=www#view=' + ONE);
});

test('nothing else after the # is handed on: no address, no script, no other host, no encoded form, no long text', async () => {
  for (const hash of NOT_VIEWS) {
    const name = hash.length > 90 ? hash.length + ' letters' : hash;
    assert.equal(await frameAt(SITE + PATH + hash), LAB, name);
    assert.equal(await wayBackAt(SITE + PATH + hash), PATH, name);
  }
});

test('a text of 1,400,000 letters is judged at once', async () => {
  const start = Date.now();
  assert.equal(await frameAt(SITE + PATH + LONG), LAB);
  assert.ok(Date.now() - start < 2000);
});

test('what the page handed on before, it hands on as before', async () => {
  assert.equal(await frameAt(SITE + PATH), LAB);
  assert.equal(await frameAt(SITE + PATH + '?symbol=SPY'), LAB + '?symbol=SPY');
  assert.equal(await frameAt(SITE + PATH + '?symbol=IWM'), LAB);
  for (let tool = 1; tool <= 9; tool += 1) assert.equal(await frameAt(SITE + PATH + '#lab-0' + tool), LAB + '#lab-0' + tool);
  assert.equal(await frameAt(SITE + PATH + '?sl-example=a1.SPY.0.12.mine.c3&symbol=QQQ#lab-08'), LAB + '?symbol=QQQ&sl-example=a1.SPY.0.12.mine.c3#lab-08');
  assert.equal(await frameAt('https://www.signalshopper.com' + PATH + '?symbol=SPY#lab-03'), LAB + '?symbol=SPY&site=www#lab-03');
  assert.equal(await wayBackAt(SITE + PATH + '?symbol=SPY#lab-03'), PATH + '?symbol=SPY#lab-03');
  assert.equal(await wayBackAt('https://www.signalshopper.com' + PATH + '?symbol=SPY'), PATH + '?symbol=SPY');
});

test('a visitor who is not signed in meets the same words and nothing is asked, and the way back from signing in keeps the view', async () => {
  const [plain, linked] = [await opened(SITE + PATH, { person: null }), await opened(SITE + PATH + '#view=' + ONE, { person: null })];
  for (const page of [plain, linked]) {
    assert.equal(page.ids.status.textContent, 'Signal Lab is for the SignalShopper team for now. Sign in with an account that is on the team.');
    assert.deepEqual([page.ids.signin.hidden, page.ids.retry.hidden, page.ids.back.hidden, page.ids.message.hidden], [false, true, true, false]);
    assert.deepEqual([page.asked.length, page.frames().length], [0, 0]);
  }
  assert.equal(plain.ids.signin.href, '/sign-in.html?next=' + encodeURIComponent(PATH));
  assert.equal(linked.ids.signin.href, '/sign-in.html?next=' + encodeURIComponent(PATH + '#view=' + ONE));
  // The sign-in page reads the path so, and goes there.
  const next = new URL(linked.ids.signin.href, SITE).searchParams.get('next');
  assert.equal(sitePath(next, { origin: SITE, pathname: '/sign-in.html' }), PATH + '#view=' + ONE);
  assert.equal(await frameAt(SITE + next), LAB + '#view=' + ONE);
});

const DOWN = 'Signal Lab is down right now. That is on our side, not your connection or your account. Try again in a few minutes.';
test('a refusal says what it said, and an answer that is not the Lab says that the Lab is down, with a view in the address or without', async () => {
  for (const [answer, words, signIn] of [
    [403, 'Sign in with a verified SignalShopper account to use this simulated workspace.', true],
    [500, DOWN, false], [503, DOWN, false], [404, DOWN, false],
  ]) for (const hash of ['', '#view=' + ONE]) {
    const page = await opened(SITE + PATH + hash, { answer });
    assert.equal(page.ids.status.textContent, words);
    assert.deepEqual([page.ids.signin.hidden, page.ids.retry.hidden, page.ids.back.hidden, page.frames().length], [!signIn, signIn, signIn, 0]);
  }
});

test('only when no answer comes does the page speak of the connection, and an outage is told as one while the Lab stands open too', async () => {
  const page = await opened(SITE + PATH, { answer: 503 });
  assert.equal(page.ids.status.textContent, DOWN);
  page.window.fetch = async () => { throw new TypeError('Failed to fetch'); };
  page.ids.retry.onclick();
  // While it asks again, neither button nor the way back is there.
  assert.deepEqual([page.ids.signin.hidden, page.ids.retry.hidden, page.ids.back.hidden], [true, true, true]);
  await settle();
  assert.equal(page.ids.status.textContent, 'Signal Lab unavailable. Check your connection and try again in this browser.');
  assert.deepEqual([page.ids.retry.hidden, page.ids.back.hidden], [false, true]);
  const open = await opened(SITE + PATH);
  open.mounts();
  open.window.fetch = async () => ({ ok: false, status: 503, json: async () => { throw new SyntaxError('empty'); } });
  await open.says('pageshow', { type: 'pageshow', persisted: true });
  assert.deepEqual([open.ids.status.textContent, open.ids.message.hidden, open.frames().length], [DOWN, false, 0]);
});

test('the way back goes to My Signals, by the name and the address the site\u2019s own menu gives it', () => {
  const [, href, words] = /<a id="back" hidden class="quiet" href="([^"]+)">([^<]+)<\/a>/.exec(PAGE);
  assert.deepEqual([words, read('assets/site-header.js').includes(`text: 'My Signals', href: '${href}'`)], ['Back to My Signals', true]);
});

test('the page as it was before the way back, still held by a browser, works with this script', async () => {
  const before = PAGE.replace(/^.*id="back".*\n/m, '');
  assert.notEqual(before, PAGE);
  const away = await opened(SITE + PATH, { page: before, answer: 403, said: { only: 'team' } });
  assert.match(away.ids.status.textContent, /this account is not on the team\.$/);
  assert.equal((await opened(SITE + PATH, { page: before })).frames().length, 1);
});

test('a person who is signed in and is not on the team is told so, and is not asked to sign in once more', async () => {
  const words = 'Signal Lab is for the SignalShopper team for now. You are signed in, but this account is not on the team.';
  const refuse = (body) => async () => ({ ok: false, status: 403, json: body });
  const told = (page) => assert.deepEqual([page.ids.status.textContent, page.ids.signin.hidden, page.ids.retry.hidden, page.ids.back.hidden, page.ids.message.hidden, page.frames().length], [words, true, false, false, false, 0]);
  // The Worker's answer to an account without the role. Then the role is given, and "Try again" opens the Lab.
  const page = await opened(SITE + PATH + '#view=' + ONE, { answer: 403, said: { only: 'team' } });
  told(page);
  page.window.fetch = async () => ({ ok: true, status: 200, json: async () => ({ scope: 'a'.repeat(64), html: '<!doctype html><title>invented</title>' }) });
  page.ids.retry.onclick();
  await settle();
  assert.deepEqual([page.frames().length, page.frames()[0].src], [1, LAB + '#view=' + ONE]);
  // The role is taken away while the Lab stands open: the next time the page asks, the Lab is gone and the words are there.
  page.mounts();
  await settle();
  assert.deepEqual([page.ids.message.hidden, page.frames().length], [true, 1]);
  page.window.fetch = refuse(async () => ({ only: 'team' }));
  await page.says('pageshow', { type: 'pageshow', persisted: true });
  told(page);
  // A refusal that says nothing, or something else, keeps the words it had.
  for (const body of [async () => { throw new SyntaxError('empty'); }, async () => null, async () => ({}), async () => ({ only: 'owner' }), async () => 'team']) {
    page.window.fetch = refuse(body);
    page.ids.retry.onclick();
    await settle();
    assert.equal(page.ids.status.textContent, 'Sign in with a verified SignalShopper account to use this simulated workspace.');
  }
});

test('a link put into the address of the open page goes to the open Lab in place: no second frame, nothing asked again', async () => {
  const page = await opened(SITE + PATH + '?symbol=SPY');
  const [frame] = page.frames();
  assert.equal(frame.src, LAB + '?symbol=SPY');
  await page.goes('#view=' + ONE);
  assert.deepEqual(page.handed, [LAB + '?symbol=SPY#view=' + ONE]);
  // Another link, and then the first again: each is handed on as the address names it.
  await page.goes('#view=v1/SPY/30m/candles/none');
  await page.goes('#view=' + ONE);
  assert.deepEqual(page.handed.slice(1), [LAB + '?symbol=SPY#view=v1/SPY/30m/candles/none', LAB + '?symbol=SPY#view=' + ONE]);
  assert.deepEqual(page.frames(), [frame]);
  assert.equal(frame.src, LAB + '?symbol=SPY', 'the frame is not loaded again');
  assert.equal(page.asked.length, 1);
});

test('anything else put into the address of the open page changes nothing', async () => {
  const page = await opened(SITE + PATH + '#view=' + ONE);
  for (const hash of [...NOT_VIEWS, '']) await page.goes(hash);
  assert.deepEqual(page.handed, []);
  assert.equal(page.frames().length, 1);
  assert.equal(page.asked.length, 1);
  const visitor = await opened(SITE + PATH, { person: null });
  for (const hash of NOT_VIEWS) await visitor.goes(hash);
  assert.equal(visitor.ids.signin.href, '/sign-in.html?next=' + encodeURIComponent(PATH));
});

test('a view is read once: when the Lab stands open with it, it leaves the address and the way back, and a reload does not open it again', async () => {
  const page = await opened(SITE + PATH + '?symbol=SPY#view=' + ONE);
  assert.equal(page.frames()[0].src, LAB + '?symbol=SPY#view=' + ONE);
  assert.deepEqual([page.window.location.hash, page.replaced.length], ['#view=' + ONE, 0], 'it stays until the Lab stands open');
  page.mounts();
  assert.deepEqual(page.replaced, [[{ invented: 1 }, SITE + PATH + '?symbol=SPY']], 'one entry is written over, and none is added');
  assert.equal(page.window.location.href, SITE + PATH + '?symbol=SPY');
  assert.equal(page.ids.signin.href, '/sign-in.html?next=' + encodeURIComponent(PATH + '?symbol=SPY'));
  assert.deepEqual([page.frames().length, page.handed.length, page.asked.length], [1, 0, 1], 'the Lab is not touched by it');
  // A reload is the page at the address that is left. A page that comes back whole makes its frame anew.
  assert.equal(await frameAt(page.window.location.href), LAB + '?symbol=SPY');
  await page.says('pagehide'); await page.says('pageshow', { persisted: true });
  assert.equal(page.frames()[0].src, LAB + '?symbol=SPY');
});

test('a path that begins with two slashes loses its view too, and stays on this site', async () => {
  const page = await opened(SITE + '/' + PATH + '?symbol=SPY#view=' + ONE);
  page.mounts();
  assert.equal(page.window.location.href, SITE + '/' + PATH + '?symbol=SPY');
  assert.equal(page.ids.message.hidden, true); assert.equal(page.frames()[0].hidden, false);
});

test('only the Lab\'s own frame, at the Lab\'s own address, is listened to', async () => {
  const page = await opened(SITE + PATH + '#view=' + ONE), [frame] = page.frames(), sent = [];
  const stranger = { postMessage: (data, to) => sent.push([data, to]) };
  const wrong = [{ origin: SITE }, { origin: 'https://other.invalid' }, { origin: 'https://lab.signalshopper.com.other.invalid' }, { origin: 'http://lab.signalshopper.com' }, { origin: 'null' },
    { source: stranger }, { source: page.window }, { source: null }, { origin: 'https://other.invalid', source: stranger }];
  for (const other of wrong) for (const data of ['signal-lab-ready', 'signal-lab-mounted']) page.mounts({ ...other, data });
  assert.deepEqual([page.posted, sent], [[], []], 'the workspace is given to nobody');
  assert.deepEqual([frame.hidden, page.ids.message.hidden, page.window.location.hash, page.replaced.length], [true, false, '#view=' + ONE, 0], 'and nothing is opened');
  // The Lab's own word is taken: the workspace goes to the Lab's address alone and once, and then the Lab stands open.
  page.mounts({ data: 'signal-lab-ready' }); page.mounts({ data: 'signal-lab-ready' });
  assert.deepEqual(page.posted.map(([data, to]) => [{ ...data }, to]), [[{ type: 'lab-document', html: '<!doctype html><title>invented</title>', scope: 'a'.repeat(64) }, LAB.slice(0, -1)]]);
  page.mounts();
  assert.deepEqual([frame.hidden, page.ids.message.hidden, page.window.location.hash], [false, true, '']);
});

test('a view that is put into the address of an open Lab leaves it at once, and the same link can be opened again', async () => {
  const page = await opened(SITE + PATH);
  page.mounts();
  assert.equal(page.replaced.length, 0, 'with no view there is nothing to take out');
  for (let time = 1; time <= 2; time += 1) {
    await page.goes('#view=' + ONE);
    assert.deepEqual([page.handed.length, page.handed.at(-1)], [time, LAB + '#view=' + ONE]);
    assert.equal(page.window.location.href, SITE + PATH);
    assert.equal(page.ids.signin.href, '/sign-in.html?next=' + encodeURIComponent(PATH));
  }
});

test('an address that changes in the moment the Lab stands open is not wiped: what it names now is handed on next', async () => {
  const page = await opened(SITE + PATH + '#view=' + ONE);
  // The bar has changed, and the browser has not yet told the page.
  page.window.location.hash = '#lab-03';
  page.mounts();
  assert.deepEqual([page.window.location.hash, page.replaced.length], ['#lab-03', 0]);
  await page.goes('#lab-03');
  assert.deepEqual(page.handed, [LAB + '#lab-03']);
});

test('a Lab that did not open keeps the view, so trying again and signing in still lead to it', async () => {
  const page = await opened(SITE + PATH + '#view=' + ONE, { answer: 500 });
  assert.equal(page.window.location.hash, '#view=' + ONE);
  await page.ids.retry.onclick(); await settle();
  assert.deepEqual([page.window.location.hash, page.replaced.length], ['#view=' + ONE, 0]);
  const barred = await opened(SITE + PATH + '#view=' + ONE, { answer: 403 });
  assert.equal(barred.ids.signin.href, '/sign-in.html?next=' + encodeURIComponent(PATH + '#view=' + ONE));
});

test('the mark of a tool, put into the address after a view, goes to the open Lab and stays in the address', async () => {
  const page = await opened(SITE + PATH + '#view=' + ONE);
  page.mounts();
  await page.goes('#lab-03');
  assert.deepEqual(page.handed, [LAB + '#lab-03']);
  assert.equal(page.window.location.hash, '#lab-03');
  assert.equal(page.ids.signin.href, '/sign-in.html?next=' + encodeURIComponent(PATH + '#lab-03'), 'the way back names the tool, not the view');
  assert.equal(page.replaced.length, 1, 'the view alone was taken out');
  // Before the Lab stands open, the address that is named last is the one that goes.
  const early = await opened(SITE + PATH + '#view=' + ONE);
  await early.goes('#lab-03'); early.mounts();
  assert.deepEqual([early.handed, early.window.location.hash, early.replaced.length], [[LAB + '#lab-03'], '#lab-03', 0]);
});

test('a view that waits for somebody to sign in waits no longer when the address names something else', async () => {
  for (const [hash, back] of [['', ''], ['#other', ''], ['#lab-03', '#lab-03']]) {
    const visitor = await opened(SITE + PATH + '#view=' + ONE, { person: null });
    await visitor.goes(hash);
    assert.equal(visitor.ids.signin.href, '/sign-in.html?next=' + encodeURIComponent(PATH + back), hash);
  }
});

test('a link put into the address while nobody is signed in waits in the way back from signing in', async () => {
  const visitor = await opened(SITE + PATH + '?symbol=QQQ', { person: null });
  await visitor.goes('#view=' + ONE);
  assert.deepEqual([visitor.handed.length, visitor.frames().length, visitor.asked.length], [0, 0, 0]);
  assert.equal(visitor.ids.signin.href, '/sign-in.html?next=' + encodeURIComponent(PATH + '?symbol=QQQ#view=' + ONE));
});

test('nothing of the person rides in what is handed to the Lab', async () => {
  const page = await opened(SITE + PATH + '?symbol=QQQ#view=' + ONE);
  await page.goes('#view=v1/SPY/1m/candles/quote');
  for (const address of [page.frames()[0].src, ...page.handed]) {
    assert.match(address, /^https:\/\/lab\.signalshopper\.com\/\?symbol=QQQ#view=v1\/[A-Za-z0-9/.+-]+$/);
    for (const own of [MEMBER.id, MEMBER.email, MEMBER.token, KEY]) assert.equal(address.includes(own), false);
  }
  // What is asked of the Lab's Worker is what was asked before: the one address, with no query and no view.
  assert.deepEqual(page.asked.map((call) => call.to), [LAB + 'workspace']);
  assert.deepEqual({ ...page.asked[0].init.headers }, { Authorization: 'Bearer ' + MEMBER.token, apikey: KEY });
  assert.equal(page.asked[0].init.referrerPolicy, 'no-referrer');
  assert.equal(page.frames()[0].referrerPolicy, 'no-referrer');
  assert.equal(page.frames()[0].attrs.sandbox, 'allow-scripts allow-same-origin allow-downloads allow-popups allow-popups-to-escape-sandbox');
});

// The owner's yes of 27 December 2026: the site's own Lab frame may write to the clipboard, so that "Copy link" copies in one press.
// It may not read the clipboard, and it gets no other feature. The frame is made in one place, and the list is set there once.
test('the Lab\'s frame may write to the clipboard and nothing more: the list is exactly clipboard-write', async () => {
  for (const address of [SITE + PATH, SITE + PATH + '#view=' + ONE, 'https://www.signalshopper.com' + PATH + '?symbol=SPY#lab-03']) {
    const [frame] = (await opened(address)).frames();
    assert.equal(frame.attrs.allow, 'clipboard-write', address);
    assert.deepEqual(Object.keys(frame.attrs).sort(), ['allow', 'sandbox']);
    assert.equal(frame.attrs.sandbox, 'allow-scripts allow-same-origin allow-downloads allow-popups allow-popups-to-escape-sandbox');
    assert.equal(new URL(frame.src).origin + '/', LAB, 'the frame it is given to is the Lab\'s own');
  }
  // As the script writes it: one list, set once as an attribute, with no other origin, no star and no second feature in it.
  assert.deepEqual([...SCRIPT.matchAll(/setAttribute\('allow',\s*([^)]*)\)/g)].map(([, list]) => list), ["'clipboard-write'"]);
  assert.doesNotMatch(SCRIPT, /\.allow\w*\s*=[^=]|clipboard-read|allowFullscreen|allowPaymentRequest|permissions?[-.]policy/i);
  assert.equal(SCRIPT.match(/clipboard/g).length, 2, 'the word stands in the list and in the line that explains it, and nowhere else');
});

// A browser may hold an older copy of the script beside the page, or the newer one beside an older page. They fit either way
// while the script takes in the same two modules, gives nothing out, and touches only what the page has had all along.
test('the script and the page fit each other as before: the same two modules in, nothing out, one element more: the way back', () => {
  assert.deepEqual([...SCRIPT.matchAll(/^import .* from '([^']+)';$/gm)].map(([, from]) => from), ['./site-header.js', '/signals/src/desk-config.js']);
  assert.doesNotMatch(SCRIPT, /^\s*export\s/m);
  assert.doesNotMatch(SCRIPT, /\bimport\(/);
  assert.deepEqual([...SCRIPT.matchAll(/querySelector\('([^']+)'\)/g)].map(([, selector]) => selector).sort(), ['#back', '#message', '#retry', '#signin', '#status', 'main']);
  for (const id of ['back', 'message', 'retry', 'signin', 'status']) assert.match(PAGE, new RegExp(`<\\w+ id="${id}"`));
  assert.deepEqual([...SCRIPT.matchAll(/createElement\('(\w+)'\)/g)].map(([, tag]) => tag), ['iframe']);
});

// Hiding the active control leaves focus on the body in this stand-in. Delay the
// response until the reader has had a chance to move or change accounts.
async function pendingRetry() {
  const page = await opened(SITE + PATH, { answer: 403, said: { only: 'team' } });
  const { document } = page.window;
  const events = new EventTarget();
  document.addEventListener = events.addEventListener.bind(events);
  document.body = {};
  const header = {};
  const focused = [];
  for (const node of [header, page.ids.retry, page.ids.signin]) {
    let hidden = !!node.hidden;
    Object.defineProperty(node, 'hidden', {
      get: () => hidden,
      set(value) {
        hidden = value;
        if (value && document.activeElement === node) document.activeElement = document.body;
      },
    });
    node.focus = () => {
      assert.equal(node.hidden, false);
      focused.push(node);
      document.activeElement = node;
      events.dispatchEvent(new Event('focusin'));
    };
  }
  let finish;
  page.window.fetch = () => new Promise(resolve => { finish = resolve; });
  page.ids.retry.focus();
  page.ids.retry.onclick();
  await settle();
  assert.equal(page.ids.retry.hidden, true);
  assert.equal(document.activeElement, document.body);
  return { page, document, header, focused, finish };
}

const refusal = status => ({ ok: false, status, json: async () => ({ only: 'team' }) });
for (const [status, action] of [[403, 'retry'], [503, 'retry'], [401, 'signin']]) {
  test('retry focus after ' + status + ' returns to ' + action, async () => {
    const { page, document, focused, finish } = await pendingRetry();
    finish(refusal(status));
    await settle();
    assert.equal(document.activeElement, page.ids[action]);
    assert.deepEqual(focused, [page.ids.retry, page.ids[action]]);
    assert.equal(page.frames().length, 0);
  });
}

test('retry focus respects a move to the header even if the reader then leaves it', async () => {
  for (const blur of [false, true]) {
    const { page, document, header, focused, finish } = await pendingRetry();
    header.focus();
    if (blur) document.activeElement = document.body;
    finish(refusal(403));
    await settle();
    assert.equal(document.activeElement, blur ? document.body : header);
    assert.deepEqual(focused, [page.ids.retry, header]);
    assert.equal(page.ids.retry.hidden, false);
  }
});

test('retry focus stays put when an account change supersedes a retry', async () => {
  const { page, document, focused, finish } = await pendingRetry();
  page.window.fetch = async () => refusal(401);
  await page.says('signalshopper:sign-in');
  finish(refusal(403));
  await settle();
  assert.equal(page.ids.signin.hidden, false);
  assert.equal(page.ids.retry.hidden, true);
  assert.equal(document.activeElement, document.body);
  assert.deepEqual(focused, [page.ids.retry]);
});

// Advance only the frame timeout. Keep its callback to test stale attempts independently of cancellation.
async function waitingForMount() {
  const retry = await pendingRetry();
  const { page, finish } = retry;
  let timer, elapsed = 0;
  page.window.setTimeout = (run, delay) => {
    assert.equal(timer, undefined);
    timer = { run, delay };
    return timer;
  };
  page.window.clearTimeout = handle => { if (handle === timer) timer = undefined; };
  finish({ ok: true, status: 200, json: async () => ({ scope: 'a'.repeat(64), html: '<!doctype html><title>invented</title>' }) });
  await settle();
  const [frame] = page.frames();
  assert.equal(frame.hidden, true);
  assert.equal(timer.delay, 15000);
  function advance(ms) {
    elapsed += ms;
    if (timer && elapsed >= timer.delay) {
      const { run } = timer;
      timer = undefined;
      run();
    }
  }
  return { ...retry, frame, advance, pending: () => !!timer, replay: timer.run };
}

test('retry timeout restores focus after 15 seconds without a mount', async () => {
  const { page, frame, advance, focused, document } = await waitingForMount();
  advance(14999);
  assert.equal(page.frames()[0], frame);
  assert.equal(page.ids.retry.hidden, true);
  advance(1);
  assert.equal(page.frames().length, 0);
  assert.equal(page.ids.message.hidden, false);
  assert.equal(page.ids.status.textContent, 'Signal Lab timed out. Try again to open your workspace.');
  assert.equal(page.ids.retry.hidden, false);
  assert.equal(document.activeElement, page.ids.retry);
  assert.deepEqual(focused, [page.ids.retry, page.ids.retry]);
});

for (const blur of [false, true]) {
  test('retry timeout respects a move to the header' + (blur ? ' followed by blur' : ''), async () => {
    const { page, advance, header, focused, document } = await waitingForMount();
    header.focus();
    if (blur) document.activeElement = document.body;
    advance(15000);
    assert.equal(page.frames().length, 0);
    assert.equal(page.ids.retry.hidden, false);
    assert.equal(document.activeElement, blur ? document.body : header);
    assert.deepEqual(focused, [page.ids.retry, header]);
  });
}

for (const event of ['signalshopper:sign-in', 'storage']) {
  test('retry timeout cannot replace sign-in after ' + event, async () => {
    const { page, advance, pending, replay, focused, document } = await waitingForMount();
    advance(14999);
    page.window.fetch = async () => refusal(401);
    await page.says(event, { key: 'signalshopper.desk', newValue: null });
    assert.equal(pending(), false);
    const status = page.ids.status.textContent;
    advance(1);
    replay();
    assert.equal(page.ids.status.textContent, status);
    assert.equal(page.ids.signin.hidden, false);
    assert.equal(page.ids.retry.hidden, true);
    assert.equal(document.activeElement, document.body);
    assert.deepEqual(focused, [page.ids.retry]);
  });
}

test('retry timeout is cancelled when the frame mounts just before the deadline', async () => {
  const { page, frame, advance, pending, focused } = await waitingForMount();
  advance(14999);
  page.mounts();
  assert.equal(pending(), false);
  advance(30000);
  assert.equal(page.frames()[0], frame);
  assert.equal(frame.hidden, false);
  assert.equal(page.ids.message.hidden, true);
  assert.deepEqual(focused, [page.ids.retry]);
});
