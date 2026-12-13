// The admin page's rules, apart from the page: what a role is, what a person holds today, which
// people a filter shows, and what is wrong with a change before it is sent.
//
// The database is the one that decides (access/schema.sql in the workspace repository). These are the
// same rules said in the page's words, so the page can say no before asking and can explain a row.
// Nothing here touches the page or the network, so it is tested as it is (tests/admin-rules.test.mjs).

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

export const FILTERS = [
  { id: 'all', text: 'All', shows: () => true },
  { id: 'team', text: 'Team', shows: (person, day) => ['team', 'owner'].includes(holds(person, day).kept) },
  { id: 'guests', text: 'Guests', shows: (person, day) => holds(person, day).kept === 'guest' },
  { id: 'none', text: 'No role', shows: (person, day) => holds(person, day).kept === 'none' && Boolean(person.joined) && !person.blocked },
  { id: 'waiting', text: 'Not signed up', shows: (person) => !person.joined },
  { id: 'blocked', text: 'Blocked', shows: (person) => Boolean(person.blocked) },
];

/** How many people each filter shows: { all: 20, team: 6, ... }. */
export function counts(people, day = today()) {
  return Object.fromEntries(FILTERS.map((filter) => [filter.id, people.filter((person) => filter.shows(person, day)).length]));
}

/** The people a filter and a search show, in the order they came. */
export function shown(people, { filter = 'all', search = '' } = {}, day = today()) {
  const rule = FILTERS.find((one) => one.id === filter) || FILTERS[0];
  const words = search.trim().toLowerCase();
  return people.filter((person) => rule.shows(person, day) && (!words || person.email.includes(words)));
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
