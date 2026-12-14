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
    for (const event of ['pagehide','storage','signalshopper:sign-in','signalshopper:access-change'])
      globalThis.addEventListener(event,forget);
    document.addEventListener('visibilitychange',()=>{if(document.hidden)forget();});
    source.forgetOverview=forget;
  } else if(machine==='mac-mini-day'){
    source.loadOverview=()=>{
      if(document.hidden||!desk.signedIn()||!source.rows().length)return forgetTiming();
      timing=timings(source.rows(),[],Date.now());
    };
    source.forgetOverview=forgetTiming;
    for(const event of ['pagehide','storage','signalshopper:sign-in','signalshopper:access-change'])
      globalThis.addEventListener(event,forgetTiming);
    document.addEventListener('visibilitychange',()=>{if(document.hidden)forgetTiming()});
  }
  globalThis.signalshopperPanel = source;
  // Do not announce the changing age each second or replace the focused button.
  strip.setAttribute('aria-live','off');
  strip.innerHTML = `<span id="relay"></span><span class="grow"></span><span class="muted">${esc(who.email)}</span>${leave}`;
  bindLeave();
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
