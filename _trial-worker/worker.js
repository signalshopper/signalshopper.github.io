/*  The request form's other end: a Cloudflare Worker that takes what the form posts
    (assets/trial-request.js) and mails it to SignalShopper. README.md says how it is deployed.

    POST /request, JSON. Every licence sends:
      { form, plan, signals, name, email, firm, role, desks, message, page, from, landed, zone, lang, screen, website }
    The free plan (plan "evaluation") also sends what it asks about the person, the firm, what they trade
    and how they would use the signals:
      { phone, profile, firmSite, firmKind, aum, people, based, trades, symbols, horizon, uses, delivery, today, start, heard }
    Answers { ok: true, took: 2 }, or { error, field } with the words the form shows under that field.

    POST /trial is the same door under its first name. A page a browser still holds from before posts
    there, with the short list of answers, and is taken as it always was.

    The mail says what was typed, and then what the request itself shows: whether the address is at a
    free mail service, whether it matches the firm's site, the page the person came from, and the
    country and network Cloudflare saw the request come from. The form tells the person that this is noted.

    The address the mail goes to is the secret NOTIFY_TO. It is in no file of this repo and nothing this
    Worker answers ever carries it, so a visitor never learns it. The mail's Reply-To is the visitor's own
    address: answering the mail answers them.

    Settings: wrangler.toml [vars] ALLOWED_ORIGINS (comma-separated; the pages the form is on) and
    NOTIFY_FROM (an address on the domain, which receives nothing); the secret NOTIFY_TO; the send_email
    binding NOTIFY, which needs Cloudflare Email Routing on the zone and NOTIFY_TO verified there.
    With the var DRY_RUN set, the mail is written to the log and not sent: for a test on your own computer.
    The rate limit binding LIMIT, also in wrangler.toml: so many requests a minute from one address, and
    no more. A Worker without the binding has no such limit.

    This folder's name begins with an underscore so that GitHub Pages leaves it out of the site.            */

const PLANS = {
  evaluation: { name: 'Free plan', terms: 'free, 30 days, one desk', subject: 'Free plan request' },
  single: { name: 'Single signal', terms: '$24,000 a year, per desk', subject: 'Licence request' },
  full: { name: 'Full suite', terms: '$60,000 a year, per desk', subject: 'Licence request' },
  firm: { name: 'Firm-wide', terms: 'quote, several desks at one firm', subject: 'Firm-wide licence' },
};
const SIGNALS = ['Pricing Engine', 'Dealer Gamma', 'Probability Zones', 'Volatility Pack'];
// What the free plan offers to choose from, as the form has them. No other answer is taken.
const CHOICES = {
  firmKind: ['Registered investment adviser', 'Hedge fund', 'Proprietary trading firm', 'Family office', 'Asset manager',
    'Bank or broker-dealer', 'Trading my own account', 'Other'],
  aum: ['Under $50 million', '$50 to $250 million', '$250 million to $1 billion', '$1 to $10 billion', 'Over $10 billion', 'Does not apply'],
  people: ['Just me', '2 to 5', '6 to 20', 'More than 20'],
  trades: ['Options', 'Stocks and ETFs', 'Futures', 'Volatility products', 'Crypto'],
  horizon: ['Within the day', 'A few days', 'Weeks', 'Months or longer'],
  uses: ['Find trades', 'Check our own models', 'Manage risk and hedges', 'Research and back-tests', 'Reports for clients'],
  delivery: ['On this site', 'By API', 'As files', 'By email'],
  start: ['Now', 'Within a month', 'Within three months', 'Just looking for now'],
};
// Mail services anyone can have an address at. An address at one of them says nothing about the firm.
const FREE_MAIL = ['gmail.com', 'googlemail.com', 'yahoo.com', 'ymail.com', 'outlook.com', 'hotmail.com', 'live.com', 'msn.com',
  'icloud.com', 'me.com', 'mac.com', 'aol.com', 'proton.me', 'protonmail.com', 'gmx.com', 'mail.com', 'yandex.com', 'zoho.com'];
const PATHS = ['/request', '/trial'];
const MAX_BODY = 16000;   // bytes; the form's own limits come to well under this

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin') || '';
    const allowed = (env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);
    const known = allowed.includes(origin);
    const cors = known
      ? { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Methods': 'POST, OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '86400', 'Vary': 'Origin' }
      : { 'Vary': 'Origin' };

    if (!PATHS.includes(new URL(request.url).pathname)) return json({ error: 'not found' }, 404, cors);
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

    // At most so many requests a minute from one address (wrangler.toml has the figure and the binding).
    // It is asked here, after every check above, so only a request that would be mailed uses one up: a
    // person who is told to mend a field is not counted for it. One over the limit is mailed to nobody.
    if (env.LIMIT) {
      const { success } = await env.LIMIT.limit({ key: request.headers.get('CF-Connecting-IP') || 'unknown' });
      if (!success) return json({ error: 'too many requests' }, 429, cors);
    }

    try {
      await notify(env, read.request, request);
    } catch (e) {
      // Here the mail is the only record, so a mail that fails is a request that failed, and the form says so.
      console.error('request not mailed:', e && e.message);
      return json({ error: 'not sent' }, 502, cors);
    }
    return json({ ok: true, took: 2 }, 200, cors);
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

/** A page's address without what follows a "?" or a "#": that part can hold what was meant for one page alone. */
function path(value, max) {
  return line(value, 2000).split(/[?#]/)[0].slice(0, max);
}

/** What was posted, cleaned and checked: { request }, or { error, field } in the form's own words. */
function reading(p) {
  // The list's own names only: "constructor" and the like are on every object, and are no licence.
  const plan = typeof p.plan === 'string' && Object.hasOwn(PLANS, p.plan) ? p.plan : '';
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

  const role = line(p.role, 100);
  const request = { plan, name, email, firm, signals, desks, role, message: lines(p.message, 1000), page: path(p.page, 200),
    from: path(p.from, 200), landed: path(p.landed, 200), zone: line(p.zone, 60), lang: line(p.lang, 20), screen: line(p.screen, 30) };
  if (plan !== 'evaluation') return { request };

  // The free plan. One of a list, or '' for anything else. Several of a list, each once, in our order.
  const one = (key) => (CHOICES[key].includes(p[key]) ? p[key] : '');
  const some = (key) => CHOICES[key].filter((name) => Array.isArray(p[key]) && p[key].includes(name));
  // The form that asks these also asks for the role and the kind of firm. A page from before does not.
  if (Number(p.form) >= 2) {
    if (!role) return { error: 'Your role on the desk.', field: 'role' };
    if (!one('firmKind')) return { error: 'Choose the kind of firm.', field: 'firmKind' };
  }
  const phone = line(p.phone, 30);
  if (phone && !/^[+(\d][\d\s().+-]{5,29}$/.test(phone)) return { error: 'A phone number, such as +1 801 555 0100.', field: 'phone' };

  Object.assign(request, {
    phone, profile: line(p.profile, 200), firmSite: line(p.firmSite, 200), firmKind: one('firmKind'), aum: one('aum'),
    people: one('people'), based: line(p.based, 100), trades: some('trades'), symbols: line(p.symbols, 200),
    horizon: one('horizon'), uses: some('uses'), delivery: some('delivery'), today: line(p.today, 200),
    start: one('start'), heard: line(p.heard, 200),
  });
  return { request };
}

/** The host of a site as typed: "https://www.Example.com/about" and "example.com" both give "example.com". */
function host(site) {
  const found = /^(?:[a-z][a-z0-9+.-]*:\/\/)?(?:[^@\/\s]*@)?([a-z0-9.-]+)/i.exec(site || '');
  return found ? found[1].toLowerCase().replace(/^www\./, '').replace(/\.$/, '') : '';
}

/**
 * What the request shows without being asked: rows of [label, words] for the mail.
 * The form's last line names every row here to the person. Add a row, and name it there and in the README.
 */
function shown(r, request) {
  const cf = request.cf || {};
  const domain = r.email.split('@').pop().toLowerCase();
  const site = host(r.firmSite);
  let address = FREE_MAIL.includes(domain) ? `${domain}, a free mail service: it says nothing about the firm` : `${domain}`;
  if (site && !FREE_MAIL.includes(domain)) {
    address += domain === site || domain.endsWith('.' + site) || site.endsWith('.' + domain)
      ? ', which matches the firm\u2019s site' : `, which does not match the firm\u2019s site (${site})`;
  }
  return [
    ['Address at', address],
    ['Sent from', cf.country ? [cf.city, cf.region, cf.country].filter(Boolean).join(', ') : ''],
    ['Network', line(cf.asOrganization, 100)],
    ['Their clock', r.zone || line(cf.timezone, 60)],
    ['Language', r.lang],
    ['Screen', r.screen],
    ['Came from', r.from],
    ['First page', r.landed],
    ['Form on', r.page],
    ['Browser', line(request.headers.get('User-Agent'), 160)],
    ['When', new Date().toISOString().replace('T', ' ').slice(0, 16) + ' UTC'],
  ].filter((row) => row[1]);
}

/** Mail the request to SignalShopper. Throws if it could not be sent. */
async function notify(env, r, request) {
  const plan = PLANS[r.plan];
  // The licence is named where the subject does not already say it.
  const subject = r.plan === 'single' || r.plan === 'full' ? `${plan.subject}: ${plan.name}, ${r.firm} (${r.name})` : `${plan.subject}: ${r.firm} (${r.name})`;
  const list = (some) => (some && some.length ? some.join(', ') : '');
  const parts = [
    ['', [
      ['Licence', `${plan.name} (${plan.terms})`],
      ['Signals', r.signals.length ? r.signals.join(', ') : 'none chosen'],
    ]],
    ['Who', [
      ['Name', r.name], ['Email', r.email], ['Role', r.role], ['Phone', r.phone], ['About them', r.profile],
    ]],
    ['Their firm', [
      ['Firm', r.firm], ['Site', r.firmSite], ['Kind', r.firmKind], ['Assets', r.aum], ['On the desk', r.people],
      ['Based', r.based], ['Desks', r.plan === 'firm' ? r.desks : ''],
    ]],
    ['What they trade', [
      ['Trades', list(r.trades)], ['Symbols', r.symbols], ['Holds for', r.horizon],
    ]],
    ['How they would use the signals', [
      ['For', list(r.uses)], ['Wants them', list(r.delivery)], ['Uses today', r.today], ['Would start', r.start], ['Heard of us', r.heard],
    ]],
    ['What the request shows', shown(r, request)],
  ];
  const wide = 13;
  const text = [
    `${plan.subject} from the SignalShopper site.`,
    ...parts.flatMap(([title, rows]) => {
      const said = rows.filter((row) => row[1]);
      if (!said.length) return [];
      return ['', ...(title ? [title.toUpperCase()] : []), ...said.map(([label, value]) => `${(label + ':').padEnd(wide)} ${value}`)];
    }),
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
