// The admin page's rules, apart from the page: what a role is, what a person holds today, which
// people a filter shows, and what is wrong with a change before it is sent.
//
// The database is the one that decides (access/schema.sql in the workspace repository). These are the
// same rules said in the page's words, so the page can say no before asking and can explain a row.
// Nothing here touches the page or the network, so it is tested as it is (tests/admin-rules.test.mjs,
// tests/admin-answers.test.mjs).

export const ROLES = [
  { id: 'none', name: 'No role', short: 'What a licence gives. Everyone who signs up starts here.' },
  { id: 'guest', name: 'Guest', short: 'Everything, until a day you choose. For a partner who is not a customer.' },
  { id: 'team', name: 'Team', short: 'Everything, and the Engine. Never charged. For SignalShopper’s own people.' },
  { id: 'owner', name: 'Owner', short: 'As team, and this page: gives and takes roles, and blocks accounts.' },
];

export const roleName = (id) => ROLES.find((one) => one.id === id)?.name || 'No role';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Today as the database counts it: the day in UTC, as '2026-12-12'. */
export const today = (now = Date.now()) => new Date(now).toISOString().slice(0, 10);

/** A day some days after another, both as '2026-12-12'. */
export function dayAfter(day, days) {
  const at = new Date(`${day}T00:00:00Z`);
  at.setUTCDate(at.getUTCDate() + days);
  return at.toISOString().slice(0, 10);
}

/** A day or a time as '12 Dec 2026', in UTC. '' for nothing, and for words that are not a time. */
export function dayWords(when) {
  if (!when) return '';
  const at = new Date(/^\d{4}-\d{2}-\d{2}$/.test(when) ? `${when}T00:00:00Z` : when);
  if (Number.isNaN(at.getTime())) return '';
  return `${at.getUTCDate()} ${MONTHS[at.getUTCMonth()]} ${at.getUTCFullYear()}`;
}

/** Whether the words are a day that exists, as '2026-12-12'. */
export function isDay(words) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(words || ''))) return false;
  const at = new Date(`${words}T00:00:00Z`);
  return !Number.isNaN(at.getTime()) && at.toISOString().slice(0, 10) === words;
}

/** Whether the words are an email address, by the database's own test. */
export function isEmail(words) {
  const email = String(words || '').trim();
  return email.length <= 254 && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email);
}

/**
 * What a person holds today, and why.
 *   role     the role in force: 'none', 'guest', 'team' or 'owner'
 *   kept     the role written against the address, whether or not it is in force
 *   state    'live' (in force), 'none' (no role), 'ended' (a guest whose last day has passed),
 *            'blocked', 'waiting' (no account yet) or 'unconfirmed' (the email is not confirmed)
 */
export function holds(person, day = today()) {
  const kept = person.role || 'none';
  const off = (state) => ({ role: 'none', kept, state });
  if (person.blocked) return off('blocked');
  if (kept === 'none') return off(!person.joined ? 'waiting' : !person.confirmed ? 'unconfirmed' : 'none');
  if (!person.joined) return off('waiting');
  if (!person.confirmed) return off('unconfirmed');
  if (kept === 'guest' && (!person.lastDay || person.lastDay < day)) return off('ended');
  return { role: kept, kept, state: 'live' };
}

/** The role column's words for a person: { words, more } where `more` says when or why not. */
export function roleWords(person, day = today()) {
  const now = holds(person, day);
  const words = roleName(now.kept);
  if (now.kept === 'none') return { words, more: '' };
  if (now.state === 'blocked') return { words, more: 'Does not count while blocked' };
  if (now.state === 'waiting') return { words, more: 'Counts once they sign up' };
  if (now.state === 'unconfirmed') return { words, more: 'Counts once the email is confirmed' };
  if (now.kept !== 'guest') return { words, more: '' };
  return { words, more: now.state === 'ended' ? `Ended ${dayWords(person.lastDay)}` : `Until ${dayWords(person.lastDay)}` };
}

/** The small labels beside an address. */
export function tags(person, me) {
  const said = [];
  if (me && person.email === me.toLowerCase()) said.push({ id: 'you', text: 'You' });
  if (person.machine) said.push({ id: 'machine', text: 'The Engine’s machine' });
  if (person.blocked) said.push({ id: 'blocked', text: 'Blocked' });
  if (!person.joined) said.push({ id: 'waiting', text: 'Not signed up yet' });
  else if (!person.confirmed) said.push({ id: 'unconfirmed', text: 'Email not confirmed' });
  return said;
}

// A person on a licence in force of one of these kinds, whether or not their account counts yet.
const onLive = (person, day, licences, kinds) => licences.some((licence) => kinds.includes(licence.kind) && licenceState(licence, day).state === 'live' && covers(licence, person));
const PAID = ['single', 'full', 'firm'];

export const FILTERS = [
  { id: 'all', text: 'All', shows: () => true },
  { id: 'team', text: 'Team', shows: (person, day) => ['team', 'owner'].includes(holds(person, day).kept) },
  { id: 'guests', text: 'Guests', shows: (person, day) => holds(person, day).kept === 'guest' },
  { id: 'customers', text: 'Customers', licences: true, shows: (person, day, licences) => onLive(person, day, licences, PAID) },
  { id: 'evaluating', text: 'Evaluating', licences: true, shows: (person, day, licences) => onLive(person, day, licences, ['evaluation']) && !onLive(person, day, licences, PAID) },
  { id: 'none', text: 'No role', shows: (person, day, licences) => holds(person, day).kept === 'none' && Boolean(person.joined) && !person.blocked && !onLive(person, day, licences, [...PAID, 'evaluation']) },
  { id: 'waiting', text: 'Not signed up', shows: (person) => !person.joined },
  { id: 'blocked', text: 'Blocked', shows: (person) => Boolean(person.blocked) },
];

/** How many people each filter shows: { all: 20, team: 6, ... }. */
export function counts(people, day = today(), licences = []) {
  return Object.fromEntries(FILTERS.map((filter) => [filter.id, people.filter((person) => filter.shows(person, day, licences)).length]));
}

/** The people a filter and a search show, in the order they came. */
export function shown(people, { filter = 'all', search = '' } = {}, day = today(), licences = []) {
  const rule = FILTERS.find((one) => one.id === filter) || FILTERS[0];
  const words = search.trim().toLowerCase();
  return people.filter((person) => rule.shows(person, day, licences) && (!words || person.email.includes(words)));
}

/**
 * The addresses in a box of typed words, split at commas, spaces, semicolons and new lines.
 * { good: [...], bad: [...] }, each address once, in lower case.
 */
export function addresses(words) {
  const good = [];
  const bad = [];
  for (const one of String(words || '').split(/[\s,;]+/).map((word) => word.trim().toLowerCase()).filter(Boolean)) {
    const into = isEmail(one) ? good : bad;
    if (!into.includes(one)) into.push(one);
  }
  return { good, bad };
}

/** What is wrong with a role before it is asked for, in words for the page. '' when nothing is. */
export function problem({ role, lastDay }, day = today()) {
  if (!ROLES.some((one) => one.id === role)) return 'Choose a role.';
  if (role !== 'guest') return '';
  if (!isDay(lastDay)) return 'A guest needs a last day.';
  if (lastDay < day) return 'A guest’s last day must be today or later.';
  return '';
}

/** Why the page offers no change for a person. '' when it does. */
export function locked(person, me) {
  if (me && person.email === me.toLowerCase()) return 'You cannot change your own role, or block yourself. Another owner does it.';
  if (person.machine) return 'This is the Engine’s own account. It sends what the Engine page shows, and holds no role.';
  return '';
}

/** Whether a change is one: the role or a guest's last day differs from what is kept. */
export function changes(person, { role, lastDay }) {
  const kept = person.role || 'none';
  if (role !== kept) return true;
  return role === 'guest' && (lastDay || null) !== (person.lastDay || null);
}

// ---- Licences: what a firm bought, the people on it, and the day it runs to ----

export const KINDS = [
  { id: 'evaluation', name: 'Evaluation', short: 'Every signal, until a day. Free. For a firm that may buy.' },
  { id: 'single', name: 'Single signal', short: 'One signal, for the people named.' },
  { id: 'full', name: 'Full suite', short: 'Every signal, for the people named.' },
  { id: 'firm', name: 'Firm-wide', short: 'Every signal, for everyone with an email at the firm’s own domain.' },
];
export const SIGNALS = [
  { id: 'pricing-engine', name: 'Pricing Engine' },
  { id: 'dealer-gamma', name: 'Dealer Gamma' },
  { id: 'probability-zones', name: 'Probability Zones' },
  { id: 'volatility-pack', name: 'Volatility Pack' },
];
export const kindName = (id) => KINDS.find((one) => one.id === id)?.name || 'No licence';
export const signalName = (id) => SIGNALS.find((one) => one.id === id)?.name || '';

// Mail services anyone can join. A firm-wide licence for one would cover everyone who uses it.
export const PUBLIC_MAIL = ['gmail.com', 'googlemail.com', 'outlook.com', 'hotmail.com', 'live.com', 'msn.com', 'yahoo.com', 'ymail.com',
  'icloud.com', 'me.com', 'mac.com', 'aol.com', 'proton.me', 'protonmail.com', 'pm.me', 'gmx.com', 'gmx.net',
  'mail.com', 'zoho.com', 'yandex.com', 'qq.com', '163.com', 'fastmail.com', 'hey.com'];

/** Whether the words are an email domain, such as firm.example. */
export function isDomain(words) {
  const domain = String(words || '').trim().toLowerCase();
  return domain.length <= 253 && /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/.test(domain);
}

const daysBetween = (from, to) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000);

/**
 * Where a licence stands today.
 *   state   'live', 'early' (an owner ended it before its day) or 'ended' (its day has passed)
 *   left    days left, counting today, when it is live
 *   soon    true when it is live and ends within 30 days
 */
export function licenceState(licence, day = today()) {
  if (licence.endedAt) return { state: 'early', left: 0, soon: false };
  if (!licence.runsTo || licence.runsTo < day) return { state: 'ended', left: 0, soon: false };
  const left = daysBetween(day, licence.runsTo);
  return { state: 'live', left, soon: left <= 30 };
}

/** A licence in a few words: 'Full suite', 'Single signal, Dealer Gamma', 'Firm-wide, everyone at firm.example'. */
export function licenceWords(licence) {
  if (licence.kind === 'single') return `Single signal, ${signalName(licence.signal) || 'no signal'}`;
  if (licence.kind === 'firm') return `Firm-wide, everyone at ${licence.domain || 'no domain'}`;
  return kindName(licence.kind);
}

/** The day a licence runs to, and what there is to say about it: { words, more, tone }. */
export function runsWords(licence, day = today()) {
  const now = licenceState(licence, day);
  const words = dayWords(licence.runsTo);
  if (now.state === 'early') return { words, more: `Ended early, ${dayWords(licence.endedAt)}`, tone: 'ended' };
  if (now.state === 'ended') return { words, more: 'Ended', tone: 'ended' };
  if (!now.soon) return { words, more: '', tone: '' };
  return { words, more: now.left === 0 ? 'Last day' : now.left === 1 ? '1 day left' : `${now.left} days left`, tone: 'soon' };
}

/** Whether a licence covers a person: they are named on it, or it is firm-wide and their address is at its domain. */
export function covers(licence, person) {
  if ((licence.people || []).includes(person.email)) return true;
  return licence.kind === 'firm' && Boolean(licence.domain) && person.email.endsWith(`@${licence.domain}`);
}

/** Everyone a licence covers: [{ email, named }], the named first. An address at the domain counts once confirmed. */
export function onLicence(licence) {
  const named = [...(licence.people || [])].sort();
  const others = (licence.atDomain || []).filter((email) => !named.includes(email)).sort();
  return [...named.map((email) => ({ email, named: true })), ...others.map((email) => ({ email, named: false }))];
}

/** How many people a licence holds, in words: '2 of 5' or '3'. */
export function seatWords(licence) {
  const held = onLicence(licence).length;
  return licence.kind === 'firm' ? String(held) : `${(licence.people || []).length} of ${licence.seats ?? 0}`;
}

/** The licences that cover a person, the ones in force first. */
export function licencesOf(person, licences, day = today()) {
  const live = (licence) => (licenceState(licence, day).state === 'live' ? 0 : 1);
  return licences.filter((licence) => covers(licence, person)).sort((a, b) => live(a) - live(b));
}

/**
 * What a person's role and licences open today, as the database counts it:
 *   { all, signals, by, words }   by is 'role', 'licence' or 'nothing'
 * An account that is blocked, has not signed up or has not confirmed its email opens nothing.
 */
export function opens(person, licences = [], day = today()) {
  const nothing = (words) => ({ all: false, signals: [], by: 'nothing', words });
  if (person.blocked) return nothing('Opens nothing while blocked');
  if (!person.joined) return nothing('Opens nothing until they sign up');
  if (!person.confirmed) return nothing('Opens nothing until the email is confirmed');
  if (holds(person, day).role !== 'none') return { all: true, signals: [], by: 'role', words: 'Opens everything, by role' };
  const live = licences.filter((licence) => licenceState(licence, day).state === 'live' && covers(licence, person));
  if (live.some((licence) => licence.kind !== 'single')) return { all: true, signals: [], by: 'licence', words: 'Opens everything, by licence' };
  const signals = [...new Set(live.map((licence) => licence.signal))].filter(Boolean).sort();
  if (!signals.length) return nothing('Opens nothing by role or licence');
  return { all: false, signals, by: 'licence', words: `Opens ${signals.map(signalName).join(' and ')} only, by licence` };
}

/**
 * What is wrong with a licence before it is asked for, in words for the page. '' when nothing is.
 * `named` is how many people are on it now, and `isNew` says it is being added.
 */
export function licenceProblem({ firm, kind, signal, domain, seats, runsTo }, { named = 0, isNew = true, started = '' } = {}, day = today()) {
  const name = String(firm || '').trim();
  if (!name) return 'A licence needs the firm’s name.';
  if (name.length > 120) return 'The firm’s name is 120 letters at most.';
  if (!KINDS.some((one) => one.id === kind)) return 'Choose a kind of licence.';
  if (kind === 'single' && !SIGNALS.some((one) => one.id === signal)) return 'Choose the signal.';
  if (kind === 'firm') {
    if (!isDomain(domain)) return 'A firm-wide licence needs the firm’s own email domain, such as firm.example.';
    if (PUBLIC_MAIL.includes(String(domain).trim().toLowerCase())) return 'That is a public mail service. A firm-wide licence would cover everyone who uses it.';
  } else {
    if (!Number.isInteger(seats) || seats < 1 || seats > 500) return 'Say how many people the licence allows, from 1 to 500.';
    if (seats < named) return `${named} people are on it. Take some off first, or allow more.`;
  }
  if (!isDay(runsTo)) return 'A licence needs the day it runs to.';
  if (isNew && runsTo < day) return 'A new licence runs to today or later.';
  if (!isNew && started && runsTo < started) return 'A licence cannot run to a day before it started.';
  return '';
}

/** Whether a licence's form differs from what is kept. */
export function licenceChanges(licence, form) {
  const same = (a, b) => (a ?? null) === (b ?? null);
  if (String(form.firm || '').trim() !== licence.firm || form.kind !== licence.kind || form.runsTo !== licence.runsTo) return true;
  if (String(form.note || '').trim() !== (licence.note || '')) return true;
  if (form.kind === 'single' && !same(form.signal, licence.signal)) return true;
  if (form.kind === 'firm' && !same(String(form.domain || '').trim().toLowerCase(), licence.domain)) return true;
  return form.kind !== 'firm' && !same(form.seats, licence.seats);
}

// ---- Labels: what a customer reads in a model's place ----
//
// Each of SignalShopper's models has a code, m1 to m99. A customer reads a label and the word "model", and never the
// model's own name. That name is kept in the database. It reaches this page only when an owner has it open, and it
// is in no file of the site, this one and its tests included.
//
// No list of the words that give a model away is here, and none can be: every file of the site is public. What
// this page has for that rule is what the database sent to this owner, while the page is open: the real names kept,
// and the list of words an owner typed in. When a label is set, the database checks it again by rules of its own,
// which are not word for word these, and its no is shown as it is.
//
// Names first, labels after, as the database holds it: a label is refused for a model whose real name is not kept,
// so that no label is ever set unchecked against its own model's name.
//
// One rule, one sentence. Where a rule turns on what the database holds (the real names, the labels in use, the list
// of words), either side may refuse: the page first, from what the database last sent, and the database again, from
// what it holds at that moment. For each such rule the page says the database's own sentence, word for word, straight
// apostrophe and all, so an owner reads the same words whichever side said no. A rule on the label alone, or on the
// letters, is asked by the page first, in the page's own words.

const MODEL_CODE = /^m[1-9]\d?$/;
/** The most characters a label has. */
export const LABEL_MOST = 20;

/**
 * The models as the page lists them, from what the database sent: [{ code, label, name }], by the number of the
 * code. The database answers an owner with every code, m1 to m99, from the first day (ss_model_labels_all), in its
 * own columns: code, letter, label, label_set_by, label_set_at, real_name, name_set_by and name_set_at, each null
 * where nothing is kept. The page keeps the code, the label and the real name, which it calls `name`, and nothing
 * else. `label` is '' until an owner sets one, and `name` until one is kept. A row with no code, or a code given
 * twice, is left out.
 */
export function labelRows(rows) {
  const words = (value) => (typeof value === 'string' ? value.trim() : '');
  const seen = new Set();
  return (Array.isArray(rows) ? rows : [])
    .filter((row) => typeof row?.code === 'string' && MODEL_CODE.test(row.code) && !seen.has(row.code) && Boolean(seen.add(row.code)))
    .map((row) => ({ code: row.code, label: words(row.label), name: words(row.real_name) }))
    .sort((a, b) => Number(a.code.slice(1)) - Number(b.code.slice(1)));
}

/** A model's letter, which it has until an owner sets a label: the one at its code's number in the list given. */
export const labelLetter = (code, letters = []) => (MODEL_CODE.test(String(code)) && letters[Number(String(code).slice(1)) - 1]) || '';

/** The label in use for a model: the one an owner set, else its letter. '' when it has neither. */
export const labelNow = (row, letters = []) => row.label || labelLetter(row.code, letters);

/** What a customer reads for a label: the label and the word "model". Without a label, the words handed in. */
export const labelReads = (label, without = '') => (label ? `${label} model` : without);

// The words of a model's name that would give it away in a label: each of four letters or more. One is found
// anywhere in a label, once only its letters and digits are left: with a letter or a digit joined on, or split by a space.
const nameParts = (name) => String(name || '').toLowerCase().split(/[^a-z0-9]+/).filter((part) => part.length >= 4 && part !== 'model' && part !== 'models');
const squeezed = (words) => String(words || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
// Whether a label holds a model's name: the whole of it, or one of those words.
const holdsName = (label, name) => {
  const within = squeezed(label);
  return Boolean(squeezed(name) && within.includes(squeezed(name))) || nameParts(name).some((part) => within.includes(part));
};

/** What the page says when a label is tried for a model whose real name is not kept: the database's own rule. */
export const namesFirst = (code) => `Keep ${code}'s real name first, so that its label can be held against it.`;

/**
 * What is wrong with a label before it is asked for, in words for the page. '' when nothing is.
 * `rows` are the models as listed, with the names the database sent, `letters` the list of letters, and `listed`
 * the words that give a model away, as listedWords gives them. The rules are asked in the database's own order.
 */
export function labelProblem(words, code, rows = [], letters = [], listed = []) {
  const label = String(words || '').trim();
  if (!label) return 'Type a label.';
  if (!/^[a-z]/i.test(label)) return 'A label starts with a letter.';
  if (label.length > LABEL_MOST) return `A label is ${LABEL_MOST} characters at most.`;
  if (!/^[a-z][a-z0-9 -]*$/i.test(label)) return 'A label is letters, digits, spaces and hyphens only.';
  if (/\bmodel$/i.test(label)) return 'Leave the word “model” off the end. The page adds it.';
  const lower = label.toLowerCase();
  if (rows.some((row) => row.code !== code && row.label.toLowerCase() === lower)) return 'Two models would read the same.';
  if (letters.some((letter, at) => `m${at + 1}` !== code && String(letter).toLowerCase() === lower)) return 'That is another model’s letter.';
  if (!rows.find((row) => row.code === code)?.name) return namesFirst(code);
  if (rows.some((row) => holdsName(label, row.name))) return 'That label gives a model\'s real name away: it holds a word of one. Choose another.';
  const within = squeezed(label);
  if (listed.some((word) => WORD.test(word) && within.includes(word))) return 'That label holds a word on the list of words that give a model away. Choose another.';
  return '';
}

/** Whether a typed label differs from the one an owner set. A model on its letter has none set. */
export const labelChanges = (row, words) => String(words || '').trim() !== row.label;

// ---- A model's real name ----
//
// An owner keeps each model's real name, so that every label is held against it. Customers never read it. It goes
// from this page to its one question to the database, and nowhere else.

/** The most characters a real name has, as the database keeps it. */
export const NAME_MOST = 200;

/**
 * What is wrong with a real name before it is asked for, in words for the page. '' when nothing is. `rows` are the
 * models as listed: a label in use that gives the name away is refused here, and by the database, until it is changed.
 */
export function nameProblem(words, rows = []) {
  const name = String(words || '').trim();
  if (!name) return 'Type its real name.';
  if ([...name].length > NAME_MOST) return `A real name is ${NAME_MOST} characters at most.`;
  if (rows.some((row) => row.label && holdsName(row.label, name))) return 'A label in use gives this name away: it holds a word of it. Change that label first.';
  return '';
}

/** Whether a typed real name differs from the one kept. */
export const nameChanges = (row, words) => String(words || '').trim() !== row.name;

// ---- The words that give a model away ----
//
// A label can give a model away with a word that is in no real name: an author's name, a short form. An owner lists
// such words, one at a time. The list is kept in the database, and reaches this page only when an owner has it open.
// A label that holds one of them, once only its letters and digits are left, is refused.

const WORD = /^[a-z0-9]{3,40}$/;
/** The most characters a word of the list has. */
export const WORD_MOST = 40;

/**
 * The words as the page lists them, from what the database sent (ss_model_giveaways_list): word, set_by and set_at.
 * The page keeps the word and nothing else, in small letters, by the alphabet. One that is not a word of the list,
 * or is given twice, is left out.
 */
export function listedWords(rows) {
  const words = (Array.isArray(rows) ? rows : []).map((row) => (typeof row?.word === 'string' ? row.word.trim().toLowerCase() : ''));
  return [...new Set(words.filter((word) => WORD.test(word)))].sort();
}

/** A typed word as the list keeps it: in small letters, without the spaces round it. */
export const wordKept = (words) => String(words || '').trim().toLowerCase();

/** What is wrong with a word for the list before it is asked for, in words for the page. '' when nothing is. */
export function wordProblem(words, listed = [], rows = []) {
  const typed = String(words || '').trim();
  if (!/^[a-z0-9]{3,40}$/i.test(typed)) return 'A word for the list is letters and digits only, 3 to 40 of them. Type one word at a time.';
  const word = typed.toLowerCase();
  if (listed.includes(word)) return 'That word is on the list already.';
  if (rows.some((row) => row.label && squeezed(row.label).includes(word))) return 'A label in use holds that word. Change that label first.';
  return '';
}

// ---- When the service says no, or says nothing ----

/** How long the page waits for an answer before it says none came, in milliseconds. */
export const LIMIT = 15000;

/**
 * What `asking` answers, or after `limit` a refusal marked `slow`. Nothing waits for ever.
 * The question itself cannot be taken back, so an answer that comes late is dropped by whoever asked.
 */
export function within(asking, limit = LIMIT) {
  let clock;
  const late = new Promise((_, refuse) => {
    clock = setTimeout(() => refuse(Object.assign(new Error('No answer in time.'), { slow: true })), limit);
  });
  return Promise.race([Promise.resolve(asking), late]).finally(() => clearTimeout(clock));
}

/**
 * The kind of no an error is, read from what the account's script (signals/src/desk.js) marks on it:
 *   'slow'       no answer within the limit
 *   'out'        nobody is signed in, or the service no longer takes the sign-in (401)
 *   'refused'    signed in, and not allowed (403)
 *   'missing'    the database does not have what was asked for (404)
 *   'busy'       too many requests (429)
 *   'fault'      the service's own fault (500 and above)
 *   'said'       any other answer that is a no, such as a rule of the database's (400)
 *   'unreached'  no answer at all
 */
export function noKind(error) {
  if (error?.slow) return 'slow';
  const status = error?.status;
  if (error?.signedOut || status === 401) return 'out';
  if (status === 403) return 'refused';
  if (status === 404) return 'missing';
  if (status === 429) return 'busy';
  if (status >= 500) return 'fault';
  return status ? 'said' : 'unreached';
}

/** The words the database itself sent with a no, or '' when it sent none. */
export function databaseWords(error) {
  // desk.js was written for a desk's notes. Its own sentences are in `message`, and this page never shows
  // them. What the service said is apart from them, in `said`.
  return error?.status ? String(error.said || '').trim() : '';
}

/** Why something was not done, in one sentence of the page's own, or in the database's words when it gave a rule. */
export function why(error) {
  const kind = noKind(error);
  if (kind === 'slow') return `The service did not answer in ${Math.round(LIMIT / 1000)} seconds.`;
  if (kind === 'unreached') return 'The page could not reach the service.';
  if (kind === 'out') return 'You are signed out.';
  if (kind === 'missing') return 'The database does not have that yet.';
  if (kind === 'busy') return 'The service is taking too many requests.';
  if (kind === 'fault') return `The service had a fault (${error.status}).`;
  return databaseWords(error) || (kind === 'refused' ? 'The database refused that.' : `The service refused that (${error.status}).`);
}

/**
 * What to say when a change was not made, or may not have been. `listRead` says the list was read again
 * afterwards. Where it was not, the page says so itself, and how to see the list as it is.
 */
export function changeWords(error, listRead = true) {
  const kind = noKind(error);
  const then = kind === 'slow' || kind === 'fault' ? `The change may or may not have been made.${listRead ? ' Load the page again in a moment to see.' : ''}`
    : kind === 'unreached' ? 'Check your connection and try again.'
      : kind === 'busy' ? 'Wait a minute and try again.'
        : kind === 'out' ? 'Sign in again.'
          : (kind === 'refused' || kind === 'said') && databaseWords(error) ? '' : 'Nothing was changed.'; // the database's own rule says enough
  return [why(error), then].filter(Boolean).join(' ');
}

/**
 * What the page shows when its first questions got a no: { gate, words }.
 *   gate   'out' (signed out), 'no' (signed in, and not an owner), 'off' (the database has no roles yet)
 *          or 'error', which shows `words` and a way to ask again
 * `reading` says the person was found to be an owner and it was the lists that could not be read.
 */
export function gateFor(error, reading = false) {
  const kind = noKind(error);
  if (kind === 'out' || kind === 'missing') return { gate: kind === 'out' ? 'out' : 'off', words: '' };
  if (kind === 'refused') return { gate: 'no', words: '' };
  const what = reading ? 'read its lists' : 'check whether it is for you';
  if (kind === 'unreached') return { gate: 'error', words: `The page could not reach the service, so it could not ${what}. Check your connection.` };
  return { gate: 'error', words: `${why(error)} The page could not ${what}.${kind === 'busy' ? ' Wait a minute.' : ''}` };
}
