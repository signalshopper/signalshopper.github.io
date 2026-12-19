// The engine machine's control panel, on the site, for the people let in.
//
// The page is the engine's own (src/panel/, copied by tools/take_panel.py). There it reads its files from the
// server beside it. Here it is handed them: the machine sends them to the site's Supabase project
// (engine/relay.py), and this reads them as the signed-in person. The database decides who reads
// (panel/schema.sql): a person not let in is answered with nothing, and is told so.
//
// Nothing here changes anything on the machine. The dial is shown and cannot be turned.

import { createDesk } from './desk.js';
import { DESK } from './desk-config.js';
import { signInAddress } from './source.js';

/** The panel's own paths, and the name each file is kept under in the database. */
export const FILES = {
  'status/status.json': 'status', 'status/runs.jsonl': 'ledger', 'status/progress.json': 'progress', 'status/pull.json': 'pull',
  'status/schedule.json': 'schedule', 'status/session.json': 'session', control: 'machine',
};
const OWN = ['rules.json', 'market.json']; // the page's own files, served beside it
// Where desk.js keeps the session. It is written out here and not taken from there: a browser that still holds an
// older copy of desk.js would find no such name in it, and the page would not start.
const SESSION_KEY = 'signalshopper.desk';

/** True for what the sender puts in place of a file its folder does not hold: the table takes no row without a body. */
const isAbsent = (body) => Boolean(body) && typeof body === 'object' && body.absent === true && Object.keys(body).length === 1;

/** What the panel asked for by `path`, from the rows the database gave: the value, or null when the machine has none. */
export function fileFor(path, rows, json) {
  const name = FILES[path];
  if (!name) return undefined; // not a file of the machine
  const row = rows.find((one) => one.name === name);
  const held = row ? row.body : null;
  const body = isAbsent(held) ? null : held; // the machine says it has no such file
  if (name === 'ledger') {
    const lines = body && Array.isArray(body.lines) ? body.lines : [];
    return json ? lines : lines.map((line) => JSON.stringify(line)).join('\n');
  }
  return body === undefined ? null : body;
}

/** When the machine was last heard from: the newest moment any file was sent. Null when nothing has come. */
export function heardAt(rows) {
  const times = rows.map((row) => Date.parse(row.sent_at)).filter(Number.isFinite);
  return times.length ? new Date(Math.max(...times)) : null;
}

/** How long ago, in a few words: "just now", "40 s ago", "12 min ago", "3 h ago", "2 days ago". */
export function agoWords(then, now) {
  const seconds = Math.max(0, Math.round((now - then) / 1000));
  if (seconds < 5) return 'just now';
  if (seconds < 90) return `${seconds} s ago`;
  if (seconds < 5400) return `${Math.round(seconds / 60)} min ago`;
  if (seconds < 129600) return `${Math.round(seconds / 3600)} h ago`;
  return `${Math.round(seconds / 86400)} days ago`;
}

// ---------- a line for each machine ----------

/**
 * Whether the Engine page draws a line for each machine that sends. The owner, 17 December 2026: "build it. But
 * tastefully, because we might hide it later or hide it behind something later for a user to expose only if
 * needed." So the lines sit behind a fold that is closed until a reader opens it, and nothing is asked for until
 * then. Setting this to false takes the fold away, and its one request with it.
 */
export const MACHINE_LINES = true;

/** How often the lines are read again while the fold is open and the page is on show (milliseconds). */
export const MACHINE_EVERY_MS = 60000;

const isText = (value) => typeof value === 'string' && value.trim() !== '';

/** A moment as the lines write it, in Central time: "Dec 17, 8:05 PM CST". Empty for no moment. */
export function momentWords(text, zone = 'America/Chicago') {
  const time = isText(text) ? Date.parse(text) : NaN;
  if (!Number.isFinite(time)) return '';
  return new Date(time).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short', timeZone: zone });
}

/** A run's length in a few words: "42 s", "12 min", "1 h 05 min". Empty when it is not said. */
export function tookWords(seconds) {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds < 0) return '';
  if (seconds < 90) return `${Math.round(seconds)} s`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min`;
  return `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, '0')} min`;
}

/**
 * What a machine's status says of its last run, as the parts of one line. Only what the status file holds
 * (the engine's docs/status.md, "run"), said as facts: the line does not judge the run. The panel opened from
 * it does that, with its own words.
 */
export function runWords(status) {
  const run = status && typeof status === 'object' ? status.run : null;
  if (!run || typeof run !== 'object') return ['No run on record'];
  const parts = [];
  if (run.state === 'running') {
    parts.push(momentWords(run.started) ? `Running since ${momentWords(run.started)}` : 'Running');
  } else if (run.state === 'finished') {
    parts.push(momentWords(run.finished) ? `Last run finished ${momentWords(run.finished)}` : 'Last run finished');
    if (tookWords(run.seconds)) parts.push(`took ${tookWords(run.seconds)}`);
  } else if (run.state === 'failed') {
    const at = momentWords(run.finished) || momentWords(run.started);
    parts.push(at ? `Last run failed ${at}` : 'Last run failed');
  } else {
    parts.push('The run does not say its state');
  }
  if (momentWords(run.asOf)) parts.push(`figures as of ${momentWords(run.asOf)}`);
  return parts;
}

/**
 * One line for each machine: the one whose panel is open first, then every other that sends, by name.
 *   shown   the machine whose panel is open
 *   mine    its rows, as the panel read them: its line is made from the same reading as the panel under it
 *   others  every other machine's rows (`panelRow` of desk.js)
 *   page    the address of this page: a line of another machine opens it for that machine
 * A line is { name, here, href, heard, says }: "heard" is the newest moment the machine sent anything (ISO
 * text, or null), and "says" the parts of the line, in order.
 */
export function machineLines(shown, mine, others, now = Date.now(), page = 'panel.html') {
  const byName = new Map();
  for (const row of others || []) {
    if (!row || typeof row.machine !== 'string' || !row.machine || row.machine === shown) continue;
    if (!byName.has(row.machine)) byName.set(row.machine, []);
    byName.get(row.machine).push(row);
  }
  const line = (name, rows, here) => {
    const heard = heardAt(rows);
    const valid = heard && +heard <= now + 5000;
    const says = rows.length ? runWords(fileFor('status/status.json', rows, true)) : [];
    says.push(!rows.length ? 'Nothing heard' : valid ? `last heard ${agoWords(heard, now)}` : 'when last heard is not known');
    return { name, here, href: `${page}?machine=${encodeURIComponent(name)}`, heard: valid ? heard.toISOString() : null, says };
  };
  return [line(shown, mine || [], true), ...[...byName.keys()].sort().map((name) => line(name, byName.get(name), false))];
}

/**
 * The fold's own look. It takes the panel's colours (src/panel/panel.css), and adds none of its own. On a narrow
 * screen a link to a machine and the fold's own line are 44 px high, as the panel's own buttons are, so that a
 * thumb can find them. A name stays on its line of words: the room is above it, between one machine and the next.
 */
const MACHINES_CSS = `
.machines { padding: 6px 32px; border-bottom: 1px solid var(--line); font-size: 13px; }
.machines > summary { cursor: pointer; color: var(--muted); width: max-content; max-width: 100%; }
.machines > summary:focus-visible { outline: 2px solid currentColor; outline-offset: 2px; }
.machine-lines { list-style: none; margin: 6px 0 2px; padding: 0; display: grid; gap: 4px; }
.machine-lines li { overflow-wrap: anywhere; }
.machine-lines .name { font-weight: 600; }
.machines .said { color: var(--muted); margin: 4px 0 0; }
.machines .said:empty { margin: 0; }
@media (max-width: 700px) {
  .machines { padding: 0 16px; }
  .machines[open] { padding-bottom: 6px; }
  .machines > summary { box-sizing: border-box; min-height: 44px; padding: 13px 0; }
  .machine-lines a.name { display: inline-flex; align-items: flex-end; min-height: 44px; max-width: 100%; }
}
`;

/**
 * Put the fold of a line for each machine on the page, after `after` (the strip at the top). Closed, it asks for
 * nothing. Opened, it reads the other machines once (`read`), draws a line for each, and reads them again every
 * `every` while it is open and the page is on show. Closed again, it stops. Gives back { fold, load, stop }, or
 * null when the lines are switched off or the page cannot hold them.
 *
 * The fold is optional, and the page it sits on is not. So this never throws: if putting the fold on the page
 * fails, whatever of it reached the page is taken off again, and the page goes on without it. What went wrong is
 * put in the browser's console, for whoever looks after the page: a reader is told nothing.
 */
export function mountMachines({ document, after, shown, mine, read, page = 'panel.html', every = MACHINE_EVERY_MS, now = () => Date.now(), on = MACHINE_LINES }) {
  if (!on || !after || typeof document?.createElement !== 'function' || typeof after.after !== 'function') return null;
  let fold = null;
  let style = null; // the fold's look, when this call put it on the page
  try {
    const make = (tag, className, words) => {
      const node = document.createElement(tag);
      if (className) node.className = className;
      if (words !== undefined) node.textContent = words;
      return node;
    };
    if (!document.getElementById?.('machines-css')) {
      style = make('style', '', MACHINES_CSS);
      style.id = 'machines-css';
      (document.head || after.parentNode)?.append(style);
    }
    fold = make('details', 'machines');
    fold.id = 'machines';
    const list = make('ul', 'machine-lines');
    // Where a failed reading is said. It is on the page, empty, before there is anything to say, and it is a
    // status: a screen reader tells of words that come into a place it already knows, and does not cut in.
    const said = make('p', 'said');
    said.setAttribute('role', 'status');
    fold.append(make('summary', '', 'Every machine'), list, said);
    after.after(fold);

    const draw = (lines) => list.replaceChildren(...lines.map((line) => {
      const item = make('li');
      const name = make(line.here ? 'span' : 'a', 'name', line.name);
      if (line.here) item.setAttribute('aria-current', 'page');
      else name.setAttribute('href', line.href);
      item.append(name, line.here ? ' (this page)' : '', ` · ${line.says.join(' · ')}`);
      return item;
    }));
    let timer = 0;
    let turn = 0;
    const load = async () => {
      const asked = turn;
      let rows = [];
      let failed = false;
      try {
        rows = await read();
      } catch {
        failed = true;
      }
      if (asked !== turn) return; // closed since, or closed and opened again: `stop` has counted a turn
      draw(machineLines(shown, mine(), rows, now(), page));
      // Words that have not changed are left alone, so a reading that keeps failing is said once, not each minute.
      const words = failed ? 'The other machines could not be read just now.' : '';
      if (said.textContent !== words) said.textContent = words;
    };
    const stop = () => { clearInterval(timer); timer = 0; turn += 1; };
    fold.addEventListener('toggle', () => {
      stop();
      if (!fold.open) {
        said.textContent = ''; // so that a reading which fails when it is opened again is a change, and is told of
        return;
      }
      load();
      timer = setInterval(() => { if (!document.hidden) load(); }, every);
    });
    return { fold, load, stop };
  } catch (error) {
    for (const part of [fold, style]) {
      try { part?.remove(); } catch { /* it could not be taken off: nothing more to do here */ }
    }
    try { console.error(error); } catch { /* no console to say it in */ }
    return null;
  }
}

/**
 * What the panel reads its files through.
 *   read    answers the rows the database holds, as the signed-in person
 *   base    where the page's own files are (rules.json, market.json)
 *   every   the database is asked at most this often, however often the panel asks (milliseconds)
 * The panel looks at a run's progress more than once a second. One reading serves every file for `every`.
 */
export function createSource({ read, base, fetch = globalThis.fetch?.bind(globalThis), now = () => Date.now(), every = 2000 }) {
  let rows = [];
  let readAt = -Infinity;
  let reading = null;
  const fresh = async () => {
    if (now() - readAt < every) return rows;
    reading ||= read().then((answer) => {
      rows = answer || [];
      readAt = now();
      return rows;
    }).finally(() => { reading = null; });
    return reading;
  };
  return {
    readOnly: true,
    async get(path, json) {
      if (OWN.includes(path)) {
        const answer = await fetch(new URL(path, base), { cache: 'no-store' });
        if (answer.status === 404) return null;
        if (!answer.ok) throw new Error(`${path} answered ${answer.status}`);
        return json ? answer.json() : answer.text();
      }
      const held = fileFor(path, await fresh(), json);
      if (held === undefined) throw new Error(`The panel asked for ${path}, which the machine does not send.`);
      return held;
    },
    /** The rows as last read, without asking again. */
    rows: () => rows,
  };
}

/** How long the page waits for the service at each step of opening. After that it says so, and offers to try again. */
export const WAIT_MS = 10000;

// What is waited for, for `ms` at most. Work that is not done by then is given up: the error says `late`.
function inTime(work, ms) {
  let timer;
  const late = new Promise((_, refuse) => {
    timer = setTimeout(() => refuse(Object.assign(new Error('The service did not answer in time.'), { late: true })), ms);
  });
  return Promise.race([work, late]).finally(() => clearTimeout(timer));
}

const esc = (text) => String(text ?? '').replace(/[&<>"']/g, (mark) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[mark]));

/**
 * Whether a "storage" event may mean that another tab changed who is signed in here. The browser tells of every key
 * of this site, and of a session that was only made new for the same person: neither does. What cannot be read counts
 * as a change, and so does an event that names no key, as when everything kept is taken away.
 */
function changesSignIn({ key, oldValue, newValue }) {
  if (key && key !== SESSION_KEY) return false;
  const person = (kept) => JSON.parse(kept).user.id;
  try {
    const was = person(oldValue);
    return !was || was !== person(newValue);
  } catch {
    return true;
  }
}

/** Start the page: sign in, be let in, and hand the engine's page its files. */
export async function start({ document = globalThis.document, location = globalThis.location, history = globalThis.history, config = DESK, wait = WAIT_MS } = {}) {
  const app = document.getElementById('app');
  const strip = document.getElementById('live');
  const machine = new URLSearchParams(location.search).get('machine') || 'mac-mini';
  const desk = createDesk(config);
  const plain = (words) => { app.innerHTML = `<p class="plain">${esc(words)}</p>`; };
  if (!desk.configured) return plain('The live panel is not set up on this copy of the site.');

  // The service may not answer at all. Each step of opening waits `wait` and no longer, so the page never
  // stays on its first line: it says the service did not answer, and offers to try again.
  const slow = () => {
    app.innerHTML = `<section class="door"><h1>Engine panel</h1>
      <p class="said" role="alert">The service did not answer in time. Check the connection and try again.</p>
      <button type="button" id="again">Try again</button></section>`;
    document.getElementById('again')?.addEventListener('click', () => location.reload());
  };

  let trouble = '';
  try {
    await inTime(desk.finishGoogle(location.href), wait);
  } catch (error) {
    trouble = error.late ? 'The sign-in did not finish: the service did not answer in time. Sign in again.' : String(error.message || error);
  }
  const clean = location.href.replace(/[?&](code|error|error_code|error_description)=[^&#]*/g, '').replace(/#(access_token|error)=.*$/, '');
  if (clean !== location.href) history.replaceState(history.state, '', clean);

  let who;
  try {
    who = await inTime(desk.who(), wait); // a session about to run out is renewed, and that asks the service
  } catch (error) {
    if (error.late) return slow();
    throw error;
  }
  if (!who) return signIn(trouble);

  let rows;
  try {
    rows = await inTime(desk.panelFiles(machine), wait);
  } catch (error) {
    if (error.late) return slow();
    if (error.signedOut) return signIn('You were signed out. Sign in again.');
    return plain(String(error.message || error));
  }
  const leave = `<button type="button" class="quiet" id="leave">Sign out</button>`;
  if (!rows.length) {
    app.innerHTML = `<section class="door"><h1>Engine panel</h1>
      <p>You are signed in as <b>${esc(who.email)}</b>. This account is not let in to the engine's panel, or the machine has sent nothing yet.</p>
      <p class="muted">SignalShopper lets people in one address at a time.</p>${leave}</section>`;
    return bindLeave();
  }

  const source = createSource({ read: () => desk.panelFiles(machine), base: new URL('./panel/', import.meta.url) });
  const {statusFor}=await import('../../assets/operator-notice.mjs');
  source.announce=statusFor(app);
  let firstRead=true;
  const lastReport=()=>heardAt(firstRead ? rows : source.rows());
  source.late=()=>{
    const heard=lastReport();
    return !heard || +heard>Date.now()+5000 || Date.now()-heard>90000;
  };
  const read = source.get;
  source.get = async (path, json) => {
    try {
      const result=await read(path,json);
      if(!OWN.includes(path))firstRead=false;
      return result;
    } catch (error) {
      if (error.signedOut) location.reload(); // the session ended: the page asks again
      throw error;
    }
  };
  const {timings,timingPanel}=await import('../../assets/run-timing.mjs');
  const chart=timingPanel();
  let timing=null;
  const forgetTiming=()=>{timing=null;chart.reset();app.querySelector('#plot')?.remove()};
  source.timingFocus=()=>chart.capture(app.querySelector('#plot'));
  source.paintTiming=focus=>{
    if(timing)chart.paint(app.querySelector('#plot'),timing,focus);
    else app.querySelector('#plot')?.remove();
  };
  // What was drawn for the person signed in comes off at once when they may be another, and while the page is hidden.
  const dropWith=forget=>{
    for (const event of ['pagehide','signalshopper:sign-in','signalshopper:access-change'])
      globalThis.addEventListener(event,forget);
    globalThis.addEventListener('storage',event=>{if(changesSignIn(event)||!desk.signedIn())forget();});
    document.addEventListener('visibilitychange',()=>{if(document.hidden)forget();});
  };
  if (machine === 'mac-mini') {
    const {processes,cards} = await import('../../assets/processes.mjs');
    let report=null, generation=0;
    const forget=()=>{forgetTiming();generation++; report=null; document.querySelector('.processes')?.remove(); source.announce();};
    source.overview=(market,utc)=>report?cards(report,Date.now(),market,utc):'';
    source.loadOverview=async()=>{
      const turn=++generation;
      if(document.hidden || !desk.signedIn() || !source.rows().length){forget();return;}
      const [day,feed]=await Promise.all([
        inTime(desk.panelFiles('mac-mini-day'),wait).catch(()=>[]),
        inTime(desk.publishedRun('signalshopper'),wait).catch(()=>null)
      ]);
      if(turn!==generation)return;
      if (!desk.signedIn() || !source.rows().length || document.hidden) return forget();
      report=processes(Array.isArray(day)?day:[],source.rows(),feed,Date.now());
      timing=timings(day,source.rows(),Date.now(),report.feed);
    };
    dropWith(forget);
    source.forgetOverview=forget;
  } else if(machine==='mac-mini-day'){
    source.loadOverview=()=>{
      if(document.hidden||!desk.signedIn()||!source.rows().length)return forgetTiming();
      timing=timings(source.rows(),[],Date.now());
    };
    dropWith(forgetTiming);
    source.forgetOverview=forgetTiming;
  }
  globalThis.signalshopperPanel = source;
  // Do not announce the changing age each second or replace the focused button.
  strip.setAttribute('aria-live','off');
  strip.innerHTML = `<span id="relay"></span><span class="grow"></span><span class="muted">${esc(who.email)}</span>${leave}`;
  bindLeave();
  // A line for each machine, behind a fold a reader opens. It reads nothing until it is opened. The mount never
  // throws: if the fold cannot be put on the page, the page starts without it.
  mountMachines({
    document, after: strip, shown: machine, page: location.pathname,
    mine: () => (source.rows().length ? source.rows() : rows),
    read: () => inTime(desk.panelRow(machine), wait),
  });
  const relay=strip.querySelector('#relay');
  const say = () => {
    if(timing?.prior)chart.expire(app.querySelector('#plot'),timing);
    const heard=lastReport();
    const valid=heard && +heard<=Date.now()+5000;
    const words=valid?machine+' last heard from '+agoWords(heard,Date.now()):machine+' report time unknown';
    relay.className=source.late()?'late':'fresh';
    if(relay.textContent!==words)relay.textContent=words;
  };
  say();
  setInterval(say, 1000);
  await import('./panel/panel.mjs');

  function bindLeave() {
    document.getElementById('leave')?.addEventListener('click', async () => {
      await desk.signOut();
      location.reload();
    });
  }

  async function signIn(words) {
    // The site has one place to sign in (`signIn` of desk-config.js). The person is sent there, and
    // comes back to this page. The form below is for a copy with no sign-in page.
    const page = signInAddress(location, config.signIn);
    if (page) {
      app.innerHTML = `<section class="door"><h1>Engine panel</h1>
        <p class="muted">The engine machine's control panel, for the people SignalShopper has let in.</p>
        <p class="said" role="alert" ${words ? '' : 'hidden'}>${esc(words)}</p>
        <a class="quiet" id="to-sign-in" href="${esc(page)}" style="text-align: center; text-decoration: none; padding: 10px 12px; font-weight: 600;">Sign in</a></section>`;
      return;
    }
    // Asked for `wait` at most. With no answer the form is drawn with a password alone, as when the asking fails.
    const ways = await inTime(desk.ways(), wait).catch(() => ({ password: true, google: false }));
    app.innerHTML = `<section class="door"><h1>Engine panel</h1>
      <p class="muted">The engine machine's control panel, for the people SignalShopper has let in.</p>
      <p class="said" role="alert" ${words ? '' : 'hidden'}>${esc(words)}</p>
      ${ways.google ? '<button type="button" id="google">Continue with Google</button>' : ''}
      ${ways.password ? `<form id="enter"><label>Email <input type="email" name="email" autocomplete="username" required></label>
        <label>Password <input type="password" name="password" autocomplete="current-password" required></label>
        <button type="submit">Sign in</button></form>` : ''}</section>`;
    const said = app.querySelector('.said');
    const tell = (text) => { said.textContent = text; said.hidden = !text; };
    document.getElementById('google')?.addEventListener('click', async () => {
      try {
        location.assign(await desk.googleAddress(location.href));
      } catch (error) {
        tell(String(error.message || error));
      }
    });
    document.getElementById('enter')?.addEventListener('submit', async (event) => {
      event.preventDefault();
      const form = new FormData(event.target);
      tell('');
      try {
        await desk.signIn(form.get('email'), form.get('password'));
        location.reload();
      } catch (error) {
        tell(String(error.message || error));
      }
    });
  }
}

if (typeof document !== 'undefined' && document.getElementById('app')) start();
