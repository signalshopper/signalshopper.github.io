// The admin page (/admin/): who has an account, the roles SignalShopper's owners give, the licences firms hold, and
// the label a customer reads in each model's place, with each model's real name and the words that give a model
// away, which only owners read.
//
// Signed in is not let in. The page shows nothing until the database has answered that this person is
// an owner (ss_access_role), and everything it then shows or changes is asked of the database as that
// person. The database checks again each time, so a person who is not an owner gets nothing by opening
// this page, by changing it in their browser, or by asking the database themself.
//
// Who is signed in comes from the account's script, which the site's header loads and shares
// (assets/site-header.js), and so does the link to the database. The header says when the person signed
// in changes. The rules in the page's words are in assets/admin-rules.js. Nothing a person typed or the
// database sent is ever written into the page as HTML: every word goes in as text.
//
// Nothing here waits for ever. Each question has a time limit (LIMIT in assets/admin-rules.js), and when
// none comes in time the page says so and offers to ask again. The words for each kind of no are the
// page's own (assets/admin-rules.js): signed out, signed in and not an owner, and a service that could
// not be reached each read differently.

import { theDesk } from '/assets/site-header.js';
import {
  ROLES, FILTERS, roleName, today, dayAfter, dayWords, isEmail, holds, roleWords, tags, counts, shown, addresses, problem, locked, changes,
  KINDS, SIGNALS, licenceState, licenceWords, runsWords, covers, onLicence, seatWords, licencesOf, opens, licenceProblem, licenceChanges,
  LABEL_MOST, labelRows, labelNow, labelReads, labelProblem, labelChanges, namesFirst,
  NAME_MOST, nameProblem, nameChanges, WORD_MOST, listedWords, wordKept, wordProblem,
  within, noKind, why, changeWords, gateFor,
} from '/assets/admin-rules.js';

const SIGN_IN = '/sign-in.html';
const app = document.getElementById('app');
const TABS = [{ id: 'people', text: 'People' }, { id: 'licences', text: 'Licences' }, { id: 'roles', text: 'Roles' }, { id: 'labels', text: 'Labels' }, { id: 'history', text: 'History' }];
const WAYS = { email: 'A password', google: 'Google' };
// The account script's questions the Labels tab needs: the models, the words that give a model away, and a change to
// a label, a real name or a word. The tab is drawn only when it can ask all five, so it never shows a box it cannot save.
const LABEL_ASKS = ['modelLabelsForOwner', 'modelGiveaways', 'setModelLabel', 'setModelName', 'setModelGiveaway'];

let desk = null;
let asked; // the email the database was last asked about. Not set until the page knows who is signed in.
let turn = 0; // each look at who is here has a number, and an answer that comes back to an older look is dropped
const state = {
  gate: 'wait', // wait, out (the sign-in ended while the page was open), no (not an owner), off (roles are not turned on), error, in
  me: '',
  tab: 'people',
  filter: 'all',
  search: '',
  open: '', // the address whose panel is open
  form: { role: 'none', lastDay: '', note: '' },
  box: null, // { kind: 'owner' | 'block' | 'unblock' | 'add' | 'lic-add' | 'lic-end' | 'lic-start' | 'label' | 'name' | 'name-out' | 'words', ... }
  people: [],
  history: [],
  licences: [],
  hasLicences: false, // false until the database has answered with its licences. Without them the page is about roles alone.
  labels: [], // each model's code, the label an owner set, and its name as the database sent it. The name is in no file.
  words: [], // the words that give a model away, as the database sent them to this owner. None is in any file.
  hasLabels: false, // false until the database has answered with its models and its words, and the views' list of letters has loaded
  letters: [], // the letter a model has until an owner sets its label, by the number of its code
  unlabelled: '', // what a card calls a model that has neither
  lic: '', // the id of the licence whose panel is open
  licForm: null,
  licWrong: '',
  addTo: '', // the address being typed to put on the open licence
  putOn: '', // the licence chosen in a person's panel
  said: null, // { text, oops } the last thing done, or what went wrong
  busy: false,
  opened: {}, // the folded parts that are open ('rule', 'rules'). The page is drawn again at each change, and they stay as they were.
};

function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attrs)) {
    if (name === 'text') node.textContent = value;
    else if (name === 'on') for (const [event, heard] of Object.entries(value)) node.addEventListener(event, heard);
    else if (name === 'value') node.value = value;
    else if (name === 'checked' || name === 'disabled') node[name] = Boolean(value);
    else if (value !== false && value != null) node.setAttribute(name, value);
  }
  node.append(...[].concat(children).filter((child) => child !== null && child !== undefined && child !== false));
  return node;
}
const button = (text, heard, attrs = {}, children = []) => el('button', { type: 'button', text, on: { click: heard }, ...attrs }, children);
// A part that is folded until it is asked for. What stands in its first line is always in sight.
const folded = (name, first, rest) => el('details', { open: state.opened[name] ? '' : false, on: { toggle: (event) => { state.opened[name] = event.target.open; } } },
  [el('summary', { 'data-key': `fold-${name}` }, first), ...rest]);
// The way back to the list from an open panel. Shown on a phone only, where the panel fills the screen, in
// the ×'s place. It is an arrow, and it is named as the × is, so the page gains no word.
const back = (heard) => button('‹', heard, { class: 'back', 'aria-label': 'Close', 'data-key': 'back' });

const person = (email) => state.people.find((one) => one.email === email) || null;
const licence = (id) => state.licences.find((one) => one.id === id) || null;
const formOf = (one) => ({ firm: one.firm, kind: one.kind, signal: one.signal || SIGNALS[0].id, domain: one.domain || '', seats: one.seats ?? 5, runsTo: one.runsTo || '', note: one.note || '' });
const blank = () => ({ firm: '', kind: 'full', signal: SIGNALS[0].id, domain: '', seats: 5, runsTo: dayAfter(today(), 365), note: '' });

function set(change) {
  Object.assign(state, change);
  render();
}

// On a phone an open person or licence fills the screen (assets/admin-page.css). It opens at its top, and
// going back returns to the place in the list. Wider screens keep the panel beside the list, and this does nothing.
const PHONE = window.matchMedia('(max-width: 700px)');
let listAt = 0;
const panelShown = () => (state.tab === 'people' && Boolean(state.open)) || (state.tab === 'licences' && Boolean(state.lic));
// `at` is where the list was before the panel was drawn: drawing it makes the page shorter.
// The keyboard goes with it: to the panel's way back when it opens, since the list is not drawn behind it, and
// back to the card that was opened.
const keyed = (key) => [...app.querySelectorAll('[data-key]')].find((node) => node.dataset.key === key);
function toPanel(wasShown, at) {
  if (!PHONE.matches || !panelShown()) return;
  if (!wasShown) listAt = at;
  window.scrollTo(0, 0);
  keyed('back')?.focus({ preventScroll: true });
}
function toList(change) {
  const from = state.tab === 'licences' ? `lic-${state.lic}` : `row-${state.open}`;
  set(change);
  if (!PHONE.matches) return;
  window.scrollTo(0, listAt);
  keyed(from)?.focus({ preventScroll: true });
}

function open(email) {
  const one = person(email);
  const was = panelShown();
  const at = window.scrollY;
  set({ tab: 'people', open: one ? email : '', said: null, putOn: '', form: { role: one?.role || 'none', lastDay: one?.lastDay || '', note: '' } });
  toPanel(was, at);
}

function openLicence(id) {
  const one = licence(id);
  const was = panelShown();
  const at = window.scrollY;
  set({ tab: 'licences', lic: one ? id : '', licForm: one ? formOf(one) : null, licWrong: '', addTo: '', said: null });
  toPanel(was, at);
}

// ---- Asking the database ----

// Reads the lists and changes nothing on the page, so that an answer which comes too late is dropped whole.
async function read() {
  const [people, history] = await Promise.all([desk.accessPeople(), desk.accessChanges(500)]);
  // Licences come with a later copy of desk.js and a later step in the database. Without either, roles alone.
  let licences = null;
  if (desk.accessLicences) {
    try {
      licences = await desk.accessLicences();
    } catch (error) {
      if (error?.status !== 404) throw error;
    }
  }
  // Labels come with a later copy of desk.js, a later step in the database, and the views' own list of letters
  // (signals/src/model-labels.js). Without all three the page is as it was. A model's name comes from the database
  // here, for an owner, and from nowhere else, and so do the words that give a model away.
  let labels = null;
  let words = null;
  let lettering = null;
  if (LABEL_ASKS.every((name) => desk[name])) {
    // The list of letters first: without it no tab is drawn, so the names and the words are not asked for.
    lettering = await import('/signals/src/model-labels.js').catch(() => null);
    if (Array.isArray(lettering?.DEFAULT_LABELS)) {
      try {
        [labels, words] = await Promise.all([desk.modelLabelsForOwner(), desk.modelGiveaways()]);
      } catch (error) {
        // A no to either question leaves the tab out and the rest of the page as it was: a fault in the labels'
        // step must not shut an owner out of People and Roles. Signed out is for the whole page to tell.
        if (noKind(error) === 'out') throw error;
      }
    }
  }
  return { people, history, licences, labels, words, lettering };
}

function take({ people, history, licences, labels, words, lettering }) {
  state.people = people;
  state.history = history;
  if (state.open && !person(state.open)) state.open = '';
  state.hasLicences = Boolean(licences);
  state.licences = licences || [];
  if (!state.hasLicences && state.tab === 'licences') state.tab = 'people';
  if (state.lic && !licence(state.lic)) state.lic = '';
  state.hasLabels = Array.isArray(labels) && Array.isArray(words) && Array.isArray(lettering?.DEFAULT_LABELS);
  state.labels = state.hasLabels ? labelRows(labels) : [];
  state.words = state.hasLabels ? listedWords(words) : [];
  state.letters = state.hasLabels ? lettering.DEFAULT_LABELS.map(String) : [];
  state.unlabelled = state.hasLabels && typeof lettering.NO_LABEL === 'string' ? lettering.NO_LABEL : '';
  if (!state.hasLabels && state.tab === 'labels') state.tab = 'people';
}

// Does one thing, then reads the list again, so the page shows what the database holds and not what it was asked.
// `doing` answers the words to say, or { text, oops } when part of it was not done. Each question it asks
// has a time limit (ask), and so has the reading, so "Saving" always ends.
async function act(doing) {
  if (state.busy) return;
  set({ busy: true, said: null });
  const mine = turn;
  let said = null;
  let lost = null; // why the change was not made, if it was not
  try {
    const done = await doing();
    said = typeof done === 'string' ? { text: done } : done;
  } catch (error) {
    if (mine !== turn) return;
    if (noKind(error) === 'out') return signedOut();
    lost = error;
    said = { text: changeWords(error), oops: true };
  }
  if (mine !== turn) return; // somebody else signed in meanwhile, or nobody is
  try {
    const lists = await within(read());
    if (mine !== turn) return;
    take(lists);
  } catch (error) {
    if (mine !== turn) return;
    const kind = noKind(error);
    if (kind === 'out') return signedOut();
    // The lists are refused to anyone who is not an owner: this person stopped being one while the page was open.
    if (kind === 'refused') return set({ gate: 'no', busy: false, box: null, said: null });
    const before = lost ? changeWords(lost, false) : said.oops ? said.text : '';
    said = { text: `${before ? `${before} ` : ''}The list could not be read again. Load the page again to see it as it is.`, oops: true };
  }
  const kept = person(state.open);
  const keptLicence = licence(state.lic);
  set({
    busy: false,
    said,
    // A licence that could not be added keeps its box, with what was typed and what went wrong. So does a label, and
    // so does a real name, or the question before one is taken out. The list of words stays open, to add the next,
    // and says in it what was done.
    box: state.box?.kind === 'words' ? { ...state.box, word: said.oops ? state.box.word : '', wrong: '' }
      : said.oops && ['lic-add', 'label', 'name', 'name-out'].includes(state.box?.kind) ? { ...state.box, wrong: said.text } : null,
    form: kept ? { role: kept.role || 'none', lastDay: kept.lastDay || '', note: '' } : state.form,
    // What was typed into a licence stays if it could not be saved.
    licForm: !keptLicence ? null : said.oops && state.licForm ? state.licForm : formOf(keptLicence),
    licWrong: '',
  });
}

// One question to the database, with the time limit.
const ask = (asking) => within(asking);

const signInAddress = () => `${SIGN_IN}?next=${encodeURIComponent(location.pathname)}`;
// Nobody is signed in when the page opens: the sign-in page, and back here afterwards.
const leave = () => location.replace(signInAddress());

// The sign-in ended while the page was open: the service stopped taking it, or the person signed out in
// another tab. The page says so and stays, so nobody is moved without being told why.
function signedOut() {
  turn += 1;
  asked = undefined;
  set({ gate: 'out', busy: false, box: null, said: null, people: [], history: [], licences: [], hasLicences: false, labels: [], words: [], hasLabels: false, letters: [], unlabelled: '', open: '', lic: '', licForm: null });
}

function save() {
  const one = person(state.open);
  const { role, lastDay, note } = state.form;
  if (!one || problem({ role, lastDay }) || !changes(one, { role, lastDay })) return;
  if (role === 'owner' && one.role !== 'owner' && state.box?.kind !== 'owner') return set({ box: { kind: 'owner' } });
  act(async () => {
    await ask(desk.giveRole({ email: one.email, role, lastDay, note }));
    return role === 'none' ? `${one.email} has no role now.`
      : role === 'guest' ? `${one.email} is a guest until ${dayWords(lastDay)}.`
        : `${one.email} is ${role === 'owner' ? 'an owner' : 'on the team'} now.`;
  });
}

function block(blocked) {
  const one = person(state.open);
  if (!one) return;
  act(async () => {
    await ask(desk.blockAccount({ email: one.email, blocked, note: state.box?.note || '' }));
    return blocked ? `${one.email} is blocked.` : `${one.email} is unblocked.`;
  });
}

function add() {
  const { words, role, lastDay, note } = state.box;
  const { good, bad } = addresses(words);
  const wrong = bad.length ? `Not an email address: ${bad.join(', ')}. Nothing was changed.`
    : !good.length ? 'Type at least one email address.'
      : good.length > 50 ? 'That is more than 50 addresses. Add them in smaller lots.'
        : good.includes(state.me) ? 'Your own address is in the list. You cannot change your own role.'
          : problem({ role, lastDay });
  if (wrong) return set({ box: { ...state.box, wrong } });
  act(async () => {
    const failed = [];
    let done = 0;
    let stopped = '';
    for (const email of good) {
      try {
        await ask(desk.giveRole({ email, role, lastDay, note }));
        done += 1;
      } catch (error) {
        const kind = noKind(error);
        if (kind === 'out') throw error;
        // A service that does not answer, or cannot be reached, is not asked about each of the rest in turn.
        if (kind === 'slow' || kind === 'unreached') {
          stopped = changeWords(error);
          break;
        }
        failed.push(`${email} (${why(error)})`);
      }
    }
    if (stopped) return { oops: true, text: `${done} of ${good.length} done. ${stopped}${failed.length ? ` Refused: ${failed.join('; ')}` : ''}` };
    if (failed.length) return { oops: true, text: `${done} of ${good.length} done. Not done: ${failed.join('; ')}` };
    return `${done === 1 ? good[0] : `${done} people`} ${role === 'guest' ? `${done === 1 ? 'is a guest' : 'are guests'} until ${dayWords(lastDay)}` : `${done === 1 ? 'is' : 'are'} on the team`}.`;
  });
}

function saveLicence(isNew) {
  const form = isNew ? state.box.form : state.licForm;
  const one = isNew ? null : licence(state.lic);
  if (!form || (!isNew && !one)) return undefined;
  const wrong = licenceProblem(form, { named: one?.people.length || 0, isNew, started: one?.started })
    || (!isNew && !licenceChanges(one, form) ? 'Nothing has been changed.' : '');
  if (wrong) return isNew ? set({ box: { ...state.box, wrong } }) : set({ licWrong: wrong });
  const firm = form.firm.trim();
  const sent = { ...form, firm, domain: form.domain.trim().toLowerCase(), note: form.note.trim() };
  return act(async () => {
    const id = await ask(desk.saveLicence({ id: one?.id || null, ...sent }));
    if (isNew) Object.assign(state, { tab: 'licences', lic: id });
    return isNew ? `${firm} has a licence: ${licenceWords(sent)}, to ${dayWords(sent.runsTo)}.` : `${firm}’s licence is saved.`;
  });
}

function put(id, email, on) {
  const one = licence(id);
  if (!one) return undefined;
  if (on && one.people.includes(email)) return set({ said: { text: `${email} is on it already.`, oops: true } });
  if (on && one.kind !== 'firm' && one.people.length >= one.seats) return set({ said: { text: `${one.firm}’s licence allows ${one.seats} ${one.seats === 1 ? 'person' : 'people'} and is full. Allow more, or take someone off.`, oops: true } });
  return act(async () => {
    await ask(desk.putOnLicence({ id, email, on }));
    return on ? `${email} is on ${one.firm}’s licence.` : `${email} is off ${one.firm}’s licence.`;
  });
}

function putTyped() {
  const email = state.addTo.trim().toLowerCase();
  if (!isEmail(email)) return set({ said: { text: email ? 'That is not an email address.' : 'Type an email address.', oops: true } });
  state.addTo = '';
  return put(state.lic, email, true);
}

function end(ended) {
  const one = licence(state.lic);
  if (!one) return;
  act(async () => {
    await ask(desk.endLicence({ id: one.id, ended, note: state.box?.note || '' }));
    return ended ? `${one.firm}’s licence is ended.` : `${one.firm}’s licence runs again.`;
  });
}

// A model's label. The page's own rules are asked first, so most refusals cost no question. The database then
// checks the label by rules of its own, and its no is said in its words. The page holds no list of the words that
// give a model away in any file: for that it has only the names and the words the database sent to this owner.
function changeLabel(one) {
  // The keyboard leaves the button pressed, so the page puts it in the box's field: a label is typed at once.
  document.activeElement?.blur?.();
  set({ box: { kind: 'label', code: one.code, label: labelNow(one, state.letters), note: '', wrong: '' }, said: null });
}

function saveLabel() {
  const box = state.box;
  const one = state.labels.find((row) => row.code === box?.code);
  if (box?.kind !== 'label' || !one) return undefined;
  const label = box.label.trim();
  const wrong = labelProblem(label, one.code, state.labels, state.letters, state.words);
  if (wrong) return set({ box: { ...box, wrong } });
  if (!labelChanges(one, label)) return set({ box: null });
  return act(async () => {
    await ask(desk.setModelLabel(one.code, label, box.note));
    return `Customers now read “${labelReads(label)}” for ${one.code}.`;
  });
}

// A model's real name, kept so that every label is held against it. Customers never read it. The page's own rules are
// asked first, and the database then checks it by its own. The name goes to its one question and nowhere else: not
// into the page's address, not into what the browser keeps, not into a message.
function changeName(one) {
  document.activeElement?.blur?.();
  set({ box: { kind: 'name', code: one.code, name: one.name, wrong: '' }, said: null });
}

// Taking a name out is asked first: once it is out, no label is held against it.
function askNameOut() {
  const box = state.box;
  if (box?.kind !== 'name') return undefined;
  document.activeElement?.blur?.();
  return set({ box: { kind: 'name-out', code: box.code, wrong: '' } });
}

function saveName(out) {
  const box = state.box;
  const one = state.labels.find((row) => row.code === box?.code);
  if (box?.kind !== (out ? 'name-out' : 'name') || !one) return undefined;
  const name = out ? '' : box.name.trim();
  const wrong = out ? '' : nameProblem(name, state.labels);
  if (wrong) return set({ box: { ...box, wrong } });
  if (!nameChanges(one, name)) return set({ box: null });
  return act(async () => {
    await ask(desk.setModelName(one.code, name));
    return name ? `${one.code}’s real name is kept.` : `${one.code}’s real name is taken out.`;
  });
}

// The words that give a model away, added one at a time and taken off the same way. Like a real name, a word goes to
// its one question and nowhere else.
function openWords() {
  document.activeElement?.blur?.();
  set({ box: { kind: 'words', word: '', wrong: '' }, said: null });
}

function addWord() {
  const box = state.box;
  if (box?.kind !== 'words') return undefined;
  const wrong = wordProblem(box.word, state.words, state.labels);
  if (wrong) return set({ box: { ...box, wrong }, said: null });
  const word = wordKept(box.word);
  return act(async () => {
    await ask(desk.setModelGiveaway(word, true));
    return 'The word is on the list.';
  });
}

function takeOff(word) {
  if (state.box?.kind !== 'words' || !state.words.includes(word)) return undefined;
  return act(async () => {
    await ask(desk.setModelGiveaway(word, false));
    return 'The word is off the list.';
  });
}

// ---- Drawing ----

function gate(title, words, more = null) {
  return el('section', { class: 'card gate' }, [el('h1', { text: title }), el('p', { class: 'lead', text: words }), more]);
}

function drawSaid() {
  if (!state.said) return null;
  return el('p', { class: state.said.oops ? 'said oops' : 'said', role: state.said.oops ? 'alert' : 'status', text: state.said.text });
}

function drawRule() {
  return el('section', { class: 'card rule' }, [
    folded('rule', [el('b', { text: state.hasLicences ? 'Roles and licences open the signals.' : 'Roles open the signals.' })], [
      el('p', { text: `An account reads the signals, on the site and by email, only with a role${state.hasLicences ? ' or a licence' : ''}.` }),
    ]),
    // What a role does not do is not folded: without it an owner could think that a role opens or shuts the Engine.
    el('p', { text: 'The Engine does not follow roles yet: it keeps its own list.' }),
  ]);
}

function drawTools(number) {
  return el('div', { class: 'tools' }, [
    el('div', { class: 'chips' }, FILTERS.filter((filter) => !filter.licences || state.hasLicences).map((filter) => button('', () => set({ filter: filter.id }), {
      class: 'chip', 'aria-pressed': String(state.filter === filter.id), 'data-key': `filter-${filter.id}`,
    }, [`${filter.id === 'none' && state.hasLicences ? 'No role or licence' : filter.text} `, el('b', { text: String(number[filter.id]) })]))),
    el('input', {
      type: 'search', placeholder: 'Find an email', 'aria-label': 'Find an email', value: state.search, 'data-key': 'search',
      on: { input: (event) => set({ search: event.target.value }) },
    }),
    button('Add people', () => set({ box: { kind: 'add', words: '', role: 'team', lastDay: dayAfter(today(), 14), note: '', wrong: '' }, said: null }), { class: 'btn first', 'data-key': 'add' }),
  ]);
}

function drawRow(one) {
  const role = roleWords(one);
  const now = holds(one);
  return el('div', { class: `row${state.open === one.email ? ' open' : ''}${now.state === 'blocked' ? ' dim' : ''}`, role: 'row' }, [
    el('div', { class: 'c-who', role: 'cell' }, [
      button(one.email, () => open(one.email), { class: 'name', 'data-key': `row-${one.email}`, 'aria-expanded': String(state.open === one.email) }),
      ...tags(one, state.me).map((tag) => el('span', { class: `tag tag-${tag.id}`, text: tag.text })),
    ]),
    el('div', { class: 'c-role', role: 'cell' }, [
      el('span', { class: `tag role-${now.kept}${now.state === 'live' || now.kept === 'none' ? '' : ' off'}`, text: role.words }),
      role.more ? el('small', { text: role.more }) : null,
    ]),
    state.hasLicences ? drawRowLicence(one) : null,
    el('div', { class: 'c-joined', role: 'cell', text: dayWords(one.joined) || 'Not yet' }),
    el('div', { class: 'c-seen', role: 'cell', text: dayWords(one.seen) || (one.joined ? 'Never' : '') }),
  ]);
}

function drawRowLicence(one) {
  const mine = licencesOf(one, state.licences);
  if (!mine.length) return el('div', { class: 'c-lic none-yet', role: 'cell', text: 'No licence' });
  const first = mine[0];
  const ended = licenceState(first).state !== 'live';
  return el('div', { class: 'c-lic', role: 'cell' }, [
    button(first.firm, () => openLicence(first.id), { class: 'name link', 'data-key': `rowlic-${one.email}` }),
    el('small', { text: `${licenceWords(first)}${ended ? ', ended' : ''}${mine.length > 1 ? `, and ${mine.length - 1} more` : ''}` }),
  ]);
}

function drawPeople() {
  const list = shown(state.people, state, today(), state.licences);
  return el('div', { class: 'pane' }, [
    drawRule(),
    drawTools(counts(state.people, today(), state.licences)),
    state.open ? null : drawSaid(),
    el('div', { class: `list${state.hasLicences ? ' with-lic' : ''}`, role: 'table', 'aria-label': 'People' }, [
      el('div', { class: 'row head', role: 'row' }, ['Person', 'Role', state.hasLicences ? 'Licence' : null, 'Joined', 'Last signed in'].filter(Boolean).map((text) => el('div', { role: 'columnheader', text }))),
      ...list.map(drawRow),
      list.length ? null : el('p', { class: 'none', text: state.people.length ? 'Nobody matches.' : 'Nobody has an account yet.' }),
    ]),
    el('p', { class: 'foot', text: `${list.length} of ${state.people.length} shown. Other tools share this sign-in, so some accounts here may never have used SignalShopper. Days are counted in UTC.` }),
  ]);
}

// `brief` shows the sentence of the chosen role alone. The others' are read out with their names.
function drawChoice(role, form, change, brief = false) {
  return el('label', { class: `choice${form.role === role.id ? ' chosen' : ''}` }, [
    el('input', { type: 'radio', name: 'role', value: role.id, checked: form.role === role.id, 'data-key': `role-${role.id}`, on: { change: () => change({ role: role.id }) } }),
    el('span', {}, [el('b', { text: role.name }), el('small', { class: brief && form.role !== role.id ? 'sr-only' : false, text: role.short })]),
  ]);
}

function drawLastDay(form, change, key) {
  if (form.role !== 'guest') return null;
  return el('div', { class: 'until' }, [
    el('label', { for: `${key}-day`, text: 'Last day' }),
    el('input', { type: 'date', id: `${key}-day`, min: today(), value: form.lastDay, 'data-key': `${key}-day`, on: { change: (event) => change({ lastDay: event.target.value }) } }),
    button('14 days', () => change({ lastDay: dayAfter(today(), 14) }), { 'data-key': `${key}-14` }),
    button('30 days', () => change({ lastDay: dayAfter(today(), 30) }), { 'data-key': `${key}-30` }),
  ]);
}

function drawNote(value, change, key) {
  return el('label', { class: 'note' }, [
    'A note for the history, if you want one',
    el('input', { type: 'text', maxlength: 500, value, 'data-key': `${key}-note`, on: { input: (event) => change(event.target.value) } }),
  ]);
}

function drawPanel() {
  const one = person(state.open);
  if (!one) return null;
  const role = roleWords(one);
  const now = holds(one);
  const why = locked(one, state.me);
  const form = state.form;
  const change = (part) => set({ form: { ...form, ...part }, said: null });
  const wrong = problem(form);
  const past = state.history.filter((line) => line.who === one.email);

  return el('aside', { class: 'panel', 'aria-label': `${one.email}` }, [
    el('div', { class: 'panel-head' }, [
      back(() => toList({ open: '', said: null })),
      el('h2', { text: one.email }),
      button('×', () => toList({ open: '', said: null }), { class: 'close', 'aria-label': 'Close', 'data-key': 'close' }),
    ]),
    drawSaid(),
    el('dl', { class: 'facts' }, [
      el('div', {}, [el('dt', { text: 'Joined' }), el('dd', { text: dayWords(one.joined) || 'Not signed up yet' })]),
      el('div', {}, [el('dt', { text: 'Last signed in' }), el('dd', { text: dayWords(one.seen) || 'Never' })]),
      el('div', {}, [el('dt', { text: 'Signs in with' }), el('dd', { text: one.joined ? WAYS[one.way] || 'Not known' : 'Nothing yet' })]),
      el('div', {}, [el('dt', { text: 'Email' }), el('dd', { text: !one.joined ? 'No account yet' : one.confirmed ? 'Confirmed' : 'Not confirmed' })]),
    ]),
    el('div', { class: 'now' }, [
      el('b', { text: now.state === 'live' || now.kept === 'none' ? role.words : `${role.words}, not in force` }),
      role.more ? el('p', { text: role.more }) : null,
      now.kept === 'none' && now.state === 'blocked' ? el('p', { text: 'Blocked.' }) : null,
      state.hasLicences ? el('p', { text: `${opens(one, state.licences).words}.` }) : null,
    ]),
    why ? el('p', { class: 'why', text: why }) : el('fieldset', { disabled: state.busy }, [
      el('legend', { text: 'Role' }),
      ...ROLES.map((each) => drawChoice(each, form, change, true)),
      drawLastDay(form, change, 'panel'),
      drawNote(form.note, (note) => { form.note = note; }, 'panel'),
      el('p', { class: 'bad', role: 'alert', text: changes(one, form) ? wrong : '' }),
      el('div', { class: 'acts' }, [
        button(state.busy ? 'Saving' : 'Save', save, { class: 'btn first', disabled: state.busy || Boolean(wrong) || !changes(one, form), 'data-key': 'save' }),
      ]),
    ]),
    state.hasLicences ? drawPersonLicences(one) : null,
    why ? null : el('div', { class: 'danger' }, [
      el('b', { text: one.blocked ? 'This account is blocked' : 'Block this account' }),
      el('p', { text: one.blocked
        ? 'Its role does not count. Unblocking gives back what it held.'
        : `A blocked account’s ${state.hasLicences ? 'role and licences stop' : 'role stops'} counting, so it cannot read the signals. It can still sign in, open the Lab, and open the Engine if it is on the Engine’s list. You can unblock it at any time.` }),
      button(one.blocked ? 'Unblock' : 'Block', () => set({ box: { kind: one.blocked ? 'unblock' : 'block', note: '' }, said: null }), { disabled: state.busy, 'data-key': 'block' }),
    ]),
    el('div', { class: 'part' }, [
      el('b', { text: 'History' }),
      past.length ? el('ul', { class: 'past-list' }, past.map((line) => el('li', {}, [
        el('span', { text: line.what }),
        el('small', { text: `${dayWords(line.at)}, by ${line.by}${line.note ? `. ${line.note}` : ''}` }),
      ]))) : el('p', { class: 'why', text: 'No change has been made to this person.' }),
    ]),
  ]);
}

// A person's licences, with a way onto one and off it.
function drawPersonLicences(one) {
  const mine = licencesOf(one, state.licences);
  const free = state.licences.filter((each) => licenceState(each).state === 'live' && !covers(each, one));
  const chosen = free.some((each) => each.id === state.putOn) ? state.putOn : free[0]?.id || '';
  return el('div', { class: 'part' }, [
    el('b', { text: 'Licence' }),
    mine.length ? el('ul', { class: 'on-list' }, mine.map((each) => {
      const runs = runsWords(each);
      return el('li', {}, [
        el('span', {}, [
          button(each.firm, () => openLicence(each.id), { class: 'name link', 'data-key': `mine-${each.id}` }),
          el('small', { text: `${licenceWords(each)}. ${licenceState(each).state === 'live' ? `Runs to ${runs.words}` : runs.more}.` }),
        ]),
        each.people.includes(one.email)
          ? button('Take off', () => put(each.id, one.email, false), { disabled: state.busy, 'data-key': `off-${each.id}` })
          : el('small', { text: 'By their address' }),
      ]);
    })) : el('p', { class: 'why', text: 'On no licence.' }),
    free.length ? el('div', { class: 'until' }, [
      el('select', { 'aria-label': 'A licence to put this person on', 'data-key': 'put-on', on: { change: (event) => { state.putOn = event.target.value; } } },
        free.map((each) => el('option', { value: each.id, text: `${each.firm}: ${licenceWords(each)}`, selected: each.id === chosen ? '' : false }))),
      button('Put on', () => put(free.some((each) => each.id === state.putOn) ? state.putOn : chosen, one.email, true), { disabled: state.busy, 'data-key': 'put' }),
    ]) : null,
  ]);
}

// The fields of a licence, for the panel of one and for the box that adds one.
function drawLicenceForm(form, change, key) {
  const typed = (name) => (event) => { form[name] = event.target.value; };
  return [
    el('label', { class: 'note' }, ['The firm’s name', el('input', { type: 'text', maxlength: 120, value: form.firm, 'data-key': `${key}-firm`, on: { input: typed('firm') } })]),
    el('div', { class: 'kinds' }, KINDS.map((kind) => el('label', { class: `choice${form.kind === kind.id ? ' chosen' : ''}` }, [
      el('input', { type: 'radio', name: `${key}-kind`, value: kind.id, checked: form.kind === kind.id, 'data-key': `${key}-kind-${kind.id}`, on: { change: () => change({ kind: kind.id }) } }),
      el('span', {}, [el('b', { text: kind.name }), el('small', { text: kind.short })]),
    ]))),
    form.kind === 'single' ? el('label', { class: 'note' }, ['The signal',
      el('select', { 'data-key': `${key}-signal`, on: { change: (event) => change({ signal: event.target.value }) } },
        SIGNALS.map((signal) => el('option', { value: signal.id, text: signal.name, selected: signal.id === form.signal ? '' : false })))]) : null,
    form.kind === 'firm'
      ? el('label', { class: 'note' }, ['The firm’s email domain, such as firm.example',
        el('input', { type: 'text', maxlength: 253, value: form.domain, autocapitalize: 'none', spellcheck: 'false', 'data-key': `${key}-domain`, on: { input: typed('domain') } })])
      : el('label', { class: 'note' }, ['People allowed',
        el('input', { type: 'number', min: 1, max: 500, value: form.seats ?? '', 'data-key': `${key}-seats`, on: { input: (event) => { const n = Number.parseInt(event.target.value, 10); form.seats = Number.isNaN(n) ? null : n; } } })]),
    el('div', { class: 'until' }, [
      el('label', { for: `${key}-runs`, text: 'Runs to' }),
      el('input', { type: 'date', id: `${key}-runs`, value: form.runsTo, 'data-key': `${key}-runs`, on: { change: (event) => change({ runsTo: event.target.value }) } }),
      button('14 days', () => change({ runsTo: dayAfter(today(), 14) }), { 'data-key': `${key}-14` }),
      button('30 days', () => change({ runsTo: dayAfter(today(), 30) }), { 'data-key': `${key}-30` }),
      button('One year', () => change({ runsTo: dayAfter(today(), 365) }), { 'data-key': `${key}-365` }),
    ]),
    el('label', { class: 'note' }, ['A note, if you want one', el('input', { type: 'text', maxlength: 500, value: form.note, 'data-key': `${key}-note`, on: { input: typed('note') } })]),
  ];
}

function drawLicences() {
  const soon = state.licences.filter((one) => licenceState(one).soon).length;
  return el('div', { class: 'pane' }, [
    drawRule(),
    el('section', { class: 'card' }, [
      el('p', { text: 'A licence belongs to a firm. It says what the firm bought and the day it runs to, and the people on it see what it opens. This page takes no payment: it records what was agreed.' }),
      el('p', { class: 'why', text: 'A licence ends by itself, the day after its day. Move the day when the firm renews.' }),
      soon ? el('p', { class: 'soon-note', text: `${soon === 1 ? '1 licence ends' : `${soon} licences end`} within 30 days.` }) : null,
    ]),
    el('div', { class: 'tools' }, [
      button('Add a licence', () => set({ box: { kind: 'lic-add', form: blank(), wrong: '' }, said: null }), { class: 'btn first', 'data-key': 'lic-add' }),
    ]),
    state.lic ? null : drawSaid(),
    el('div', { class: 'list lics', role: 'table', 'aria-label': 'Licences' }, [
      el('div', { class: 'row head', role: 'row' }, ['Firm', 'Licence', 'People', 'Started', 'Runs to'].map((text) => el('div', { role: 'columnheader', text }))),
      ...state.licences.map((one) => {
        const runs = runsWords(one);
        return el('div', { class: `row${state.lic === one.id ? ' open' : ''}${licenceState(one).state === 'live' ? '' : ' dim'}`, role: 'row' }, [
          el('div', { role: 'cell' }, [button(one.firm, () => openLicence(one.id), { class: 'name', 'data-key': `lic-${one.id}`, 'aria-expanded': String(state.lic === one.id) })]),
          el('div', { role: 'cell', class: 'c-kind', text: licenceWords(one) }),
          el('div', { role: 'cell', class: 'c-on' }, [seatWords(one), el('span', { class: 'only-phone', text: ' people' })]),
          el('div', { role: 'cell', class: 'c-start', text: dayWords(one.started) }),
          el('div', { role: 'cell', class: 'c-runs' }, [`${runs.words} `, runs.more ? el('span', { class: `tag ${runs.tone}`, text: runs.more }) : null]),
        ]);
      }),
      state.licences.length ? null : el('p', { class: 'none', text: 'No firm has a licence yet.' }),
    ]),
    el('p', { class: 'foot', text: 'Days are counted in UTC.' }),
  ]);
}

function drawLicencePanel() {
  const one = licence(state.lic);
  if (!one || !state.licForm) return null;
  const form = state.licForm;
  const now = licenceState(one);
  const runs = runsWords(one);
  const change = (part) => set({ licForm: { ...form, ...part }, licWrong: '', said: null });
  const held = onLicence(one);
  const past = state.history.filter((line) => line.who === one.firm);

  return el('aside', { class: 'panel', 'aria-label': one.firm }, [
    el('div', { class: 'panel-head' }, [
      back(() => toList({ lic: '', said: null })),
      el('h2', { text: one.firm }),
      button('×', () => toList({ lic: '', said: null }), { class: 'close', 'aria-label': 'Close', 'data-key': 'close' }),
    ]),
    drawSaid(),
    el('div', { class: 'now' }, [
      el('b', { text: licenceWords(one) }),
      el('p', { text: now.state === 'live' ? `Runs to ${runs.words}${runs.more ? `. ${runs.more}.` : '.'}` : `${runs.more}. It ran to ${runs.words}.` }),
    ]),
    el('fieldset', { disabled: state.busy }, [
      el('legend', { text: 'The licence' }),
      ...drawLicenceForm(form, change, 'lic'),
      el('p', { class: 'bad', role: 'alert', text: state.licWrong }),
      el('div', { class: 'acts' }, [button(state.busy ? 'Saving' : 'Save', () => saveLicence(false), { class: 'btn first', disabled: state.busy, 'data-key': 'lic-save' })]),
    ]),
    el('div', { class: 'part' }, [
      el('b', { text: `People on it: ${seatWords(one)}` }),
      held.length ? el('ul', { class: 'on-list' }, held.map(({ email, named }) => el('li', {}, [
        person(email) ? button(email, () => open(email), { class: 'name link', 'data-key': `on-${email}` }) : el('span', { class: 'name', text: email }),
        named ? button('Take off', () => put(one.id, email, false), { disabled: state.busy, 'data-key': `takeoff-${email}` }) : el('small', { text: 'By their address' }),
      ]))) : el('p', { class: 'why', text: one.kind === 'firm' ? `Nobody with a confirmed email at ${one.domain} has signed up yet.` : 'Nobody is on it yet.' }),
      now.state === 'live' ? el('div', { class: 'until' }, [
        el('input', { type: 'text', placeholder: 'Email address', 'aria-label': 'An email address to put on this licence', value: state.addTo, autocapitalize: 'none', spellcheck: 'false', 'data-key': 'lic-email',
          on: { input: (event) => { state.addTo = event.target.value; }, keydown: (event) => { if (event.key === 'Enter') putTyped(); } } }),
        button('Put on', putTyped, { disabled: state.busy, 'data-key': 'lic-put' }),
      ]) : el('p', { class: 'why', text: 'Nobody can be put on a licence that has ended.' }),
    ]),
    el('div', { class: 'danger' }, now.state === 'live' ? [
      el('b', { text: 'End this licence early' }),
      el('p', { text: 'Its people stop seeing what it opens. You can start it again while its day has not passed.' }),
      button('End it', () => set({ box: { kind: 'lic-end', note: '' }, said: null }), { disabled: state.busy, 'data-key': 'lic-end' }),
    ] : now.state === 'early' ? [
      el('b', { text: 'This licence was ended early' }),
      el('p', { text: 'Starting it again gives its people back what it opens, until the day it runs to.' }),
      button('Start it again', () => set({ box: { kind: 'lic-start', note: '' }, said: null }), { disabled: state.busy, 'data-key': 'lic-start' }),
    ] : [
      el('b', { text: 'This licence has ended' }),
      el('p', { text: 'To bring it back, move the day it runs to and save.' }),
    ]),
    el('div', { class: 'part' }, [
      el('b', { text: 'History' }),
      past.length ? el('ul', { class: 'past-list' }, past.map((line) => el('li', {}, [
        el('span', { text: line.what }),
        el('small', { text: `${dayWords(line.at)}, by ${line.by}${line.note ? `. ${line.note}` : ''}` }),
      ]))) : el('p', { class: 'why', text: 'No change has been made to this licence.' }),
    ]),
  ]);
}

// What a role's sentence says beyond the grid. Its first part is what the role opens, which the grid says beside it;
// a sentence of one part stays whole.
function beyondGrid(role) {
  const [first, ...more] = role.short.split('. ');
  return more.length ? more.join('. ') : first;
}

function drawRoles() {
  const opens = {
    none: ['What a licence gives', 'No', 'No'],
    guest: ['Everything, until the last day', 'No', 'No'],
    team: ['Everything', 'Yes', 'No'],
    owner: ['Everything', 'Yes', 'Yes'],
  };
  return el('div', { class: 'pane' }, [
    drawRule(),
    el('div', { class: 'card roles', role: 'table', 'aria-label': 'Roles' }, [
      el('div', { class: 'role-row head', role: 'row' }, ['', 'Signals', 'The Engine', 'This page', ''].map((text) => el('div', { role: 'columnheader', text }))),
      ...ROLES.map((role) => el('div', { class: 'role-row', role: 'row' }, [
        el('div', { class: 'role-head', role: 'rowheader' }, [el('b', { text: role.name }), el('span', { class: `tag role-${role.id}`, text: `${state.people.filter((one) => holds(one).role === role.id && one.joined).length} now` })]),
        ...opens[role.id].map((text) => el('div', { class: text === 'Yes' ? 'yes' : false, role: 'cell', text })),
        el('div', { class: 'role-more', role: 'cell', text: beyondGrid(role) }),
      ])),
    ]),
    el('section', { class: 'card notes' }, [
      folded('rules', [
        el('h2', { text: 'The rules' }),
        el('span', { text: 'There is always an owner. Nobody changes their own role, so the owner who is asking is still one afterwards.' }),
      ], [el('ul', {}, [
        'A role counts only once the person has signed up and confirmed their email.',
        'You can give a role to an address before it signs up. It waits for them.',
        'A guest’s time ends by itself, the day after the last day. Days are counted in UTC.',
        'A blocked account’s role does not count. Unblocking gives it back.',
        'Every change is in History, with who made it. Nobody can edit History.',
        'A person sees the larger of their role and their licences.',
        'The table above is what each role is for. The signals follow it. The Engine does not yet: it keeps its own list.',
      ].map((text) => el('li', { text })))]),
    ]),
  ]);
}

function drawHistory() {
  return el('div', { class: 'pane' }, [
    drawSaid(),
    el('div', { class: 'list hist', role: 'table', 'aria-label': 'History' }, [
      el('div', { class: 'row head', role: 'row' }, ['When', 'Who it was done to', 'What', 'By', 'Note'].map((text) => el('div', { role: 'columnheader', text }))),
      ...state.history.map((line) => el('div', { class: 'row', role: 'row' }, [
        el('div', { role: 'cell', text: dayWords(line.at) }),
        el('div', { role: 'cell' }, [person(line.who)
          ? button(line.who, () => { state.filter = 'all'; state.search = ''; open(line.who); }, { class: 'name', 'data-key': `hist-${line.who}-${line.at}` })
          : state.licences.some((one) => one.firm === line.who)
            ? button(line.who, () => openLicence(state.licences.find((one) => one.firm === line.who).id), { class: 'name', 'data-key': `hist-${line.who}-${line.at}` })
            : el('span', { class: 'name', text: line.who })]),
        el('div', { role: 'cell', text: line.what }),
        el('div', { role: 'cell', class: 'by' }, [el('span', { class: 'only-phone', text: 'By ' }), line.by]),
        el('div', { role: 'cell', class: 'by', text: line.note }),
      ])),
      state.history.length ? null : el('p', { class: 'none', text: 'No change has been made yet.' }),
    ]),
    el('p', { class: 'foot', text: 'The newest is first. The page shows the last 500 changes.' }),
  ]);
}

// Each model, its name as the database sent it, and what customers read in its place. The name is drawn as text,
// for an owner, and is kept nowhere but in this page while it is open.
function drawLabels() {
  return el('div', { class: 'pane' }, [
    el('section', { class: 'card about' }, [
      el('b', { text: 'Customers read a label, and never a model’s name.' }),
      el('p', { text: 'A card says the label and the word “model”. A model’s name is shown on this page only, to owners.' }),
    ]),
    ['label', 'name', 'name-out', 'words'].includes(state.box?.kind) ? null : drawSaid(), // what was refused is said in its box, once
    el('div', { class: 'tools' }, [
      button('', openWords, { class: 'btn', 'data-key': 'words' }, ['Words that give a model away', el('b', { text: String(state.words.length) })]),
    ]),
    el('div', { class: 'list labels', role: 'table', 'aria-label': 'Labels' }, [
      el('div', { class: 'row head', role: 'row' }, ['Code', 'Model’s name', 'Customers read', 'Change'].map((text) => el('div', { role: 'columnheader', text }))),
      ...state.labels.map((one) => el('div', { class: 'row', role: 'row' }, [
        el('div', { role: 'cell', class: 'c-code', text: one.code }),
        // A model with no real name kept has an empty cell, which a phone does not draw (assets/admin-page.css).
        el('div', { role: 'cell', class: one.name ? 'c-name' : 'c-name no-name' }, one.name ? [el('span', { class: 'only-phone', text: 'Model’s name: ' }), one.name] : []),
        el('div', { role: 'cell', class: 'c-reads' }, [el('span', { class: 'only-phone', text: 'Customers read: ' }), el('b', { text: labelReads(labelNow(one, state.letters), state.unlabelled) })]),
        el('div', { role: 'cell', class: 'c-act' }, [
          button('Name', () => changeName(one), { class: 'btn', 'aria-label': `Change the real name of ${one.code}`, 'data-key': `name-${one.code}` }),
          button('Label', () => changeLabel(one), { class: 'btn', 'aria-label': `Change the label for ${one.code}`, 'data-key': `label-${one.code}` }),
        ]),
      ])),
      state.labels.length ? null : el('p', { class: 'none', text: 'No model is listed yet.' }),
    ]),
  ]);
}

function drawBox() {
  const box = state.box;
  if (!box) return null;
  const one = person(state.open);
  const close = () => set({ box: null });
  const sheet = (title, children) => [
    el('div', { class: 'veil', on: { click: close } }),
    el('div', { class: 'box', role: 'dialog', 'aria-modal': 'true', 'aria-label': title }, [el('h2', { text: title }), ...children]),
  ];
  if (box.kind === 'owner' && one) {
    return sheet(`Make ${one.email} an owner?`, [
      el('p', { text: 'An owner gives and takes every role, yours included, and can block any account. You cannot undo it alone if they then take your role.' }),
      el('div', { class: 'acts' }, [
        button(state.busy ? 'Saving' : 'Make an owner', save, { class: 'btn first', disabled: state.busy, 'data-key': 'box-yes' }),
        button('Cancel', close, { class: 'btn', 'data-key': 'box-no' }),
      ]),
    ]);
  }
  if ((box.kind === 'block' || box.kind === 'unblock') && one) {
    const blocking = box.kind === 'block';
    return sheet(blocking ? `Block ${one.email}?` : `Unblock ${one.email}?`, [
      el('p', { text: blocking
        ? `Its role stops counting${one.role ? ` (${roleName(one.role)})` : ''}. You can unblock it at any time.`
        : `It gets back what it held${one.role ? ` (${roleName(one.role)})` : ''}.` }),
      drawNote(box.note, (note) => { box.note = note; }, 'box'),
      el('div', { class: 'acts' }, [
        button(state.busy ? 'Saving' : blocking ? 'Block' : 'Unblock', () => block(blocking), { class: 'btn first', disabled: state.busy, 'data-key': 'box-yes' }),
        button('Cancel', close, { class: 'btn', 'data-key': 'box-no' }),
      ]),
    ]);
  }
  const model = box.kind === 'label' ? state.labels.find((row) => row.code === box.code) : null;
  if (model && !model.name) {
    // Names first: a label is held against its own model's real name, so none is typed until that name is kept.
    return sheet(`Change the label for ${model.code}`, [
      el('p', { text: namesFirst(model.code) }),
      el('div', { class: 'acts' }, [
        button('Keep its real name', () => changeName(model), { class: 'btn first', 'data-key': 'box-yes' }),
        button('Cancel', close, { class: 'btn', 'data-key': 'box-no' }),
      ]),
    ]);
  }
  if (model) {
    const typed = box.label.trim();
    return sheet(`Change the label for ${model.code}`, [
      model.name ? el('p', { text: `Its name is ${model.name}. Customers never read that.` }) : null,
      el('label', { for: 'label-words', text: 'Label' }),
      el('input', {
        id: 'label-words', type: 'text', maxlength: LABEL_MOST, autocomplete: 'off', value: box.label, disabled: state.busy, 'data-key': 'label-words',
        on: { input: (event) => set({ box: { ...box, label: event.target.value, wrong: '' } }) },
      }),
      el('p', { class: 'why', text: typed ? `Customers will read “${labelReads(typed)}”.` : '' }),
      drawNote(box.note, (note) => { box.note = note; }, 'label'),
      el('p', { class: 'bad', role: 'alert', text: box.wrong || '' }),
      el('div', { class: 'acts' }, [
        button(state.busy ? 'Saving' : 'Save the label', saveLabel, { class: 'btn first', disabled: state.busy, 'data-key': 'box-yes' }),
        button('Cancel', close, { class: 'btn', 'data-key': 'box-no' }),
      ]),
    ]);
  }
  const named = box.kind === 'name' ? state.labels.find((row) => row.code === box.code) : null;
  if (named) {
    return sheet(`The real name of ${named.code}`, [
      el('p', { text: 'Customers never read it. Every label is held against the names kept here.' }),
      el('label', { for: 'name-words', text: 'Real name' }),
      el('input', {
        id: 'name-words', type: 'text', maxlength: NAME_MOST, autocomplete: 'off', autocorrect: 'off', autocapitalize: 'off', spellcheck: 'false', value: box.name, disabled: state.busy, 'data-key': 'name-words',
        on: { input: (event) => set({ box: { ...box, name: event.target.value, wrong: '' } }) },
      }),
      el('p', { class: 'bad', role: 'alert', text: box.wrong || '' }),
      el('div', { class: 'acts' }, [
        button(state.busy ? 'Saving' : 'Save the name', () => saveName(false), { class: 'btn first', disabled: state.busy, 'data-key': 'box-yes' }),
        named.name ? button('Take it out', askNameOut, { class: 'btn', disabled: state.busy, 'data-key': 'name-out' }) : null,
        button('Cancel', close, { class: 'btn', 'data-key': 'box-no' }),
      ]),
    ]);
  }
  const outOf = box.kind === 'name-out' ? state.labels.find((row) => row.code === box.code && row.name) : null;
  if (outOf) {
    return sheet(`Take ${outOf.code}’s real name out?`, [
      el('p', { text: `Once it is out, no label is held against it, and ${outOf.code} takes no new label until a real name is kept again.` }),
      el('p', { class: 'bad', role: 'alert', text: box.wrong || '' }),
      el('div', { class: 'acts' }, [
        button(state.busy ? 'Saving' : 'Take it out', () => saveName(true), { class: 'btn first', disabled: state.busy, 'data-key': 'box-yes' }),
        button('Cancel', close, { class: 'btn', 'data-key': 'box-no' }),
      ]),
    ]);
  }
  if (box.kind === 'words' && state.hasLabels) {
    return sheet('Words that give a model away', [
      el('p', { text: 'A label that holds one of these is refused. List each word that would give a model away and is in no real name, such as an author’s name or a short form. Customers never read them.' }),
      state.words.length ? el('ul', { class: 'on-list' }, state.words.map((word) => el('li', {}, [
        el('span', { text: word }),
        button('Take off', () => takeOff(word), { disabled: state.busy, 'aria-label': `Take ${word} off the list`, 'data-key': `word-${word}` }),
      ]))) : el('p', { class: 'none-yet', text: 'No word is listed yet.' }),
      el('label', { for: 'list-word', text: 'A word to add' }),
      el('div', { class: 'until' }, [
        el('input', {
          id: 'list-word', type: 'text', maxlength: WORD_MOST, autocomplete: 'off', autocorrect: 'off', autocapitalize: 'off', spellcheck: 'false', value: box.word, disabled: state.busy, 'data-key': 'list-word',
          on: { input: (event) => set({ box: { ...box, word: event.target.value, wrong: '' } }), keydown: (event) => { if (event.key === 'Enter') addWord(); } },
        }),
        button(state.busy ? 'Saving' : 'Add the word', addWord, { class: 'btn first', disabled: state.busy, 'data-key': 'box-yes' }),
      ]),
      el('p', { class: 'bad', role: 'alert', text: box.wrong || '' }),
      drawSaid(),
      el('div', { class: 'acts' }, [button('Close', close, { class: 'btn', 'data-key': 'box-no' })]),
    ]);
  }
  const held = licence(state.lic);
  if (box.kind === 'lic-add') {
    const change = (part) => set({ box: { ...box, form: { ...box.form, ...part }, wrong: '' } });
    return sheet('Add a licence', [
      el('fieldset', { disabled: state.busy }, drawLicenceForm(box.form, change, 'new')),
      el('p', { class: 'why', text: 'It starts today. You put its people on once it is added.' }),
      el('p', { class: 'bad', role: 'alert', text: box.wrong || '' }),
      el('div', { class: 'acts' }, [
        button(state.busy ? 'Saving' : 'Add the licence', () => saveLicence(true), { class: 'btn first', disabled: state.busy, 'data-key': 'box-yes' }),
        button('Cancel', close, { class: 'btn', 'data-key': 'box-no' }),
      ]),
    ]);
  }
  if ((box.kind === 'lic-end' || box.kind === 'lic-start') && held) {
    const ending = box.kind === 'lic-end';
    const on = onLicence(held);
    return sheet(ending ? `End ${held.firm}’s licence?` : `Start ${held.firm}’s licence again?`, [
      el('p', { text: !on.length ? 'Nobody is on it.'
        : ending ? `${on.length === 1 ? 'This person stops' : `These ${on.length} people stop`} seeing what it opens:`
          : `It runs to ${dayWords(held.runsTo)}. ${on.length === 1 ? 'This person sees' : `These ${on.length} people see`} what it opens again:` }),
      on.length ? el('ul', { class: 'lose' }, [
        ...on.slice(0, 8).map(({ email }) => el('li', { text: email })),
        on.length > 8 ? el('li', { text: `and ${on.length - 8} more` }) : null,
      ]) : null,
      drawNote(box.note, (note) => { box.note = note; }, 'box'),
      el('div', { class: 'acts' }, [
        button(state.busy ? 'Saving' : ending ? 'End it' : 'Start it again', () => end(ending), { class: 'btn first', disabled: state.busy, 'data-key': 'box-yes' }),
        button('Cancel', close, { class: 'btn', 'data-key': 'box-no' }),
      ]),
    ]);
  }
  if (box.kind === 'add') {
    const change = (part) => set({ box: { ...box, ...part, wrong: '' } });
    return sheet('Add people', [
      el('p', { class: 'lead', text: 'Give a role to people by their email. Someone who has not signed up yet gets it when they do, once their email is confirmed.' }),
      el('label', { for: 'add-words', text: 'Email addresses, one on a line or with commas between' }),
      el('textarea', { id: 'add-words', rows: 4, value: box.words, 'data-key': 'add-words', on: { input: (event) => { box.words = event.target.value; } } }),
      el('fieldset', { disabled: state.busy }, [
        el('legend', { text: 'Role' }),
        ...ROLES.filter((role) => role.id === 'team' || role.id === 'guest').map((role) => drawChoice(role, box, change)),
        drawLastDay(box, change, 'add'),
      ]),
      el('p', { class: 'why', text: 'An owner is made one at a time, from the person’s own row.' }),
      drawNote(box.note, (note) => { box.note = note; }, 'add'),
      el('p', { class: 'bad', role: 'alert', text: box.wrong || '' }),
      el('div', { class: 'acts' }, [
        button(state.busy ? 'Saving' : 'Give the role', add, { class: 'btn first', disabled: state.busy, 'data-key': 'box-yes' }),
        button('Cancel', close, { class: 'btn', 'data-key': 'box-no' }),
      ]),
    ]);
  }
  return null;
}

function drawIn() {
  const panel = state.tab === 'people' ? drawPanel() : state.tab === 'licences' ? drawLicencePanel() : null;
  return [
    el('div', { class: 'top' }, [
      el('h1', { text: 'Admin' }),
      el('p', { class: 'lead', text: state.hasLicences ? 'Who has an account, the roles you give and the licences firms hold.' : 'Who has an account, and the roles you give.' }),
    ]),
    el('div', { class: 'tabs', role: 'tablist' }, TABS.filter((tab) => (tab.id !== 'licences' || state.hasLicences) && (tab.id !== 'labels' || state.hasLabels)).map((tab) => button(tab.text, () => set({ tab: tab.id, said: null }), {
      role: 'tab', 'aria-selected': String(state.tab === tab.id), 'data-key': `tab-${tab.id}`,
    }))),
    el('div', { class: `main${panel ? ' with-panel' : ''}` }, [
      state.tab === 'people' ? drawPeople() : state.tab === 'licences' ? drawLicences() : state.tab === 'roles' ? drawRoles() : state.tab === 'labels' ? drawLabels() : drawHistory(),
      panel,
    ]),
    ...(drawBox() || []),
  ];
}

function render() {
  // The thing the person was at keeps the keyboard, though the page is drawn again around it.
  const at = document.activeElement;
  const key = at?.dataset?.key;
  const place = key && 'selectionStart' in at && at.type !== 'date' ? [at.selectionStart, at.selectionEnd] : null;

  const drawn = state.gate === 'wait' ? [gate('Admin', 'Checking whether this page is for you.')]
    : state.gate === 'out' ? [gate('You are signed out', 'Your sign-in has ended. Sign in again to open this page.', el('a', { href: signInAddress(), text: 'Sign in', 'data-key': 'sign-in' }))]
    : state.gate === 'no' ? [gate('This page is for SignalShopper’s owners', `You are signed in as ${state.me}, and that account is not an owner. If it should be, ask an owner to make it one.`, el('a', { href: '/account.html', text: 'Your account' }))]
      : state.gate === 'off' ? [gate('Roles are not turned on yet', 'The site or its database does not have roles yet, so there is nothing to manage here.')]
        : state.gate === 'error' ? [gate('The page could not be loaded', state.said?.text || 'The service did not answer.', button('Try again', () => enter(), { class: 'btn', 'data-key': 'again' }))]
          : drawIn();
  app.replaceChildren(...drawn);

  const again = key && [...app.querySelectorAll('[data-key]')].find((node) => node.dataset.key === key);
  if (again) {
    again.focus({ preventScroll: true });
    if (place) try { again.setSelectionRange(...place); } catch { /* not a field that keeps a place */ }
  } else if (state.box) {
    app.querySelector('.box [data-key="add-words"], .box [data-key="new-firm"], .box [data-key="label-words"], .box [data-key="name-words"], .box [data-key="list-word"], .box [data-key="box-no"]')?.focus({ preventScroll: true });
  }
}

// ---- Who is here ----

// Finds out whether the page is for the person, and draws it if it is. `email` is who the header says is
// signed in. Without it the page asks the account's script itself, so it does not wait on the header's own
// questions: first when the page opens, and again when "Try again" is pressed.
// The whole of it has one time limit. With no answer in that time the page says it could not check.
async function enter(email) {
  turn += 1;
  const mine = turn;
  asked = email || undefined;
  Object.assign(state, { gate: 'wait', me: (email || '').toLowerCase(), open: '', lic: '', licForm: null, box: null, said: null, busy: false, people: [], history: [], licences: [], hasLicences: false, labels: [], words: [], hasLabels: false, letters: [], unlabelled: '' });
  render();
  let reading = false; // true once the database has said this person is an owner, and the lists are being read
  const finding = async () => {
    desk = await theDesk();
    const who = email ?? (await desk?.who().catch(() => null))?.email ?? '';
    if (mine !== turn) return undefined; // somebody else signed in meanwhile, or the limit has passed
    if (!who) return leave();
    asked = who;
    state.me = who.toLowerCase();
    if (!desk?.accessRole) return set({ gate: 'off' });
    const role = await desk.accessRole();
    if (mine !== turn) return undefined;
    if (role !== 'owner') return set({ gate: 'no' });
    reading = true;
    const lists = await read();
    if (mine !== turn) return undefined;
    take(lists);
    return set({ gate: 'in' });
  };
  try {
    await within(finding());
  } catch (error) {
    if (mine !== turn) return;
    if (noKind(error) === 'out') { signedOut(); return; }
    turn += 1; // whatever was asked is given up, so an answer that comes later changes nothing
    const next = gateFor(error, reading);
    set({ gate: next.gate, said: next.words ? { text: next.words, oops: true } : null });
  }
}

// The header says who is signed in each time it finds out, and again when that changes.
function heard({ email }) {
  if (!email) {
    if (state.gate === 'out') return undefined; // the page has said so
    if (asked) return signedOut(); // somebody was signed in here, and is not now
    if (state.gate === 'wait') return undefined; // the page is asking for itself, and will find the same
    return leave();
  }
  if (email === asked) return undefined;
  if (!asked && state.gate === 'wait') return undefined; // the page is asking for itself
  return enter(email);
}

document.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape' || state.gate !== 'in' || state.busy) return;
  if (state.box) set({ box: null });
  else if (state.tab === 'licences' && state.lic) toList({ lic: '', said: null });
  else if (state.tab === 'people' && state.open) toList({ open: '', said: null });
});
document.addEventListener('signalshopper:account', (event) => heard(event.detail));
enter();
