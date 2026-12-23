// How a view on another site's page reads a provider held in the database, with the account's page key.
//
//   <script type="module" src="https://YOUR-SITE/src/embed.js"></script>
//   <signal-heatmap provider="acme" symbol="SPY" page-key="sspage_…"></signal-heatmap>
//
// The key is given in the snippet's `page-key` attribute. For a provider held in the database alone ("live": "only"
// in the provider list), the view then asks the gate for each file it shows:
//
//   GET <the gate's address>/v1/<provider>/<file's name>    SignalShopper-Page-Key: sspage_…
//
// as the gate's README says (signalshopper-site/_keys-gate/README.md in the workspace, "For the next pieces").
// The key goes in that header and never in an address. The browser adds the page's web address (Origin) itself,
// and the database answers only for the addresses the key lists. No cookie and no referrer are sent with it.
// The gate answers with the file, or with a refusal: its status and { "reason": "<code>" }. Each request is
// counted for the key's account, refusals too, and nothing of the visitor is kept.
//
// A provider whose files are public, a sample or one marked "live": true, is read from its files as before, and its
// key is sent nowhere: those files are anybody's, so a key would only be counted, and refused in silence. A view with
// no `page-key` is as it was. The gate's address is the one setting of gate-config.js. A view's `gate` attribute is
// heard only on a page of this very computer naming a gate on it, for a test page. A key is sent only to an https:
// address, or to this very computer.
//
// The gate is asked no more than an answer can change. After a refusal that asking again would not change (the key
// is not one, is ended, is a program's, is not for this address or does not cover the file), this view does not ask
// the gate again until the page is loaded again, whatever the view's own clock. After "too often", not before the
// gate's Retry-After has passed. After a refusal the page cannot use, such as a provider the gate does not offer,
// first after 30 seconds and then after twice as long each time, up to a day. A request the gate has not answered in
// GATE_WAIT_MS is ended.

import { GATE } from './gate-config.js';

/** The gate's header for a page's key. */
export const PAGE_HEADER = 'SignalShopper-Page-Key';

/** How long a view waits for the gate: the gate gives the database 10 seconds (worker.js, ASK_FOR). */
export const GATE_WAIT_MS = 12000;

const HERE = ['127.0.0.1', 'localhost', '[::1]'];

// The gate's reasons, as the gate's README gives them. LASTING: asking again would not change the answer.
// AGAIN: it would, once the gate's Retry-After has passed. Any other refusal is one the page cannot use.
const LASTING = ['no-key', 'wrong-key', 'ended', 'from-a-page', 'address', 'not-covered'];
const AGAIN = ['over-the-limit', 'over-the-day'];

/** The shortest and longest waits before the gate is asked again: 30 seconds, a view's own pace for a held feed, and a day. */
export const GATE_AGAIN_MIN_MS = 30000;
export const GATE_AGAIN_MAX_MS = 86400000;

const between = (ms) => Math.min(GATE_AGAIN_MAX_MS, Math.max(GATE_AGAIN_MIN_MS, ms));

/** Whether a page at `where` (a location) is on this very computer. */
function onThisComputer(where) {
  return Boolean(where) && HERE.includes(where.hostname);
}

/**
 * The gate's address as an origin a key may be sent to, or '' for none: an https: address with no path, no
 * query and no name or password in it, or an http: one on this very computer, for a test page.
 */
export function gateAddress(text) {
  if (typeof text !== 'string' || !text.trim()) return '';
  let url;
  try {
    url = new URL(text.trim());
  } catch {
    return '';
  }
  if (url.username || url.password || url.search || url.hash || url.pathname !== '/') return '';
  if (url.protocol === 'https:' || (url.protocol === 'http:' && HERE.includes(url.hostname))) return url.origin;
  return '';
}

/**
 * How a view reads its provider through the gate, for the loaders of feed.js, in the shape src/source.js's
 * liveFor gives: { provider, only, gate, read, refused, wait }. `read(provider, name)` answers { body } with the
 * file's text, null when the gate says the run holds no such file, and {} for anything else; then `refused`
 * says why: { status, reason, wait }, `wait` being the gate's Retry-After in seconds, or null.
 * Undefined for a view with no `page-key`, and for a provider that is not held in the database.
 */
export function gateFor(provider, element, {
  config = GATE,
  fetch: send = (...asked) => globalThis.fetch(...asked),
  here = globalThis.location,
  clock = () => Date.now(),
  waitMs = GATE_WAIT_MS,
} = {}) {
  const key = element?.getAttribute?.('page-key')?.trim();
  if (!key || !provider || provider.live !== 'only' || provider.custom || typeof provider.id !== 'string') return undefined;
  const base = gateBase(element.getAttribute('gate'), config, here);
  // What the gate said last that holds the next ask back: lasting, or until a time. Kept by this view alone.
  let hold = { lasting: false, until: 0, refused: null };
  let unread = 0; // refusals in a row the page could not use
  const live = {
    provider: provider.id,
    only: true,
    gate: true,
    refused: null,
    wait: waitMs,
    async read(id, name) {
      const now = clock();
      if (hold.lasting || now < hold.until) {
        // Not asked: the view is told what the gate said, with what is left of its wait.
        live.refused = hold.lasting ? hold.refused
          : { ...hold.refused, wait: hold.refused.wait === null ? null : Math.ceil((hold.until - now) / 1000) };
        return {};
      }
      live.refused = null;
      if (!base) return {};
      const stop = new AbortController();
      const timer = setTimeout(() => stop.abort(), waitMs);
      try {
        let answer;
        try {
          answer = await send(`${base}/v1/${encodeURIComponent(id)}/${encodeURIComponent(name)}`, {
            headers: { [PAGE_HEADER]: key },
            cache: 'no-store',
            credentials: 'omit',
            referrerPolicy: 'no-referrer',
            redirect: 'error',
            signal: stop.signal,
          });
        } catch {
          return {};
        }
        if (answer.status === 200) {
          try {
            const body = await answer.text();
            unread = 0;
            return { body };
          } catch {
            return {};
          }
        }
        let reason = null;
        try {
          const said = await answer.json();
          if (typeof said?.reason === 'string') reason = said.reason;
        } catch {
          // A refusal the page cannot read is a failure like any other.
        }
        if (answer.status === 404 && reason === 'no-file') {
          unread = 0;
          return null;
        }
        const wait = Number.parseInt(answer.headers?.get?.('Retry-After') ?? '', 10);
        const refused = { status: answer.status, reason, wait: Number.isFinite(wait) && wait > 0 ? wait : null };
        live.refused = refused;
        if (LASTING.includes(reason)) hold = { lasting: true, until: 0, refused };
        else if (AGAIN.includes(reason)) hold = { lasting: false, until: now + between((refused.wait ?? 0) * 1000), refused };
        else if (answer.status >= 400 && answer.status < 500) {
          // A provider the gate does not offer, a request it says is wrong, a reason the page does not know.
          unread += 1;
          hold = { lasting: false, until: now + between(GATE_AGAIN_MIN_MS * 2 ** Math.min(unread - 1, 12)), refused: { ...refused, wait: null } };
        }
        return {};
      } finally {
        clearTimeout(timer);
      }
    },
  };
  return live;
}

/**
 * The gate's address for a view: the setting's, or the view's own `gate` attribute when both the page and the gate
 * it names are on this very computer, for a test page. Anywhere else the attribute is not heard.
 */
function gateBase(asked, config, here) {
  if (asked) {
    const local = gateAddress(asked);
    if (local && onThisComputer(here) && HERE.includes(new URL(local).hostname)) return local;
  }
  return gateAddress(config?.url || '');
}
