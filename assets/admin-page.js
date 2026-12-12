// The admin page (/admin/): who has an account, and the roles SignalShopper's owners give.
//
// Signed in is not let in. The page shows nothing until the database has answered that this person is
// an owner (ss_access_role), and everything it then shows or changes is asked of the database as that
// person. The database checks again each time, so a person who is not an owner gets nothing by opening
// this page, by changing it in their browser, or by asking the database themself.
//
// Who is signed in comes from the site's header (assets/site-header.js), and so does the link to the
// database. The rules in the page's words are in assets/admin-rules.js. Nothing a person typed or the
// database sent is ever written into the page as HTML: every word goes in as text.

import { account, theDesk } from '/assets/site-header.js';
import {
  ROLES, FILTERS, roleName, today, dayAfter, dayWords, holds, roleWords, tags, counts, shown, addresses, problem, locked, changes,
} from '/assets/admin-rules.js';

const SIGN_IN = '/sign-in.html';
const app = document.getElementById('app');
const TABS = [{ id: 'people', text: 'People' }, { id: 'roles', text: 'Roles' }, { id: 'history', text: 'History' }];
const WAYS = { email: 'A password', google: 'Google' };

let desk = null;
let asked; // the email the database was last asked about
const state = {
  gate: 'wait', // wait, no (not an owner), off (roles are not turned on), error, in
  me: '',
  tab: 'people',
  filter: 'all',
  search: '',
  open: '', // the address whose panel is open
  form: { role: 'none', lastDay: '', note: '' },
  box: null, // { kind: 'owner' | 'block' | 'unblock' | 'add', ... }
  people: [],
  history: [],
  said: null, // { text, oops } the last thing done, or what went wrong
  busy: false,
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
const button = (text, heard, attrs = {}) => el('button', { type: 'button', text, on: { click: heard }, ...attrs });

const person = (email) => state.people.find((one) => one.email === email) || null;

function set(change) {
  Object.assign(state, change);
  render();
}

function open(email) {
  const one = person(email);
  set({ open: one ? email : '', said: null, form: { role: one?.role || 'none', lastDay: one?.lastDay || '', note: '' } });
}

// ---- Asking the database ----

async function load() {
  const [people, history] = await Promise.all([desk.accessPeople(), desk.accessChanges(500)]);
  state.people = people;
  state.history = history;
  if (state.open && !person(state.open)) state.open = '';
}

// Does one thing, then reads the list again, so the page shows what the database holds and not what it was asked.
async function act(doing) {
  if (state.busy) return;
  set({ busy: true, said: null });
  let said = null;
  try {
    said = { text: await doing() };
  } catch (error) {
    if (error?.signedOut) return leave();
    said = { text: error?.message || 'That did not work. Try again.', oops: true };
  }
  try {
    await load();
  } catch (error) {
    if (error?.signedOut) return leave();
    said = { text: `${said.oops ? `${said.text} ` : ''}The list could not be read again. Load the page again to see it as it is.`, oops: true };
  }
  const kept = person(state.open);
  set({ busy: false, said, box: null, form: kept ? { role: kept.role || 'none', lastDay: kept.lastDay || '', note: '' } : state.form });
}

const leave = () => location.replace(`${SIGN_IN}?next=${encodeURIComponent(location.pathname)}`);

function save() {
  const one = person(state.open);
  const { role, lastDay, note } = state.form;
  if (!one || problem({ role, lastDay }) || !changes(one, { role, lastDay })) return;
  if (role === 'owner' && one.role !== 'owner' && state.box?.kind !== 'owner') return set({ box: { kind: 'owner' } });
  act(async () => {
    await desk.giveRole({ email: one.email, role, lastDay, note });
    return role === 'none' ? `${one.email} has no role now.`
      : role === 'guest' ? `${one.email} is a guest until ${dayWords(lastDay)}.`
        : `${one.email} is ${role === 'owner' ? 'an owner' : 'on the team'} now.`;
  });
}

function block(blocked) {
  const one = person(state.open);
  if (!one) return;
  act(async () => {
    await desk.blockAccount({ email: one.email, blocked, note: state.box?.note || '' });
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
    for (const email of good) {
      try {
        await desk.giveRole({ email, role, lastDay, note });
      } catch (error) {
        if (error?.signedOut) throw error;
        failed.push(`${email} (${error?.message || 'refused'})`);
      }
    }
    const done = good.length - failed.length;
    if (failed.length) throw new Error(`${done} of ${good.length} done. Not done: ${failed.join('; ')}`);
    return `${done === 1 ? good[0] : `${done} people`} ${role === 'guest' ? `${done === 1 ? 'is a guest' : 'are guests'} until ${dayWords(lastDay)}` : `${done === 1 ? 'is' : 'are'} on the team`}.`;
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
  return el('section', { class: 'card rule' }, [el('div', {}, [
    el('b', { text: 'Roles do not open anything yet.' }),
    el('p', { text: 'During testing anyone signed in sees every signal, and the Engine keeps its own list. Roles are kept from now on, so they are ready when those two follow them.' }),
  ])]);
}

function drawTools(number) {
  return el('div', { class: 'tools' }, [
    ...FILTERS.map((filter) => button('', () => set({ filter: filter.id }), {
      class: 'chip', 'aria-pressed': String(state.filter === filter.id), 'data-key': `filter-${filter.id}`,
    })).map((chip, index) => {
      chip.append(`${FILTERS[index].text} `, el('b', { text: String(number[FILTERS[index].id]) }));
      return chip;
    }),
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
    el('div', { class: 'c-joined', role: 'cell', text: dayWords(one.joined) || 'Not yet' }),
    el('div', { class: 'c-seen', role: 'cell', text: dayWords(one.seen) || (one.joined ? 'Never' : '') }),
  ]);
}

function drawPeople() {
  const list = shown(state.people, state);
  return el('div', { class: 'pane' }, [
    drawRule(),
    drawTools(counts(state.people)),
    drawSaid(),
    el('div', { class: 'list', role: 'table', 'aria-label': 'People' }, [
      el('div', { class: 'row head', role: 'row' }, ['Person', 'Role', 'Joined', 'Last signed in'].map((text) => el('div', { role: 'columnheader', text }))),
      ...list.map(drawRow),
      list.length ? null : el('p', { class: 'none', text: state.people.length ? 'Nobody matches.' : 'Nobody has an account yet.' }),
    ]),
    el('p', { class: 'foot', text: `${list.length} of ${state.people.length} shown. Other tools share this sign-in, so some accounts here may never have used SignalShopper. Days are counted in UTC.` }),
  ]);
}

function drawChoice(role, form, change) {
  return el('label', { class: `choice${form.role === role.id ? ' chosen' : ''}` }, [
    el('input', { type: 'radio', name: 'role', value: role.id, checked: form.role === role.id, 'data-key': `role-${role.id}`, on: { change: () => change({ role: role.id }) } }),
    el('span', {}, [el('b', { text: role.name }), el('small', { text: role.short })]),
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
      el('h2', { text: one.email }),
      button('×', () => set({ open: '', said: null }), { class: 'close', 'aria-label': 'Close', 'data-key': 'close' }),
    ]),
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
    ]),
    why ? el('p', { class: 'why', text: why }) : el('fieldset', { disabled: state.busy }, [
      el('legend', { text: 'Role' }),
      ...ROLES.map((each) => drawChoice(each, form, change)),
      drawLastDay(form, change, 'panel'),
      drawNote(form.note, (note) => { form.note = note; }, 'panel'),
      el('p', { class: 'bad', role: 'alert', text: changes(one, form) ? wrong : '' }),
      el('div', { class: 'acts' }, [
        button(state.busy ? 'Saving' : 'Save', save, { class: 'btn first', disabled: state.busy || Boolean(wrong) || !changes(one, form), 'data-key': 'save' }),
      ]),
    ]),
    why ? null : el('div', { class: 'danger' }, [
      el('b', { text: one.blocked ? 'This account is blocked' : 'Block this account' }),
      el('p', { text: one.blocked
        ? 'Its role does not count. Unblocking gives back what it held.'
        : 'A blocked account’s role stops counting, and it can be undone. It does not yet stop the account signing in, or reading what anyone signed in can read.' }),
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

function drawRoles() {
  const opens = {
    none: ['What a licence gives', 'No', 'No'],
    guest: ['Everything, until the last day', 'No', 'No'],
    team: ['Everything', 'Yes', 'No'],
    owner: ['Everything', 'Yes', 'Yes'],
  };
  return el('div', { class: 'pane' }, [
    drawRule(),
    el('div', { class: 'roles' }, ROLES.map((role) => el('section', { class: 'card role-card' }, [
      el('div', { class: 'role-head' }, [el('h2', { text: role.name }), el('span', { class: `tag role-${role.id}`, text: `${state.people.filter((one) => holds(one).role === role.id && one.joined).length} now` })]),
      el('p', { text: role.short }),
      el('dl', {}, ['Signals', 'The Engine', 'This page'].map((name, index) => el('div', {}, [
        el('dt', { text: name }), el('dd', { class: opens[role.id][index] === 'Yes' ? 'yes' : '', text: opens[role.id][index] }),
      ]))),
    ]))),
    el('section', { class: 'card notes' }, [
      el('h2', { text: 'The rules' }),
      el('ul', {}, [
        'There is always an owner. Nobody changes their own role, so the owner who is asking is still one afterwards.',
        'A role counts only once the person has signed up and confirmed their email.',
        'You can give a role to an address before it signs up. It waits for them.',
        'A guest’s time ends by itself, the day after the last day. Days are counted in UTC.',
        'A blocked account’s role does not count. Unblocking gives it back.',
        'Every change is in History, with who made it. Nobody can edit History.',
        'The table above is what each role is for. Until the signals and the Engine follow roles, a role changes nothing a person sees.',
      ].map((text) => el('li', { text }))),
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
          ? button(line.who, () => { state.tab = 'people'; state.filter = 'all'; state.search = ''; open(line.who); }, { class: 'name', 'data-key': `hist-${line.who}-${line.at}` })
          : el('span', { class: 'name', text: line.who })]),
        el('div', { role: 'cell', text: line.what }),
        el('div', { role: 'cell', class: 'by', text: line.by }),
        el('div', { role: 'cell', class: 'by', text: line.note }),
      ])),
      state.history.length ? null : el('p', { class: 'none', text: 'No change has been made yet.' }),
    ]),
    el('p', { class: 'foot', text: 'The newest is first. The page shows the last 500 changes.' }),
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
  const panel = state.tab === 'people' ? drawPanel() : null;
  return [
    el('div', { class: 'top' }, [
      el('h1', { text: 'Admin' }),
      el('p', { class: 'lead', text: 'Who has an account, and the roles you give.' }),
    ]),
    el('div', { class: 'tabs', role: 'tablist' }, TABS.map((tab) => button(tab.text, () => set({ tab: tab.id, said: null }), {
      role: 'tab', 'aria-selected': String(state.tab === tab.id), 'data-key': `tab-${tab.id}`,
    }))),
    el('div', { class: `main${panel ? ' with-panel' : ''}` }, [
      state.tab === 'people' ? drawPeople() : state.tab === 'roles' ? drawRoles() : drawHistory(),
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
    : state.gate === 'no' ? [gate('This page is for SignalShopper’s owners', `You are signed in as ${state.me}, and that account is not an owner. If it should be, ask an owner to make it one.`, el('a', { href: '/account.html', text: 'Your account' }))]
      : state.gate === 'off' ? [gate('Roles are not turned on yet', 'The site or its database does not have roles yet, so there is nothing to manage here.')]
        : state.gate === 'error' ? [gate('The page could not be loaded', state.said?.text || 'The database did not answer. Load the page again.', button('Try again', () => { asked = undefined; enter(account); }, { class: 'btn' }))]
          : drawIn();
  app.replaceChildren(...drawn);

  const again = key && [...app.querySelectorAll('[data-key]')].find((node) => node.dataset.key === key);
  if (again) {
    again.focus({ preventScroll: true });
    if (place) try { again.setSelectionRange(...place); } catch { /* not a field that keeps a place */ }
  } else if (state.box) {
    app.querySelector('.box [data-key="add-words"], .box [data-key="box-no"]')?.focus({ preventScroll: true });
  }
}

// ---- Who is here ----

async function enter(now) {
  if (!now.known) return; // the header is still finding out
  if (!now.email) return leave();
  if (asked === now.email) return undefined;
  asked = now.email;
  Object.assign(state, { gate: 'wait', me: now.email.toLowerCase(), open: '', box: null, said: null, people: [], history: [] });
  render();
  const email = now.email;
  try {
    desk = await theDesk();
    if (!desk?.accessRole) return asked === email && set({ gate: 'off' });
    const role = await desk.accessRole();
    if (asked !== email) return undefined; // somebody else signed in meanwhile
    if (role !== 'owner') return set({ gate: 'no' });
    await load();
    if (asked !== email) return undefined;
    return set({ gate: 'in' });
  } catch (error) {
    if (error?.signedOut) return leave();
    if (asked !== email) return undefined;
    return set({ gate: error?.status === 404 ? 'off' : 'error', said: { text: error?.message || '', oops: true } });
  }
}

document.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape' || state.gate !== 'in' || state.busy) return;
  if (state.box) set({ box: null });
  else if (state.open) set({ open: '', said: null });
});
document.addEventListener('signalshopper:account', (event) => enter(event.detail));
enter(account);
