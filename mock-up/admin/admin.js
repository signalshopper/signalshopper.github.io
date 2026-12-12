// The mock-up of an admin screen: who has an account, what each person can see, and the roles the owner gives.
// Nothing here would go to the site as it is.
//
// It stands in for the sign-in service and the database. Every person, address, date and change below is made up.
// No sign-in, no request to any service, no real account. What you change lasts until the page is reloaded.

(function () {
  var TODAY = new Date(2026, 11, 12); // the day the mock-up was drawn
  var ME = 'owner@example.test';

  // The roles the owner can give, least to most. A role is given by the owner and is never paid for.
  var ROLES = [
    { id: 'none', name: 'No role', line: 'Sees what their plan gives. With no plan, nothing once testing is off.', sees: 'plan', engine: false, admin: false },
    { id: 'guest', name: 'Guest', line: 'Sees everything, as the top plan, until a date you set. For a trial or a partner.', sees: 'all', engine: false, admin: false },
    { id: 'team', name: 'Team', line: 'Sees and uses every symbol and signal, as the top plan. Never charged. The Engine control panel is a tick of its own.', sees: 'all', engine: 'tick', admin: false },
    { id: 'owner', name: 'Owner', line: 'As Team, with the Engine control panel, and can use this page: give and take roles, block accounts.', sees: 'all', engine: true, admin: true },
  ];
  // Plan names are placeholders until the Store's levels are decided.
  var PLANS = { none: 'No plan', basic: 'Basic', full: 'Full' };

  function day(y, m, d) { return new Date(y, m - 1, d); }
  var people = [
    { email: ME, way: 'Google', confirmed: true, joined: day(2026, 11, 2), seen: day(2026, 12, 12), role: 'owner', plan: 'none' },
    { email: 'engineer.one@example.test', way: 'Google', confirmed: true, joined: day(2026, 11, 3), seen: day(2026, 12, 12), role: 'team', engine: true, plan: 'none' },
    { email: 'engineer.two@example.test', way: 'Password', confirmed: true, joined: day(2026, 11, 20), seen: day(2026, 12, 10), role: 'team', engine: true, plan: 'none' },
    { email: 'analyst@example.test', way: 'Google', confirmed: true, joined: day(2026, 11, 18), seen: day(2026, 12, 11), role: 'team', plan: 'none' },
    { email: 'support@example.test', way: 'Google', confirmed: true, joined: day(2026, 12, 1), seen: day(2026, 12, 9), role: 'team', plan: 'none' },
    { email: 'new.hire@example.test', way: '', confirmed: false, joined: null, seen: null, role: 'team', plan: 'none', invited: day(2026, 12, 11) },
    { email: 'desk.lead@fund-a.example', way: 'Google', confirmed: true, joined: day(2026, 11, 25), seen: day(2026, 12, 12), role: 'none', plan: 'full' },
    { email: 'trader@fund-a.example', way: 'Password', confirmed: true, joined: day(2026, 11, 26), seen: day(2026, 12, 11), role: 'none', plan: 'full' },
    { email: 'quant@fund-b.example', way: 'Google', confirmed: true, joined: day(2026, 12, 2), seen: day(2026, 12, 8), role: 'none', plan: 'basic' },
    { email: 'prospect@fund-c.example', way: 'Google', confirmed: true, joined: day(2026, 12, 5), seen: day(2026, 12, 11), role: 'guest', until: day(2026, 12, 26), plan: 'none' },
    { email: 'partner@data-vendor.example', way: 'Password', confirmed: true, joined: day(2026, 11, 28), seen: day(2026, 12, 6), role: 'guest', until: day(2027, 1, 31), plan: 'none' },
    { email: 'old.guest@example.test', way: 'Google', confirmed: true, joined: day(2026, 11, 10), seen: day(2026, 11, 29), role: 'guest', until: day(2026, 11, 30), plan: 'none' },
    { email: 'curious.one@example.test', way: 'Google', confirmed: true, joined: day(2026, 12, 9), seen: day(2026, 12, 12), role: 'none', plan: 'none' },
    { email: 'curious.two@example.test', way: 'Google', confirmed: true, joined: day(2026, 12, 10), seen: day(2026, 12, 10), role: 'none', plan: 'none' },
    { email: 'student@example.test', way: 'Password', confirmed: false, joined: day(2026, 12, 11), seen: day(2026, 12, 11), role: 'none', plan: 'none' },
    { email: 'crawler@example.test', way: 'Password', confirmed: true, joined: day(2026, 12, 4), seen: day(2026, 12, 4), role: 'none', plan: 'none', blocked: true },
    { email: 'machine@example.test', way: 'Password', confirmed: true, joined: day(2026, 11, 2), seen: day(2026, 12, 12), role: 'none', plan: 'none', machine: true },
  ];
  var history = [
    { at: day(2026, 12, 11), by: ME, who: 'new.hire@example.test', what: 'Invited as Team', note: 'Starts on Monday' },
    { at: day(2026, 12, 5), by: ME, who: 'prospect@fund-c.example', what: 'Guest until 26 Dec 2026', note: 'Trial asked for on the Store' },
    { at: day(2026, 12, 4), by: ME, who: 'crawler@example.test', what: 'Blocked', note: 'Read every page in a minute' },
    { at: day(2026, 12, 1), by: ME, who: 'support@example.test', what: 'No role to Team', note: '' },
    { at: day(2026, 11, 30), by: 'The clock', who: 'old.guest@example.test', what: 'Guest ended', note: 'Reached its end date' },
    { at: day(2026, 11, 28), by: ME, who: 'partner@data-vendor.example', what: 'Guest until 31 Jan 2027', note: 'Looking at the feed format' },
    { at: day(2026, 11, 20), by: ME, who: 'engineer.two@example.test', what: 'No role to Team, with the Engine panel', note: '' },
    { at: day(2026, 11, 18), by: ME, who: 'analyst@example.test', what: 'No role to Team', note: '' },
  ];

  var VIEWERS = [
    { id: 'out', text: 'Signed out' },
    { id: 'in', text: 'Signed in, not an owner' },
    { id: 'owner', text: 'Owner' },
  ];
  var TABS = [{ id: 'people', text: 'People' }, { id: 'roles', text: 'Roles' }, { id: 'history', text: 'History' }];
  var FILTERS = [
    { id: 'all', text: 'Everyone', test: function () { return true; } },
    { id: 'team', text: 'Team and owners', test: function (p) { return ['team', 'owner'].indexOf(p.role) !== -1; } },
    { id: 'engine', text: 'Engine panel', test: function (p) { return engine(p); } },
    { id: 'paying', text: 'Paying', test: function (p) { return p.plan !== 'none'; } },
    { id: 'guests', text: 'Guests', test: function (p) { return p.role === 'guest' && !ended(p); } },
    { id: 'nothing', text: 'No role, no plan', test: function (p) { return plain(p); } },
    { id: 'waiting', text: 'Not signed up yet', test: function (p) { return !p.joined; } },
    { id: 'blocked', text: 'Blocked', test: function (p) { return Boolean(p.blocked); } },
  ];

  var asked = new URLSearchParams(location.search);
  function among(list, id, otherwise) { return list.some(function (one) { return one.id === id; }) ? id : otherwise; }
  var state = {
    as: among(VIEWERS, asked.get('as'), 'owner'),
    tab: among(TABS, asked.get('tab'), 'people'),
    filter: 'all', q: '', testing: true,
    open: asked.get('open') || '', // the person whose panel is open
    draft: null, // what the panel holds before it is saved
    picked: {}, // people ticked in the list
    box: asked.get('box') || '', // a dialog: 'add', 'testing', 'owner', 'block'
    said: '',
  };
  var listeners = [];

  function esc(text) { return String(text == null ? '' : text).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function date(d) { return d ? d.getDate() + ' ' + MONTHS[d.getMonth()] + (d.getFullYear() !== TODAY.getFullYear() ? ' ' + d.getFullYear() : '') : ''; }
  function full(d) { return d.getDate() + ' ' + MONTHS[d.getMonth()] + ' ' + d.getFullYear(); }
  function ago(d) {
    if (!d) return 'Never';
    var days = Math.round((TODAY - d) / 86400000);
    return days <= 0 ? 'Today' : days === 1 ? 'Yesterday' : days < 14 ? days + ' days ago' : date(d);
  }
  function role(id) { return ROLES.filter(function (one) { return one.id === id; })[0]; }
  function person(email) { return people.filter(function (one) { return one.email === email; })[0]; }
  function ended(p) { return p.role === 'guest' && p.until && p.until < TODAY; }
  function plain(p) { return Boolean(p.joined) && !p.blocked && !p.machine && p.plan === 'none' && (p.role === 'none' || ended(p)); }
  // Who can open the Engine control panel: an owner, and a team member who has the tick.
  function engine(p) { return !p.blocked && !p.machine && Boolean(p.joined) && (p.role === 'owner' || (p.role === 'team' && Boolean(p.engine))); }
  function owners() { return people.filter(function (p) { return p.role === 'owner' && !p.blocked; }); }

  // What a person can see, and why. This is the one rule the whole screen shows.
  function sees(p) {
    if (p.machine) return { text: 'Sends the feeds', why: 'The machine’s own account. It is set up in the database, not here.', kind: 'machine' };
    if (p.blocked) return { text: 'Nothing', why: 'Blocked. This account cannot read anything, whatever else it holds.', kind: 'off' };
    if (!p.joined) return { text: 'Not signed up yet', why: 'Gets its role the moment this address signs in and is confirmed.', kind: 'wait' };
    if (!p.confirmed) return { text: 'Nothing', why: 'The email is not confirmed, so the account counts for nothing.', kind: 'off' };
    var r = role(p.role);
    if (r.sees === 'all' && !ended(p)) {
      return { text: 'Everything', why: p.role === 'guest' ? 'Guest until ' + full(p.until) + '.' : 'From the role ' + r.name + '. Not charged.', kind: 'all' };
    }
    if (p.plan !== 'none') return { text: p.plan === 'full' ? 'Everything' : 'What ' + PLANS[p.plan] + ' gives', why: 'From the plan they pay for.', kind: p.plan === 'full' ? 'all' : 'some' };
    if (state.testing) return { text: 'Everything', why: 'Only because testing is on. No role and no plan.', kind: 'test' };
    return { text: 'Nothing', why: ended(p) ? 'Their time as a guest ended on ' + full(p.until) + '.' : 'No role and no plan.', kind: 'off' };
  }
  function roleTag(p) {
    if (p.machine) return '<span class="tag">Machine</span>';
    if (ended(p)) return '<span class="tag">Guest, ended</span>';
    var r = role(p.role);
    if (p.role === 'none') return '<span class="muted">No role</span>';
    return '<span class="tag role-' + r.id + '">' + r.name + (p.role === 'guest' ? ' to ' + date(p.until) : '') + '</span>' + (p.role === 'team' && p.engine ? ' <span class="tag role-engine">Engine</span>' : '');
  }

  function log(who, what, note) { history.unshift({ at: TODAY, by: ME, who: who, what: what, note: note || '' }); }
  function address(extra) {
    var url = new URL(location.href);
    url.search = '';
    url.searchParams.set('as', state.as);
    url.searchParams.set('tab', state.tab);
    Object.keys(extra || {}).forEach(function (key) { url.searchParams.set(key, extra[key]); });
    return url.href;
  }

  // ---- the header and the mock-up's own bar ---------------------------------------------------------------------
  window.MOCK = {
    who: function () { return { email: state.as === 'out' ? '' : state.as === 'owner' ? ME : 'reader@example.test', listed: state.as === 'owner', admin: state.as === 'owner' }; },
    firstName: function () { return 'My Signals'; },
    onChange: function (draw) { listeners.push(draw); },
    signIn: function () { state.as = 'in'; render(); },
    signOut: function () { state.as = 'out'; render(); },
  };
  window.MOCK_HEADER = {
    home: '../shape/other.html?page=front', account: '../shape/other.html?page=account', trial: '../shape/store.html#licences',
    logo: '../../assets/logo-mark.svg',
    links: function () {
      return [
        { id: 'my', text: 'My Signals', href: '../shape/my.html', for: 'in' },
        { id: 'symbols', text: 'Symbols', href: '../shape/symbols.html' },
        { id: 'providers', text: 'Providers', href: '../shape/providers.html' },
        { id: 'store', text: 'Store', href: '../shape/store.html' },
        { id: 'host', text: 'For providers', href: '../shape/other.html?page=host', cls: 'sh-apart' },
        { id: 'engine', text: 'Engine', href: '../shape/other.html?page=engine', for: 'listed' },
        { id: 'admin', text: 'Admin', href: 'index.html', for: 'admin' }, // real: /admin/, shown only once the database says this account is an owner
      ];
    },
  };

  var bar = document.createElement('div');
  bar.className = 'mock-bar';
  bar.setAttribute('role', 'region');
  bar.setAttribute('aria-label', 'Mock-up controls');
  function drawBar() {
    bar.innerHTML =
      '<div class="mock-row"><b class="mock-tag">Mock-up controls</b><span class="mock-not">Not part of the site.<span class="mock-more"> Every person, address and date below is made up. Changes last until you reload.</span></span></div>' +
      '<div class="mock-row"><span class="mock-label">See as</span><span class="mock-set">' + VIEWERS.map(function (one) {
        return '<button type="button" data-do="as" data-id="' + one.id + '" aria-pressed="' + (one.id === state.as) + '">' + one.text + '</button>';
      }).join('') + '</span></div>';
    document.documentElement.style.paddingTop = bar.offsetHeight + 'px';
  }

  // ---- the page ---------------------------------------------------------------------------------------------------
  function shownPeople() {
    var test = FILTERS.filter(function (one) { return one.id === state.filter; })[0].test;
    var q = state.q.trim().toLowerCase();
    return people.filter(function (p) { return test(p) && (!q || p.email.indexOf(q) !== -1); });
  }
  function pickedList() { return Object.keys(state.picked).filter(function (email) { return state.picked[email] && person(email); }); }

  function drawPeople() {
    var list = shownPeople();
    var picked = pickedList();
    var lose = people.filter(plain);
    var out = '';
    out += '<div class="card rule ' + (state.testing ? 'on' : 'off') + '"><div><b>' + (state.testing ? 'Testing is on.' : 'Testing is off.') + '</b> ' +
      (state.testing
        ? 'Anyone who signs in sees everything, whatever this page says. Roles and plans decide once you turn testing off.'
        : 'Only a role or a plan lets a person see the signals. ' + lose.length + ' people with neither see nothing.') +
      '</div><button type="button" data-do="box" data-id="testing">' + (state.testing ? 'Turn testing off' : 'Turn testing on') + '</button></div>';
    out += '<div class="tools"><div class="chips" role="group" aria-label="Show">' + FILTERS.map(function (one) {
      return '<button type="button" class="chip" data-do="filter" data-id="' + one.id + '" aria-pressed="' + (one.id === state.filter) + '">' + one.text + ' <b>' + people.filter(one.test).length + '</b></button>';
    }).join('') + '</div><span class="grow"></span>' +
      '<input type="search" id="q" placeholder="Find an email" aria-label="Find an email" value="' + esc(state.q) + '">' +
      '<button type="button" class="button primary" data-do="box" data-id="add">Add people</button></div>';
    if (picked.length) {
      out += '<div class="card bulk"><b>' + picked.length + ' picked</b><label for="bulk-role">Give them</label><select id="bulk-role">' +
        ROLES.filter(function (r) { return r.id !== 'owner' && r.id !== 'guest'; }).map(function (r) { return '<option value="' + r.id + '">' + r.name + '</option>'; }).join('') +
        '</select><button type="button" data-do="bulk">Apply</button><button type="button" data-do="unpick">Clear</button>' +
        '<span class="muted">Owner, Guest and the Engine panel are given one person at a time.</span></div>';
    }
    out += '<div class="list" role="table" aria-label="People"><div class="row head" role="row"><span></span><span role="columnheader">Person</span><span role="columnheader">Role</span><span role="columnheader">Plan</span><span role="columnheader">Can see now</span><span role="columnheader">Last seen</span></div>';
    out += list.map(function (p) {
      var s = sees(p);
      var fixed = p.machine || p.email === ME;
      return '<div class="row' + (p.email === state.open ? ' open' : '') + '" role="row">' +
        '<span class="tick">' + (fixed ? '' : '<input type="checkbox" data-pick="' + esc(p.email) + '" aria-label="Pick ' + esc(p.email) + '"' + (state.picked[p.email] ? ' checked' : '') + '>') + '</span>' +
        '<span class="who" role="cell"><button type="button" class="name" data-do="open" data-id="' + esc(p.email) + '">' + esc(p.email) + '</button>' +
          '<small>' + (p.email === ME ? 'You. ' : '') + (p.joined ? p.way + ', joined ' + date(p.joined) : 'Invited ' + date(p.invited)) +
          (p.joined && !p.confirmed ? ' · <em>email not confirmed</em>' : '') + (p.blocked ? ' · <em>blocked</em>' : '') + '</small></span>' +
        '<span class="c-role" role="cell">' + roleTag(p) + '</span>' +
        '<span class="c-plan" role="cell">' + (p.plan === 'none' ? '<span class="muted">None</span>' : PLANS[p.plan]) + '</span>' +
        '<span class="c-sees" role="cell"><span class="sees ' + s.kind + '">' + s.text + '</span><small>' + esc(s.why) + '</small></span>' +
        '<span class="c-seen muted" role="cell">' + ago(p.seen) + '</span></div>';
    }).join('');
    out += list.length ? '' : '<p class="none">Nobody matches. <button type="button" data-do="clear">Show everyone</button></p>';
    out += '</div><p class="muted foot">' + people.length + ' accounts and invitations. Plan names are placeholders until the Store’s levels are decided, and plans are read here, not changed.</p>';
    return out;
  }

  function drawRoles() {
    var cols = [['Signals and symbols', function (r) { return r.sees === 'all' ? 'Everything' : 'Their plan’s'; }], ['Engine panel', function (r) { return r.engine === 'tick' ? 'If you tick it' : r.engine ? 'Yes' : 'No'; }], ['This page', function (r) { return r.admin ? 'Yes' : 'No'; }], ['Charged', function (r) { return r.id === 'none' ? 'By their plan' : 'Never'; }]];
    return '<p class="lead">A role is something you give. A plan is something a person pays for. A person can see whatever the larger of the two gives them.</p>' +
      '<div class="roles">' + ROLES.map(function (r) {
        var count = people.filter(function (p) { return p.role === r.id && !ended(p) && !p.machine; }).length;
        return '<div class="card role-card"><div class="role-head"><h2>' + r.name + '</h2><button type="button" class="link" data-do="filter-go" data-id="' + (r.id === 'guest' ? 'guests' : r.id === 'none' ? 'nothing' : 'team') + '">' + count + (count === 1 ? ' person' : ' people') + '</button></div><p>' + r.line + '</p><dl>' +
          cols.map(function (c) { var v = c[1](r); return '<div><dt>' + c[0] + '</dt><dd class="' + (v === 'Yes' || v === 'Everything' ? 'yes' : '') + '">' + v + '</dd></div>'; }).join('') + '</dl></div>';
      }).join('') + '</div>' +
      '<div class="card notes"><h2>Rules this page keeps</h2><ul>' +
      '<li>There is always at least one owner. The last owner cannot be changed or blocked.</li>' +
      '<li>You cannot change your own role. Another owner does it.</li>' +
      '<li>Making someone an owner asks you to confirm, and says what they will be able to do.</li>' +
      '<li>The Engine control panel is not part of being on the team. It is ticked for one person at a time, and every owner has it.</li>' +
      '<li>A role given to an address that has not signed up waits for it. It counts only once the email is confirmed.</li>' +
      '<li>A guest’s time ends by itself on its date. Nothing has to be remembered.</li>' +
      '<li>Blocked beats everything: a blocked account reads nothing, whatever role or plan it holds.</li>' +
      '<li>Every change is written in History with who made it, when, and the note you gave.</li></ul></div>';
  }

  function drawHistory() {
    return '<p class="lead">Every change made on this page, newest first. It cannot be edited.</p><div class="list hist" role="table" aria-label="History">' +
      '<div class="row head" role="row"><span role="columnheader">When</span><span role="columnheader">Person</span><span role="columnheader">Change</span><span role="columnheader">By</span><span role="columnheader">Note</span></div>' +
      history.map(function (h) {
        return '<div class="row" role="row"><span class="muted" role="cell">' + full(h.at) + '</span><span role="cell">' + (person(h.who) ? '<button type="button" class="name" data-do="open-from" data-id="' + esc(h.who) + '">' + esc(h.who) + '</button>' : esc(h.who)) + '</span><span role="cell">' + esc(h.what) + '</span><span class="muted" role="cell">' + esc(h.by === ME ? 'You' : h.by) + '</span><span class="muted" role="cell">' + esc(h.note) + '</span></div>';
      }).join('') + '</div>';
  }

  // The panel for one person: what they hold, and the form that changes it.
  function drawPanel() {
    var p = person(state.open);
    if (!p) return '';
    var d = state.draft;
    var s = sees(p);
    var self = p.email === ME;
    var last = p.role === 'owner' && owners().length === 1;
    var locked = p.machine || self;
    var changed = !locked && (d.role !== (ended(p) ? 'none' : p.role) || (d.role === 'guest' && String(d.until) !== String(p.until ? stamp(p.until) : '')) || (d.role === 'team' && d.engine !== Boolean(p.engine)));
    var out = '<aside class="panel" aria-label="' + esc(p.email) + '"><div class="panel-head"><h2>' + esc(p.email) + '</h2><button type="button" class="close" data-do="close" aria-label="Close">×</button></div>';
    out += '<dl class="facts"><div><dt>Signs in with</dt><dd>' + (p.joined ? p.way : 'Not signed up yet') + '</dd></div><div><dt>Email</dt><dd>' + (p.joined ? (p.confirmed ? 'Confirmed' : 'Not confirmed') : 'Invited ' + date(p.invited)) + '</dd></div><div><dt>Joined</dt><dd>' + (p.joined ? full(p.joined) : 'Not yet') + '</dd></div><div><dt>Last seen</dt><dd>' + ago(p.seen) + '</dd></div><div><dt>Plan</dt><dd>' + PLANS[p.plan] + '</dd></div><div><dt>Engine panel</dt><dd>' + (p.machine ? 'Sends to it' : engine(p) ? 'Yes' : 'No') + '</dd></div></dl>';
    out += '<div class="now"><span class="sees ' + s.kind + '">Can see now: ' + s.text.toLowerCase() + '</span><p>' + esc(s.why) + '</p></div>';
    if (p.machine) {
      out += '<p class="why">This is the machine’s account. It sends the feeds and the Engine’s files. It is set up in the database and is not changed from this page.</p>';
    } else {
      out += '<fieldset' + (self ? ' disabled' : '') + '><legend>Role</legend>' + ROLES.map(function (r) {
        return '<label class="choice' + (d.role === r.id ? ' chosen' : '') + '"><input type="radio" name="role" value="' + r.id + '"' + (d.role === r.id ? ' checked' : '') + '><span><b>' + r.name + '</b><small>' + r.line + '</small></span></label>';
      }).join('') + '</fieldset>';
      if (self) out += '<p class="why">You cannot change your own role. Another owner does it.' + (last ? ' You are the only owner.' : '') + '</p>';
      if (d.role === 'guest' && !self) {
        out += '<div class="until"><label for="until">Ends on</label><input type="date" id="until" value="' + esc(d.until) + '" min="' + stamp(TODAY) + '">' +
          [7, 14, 30].map(function (n) { return '<button type="button" data-do="days" data-id="' + n + '">' + n + ' days</button>'; }).join('') + '</div>';
      }
      if (d.role === 'team' && !self) {
        out += '<label class="choice tick-choice' + (d.engine ? ' chosen' : '') + '"><input type="checkbox" id="engine"' + (d.engine ? ' checked' : '') + '><span><b>Engine control panel</b><small>Can open the Engine page and read what the machine reports. For the people who run it.</small></span></label>';
      }
      if (!self) {
        out += '<label class="note" for="note">Note, kept in History<textarea id="note" rows="2" placeholder="Why, in a few words">' + esc(d.note) + '</textarea></label>';
        out += '<div class="acts"><button type="button" class="button primary" data-do="save"' + (changed ? '' : ' disabled') + '>Save the change</button><button type="button" data-do="close">Cancel</button></div>';
        out += '<div class="danger"><h3>Block</h3><p>' + (p.blocked ? 'This account is blocked. It reads nothing.' : 'A blocked account reads nothing, whatever role or plan it holds. It can be unblocked.') + '</p><button type="button" data-do="' + (p.blocked ? 'unblock' : 'box') + '" data-id="block">' + (p.blocked ? 'Unblock' : 'Block this account') + '</button></div>';
      }
    }
    var mine = history.filter(function (h) { return h.who === p.email; });
    out += '<h3 class="past">History</h3>' + (mine.length ? '<ul class="past-list">' + mine.map(function (h) {
      return '<li><b>' + esc(h.what) + '</b><small>' + full(h.at) + ', by ' + esc(h.by === ME ? 'you' : h.by) + (h.note ? '. ' + esc(h.note) : '') + '</small></li>';
    }).join('') + '</ul>' : '<p class="muted">No change has been made to this account.</p>');
    return out + '</aside>';
  }
  function stamp(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function unstamp(text) { var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text || ''); return m ? day(+m[1], +m[2], +m[3]) : null; }

  function drawBox() {
    var p = person(state.open);
    var body = '';
    if (state.box === 'add') {
      body = '<h2>Add people</h2><p>Give a role to people by email, before or after they sign up. A person who has not signed up gets the role the moment they sign in with that address and it is confirmed.</p>' +
        '<label for="add-emails">Emails, one on a line</label><textarea id="add-emails" rows="4" placeholder="someone@example.test"></textarea>' +
        '<label for="add-role">Role</label><select id="add-role">' + ['team', 'guest'].map(role).map(function (r) { return '<option value="' + r.id + '">' + r.name + '</option>'; }).join('') + '</select>' +
        '<p class="muted">A guest added here is a guest for 14 days. Change the date, or give the Engine panel, on their own panel. No email is sent by this page.</p>' +
        '<p class="bad" id="add-said" role="alert"></p><div class="acts"><button type="button" class="button primary" data-do="add">Add</button><button type="button" data-do="unbox">Cancel</button></div>';
    } else if (state.box === 'testing') {
      var lose = people.filter(plain);
      body = state.testing
        ? '<h2>Turn testing off?</h2><p>From then on, only a role or a plan lets a person see the signals. <b>' + lose.length + ' people would see nothing:</b></p><ul class="lose">' + lose.map(function (one) { return '<li>' + esc(one.email) + '</li>'; }).join('') + '</ul><p class="muted">Give any of them a role first if they should keep reading. You can turn testing on again.</p><div class="acts"><button type="button" class="button primary" data-do="testing">Turn testing off</button><button type="button" data-do="unbox">Cancel</button></div>'
        : '<h2>Turn testing on?</h2><p>Anyone who signs in will see everything again, whatever role or plan they hold.</p><div class="acts"><button type="button" class="button primary" data-do="testing">Turn testing on</button><button type="button" data-do="unbox">Cancel</button></div>';
    } else if (state.box === 'owner' && p) {
      body = '<h2>Make ' + esc(p.email) + ' an owner?</h2><p>An owner can do everything you can on this page: give and take any role, yours included, block accounts, and turn testing on and off. An owner can also open the Engine control panel.</p><div class="acts"><button type="button" class="button primary" data-do="save-sure">Make them an owner</button><button type="button" data-do="unbox">Cancel</button></div>';
    } else if (state.box === 'block' && p) {
      body = '<h2>Block ' + esc(p.email) + '?</h2><p>They will read nothing from now on, whatever role or plan they hold. You can unblock them.</p><div class="acts"><button type="button" class="button primary" data-do="block">Block</button><button type="button" data-do="unbox">Cancel</button></div>';
    } else { return ''; }
    return '<div class="veil" data-do="unbox"></div><div class="box" role="dialog" aria-modal="true">' + body + '</div>';
  }

  function render() {
    try { window.history.replaceState(null, '', address()); } catch (error) { /* a browser that will not rewrite a file's address */ }
    drawBar();
    listeners.forEach(function (draw) { draw(); });
    var app = document.getElementById('app');
    var keep = document.activeElement && document.activeElement.id;
    if (state.as === 'out') {
      app.innerHTML = '<div class="card gate"><h1>Admin</h1><p>Sign in to go on. The real page sends a signed-out person to the sign-in page and brings them back.</p><button type="button" class="button primary" data-do="as" data-id="owner">Sign in as the owner</button></div>';
      return;
    }
    if (state.as === 'in') {
      app.innerHTML = '<div class="card gate"><h1>Admin</h1><p>This page is for SignalShopper’s owners. This account is not one.</p><p class="muted">The header shows no Admin link to this person, and the database gives this page nothing for them: no list, no change. Signed in is not let in.</p><a class="button" href="../shape/my.html?as=in">Go to My Signals</a></div>';
      return;
    }
    app.innerHTML = '<div class="top"><h1>Admin</h1><span class="what">Who has an account, what each person can see, and the roles you give.</span><span class="grow"></span><span class="made-up">Made-up people</span></div>' +
      '<div class="tabs" role="tablist">' + TABS.map(function (t) { return '<button type="button" role="tab" data-do="tab" data-id="' + t.id + '" aria-selected="' + (t.id === state.tab) + '">' + t.text + '</button>'; }).join('') + '</div>' +
      (state.said ? '<p class="said" role="status">' + esc(state.said) + '</p>' : '') +
      '<div class="main' + (state.open ? ' with-panel' : '') + '"><div class="pane">' + (state.tab === 'people' ? drawPeople() : state.tab === 'roles' ? drawRoles() : drawHistory()) + '</div>' + (state.open ? drawPanel() : '') + '</div>' + drawBox();
    if (keep === 'q') { var q = document.getElementById('q'); if (q) { q.focus(); q.setSelectionRange(q.value.length, q.value.length); } }
  }

  function open(email) {
    var p = person(email);
    if (!p) return;
    state.open = email;
    state.draft = { role: ended(p) ? 'none' : p.role, until: p.until && !ended(p) ? stamp(p.until) : stamp(new Date(TODAY.getTime() + 14 * 86400000)), engine: p.role === 'team' && Boolean(p.engine), note: '' };
  }
  function save() {
    var p = person(state.open);
    var d = state.draft;
    var was = ended(p) ? 'Guest, ended' : role(p.role).name;
    var until = d.role === 'guest' ? unstamp(d.until) : null;
    if (d.role === 'guest' && (!until || until < TODAY)) { state.said = 'Pick an end date that is today or later.'; return; }
    var same = !ended(p) && p.role === d.role;
    var had = Boolean(p.engine);
    p.role = d.role;
    p.until = until;
    p.engine = d.role === 'team' && d.engine;
    var what = d.role === 'guest' ? 'Guest until ' + full(until)
      : same ? (p.engine ? 'Engine panel given' : 'Engine panel taken away')
      : was + ' to ' + role(d.role).name + (p.engine ? ', with the Engine panel' : '');
    if (!same && had && !p.engine && d.role !== 'owner') what += '. Engine panel taken away';
    log(p.email, what, d.note);
    state.said = p.email + ': ' + what + '.';
    state.box = '';
    open(p.email);
  }

  document.addEventListener('click', function (event) {
    var hit = event.target.closest && event.target.closest('[data-do]');
    if (!hit) return;
    var act = hit.dataset.do;
    var id = hit.dataset.id;
    var p = person(state.open);
    state.said = '';
    if (act === 'as') { state.as = id; }
    else if (act === 'tab') { state.tab = id; state.open = ''; }
    else if (act === 'filter') { state.filter = id; }
    else if (act === 'filter-go') { state.filter = id; state.tab = 'people'; }
    else if (act === 'clear') { state.filter = 'all'; state.q = ''; }
    else if (act === 'open') { open(id); }
    else if (act === 'open-from') { state.tab = 'people'; state.filter = 'all'; state.q = ''; open(id); }
    else if (act === 'close') { state.open = ''; }
    else if (act === 'box') { state.box = id; }
    else if (act === 'unbox') { state.box = ''; }
    else if (act === 'days') { state.draft.until = stamp(new Date(TODAY.getTime() + Number(id) * 86400000)); }
    else if (act === 'save') { if (state.draft.role === 'owner' && p.role !== 'owner') state.box = 'owner'; else save(); }
    else if (act === 'save-sure') { save(); }
    else if (act === 'block') { p.blocked = true; log(p.email, 'Blocked', state.draft.note); state.said = p.email + ' is blocked.'; state.box = ''; }
    else if (act === 'unblock') { p.blocked = false; log(p.email, 'Unblocked', state.draft.note); state.said = p.email + ' is unblocked.'; }
    else if (act === 'testing') { state.testing = !state.testing; log('Everyone', state.testing ? 'Testing turned on' : 'Testing turned off', ''); state.said = state.testing ? 'Testing is on.' : 'Testing is off. Roles and plans decide.'; state.box = ''; }
    else if (act === 'unpick') { state.picked = {}; }
    else if (act === 'bulk') {
      var to = document.getElementById('bulk-role').value;
      var list = pickedList();
      list.forEach(function (email) { var one = person(email); var was = ended(one) ? 'Guest, ended' : role(one.role).name; if (one.role !== to) { one.role = to; one.until = null; one.engine = false; log(email, was + ' to ' + role(to).name, ''); } });
      state.said = list.length + (list.length === 1 ? ' person is' : ' people are') + ' now ' + role(to).name + '.';
      state.picked = {};
      if (state.open) open(state.open);
    }
    else if (act === 'add') {
      var lines = document.getElementById('add-emails').value.split(/[\s,;]+/).map(function (t) { return t.trim().toLowerCase(); }).filter(Boolean);
      var bad = lines.filter(function (t) { return !/^[^@\s<>"']+@[^@\s<>"']+\.[a-z]{2,}$/.test(t); });
      var say = document.getElementById('add-said');
      if (!lines.length) { say.textContent = 'Write at least one email.'; return; }
      if (bad.length) { say.textContent = 'Not an email: ' + bad.join(', '); return; }
      var as = document.getElementById('add-role').value;
      var until = as === 'guest' ? new Date(TODAY.getTime() + 14 * 86400000) : null;
      lines.forEach(function (email) {
        var one = person(email);
        if (one && (one.machine || one.email === ME)) return;
        if (!one) { one = { email: email, way: '', confirmed: false, joined: null, seen: null, role: 'none', plan: 'none', invited: TODAY }; people.unshift(one); }
        one.role = as; one.until = until; one.engine = false;
        log(email, (one.joined ? 'Now ' : 'Invited as ') + role(as).name + (until ? ' until ' + full(until) : ''), '');
      });
      state.said = lines.length + (lines.length === 1 ? ' person' : ' people') + ' added as ' + role(as).name + '.';
      state.box = ''; state.filter = 'all'; state.q = '';
    }
    render();
  });
  document.addEventListener('change', function (event) {
    var t = event.target;
    if (t.name === 'role') { state.draft.role = t.value; if (t.value !== 'team') state.draft.engine = false; render(); }
    else if (t.id === 'engine') { state.draft.engine = t.checked; render(); }
    else if (t.id === 'until') { state.draft.until = t.value; render(); }
    else if (t.dataset && t.dataset.pick) { state.picked[t.dataset.pick] = t.checked; render(); }
  });
  document.addEventListener('input', function (event) {
    var t = event.target;
    if (t.id === 'q') { state.q = t.value; render(); }
    else if (t.id === 'note') { state.draft.note = t.value; }
  });
  document.addEventListener('keydown', function (event) {
    if (event.key !== 'Escape') return;
    if (state.box) { state.box = ''; render(); } else if (state.open) { state.open = ''; render(); }
  });

  function mount() {
    document.body.prepend(bar);
    if (state.open) open(state.open);
    if (asked.get('testing') === 'off') state.testing = false;
    if (asked.get('filter')) state.filter = among(FILTERS, asked.get('filter'), 'all');
    if (asked.get('role') && state.draft) state.draft.role = among(ROLES, asked.get('role'), state.draft.role);
    render();
    addEventListener('resize', drawBar);
    addEventListener('load', drawBar);
  }
  if (document.body) mount(); else document.addEventListener('DOMContentLoaded', mount);
})();
