/*  The trial request form's other end: a Cloudflare Worker that takes what the form posts
    (assets/trial-request.js) and mails it to SignalShopper. README.md says how it is deployed.

    POST /trial, JSON:
      { plan, signals, name, email, firm, role, desks, message, page, website }
    Answers { ok: true }, or { error, field } with the words the form shows under that field.

    The address the mail goes to is the secret NOTIFY_TO. It is in no file of this repo and nothing this
    Worker answers ever carries it, so a visitor never learns it. The mail's Reply-To is the visitor's own
    address: answering the mail answers them.

    Settings: wrangler.toml [vars] ALLOWED_ORIGINS (comma-separated; the pages the form is on) and
    NOTIFY_FROM (an address on the domain, which receives nothing); the secret NOTIFY_TO; the send_email
    binding NOTIFY, which needs Cloudflare Email Routing on the zone and NOTIFY_TO verified there.
    With the var DRY_RUN set, the mail is written to the log and not sent: for a test on your own computer.

    This folder's name begins with an underscore so that GitHub Pages leaves it out of the site.            */

const PLANS = {
  evaluation: { name: 'Evaluation', terms: 'free, 30 days, one desk', subject: 'Trial request' },
  single: { name: 'Single signal', terms: '$24,000 a year, per desk', subject: 'Trial request' },
  full: { name: 'Full suite', terms: '$60,000 a year, per desk', subject: 'Trial request' },
  firm: { name: 'Firm-wide', terms: 'quote, several desks at one firm', subject: 'Firm-wide licence' },
};
const SIGNALS = ['Pricing Engine', 'Dealer Gamma', 'Probability Zones', 'Volatility Pack'];
const MAX_BODY = 8000;   // bytes; the form's own limits come to well under this

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin') || '';
    const allowed = (env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);
    const known = allowed.includes(origin);
    const cors = known
      ? { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Methods': 'POST, OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '86400', 'Vary': 'Origin' }
      : { 'Vary': 'Origin' };

    if (new URL(request.url).pathname !== '/trial') return json({ error: 'not found' }, 404, cors);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    if (request.method !== 'POST') return json({ error: 'POST only' }, 405, cors);
    if (!known) return json({ error: 'origin not allowed' }, 403, cors);

    const raw = await request.text();
    if (raw.length > MAX_BODY) return json({ error: 'too long' }, 413, cors);
    let p;
    try { p = JSON.parse(raw); } catch (e) { return json({ error: 'bad json' }, 400, cors); }
    if (!p || typeof p !== 'object' || Array.isArray(p)) return json({ error: 'bad json' }, 400, cors);

    // The form has a field no person sees. Whatever fills it in is told all is well, and nothing is sent.
    if (typeof p.website === 'string' && p.website) return json({ ok: true }, 200, cors);

    const read = reading(p);
    if (read.error) return json({ error: read.error, field: read.field }, 400, cors);

    // Optional: at most a few requests a minute from one address (wrangler.toml says how to turn it on).
    if (env.LIMIT) {
      const { success } = await env.LIMIT.limit({ key: request.headers.get('CF-Connecting-IP') || 'unknown' });
      if (!success) return json({ error: 'too many requests' }, 429, cors);
    }

    try {
      await notify(env, read.request, request);
    } catch (e) {
      // Here the mail is the only record, so a mail that fails is a request that failed, and the form says so.
      console.error('trial request not mailed:', e && e.message);
      return json({ error: 'not sent' }, 502, cors);
    }
    return json({ ok: true }, 200, cors);
  },
};

function json(body, status, headers) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...headers } });
}

/** One line of text: no control characters (so nothing typed can start a new mail header), no runs of spaces. */
function line(value, max) {
  return String(typeof value === 'string' ? value : '').replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}

/** Several lines of text: line breaks kept, other control characters dropped. */
function lines(value, max) {
  return String(typeof value === 'string' ? value : '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f\u2028\u2029]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n').trim().slice(0, max);
}

/** What was posted, cleaned and checked: { request }, or { error, field } in the form's own words. */
function reading(p) {
  const plan = PLANS[p.plan] ? p.plan : '';
  if (!plan) return { error: 'Choose a licence.', field: 'plan' };

  const name = line(p.name, 100);
  if (!name) return { error: 'Your name, please.', field: 'name' };

  const email = line(p.email, 254);
  if (!/^[^\s@<>()[\]\\,;:"]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$/.test(email)) {
    return { error: 'That does not look like an email address.', field: 'email' };
  }

  const firm = line(p.firm, 120);
  if (!firm) return { error: 'The firm your desk is at.', field: 'firm' };

  // Only the four signals we sell, each once, in our order. The full suite is all four whatever was posted.
  const asked = Array.isArray(p.signals) ? p.signals : [];
  let signals = SIGNALS.filter((s) => asked.includes(s));
  if (plan === 'full') signals = SIGNALS.slice();
  if (plan === 'single' && signals.length !== 1) return { error: 'Choose the signal you want.', field: 'signals' };

  const desks = line(p.desks, 4);
  if (desks && !/^\d{1,4}$/.test(desks)) return { error: 'A number of desks, such as 3.', field: 'desks' };

  return { request: { plan, name, email, firm, signals, desks, role: line(p.role, 100), message: lines(p.message, 1000), page: line(p.page, 200) } };
}

/** Mail the request to SignalShopper. Throws if it could not be sent. */
async function notify(env, r, request) {
  const plan = PLANS[r.plan];
  const subject = r.plan === 'firm' ? `${plan.subject}: ${r.firm} (${r.name})` : `${plan.subject}: ${plan.name}, ${r.firm} (${r.name})`;
  const where = request.cf && request.cf.country ? [request.cf.city, request.cf.region, request.cf.country].filter(Boolean).join(', ') : '';
  const rows = [
    ['Licence', `${plan.name} (${plan.terms})`],
    ['Signals', r.signals.length ? r.signals.join(', ') : 'none chosen'],
    ['Name', r.name],
    ['Email', r.email],
    ['Firm', r.firm],
    ['Role', r.role],
    ['Desks', r.plan === 'firm' ? r.desks : ''],
    ['From page', r.page],
    ['Sent from', where],
    ['When', new Date().toISOString().replace('T', ' ').slice(0, 16) + ' UTC'],
  ].filter((row) => row[1]);
  const text = [
    `${plan.subject} from the SignalShopper site.`,
    '',
    ...rows.map(([label, value]) => `${(label + ':').padEnd(11)} ${value}`),
    '',
    r.message ? `Their note:\n${r.message}` : 'They left no note.',
    '',
    `Reply to this mail to answer ${r.name} directly.`,
    '',
  ].join('\n');

  if (env.DRY_RUN) {
    console.log(`DRY_RUN, not sent.\nSubject: ${subject}\nReply-To: ${r.email}\n\n${text}`);
    return;
  }
  if (!env.NOTIFY || !env.NOTIFY_TO || !env.NOTIFY_FROM) throw new Error('mail is not set up: NOTIFY, NOTIFY_TO or NOTIFY_FROM is missing');

  const { EmailMessage } = await import('cloudflare:email');   // loaded here, so the rest runs where this module is not found
  const mime = [
    `From: SignalShopper site <${env.NOTIFY_FROM}>`,
    `To: <${env.NOTIFY_TO}>`,
    `Reply-To: <${r.email}>`,
    `Subject: ${headerWords(subject)}`,
    `Message-ID: <${crypto.randomUUID()}@${env.NOTIFY_FROM.split('@')[1]}>`,
    `Date: ${new Date().toUTCString().replace('GMT', '+0000')}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=utf-8',
    'Content-Transfer-Encoding: base64',
    '',
    base64(new TextEncoder().encode(text)).replace(/(.{76})/g, '$1\r\n'),
    '',
  ].join('\r\n');
  await env.NOTIFY.send(new EmailMessage(env.NOTIFY_FROM, env.NOTIFY_TO, mime));
}

function base64(bytes) {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}

/** A mail header's words. Plain letters go as they are; anything else (an accent, a dash) goes in the
    encoded form a header needs, in pieces short enough for one line each, no letter cut in two. */
function headerWords(text) {
  if (/^[\x20-\x7e]*$/.test(text)) return text;
  const enc = new TextEncoder();
  const pieces = [];
  let piece = '';
  for (const ch of text) {
    if (enc.encode(piece + ch).length > 45) { pieces.push(piece); piece = ''; }
    piece += ch;
  }
  if (piece) pieces.push(piece);
  return pieces.map((part) => `=?UTF-8?B?${base64(enc.encode(part))}?=`).join('\r\n ');
}
