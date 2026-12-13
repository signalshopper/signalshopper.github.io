// The request Worker takes what the form posts, and writes the mail it should.
//   node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// The site's package.json does not mark its scripts as modules, so the Worker is read as text and
// loaded from that. With DRY_RUN it imports nothing and writes the mail to the log.
const source = readFileSync(new URL('../_trial-worker/worker.js', import.meta.url));
const { default: worker } = await import(`data:text/javascript;base64,${source.toString('base64')}`);

const ORIGIN = 'https://signalshopper.com';
const env = { DRY_RUN: '1', ALLOWED_ORIGINS: `${ORIGIN},https://www.signalshopper.com` };

/** Post to the Worker and give back its status, its answer and the mail it would have sent. */
async function post(body, { path = '/request', origin = ORIGIN, cf, raw } = {}) {
  const request = new Request(`https://forms.signalshopper.com${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: origin, 'User-Agent': 'A test' },
    body: raw ?? JSON.stringify(body),
  });
  if (cf) Object.defineProperty(request, 'cf', { value: cf });
  const log = console.log;
  let mail = '';
  console.log = (words) => { mail += words; };
  try {
    const answer = await worker.fetch(request, env);
    return { status: answer.status, answer: await answer.json(), mail };
  } finally {
    console.log = log;
  }
}

// Every name, firm and address below is invented.
const short = { plan: 'evaluation', signals: ['Dealer Gamma'], name: 'Test Person', email: 'person@firm.example', firm: 'Example Capital', role: '', desks: '', message: 'Hello.', page: '/', website: '' };
const free = {
  ...short, form: 2, role: 'Portfolio manager', phone: '+1 801 555 0100', profile: 'firm.example/people/test', firmSite: 'https://www.firm.example/about',
  firmKind: 'Hedge fund', aum: '$250 million to $1 billion', people: '2 to 5', based: 'Chicago, United States',
  trades: ['Options', 'Futures'], symbols: 'SPY, NVDA', horizon: 'A few days', uses: ['Find trades', 'Manage risk and hedges'],
  delivery: ['By API'], today: 'Our own models', start: 'Within a month', heard: 'A colleague',
  from: 'search.example/results', landed: '/?utm_source=test', zone: 'America/Chicago', lang: 'en-US', screen: '1440 by 900',
};

test('a free plan request gives every answer in the mail', async () => {
  const got = await post(free, { cf: { country: 'US', region: 'Illinois', city: 'Chicago', asOrganization: 'Example Capital LLC' } });
  assert.equal(got.status, 200);
  assert.deepEqual(got.answer, { ok: true, took: 2 });
  assert.match(got.mail, /Subject: Free plan request: Example Capital \(Test Person\)/);
  assert.match(got.mail, /Reply-To: person@firm\.example/);
  for (const words of [
    'Licence:      Free plan (free, 30 days, one desk)', 'Signals:      Dealer Gamma',
    'WHO', 'Role:         Portfolio manager', 'Phone:        +1 801 555 0100', 'About them:   firm.example/people/test',
    'THEIR FIRM', 'Kind:         Hedge fund', 'Assets:       $250 million to $1 billion', 'On the desk:  2 to 5', 'Based:        Chicago, United States',
    'WHAT THEY TRADE', 'Trades:       Options, Futures', 'Symbols:      SPY, NVDA', 'Holds for:    A few days',
    'HOW THEY WOULD USE THE SIGNALS', 'For:          Find trades, Manage risk and hedges', 'Wants them:   By API', 'Uses today:   Our own models',
    'Would start:  Within a month', 'Heard of us:  A colleague',
    'WHAT THE REQUEST SHOWS', 'Address at:   firm.example, which matches the firm’s site', 'Sent from:    Chicago, Illinois, US',
    'Network:      Example Capital LLC', 'Their clock:  America/Chicago', 'Came from:    search.example/results', 'First page:   /',
    'Their note:\nHello.',
  ]) assert.ok(got.mail.includes(words), `the mail lacks: ${words}`);
});

test('the free plan needs a role and a kind of firm, and says which is missing', async () => {
  let got = await post({ ...free, role: '' });
  assert.equal(got.status, 400);
  assert.equal(got.answer.field, 'role');
  got = await post({ ...free, firmKind: 'A kind we do not list' });
  assert.equal(got.status, 400);
  assert.equal(got.answer.field, 'firmKind');
  assert.equal(got.mail, '');
});

test('a page from before still sends, at the first address, with the short list', async () => {
  const got = await post(short, { path: '/trial' });
  assert.equal(got.status, 200);
  assert.ok(got.answer.ok);
  assert.match(got.mail, /Subject: Free plan request: Example Capital \(Test Person\)/);
  assert.ok(!got.mail.includes('WHAT THEY TRADE'));
});

test('a licence request does not carry the free plan’s answers', async () => {
  const got = await post({ ...free, plan: 'full' });
  assert.equal(got.status, 200);
  assert.match(got.mail, /Subject: Licence request: Full suite, Example Capital \(Test Person\)/);
  assert.match(got.mail, /Signals:      Pricing Engine, Dealer Gamma, Probability Zones, Volatility Pack/);
  assert.ok(!got.mail.includes('Hedge fund'));
});

test('a choice that is not on its list is left out, and so is a tick that is not', async () => {
  const got = await post({ ...free, aum: 'A great deal', trades: ['Options', 'Tulips'], delivery: 'By API' });
  assert.equal(got.status, 200);
  assert.ok(!got.mail.includes('A great deal'));
  assert.ok(!got.mail.includes('Tulips'));
  assert.match(got.mail, /Trades:       Options\n/);
  assert.ok(!got.mail.includes('Wants them'));
});

test('an address at a free mail service is said to be one', async () => {
  const got = await post({ ...free, email: 'person@gmail.com' });
  assert.match(got.mail, /Address at:   gmail\.com, a free mail service/);
});

test('an address that is not the firm’s site is said not to match', async () => {
  const got = await post({ ...free, email: 'person@other.example' });
  assert.match(got.mail, /Address at:   other\.example, which does not match the firm’s site \(firm\.example\)/);
});

test('nothing typed can start a new line in the mail’s headers', async () => {
  const got = await post({ ...free, name: 'Test Person\r\nBcc: someone@else.example', firm: 'Example\nCapital' });
  assert.equal(got.status, 200);
  const head = got.mail.split('\n\n')[0];
  assert.equal(head.split('\n').filter((row) => row.startsWith('Bcc')).length, 0);
  assert.match(head, /Subject: Free plan request: Example Capital \(Test Person Bcc: someone@else\.example\)/);
});

test('a bad phone number, a bad address and a missing firm are each named', async () => {
  assert.equal((await post({ ...free, phone: 'call me' })).answer.field, 'phone');
  assert.equal((await post({ ...free, email: 'not an address' })).answer.field, 'email');
  assert.equal((await post({ ...free, firm: ' ' })).answer.field, 'firm');
});

test('the field no person sees: whatever fills it is told all is well, and nothing is mailed', async () => {
  const got = await post({ ...free, website: 'http://spam.example' });
  assert.equal(got.status, 200);
  assert.equal(got.mail, '');
});

test('another site, another address, too much, and what is not JSON are each refused', async () => {
  assert.equal((await post(free, { origin: 'https://elsewhere.example' })).status, 403);
  assert.equal((await post(free, { path: '/other' })).status, 404);
  assert.equal((await post(free, { raw: 'x'.repeat(16001) })).status, 413);
  assert.equal((await post(free, { raw: 'not json' })).status, 400);
});

test('what follows a ? or a # in a page is not put in the mail', async () => {
  const { mail } = await post({ ...free, page: '/sign-in.html?next=%2Faccount.html#access_token=SPENT',
    landed: '/sign-in.html?code=SPENT-CODE&next=%2Fquantitative-signals%2F', from: 'search.example/results?q=private+words#top' });
  assert.match(mail, /First page:\s+\/sign-in\.html\n/);
  assert.match(mail, /Form on:\s+\/sign-in\.html\n/);
  assert.match(mail, /Came from:\s+search\.example\/results\n/);
  for (const gone of ['SPENT', 'next=', 'code=', 'private', 'access_token']) assert.ok(!mail.includes(gone), gone);
});

test('a licence that is not one of ours is refused, whatever its name', async () => {
  for (const plan of ['constructor', '__proto__', 'toString', 'hasOwnProperty', 'valueOf', '', 'Evaluation', 7, null, ['full'], { full: 1 }]) {
    for (const path of ['/request', '/trial']) {
      const { status, answer, mail } = await post({ ...free, plan }, { path });
      assert.equal(status, 400, String(plan));
      assert.equal(answer.field, 'plan', String(plan));
      assert.equal(mail, '', String(plan));
    }
  }
});
