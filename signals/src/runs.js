// Told when a provider shows a new run, and not asking for it (step 5.1 of to-dos/live-site.md).
//
// A provider whose feeds are held in the database has one small row there, in ss_feed_providers, that
// changes once a run (feeds/README.md). This listens for that change over one WebSocket a page, by
// Supabase Realtime's protocol, written out by hand: the front end has no dependencies.
//
// It only ever adds. A view goes on asking after its feed's "refreshSeconds" whenever nothing is being
// pushed: no socket in this browser, a socket that will not open, one that closed, or one that has gone
// quiet. A failure here is never shown to a reader. It is tried again with a growing wait.
//
// A feed need not give "refreshSeconds". So while nothing is pushed for a provider, its one small row is
// read once a minute (ASK_MS), and the views are told when the run is another. A page then shows a new
// run within a minute whether or not the database pushes changes.
//
// The protocol is as Supabase's Realtime guides gave it on 11 December 2026 (Protocol, Postgres
// Changes): version 2.0.0, where a message is the list [join_ref, ref, topic, event, payload].
// Runs in the browser and in Node, where the tests hand it a made-up socket.

/** A heartbeat goes this often. The service wants one at least every 25 seconds. */
export const BEAT_MS = 20000;
/** How long a new socket has to open, be joined and be told the database is listened to. */
export const JOIN_MS = 10000;
/** The wait before each new try, in turn. The last one is kept to. A quarter more is added at random, so every reader does not come back at once. */
export const RETRY_MS = [1000, 2000, 5000, 10000, 30000, 60000];
/** A page that has been out of sight this long lets its socket go. It is opened again when the page is seen. */
export const HIDDEN_MS = 30000;
/** While changes are pushed, the row is still read this often: a run that is taken down is not pushed to those who can no longer read it. */
export const CHECK_MS = 300000;

/** While nothing is pushed for a provider, its row is read this often, so a page that is not told still shows a new run. */
export const ASK_MS = 60000;

const TOPIC = 'realtime:ss-feed-';
const COLUMNS = ['provider', 'run', 'shown_at'];

/**
 * The page's ear for new runs.
 *   url, key    the Supabase project's address and its publishable key (src/desk-config.js)
 *   token()     the signed-in person's token, or null: asked at every heartbeat, so a renewed one reaches the socket
 *   row(id)     the provider's row as the database gives it now, { run }, or null when it gives none
 *   WebSocket   the browser's. Without one nothing is pushed, and nothing here asks anything
 *   page        { hidden(), listen(tell) }: whether the page is out of sight, and tell('hidden' | 'seen' | 'left') when that changes
 *   timers, now, random   stand-ins for tests
 *
 * follow(provider, told, alive) has told() called once each time the provider shows another run. It answers
 * { stop(), on() }. `alive`, when given, is asked now and then: a listener that says no is let go.
 * pushed(provider) says whether changes for it are being pushed at this moment.
 */
export function createRuns({
  url, key, token = async () => null, row = async () => null, WebSocket,
  page = { hidden: () => false, listen() {} },
  timers = { set: (run, wait) => setTimeout(run, wait), clear: (timer) => clearTimeout(timer) },
  now = () => Date.now(), random = Math.random,
} = {}) {
  const base = String(url || '').replace(/\/+$/, '');
  const address = base && key && WebSocket ? `${base.replace(/^http/, 'ws')}/realtime/v1/websocket?apikey=${encodeURIComponent(key)}&vsn=2.0.0` : '';
  const followed = new Map(); // provider → { listeners, known, seq, state, joined, checked }
  let socket = null;
  let open = false; // the socket is open
  let ready = false; // and it is known who is listening
  let sent = null; // the token the socket was joined with, or null for the publishable key alone
  let ref = 0;
  let awaited = null; // the heartbeat that has not been answered yet
  let beat = 0;
  let settle = 0;
  let retry = 0;
  let hide = 0;
  let ask = 0;
  let tries = 0;
  let left = false; // the page is being put away

  const wanted = () => Boolean(address) && followed.size > 0 && !left;
  const stopTimer = (timer) => { if (timer) timers.clear(timer); return 0; };

  function send(frame) {
    try {
      socket.send(JSON.stringify(frame));
    } catch {
      lost();
    }
  }

  // Let the socket go, quietly. Every view is back to asking from this moment.
  function drop() {
    const was = socket;
    socket = null;
    open = false;
    ready = false;
    awaited = null;
    beat = stopTimer(beat);
    settle = stopTimer(settle);
    for (const entry of followed.values()) entry.state = 'out';
    if (!was) return;
    was.onopen = null;
    was.onmessage = null;
    was.onclose = null;
    was.onerror = null;
    try { was.close(); } catch { /* it is gone either way */ }
  }

  function again() {
    if (retry || !wanted() || page.hidden()) return;
    const wait = RETRY_MS[Math.min(tries, RETRY_MS.length - 1)];
    tries += 1;
    retry = timers.set(() => { retry = 0; connect(); }, Math.round(wait * (1 + random() * 0.25)));
  }

  function lost() {
    drop();
    again();
  }

  // Nothing is held to that has not settled: a socket that does not open, a join that is not answered,
  // a database that is not listened to.
  function settleBy() {
    settle = stopTimer(settle);
    settle = timers.set(() => {
      settle = 0;
      if ([...followed.values()].some((entry) => entry.state !== 'in')) lost();
    }, JOIN_MS);
  }

  function connect() {
    if (socket || !wanted() || page.hidden()) return;
    retry = stopTimer(retry);
    let mine;
    try {
      mine = new WebSocket(address);
    } catch {
      return again();
    }
    socket = mine;
    settleBy();
    mine.onopen = () => {
      if (socket !== mine) return;
      open = true;
      beat = timers.set(pulse, BEAT_MS);
      enter(mine);
    };
    mine.onmessage = (event) => { if (socket === mine) hear(event?.data); };
    mine.onclose = () => { if (socket === mine) lost(); };
    mine.onerror = () => { if (socket === mine) lost(); };
  }

  async function who() {
    try {
      return (await token()) || null;
    } catch {
      return null;
    }
  }

  async function enter(mine) {
    const held = await who();
    if (socket !== mine || !open) return;
    sent = held;
    ready = true;
    for (const [provider, entry] of followed) join(provider, entry);
  }

  function join(provider, entry) {
    entry.joined = String(++ref);
    entry.state = 'joining';
    settleBy();
    send([entry.joined, entry.joined, `${TOPIC}${provider}`, 'phx_join', {
      config: {
        broadcast: { ack: false, self: false },
        presence: { enabled: false },
        // The columns are named, as everywhere this table is read: two of its columns are kept back.
        postgres_changes: [{ event: '*', schema: 'public', table: 'ss_feed_providers', filter: `provider=eq.${provider}`, select: COLUMNS }],
        private: false,
      },
      // With no token the service takes the publishable key the socket was opened with.
      ...(sent ? { access_token: sent } : {}),
    }]);
  }

  function hear(data) {
    if (typeof data !== 'string') return;
    let frame;
    try {
      frame = JSON.parse(data);
    } catch {
      return;
    }
    if (!Array.isArray(frame) || frame.length < 5) return;
    const [, answers, topic, event, payload] = frame;
    if (topic === 'phoenix') {
      if (event === 'phx_reply' && answers === awaited) awaited = null;
      return;
    }
    if (typeof topic !== 'string' || !topic.startsWith(TOPIC)) return;
    const provider = topic.slice(TOPIC.length);
    const entry = followed.get(provider);
    if (!entry || entry.state === 'out') return;

    if (event === 'phx_reply') {
      if (answers !== entry.joined) return;
      if (payload?.status !== 'ok') lost(); // the join was refused
      else if (entry.state === 'joining') entry.state = 'joined';
    } else if (event === 'system') {
      if (payload?.status === 'ok' && payload?.extension === 'postgres_changes') {
        if (entry.state === 'in') return;
        entry.state = 'in';
        tries = 0;
        if ([...followed.values()].every((one) => one.state === 'in')) settle = stopTimer(settle);
        check(provider); // a run shown while nothing was listening
      } else if (payload?.status === 'error') {
        lost(); // the database is not listened to: the table is not published, or the one asking may not
      }
    } else if (event === 'postgres_changes') {
      if (entry.state !== 'in') return;
      const change = payload?.data;
      if (Array.isArray(change?.errors) && change.errors.length) return lost();
      if (page.hidden()) return; // nothing is loaded out of sight: the row is read when the page is seen again
      entry.seq += 1;
      if (change?.type !== 'DELETE' && typeof change?.record?.run === 'string') saw(entry, change.record.run, true);
      else check(provider);
    } else if (event === 'phx_close' || event === 'phx_error') {
      lost();
    }
  }

  // The run a provider shows, as just learnt. The first one read is the one the page loaded with.
  function saw(entry, run, pushed) {
    if (run === entry.known) return;
    const first = entry.known === undefined;
    entry.known = run;
    if (first && !pushed) return;
    for (const one of [...entry.listeners]) {
      try { one.told(); } catch { /* one view's trouble is not the next one's */ }
    }
  }

  // The clock for a provider nothing is pushed for: its row is read once in a while. One timer for the page.
  function asking() {
    if (ask || !followed.size || left) return;
    ask = timers.set(() => {
      ask = 0;
      if (!page.hidden()) {
        // A row read a moment ago for another reason is not read again at once. Half the wait is a moment.
        for (const [provider, entry] of followed) if (entry.state !== 'in' && now() - entry.checked >= ASK_MS / 2) check(provider);
      }
      asking();
    }, ASK_MS);
  }

  // Read the row, and tell the views if the run is another. An answer that a pushed change has overtaken is dropped.
  function check(provider) {
    const entry = followed.get(provider);
    if (!entry || page.hidden()) return;
    const seq = entry.seq;
    entry.checked = now();
    Promise.resolve().then(() => row(provider)).then((held) => {
      if (followed.get(provider) !== entry || entry.seq !== seq || page.hidden()) return;
      saw(entry, typeof held?.run === 'string' ? held.run : null, false);
    }, () => { /* not read this time: the next change or check reads it */ });
  }

  function unfollow(provider, one) {
    const entry = followed.get(provider);
    if (!entry || !entry.listeners.delete(one) || entry.listeners.size) return;
    followed.delete(provider);
    if (socket && ready && entry.state !== 'out') send([entry.joined, String(++ref), `${TOPIC}${provider}`, 'phx_leave', {}]);
    if (followed.size) return;
    retry = stopTimer(retry);
    ask = stopTimer(ask);
    drop();
  }

  function pulse() {
    beat = 0;
    for (const [provider, entry] of [...followed]) {
      for (const one of [...entry.listeners]) if (one.alive && !one.alive()) unfollow(provider, one);
    }
    if (!socket) return;
    if (awaited) return lost(); // the last heartbeat was never answered: the socket has gone quiet
    awaited = String(++ref);
    send([null, awaited, 'phoenix', 'heartbeat', {}]);
    if (!socket) return;
    const mine = socket;
    beat = timers.set(pulse, BEAT_MS);
    if (!page.hidden()) {
      for (const [provider, entry] of followed) if (entry.state === 'in' && now() - entry.checked >= CHECK_MS) check(provider);
    }
    who().then((held) => {
      if (socket !== mine || !ready || held === sent) return;
      if (held && sent) {
        // The sign-in was renewed: the socket is given the new token, and stays.
        sent = held;
        for (const [provider, entry] of followed) {
          if (entry.state !== 'out') send([entry.joined, String(++ref), `${TOPIC}${provider}`, 'access_token', { access_token: held }]);
        }
      } else {
        // Signed in, or signed out: join again as who the reader now is.
        drop();
        connect();
      }
    });
  }

  page.listen((what) => {
    if (what === 'left') {
      left = true;
      hide = stopTimer(hide);
      retry = stopTimer(retry);
      ask = stopTimer(ask);
      drop();
    } else if (what === 'hidden') {
      if (!hide) {
        hide = timers.set(() => {
          hide = 0;
          if (!page.hidden()) return;
          retry = stopTimer(retry);
          drop();
        }, HIDDEN_MS);
      }
    } else if (what === 'seen') {
      left = false;
      hide = stopTimer(hide);
      tries = 0;
      if (socket) {
        for (const [provider, entry] of followed) if (entry.state === 'in' || entry.known === undefined) check(provider);
      } else {
        retry = stopTimer(retry);
        connect();
      }
      // What was not pushed while the page was out of sight is asked for now, and the clock goes on.
      for (const [provider, entry] of followed) if (entry.state !== 'in' && entry.known !== undefined && now() - entry.checked >= ASK_MS) check(provider);
      asking();
    }
  });

  return {
    follow(provider, told, alive) {
      if (!address) return { stop() {}, on: () => false };
      let entry = followed.get(provider);
      const one = { told, alive };
      if (entry) {
        entry.listeners.add(one);
      } else {
        entry = { listeners: new Set([one]), known: undefined, seq: 0, state: 'out', joined: null, checked: 0 };
        followed.set(provider, entry);
        check(provider); // the run the page is loading with
        asking();
        if (socket && ready) join(provider, entry);
        else if (!retry) connect(); // a try that is waiting its turn keeps its wait
      }
      return {
        stop: () => unfollow(provider, one),
        on: () => followed.get(provider) === entry && entry.listeners.has(one),
      };
    },
    pushed(provider) {
      return followed.get(provider)?.state === 'in';
    },
  };
}
