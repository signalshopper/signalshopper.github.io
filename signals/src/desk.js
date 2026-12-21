// A desk's own notes: what the people on one subscriber's desk write about a symbol, for that desk alone.
// They are kept in SignalShopper's Supabase project, behind sign-in, and the database lets a person read
// and write only the notes of a desk they are on (desk/schema.sql). This file is the page's side of that:
// sign in, stay signed in, and read, write and take down notes. It talks to Supabase with plain fetch, so
// the front end still has nothing to install.

import { NOTES_FORMAT } from './feed.js';
import { deliveryProblem } from './deliveries.js';

const STORE_KEY = 'signalshopper.desk';

/**
 * What the window hears when the person signed in here changes: someone signs in, signs out, or a
 * session the service no longer takes is forgotten. A part of the page that shows who is signed in
 * (the site's header) listens for it and looks again. Nothing is said when a session is only renewed.
 */
export const SIGN_IN_EVENT = 'signalshopper:sign-in';
function sayChanged() {
  try {
    if (typeof globalThis.dispatchEvent === 'function') globalThis.dispatchEvent(new Event(SIGN_IN_EVENT));
  } catch {
    // Nothing to tell: not a browser window.
  }
}
const GOOGLE_KEY = 'signalshopper.desk.google'; // the secret half of a Google sign-in that is under way
const EARLY = 60; // seconds before a session runs out at which it is renewed

/** The limits the database holds a desk note to, so the page can say so before sending one. */
export const DESK_LIMITS = { text: 4000, title: 200 };

/** A row of ss_desk_notes as a note of the signalshopper.notes/1 feed, so one view draws both. */
export function deskNoteToFeed(row) {
  const note = { id: row.id, at: row.written_at, author: row.author_name, text: row.body };
  if (row.title) note.title = row.title;
  if (row.side) note.side = row.side;
  if (row.label) note.label = row.label;
  if (row.contracts?.length) note.contracts = row.contracts;
  if (row.symbols?.length) note.symbols = row.symbols;
  return note;
}

/** A desk's notes on a symbol as a notes feed, newest first. */
export function deskFeed(symbol, rows, now = Date.now()) {
  const notes = rows.map(deskNoteToFeed).sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  return { format: NOTES_FORMAT, symbol, asOf: new Date(now).toISOString().replace(/\.\d{3}Z$/, 'Z'), notes };
}

/** What is wrong with a note someone is about to publish, in words for the form. Empty when nothing is. */
export function draftProblem(draft) {
  const text = (draft.text || '').trim();
  if (!text) return 'Write the note first.';
  if (text.length > DESK_LIMITS.text) return `The note is ${text.length.toLocaleString('en-US')} characters. The most is ${DESK_LIMITS.text.toLocaleString('en-US')}.`;
  if ((draft.title || '').trim().length > DESK_LIMITS.title) return `The headline is longer than ${DESK_LIMITS.title} characters.`;
  if (draft.side && draft.side !== 'buy' && draft.side !== 'sell') return 'A note leans to buying, to selling, or neither way.';
  return '';
}

// A window that refuses storage (a private one can) still works: the session lasts until the page closes.
function browserStorage() {
  const memory = new Map();
  return {
    getItem(key) {
      try { return globalThis.localStorage.getItem(key); } catch { return memory.get(key) ?? null; }
    },
    setItem(key, value) {
      try { globalThis.localStorage.setItem(key, value); } catch { memory.set(key, value); }
    },
    removeItem(key) {
      try { globalThis.localStorage.removeItem(key); } catch { memory.delete(key); }
    },
  };
}

// Bytes as text that is safe in an address: base64 with - and _ and no padding.
const urlSafe = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

/** What the sign-in service sent back in an address: { code } or { error }, or null when it sent nothing. */
export function readReturn(address) {
  const url = new URL(address);
  const hash = new URLSearchParams(url.hash.replace(/^#/, ''));
  const get = (name) => url.searchParams.get(name) || hash.get(name) || '';
  if (get('error')) return { error: (get('error_description') || get('error')).replace(/\+/g, ' ') };
  return get('code') ? { code: get('code') } : null;
}

/** An address without what the sign-in service added to it, so a reload does not try the sign-in again. */
export function cleanReturn(address) {
  const url = new URL(address);
  for (const name of ['code', 'error', 'error_code', 'error_description']) url.searchParams.delete(name);
  if (/(^|[#&])(error|code)=/.test(url.hash)) url.hash = '';
  return url.href;
}

/** What Supabase itself said of a refusal, whichever of its services wrote it. Empty when it said nothing. */
const serviceWords = (body) => String((body && (body.msg || body.error_description || body.message || (typeof body.error === 'string' ? body.error : ''))) || '');

/** The words of a refusal for a reader: the service's own, or this file's where it sent none. */
function refusal(status, body) {
  const said = serviceWords(body);
  if (body?.error_code === 'invalid_credentials' || said === 'Invalid login credentials') return 'That email and password do not match an account.';
  if (said === 'You are not a member of this desk.') return 'This account is not on that desk.';
  if (String(body?.error_code || '').startsWith('flow_state')) return 'That Google sign-in ran out before it finished. Try it again.';
  if (status === 401) return said || 'You are signed out. Sign in again.';
  if (status === 403) return said || 'This account may not do that.';
  if (status === 429) return 'Too many tries. Wait a minute and try again.';
  return said || `The notes service answered ${status}.`;
}

// ---------- the account's own keys: the rows of keys/schema.sql, as the page reads them ----------

/** One row of ss_keys_mine. The database gives no key and no hash, and a page's key's addresses are not read here. */
const keyFromRow = (row) => ({
  id: row.id, kind: row.kind, firstLetters: row.first_letters, madeAt: row.made_at,
  usedAt: row.used_at ?? null, endedAt: row.ended_at ?? null, endedHow: row.ended_how ?? null,
});

/** One row of ss_key_counts_mine. Each column named refused_<reason> is kept under its reason, one added later too. */
function countFromRow(row) {
  const refused = {};
  for (const [name, value] of Object.entries(row || {})) if (name.startsWith('refused_')) refused[name.slice('refused_'.length)] = Number(value) || 0;
  return {
    day: row.day, keyId: row.key_id, kind: row.kind, firstLetters: row.first_letters, provider: row.provider ?? null,
    file: row.file ?? null, requests: Number(row.requests) || 0, bytes: Number(row.bytes) || 0, refused,
  };
}

/**
 * The one row ss_key_make and ss_key_replace give back, holding the key itself. A key that did not come back
 * whole may still have been made, and cannot be shown again: that is said as an answer cut off.
 */
function madeKey(rows) {
  const row = Array.isArray(rows) ? rows[0] : null;
  if (!row || !/^ss(prog|page)_[0-9a-f]{64}$/.test(String(row.key || ''))) {
    throw Object.assign(new Error('The answer was cut off. Check the connection and try again.'), { unread: true });
  }
  return { id: row.id, kind: row.kind, key: row.key, firstLetters: row.first_letters, madeAt: row.made_at };
}

// Keep the panel heartbeat and current files independent of optional daily
// summaries. Only join dated rows from this single signed-in response.
function panelSnapshot(rows, machine, now) {
  if (!Array.isArray(rows)) return [];
  const files = [], days = [];
  let session, invalid = false;
  for (const item of rows) {
    if (!item || item.machine !== machine || typeof item.name !== 'string') continue;
    const { name, body, sent_at } = item;
    if (name.startsWith('prior-')) {
      if (!/^prior-\d{4}-\d\d-\d\d$/.test(name) || body?.date !== name.slice(6)) invalid = true;
      else days.push(body);
      continue;
    }
    const file = { name, body, sent_at };
    if (name === 'session') {
      if (session) invalid = true;
      session = file;
      if (body && Object.hasOwn(body, 'timingTrends')) {
        file.body = { ...body };
        delete file.body.timingTrends;
      }
    }
    files.push(file);
  }
  const s = session?.body;
  if (machine !== 'mac-mini-day' || invalid || !days.length || days.length > 20 ||
      s?.every !== 300 || ![43, 79].includes(s.runs?.due) || !['waiting', 'running', 'ended'].includes(s.state) ||
      typeof s.first !== 'string' || !/^\d{4}-\d\d-\d\dT1[34]:35:00(Z|\+00:00)$/.test(s.first)) return files;
  const asOfDay = s.first.slice(0, 10);
  const calendar = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Chicago', hourCycle: 'h23',
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
  const parts = date => Object.fromEntries(calendar.formatToParts(date).map(p => [p.type, p.value]));
  const first = new Date(s.first);
  if (!Number.isFinite(now) || !Number.isFinite(first.getTime()) || first.toISOString().slice(0, 10) !== asOfDay ||
      [0, 6].includes(first.getUTCDay()) || parts(first).hour !== '08') return files;
  // Ordinals for date labels, independent of client zone and DST.
  const { year, month, day } = parts(now);
  const today = Date.UTC(+year, +month - 1, +day);
  if (Date.parse(asOfDay) > today) return files;
  const eligible = [];
  let previous;
  for (const d of days.sort((a, b) => a.date.localeCompare(b.date))) {
    const date = new Date(d.date);
    if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== d.date ||
        [0, 6].includes(date.getUTCDay()) || d.date >= asOfDay || d.date === previous ||
        Object.keys(d).sort().join() !== 'acknowledged,compute,date,every,mode,prep,private,total' ||
        !['early', 'regular'].includes(d.mode) || d.every !== 300) return files;
    previous = d.date;
    if (today - date < 30 * 86400000) eligible.push(d);
  }
  // The common reader still validates the full schedule and metrics and
  // expires the visible history at Chicago midnight without another read.
  if (eligible.length) session.body = { ...s, timingTrends: { v: 1, asOfDay, days: eligible } };
  return files;
}

/**
 * The page's link to the desk service.
 *   url, key   the Supabase project's address and its publishable key (the key is public by design:
 *              it only says which project, and the database decides what a person may see)
 *   limit      how long one request may take, in milliseconds. It is then given up, and the request is
 *              stopped. A change may still have been made. Left out, a request waits as long as the browser does
 *   fetch, storage, now, crypto   stand-ins for tests
 *
 * WHAT IS ON AN ERROR, for a page that has words of its own:
 *   status      what the service answered: 403. Not there when no whole answer came
 *   said        the service's own words, or '' when it sent none. `message` may be this file's
 *   code        the database's own code for a refusal ('42501', 'P0002'), or '' when it gave none
 *   signedOut   the sign-in is over, and is forgotten in this browser
 *   unreached   the request got no answer: no connection
 *   timedOut    the request was given up after `limit`
 *   unread      an answer began and was cut off
 * After the last two a change may have been made.
 */
export function createDesk({ url, key, limit = 0, fetch = globalThis.fetch?.bind(globalThis), storage = browserStorage(), now = () => Date.now(), crypto = globalThis.crypto }) {
  const base = String(url || '').replace(/\/+$/, '');
  let renewing = null;

  const load = () => {
    try {
      const saved = JSON.parse(storage.getItem(STORE_KEY) || 'null');
      return saved && saved.url === base && saved.access_token && saved.refresh_token && saved.user?.id ? saved : null;
    } catch {
      return null;
    }
  };
  const keep = (answer) => {
    const before = load()?.user.id;
    const session = {
      url: base,
      access_token: answer.access_token,
      refresh_token: answer.refresh_token,
      expires_at: answer.expires_at || Math.floor(now() / 1000) + (answer.expires_in || 3600),
      user: { id: answer.user.id, email: answer.user.email },
    };
    storage.setItem(STORE_KEY, JSON.stringify(session));
    if (before !== session.user.id) sayChanged(); // a renewed session is the same person: nothing to say
    return session;
  };
  const forget = () => {
    const was = load();
    storage.removeItem(STORE_KEY);
    if (was) sayChanged();
  };

  async function call(path, { method = 'GET', body, token, headers = {} } = {}) {
    let response;
    let text = '';
    const given = limit > 0 ? new AbortController() : null;
    const clock = given && setTimeout(() => given.abort(), limit);
    const slow = () => Object.assign(new Error('The service did not answer in time. Try again in a moment.'), { timedOut: true });
    try {
      response = await fetch(`${base}${path}`, {
        ...(given ? { signal: given.signal } : {}),
        method,
        headers: { apikey: key, Authorization: `Bearer ${token || key}`, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...headers },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      try {
        text = await response.text();
      } catch {
        // A refusal is known by its number, with its words or without. An answer is not known without its body.
        if (given?.signal.aborted) throw slow();
        if (response.ok) throw Object.assign(new Error('The answer was cut off. Check the connection and try again.'), { unread: true });
      }
    } catch (error) {
      if (error?.timedOut || error?.unread) throw error;
      if (given?.signal.aborted) throw slow();
      throw Object.assign(new Error('Could not reach the notes service. Check the connection and try again.'), { unreached: true });
    } finally {
      if (clock) clearTimeout(clock);
    }
    let answer = null;
    try { answer = text ? JSON.parse(text) : null; } catch { answer = null; }
    if (!response.ok) {
      const error = new Error(refusal(response.status, answer));
      error.status = response.status;
      error.said = serviceWords(answer);
      error.code = typeof answer?.code === 'string' ? answer.code : '';
      throw error;
    }
    return answer;
  }

  // The saved session, renewed when it is about to run out. Null when nobody is signed in.
  async function session() {
    const saved = load();
    if (!saved) return null;
    return saved.expires_at - EARLY > now() / 1000 ? saved : renew(saved);
  }

  // The session made new with its refresh token, once for all who ask at the same time. Null when it was not.
  function renew(saved) {
    renewing ||= call('/auth/v1/token?grant_type=refresh_token', { method: 'POST', body: { refresh_token: saved.refresh_token } })
      .then(keep, (error) => {
        // A refusal means the session is over. Anything else (no connection, a fault or a limit at the
        // service) leaves it for the next try.
        if (error.status >= 400 && error.status < 500 && error.status !== 429) forget();
        return null;
      })
      .finally(() => { renewing = null; });
    return renewing;
  }

  const over = () => Object.assign(new Error('You are signed out. Sign in again.'), { signedOut: true });
  // Kept, and not renewed this time: the connection or the service failed, and the person is not signed out.
  const notRenewed = () => Object.assign(new Error('The sign-in could not be checked. Check the connection and try again.'), { unreached: true });

  async function signedIn() {
    const current = await session();
    if (!current) throw load() ? notRenewed() : over();
    return current;
  }

  // A call made as the signed-in person. Whether a sign-in has run out is told by this browser's clock, and a
  // clock that is slow makes one that has look good. So a 401 is not the end: the session is renewed once and
  // the same thing asked again. Nothing was done the first time, so a change is not made twice. The sign-in is
  // forgotten when the renewal is refused, or when the new one is not taken either, and the page asks again.
  async function asMe(path, options = {}) {
    const current = await signedIn();
    const ask = async (as) => ({ current: as, answer: await call(path, { ...options, token: as.access_token }) });
    try {
      return await ask(current);
    } catch (error) {
      if (error.status !== 401) throw error;
    }
    const saved = load();
    if (saved?.user.id !== current.user.id) throw over(); // signed out, or as somebody else, in another tab
    const again = saved.access_token === current.access_token ? await renew(saved) : saved; // another call or tab renewed it
    if (!again) throw load() ? notRenewed() : over();
    if (again.user.id !== current.user.id) throw over();
    try {
      return await ask(again);
    } catch (error) {
      if (error.status !== 401) throw error;
      if (load()?.access_token === again.access_token) forget();
      throw over();
    }
  }

  // A call anyone may make: as the signed-in person when there is one, and with the publishable key alone
  // when there is not. A sign-in the service no longer takes is asked once more without it, and is left
  // as it is for the pages that own it: reading what is open to everyone signs nobody out.
  async function asAnyone(path, options = {}) {
    const current = await session();
    try {
      return await call(path, { ...options, token: current?.access_token });
    } catch (error) {
      if (!current || error.status !== 401) throw error;
      return call(path, options);
    }
  }

  return {
    configured: Boolean(base && key),

    /**
     * The signed-in person's token, renewed when it is about to run out, or null when nobody is signed in.
     * For the socket that listens for new runs (src/runs.js), which is told of a renewed one.
     */
    async token() {
      return (await session())?.access_token || null;
    },

    /**
     * Whether a sign-in is kept in this browser. It reads what is saved and asks nobody, so it costs
     * nothing to call. A sign-in that has run out is found out when it is next used.
     */
    signedIn() {
      return load() !== null;
    },

    /** Who is signed in ({ id, email }), or null. Does not go to the network unless the session needs renewing. */
    async who() {
      return (await session())?.user || null;
    },

    /** Sign in with an email and password, then take up any invitation to a desk that is waiting for that email. */
    async signIn(email, password) {
      const answer = await call('/auth/v1/token?grant_type=password', { method: 'POST', body: { email: String(email).trim(), password } });
      const current = keep(answer);
      try {
        await call('/rest/v1/rpc/ss_join', { method: 'POST', body: {}, token: current.access_token });
      } catch {
        // Joining is tried again on the next sign-in. Being signed in does not wait on it.
      }
      return current.user;
    },

    /** The ways to sign in that the service has switched on: { password, google }. Password alone when it cannot be asked. */
    async ways() {
      try {
        const settings = await call('/auth/v1/settings');
        return { password: Boolean(settings?.external?.email), google: Boolean(settings?.external?.google) };
      } catch {
        return { password: true, google: false };
      }
    },

    /**
     * Start a sign-in with Google: the address to send the browser to. Google sends the person back to
     * `returnTo` with a one-time code, which finishGoogle() trades for a session. The code is useless
     * without a secret that stays in this browser (PKCE), so reading the address is not enough to sign in.
     */
    async googleAddress(returnTo) {
      const verifier = urlSafe(crypto.getRandomValues(new Uint8Array(32)));
      const challenge = urlSafe(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
      storage.setItem(GOOGLE_KEY, verifier);
      const query = new URLSearchParams({ provider: 'google', redirect_to: cleanReturn(returnTo), code_challenge: challenge, code_challenge_method: 's256' });
      return `${base}/auth/v1/authorize?${query}`;
    },

    /**
     * Finish a sign-in with Google, given the address the browser came back to. Answers the signed-in
     * person, or null when the address holds nothing of ours (no code, or no sign-in under way here).
     * Throws, in words, when Google or the service refused.
     */
    async finishGoogle(address) {
      const back = readReturn(address);
      const verifier = storage.getItem(GOOGLE_KEY);
      if (!back || !verifier) return null;
      storage.removeItem(GOOGLE_KEY);
      if (back.error) throw new Error(/denied/i.test(back.error) ? 'The Google sign-in was cancelled.' : `Google sign-in did not finish: ${back.error}`);
      const answer = await call('/auth/v1/token?grant_type=pkce', { method: 'POST', body: { auth_code: back.code, code_verifier: verifier } });
      const current = keep(answer);
      try {
        await call('/rest/v1/rpc/ss_join', { method: 'POST', body: {}, token: current.access_token });
      } catch {
        // Joining is tried again on the next sign-in. Being signed in does not wait on it.
      }
      return current.user;
    },

    async signOut() {
      const saved = load();
      forget();
      if (saved) {
        try { await call('/auth/v1/logout?scope=local', { method: 'POST', token: saved.access_token }); } catch { /* the browser has forgotten it either way */ }
      }
    },

    /** The desks the signed-in person is on: [{ id, name, role, displayName }]. */
    async desks() {
      const current = await signedIn();
      const { answer: rows } = await asMe(`/rest/v1/ss_desk_members?select=desk_id,display_name,role,desk:ss_desks(name)&user_id=eq.${current.user.id}&order=added_at.asc`);
      return rows.map((row) => ({ id: row.desk_id, name: row.desk?.name || 'Your desk', role: row.role, displayName: row.display_name }));
    },

    /**
     * What the engine's machine last sent for its control panel: [{ name, body, sent_at }]. The database
     * answers with every file for a person let in, and with none for anyone else (panel/schema.sql).
     */
    async panelFiles(machine) {
      const { answer: rows } = await asMe(`/rest/v1/ss_panel_files?select=machine,name,body,sent_at&machine=eq.${encodeURIComponent(machine)}`);
      return panelSnapshot(rows, machine, now());
    },

    /**
     * What every other machine last sent of its status, its session and its beat, for the line each machine has
     * on the Engine page: [{ machine, name, body, sent_at }]. One request, however many machines there are. The
     * machine whose panel is open (`shown`) is left out: the page holds its files already (`panelFiles`), so no
     * file is asked for twice. The database answers with nothing for a person not let in (panel/schema.sql).
     */
    async panelRow(shown) {
      const { answer: rows } = await asMe(`/rest/v1/ss_panel_files?select=machine,name,body,sent_at&name=in.(status,session,machine)&machine=neq.${encodeURIComponent(shown)}`);
      return Array.isArray(rows) ? rows : [];
    },

    // Only a visible, complete run can identify the engine result behind the reader feed.
    // The publication UUID and engine's own run ID have different formats.
    async publishedRun(provider) {
      const shown = await this.feedRun(provider);
      if (!shown?.run || !shown.shown_at || shown.provider !== provider) return null;
      const filter = new URLSearchParams({
        select: 'run,engine_run,as_of,made_up,symbols', provider: 'eq.' + provider,
        run: 'eq.' + shown.run, state: 'eq.whole',
      });
      const { answer } = await asMe('/rest/v1/ss_feed_runs?' + filter);
      const detail = answer?.length === 1 && answer[0]?.run === shown.run ? answer[0] : null;
      // A replacement between the two reads must not be joined to the previous publication.
      if (!detail) return null;
      return { ...detail, shown_at: shown.shown_at };
    },

    /**
     * One file of the run a provider shows, as the database holds it: { body, sha256, run }, where `body` is
     * the file's text and `run` the run it is of. Null when the database answers with no row: the provider shows nothing, or the one asking
     * may not read it (feeds/schema.sql). It is asked as the signed-in person when there is one, and with the
     * publishable key alone when there is not. The columns are named, so nothing is fetched that is not used.
     */
    async feedFile(provider, name) {
      const rows = await asAnyone(`/rest/v1/ss_feed_files?select=body,sha256,run&provider=eq.${encodeURIComponent(provider)}&name=eq.${encodeURIComponent(name)}`);
      return Array.isArray(rows) && rows.length ? rows[0] : null;
    },

    /**
     * The hash of one file of the run a provider shows, and nothing else of it. Null when the database
     * answers with no row. A page that already holds a file asks this first, and fetches the file's text
     * only when the hash is another: the answer is some 80 bytes, where a file can be hundreds of thousands.
     */
    async feedMark(provider, name) {
      const rows = await asAnyone(`/rest/v1/ss_feed_files?select=sha256&provider=eq.${encodeURIComponent(provider)}&name=eq.${encodeURIComponent(name)}`);
      return Array.isArray(rows) && rows.length && typeof rows[0].sha256 === 'string' ? rows[0].sha256 : null;
    },

    /**
     * The run a provider shows: { provider, run, shown_at }. Null when the database answers with no row: the
     * provider shows nothing, or the one asking may not read it. One small row that changes once a run, read
     * to find out whether the feeds are worth asking for again (src/runs.js). The columns are named here too.
     */
    async feedRun(provider) {
      const rows = await asAnyone(`/rest/v1/ss_feed_providers?select=provider,run,shown_at&provider=eq.${encodeURIComponent(provider)}`);
      return Array.isArray(rows) && rows.length ? rows[0] : null;
    },

    /**
     * Whether a provider shows a run at all, whoever may read it: ss_feed_shown_for (feeds/shown.sql, applied on
     * 13 December 2026 for the watch on the signals shown). It answers anyone the minutes since the run shown was
     * put up, or null when none is shown, and nothing of the run itself. True or false, or null for an answer
     * that is neither. A call that fails throws.
     */
    async runShown(provider) {
      const answer = await asAnyone('/rest/v1/rpc/ss_feed_shown_for', { method: 'POST', body: { p_provider: String(provider || '') } });
      if (answer === null) return false;
      return Number.isInteger(answer) && answer >= 0 ? true : null;
    },

    /**
     * Whether the signed-in person's email is confirmed, as the sign-in service says of them (/auth/v1/user).
     * True or false, or null when nobody is signed in (nothing is asked) or the answer does not say.
     * A call that fails throws.
     */
    async emailConfirmed() {
      if (!(await session())) return null;
      const { answer } = await asMe('/auth/v1/user');
      if (!answer || typeof answer !== 'object' || !('email_confirmed_at' in answer)) return null;
      return typeof answer.email_confirmed_at === 'string' && answer.email_confirmed_at !== '';
    },

    /**
     * The names of every file a run holds, as its status lists them (the run's "files", feeds/schema.sql):
     * ['provider.json', 'grid-SPY.json', ...]. Anyone who may read the run reads the whole list, whichever of
     * its files they may read. Null when the database answers with no row. Only the list is asked for, not a file's text.
     */
    async feedRunFiles(provider, run) {
      const rows = await asAnyone(`/rest/v1/ss_feed_runs?select=run,files&provider=eq.${encodeURIComponent(provider)}&run=eq.${encodeURIComponent(run)}`);
      const row = Array.isArray(rows) && rows.length ? rows[0] : null;
      if (!row || row.run !== run || !row.files || typeof row.files !== 'object' || Array.isArray(row.files)) return null;
      return Object.keys(row.files);
    },

    /**
     * The symbols the run a provider shows holds a file for, as the database stamped them: ['SPY', 'AAPL'].
     * Empty when the provider shows nothing or the one asking may not read it. One small column of the
     * run's files, so that a page offers the symbols the run holds and not only those a list names.
     */
    async feedSymbols(provider) {
      const rows = await asAnyone(`/rest/v1/ss_feed_files?select=symbol&provider=eq.${encodeURIComponent(provider)}&symbol=not.is.null`);
      const found = (Array.isArray(rows) ? rows : []).map((row) => row?.symbol).filter((symbol) => typeof symbol === 'string' && /^[A-Z][A-Z0-9.]{0,9}$/.test(symbol));
      return [...new Set(found)];
    },

    /**
     * What the signed-in person may do at the engine's panel: 'reader', 'sender', or null for nothing.
     * Null too when nobody is signed in, and that asks the service nothing. A page uses it to decide
     * whether to show a way in; the database decides what is read (panel/schema.sql).
     */
    async panelRole() {
      if (!(await session())) return null;
      const { answer } = await asMe('/rest/v1/rpc/ss_panel_role', { method: 'POST', body: {} });
      return answer || null;
    },

    /**
     * The role SignalShopper gave the signed-in person: 'guest', 'team', 'owner', or null for none
     * (access/schema.sql). Null too when nobody is signed in, and that asks the service nothing.
     * A page uses it to decide whether to show the way to the admin page; the database decides what is done.
     */
    async accessRole() {
      if (!(await session())) return null;
      const { answer } = await asMe('/rest/v1/rpc/ss_access_role', { method: 'POST', body: {} });
      return ['guest', 'team', 'owner'].includes(answer) ? answer : null;
    },

    /**
     * Everyone with an account, and every address given something before it signed up. For an owner:
     * anyone else is refused by the database.
     *   [{ email, joined, seen, confirmed, way, role, lastDay, blocked, machine }]
     * joined and seen are times or null, way is how the account signs in ('email', 'google') or null,
     * lastDay is a guest's last day ('2026-12-26') or null, machine says the account is the engine's own.
     */
    async accessPeople() {
      const { answer: rows } = await asMe('/rest/v1/rpc/ss_access_people', { method: 'POST', body: {} });
      return (Array.isArray(rows) ? rows : []).map((row) => ({
        email: String(row.email || ''),
        joined: row.joined || null,
        seen: row.seen || null,
        confirmed: row.confirmed === true,
        way: row.way || null,
        role: ['guest', 'team', 'owner'].includes(row.role) ? row.role : null,
        lastDay: row.last_day || null,
        blocked: row.blocked === true,
        machine: row.panel === 'sender',
      }));
    },

    /**
     * Give a person a role, change it, or take it away (role 'none'). A guest needs a last day,
     * as '2026-12-26'. For an owner, and never on their own account. Answers what the database did,
     * in its words.
     */
    async giveRole({ email, role, lastDay = null, note = '' }) {
      const { answer } = await asMe('/rest/v1/rpc/ss_access_give', {
        method: 'POST',
        body: { p_email: String(email || ''), p_role: String(role || ''), p_until: role === 'guest' ? lastDay : null, p_note: String(note || '') },
      });
      return String(answer || '');
    },

    /** Block an account, or unblock it (blocked: false). A blocked account has no role. For an owner. */
    async blockAccount({ email, blocked = true, note = '' }) {
      const { answer } = await asMe('/rest/v1/rpc/ss_access_block', {
        method: 'POST',
        body: { p_email: String(email || ''), p_blocked: blocked !== false, p_note: String(note || '') },
      });
      return String(answer || '');
    },

    /** The changes owners made, newest first: [{ at, by, who, what, note }]. For an owner. */
    async accessChanges(most = 200) {
      const { answer: rows } = await asMe('/rest/v1/rpc/ss_access_changes_list', { method: 'POST', body: { p_most: most } });
      return (Array.isArray(rows) ? rows : []).map((row) => ({
        at: row.made_at || null,
        by: String(row.by_email || ''),
        who: String(row.who || ''),
        what: String(row.what || ''),
        note: String(row.note || ''),
      }));
    },

    /**
     * What the signed-in person's role and licences open today (access/licences.sql):
     *   { all, signals, by }   all is true for every signal, signals names the ones a single signal licence
     *                          opens, by is 'role', 'licence' or 'nothing'
     * Nothing, and the service is not asked, when nobody is signed in.
     */
    async accessOpens() {
      const nothing = { all: false, signals: [], by: 'nothing' };
      if (!(await session())) return nothing;
      const { answer } = await asMe('/rest/v1/rpc/ss_access_opens', { method: 'POST', body: {} });
      if (!answer || typeof answer !== 'object' || !['role', 'licence'].includes(answer.by)) return nothing;
      return { all: answer.all === true, signals: Array.isArray(answer.signals) ? answer.signals.map(String) : [], by: answer.by };
    },

    /**
     * The same question as accessOpens, for the pages that show signals: { all, signals, by }, or null when
     * the page cannot tell. Null, and the service is not asked, when nobody is signed in. Null too for an
     * answer that is not one of the three ss_access_opens gives, so that only the database's own "nothing"
     * says nothing is open. A call that fails throws, as accessOpens does.
     */
    async readerOpens() {
      if (!(await session())) return null;
      const { answer } = await asMe('/rest/v1/rpc/ss_access_opens', { method: 'POST', body: {} });
      if (!answer || typeof answer !== 'object' || !Array.isArray(answer.signals)) return null;
      const signals = answer.signals.filter((one) => typeof one === 'string' && one);
      if (signals.length !== answer.signals.length) return null;
      if (answer.by === 'role' && answer.all === true && !signals.length) return { all: true, signals, by: 'role' };
      if (answer.by === 'licence' && answer.all === true && !signals.length) return { all: true, signals, by: 'licence' };
      if (answer.by === 'licence' && answer.all === false && signals.length) return { all: false, signals, by: 'licence' };
      if (answer.by === 'nothing' && answer.all === false && !signals.length) return { all: false, signals, by: 'nothing' };
      return null;
    },

    /**
     * Every licence, the ones in force first. For an owner.
     *   [{ id, firm, kind, signal, domain, seats, started, runsTo, endedAt, note, people, atDomain }]
     * kind is 'evaluation', 'single', 'full' or 'firm'. people are the addresses named on it. atDomain
     * are the confirmed accounts at a firm-wide licence's domain.
     */
    async accessLicences() {
      const { answer: rows } = await asMe('/rest/v1/rpc/ss_access_licences', { method: 'POST', body: {} });
      return (Array.isArray(rows) ? rows : []).map((row) => ({
        id: String(row.id || ''),
        firm: String(row.firm || ''),
        kind: ['evaluation', 'single', 'full', 'firm'].includes(row.kind) ? row.kind : '',
        signal: row.signal || null,
        domain: row.domain || null,
        seats: Number.isInteger(row.seats) ? row.seats : null,
        started: row.started || null,
        runsTo: row.runs_to || null,
        endedAt: row.ended_at || null,
        note: String(row.note || ''),
        people: Array.isArray(row.people) ? row.people.map(String) : [],
        atDomain: Array.isArray(row.at_domain) ? row.at_domain.map(String) : [],
      }));
    },

    /** Add a licence (no id) or change one. Answers its id. For an owner. */
    async saveLicence({ id = null, firm, kind, signal = null, domain = null, seats = null, runsTo, note = '' }) {
      const { answer } = await asMe('/rest/v1/rpc/ss_access_licence_save', {
        method: 'POST',
        body: {
          p_id: id || null,
          p_firm: String(firm || ''),
          p_kind: String(kind || ''),
          p_signal: kind === 'single' ? signal : null,
          p_domain: kind === 'firm' ? domain : null,
          p_seats: kind === 'firm' ? null : seats,
          p_runs_to: runsTo || null,
          p_note: String(note || ''),
        },
      });
      return String(answer || '');
    },

    /** End a licence before its day, or start again one that was ended early (ended: false). For an owner. */
    async endLicence({ id, ended = true, note = '' }) {
      const { answer } = await asMe('/rest/v1/rpc/ss_access_licence_end', { method: 'POST', body: { p_id: id, p_ended: ended !== false, p_note: String(note || '') } });
      return String(answer || '');
    },

    /** Put a person on a licence, or take them off (on: false). For an owner. */
    async putOnLicence({ id, email, on = true, note = '' }) {
      const { answer } = await asMe('/rest/v1/rpc/ss_access_licence_put', {
        method: 'POST',
        body: { p_id: id, p_email: String(email || ''), p_on: on !== false, p_note: String(note || '') },
      });
      return String(answer || '');
    },

    /** Hold one reader fixed across session refreshes and account changes in other tabs. */
    async deliveryEmail(reader, action = 'state', data = {}) {
      if (!reader || reader !== load()?.user.id) throw new Error('The signed-in account changed.');
      const { answer } = await asMe('/rest/v1/rpc/ss_delivery_reader', {
        method: 'POST', body: { p_action: action, p_data: { ...data, reader } },
      });
      if (reader !== load()?.user.id) throw new Error('The signed-in account changed.');
      return answer;
    },

    // ---------- the account's own keys (keys/schema.sql) ----------
    // A key comes back whole once, from makeKey or replaceKey, and nothing here keeps it: not this browser's
    // storage, not this object. The database keeps no key whole either, so it is never shown again.

    /** Whether the signed-in account may make a key: it has a role or a licence today. False when nobody is signed in. */
    async mayMakeKey() {
      if (!(await session())) return false;
      const { answer } = await asMe('/rest/v1/rpc/ss_key_may_make', { method: 'POST', body: {} });
      return answer === true;
    },

    /**
     * The signed-in account's keys, alive first, then the latest ended:
     * [{ id, kind, firstLetters, madeAt, usedAt, endedAt, endedHow }]. Never a key and never its hash.
     */
    async myKeys() {
      const { answer: rows } = await asMe('/rest/v1/rpc/ss_keys_mine', { method: 'POST', body: {} });
      return (Array.isArray(rows) ? rows : []).map(keyFromRow);
    },

    /**
     * What the signed-in account's keys were asked for in its last `days` days (UTC), today among them, as the
     * database adds it up by day, key, provider and file: [{ day, keyId, kind, firstLetters, provider, file,
     * requests, bytes, refused: { ended, from_a_page, address, not_covered, no_file } }]. `requests` holds the
     * refused ones too. Every refusal the database gives a column is kept, one it adds later too.
     */
    async myKeyCounts(days = 30) {
      const { answer: rows } = await asMe('/rest/v1/rpc/ss_key_counts_mine', { method: 'POST', body: { p_days: days } });
      return (Array.isArray(rows) ? rows : []).map(countFromRow);
    },

    /**
     * How many requests a day the database says it holds a key of a kind ('program') to: a whole number, or null
     * when it says none. It asks ss_key_day_limit, which keys/day_limit.sql makes; that file is not applied to the
     * real database yet (plan item keys-day-limit). So null is also the answer of a database that has no such
     * function, of one that cannot be reached, and when nobody is signed in: a day's limit is said only on the
     * database's own word, and no answer is no number.
     */
    async keyDayLimit(kind) {
      try {
        const { answer } = await asMe('/rest/v1/rpc/ss_key_day_limit', { method: 'POST', body: { p_kind: kind } });
        return Number.isSafeInteger(answer) && answer >= 1 ? answer : null;
      } catch {
        return null;
      }
    },

    /** Make a key of a kind ('program'). The answer holds the key itself, this once: { id, kind, key, firstLetters, madeAt }. */
    async makeKey(kind) {
      const { answer: rows } = await asMe('/rest/v1/rpc/ss_key_make', { method: 'POST', body: { p_kind: kind } });
      return madeKey(rows);
    },

    /** End the account's alive key of a kind and make a new one in the same moment. The same answer as makeKey. */
    async replaceKey(kind) {
      const { answer: rows } = await asMe('/rest/v1/rpc/ss_key_replace', { method: 'POST', body: { p_kind: kind } });
      return madeKey(rows);
    },

    /** End one of the account's keys: it is refused from the next request. Gives back when it ended. */
    async endKey(id) {
      const { answer } = await asMe('/rest/v1/rpc/ss_key_end', { method: 'POST', body: { p_id: id } });
      return String(answer || '');
    },

    /** Whether the signed-in person is let in to keep deliveries (deliveries/schema.sql). False when nobody is signed in. */
    async mayHaveDeliveries() {
      if (!(await session())) return false;
      const { answer } = await asMe('/rest/v1/rpc/ss_delivery_may', { method: 'POST', body: {} });
      return answer === true;
    },

    /** The signed-in person's deliveries, oldest first: [{ id, signal, symbol, at }]. A symbol of '' is every symbol. */
    async deliveries() {
      const { answer: rows } = await asMe('/rest/v1/ss_deliveries?select=id,signal,symbol,send_at&order=added_at.asc,id.asc');
      return (rows || []).map((row) => ({ id: row.id, signal: row.signal, symbol: row.symbol, at: row.send_at }));
    },

    /** Add a delivery: { signal, symbol, at }. The database files it under the person signed in, whoever the page names. */
    async addDelivery(draft) {
      const problem = deliveryProblem(draft);
      if (problem) throw new Error(problem);
      let rows;
      try {
        ({ answer: rows } = await asMe('/rest/v1/ss_deliveries', {
          method: 'POST', body: { signal: draft.signal, symbol: draft.symbol || '', send_at: draft.at }, headers: { Prefer: 'return=representation' },
        }));
      } catch (error) {
        if (error.status === 409) throw new Error('That delivery is already set.');
        if (error.status === 403) throw new Error('This account is not set up for deliveries.');
        throw error;
      }
      const row = rows[0];
      return { id: row.id, signal: row.signal, symbol: row.symbol, at: row.send_at };
    },

    /** Take a delivery off. It stops from the next one on. */
    async removeDelivery(id) {
      const { answer: rows } = await asMe(`/rest/v1/ss_deliveries?id=eq.${encodeURIComponent(id)}`, { method: 'DELETE', headers: { Prefer: 'return=representation' } });
      if (!rows?.length) throw new Error('That delivery is not yours to remove, or it is already gone.');
    },

    /** A desk's notes on one symbol, as a notes feed, with `mine` listing the ids the signed-in person wrote. */
    async notes(deskId, symbol) {
      const { current, answer: rows } = await asMe(`/rest/v1/ss_desk_notes?select=*&desk_id=eq.${encodeURIComponent(deskId)}&symbol=eq.${encodeURIComponent(symbol)}&order=written_at.desc&limit=200`);
      return { feed: deskFeed(symbol, rows, now()), mine: rows.filter((row) => row.author_id === current.user.id).map((row) => row.id) };
    },

    /** Publish a note to the desk. The database signs it with the person's name on the desk, and the time. */
    async addNote(deskId, symbol, draft) {
      const problem = draftProblem(draft);
      if (problem) throw new Error(problem);
      const row = { desk_id: deskId, symbol, body: draft.text.trim() };
      if ((draft.title || '').trim()) row.title = draft.title.trim();
      if (draft.side) row.side = draft.side;
      const { answer: rows } = await asMe('/rest/v1/ss_desk_notes', { method: 'POST', body: row, headers: { Prefer: 'return=representation' } });
      return deskNoteToFeed(rows[0]);
    },

    /** Take a note down. The database allows it for the note's writer and for the desk's lead. */
    async removeNote(id) {
      const { answer: rows } = await asMe(`/rest/v1/ss_desk_notes?id=eq.${encodeURIComponent(id)}`, { method: 'DELETE', headers: { Prefer: 'return=representation' } });
      if (!rows?.length) throw new Error('That note is not yours to take down, or it is already gone.');
    },
  };
}
