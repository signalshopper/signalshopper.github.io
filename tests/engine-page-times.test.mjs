// The Engine page when a file of the engine holds a time that is no time or lacks one, and two small points of its cards, drawn from this folder's
// own copy of the panel's files. The page is written and tested in the engine (panel/times.test.mjs spoils every time of every file).
// This holds the copy to it: until 28 December 2026 one such time stopped the whole page, with no headline and no card.
//
// Every name, count and time here is invented. Nothing here uses a network.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ago, view } from '../signals/src/panel/judge.mjs';

const NOW = Date.parse('2026-12-28T16:00:00Z');
const RealDate = Date;
globalThis.Date = class extends RealDate { // the clock stands still
  constructor(...given) { if (given.length) super(...given); else super(NOW); }
  static now() { return NOW; }
};
for (const name of ['setTimeout', 'setInterval']) globalThis[name] = () => 0; // the page looks again every second, for ever: here it is drawn once

const rules = JSON.parse(readFileSync(new URL('../signals/src/panel/rules.json', import.meta.url), 'utf8'));
delete rules.site; // with no address the page looks at no site
const before = (minutes) => new RealDate(NOW - minutes * 60000).toISOString().replace(/\.\d+Z$/, 'Z');

function status() {
  return { format: 'signalshopper.status/1', updated: before(3), provider: { id: 'made-up', name: 'Made up' }, files: [],
    run: { id: 'one', state: 'finished', started: before(13), finished: before(3), seconds: 600, asOf: before(14), madeUp: false, workers: 2, settings: { data: 'out/data-made' }, error: null },
    stages: rules.line.filter((part) => part.reports).map(({ key, label }) => ({ key, label, state: 'done', started: before(13), finished: before(4), seconds: 20,
      symbols: ['AAA'], newest: '2026-12-24', warnings: 0, error: null,
      counts: { bars: 9000, calibrations: 1, fits: 1, contracts: 100, expiriesRefused: 0, recordExpiriesRefused: 0, files: 21, listed: 9, trades: 9 } })),
    symbols: [{ symbol: 'AAA', contracts: 100, expiries: 4, expiriesRefused: 0, data: { daily: { from: '2025-12-01', to: '2026-12-24', count: 268 } } }], warnings: { count: 0, latest: [] } };
}

let drawings = 0;
const drawn = async (document, more) => (await opened(document, more)).app.innerHTML;
async function opened(document, more = {}) {
  const heard = {};
  const app = { innerHTML: '', addEventListener: (kind, answer) => { heard[kind] = answer; }, querySelector: () => null, querySelectorAll: () => [] };
  globalThis.document = { hidden: false, getElementById: (id) => (id === 'app' ? app : null), activeElement: null, addEventListener() {} };
  const files = { 'rules.json': rules, 'status/status.json': document, 'status/runs.jsonl': '', control: { workers: 2, set: null, cores: 8 }, ...more };
  globalThis.signalshopperPanel = { readOnly: true, get: async (path) => (path in files ? structuredClone(files[path]) : null) };
  drawings += 1;
  await import(`../signals/src/panel/panel.mjs?times=${drawings}`); // a page of its own each time, as a reload is
  return { app, heard };
}
const cards = (html) => html.match(/data-part="\w+"/g)?.length ?? 0;

test('a time that is no time leaves a gap, and the page has its headline and all its cards', async () => {
  const sound = await drawn(status());
  assert.ok(cards(sound) >= rules.line.length);
  const spoil = [...status().stages.keys()].map((at) => (one) => { one.stages[at].finished = 'no time at all'; });
  for (const by of [...spoil, (one) => { one.updated = 'no time at all'; }, (one) => { one.run.asOf = 'no time at all'; }, (one) => { one.run.finished = 'no time at all'; },
    (one) => { one.symbols[0].data.daily.from = '2025-12-01T21:00:00Z'; }, (one) => { one.symbols[0].data.daily.to = '2026-12-24 21:00:00'; }]) { // a moment where a day belongs
    const one = status();
    by(one);
    const html = await drawn(one);
    assert.equal(cards(html), cards(sound), `${by}`);
    assert.match(html.split('class="hero')[1], /<h2>[^<]+<\/h2>/);
    assert.doesNotMatch(html, /NaN|undefined|Invalid|no time at all/);
  }
});

test('how long ago a moment was that the file does not give is not known', () => {
  assert.equal(ago(Number.NaN), undefined);
  assert.equal(ago(5), '5 min ago');
});

test('an hour that is none in the schedule or in the exchange\'s hours leaves the page drawn', async () => {
  const market = JSON.parse(readFileSync(new URL('../signals/src/panel/market.json', import.meta.url), 'utf8'));
  const schedule = { zone: 'America/New_York', runs: [{ what: 'a made-up night', at: '17:00', weekdays: [1, 2, 3, 4, 5] }] };
  const sound = await drawn(status(), { 'market.json': market, 'status/schedule.json': schedule });
  assert.match(sound, /class="market"/);
  for (const more of [{ 'market.json': { ...market, open: '99:99' } }, { 'market.json': market, 'status/schedule.json': { ...schedule, runs: [{ ...schedule.runs[0], at: '99:99' }] } },
    { 'market.json': market, 'status/schedule.json': { ...schedule, runs: [null, ...schedule.runs] } }]) { // and a run that is nothing
    assert.equal(cards(await drawn(status(), more)), cards(sound));
  }
});

test('on a site that keeps the files and does not say when they changed, the gap stands beside its files, and no database or run is named', () => {
  const site = { probedAt: before(1), address: 'https://example.invalid/', answered: true, listRead: true, engineKnown: true, engineId: 'made-up', httpStatus: 200, providers: ['made-up'],
    providerCount: 1, sampleCount: 0, listed: true, reads: 'files', filesWritten: 1, filesSame: 1, filesDifferent: 0, filesMissing: 0, filesBehind: 0, notSame: [] };
  const rows = view(rules, status(), [], new Date(), site, null).line.find((part) => part.key === 'site').rows.map((row) => row.label);
  assert.ok(rows.includes('Its files changed') && !rows.includes('Database shows') && !rows.includes('That run finished'), rows.join(', '));
});

test('a page that cannot know that all is well does not say it: a finished run of no moment, and a session that waits for no time with runs left', () => {
  // The clock is set after a day's close, so that a sound folder reads healthy.
  const now = new RealDate('2026-12-28T22:40:00Z');
  const at = (minutes) => new RealDate(+now - minutes * 60000).toISOString().replace(/\.\d+Z$/, 'Z');
  const line = { ...rules, line: rules.line.filter((part) => part.key !== 'site') }; // no site is looked at here
  const seen = (spoil) => {
    const one = status();
    Object.assign(one, { updated: at(3) });
    Object.assign(one.run, { started: at(13), finished: at(3), asOf: at(14) });
    for (const stage of one.stages) Object.assign(stage, { newest: '2026-12-28', started: at(13), finished: at(4) });
    one.symbols[0].lastFit = '2026-12-20';
    const session = { format: 'signalshopper.session/1', updated: at(1), state: 'waiting', started: at(100), ended: null, why: null, ending: null, every: 300, late: 60,
      first: at(60), last: '2026-12-28T23:00:00Z', next: '2026-12-28T22:45:00Z', runs: { due: 20, finished: 12, failed: 0, skipped: 0 },
      latest: { run: 'one', due: at(14), state: 'finished', started: at(13), finished: at(3), seconds: 600, error: null }, shown: { run: 'one', asOf: at(14), finished: at(3) }, skipped: [] };
    spoil(one, session);
    return view(line, one, [], now, null, session).verdict;
  };
  assert.equal(seen(() => {}).light, 'ok');
  // The moment after the last run: it waits, for no time, with no run left. That is sound.
  assert.equal(seen((one, session) => { session.next = null; session.runs.finished = session.runs.due; }).light, 'ok');
  for (const [part, spoil] of [['Nightly calibration', (one) => { one.run.asOf = null; }], ['Runs through the day', (one, session) => { session.next = null; }]]) {
    const { light, because } = seen(spoil);
    assert.equal(light, 'watch', part);
    assert.ok(because.startsWith(`${part}: None of its rules fits`), because);
  }
});

test('a press on words that were chosen before it is a press, and words the press itself draws over are being copied', async () => {
  const { app, heard } = await opened(status());
  const card = { dataset: { part: 'price' }, contains: () => true };
  const event = { target: { closest: (what) => (what === '[data-part]' ? card : null) } };
  const words = { anchorNode: card, anchorOffset: 0, focusNode: card, focusOffset: 7, isCollapsed: false };
  let chosen = null;
  globalThis.document.getSelection = () => chosen;
  const open = () => /class="part \w+ chosen"/.test(app.innerHTML);
  heard.mousedown(event); chosen = words; heard.click(event);
  assert.equal(open(), false, 'drawn over');
  heard.mousedown(event); heard.click(event);
  assert.equal(open(), true, 'chosen before');
});

process.once('beforeExit', () => process.on('exit', () => process.exit()));
