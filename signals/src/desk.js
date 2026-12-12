// A desk's own notes: what the people on one subscriber's desk write about a symbol, for that desk alone.
// They are kept in SignalShopper's Supabase project, behind sign-in, and the database lets a person read
// and write only the notes of a desk they are on (desk/schema.sql). This file is the page's side of that:
// sign in, stay signed in, and read, write and take down notes. It talks to Supabase with plain fetch, so
// the front end still has nothing to install.

import { NOTES_FORMAT } from './feed.js';

const STORE_KEY = 'signalshopper.desk';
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

/** The words of a refusal from Supabase, whichever of its services wrote it. */
function refusal(status, body) {
  const said = body && (body.msg || body.error_description || body.message || (typeof body.error === 'string' ? body.error : ''));
  if (body?.error_code === 'invalid_credentials' || said === 'Invalid login credentials') return 'That email and password do not match an account.';
  if (said === 'You are not a member of this desk.') return 'This account is not on that desk.';
  if (String(body?.error_code || '').startsWith('flow_state')) return 'That Google sign-in ran out before it finished. Try it again.';
  if (status === 401 || status === 403) return said || 'You are signed out. Sign in again.';
  if (status === 429) return 'Too many tries. Wait a minute and try again.';
  return said || `The notes service answered ${status}.`;
}

/**
 * The page's link to the desk service.
 *   url, key   the Supabase project's address and its publishable key (the key is public by design:
 *              it only says which project, and the database decides what a person may see)
 *   fetch, storage, now, crypto   stand-ins for tests
 */
export function createDesk({ url, key, fetch = globalThis.fetch?.bind(globalThis), storage = browserStorage(), now = () => Date.now(), crypto = globalThis.crypto }) {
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
    const session = {
      url: base,
      access_token: answer.access_token,
      refresh_token: answer.refresh_token,
      expires_at: answer.expires_at || Math.floor(now() / 1000) + (answer.expires_in || 3600),
      user: { id: answer.user.id, email: answer.user.email },
    };
    storage.setItem(STORE_KEY, JSON.stringify(session));
    return session;
  };
  const forget = () => storage.removeItem(STORE_KEY);

  async function call(path, { method = 'GET', body, token, headers = {} } = {}) {
    let response;
    try {
      response = await fetch(`${base}${path}`, {
        method,
        headers: { apikey: key, Authorization: `Bearer ${token || key}`, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...headers },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch {
      throw new Error('Could not reach the notes service. Check the connection and try again.');
    }
    const text = await response.text();
    let answer = null;
    try { answer = text ? JSON.parse(text) : null; } catch { answer = null; }
    if (!response.ok) {
      const error = new Error(refusal(response.status, answer));
      error.status = response.status;
      throw error;
    }
    return answer;
  }

  // The saved session, renewed when it is about to run out. Null when nobody is signed in.
  async function session() {
    const saved = load();
    if (!saved) return null;
    if (saved.expires_at - EARLY > now() / 1000) return saved;
    renewing ||= call('/auth/v1/token?grant_type=refresh_token', { method: 'POST', body: { refresh_token: saved.refresh_token } })
      .then(keep, (error) => {
        // A refusal means the session is over. Anything else (no connection) leaves it for the next try.
        if (error.status) forget();
        return null;
      })
      .finally(() => { renewing = null; });
    return renewing;
  }

  async function signedIn() {
    const current = await session();
    if (!current) throw Object.assign(new Error('You are signed out. Sign in again.'), { signedOut: true });
    return current;
  }

  // A call made as the signed-in person. A session the service no longer takes is forgotten, so the page asks again.
  async function asMe(path, options = {}) {
    const current = await signedIn();
    try {
      return { current, answer: await call(path, { ...options, token: current.access_token }) };
    } catch (error) {
      if (error.status === 401) {
        forget();
        throw Object.assign(new Error('You are signed out. Sign in again.'), { signedOut: true });
      }
      throw error;
    }
  }

  return {
    configured: Boolean(base && key),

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
      const { answer: rows } = await asMe(`/rest/v1/ss_panel_files?select=name,body,sent_at&machine=eq.${encodeURIComponent(machine)}`);
      return rows || [];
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
